import { requireUser } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/rbac";
import { db } from "@/lib/db";
import { Card, CardHeader } from "@/components/ui/card";
import { PasswordForm } from "./password-form";

export const metadata = { title: "My account" };


export default async function AccountPage() {
  const user = await requireUser();
  const me = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { phone: true, lastLoginAt: true } });
  const rows: [string, string][] = [
    ["Name", user.name],
    ["Email", user.email],
    ["Phone", me.phone ?? "—"],
    ["Role", ROLE_LABEL[user.role]],
    ["Center", user.centerName ?? (user.role === "ADMIN" ? "All centers" : "—")],
    ["Last sign-in", me.lastLoginAt ? me.lastLoginAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "—"],
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">My account</h1>
        <p className="text-sm text-slate-500">Your profile and password. An Admin can change your name, email, role or center.</p>
      </div>
      <Card>
        <CardHeader title="Profile" />
        <dl className="grid gap-x-6 gap-y-3 p-4 text-sm sm:grid-cols-2">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-slate-500">{k}</dt>
              <dd className="font-medium text-slate-900">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card>
        <CardHeader title="Change password" subtitle="You stay signed in here; other devices are signed out." />
        <PasswordForm />
      </Card>
    </div>
  );
}
