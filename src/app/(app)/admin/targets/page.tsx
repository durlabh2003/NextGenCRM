import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/db";
import { targetSubjects } from "@/server/admin";
import { currentMonthIST } from "@/server/reports";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActionForm } from "@/components/ui/action-form";
import { saveTargetsAction } from "../actions";

export const metadata = { title: "Targets" };

export default async function TargetsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser();
  if (!can(user, "users.manage")) notFound();
  const sp = await searchParams;
  const month = sp.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : currentMonthIST();

  const [{ centers, counselors }, existing] = await Promise.all([targetSubjects(user), db.target.findMany({ where: { period: month } })]);
  const forUser = (id: string) => existing.find((t) => t.userId === id && !t.centerId);
  const forCenter = (id: string) => existing.find((t) => t.centerId === id && !t.userId);

  const rows = [
    ...centers.map((c) => ({ key: `c:${c.id}`, name: c.name, kind: "Center", t: forCenter(c.id) })),
    ...counselors.map((c) => ({ key: `u:${c.id}`, name: c.name, kind: `Counselor${user.role === "SUPER_ADMIN" && c.center ? ` · ${c.center.code}` : ""}`, t: forUser(c.id) })),
  ];

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <form action="/admin/targets" className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="label">Month</span>
            <input type="month" name="month" defaultValue={month} className="field" />
          </label>
          <Button type="submit" size="sm" variant="secondary">
            Load
          </Button>
          <p className="text-xs text-slate-500">Achievement is tracked under Reports → Target vs achievement. Leave both at 0 to remove a target.</p>
        </form>
      </Card>

      <Card>
        <CardHeader title={`Monthly targets · ${month}`} subtitle="Leads to create and admissions to confirm in the month" />
        <ActionForm action={saveTargetsAction} submitLabel="Save targets" footerClassName="border-t border-slate-100 px-4 py-3" className="space-y-0">
          <input type="hidden" name="period" value={month} />
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-semibold">Name</th>
                  <th className="px-4 py-2 font-semibold">Type</th>
                  <th className="px-4 py-2 font-semibold">Leads target</th>
                  <th className="px-4 py-2 font-semibold">Admissions target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td className="px-4 py-2 font-medium text-slate-900">{r.name}</td>
                    <td className="px-4 py-2 text-slate-500">{r.kind}</td>
                    <td className="px-4 py-2">
                      <input type="number" min={0} max={100000} name={`${r.key}:leads`} defaultValue={r.t?.leadsTarget ?? 0} className="field w-28" />
                    </td>
                    <td className="px-4 py-2">
                      <input type="number" min={0} max={100000} name={`${r.key}:adm`} defaultValue={r.t?.admissionsTarget ?? 0} className="field w-28" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ActionForm>
      </Card>
    </div>
  );
}
