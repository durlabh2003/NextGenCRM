import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { assertCan, ForbiddenError } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { centerInputSchema, firstIssue, type UserInput } from "@/lib/validators";
import { DomainError } from "./leads";

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

// ───────────────────────────── Centers ─────────────────────────────

export async function saveCenter(user: SessionUser, input: z.infer<typeof centerInputSchema>) {
  assertCan(user, "admin.access");
  const { id, ...data } = input;
  const clean = { ...data, city: data.city ?? null, state: data.state ?? null, address: data.address ?? null, phone: data.phone ?? null, email: data.email ?? null };
  try {
    if (id) {
      const before = await db.center.findUnique({ where: { id } });
      if (!before) throw new DomainError("Center not found.");
      const after = await db.center.update({ where: { id }, data: clean });
      await audit({ actor: user, action: "center.update", entity: "Center", entityId: id, centerId: id, before, after });
      return after;
    }
    const created = await db.center.create({ data: clean });
    await audit({ actor: user, action: "center.create", entity: "Center", entityId: created.id, centerId: created.id, after: created });
    return created;
  } catch (e) {
    if (isUnique(e)) throw new DomainError(`Center code ${input.code} is already used.`, { code: ["Already used"] });
    throw e;
  }
}

// ───────────────────────────── Users ─────────────────────────────

/** Users this admin may see and edit. */
export function manageableUsers(user: SessionUser): Prisma.UserWhereInput {
  if (user.role === "ADMIN") return {};
  if (user.role === "CENTER") return { role: "COUNSELLOR", centerId: user.centerId ?? "__none__" };
  return { id: "__none__" };
}

export async function saveUser(user: SessionUser, input: UserInput) {
  assertCan(user, "users.manage");
  const isSuper = user.role === "ADMIN";

  // Center users only manage counsellors of their own center
  const role = isSuper ? input.role : "COUNSELLOR";
  let centerId: string | null = isSuper ? (input.centerId ?? null) : user.centerId;
  if (role === "ADMIN") centerId = null;
  if ((role === "CENTER" || role === "COUNSELLOR") && !centerId) {
    throw new DomainError("Pick a center for this role.", { centerId: ["Required"] });
  }
  if (centerId && !(await db.center.findUnique({ where: { id: centerId } }))) throw new DomainError("Invalid center.");

  const data = {
    name: input.name,
    email: input.email,
    phone: input.phone ?? null,
    role,
    centerId,
    isActive: input.isActive,
    canCreateLeads: input.canCreateLeads,
    canUploadDocuments: input.canUploadDocuments,
  };

  // "Riya@X.com" and "riya@x.com" are the same person: refuse a second account whatever the letter case
  const taken = await db.user.findFirst({
    where: { email: { equals: input.email, mode: "insensitive" }, ...(input.id ? { id: { not: input.id } } : {}) },
    select: { id: true },
  });
  if (taken) throw new DomainError(`${input.email} already has an account.`, { email: ["Already used"] });

  try {
    if (input.id) {
      const before = await db.user.findFirst({ where: { AND: [{ id: input.id }, manageableUsers(user)] } });
      if (!before) throw new DomainError("User not found.");
      if (before.id === user.id && (!data.isActive || data.role !== before.role)) {
        throw new DomainError("You cannot deactivate yourself or change your own role.");
      }
      const after = await db.user.update({
        where: { id: before.id },
        data: { ...data, ...(input.password ? { passwordHash: await bcrypt.hash(input.password, 10) } : {}) },
      });
      const strip = ({ passwordHash: _p, ...rest }: typeof before) => rest;
      await audit({
        actor: user,
        action: input.password ? "user.update+password" : "user.update",
        entity: "User",
        entityId: before.id,
        centerId: after.centerId,
        before: strip(before),
        after: strip(after),
      });
      return after;
    }
    if (!input.password) throw new DomainError("Set an initial password.", { password: ["Required"] });
    const created = await db.user.create({ data: { ...data, passwordHash: await bcrypt.hash(input.password, 10) } });
    const { passwordHash: _p, ...safe } = created;
    await audit({ actor: user, action: "user.create", entity: "User", entityId: created.id, centerId: created.centerId, after: safe });
    return created;
  } catch (e) {
    if (isUnique(e)) throw new DomainError(`${input.email} already has an account.`, { email: ["Already used"] });
    throw e;
  }
}

// ───────────────────────────── Masters ─────────────────────────────

const optText = (max = 200) => z.string().trim().max(max).optional();
const checkbox = z.literal("on").optional().transform((v) => v === "on");
const optDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .transform((v) => (v ? new Date(`${v}T00:00:00+05:30`) : null));
const category = z.enum(["OPEN", "WON", "LOST"]);
const id = z.string().trim().min(1).max(40).optional();

export const MASTER_SCHEMAS = {
  university: z.object({ id, name: z.string().trim().min(2).max(160), shortName: optText(40), city: optText(80), state: optText(80), isActive: checkbox }),
  course: z.object({ id, name: z.string().trim().min(1).max(120), level: optText(40), durationMonths: z.coerce.number().int().min(1).max(120).optional(), isActive: checkbox }),
  specialization: z.object({ id, courseId: z.string().min(1, "Pick a course"), newCourseName: optText(120), name: z.string().trim().min(1).max(120), isActive: checkbox }),
  session: z.object({ id, name: z.string().trim().min(2).max(80), startDate: optDate, endDate: optDate, isActive: checkbox }),
  lostReason: z.object({ id, label: z.string().trim().min(2).max(200), isActive: checkbox }),
  leadStage: z.object({
    id,
    name: z.string().trim().min(2).max(80),
    order: z.coerce.number().int().min(0).max(999),
    category,
    color: z.enum(["sky", "indigo", "violet", "purple", "amber", "orange", "yellow", "teal", "emerald", "rose", "red", "slate"]),
    isDefault: checkbox,
    isActive: checkbox,
  }),
  admissionStage: z.object({ id, name: z.string().trim().min(2).max(80), order: z.coerce.number().int().min(0).max(999), category, isActive: checkbox }),
} as const;
export type MasterKind = keyof typeof MASTER_SCHEMAS;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40) || "stage";

export async function saveMaster(user: SessionUser, kind: MasterKind, raw: Record<string, unknown>) {
  assertCan(user, "admin.access");
  const parsed = MASTER_SCHEMAS[kind].safeParse(raw);
  if (!parsed.success) throw new DomainError(firstIssue(parsed.error));
  const { id: rowId, ...data } = parsed.data as { id?: string } & Record<string, unknown>;

  // Specialization form can name a course that doesn't exist yet: reuse a same-named one, else create it
  if (kind === "specialization") {
    const { newCourseName, ...rest } = data as { newCourseName?: string; courseId: string };
    if (rest.courseId === "__new__") {
      const courseName = newCourseName?.replace(/\s+/g, " ").trim();
      if (!courseName) throw new DomainError("Type the new course's name.");
      const existing = await db.course.findFirst({ where: { name: { equals: courseName, mode: "insensitive" } } });
      const course = existing ?? (await db.course.create({ data: { name: courseName } }));
      if (!existing) await audit({ actor: user, action: "master.course.create", entity: "Course", entityId: course.id, after: { name: course.name } });
      rest.courseId = course.id;
    }
    for (const k of Object.keys(data)) delete data[k];
    Object.assign(data, rest);
  }

  if (kind === "session") {
    const { startDate, endDate } = data as { startDate: Date | null; endDate: Date | null };
    if (startDate && endDate && endDate < startDate) throw new DomainError("End date must be on or after the start date.");
  }

  // The unique indexes are case-sensitive; also refuse "MBA" when "mba" exists so dropdowns don't show near-duplicates
  const field = kind === "lostReason" ? "label" : "name";
  const sameName = {
    [field]: { equals: data[field] as string, mode: "insensitive" as const },
    ...(rowId ? { id: { not: rowId } } : {}),
    ...(kind === "specialization" ? { courseId: data.courseId as string } : {}),
  };
  const finders: Record<MasterKind, (a: { where: object }) => Promise<unknown>> = {
    university: (a) => db.university.findFirst(a),
    course: (a) => db.course.findFirst(a),
    specialization: (a) => db.specialization.findFirst(a),
    session: (a) => db.admissionSession.findFirst(a),
    lostReason: (a) => db.lostReason.findFirst(a),
    leadStage: (a) => db.leadStage.findFirst(a),
    admissionStage: (a) => db.admissionStage.findFirst(a),
  };
  if (await finders[kind]({ where: sameName })) throw new DomainError(`"${String(data[field])}" already exists.`);

  try {
    let saved: { id: string };
    switch (kind) {
      case "university": {
        const d = data as z.infer<(typeof MASTER_SCHEMAS)["university"]>;
        const v = { ...d, shortName: d.shortName ?? null, city: d.city ?? null, state: d.state ?? null };
        saved = rowId ? await db.university.update({ where: { id: rowId }, data: v }) : await db.university.create({ data: v });
        break;
      }
      case "course": {
        const d = data as z.infer<(typeof MASTER_SCHEMAS)["course"]>;
        const v = { ...d, level: d.level ?? null, durationMonths: d.durationMonths ?? null };
        saved = rowId ? await db.course.update({ where: { id: rowId }, data: v }) : await db.course.create({ data: v });
        break;
      }
      case "specialization": {
        const d = data as z.infer<(typeof MASTER_SCHEMAS)["specialization"]>;
        saved = rowId ? await db.specialization.update({ where: { id: rowId }, data: d }) : await db.specialization.create({ data: d });
        break;
      }
      case "session": {
        const d = data as z.infer<(typeof MASTER_SCHEMAS)["session"]>;
        saved = rowId ? await db.admissionSession.update({ where: { id: rowId }, data: d }) : await db.admissionSession.create({ data: d });
        break;
      }
      case "lostReason": {
        const d = data as z.infer<(typeof MASTER_SCHEMAS)["lostReason"]>;
        saved = rowId ? await db.lostReason.update({ where: { id: rowId }, data: d }) : await db.lostReason.create({ data: d });
        break;
      }
      case "leadStage": {
        const d = data as z.infer<(typeof MASTER_SCHEMAS)["leadStage"]>;
        saved = await db.$transaction(async (tx) => {
          // Exactly one default (entry) stage
          if (d.isDefault) await tx.leadStage.updateMany({ where: rowId ? { id: { not: rowId } } : {}, data: { isDefault: false } });
          if (rowId) {
            const cur = await tx.leadStage.findUnique({ where: { id: rowId } });
            if (cur?.isDefault && !d.isDefault) throw new DomainError("Pick another stage as default before unsetting this one.");
            return tx.leadStage.update({ where: { id: rowId }, data: d });
          }
          return tx.leadStage.create({ data: { ...d, key: `${slug(d.name)}_${Date.now().toString(36)}` } });
        });
        break;
      }
      case "admissionStage": {
        const d = data as z.infer<(typeof MASTER_SCHEMAS)["admissionStage"]>;
        saved = rowId
          ? await db.admissionStage.update({ where: { id: rowId }, data: d })
          : await db.admissionStage.create({ data: { ...d, key: `${slug(d.name)}_${Date.now().toString(36)}` } });
        break;
      }
    }
    await audit({ actor: user, action: `master.${kind}.${rowId ? "update" : "create"}`, entity: kind, entityId: saved.id, after: data });
    return saved;
  } catch (e) {
    if (isUnique(e)) throw new DomainError("An entry with this name already exists.");
    throw e;
  }
}

// ───────────────────────────── Targets ─────────────────────────────

export async function targetSubjects(user: SessionUser) {
  assertCan(user, "users.manage");
  const centerFilter = user.role === "ADMIN" ? {} : { id: user.centerId ?? "__none__" };
  const [centers, counselors] = await Promise.all([
    db.center.findMany({ where: { ...centerFilter, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.user.findMany({
      where: { role: "COUNSELLOR", isActive: true, ...(user.role === "ADMIN" ? {} : { centerId: user.centerId ?? "__none__" }) },
      select: { id: true, name: true, center: { select: { code: true } } },
      orderBy: [{ centerId: "asc" }, { name: "asc" }],
    }),
  ]);
  return { centers, counselors };
}

/** Saves a month's targets. Form keys: `u:<userId>:leads|adm` and `c:<centerId>:leads|adm`. */
export async function saveTargets(user: SessionUser, period: string, fd: FormData) {
  const { centers, counselors } = await targetSubjects(user);
  const num = (k: string) => {
    const v = Number(fd.get(k) ?? 0);
    return Number.isFinite(v) && v >= 0 ? Math.min(Math.floor(v), 100_000) : 0;
  };
  const subjects = [
    ...counselors.map((c) => ({ userId: c.id, centerId: null as string | null, prefix: `u:${c.id}` })),
    ...centers.map((c) => ({ userId: null as string | null, centerId: c.id, prefix: `c:${c.id}` })),
  ];
  let saved = 0;
  await db.$transaction(async (tx) => {
    for (const s of subjects) {
      const leadsTarget = num(`${s.prefix}:leads`);
      const admissionsTarget = num(`${s.prefix}:adm`);
      // Postgres unique indexes treat NULLs as distinct, so look up explicitly instead of upsert
      const existing = await tx.target.findFirst({ where: { period, userId: s.userId, centerId: s.centerId } });
      if (existing) {
        if (!leadsTarget && !admissionsTarget) await tx.target.delete({ where: { id: existing.id } });
        else await tx.target.update({ where: { id: existing.id }, data: { leadsTarget, admissionsTarget } });
        saved++;
      } else if (leadsTarget || admissionsTarget) {
        await tx.target.create({ data: { period, userId: s.userId, centerId: s.centerId, leadsTarget, admissionsTarget } });
        saved++;
      }
    }
  });
  await audit({ actor: user, action: "targets.save", entity: "Target", entityId: period, after: { period, rows: saved } });
  return saved;
}

// ───────────────────────────── Audit log ─────────────────────────────

export const AUDIT_PAGE_SIZE = 50;

export async function listAudit(user: SessionUser, f: { action?: string; entity?: string; actor?: string; page: number }) {
  assertCan(user, "audit.view");
  if (user.role !== "ADMIN" && user.role !== "CENTER") throw new ForbiddenError();
  const and: Prisma.AuditLogWhereInput[] = [];
  if (user.role === "CENTER") and.push({ centerId: user.centerId ?? "__none__" });
  if (f.action) and.push({ action: { startsWith: f.action } });
  if (f.entity) and.push({ entity: f.entity });
  if (f.actor) and.push({ actorId: f.actor });
  const where = { AND: and };
  const [rows, total, entities] = await Promise.all([
    db.auditLog.findMany({
      where,
      include: { actor: { select: { name: true, email: true } } },
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
    }),
    db.auditLog.count({ where }),
    db.auditLog.groupBy({ by: ["entity"], where: user.role === "CENTER" ? { centerId: user.centerId ?? "__none__" } : {} }),
  ]);
  return { rows, total, pages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)), entities: entities.map((e) => e.entity).sort() };
}
