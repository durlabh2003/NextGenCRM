import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { db } from "./db";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, passwordVersion, readSessionToken, signSessionToken } from "./session-token";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  centerId: string | null;
  centerName: string | null;
  canCreateLeads: boolean;
  canUploadDocuments: boolean;
};

export async function createSession(userId: string, passwordHash: string) {
  const token = await signSessionToken(userId, passwordHash);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function destroySession() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

/** Loads the signed-in user fresh from the DB on every request (deactivation takes effect immediately). */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const session = await readSessionToken(jar.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const u = await db.user.findUnique({
    where: { id: session.userId },
    include: { center: { select: { name: true, isActive: true } } },
  });
  if (!u || !u.isActive) return null;
  // Password changed since this session was created → signed out (sessions from before this check carry no version)
  if (session.pv && session.pv !== (await passwordVersion(u.passwordHash))) return null;
  // Users of a deactivated center lose access (Super Admin has no center)
  if (u.role !== "ADMIN" && u.center && !u.center.isActive) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    centerId: u.centerId,
    centerName: u.center?.name ?? null,
    canCreateLeads: u.canCreateLeads,
    canUploadDocuments: u.canUploadDocuments,
  };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
