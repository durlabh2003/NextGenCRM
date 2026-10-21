"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { ForbiddenError } from "@/lib/rbac";
import { applicationInputSchema, applicationUpdateSchema, firstIssue, formToObject, type ActionState } from "@/lib/validators";
import { DomainError } from "@/server/leads";
import { createApplication, updateApplication } from "@/server/applications";

function toState(e: unknown): ActionState {
  if (e instanceof DomainError) return { ok: false, error: e.message, fieldErrors: e.fieldErrors };
  if (e instanceof ForbiddenError) return { ok: false, error: e.message };
  console.error("[applications action]", e);
  return { ok: false, error: "Something went wrong. Please try again." };
}

export async function createApplicationAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = applicationInputSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error), fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    await createApplication(user, parsed.data);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/leads/${parsed.data.leadId}`);
  revalidatePath("/applications");
  return { ok: true, message: "Application added." };
}

export async function updateApplicationAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = applicationUpdateSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error), fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    await updateApplication(user, parsed.data);
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/leads", "layout");
  revalidatePath("/applications");
  return { ok: true, message: "Application updated." };
}
