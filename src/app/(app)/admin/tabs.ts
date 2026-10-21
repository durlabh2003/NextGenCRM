import type { SessionUser } from "@/lib/auth";
import { can } from "@/lib/rbac";

/** Administration sections this user may open, in display order. */
export function adminTabs(user: SessionUser) {
  const tabs: { href: string; label: string }[] = [];
  if (can(user, "users.manage")) tabs.push({ href: "/admin/users", label: user.role === "SUPER_ADMIN" ? "Users" : "Counselors" });
  if (can(user, "admin.access")) tabs.push({ href: "/admin/centers", label: "Centers" }, { href: "/admin/masters", label: "Masters & stages" });
  if (can(user, "users.manage")) tabs.push({ href: "/admin/targets", label: "Targets" });
  if (can(user, "audit.view") && (user.role === "SUPER_ADMIN" || user.role === "CENTER_ADMIN")) tabs.push({ href: "/admin/audit", label: "Audit log" });
  return tabs;
}
