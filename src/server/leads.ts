import { Prisma, type ActivityType, type Lead } from "@prisma/client";
import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { assertCan, can, counselorScope, ForbiddenError, leadScope } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { fromDateTimeLocalIST, istDateStart, istDayBounds, normalizeEmail, normalizePhone } from "@/lib/utils";
import type { BulkAction, LeadFilters, LeadInput } from "@/lib/validators";

export class DomainError extends Error {
  constructor(
    message: string,
    public fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

type Tx = Prisma.TransactionClient;

const CONTACT_TYPES: ActivityType[] = ["CALL", "WHATSAPP", "EMAIL", "SMS", "MEETING"];
const VALID_PRIORITIES = ["HOT", "WARM", "COLD"] as const;
const VALID_SOURCES = [
  "META_ADS", "FACEBOOK", "INSTAGRAM", "WEBSITE", "WHATSAPP", "GOOGLE", "ORGANIC",
  "STUDENT_REFERRAL", "BUSINESS_PARTNER", "CALLING", "WALK_IN", "OTHER",
] as const;

// ───────────────────────────── Queries ─────────────────────────────

export function buildLeadWhere(user: SessionUser, f: LeadFilters): Prisma.LeadWhereInput {
  const and: Prisma.LeadWhereInput[] = [leadScope(user)];

  if (f.q) {
    const q = f.q;
    const digits = q.replace(/\D/g, "");
    const or: Prisma.LeadWhereInput[] = [
      { fullName: { contains: q, mode: "insensitive" } },
      { leadCode: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
      { city: { contains: q, mode: "insensitive" } },
    ];
    if (digits.length >= 4) {
      or.push({ mobileNorm: { contains: digits } }, { whatsappNorm: { contains: digits } });
    }
    and.push({ OR: or });
  }
  if (f.center && user.role === "SUPER_ADMIN") and.push({ centerId: f.center });
  if (f.counselor && user.role !== "COUNSELOR" && user.role !== "PARTNER") {
    and.push(f.counselor === "none" ? { counselorId: null } : { counselorId: f.counselor });
  }
  if (f.partner && user.role !== "PARTNER") and.push({ partnerId: f.partner });
  if (f.stage.length) and.push({ stageId: { in: f.stage } });
  const prios = f.priority.filter((p): p is (typeof VALID_PRIORITIES)[number] =>
    (VALID_PRIORITIES as readonly string[]).includes(p),
  );
  if (prios.length) and.push({ priority: { in: prios } });
  const sources = f.source.filter((s): s is (typeof VALID_SOURCES)[number] =>
    (VALID_SOURCES as readonly string[]).includes(s),
  );
  if (sources.length) and.push({ source: { in: sources } });
  if (f.mode === "ONLINE" || f.mode === "DISTANCE" || f.mode === "REGULAR") and.push({ studyMode: f.mode });
  if (f.course) and.push({ courseId: f.course });
  if (f.university) and.push({ universityId: f.university });
  if (f.state) and.push({ state: f.state });
  if (f.dup) and.push({ isDuplicate: true });

  const from = istDateStart(f.from);
  const toStart = istDateStart(f.to);
  if (from || toStart) {
    and.push({
      createdAt: {
        ...(from ? { gte: from } : {}),
        ...(toStart ? { lt: new Date(toStart.getTime() + 86_400_000) } : {}),
      },
    });
  }

  if (f.fu) {
    const now = new Date();
    const today = istDayBounds();
    if (f.fu === "overdue") and.push({ nextFollowUpAt: { lt: now } });
    if (f.fu === "today") and.push({ nextFollowUpAt: { gte: today.start, lt: today.end } });
    if (f.fu === "upcoming") and.push({ nextFollowUpAt: { gte: today.end } });
    if (f.fu === "none") and.push({ nextFollowUpAt: null });
  }

  return { AND: and };
}

export const leadListInclude = {
  center: { select: { id: true, name: true, code: true } },
  counselor: { select: { id: true, name: true } },
  partner: { select: { id: true, name: true, organizationName: true } },
  stage: { select: { id: true, name: true, color: true, category: true } },
  course: { select: { id: true, name: true } },
  specialization: { select: { id: true, name: true } },
  university: { select: { id: true, name: true, shortName: true } },
} satisfies Prisma.LeadInclude;

export type LeadListRow = Prisma.LeadGetPayload<{ include: typeof leadListInclude }>;

function orderBy(f: LeadFilters): Prisma.LeadOrderByWithRelationInput[] {
  const nullable = f.sort === "nextFollowUpAt" || f.sort === "lastContactedAt";
  const primary = (
    nullable ? { [f.sort]: { sort: f.dir, nulls: "last" } } : { [f.sort]: f.dir }
  ) as Prisma.LeadOrderByWithRelationInput;
  return [primary, { id: "desc" }];
}

export async function listLeads(user: SessionUser, f: LeadFilters) {
  const where = buildLeadWhere(user, f);
  const [rows, total] = await Promise.all([
    db.lead.findMany({
      where,
      include: leadListInclude,
      orderBy: orderBy(f),
      skip: (f.page - 1) * f.size,
      take: f.size,
    }),
    db.lead.count({ where }),
  ]);
  return { rows, total, pages: Math.max(1, Math.ceil(total / f.size)) };
}

export async function getLeadForUser(user: SessionUser, id: string) {
  return db.lead.findFirst({
    where: { AND: [{ id }, leadScope(user)] },
    include: {
      ...leadListInclude,
      session: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
      duplicateOf: { select: { id: true, leadCode: true, centerId: true, fullName: true } },
      followUps: {
        orderBy: [{ status: "asc" }, { dueAt: "asc" }],
        include: { assignedTo: { select: { name: true } } },
        take: 50,
      },
      activities: {
        orderBy: { createdAt: "desc" },
        include: { user: { select: { name: true } } },
        take: 100,
      },
    },
  });
}

/** Dropdown data for forms and filters, limited to what the user may pick. */
export async function getLeadFormOptions(user: SessionUser) {
  const centerWhere: Prisma.CenterWhereInput =
    user.role === "SUPER_ADMIN" ? { isActive: true } : { id: user.centerId ?? "__none__" };
  const partnerWhere: Prisma.UserWhereInput =
    user.role === "SUPER_ADMIN"
      ? { role: "PARTNER", isActive: true }
      : user.role === "CENTER_ADMIN"
        ? { role: "PARTNER", isActive: true, centerId: user.centerId }
        : { id: "__none__" };

  const [centers, counselors, partners, stages, courses, universities, sessions, lostReasons] = await Promise.all([
    db.center.findMany({ where: centerWhere, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    db.user.findMany({
      where: counselorScope(user),
      select: { id: true, name: true, centerId: true },
      orderBy: { name: "asc" },
    }),
    db.user.findMany({
      where: partnerWhere,
      select: { id: true, name: true, organizationName: true },
      orderBy: { name: "asc" },
    }),
    db.leadStage.findMany({ where: { isActive: true }, orderBy: { order: "asc" } }),
    db.course.findMany({
      where: { isActive: true },
      select: { id: true, name: true, specializations: { where: { isActive: true }, select: { id: true, name: true } } },
      orderBy: { name: "asc" },
    }),
    db.university.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.admissionSession.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { startDate: "asc" } }),
    db.lostReason.findMany({ where: { isActive: true }, select: { label: true }, orderBy: { label: "asc" } }),
  ]);
  return { centers, counselors, partners, stages, courses, universities, sessions, lostReasons };
}
export type LeadFormOptions = Awaited<ReturnType<typeof getLeadFormOptions>>;

// ───────────────────────────── Helpers ─────────────────────────────

async function nextLeadCode(tx: Tx): Promise<string> {
  const year = new Date().getFullYear();
  const key = `lead-${year}`;
  const c = await tx.counter.upsert({
    where: { key },
    create: { key, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `NG-${year}-${String(c.value).padStart(6, "0")}`;
}

export async function findDuplicate(
  tx: Tx,
  keys: { mobileNorm: string | null; whatsappNorm: string | null; emailNorm: string | null },
  excludeId?: string,
) {
  const phones = [keys.mobileNorm, keys.whatsappNorm].filter((x): x is string => !!x && x.length === 10);
  const or: Prisma.LeadWhereInput[] = [];
  if (phones.length) or.push({ mobileNorm: { in: phones } }, { whatsappNorm: { in: phones } });
  if (keys.emailNorm) or.push({ emailNorm: keys.emailNorm });
  if (!or.length) return null;
  // Global search on purpose (duplicates across centers) — result is never exposed outside scope.
  return tx.lead.findFirst({
    where: { deletedAt: null, OR: or, ...(excludeId ? { id: { not: excludeId } } : {}) },
    orderBy: { createdAt: "asc" },
    select: { id: true, leadCode: true, centerId: true, counselorId: true, partnerId: true, duplicateOfId: true },
  });
}

async function validateCounselor(tx: Tx, counselorId: string, centerId: string) {
  const c = await tx.user.findFirst({
    where: { id: counselorId, role: "COUNSELOR", isActive: true, centerId },
    select: { id: true },
  });
  if (!c) throw new DomainError("Selected counselor is not active in this lead's center.", { counselorId: ["Invalid counselor for this center"] });
}

async function validateCenter(tx: Tx, centerId: string) {
  const c = await tx.center.findFirst({ where: { id: centerId, isActive: true }, select: { id: true } });
  if (!c) throw new DomainError("Center not found or inactive.", { centerId: ["Select an active center"] });
}

async function validateMasters(tx: Tx, input: Pick<LeadInput, "courseId" | "specializationId">) {
  if (input.specializationId) {
    const s = await tx.specialization.findUnique({ where: { id: input.specializationId }, select: { courseId: true } });
    if (!s || (input.courseId && s.courseId !== input.courseId)) {
      throw new DomainError("Specialization does not belong to the selected course.", {
        specializationId: ["Does not match course"],
      });
    }
  }
}

async function defaultCenterForPartner(tx: Tx, user: SessionUser): Promise<string> {
  if (user.centerId) return user.centerId;
  const c = await tx.center.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!c) throw new DomainError("No active center is configured.");
  return c.id;
}

export async function syncNextFollowUp(tx: Tx, leadId: string) {
  const next = await tx.followUp.findFirst({
    where: { leadId, status: "PENDING" },
    orderBy: { dueAt: "asc" },
    select: { dueAt: true },
  });
  await tx.lead.update({ where: { id: leadId }, data: { nextFollowUpAt: next?.dueAt ?? null } });
}

async function getScopedLeadOrThrow(user: SessionUser, id: string, tx: Tx = db) {
  const lead = await tx.lead.findFirst({ where: { AND: [{ id }, leadScope(user)] }, include: { stage: true } });
  if (!lead) throw new DomainError("Lead not found.");
  return lead;
}

// ───────────────────────────── Create / update ─────────────────────────────

export type CreateLeadResult = { lead: Lead; duplicateVisible: { id: string; leadCode: string } | null; isDuplicate: boolean };

export async function createLead(user: SessionUser, input: LeadInput, opts: { viaImport?: boolean } = {}): Promise<CreateLeadResult> {
  assertCan(user, "lead.create");

  const result = await db.$transaction(async (tx) => {
    // ── resolve ownership per role
    let centerId: string;
    let counselorId: string | null = null;
    let partnerId: string | null = null;
    let source = input.source;

    switch (user.role) {
      case "SUPER_ADMIN":
        if (!input.centerId) throw new DomainError("Select a center.", { centerId: ["Center is required"] });
        centerId = input.centerId;
        await validateCenter(tx, centerId);
        counselorId = input.counselorId ?? null;
        partnerId = input.partnerId ?? null;
        break;
      case "CENTER_ADMIN":
        if (!user.centerId) throw new ForbiddenError("Your account is not linked to a center.");
        centerId = user.centerId;
        counselorId = input.counselorId ?? null;
        partnerId = input.partnerId ?? null;
        break;
      case "COUNSELOR":
        if (!user.centerId) throw new ForbiddenError("Your account is not linked to a center.");
        centerId = user.centerId;
        counselorId = user.id;
        break;
      case "PARTNER":
        centerId = await defaultCenterForPartner(tx, user);
        partnerId = user.id;
        source = "BUSINESS_PARTNER";
        break;
      default:
        throw new ForbiddenError();
    }
    if (counselorId && user.role !== "COUNSELOR") await validateCounselor(tx, counselorId, centerId);
    if (partnerId && user.role !== "PARTNER") {
      const p = await tx.user.findFirst({ where: { id: partnerId, role: "PARTNER", isActive: true }, select: { id: true } });
      if (!p) throw new DomainError("Invalid business partner.", { partnerId: ["Invalid partner"] });
    }
    await validateMasters(tx, input);

    // ── stage
    let stageId = input.stageId;
    if (!stageId || user.role === "PARTNER") {
      const def = await tx.leadStage.findFirst({ where: { isDefault: true }, select: { id: true } });
      if (!def) throw new DomainError("No default lead stage configured.");
      stageId = def.id;
    }
    const stage = await tx.leadStage.findUnique({ where: { id: stageId } });
    if (!stage) throw new DomainError("Invalid stage.", { stageId: ["Invalid stage"] });
    if (stage.category === "LOST" && !input.lostReason) {
      throw new DomainError("Lost reason is required for this stage.", { lostReason: ["Required for lost stages"] });
    }

    // ── duplicates
    const mobileNorm = normalizePhone(input.mobile)!;
    const whatsappNorm = normalizePhone(input.whatsapp ?? input.mobile);
    const emailNorm = normalizeEmail(input.email);
    const dup = await findDuplicate(tx, { mobileNorm, whatsappNorm, emailNorm });
    const original = dup ? (dup.duplicateOfId ? { id: dup.duplicateOfId } : dup) : null;

    const nextFollowUpAt = user.role === "PARTNER" ? null : fromDateTimeLocalIST(input.nextFollowUpAt);
    const leadCode = await nextLeadCode(tx);

    const lead = await tx.lead.create({
      data: {
        leadCode,
        fullName: input.fullName,
        mobile: input.mobile,
        mobileNorm,
        whatsapp: input.whatsapp ?? input.mobile,
        whatsappNorm,
        email: input.email ?? null,
        emailNorm,
        city: input.city ?? null,
        state: input.state ?? null,
        qualification: input.qualification ?? null,
        passingYear: input.passingYear ?? null,
        courseId: input.courseId ?? null,
        specializationId: input.specializationId ?? null,
        universityId: input.universityId ?? null,
        sessionId: user.role === "PARTNER" ? null : (input.sessionId ?? null),
        studyMode: input.studyMode ?? null,
        source,
        campaignName: input.campaignName ?? null,
        utmSource: input.utmSource ?? null,
        utmMedium: input.utmMedium ?? null,
        utmCampaign: input.utmCampaign ?? null,
        centerId,
        counselorId,
        partnerId,
        createdById: user.id,
        stageId: stage.id,
        priority: user.role === "PARTNER" ? "WARM" : input.priority,
        careerGoals: input.careerGoals ?? null,
        counsellingNotes: user.role === "PARTNER" ? null : (input.counsellingNotes ?? null),
        lostReason: stage.category === "LOST" ? (input.lostReason ?? null) : null,
        consentSource: input.consentSource ?? null,
        isDuplicate: !!original,
        duplicateOfId: original?.id ?? null,
      },
    });

    await tx.activity.create({
      data: {
        leadId: lead.id,
        userId: user.id,
        type: "SYSTEM",
        notes: opts.viaImport ? "Lead imported from CSV" : "Lead created",
        internal: false,
        meta: original ? { duplicateOf: original.id } : undefined,
      },
    });

    if (nextFollowUpAt) {
      await tx.followUp.create({
        data: {
          leadId: lead.id,
          assignedToId: counselorId ?? user.id,
          createdById: user.id,
          dueAt: nextFollowUpAt,
          type: "CALL",
          notes: "Initial follow-up",
        },
      });
      await syncNextFollowUp(tx, lead.id);
    }

    // Only reveal the duplicate if the user is allowed to see it
    let duplicateVisible: CreateLeadResult["duplicateVisible"] = null;
    if (original) {
      const visible = await tx.lead.findFirst({
        where: { AND: [{ id: original.id }, leadScope(user)] },
        select: { id: true, leadCode: true },
      });
      duplicateVisible = visible;
    }
    return { lead, duplicateVisible, isDuplicate: !!original };
  });

  if (!opts.viaImport) {
    await audit({ actor: user, action: "lead.create", entity: "Lead", entityId: result.lead.id, centerId: result.lead.centerId, after: result.lead });
  }
  return result;
}

export async function updateLead(user: SessionUser, id: string, input: LeadInput) {
  assertCan(user, "lead.update");

  const { before, after } = await db.$transaction(async (tx) => {
    const before = await getScopedLeadOrThrow(user, id, tx);
    const activities: Prisma.ActivityCreateManyInput[] = [];

    // ── ownership changes
    let centerId = before.centerId;
    let counselorId = before.counselorId;
    let partnerId = before.partnerId;

    if (can(user, "lead.transfer") && input.centerId && input.centerId !== before.centerId) {
      await validateCenter(tx, input.centerId);
      centerId = input.centerId;
      activities.push({ leadId: id, userId: user.id, type: "TRANSFER", notes: "Center changed", meta: { from: before.centerId, to: centerId } });
    }
    if (can(user, "lead.assign")) {
      const requested = input.counselorId ?? null;
      if (requested) await validateCounselor(tx, requested, centerId);
      if (requested !== before.counselorId) {
        counselorId = requested;
        activities.push({ leadId: id, userId: user.id, type: "ASSIGNMENT", notes: requested ? "Counselor assigned" : "Counselor removed", meta: { from: before.counselorId, to: requested } });
        if (requested) {
          await tx.followUp.updateMany({ where: { leadId: id, status: "PENDING" }, data: { assignedToId: requested } });
        }
      }
      partnerId = input.partnerId ?? null;
      if (partnerId && partnerId !== before.partnerId) {
        const p = await tx.user.findFirst({ where: { id: partnerId, role: "PARTNER" }, select: { id: true } });
        if (!p) throw new DomainError("Invalid business partner.", { partnerId: ["Invalid partner"] });
      }
    } else if (centerId !== before.centerId) {
      counselorId = null;
    }
    // transfer without a valid counselor for the new center → unassign
    if (centerId !== before.centerId && counselorId) {
      const ok = await tx.user.findFirst({ where: { id: counselorId, centerId, role: "COUNSELOR", isActive: true }, select: { id: true } });
      if (!ok) counselorId = null;
    }

    await validateMasters(tx, input);

    // ── stage & priority
    let stageId = before.stageId;
    let lostReason = before.lostReason;
    let closed = false;
    if (input.stageId && input.stageId !== before.stageId) {
      const stage = await tx.leadStage.findUnique({ where: { id: input.stageId } });
      if (!stage) throw new DomainError("Invalid stage.", { stageId: ["Invalid stage"] });
      if (stage.category === "LOST" && !input.lostReason) {
        throw new DomainError("Lost reason is required for this stage.", { lostReason: ["Required for lost stages"] });
      }
      stageId = stage.id;
      lostReason = stage.category === "LOST" ? (input.lostReason ?? null) : null;
      closed = stage.category !== "OPEN";
      activities.push({ leadId: id, userId: user.id, type: "STATUS_CHANGE", internal: false, notes: `${before.stage.name} → ${stage.name}`, meta: { from: before.stageId, to: stage.id } });
    } else if (before.stage.category === "LOST") {
      lostReason = input.lostReason ?? before.lostReason;
    }
    if (input.priority !== before.priority) {
      activities.push({ leadId: id, userId: user.id, type: "PRIORITY_CHANGE", notes: `${before.priority} → ${input.priority}` });
    }

    // ── duplicates (re-check when contact details change)
    const mobileNorm = normalizePhone(input.mobile)!;
    const whatsappNorm = normalizePhone(input.whatsapp ?? input.mobile);
    const emailNorm = normalizeEmail(input.email);
    let isDuplicate = before.isDuplicate;
    let duplicateOfId = before.duplicateOfId;
    if (mobileNorm !== before.mobileNorm || whatsappNorm !== before.whatsappNorm || emailNorm !== before.emailNorm) {
      const dup = await findDuplicate(tx, { mobileNorm, whatsappNorm, emailNorm }, id);
      // only flag as duplicate of an OLDER lead
      const older = dup && dup.id !== id ? dup : null;
      isDuplicate = !!older;
      duplicateOfId = older ? (older.duplicateOfId ?? older.id) : null;
      if (duplicateOfId === id) {
        isDuplicate = false;
        duplicateOfId = null;
      }
    }

    const after = await tx.lead.update({
      where: { id },
      data: {
        fullName: input.fullName,
        mobile: input.mobile,
        mobileNorm,
        whatsapp: input.whatsapp ?? input.mobile,
        whatsappNorm,
        email: input.email ?? null,
        emailNorm,
        city: input.city ?? null,
        state: input.state ?? null,
        qualification: input.qualification ?? null,
        passingYear: input.passingYear ?? null,
        courseId: input.courseId ?? null,
        specializationId: input.specializationId ?? null,
        universityId: input.universityId ?? null,
        sessionId: input.sessionId ?? null,
        studyMode: input.studyMode ?? null,
        source: input.source,
        campaignName: input.campaignName ?? null,
        utmSource: input.utmSource ?? null,
        utmMedium: input.utmMedium ?? null,
        utmCampaign: input.utmCampaign ?? null,
        centerId,
        counselorId,
        partnerId,
        stageId,
        priority: input.priority,
        careerGoals: input.careerGoals ?? null,
        counsellingNotes: input.counsellingNotes ?? null,
        lostReason,
        consentSource: input.consentSource ?? null,
        isDuplicate,
        duplicateOfId,
      },
    });
    if (activities.length) await tx.activity.createMany({ data: activities });
    if (closed) {
      await tx.followUp.updateMany({ where: { leadId: id, status: "PENDING" }, data: { status: "CANCELLED" } });
      await syncNextFollowUp(tx, id);
    }
    return { before, after };
  });

  await audit({ actor: user, action: "lead.update", entity: "Lead", entityId: id, centerId: after.centerId, before, after });
  return after;
}

// ───────────────────────────── Stage, activities, follow-ups ─────────────────────────────

export async function changeStage(user: SessionUser, leadId: string, stageId: string, lostReason?: string, note?: string) {
  assertCan(user, "lead.update");
  const res = await db.$transaction(async (tx) => {
    const lead = await getScopedLeadOrThrow(user, leadId, tx);
    const stage = await tx.leadStage.findUnique({ where: { id: stageId } });
    if (!stage) throw new DomainError("Invalid stage.");
    if (stage.id === lead.stageId) return lead;
    if (stage.category === "LOST" && !lostReason) {
      throw new DomainError("Lost reason is required.", { lostReason: ["Required"] });
    }
    const updated = await tx.lead.update({
      where: { id: leadId },
      data: { stageId, lostReason: stage.category === "LOST" ? lostReason : null },
    });
    await tx.activity.create({
      data: {
        leadId,
        userId: user.id,
        type: "STATUS_CHANGE",
        internal: false,
        notes: `${lead.stage.name} → ${stage.name}${lostReason ? ` (${lostReason})` : ""}${note ? ` — ${note}` : ""}`,
        meta: { from: lead.stageId, to: stageId },
      },
    });
    // Closing a lead cancels its pending follow-ups
    if (stage.category !== "OPEN") {
      await tx.followUp.updateMany({ where: { leadId, status: "PENDING" }, data: { status: "CANCELLED" } });
      await syncNextFollowUp(tx, leadId);
    }
    return updated;
  });
  await audit({ actor: user, action: "lead.stage", entity: "Lead", entityId: leadId, centerId: res.centerId, after: { stageId, lostReason } });
  return res;
}

export async function logActivity(
  user: SessionUser,
  input: { leadId: string; type: ActivityType; outcome?: string; notes?: string; shareWithPartner?: boolean },
) {
  assertCan(user, "lead.update");
  await db.$transaction(async (tx) => {
    await getScopedLeadOrThrow(user, input.leadId, tx);
    await tx.activity.create({
      data: {
        leadId: input.leadId,
        userId: user.id,
        type: input.type,
        outcome: input.outcome ?? null,
        notes: input.notes ?? null,
        internal: !input.shareWithPartner,
      },
    });
    if (CONTACT_TYPES.includes(input.type)) {
      await tx.lead.update({ where: { id: input.leadId }, data: { lastContactedAt: new Date() } });
    }
  });
}

export async function scheduleFollowUp(
  user: SessionUser,
  input: { leadId: string; dueAt: string; type: "CALL" | "WHATSAPP" | "EMAIL" | "MEETING" | "VISIT"; notes?: string },
) {
  assertCan(user, "followup.manage");
  const due = fromDateTimeLocalIST(input.dueAt);
  if (!due) throw new DomainError("Invalid date/time.", { dueAt: ["Invalid date/time"] });
  await db.$transaction(async (tx) => {
    const lead = await getScopedLeadOrThrow(user, input.leadId, tx);
    if (lead.stage.category !== "OPEN") throw new DomainError("This lead is closed. Reopen it before scheduling follow-ups.");
    await tx.followUp.create({
      data: {
        leadId: lead.id,
        assignedToId: lead.counselorId ?? user.id,
        createdById: user.id,
        dueAt: due,
        type: input.type,
        notes: input.notes ?? null,
      },
    });
    await tx.activity.create({
      data: { leadId: lead.id, userId: user.id, type: "FOLLOW_UP", internal: false, notes: `Follow-up scheduled (${input.type.toLowerCase()})`, meta: { dueAt: due.toISOString() } },
    });
    await syncNextFollowUp(tx, lead.id);
  });
}

export async function completeFollowUp(
  user: SessionUser,
  input: { followUpId: string; outcome: string; nextDueAt?: string; nextType?: "CALL" | "WHATSAPP" | "EMAIL" | "MEETING" | "VISIT" },
) {
  assertCan(user, "followup.manage");
  await db.$transaction(async (tx) => {
    const fu = await tx.followUp.findUnique({ where: { id: input.followUpId } });
    if (!fu || fu.status !== "PENDING") throw new DomainError("Follow-up not found or already closed.");
    const lead = await getScopedLeadOrThrow(user, fu.leadId, tx);
    await tx.followUp.update({ where: { id: fu.id }, data: { status: "DONE", outcome: input.outcome, completedAt: new Date() } });
    await tx.activity.create({
      data: { leadId: lead.id, userId: user.id, type: fu.type === "VISIT" ? "MEETING" : fu.type, outcome: "Follow-up completed", notes: input.outcome },
    });
    await tx.lead.update({ where: { id: lead.id }, data: { lastContactedAt: new Date() } });
    const nextDue = fromDateTimeLocalIST(input.nextDueAt);
    if (nextDue && lead.stage.category === "OPEN") {
      await tx.followUp.create({
        data: { leadId: lead.id, assignedToId: lead.counselorId ?? user.id, createdById: user.id, dueAt: nextDue, type: input.nextType ?? "CALL" },
      });
    }
    await syncNextFollowUp(tx, lead.id);
  });
}

export async function cancelFollowUp(user: SessionUser, followUpId: string) {
  assertCan(user, "followup.manage");
  await db.$transaction(async (tx) => {
    const fu = await tx.followUp.findUnique({ where: { id: followUpId } });
    if (!fu || fu.status !== "PENDING") throw new DomainError("Follow-up not found or already closed.");
    await getScopedLeadOrThrow(user, fu.leadId, tx);
    await tx.followUp.update({ where: { id: followUpId }, data: { status: "CANCELLED" } });
    await syncNextFollowUp(tx, fu.leadId);
  });
}

// ───────────────────────────── Bulk actions ─────────────────────────────

export async function runBulkAction(user: SessionUser, action: BulkAction): Promise<{ updated: number; skipped: number }> {
  assertCan(user, "lead.bulk");
  if ((action.action === "transfer" || action.action === "delete") && user.role !== "SUPER_ADMIN") {
    throw new ForbiddenError();
  }
  const ids = Array.from(new Set(action.ids)).slice(0, 500);
  const leads = await db.lead.findMany({
    where: { AND: [{ id: { in: ids } }, leadScope(user)] },
    select: { id: true, centerId: true, stageId: true, priority: true, counselorId: true },
  });
  let updated = 0;

  await db.$transaction(
    async (tx) => {
      switch (action.action) {
        case "assign": {
          const c = await tx.user.findFirst({ where: { AND: [{ id: action.counselorId }, counselorScope(user)] }, select: { id: true, centerId: true, name: true } });
          if (!c) throw new DomainError("Invalid counselor.");
          const eligible = leads.filter((l) => l.centerId === c.centerId && l.counselorId !== c.id).map((l) => l.id);
          if (!eligible.length) break;
          await tx.lead.updateMany({ where: { id: { in: eligible } }, data: { counselorId: c.id } });
          await tx.followUp.updateMany({ where: { leadId: { in: eligible }, status: "PENDING" }, data: { assignedToId: c.id } });
          await tx.activity.createMany({ data: eligible.map((leadId) => ({ leadId, userId: user.id, type: "ASSIGNMENT" as const, notes: `Assigned to ${c.name} (bulk)` })) });
          updated = eligible.length;
          break;
        }
        case "unassign": {
          const eligible = leads.filter((l) => l.counselorId).map((l) => l.id);
          await tx.lead.updateMany({ where: { id: { in: eligible } }, data: { counselorId: null } });
          await tx.activity.createMany({ data: eligible.map((leadId) => ({ leadId, userId: user.id, type: "ASSIGNMENT" as const, notes: "Counselor removed (bulk)" })) });
          updated = eligible.length;
          break;
        }
        case "transfer": {
          await validateCenter(tx, action.centerId);
          const eligible = leads.filter((l) => l.centerId !== action.centerId).map((l) => l.id);
          await tx.lead.updateMany({ where: { id: { in: eligible } }, data: { centerId: action.centerId, counselorId: null } });
          await tx.activity.createMany({ data: eligible.map((leadId) => ({ leadId, userId: user.id, type: "TRANSFER" as const, notes: "Transferred to another center (bulk)", meta: { to: action.centerId } })) });
          updated = eligible.length;
          break;
        }
        case "stage": {
          const stage = await tx.leadStage.findUnique({ where: { id: action.stageId } });
          if (!stage) throw new DomainError("Invalid stage.");
          if (stage.category === "LOST" && !action.lostReason) throw new DomainError("Lost reason is required for this stage.");
          const eligible = leads.filter((l) => l.stageId !== stage.id).map((l) => l.id);
          await tx.lead.updateMany({
            where: { id: { in: eligible } },
            data: { stageId: stage.id, lostReason: stage.category === "LOST" ? action.lostReason : null },
          });
          await tx.activity.createMany({ data: eligible.map((leadId) => ({ leadId, userId: user.id, type: "STATUS_CHANGE" as const, internal: false, notes: `Stage set to ${stage.name} (bulk)` })) });
          if (stage.category !== "OPEN") {
            await tx.followUp.updateMany({ where: { leadId: { in: eligible }, status: "PENDING" }, data: { status: "CANCELLED" } });
            await tx.lead.updateMany({ where: { id: { in: eligible } }, data: { nextFollowUpAt: null } });
          }
          updated = eligible.length;
          break;
        }
        case "priority": {
          const eligible = leads.filter((l) => l.priority !== action.priority).map((l) => l.id);
          await tx.lead.updateMany({ where: { id: { in: eligible } }, data: { priority: action.priority } });
          await tx.activity.createMany({ data: eligible.map((leadId) => ({ leadId, userId: user.id, type: "PRIORITY_CHANGE" as const, notes: `Priority set to ${action.priority} (bulk)` })) });
          updated = eligible.length;
          break;
        }
        case "delete": {
          const r = await tx.lead.updateMany({ where: { id: { in: leads.map((l) => l.id) } }, data: { deletedAt: new Date() } });
          updated = r.count;
          break;
        }
      }
    },
    { timeout: 30_000 },
  );

  await audit({ actor: user, action: `lead.bulk.${action.action}`, entity: "Lead", after: { ...action, ids: leads.map((l) => l.id), updated } });
  return { updated, skipped: ids.length - updated };
}
