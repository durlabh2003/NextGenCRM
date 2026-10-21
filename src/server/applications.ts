import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { assertCan, leadScope } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import type { ApplicationInput, ApplicationUpdate } from "@/lib/validators";
import { changeStage, DomainError } from "./leads";

export const applicationInclude = {
  lead: { select: { id: true, leadCode: true, fullName: true, centerId: true, center: { select: { code: true } }, counselor: { select: { name: true } } } },
  university: { select: { id: true, name: true } },
  course: { select: { id: true, name: true } },
  specialization: { select: { id: true, name: true } },
  session: { select: { id: true, name: true } },
  stage: true,
} satisfies Prisma.ApplicationInclude;

export type ApplicationRow = Prisma.ApplicationGetPayload<{ include: typeof applicationInclude }>;

export type ApplicationFilters = { q?: string; stage?: string; university?: string; center?: string; page: number };

/** Applications are visible exactly when their lead is (same scope rules). */
export function applicationScope(user: SessionUser): Prisma.ApplicationWhereInput {
  return { lead: leadScope(user) };
}

export function buildApplicationWhere(user: SessionUser, f: ApplicationFilters): Prisma.ApplicationWhereInput {
  const and: Prisma.ApplicationWhereInput[] = [applicationScope(user)];
  if (f.q) {
    and.push({
      OR: [
        { applicationNo: { contains: f.q, mode: "insensitive" } },
        { enrollmentNo: { contains: f.q, mode: "insensitive" } },
        { lead: { fullName: { contains: f.q, mode: "insensitive" } } },
        { lead: { leadCode: { contains: f.q, mode: "insensitive" } } },
      ],
    });
  }
  if (f.stage) and.push({ stageId: f.stage });
  if (f.university) and.push({ universityId: f.university });
  if (f.center && user.role === "SUPER_ADMIN") and.push({ lead: { centerId: f.center } });
  return { AND: and };
}

export const APPLICATIONS_PAGE_SIZE = 50;

export async function listApplications(user: SessionUser, f: ApplicationFilters) {
  const where = buildApplicationWhere(user, f);
  const [rows, total, byStage] = await Promise.all([
    db.application.findMany({
      where,
      include: applicationInclude,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      skip: (f.page - 1) * APPLICATIONS_PAGE_SIZE,
      take: APPLICATIONS_PAGE_SIZE,
    }),
    db.application.count({ where }),
    db.application.groupBy({ by: ["stageId"], where: applicationScope(user), _count: { _all: true } }),
  ]);
  return { rows, total, pages: Math.max(1, Math.ceil(total / APPLICATIONS_PAGE_SIZE)), byStage };
}

export async function getApplicationOptions() {
  const [universities, courses, sessions, stages] = await Promise.all([
    db.university.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.course.findMany({
      where: { isActive: true },
      select: { id: true, name: true, specializations: { where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } } },
      orderBy: { name: "asc" },
    }),
    db.admissionSession.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { startDate: "asc" } }),
    db.admissionStage.findMany({ where: { isActive: true }, orderBy: { order: "asc" } }),
  ]);
  return { universities, courses, sessions, stages };
}
export type ApplicationOptions = Awaited<ReturnType<typeof getApplicationOptions>>;

async function scopedLead(user: SessionUser, leadId: string) {
  const lead = await db.lead.findFirst({ where: { AND: [{ id: leadId }, leadScope(user)] }, include: { stage: true } });
  if (!lead) throw new DomainError("Lead not found.");
  return lead;
}

/** Confirming an application moves its lead to the won ("Admission Confirmed") lead stage. */
async function promoteLeadIfConfirmed(user: SessionUser, leadId: string, note: string) {
  const lead = await scopedLead(user, leadId);
  if (lead.stage.category === "WON") return;
  const won = await db.leadStage.findFirst({ where: { category: "WON", isActive: true }, orderBy: { order: "asc" } });
  if (won) await changeStage(user, leadId, won.id, undefined, note);
}

export async function createApplication(user: SessionUser, input: ApplicationInput) {
  assertCan(user, "application.manage");
  const lead = await scopedLead(user, input.leadId);

  const [university, course, stage] = await Promise.all([
    db.university.findUnique({ where: { id: input.universityId } }),
    db.course.findUnique({ where: { id: input.courseId }, include: { specializations: { select: { id: true } } } }),
    input.stageId
      ? db.admissionStage.findUnique({ where: { id: input.stageId } })
      : db.admissionStage.findFirst({ where: { isActive: true, category: "OPEN" }, orderBy: { order: "asc" } }),
  ]);
  if (!university) throw new DomainError("Pick a university.", { universityId: ["Required"] });
  if (!course) throw new DomainError("Pick a course.", { courseId: ["Required"] });
  if (!stage) throw new DomainError("No admission stages configured. Add one under Administration → Masters.");
  if (input.specializationId && !course.specializations.some((s) => s.id === input.specializationId)) {
    throw new DomainError("That specialization does not belong to the chosen course.", { specializationId: ["Invalid"] });
  }

  const now = new Date();
  const app = await db.$transaction(async (tx) => {
    const created = await tx.application.create({
      data: {
        leadId: lead.id,
        universityId: university.id,
        courseId: course.id,
        specializationId: input.specializationId ?? null,
        sessionId: input.sessionId ?? null,
        studyMode: input.studyMode ?? null,
        stageId: stage.id,
        applicationNo: input.applicationNo ?? null,
        remarks: input.remarks ?? null,
        submittedAt: stage.key === "submitted" ? now : null,
        confirmedAt: stage.category === "WON" ? now : null,
      },
    });
    await tx.activity.create({
      data: {
        leadId: lead.id,
        userId: user.id,
        type: "SYSTEM",
        internal: false,
        notes: `Application started: ${university.name} — ${course.name} (${stage.name})`,
        meta: { applicationId: created.id },
      },
    });
    return created;
  });
  await audit({ actor: user, action: "application.create", entity: "Application", entityId: app.id, centerId: lead.centerId, after: app });
  if (stage.category === "WON") await promoteLeadIfConfirmed(user, lead.id, `Enrollment confirmed at ${university.name}`);
  return app;
}

export async function updateApplication(user: SessionUser, input: ApplicationUpdate) {
  assertCan(user, "application.manage");
  const before = await db.application.findFirst({
    where: { AND: [{ id: input.id }, applicationScope(user)] },
    include: { stage: true, university: { select: { name: true } }, lead: { select: { centerId: true } } },
  });
  if (!before) throw new DomainError("Application not found.");
  const stage = await db.admissionStage.findUnique({ where: { id: input.stageId } });
  if (!stage) throw new DomainError("Invalid stage.", { stageId: ["Invalid"] });

  const now = new Date();
  const submittedAt = input.submittedAt
    ? new Date(`${input.submittedAt}T00:00:00+05:30`)
    : (before.submittedAt ?? (stage.key === "submitted" ? now : null));
  const confirmedAt = stage.category === "WON" ? (before.confirmedAt ?? now) : null;

  const updated = await db.$transaction(async (tx) => {
    const u = await tx.application.update({
      where: { id: before.id },
      data: {
        stageId: stage.id,
        applicationNo: input.applicationNo ?? null,
        enrollmentNo: input.enrollmentNo ?? null,
        remarks: input.remarks ?? null,
        submittedAt,
        confirmedAt,
      },
    });
    if (stage.id !== before.stageId) {
      await tx.activity.create({
        data: {
          leadId: before.leadId,
          userId: user.id,
          type: "SYSTEM",
          internal: false,
          notes: `Application (${before.university.name}): ${before.stage.name} → ${stage.name}`,
          meta: { applicationId: before.id, from: before.stageId, to: stage.id },
        },
      });
    }
    return u;
  });
  await audit({
    actor: user,
    action: "application.update",
    entity: "Application",
    entityId: before.id,
    centerId: before.lead.centerId,
    before: { stageId: before.stageId, applicationNo: before.applicationNo, enrollmentNo: before.enrollmentNo },
    after: { stageId: updated.stageId, applicationNo: updated.applicationNo, enrollmentNo: updated.enrollmentNo },
  });
  if (stage.category === "WON" && before.stage.category !== "WON") {
    await promoteLeadIfConfirmed(user, before.leadId, `Enrollment confirmed at ${before.university.name}`);
  }
  return updated;
}
