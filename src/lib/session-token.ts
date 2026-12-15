// Edge-safe JWT helpers (used by middleware and server code). No Prisma / Node APIs here.
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "ngcrm_session";
export const SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours

function secretKey(): Uint8Array {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) {
    throw new Error("AUTH_SECRET is missing or shorter than 32 characters. See .env.example");
  }
  return new TextEncoder().encode(s);
}

/** Short fingerprint of the password hash: changing the password makes every older session invalid. */
export async function passwordVersion(passwordHash: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(passwordHash));
  return Array.from(new Uint8Array(digest).slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function signSessionToken(userId: string, passwordHash: string): Promise<string> {
  return new SignJWT({ pv: await passwordVersion(passwordHash) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey());
}

/** Full session claims, for server code that checks the password version against the database. */
export async function readSessionToken(token: string | undefined): Promise<{ userId: string; pv?: string } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string") return null;
    return { userId: payload.sub, pv: typeof payload.pv === "string" ? payload.pv : undefined };
  } catch {
    return null;
  }
}

export async function verifySessionToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}
