import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/db";
import { buildReports, parseReportParams, type ReportParams, type ReportTable } from "@/server/reports";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Reports" };

const istToday = () => new Date(Date.now() + 330 * 60_000);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

function presets() {
  const t = istToday();
  const y = t.getUTCFullYear();
  const m = t.getUTCMonth();
  return [
    { label: "This month", from: ymd(new Date(Date.UTC(y, m, 1))), to: ymd(t) },
    { label: "Last 30 days", from: ymd(new Date(t.getTime() - 29 * 86_400_000)), to: ymd(t) },
    { label: "Last month", from: ymd(new Date(Date.UTC(y, m - 1, 1))), to: ymd(new Date(Date.UTC(y, m, 0))) },
    { label: "This year", from: `${y}-01-01`, to: ymd(t) },
    { label: "All time", from: "", to: "" },
  ];
}

function query(p: ReportParams, patch: Partial<ReportParams> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...p, ...patch })) if (v) q.set(k, v);
  return q.toString();
}

function Table({ t, exportHref }: { t: ReportTable; exportHref: string }) {
  const max = t.barKey ? Math.max(1, ...t.rows.map((r) => Number(r[t.barKey!]) || 0)) : 1;
  return (
    <Card>
      <CardHeader
        title={t.title}
        subtitle={t.subtitle}
        action={
          t.rows.length > 0 && (
            <a href={exportHref} className="shrink-0 rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50">
              CSV
            </a>
          )
        }
      />
      {t.rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-slate-500">No data for this period.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                {t.columns.map((c) => (
                  <th key={c.key} className={`px-4 py-2 font-semibold ${c.numeric ? "text-right" : "text-left"}`}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {t.rows.map((r, i) => (
                <tr key={i} className="hover:bg-slate-50">
                  {t.columns.map((c, ci) => (
                    <td key={c.key} className={`px-4 py-2 ${c.numeric ? "text-right tabular-nums" : ""} ${ci === 0 ? "font-medium text-slate-900" : "text-slate-700"}`}>
                      {typeof r[c.key] === "number" ? (r[c.key] as number).toLocaleString("en-IN") : r[c.key]}
                      {ci === 0 && t.barKey && (
                        <div className="mt-1 h-1.5 min-w-24 rounded-full bg-slate-100">
                          <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${((Number(r[t.barKey]) || 0) / max) * 100}%` }} />
                        </div>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  if (!can(user, "reports.view")) notFound();
  const p = parseReportParams(await searchParams);
  const [tables, centers] = await Promise.all([
    buildReports(user, p),
    user.role === "SUPER_ADMIN" ? db.center.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
  ]);
  const period = p.from || p.to ? `${p.from ?? "start"} → ${p.to ?? "today"}` : "All time";
  const wide = new Set(["counselors", "centers", "targets", "partners"]);

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle={`${period}${user.role === "CENTER_ADMIN" ? ` · ${user.centerName}` : user.role === "COUNSELOR" ? " · your leads" : ""}`}
      />

      <Card className="mb-5 p-4">
        <div className="mb-3 flex flex-wrap gap-2">
          {presets().map((pr) => {
            const active = (p.from ?? "") === pr.from && (p.to ?? "") === pr.to;
            return (
              <Link
                key={pr.label}
                href={`/reports?${query(p, { from: pr.from || undefined, to: pr.to || undefined })}`}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${active ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"}`}
              >
                {pr.label}
              </Link>
            );
          })}
        </div>
        <form action="/reports" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <label className="block">
            <span className="label">Created from</span>
            <input type="date" name="from" defaultValue={p.from} className="field" />
          </label>
          <label className="block">
            <span className="label">Created to</span>
            <input type="date" name="to" defaultValue={p.to} className="field" />
          </label>
          <label className="block">
            <span className="label">Target month</span>
            <input type="month" name="month" defaultValue={p.month} className="field" />
          </label>
          {user.role === "SUPER_ADMIN" && (
            <label className="block">
              <span className="label">Center</span>
              <select name="center" defaultValue={p.center ?? ""} className="field">
                <option value="">All centers</option>
                {centers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="flex items-end gap-2">
            <Button type="submit" size="sm">
              Apply
            </Button>
            <Link href="/reports" className="text-xs text-slate-500 hover:text-slate-900">
              Reset
            </Link>
          </div>
        </form>
      </Card>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {tables.map((t) => (
          <div key={t.key} className={wide.has(t.key) ? "xl:col-span-2" : ""}>
            <Table t={t} exportHref={`/api/reports/export?${query(p, { report: t.key } as Partial<ReportParams>)}`} />
          </div>
        ))}
      </div>
    </div>
  );
}
