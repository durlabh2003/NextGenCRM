"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { ForbiddenError } from "@/lib/rbac";
import {
  activityInputSchema,
  bulkActionSchema,
  completeFollowUpSchema,
  followUpInputSchema,
  formToObject,
  leadInputSchema,
  referralInputSchema,
  stageChangeSchema,
  type ActionState,
} from "@/lib/validators";
import {
  cancelFollowUp,
  changeStage,
  completeFollowUp,
  createLead,
  DomainError,
  logActivity,
  runBulkAction,
  scheduleFollowUp,
  updateLead,
} from "@/server/leads";
import { importLeadsCsv, type ImportSummary } from "@/server/import";

function toState(e: unknown): ActionState {
  if (e instanceof DomainError) return { ok: false, error: e.message, fieldErrors: e.fieldErrors };
  if (e instanceof ForbiddenError) return { ok: false, error: e.message };
  console.error("[leads action]", e);
  return { ok: false, error: "Something went wrong. Please try again." };
}

const VALIDATION_ERROR = "Please fix the highlighted fields.";

export async function createLeadAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const raw = formToObject(fd);
  let candidate: unknown = raw;
  if (user.role === "PARTNER") {
    // Partners can only submit the referral subset; everything else is decided server-side.
    const r = referralInputSchema.safeParse(raw);
    if (!r.success) return { ok: false, error: VALIDATION_ERROR, fieldErrors: r.error.flatten().fieldErrors };
    candidate = { ...r.data, source: "BUSINESS_PARTNER" };
  }
  const parsed = leadInputSchema.safeParse(candidate);
  if (!parsed.success) return { ok: false, error: VALIDATION_ERROR, fieldErrors: parsed.error.flatten().fieldErrors };

  let target: string;
  try {
    const res = await createLead(user, parsed.data);
    const q = new URLSearchParams({ created: "1" });
    if (res.isDuplicate) q.set("dup", res.duplicateVisible?.leadCode ?? "hidden");
    target = `/leads/${res.lead.id}?${q.toString()}`;
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/leads");
  redirect(target);
}

export async function updateLeadAction(leadId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = leadInputSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ok: false, error: VALIDATION_ERROR, fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    await updateLead(user, leadId, parsed.data);
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
  redirect(`/leads/${leadId}?updated=1`);
}

export async function changeStageAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = stageChangeSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ok: false, error: VALIDATION_ERROR, fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    await changeStage(user, parsed.data.leadId, parsed.data.stageId, parsed.data.lostReason, parsed.data.note);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/leads/${parsed.data.leadId}`);
  return { ok: true, message: "Stage updated." };
}

export async function logActivityAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = activityInputSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ok: false, error: VALIDATION_ERROR, fieldErrors: parsed.error.flatten().fieldErrors };
  if (!parsed.data.notes && !parsed.data.outcome) return { ok: false, error: "Add an outcome or a note.", fieldErrors: { notes: ["Required"] } };
  try {
    await logActivity(user, { ...parsed.data, shareWithPartner: parsed.data.shareWithPartner === "on" });
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/leads/${parsed.data.leadId}`);
  return { ok: true, message: "Activity logged." };
}

export async function scheduleFollowUpAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = followUpInputSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ok: false, error: VALIDATION_ERROR, fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    await scheduleFollowUp(user, parsed.data);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/leads/${parsed.data.leadId}`);
  revalidatePath("/follow-ups");
  return { ok: true, message: "Follow-up scheduled." };
}

export async function completeFollowUpAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = completeFollowUpSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ok: false, error: VALIDATION_ERROR, fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    await completeFollowUp(user, parsed.data);
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/leads", "layout");
  revalidatePath("/follow-ups");
  return { ok: true, message: "Follow-up completed." };
}

export async function cancelFollowUpAction(fd: FormData): Promise<void> {
  const user = await requireUser();
  const id = String(fd.get("followUpId") ?? "");
  if (!id) return;
  try {
    await cancelFollowUp(user, id);
  } catch (e) {
    console.error(e);
  }
  revalidatePath("/leads", "layout");
  revalidatePath("/follow-ups");
}

export async function bulkLeadAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const obj = formToObject(fd);
  const ids = fd.getAll("ids").map(String).filter(Boolean);
  const parsed = bulkActionSchema.safeParse({ ...obj, ids });
  if (!parsed.success) return { ok: false, error: "Select leads and complete the action options." };
  try {
    const r = await runBulkAction(user, parsed.data);
    revalidatePath("/leads");
    return { ok: true, message: `${r.updated} lead(s) updated${r.skipped ? `, ${r.skipped} skipped (not eligible)` : ""}.` };
  } catch (e) {
    return toState(e);
  }
}

export type ImportState = ActionState & { summary?: ImportSummary };

export async function importLeadsAction(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const user = await requireUser();
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a CSV file." };
  if (file.size > 5 * 1024 * 1024) return { ok: false, error: "File is larger than 5 MB." };
  if (!/\.csv$/i.test(file.name)) return { ok: false, error: "Only .csv files are supported." };
  const text = await file.text();
  try {
    const summary = await importLeadsCsv(user, text, {
      centerId: (fd.get("centerId") as string) || undefined,
      counselorId: (fd.get("counselorId") as string) || undefined,
      source: (fd.get("source") as string) || undefined,
    });
    revalidatePath("/leads");
    return { ok: true, message: `Import finished: ${summary.created} created (${summary.duplicates} flagged duplicate), ${summary.failed} failed.`, summary };
  } catch (e) {
    return toState(e);
  }
}
