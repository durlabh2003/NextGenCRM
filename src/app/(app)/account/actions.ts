"use server";

import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession, requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { passwordSchema, type ActionState } from "@/lib/validators";

const schema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, { path: ["confirmPassword"], message: "The two new passwords don't match" })
  .refine((d) => d.newPassword !== d.currentPassword, { path: ["newPassword"], message: "Choose a password different from the current one" });

// Per-user guard against guessing the current password from a stolen session
const failures = new Map<string, { count: number; until: number }>();

export async function changePasswordAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = schema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, fieldErrors: parsed.error.flatten().fieldErrors };

  const rec = failures.get(user.id);
  if (rec && rec.count >= 5 && rec.until > Date.now()) return { ok: false, error: "Too many wrong attempts. Try again in 10 minutes." };

  const row = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  if (!(await bcrypt.compare(parsed.data.currentPassword, row.passwordHash))) {
    const r = failures.get(user.id) ?? { count: 0, until: 0 };
    failures.set(user.id, { count: r.count + 1, until: Date.now() + 10 * 60_000 });
    return { ok: false, fieldErrors: { currentPassword: ["Current password is wrong"] } };
  }
  failures.delete(user.id);

  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
  await db.user.update({ where: { id: user.id }, data: { passwordHash } });
  await createSession(user.id, passwordHash); // keep this browser signed in; other devices are signed out
  await audit({ actor: user, action: "auth.password_change", entity: "User", entityId: user.id });
  return { ok: true, message: "Password changed. Other devices where you were signed in have been signed out." };
}
