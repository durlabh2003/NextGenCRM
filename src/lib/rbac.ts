import { notFound } from "next/navigation";
import type { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";

export type Permission =
  | "lead.view"
  | "lead.create"
  | "lead.update"
  | "lead.assign" // assign counselor within a center
  | "lead.transfer" // move lead between centers
  | "lead.delete"
  | "lead.bulk"
  | "lead.import"
  | "lead.export"
  | "lead.viewInternal" // counselling notes, internal activities
  | "lead.chooseCenter" // pick any center on create
  | "followup.manage"
  | "duplicates.review"
  | "application.manage" // create / update admission applications
  | "reports.view"
  | "users.manage" // Super Admin: everyone; Center Admin: own center's counselors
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
    case "SUPER_ADMIN":
      return true;
    case "CENTER_ADMIN":
      return [
        "lead.view",
        "lead.create",
        "lead.update",
        "lead.assign",
        "lead.bulk",
        "lead.import",
        "lead.export",
        "lead.viewInternal",
        "followup.manage",
        "application.manage",
        "reports.view",
        "users.manage",
        "audit.view",
      ].includes(p);
    case "COUNSELOR":
      if (p === "lead.create") return user.canCreateLeads;
      return ["lead.view", "lead.update", "lead.viewInternal", "followup.manage", "application.manage", "reports.view"].includes(p);
    case "PARTNER":
      return ["lead.view", "lead.create", "lead.export"].includes(p);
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
    case "SUPER_ADMIN":
      return base;
    case "CENTER_ADMIN":
      return { ...base, centerId: user.centerId ?? "__none__" };
    case "COUNSELOR":
      return { ...base, counselorId: user.id };
    case "PARTNER":
      return { ...base, partnerId: user.id };
    default:
      return { id: "__none__" };
  }
}

/** Scope for users that can be picked as counselors by this user. */
export function counselorScope(user: SessionUser): Prisma.UserWhereInput {
  const base: Prisma.UserWhereInput = { role: "COUNSELOR", isActive: true };
  if (user.role === "SUPER_ADMIN") return base;
  if (user.role === "CENTER_ADMIN") return { ...base, centerId: user.centerId ?? "__none__" };
  if (user.role === "COUNSELOR") return { ...base, id: user.id };
  return { id: "__none__" };
}

/** Throws 404 (not 403) so lead existence outside scope is never revealed. */
export function ensureFound<T>(value: T | null | undefined): T {
  if (!value) notFound();
  return value;
}

export const ROLE_LABEL: Record<SessionUser["role"], string> = {
  SUPER_ADMIN: "Super Admin",
  CENTER_ADMIN: "Center Admin",
  COUNSELOR: "Counselor",
  PARTNER: "Business Partner",
};
