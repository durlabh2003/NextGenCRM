import { notFound } from "next/navigation";
import type { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";

export type Permission =
  | "lead.view"
  | "lead.create"
  | "lead.update"
  | "lead.assign" // assign counsellor within a center
  | "lead.transfer" // move lead between centers
  | "lead.delete"
  | "lead.bulk"
  | "lead.import"
  | "lead.export"
  | "lead.chooseCenter" // pick any center on create
  | "followup.manage"
  | "duplicates.review"
  | "application.manage" // create / update admission applications
  | "reports.view"
  | "users.manage" // Admin: everyone; Center: own center's counsellors
  | "admin.access" // centers, masters, stages, targets
  | "audit.view";

export class ForbiddenError extends Error {
  constructor(message = "You do not have permission to perform this action.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export function can(user: SessionUser, p: Permission): boolean {
  switch (user.role) {
    case "ADMIN":
      return true;
    case "CENTER":
      return [
        "lead.view",
        "lead.create",
        "lead.update",
        "lead.assign",
        "lead.bulk",
        "lead.import",
        "lead.export",
        "followup.manage",
        "application.manage",
        "reports.view",
        "users.manage",
        "audit.view",
      ].includes(p);
    case "COUNSELLOR":
      if (p === "lead.create") return user.canCreateLeads;
      return ["lead.view", "lead.update", "followup.manage", "application.manage", "reports.view"].includes(p);
    default:
      return false;
  }
}

export function assertCan(user: SessionUser, p: Permission) {
  if (!can(user, p)) throw new ForbiddenError();
}

/**
 * The ONLY place that decides which leads a user may see.
 * Every lead query must be AND-ed with this.
 */
export function leadScope(user: SessionUser): Prisma.LeadWhereInput {
  const base: Prisma.LeadWhereInput = { deletedAt: null };
  switch (user.role) {
    case "ADMIN":
      return base;
    case "CENTER":
      return { ...base, centerId: user.centerId ?? "__none__" };
    case "COUNSELLOR":
      return { ...base, counselorId: user.id };
    default:
      return { id: "__none__" };
  }
}

/** Scope for users that can be picked as counselors by this user. */
export function counselorScope(user: SessionUser): Prisma.UserWhereInput {
  const base: Prisma.UserWhereInput = { role: "COUNSELLOR", isActive: true };
  if (user.role === "ADMIN") return base;
  if (user.role === "CENTER") return { ...base, centerId: user.centerId ?? "__none__" };
  return { ...base, id: user.id }; // COUNSELLOR: only themselves
}

/** Throws 404 (not 403) so lead existence outside scope is never revealed. */
export function ensureFound<T>(value: T | null | undefined): T {
  if (!value) notFound();
  return value;
}

export const ROLE_LABEL: Record<SessionUser["role"], string> = {
  ADMIN: "Admin",
  CENTER: "Center",
  COUNSELLOR: "Counsellor",
};

export const ROLE_OPTIONS = (Object.keys(ROLE_LABEL) as SessionUser["role"][]).map((value) => ({ value, label: ROLE_LABEL[value] }));
