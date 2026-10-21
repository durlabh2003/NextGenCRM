import { headers } from "next/headers";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import type { SessionUser } from "./auth";

type AuditInput = {
  actor: SessionUser | null;
  action: string;
  entity: string;
  entityId?: string | null;
  centerId?: string | null;
  before?: unknown;
  after?: unknown;
};

const toJson = (v: unknown) =>
  v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue);

/** Writes an audit-log row. Never throws — auditing must not break the user's action. */
export async function audit(input: AuditInput, tx: Prisma.TransactionClient = db) {
  try {
    let ip: string | null = null;
    let ua: string | null = null;
    try {
      const h = await headers();
      ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip");
      ua = h.get("user-agent");
    } catch {
      /* outside a request (seed / scripts) */
    }
    await tx.auditLog.create({
      data: {
        actorId: input.actor?.id ?? null,
        centerId: input.centerId ?? input.actor?.centerId ?? null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        before: toJson(input.before),
        after: toJson(input.after),
        ip,
        userAgent: ua?.slice(0, 300) ?? null,
      },
    });
  } catch (e) {
    console.error("[audit] failed", e);
  }
}
