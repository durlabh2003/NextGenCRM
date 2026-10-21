import { z } from "zod";

/** FormData → plain object; empty strings dropped, repeated keys become arrays. */
export function formToObject(fd: FormData): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [k, v] of fd.entries()) {
    if (typeof v !== "string") continue;
    const val = v.trim();
    if (val === "" || k.startsWith("$ACTION")) continue;
    const prev = out[k];
    if (prev === undefined) out[k] = val;
    else out[k] = Array.isArray(prev) ? [...prev, val] : [prev, val];
  }
  return out;
}

const phone = z
  .string()
  .trim()
  .regex(/^[+\d\s()-]{10,18}$/, "Enter a valid mobile number")
  .refine((v) => v.replace(/\D/g, "").length >= 10, "Mobile number must have at least 10 digits");

const optText = (max = 200) => z.string().trim().max(max).optional();
const optId = z.string().trim().min(1).max(40).optional();

export const LeadSourceEnum = z.enum([
  "META_ADS",
  "FACEBOOK",
  "INSTAGRAM",
  "WEBSITE",
  "WHATSAPP",
  "GOOGLE",
  "ORGANIC",
  "STUDENT_REFERRAL",
  "BUSINESS_PARTNER",
  "CALLING",
  "WALK_IN",
  "OTHER",
]);
export const StudyModeEnum = z.enum(["ONLINE", "DISTANCE", "REGULAR"]);
export const PriorityEnum = z.enum(["HOT", "WARM", "COLD"]);
export const FollowUpTypeEnum = z.enum(["CALL", "WHATSAPP", "EMAIL", "MEETING", "VISIT"]);

export const leadInputSchema = z.object({
  fullName: z.string().trim().min(2, "Name is required").max(120),
  mobile: phone,
  whatsapp: phone.optional(),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(160).optional(),
  city: optText(80),
  state: optText(80),
  qualification: optText(80),
  passingYear: z.coerce.number().int().min(1970).max(new Date().getFullYear() + 2).optional(),
  courseId: optId,
  specializationId: optId,
  universityId: optId,
  sessionId: optId,
  studyMode: StudyModeEnum.optional(),
  source: LeadSourceEnum.default("OTHER"),
  campaignName: optText(120),
  utmSource: optText(120),
  utmMedium: optText(120),
  utmCampaign: optText(120),
  centerId: optId,
  counselorId: optId,
  partnerId: optId,
  priority: PriorityEnum.default("WARM"),
  stageId: optId,
  nextFollowUpAt: z.string().optional(), // datetime-local in IST
  careerGoals: optText(2000),
  counsellingNotes: optText(5000),
  lostReason: optText(200),
  consentSource: optText(120),
});
export type LeadInput = z.infer<typeof leadInputSchema>;

/** Partners submit a reduced referral form. */
export const referralInputSchema = leadInputSchema.pick({
  fullName: true,
  mobile: true,
  whatsapp: true,
  email: true,
  city: true,
  state: true,
  qualification: true,
  passingYear: true,
  courseId: true,
  specializationId: true,
  universityId: true,
  studyMode: true,
  careerGoals: true,
});

export const activityInputSchema = z.object({
  leadId: z.string().min(1),
  type: z.enum(["CALL", "WHATSAPP", "EMAIL", "SMS", "MEETING", "NOTE"]),
  outcome: optText(200),
  notes: optText(5000),
  shareWithPartner: z.literal("on").optional(),
});

export const followUpInputSchema = z.object({
  leadId: z.string().min(1),
  dueAt: z.string().min(1, "Pick a date and time"),
  type: FollowUpTypeEnum.default("CALL"),
  notes: optText(1000),
});

export const completeFollowUpSchema = z.object({
  followUpId: z.string().min(1),
  outcome: z.string().trim().min(2, "Describe the outcome").max(1000),
  nextDueAt: z.string().optional(),
  nextType: FollowUpTypeEnum.optional(),
});

export const stageChangeSchema = z.object({
  leadId: z.string().min(1),
  stageId: z.string().min(1),
  lostReason: optText(200),
  note: optText(1000),
});

export const bulkActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assign"), ids: z.array(z.string()).min(1), counselorId: z.string().min(1) }),
  z.object({ action: z.literal("unassign"), ids: z.array(z.string()).min(1) }),
  z.object({ action: z.literal("transfer"), ids: z.array(z.string()).min(1), centerId: z.string().min(1) }),
  z.object({ action: z.literal("stage"), ids: z.array(z.string()).min(1), stageId: z.string().min(1), lostReason: optText(200) }),
  z.object({ action: z.literal("priority"), ids: z.array(z.string()).min(1), priority: PriorityEnum }),
  z.object({ action: z.literal("delete"), ids: z.array(z.string()).min(1) }),
]);
export type BulkAction = z.infer<typeof bulkActionSchema>;

// ─────────── List filters (URL search params) ───────────

const csv = z
  .string()
  .optional()
  .transform((v) => (v ? v.split(",").filter(Boolean) : []));

export const leadFiltersSchema = z.object({
  q: z.string().trim().max(100).optional(),
  center: z.string().optional(),
  counselor: z.string().optional(), // id | "none"
  partner: z.string().optional(),
  stage: csv,
  priority: csv,
  source: csv,
  mode: z.string().optional(),
  course: z.string().optional(),
  university: z.string().optional(),
  state: z.string().optional(),
  dup: z.enum(["1"]).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  fu: z.enum(["overdue", "today", "upcoming", "none"]).optional(),
  sort: z
    .enum(["createdAt", "fullName", "leadCode", "nextFollowUpAt", "lastContactedAt", "priority", "updatedAt"])
    .default("createdAt"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().refine((n) => [25, 50, 100].includes(n)).default(25),
});
export type LeadFilters = z.infer<typeof leadFiltersSchema>;

export function parseLeadFilters(sp: Record<string, string | string[] | undefined>): LeadFilters {
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) {
    const s = Array.isArray(v) ? v.join(",") : v;
    if (s !== undefined && s !== "") flat[k] = s;
  }
  const r = leadFiltersSchema.safeParse(flat);
  return r.success ? r.data : leadFiltersSchema.parse({});
}

export type ActionState = {
  ok: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  redirectTo?: string;
};

export const initialActionState: ActionState = { ok: false };

// ─────────── Applications ───────────

const optDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")
  .optional();

export const applicationInputSchema = z.object({
  leadId: z.string().min(1),
  universityId: z.string().min(1, "Pick a university"),
  courseId: z.string().min(1, "Pick a course"),
  specializationId: optId,
  sessionId: optId,
  studyMode: StudyModeEnum.optional(),
  stageId: optId,
  applicationNo: optText(60),
  remarks: optText(2000),
});
export type ApplicationInput = z.infer<typeof applicationInputSchema>;

export const applicationUpdateSchema = z.object({
  id: z.string().min(1),
  stageId: z.string().min(1, "Pick a stage"),
  applicationNo: optText(60),
  enrollmentNo: optText(60),
  submittedAt: optDate,
  remarks: optText(2000),
});
export type ApplicationUpdate = z.infer<typeof applicationUpdateSchema>;

// ─────────── Administration ───────────

const checkbox = z
  .literal("on")
  .optional()
  .transform((v) => v === "on");

export const centerInputSchema = z.object({
  id: optId,
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,10}$/, "2–10 letters/digits"),
  name: z.string().trim().min(2, "Name is required").max(120),
  city: optText(80),
  state: optText(80),
  address: optText(300),
  phone: optText(20),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(160).optional(),
  isActive: checkbox,
});

export const RoleEnum = z.enum(["SUPER_ADMIN", "CENTER_ADMIN", "COUNSELOR", "PARTNER"]);

const password = z
  .string()
  .min(8, "At least 8 characters")
  .max(72)
  .regex(/[A-Za-z]/, "Include a letter")
  .regex(/\d/, "Include a number");

export const userInputSchema = z.object({
  id: optId,
  name: z.string().trim().min(2, "Name is required").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(160),
  phone: optText(20),
  role: RoleEnum,
  centerId: optId,
  organizationName: optText(160),
  password: password.optional(), // required on create, optional (reset) on edit
  isActive: checkbox,
  canCreateLeads: checkbox,
  canUploadDocuments: checkbox,
});
export type UserInput = z.infer<typeof userInputSchema>;

export const targetsInputSchema = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/, "Pick a month"),
});

/** Turns the first Zod issue into one readable line for compact forms. */
export function firstIssue(err: z.ZodError): string {
  const i = err.issues[0];
  if (!i) return "Invalid input.";
  const field = i.path.join(".");
  return field ? `${field}: ${i.message}` : i.message;
}
