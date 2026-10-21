"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { ForbiddenError } from "@/lib/rbac";
import { centerInputSchema, firstIssue, formToObject, targetsInputSchema, userInputSchema, type ActionState } from "@/lib/validators";
import { DomainError } from "@/server/leads";
import { MASTER_SCHEMAS, saveCenter, saveMaster, saveTargets, saveUser, type MasterKind } from "@/server/admin";

function toState(e: unknown): ActionState {
  if (e instanceof DomainError) return { ok: false, error: e.message, fieldErrors: e.fieldErrors };
  if (e instanceof ForbiddenError) return { ok: false, error: e.message };
  console.error("[admin action]", e);
  return { ok: false, error: "Something went wrong. Please try again." };
}

export async function saveCenterAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = centerInputSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    await saveCenter(user, parsed.data);
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/admin", "layout");
  return { ok: true, message: parsed.data.id ? "Center saved." : "Center created." };
}

export async function saveUserAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = userInputSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    await saveUser(user, parsed.data);
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/admin/users");
  return { ok: true, message: parsed.data.id ? "User saved." : "User created." };
}

export async function saveMasterAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const { kind, ...raw } = formToObject(fd);
  if (typeof kind !== "string" || !(kind in MASTER_SCHEMAS)) return { ok: false, error: "Unknown master." };
  try {
    await saveMaster(user, kind as MasterKind, raw);
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/admin/masters");
  return { ok: true, message: raw.id ? "Saved." : "Added." };
}

export async function saveTargetsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = targetsInputSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const n = await saveTargets(user, parsed.data.period, fd);
    revalidatePath("/admin/targets");
    return { ok: true, message: `Targets for ${parsed.data.period} saved (${n} row${n === 1 ? "" : "s"}).` };
  } catch (e) {
    return toState(e);
  }
}
