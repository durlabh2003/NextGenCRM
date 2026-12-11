import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Known Prisma connection errors → what to fix. */
const HINTS: Record<string, string> = {
  P1000: "Wrong database password in DATABASE_URL (URL-encode @ # / ? % and spaces).",
  P1001: "Database host unreachable: check the host in DATABASE_URL, or the Supabase project is paused.",
  P1002: "Database timed out: check the Supabase project is running.",
  P1003: "Database name not found: the URL should end in /postgres.",
  P1017: "The database closed the connection: check the Supabase project is running.",
  P2024: "Timed out waiting for a database connection: raise connection_limit (5) and pool_timeout (20) in DATABASE_URL.",
};

/**
 * Deployment check: can this server reach the database, how fast, and is DATABASE_URL shaped right?
 * Returns no data, user names or secrets.
 */
export async function GET() {
  let config: Record<string, unknown> = { set: false };
  try {
    const u = new URL(process.env.DATABASE_URL ?? "");
    config = {
      set: true,
      host: u.hostname,
      port: u.port || "5432",
      pgbouncer: u.searchParams.get("pgbouncer") === "true",
      connectionLimit: u.searchParams.get("connection_limit") ?? "default",
      poolTimeout: u.searchParams.get("pool_timeout") ?? "default (10s)",
    };
  } catch {
    /* not a URL */
  }
  const warnings: string[] = [];
  if (config.set && config.port === "6543" && !config.pgbouncer) warnings.push("Port 6543 needs ?pgbouncer=true in DATABASE_URL.");
  if (config.connectionLimit === "1") warnings.push("connection_limit=1 makes pages slow and can time out; use 5.");
  if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) warnings.push("AUTH_SECRET is missing or shorter than 32 characters.");

  const t0 = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
    const first = Date.now() - t0;
    const t1 = Date.now();
    const [counts] = await db.$queryRaw<{ tables: number; courses: number }[]>`
      SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'public') AS tables,
             (SELECT count(*)::int FROM "Course") AS courses`;
    return NextResponse.json(
      {
        ok: true,
        region: process.env.VERCEL_REGION ?? "local",
        database: { reachable: true, connectMs: first, queryMs: Date.now() - t1, ...counts },
        config,
        warnings,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    const code = (e as { errorCode?: string; code?: string }).errorCode ?? (e as { code?: string }).code ?? "unknown";
    const raw = e instanceof Error ? e.message : String(e);
    // first meaningful line only, with the Supabase user/project ref masked
    const detail = (raw.split("\n").map((l) => l.trim()).filter(Boolean).pop() ?? "")
      .replace(/postgres\.[a-z0-9]+/gi, "postgres.***")
      .slice(0, 240);
    if (/prepared statement/i.test(raw)) warnings.push("Add ?pgbouncer=true to DATABASE_URL (Supabase transaction pooler).");
    if (/tenant\/user .* not found/i.test(raw)) warnings.push("The Supabase project in DATABASE_URL does not exist or is paused.");
    return NextResponse.json(
      {
        ok: false,
        region: process.env.VERCEL_REGION ?? "local",
        database: { reachable: false, errorCode: code, hint: HINTS[code] ?? null, detail, afterMs: Date.now() - t0 },
        config,
        warnings,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
