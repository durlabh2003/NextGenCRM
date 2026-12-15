import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { can, ROLE_LABEL } from "@/lib/rbac";
import { initials } from "@/lib/utils";
import { logoutAction } from "@/app/login/actions";
import { MobileNav, Sidebar, type NavItem } from "@/components/layout/sidebar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();

  const items: NavItem[] = [
    { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
    { href: "/leads", label: "Leads", icon: "leads" },
  ];
  if (can(user, "followup.manage")) items.push({ href: "/follow-ups", label: "Follow-ups", icon: "followups" });
  if (can(user, "lead.import")) items.push({ href: "/leads/import", label: "Import Leads", icon: "import" });
  if (can(user, "duplicates.review")) items.push({ href: "/leads?dup=1", label: "Duplicates", icon: "duplicates" });
  if (can(user, "application.manage")) items.push({ href: "/applications", label: "Applications", icon: "applications" });
  if (can(user, "reports.view")) items.push({ href: "/reports", label: "Reports", icon: "reports" });
  if (can(user, "users.manage") || can(user, "admin.access")) items.push({ href: "/admin", label: "Administration", icon: "admin" });

  return (
    <div className="min-h-screen lg:pl-60">
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-14 items-center gap-2 border-b border-slate-100 px-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-xs font-bold text-white">NG</div>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-slate-900">NextGen CRM</p>
            <p className="text-[11px] text-slate-500">Education Services</p>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <Sidebar items={items} />
        </div>
        <div className="border-t border-slate-100 p-3 text-xs text-slate-500">
          {user.centerName ?? (user.role === "ADMIN" ? "All centers" : "")}
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur">
        <div className="flex items-center gap-2 lg:hidden">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-600 text-[10px] font-bold text-white">NG</div>
          <span className="text-sm font-semibold">NextGen CRM</span>
        </div>
        <div className="hidden text-sm text-slate-500 lg:block">
          {user.role === "ADMIN" ? "Owner workspace · all centers" : user.centerName}
        </div>
        <div className="flex items-center gap-3">
          <Link href="/account" title="My account · change password" className="flex items-center gap-3 rounded-md px-1 py-0.5 hover:bg-slate-100">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-slate-900">{user.name}</p>
              <p className="text-[11px] text-slate-500">{ROLE_LABEL[user.role]} · My account</p>
            </div>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">
              {initials(user.name)}
            </div>
          </Link>
          <form action={logoutAction}>
            <button className="rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900">Sign out</button>
          </form>
        </div>
      </header>
      <MobileNav items={items} />

      <main className="mx-auto max-w-[1400px] p-4 sm:p-6">{children}</main>
    </div>
  );
}
