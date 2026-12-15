"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { createSession, destroySession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import type { ActionState } from "@/lib/validators";

const schema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
  next: z.string().optional(),
});

// Simple in-memory brute-force guard (per server instance). Use Redis for multi-instance deployments.
const attempts = new Map<string, { count: number; until: number }>();
const MAX_ATTEMPTS = 5;
const LOCK_MS = 10 * 60 * 1000;
// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

export async function loginAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, fieldErrors: parsed.error.flatten().fieldErrors };
  const { email, password, next } = parsed.data;

  const rec = attempts.get(email);
  if (rec && rec.count >= MAX_ATTEMPTS && rec.until > Date.now()) {
    return { ok: false, error: "Too many failed attempts. Try again in 10 minutes." };
  }

  let user;
  try {
    // Emails are matched ignoring letter case, also for accounts stored with capitals (e.g. edited directly in the database)
    user = await db.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      include: { center: { select: { isActive: true } } },
      orderBy: { createdAt: "asc" },
    });
  } catch (e) {
    // e.g. the database is paused or unreachable — show a message instead of crashing the page
    console.error("[login] database error", e);
    return { ok: false, error: "Can't reach the database right now. Please try again in a few minutes." };
  }
  const valid = user ? await bcrypt.compare(password, user.passwordHash) : await bcrypt.compare(password, DUMMY_HASH);
  if (!user || !valid) {
    const r = attempts.get(email) ?? { count: 0, until: 0 };
    attempts.set(email, { count: r.count + 1, until: Date.now() + LOCK_MS });
    return { ok: false, error: "Invalid email or password." };
  }
  if (!user.isActive || (user.role !== "ADMIN" && user.center && !user.center.isActive)) {
    return { ok: false, error: "Your account is deactivated. Contact the administrator." };
  }
  attempts.delete(email);

  await createSession(user.id, user.passwordHash);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit({
    actor: { id: user.id, name: user.name, email: user.email, role: user.role, centerId: user.centerId, centerName: null, canCreateLeads: user.canCreateLeads, canUploadDocuments: user.canUploadDocuments },
    action: "auth.login",
    entity: "User",
    entityId: user.id,
  });

  // Only same-site paths: browsers treat "//x" and "/\x" as another host
  const safeNext = next && /^\/(?![/\\])/.test(next) ? next : "/dashboard";
  redirect(safeNext);
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
