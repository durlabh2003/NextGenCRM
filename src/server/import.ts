import Papa from "papaparse";
import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { assertCan, counselorScope } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { LEAD_SOURCES, PRIORITIES, STUDY_MODES } from "@/lib/constants";
import { firstIssue, leadInputSchema } from "@/lib/validators";
import { createLead, DomainError } from "./leads";

export const MAX_IMPORT_ROWS = 2000;

/** Accepted CSV headers (case/space/underscore-insensitive) → lead field. */
const HEADER_MAP: Record<string, string> = {
  name: "fullName", fullname: "fullName", studentname: "fullName", studentfullname: "fullName",
  mobile: "mobile", phone: "mobile", mobilenumber: "mobile", mobileno: "mobile", phonenumber: "mobile", contact: "mobile",
  whatsapp: "whatsapp", whatsappnumber: "whatsapp", whatsappno: "whatsapp",
  email: "email", emailaddress: "email", emailid: "email",
  city: "city", state: "state",
  qualification: "qualification", highestqualification: "qualification",
  passingyear: "passingYear", yearofpassing: "passingYear",
  course: "course", preferredcourse: "course",
  specialization: "specialization", preferredspecialization: "specialization", specialisation: "specialization",
  university: "university", preferreduniversity: "university",
  session: "session", admissionsession: "session",
  mode: "studyMode", studymode: "studyMode",
  source: "source", leadsource: "source",
  campaign: "campaignName", campaignname: "campaignName",
  utmsource: "utmSource", utmmedium: "utmMedium", utmcampaign: "utmCampaign",
  center: "center", centercode: "center", centre: "center",
  counselor: "counselor", counseloremail: "counselor", counsellor: "counselor", counselloremail: "counselor",
  priority: "priority",
  careergoals: "careerGoals", goals: "careerGoals",
  notes: "counsellingNotes", counsellingnotes: "counsellingNotes", remarks: "counsellingNotes",
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export type ImportRowResult = { row: number; status: "created" | "duplicate" | "failed"; leadCode?: string; message?: string };
export type ImportSummary = { total: number; created: number; duplicates: number; failed: number; rows: ImportRowResult[] };

/** `rowOffset`: rows already sent in earlier batches of the same file, so row numbers match the original file. */
export async function importLeadsCsv(
  user: SessionUser,
  csvText: string,
  defaults: { centerId?: string; counselorId?: string; source?: string },
  rowOffset = 0,
): Promise<ImportSummary> {
  assertCan(user, "lead.import");

  const parsed = Papa.parse<Record<string, string>>(csvText.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => HEADER_MAP[norm(h)] ?? `_ignored_${h}`,
  });
  const data = parsed.data;
  if (!data.length) throw new DomainError("The file has no data rows.");
  if (data.length > MAX_IMPORT_ROWS) throw new DomainError(`Maximum ${MAX_IMPORT_ROWS} rows per import. Split the file and try again.`);
  if (!parsed.meta.fields?.includes("fullName") || !parsed.meta.fields?.includes("mobile")) {
    throw new DomainError("CSV must contain at least 'Name' and 'Mobile' columns.");
  }

  // ── lookups (case-insensitive)
  const [courses, universities, sessions, centers, counselors] = await Promise.all([
    db.course.findMany({ include: { specializations: true } }),
    db.university.findMany(),
    db.admissionSession.findMany(),
    user.role === "ADMIN" ? db.center.findMany({ where: { isActive: true } }) : Promise.resolve([]),
    db.user.findMany({ where: counselorScope(user), select: { id: true, email: true, name: true, centerId: true } }),
  ]);
  const courseBy = new Map(courses.map((c) => [norm(c.name), c]));
  const uniBy = new Map<string, string>();
  universities.forEach((u) => {
    uniBy.set(norm(u.name), u.id);
    if (u.shortName) uniBy.set(norm(u.shortName), u.id);
  });
  const sessionBy = new Map(sessions.map((s) => [norm(s.name), s.id]));
  const centerBy = new Map<string, string>();
  centers.forEach((c) => {
    centerBy.set(norm(c.code), c.id);
    centerBy.set(norm(c.name), c.id);
  });
  const counselorBy = new Map<string, { id: string; centerId: string | null }>();
  counselors.forEach((c) => {
    counselorBy.set(c.email.toLowerCase(), c);
    counselorBy.set(norm(c.name), c);
  });
  const sourceBy = new Map<string, string>();
  LEAD_SOURCES.forEach((s) => {
    sourceBy.set(norm(s.label), s.value);
    sourceBy.set(norm(s.value), s.value);
  });
  sourceBy.set("fb", "FACEBOOK");
  sourceBy.set("ig", "INSTAGRAM");
  sourceBy.set("meta", "META_ADS");
  sourceBy.set("walkin", "WALK_IN");
  sourceBy.set("referral", "STUDENT_REFERRAL");
  const modeBy = new Map(STUDY_MODES.map((m) => [norm(m.label), m.value]));
  const prioBy = new Map(PRIORITIES.map((p) => [norm(p.label), p.value]));

  const summary: ImportSummary = { total: data.length, created: 0, duplicates: 0, failed: 0, rows: [] };

  for (const [i, raw] of data.entries()) {
    const rowNo = rowOffset + i + 2; // header is row 1
    try {
      const v = (k: string) => raw[k]?.trim() || undefined;
      const course = v("course") ? courseBy.get(norm(v("course")!)) : undefined;
      if (v("course") && !course) throw new DomainError(`Unknown course "${v("course")}"`);
      const spec = v("specialization") && course ? course.specializations.find((s) => norm(s.name) === norm(v("specialization")!)) : undefined;
      const universityId = v("university") ? uniBy.get(norm(v("university")!)) : undefined;
      if (v("university") && !universityId) throw new DomainError(`Unknown university "${v("university")}"`);
      const centerId = v("center") ? centerBy.get(norm(v("center")!)) : defaults.centerId;
      if (v("center") && !centerId && user.role === "ADMIN") throw new DomainError(`Unknown center "${v("center")}"`);
      const counselor = v("counselor") ? (counselorBy.get(v("counselor")!.toLowerCase()) ?? counselorBy.get(norm(v("counselor")!))) : undefined;
      if (v("counselor") && !counselor) throw new DomainError(`Unknown counsellor "${v("counselor")}"`);

      const candidate = {
        fullName: v("fullName"),
        mobile: v("mobile"),
        whatsapp: v("whatsapp"),
        email: v("email"),
        city: v("city"),
        state: v("state"),
        qualification: v("qualification"),
        passingYear: v("passingYear"),
        courseId: course?.id,
        specializationId: spec?.id,
        universityId,
        sessionId: v("session") ? sessionBy.get(norm(v("session")!)) : undefined,
        studyMode: v("studyMode") ? modeBy.get(norm(v("studyMode")!)) : undefined,
        source: (v("source") ? sourceBy.get(norm(v("source")!)) : undefined) ?? defaults.source ?? "OTHER",
        campaignName: v("campaignName"),
        utmSource: v("utmSource"),
        utmMedium: v("utmMedium"),
        utmCampaign: v("utmCampaign"),
        centerId,
        counselorId: counselor?.id ?? defaults.counselorId,
        priority: (v("priority") ? prioBy.get(norm(v("priority")!)) : undefined) ?? "WARM",
        careerGoals: v("careerGoals"),
        counsellingNotes: v("counsellingNotes"),
        consentSource: "Imported",
      };
      const input = leadInputSchema.safeParse(candidate);
      if (!input.success) throw new DomainError(firstIssue(input.error));
      const res = await createLead(user, input.data, { viaImport: true });
      if (res.isDuplicate) summary.duplicates++;
      summary.created++;
      summary.rows.push({ row: rowNo, status: res.isDuplicate ? "duplicate" : "created", leadCode: res.lead.leadCode });
    } catch (e) {
      summary.failed++;
      summary.rows.push({ row: rowNo, status: "failed", message: e instanceof Error ? e.message : "Unknown error" });
    }
  }

  await audit({ actor: user, action: "lead.import", entity: "Lead", after: { firstRow: rowOffset + 2, total: summary.total, created: summary.created, duplicates: summary.duplicates, failed: summary.failed } });
  return summary;
}
