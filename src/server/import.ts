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
  phoneno: "mobile", contactno: "mobile", contactnumber: "mobile", mobilephone: "mobile", studentmobile: "mobile", cell: "mobile",
  whatsapp: "whatsapp", whatsappnumber: "whatsapp", whatsappno: "whatsapp",
  email: "email", emailaddress: "email", emailid: "email", mail: "email", mailid: "email",
  city: "city", state: "state",
  qualification: "qualification", highestqualification: "qualification", education: "qualification", lastqualification: "qualification",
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
  priority: "priority", leadpriority: "priority", temperature: "priority",
  careergoals: "careerGoals", goals: "careerGoals",
  notes: "counsellingNotes", counsellingnotes: "counsellingNotes", remarks: "counsellingNotes",
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** `notes`: what was left blank or adjusted on an imported row. */
export type ImportRowResult = { row: number; status: "created" | "duplicate" | "failed"; leadCode?: string; message?: string; notes?: string[] };
export type ImportSummary = { total: number; created: number; duplicates: number; withNotes: number; failed: number; rows: ImportRowResult[]; added: string[] };

/** Optional lead fields: an invalid value is dropped (with a note) instead of rejecting the whole row. */
const OPTIONAL_FIELDS: Record<string, string> = {
  whatsapp: "WhatsApp", email: "Email", passingYear: "Passing year", city: "City", state: "State", qualification: "Qualification",
  campaignName: "Campaign", utmSource: "UTM source", utmMedium: "UTM medium", utmCampaign: "UTM campaign",
  careerGoals: "Career goals", counsellingNotes: "Notes",
};
const SOURCE_ALIASES: Record<string, string> = {
  facebookads: "FACEBOOK", fbads: "FACEBOOK", fbleadform: "FACEBOOK", metaleadform: "META_ADS", metaad: "META_ADS",
  insta: "INSTAGRAM", instagramads: "INSTAGRAM", googleads: "GOOGLE", adwords: "GOOGLE", googlesearch: "GOOGLE",
  web: "WEBSITE", websiteform: "WEBSITE", landingpage: "WEBSITE", wa: "WHATSAPP", whatsappbroadcast: "WHATSAPP",
  studentreference: "STUDENT_REFERRAL", reference: "STUDENT_REFERRAL", friend: "STUDENT_REFERRAL", partner: "BUSINESS_PARTNER",
  agent: "BUSINESS_PARTNER", telecalling: "CALLING", coldcall: "CALLING", call: "CALLING", visit: "WALK_IN", walkins: "WALK_IN",
  seo: "ORGANIC", direct: "ORGANIC",
};
const MODE_ALIASES: Record<string, string> = {
  odl: "DISTANCE", distancelearning: "DISTANCE", correspondence: "DISTANCE", online: "ONLINE", onlinelearning: "ONLINE", elearning: "ONLINE",
  offline: "REGULAR", fulltime: "REGULAR", classroom: "REGULAR", oncampus: "REGULAR",
};
const PRIORITY_ALIASES: Record<string, string> = { high: "HOT", urgent: "HOT", h: "HOT", medium: "WARM", normal: "WARM", m: "WARM", low: "COLD", l: "COLD" };

/** Phone-like runs in a cell such as "98765 43210 / 91234-56789 (father)". */
function phoneNumbersIn(s: string): string[] {
  return (s.match(/\+?\d[\d\s().-]{8,}\d/g) ?? [])
    .map((x) => x.replace(/\./g, " ").replace(/\s+/g, " ").trim())
    .filter((x) => {
      const n = x.replace(/\D/g, "").length;
      return n >= 10 && n <= 13;
    });
}
const PHONE_OK = /^[+\d\s()-]{10,18}$/;

const clip = (s: string | undefined, max: number) => (s && s.length > max ? s.slice(0, max) : s);

/** `rowOffset`: rows already sent in earlier batches of the same file, so row numbers match the original file. */
export async function importLeadsCsv(
  user: SessionUser,
  csvText: string,
  defaults: { centerId?: string; counselorId?: string; source?: string; createMissing?: boolean },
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
    db.user.findMany({ where: counselorScope(user), select: { id: true, email: true, name: true, centerId: true, isActive: true } }),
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
  const centerName = new Map(centers.map((c) => [c.id, c.name]));
  const counselorBy = new Map<string, { id: string; centerId: string | null; isActive: boolean }>();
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
  for (const [alias, value] of Object.entries(SOURCE_ALIASES)) sourceBy.set(alias, value);
  const modeBy = new Map<string, string>(STUDY_MODES.map((m) => [norm(m.label), m.value]));
  for (const [alias, value] of Object.entries(MODE_ALIASES)) modeBy.set(alias, value);
  const prioBy = new Map<string, string>(PRIORITIES.map((p) => [norm(p.label), p.value]));
  for (const [alias, value] of Object.entries(PRIORITY_ALIASES)) prioBy.set(alias, value);

  const summary: ImportSummary = { total: data.length, created: 0, duplicates: 0, withNotes: 0, failed: 0, rows: [], added: [] };

  // ── Admin option: anything the file names that isn't set up yet is added, so any file in the template's format imports
  const autoAdd = user.role === "ADMIN" && defaults.createMissing === true;
  const masterName = (x: string) => x.replace(/\s+/g, " ").trim().slice(0, 120);
  const addCourse = async (name: string) => {
    const c = await db.course.upsert({ where: { name: masterName(name) }, update: {}, create: { name: masterName(name) }, include: { specializations: true } });
    courseBy.set(norm(name), c);
    summary.added.push(`Course: ${c.name}`);
    return c;
  };
  const addSpecialization = async (course: (typeof courses)[number], name: string) => {
    const sp = await db.specialization.upsert({
      where: { courseId_name: { courseId: course.id, name: masterName(name) } },
      update: {},
      create: { courseId: course.id, name: masterName(name) },
    });
    course.specializations.push(sp);
    summary.added.push(`Specialization: ${course.name} → ${sp.name}`);
    return sp;
  };
  const addUniversity = async (name: string) => {
    const u = await db.university.upsert({ where: { name: masterName(name) }, update: {}, create: { name: masterName(name) } });
    uniBy.set(norm(name), u.id);
    summary.added.push(`University: ${u.name}`);
    return u.id;
  };
  const addSession = async (name: string) => {
    const se = await db.admissionSession.upsert({ where: { name: masterName(name) }, update: {}, create: { name: masterName(name) } });
    sessionBy.set(norm(name), se.id);
    summary.added.push(`Session: ${se.name}`);
    return se.id;
  };
  const offered = new Set<string>();
  const linkOffering = async (universityId: string, courseId: string, mode?: string) => {
    const key = universityId + "|" + courseId;
    if (offered.has(key)) return;
    offered.add(key);
    const existing = await db.universityCourse.findUnique({ where: { universityId_courseId: { universityId, courseId } } });
    if (!existing) await db.universityCourse.create({ data: { universityId, courseId, modes: mode ? [mode as never] : [] } });
  };
  const addCenter = async (value: string, preferredCode?: string) => {
    const raw = value.replace(/\s+/g, " ").trim();
    const looksLikeCode = /^[A-Za-z0-9_-]{1,12}$/.test(raw);
    let code = preferredCode ?? ((looksLikeCode ? raw : raw.replace(/[^A-Za-z0-9]/g, "").slice(0, 6)).toUpperCase() || "CTR");
    for (let n = 2; await db.center.findUnique({ where: { code } }); n++) code = code.slice(0, 10) + n;
    const c = await db.center.create({ data: { code, name: raw.slice(0, 120) } });
    centerBy.set(norm(c.code), c.id);
    centerBy.set(norm(raw), c.id);
    centerName.set(c.id, c.name);
    summary.added.push(`Center: ${c.name} (${c.code})`);
    return c.id;
  };

  // Center used when a row has none: the one picked on the page, else the only active center
  let fallbackCenterId = defaults.centerId || (user.role === "ADMIN" && centers.length === 1 ? centers[0]!.id : undefined);
  const counselorById = new Map(counselors.map((c) => [c.id, c]));

  for (const [i, raw] of data.entries()) {
    const rowNo = rowOffset + i + 2; // header is row 1
    const notes: string[] = [];
    try {
      const v = (k: string) => raw[k]?.trim() || undefined;
      const notFound = (what: string, val: string) => notes.push(`${what} "${val}" not found, left blank`);

      // ── masters: an unknown value leaves that field blank instead of rejecting the lead
      let course = v("course") ? courseBy.get(norm(v("course")!)) : undefined;
      if (v("course") && !course) {
        if (autoAdd) course = await addCourse(v("course")!);
        else notFound("Course", v("course")!);
      }
      let spec: { id: string } | undefined;
      if (v("specialization") && course) {
        spec = course.specializations.find((s) => norm(s.name) === norm(v("specialization")!));
        if (!spec && autoAdd) spec = await addSpecialization(course, v("specialization")!);
        else if (!spec) notes.push(`Specialization "${v("specialization")}" is not under ${course.name}, left blank`);
      } else if (v("specialization") && !v("course")) notes.push(`Specialization "${v("specialization")}" ignored: no course given`);
      let universityId = v("university") ? uniBy.get(norm(v("university")!)) : undefined;
      if (v("university") && !universityId) {
        if (autoAdd) universityId = await addUniversity(v("university")!);
        else notFound("University", v("university")!);
      }
      let sessionId = v("session") ? sessionBy.get(norm(v("session")!)) : undefined;
      if (v("session") && !sessionId) {
        if (autoAdd) sessionId = await addSession(v("session")!);
        else notFound("Session", v("session")!);
      }
      const studyMode = v("studyMode") ? modeBy.get(norm(v("studyMode")!)) : undefined;
      if (autoAdd && universityId && course) await linkOffering(universityId, course.id, studyMode);
      if (v("studyMode") && !studyMode) notes.push(`Study mode "${v("studyMode")}" not recognised (Online, Distance or Regular), left blank`);
      const rowSource = v("source") ? sourceBy.get(norm(v("source")!)) : undefined;
      const source = rowSource ?? defaults.source ?? "OTHER";
      if (v("source") && !rowSource) notes.push(`Source "${v("source")}" not recognised, used ${LEAD_SOURCES.find((s) => s.value === source)?.label ?? source}`);
      const rowPriority = v("priority") ? prioBy.get(norm(v("priority")!)) : undefined;
      if (v("priority") && !rowPriority) notes.push(`Priority "${v("priority")}" not recognised, set to Warm`);

      // ── center (Center and Counsellor users always import into their own center)
      let centerId: string | undefined;
      if (user.role === "ADMIN") {
        centerId = v("center") ? centerBy.get(norm(v("center")!)) : undefined;
        if (v("center") && !centerId && autoAdd) centerId = await addCenter(v("center")!);
        if (!v("center") && !fallbackCenterId && autoAdd) fallbackCenterId = centerBy.get(norm("Head Office")) ?? (await addCenter("Head Office", "HO"));
        if (v("center") && !centerId) {
          if (!fallbackCenterId) throw new DomainError(`Center "${v("center")}" not found. Add it under Administration → Centers, or pick a Default center.`);
          notes.push(`Center "${v("center")}" not found, used ${centerName.get(fallbackCenterId) ?? "the default center"}`);
        }
        centerId ??= fallbackCenterId;
        if (!centerId) throw new DomainError("No center for this lead: pick a Default center, tick \"Add missing centers and masters\", or fill the Center Code column.");
      }
      const leadCenterId = user.role === "ADMIN" ? centerId : (user.centerId ?? undefined);

      // ── counsellor: unknown or from another center → unassigned
      let counselorId: string | undefined;
      if (v("counselor")) {
        const c = counselorBy.get(v("counselor")!.toLowerCase()) ?? counselorBy.get(norm(v("counselor")!));
        if (!c) notes.push(`Counsellor "${v("counselor")}" not found or deactivated, left unassigned`);
        else if (!c.isActive) notes.push(`Counsellor "${v("counselor")}" is deactivated, left unassigned`);
        else if (c.centerId !== leadCenterId) notes.push(`Counsellor "${v("counselor")}" works in another center, left unassigned`);
        else counselorId = c.id;
      } else if (defaults.counselorId) {
        const c = counselorById.get(defaults.counselorId);
        if (c && c.isActive && c.centerId === leadCenterId) counselorId = c.id;
        else notes.push("Default counsellor works in another center, left unassigned");
      }

      // ── contact details: a lead is useful as long as there is a number to call
      let fullName = v("fullName")?.replace(/\s+/g, " ");
      let mobile = v("mobile");
      let whatsapp = v("whatsapp");
      if (mobile && /^\d+(\.\d+)?e\+?\d+$/i.test(mobile)) {
        throw new DomainError(`Mobile "${mobile}" was changed by Excel into a number. Format the Mobile column as Text, retype it, and export again.`);
      }
      if (mobile && !PHONE_OK.test(mobile)) {
        const found = phoneNumbersIn(mobile);
        if (found.length) {
          notes.push(`Mobile "${mobile.slice(0, 40)}" cleaned to ${found[0]}`);
          if (found[1] && !whatsapp) {
            whatsapp = found[1];
            notes.push(`Second number ${found[1]} saved as WhatsApp`);
          }
          mobile = found[0];
        }
      }
      if (whatsapp && !PHONE_OK.test(whatsapp)) whatsapp = phoneNumbersIn(whatsapp)[0] ?? whatsapp;
      if (!mobile && whatsapp) {
        mobile = whatsapp;
        notes.push("No mobile number, used the WhatsApp number");
      }
      if (!mobile) throw new DomainError("No mobile or WhatsApp number, so this lead can't be contacted.");
      if (!fullName || fullName.length < 2) {
        notes.push(fullName ? `Name "${fullName}" too short, saved as "Unknown student"` : 'Name missing, saved as "Unknown student"; update it after the first call');
        fullName = "Unknown student";
      }

      const candidate: Record<string, unknown> = {
        fullName: clip(fullName, 120),
        mobile,
        whatsapp,
        email: v("email"),
        city: clip(v("city"), 80),
        state: clip(v("state"), 80),
        qualification: clip(v("qualification"), 80),
        passingYear: v("passingYear"),
        courseId: course?.id,
        specializationId: spec?.id,
        universityId,
        sessionId,
        studyMode,
        source,
        campaignName: clip(v("campaignName"), 120),
        utmSource: clip(v("utmSource"), 120),
        utmMedium: clip(v("utmMedium"), 120),
        utmCampaign: clip(v("utmCampaign"), 120),
        centerId,
        counselorId,
        priority: rowPriority ?? "WARM",
        careerGoals: clip(v("careerGoals"), 2000),
        counsellingNotes: clip(v("counsellingNotes"), 5000),
        consentSource: "Imported",
      };

      // ── an invalid optional value (bad email, odd passing year…) is dropped with a note; only name and mobile are must-haves
      let input = leadInputSchema.safeParse(candidate);
      for (let tries = 0; !input.success && tries < 5; tries++) {
        const bad = [...new Set(input.error.issues.map((x) => String(x.path[0])))].filter((k) => k in OPTIONAL_FIELDS);
        if (!bad.length) break;
        for (const k of bad) {
          notes.push(`${OPTIONAL_FIELDS[k]} "${String(candidate[k]).slice(0, 40)}" is not valid, left blank`);
          delete candidate[k];
        }
        input = leadInputSchema.safeParse(candidate);
      }
      if (!input.success) {
        const k = String(input.error.issues[0]?.path[0] ?? "");
        if (k === "mobile") throw new DomainError(`Mobile "${String(mobile).slice(0, 40)}" is not a valid phone number (needs at least 10 digits).`);
        throw new DomainError(firstIssue(input.error));
      }

      const res = await createLead(user, input.data, { viaImport: true });
      if (res.isDuplicate) summary.duplicates++;
      if (notes.length) summary.withNotes++;
      summary.created++;
      summary.rows.push({ row: rowNo, status: res.isDuplicate ? "duplicate" : "created", leadCode: res.lead.leadCode, ...(notes.length ? { notes } : {}) });
    } catch (e) {
      summary.failed++;
      summary.rows.push({ row: rowNo, status: "failed", message: e instanceof Error ? e.message : "Unknown error" });
    }
  }

  await audit({ actor: user, action: "lead.import", entity: "Lead", after: { firstRow: rowOffset + 2, total: summary.total, created: summary.created, duplicates: summary.duplicates, withNotes: summary.withNotes, failed: summary.failed, added: summary.added } });
  return summary;
}
