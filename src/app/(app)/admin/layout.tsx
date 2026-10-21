import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/ui/card";
import { AdminTabs } from "@/components/admin/admin-tabs";
import { adminTabs } from "./tabs";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const tabs = adminTabs(user);
  if (tabs.length === 0) notFound();
  return (
    <div>
      <PageHeader title="Administration" subtitle={user.role === "SUPER_ADMIN" ? "Centers, users, masters, targets and audit trail" : `${user.centerName} · counselors, targets and audit trail`} />
      <AdminTabs tabs={tabs} />
      {children}
    </div>
  );
}
