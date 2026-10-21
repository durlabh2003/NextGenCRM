import type { ActivityType, FollowUpType, LeadSource, Priority, StudyMode } from "@prisma/client";

export const LEAD_SOURCES: { value: LeadSource; label: string }[] = [
  { value: "META_ADS", label: "Meta Ads" },
  { value: "FACEBOOK", label: "Facebook" },
  { value: "INSTAGRAM", label: "Instagram" },
  { value: "WEBSITE", label: "Website" },
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "GOOGLE", label: "Google" },
  { value: "ORGANIC", label: "Organic" },
  { value: "STUDENT_REFERRAL", label: "Student Referral" },
  { value: "BUSINESS_PARTNER", label: "Business Partner" },
  { value: "CALLING", label: "Calling" },
  { value: "WALK_IN", label: "Walk-in" },
  { value: "OTHER", label: "Other" },
];

export const STUDY_MODES: { value: StudyMode; label: string }[] = [
  { value: "ONLINE", label: "Online" },
  { value: "DISTANCE", label: "Distance" },
  { value: "REGULAR", label: "Regular" },
];

export const PRIORITIES: { value: Priority; label: string }[] = [
  { value: "HOT", label: "Hot" },
  { value: "WARM", label: "Warm" },
  { value: "COLD", label: "Cold" },
];

export const FOLLOW_UP_TYPES: { value: FollowUpType; label: string }[] = [
  { value: "CALL", label: "Call" },
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "EMAIL", label: "Email" },
  { value: "MEETING", label: "Meeting" },
  { value: "VISIT", label: "Center visit" },
];

/** Activity types a user can log manually. */
export const LOGGABLE_ACTIVITIES: { value: ActivityType; label: string }[] = [
  { value: "CALL", label: "Call" },
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "EMAIL", label: "Email" },
  { value: "SMS", label: "SMS" },
  { value: "MEETING", label: "Meeting" },
  { value: "NOTE", label: "Note" },
];

export const ACTIVITY_LABEL: Record<ActivityType, string> = {
  CALL: "Call",
  WHATSAPP: "WhatsApp",
  EMAIL: "Email",
  SMS: "SMS",
  MEETING: "Meeting",
  NOTE: "Note",
  STATUS_CHANGE: "Stage changed",
  PRIORITY_CHANGE: "Priority changed",
  ASSIGNMENT: "Assignment",
  TRANSFER: "Center transfer",
  FOLLOW_UP: "Follow-up",
  SYSTEM: "System",
};

export const QUALIFICATIONS = [
  "10th",
  "12th",
  "Diploma",
  "Graduate",
  "Post Graduate",
  "Doctorate",
  "Other",
];

export const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
  "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
  "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];

export const label = <T extends string>(list: { value: T; label: string }[], v: T | null | undefined) =>
  list.find((x) => x.value === v)?.label ?? (v ?? "—");
