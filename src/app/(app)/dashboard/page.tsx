import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { leadScope } from "@/lib/rbac";
import { db } from "@/lib/db";
import { LEAD_SOURCES, label } from "@/lib/constants";
import { istDayBounds } from "@/lib/utils";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";

export const metadata = { title: "Dashboard" };

function Stat({ label, value, hint, href }: { label: string; value: string | number; hint?: string; href?: string }) {
  const body = (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-slate-300">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{typeof value === "number" ? value.toLocaleString("en-IN") : value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

/** Single-hue horizontal bars (magnitude only) with the value always printed. */
function BarList({ rows, total, hrefFor }: { rows: { key: string; label: string; value: number }[]; total: number; hrefFor?: (key: string) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5 p-4">
      {rows.map((r) => {
        const pct = total ? Math.round((r.value / total) * 100) : 0;
        const inner = (
          <div className="group" title={`${r.label}: ${r.value.toLocaleString("en-IN")} (${pct}%)`}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
              <span className="truncate text-slate-700 group-hover:text-slate-900">{r.label}</span>
              <span className="shrink-0 tabular-nums text-slate-900">
                {r.value.toLocaleString("en-IN")} <span className="text-xs text-slate-500">{pct}%</span>
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100">
              <div className="h-2 rounded-full bg-brand-500 transition-[width] group-hover:bg-brand-700" style={{ width: `${(r.value / max) * 100}%` }} />
            </div>
          </div>
        );
        return <li key={r.key}>{hrefFor ? <Link href={hrefFor(r.key)}>{inner}</Link> : inner}</li>;
      })}
      {rows.length === 0 && <li className="py-4 text-center text-sm text-slate-500">No data yet.</li>}
    </ul>
  );
}

export default async function DashboardPage() {
  const user = await requireUser();
  const scope = leadScope(user);
  const today = istDayBounds();
  const now = new Date();
  const and = (w: Prisma.LeadWhereInput): Prisma.LeadWhereInput => ({ AND: [scope, w] });
  const isAdmin = user.role === "ADMIN" || user.role === "CENTER";

  const [total, newToday, hotOpen, dueToday, overdue, won, unassigned, stages, byStage, bySource] = await Promise.all([
    db.lead.count({ where: scope }),
    db.lead.count({ where: and({ createdAt: { gte: today.start, lt: today.end } }) }),
    db.lead.count({ where: and({ priority: "HOT", stage: { category: "OPEN" } }) }),
    db.lead.count({ where: and({ nextFollowUpAt: { gte: now, lt: today.end } }) }),
    db.lead.count({ where: and({ nextFollowUpAt: { lt: now } }) }),
    db.lead.count({ where: and({ stage: { category: "WON" } }) }),
    isAdmin ? db.lead.count({ where: and({ counselorId: null, stage: { category: "OPEN" } }) }) : Promise.resolve(0),
    db.leadStage.findMany({ orderBy: { order: "asc" }, select: { id: true, name: true } }),
    db.lead.groupBy({ by: ["stageId"], where: scope, _count: { _all: true } }),
    db.lead.groupBy({ by: ["source"], where: scope, _count: { _all: true } }),
  ]);

  const stageRows = stages
    .map((s) => ({ key: s.id, label: s.name, value: byStage.find((b) => b.stageId === s.id)?._count._all ?? 0 }))
    .filter((r) => r.value > 0);
  const sourceRows = bySource
    .map((b) => ({ key: b.source as string, label: label(LEAD_SOURCES, b.source), value: b._count._all }))
    .sort((a, b) => b.value - a.value);
  const conversion = total ? ((won / total) * 100).toFixed(1) : "0.0";

  // Team performance (admins only)
  let team: { id: string; name: string; group: string; leads: number; won: number; overdue: number }[] = [];
  if (isAdmin) {
    const [counselors, leadsBy, wonBy, overdueBy] = await Promise.all([
      db.user.findMany({
        where: { role: "COUNSELLOR", ...(user.role === "CENTER" ? { centerId: user.centerId } : {}) },
        select: { id: true, name: true, isActive: true, center: { select: { code: true } } },
      }),
      db.lead.groupBy({ by: ["counselorId"], where: scope, _count: { _all: true } }),
      db.lead.groupBy({ by: ["counselorId"], where: and({ stage: { category: "WON" } }), _count: { _all: true } }),
      db.lead.groupBy({ by: ["counselorId"], where: and({ nextFollowUpAt: { lt: now } }), _count: { _all: true } }),
    ]);
    const get = (arr: { counselorId: string | null; _count: { _all: number } }[], id: string) => arr.find((x) => x.counselorId === id)?._count._all ?? 0;
    team = counselors
      .map((c) => ({ id: c.id, name: c.name + (c.isActive ? "" : " (inactive)"), group: c.center?.code ?? "", leads: get(leadsBy, c.id), won: get(wonBy, c.id), overdue: get(overdueBy, c.id) }))
      .sort((a, b) => b.won - a.won || b.leads - a.leads);
  }

  // First-run checklist for a fresh (empty) installation
  const setup: { done: boolean; label: string; href: string }[] =
    user.role === "ADMIN"
      ? await Promise.all([
          db.center.count(),
          db.user.count({ where: { role: "COUNSELLOR" } }),
          db.course.count(),
          db.university.count(),
          db.admissionSession.count(),
        ]).then(([centers, counsellors, courses, universities, sessions]) => [
          { done: centers > 0, label: "Add your centers", href: "/admin/centers" },
          { done: counsellors > 0, label: "Create Center and Counsellor logins", href: "/admin/users" },
          { done: courses > 0 && universities > 0, label: "Add courses, specializations and universities", href: "/admin/masters" },
          { done: sessions > 0, label: "Add admission sessions", href: "/admin/masters" },
          { done: total > 0, label: "Add or import your first leads", href: "/leads/new" },
        ])
      : [];
  const setupLeft = setup.filter((s) => !s.done).length;

  const greeting = user.role === "COUNSELLOR" ? "Your pipeline today" : user.role === "CENTER" ? `${user.centerName} overview` : "All centers overview";

  return (
    <div>
      <PageHeader title={`Welcome, ${user.name.split(" ")[0]}`} subtitle={greeting} />

      {setupLeft > 0 && (
        <Card className="mb-5">
          <CardHeader title="Get started" subtitle={`${setup.length - setupLeft} of ${setup.length} steps done`} />
          <ol className="divide-y divide-slate-100">
            {setup.map((s, i) => (
              <li key={s.label} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${s.done ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                  {s.done ? "✓" : i + 1}
                </span>
                {s.done ? (
                  <span className="text-slate-500 line-through">{s.label}</span>
                ) : (
                  <Link href={s.href} className="font-medium text-brand-700 hover:underline">
                    {s.label} →
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Stat label="Total leads" value={total} href="/leads" />
        <Stat label="New today" value={newToday} />
        <Stat label="Hot & open" value={hotOpen} href="/leads?priority=HOT" />
        <Stat label="Follow-ups left today" value={dueToday} href="/leads?fu=today" />
        <Stat label="Overdue follow-ups" value={overdue} href="/leads?fu=overdue" hint={overdue ? "Needs attention" : "All caught up"} />
        <Stat label="Admissions confirmed" value={won} />
        <Stat label="Conversion rate" value={`${conversion}%`} hint="Confirmed ÷ all leads" />
      </div>

      {isAdmin && unassigned > 0 && (
        <Link href="/leads?counselor=none" className="mt-4 block rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100">
          <strong>{unassigned}</strong> open lead{unassigned === 1 ? " is" : "s are"} not assigned to a counsellor →
        </Link>
      )}

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Leads by stage" subtitle="Share of all leads in scope" />
          <BarList rows={stageRows} total={total} hrefFor={(k) => `/leads?stage=${k}`} />
        </Card>
        <Card>
          <CardHeader title="Leads by source" subtitle="Where students come from" />
          <BarList rows={sourceRows} total={total} hrefFor={(k) => `/leads?source=${k}`} />
        </Card>
      </div>

      {isAdmin && team.length > 0 && (
        <Card className="mt-5">
          <CardHeader title="Counsellor performance" subtitle="All-time, within your scope" />
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-semibold">Counsellor</th>
                  {user.role === "ADMIN" && <th className="px-4 py-2 font-semibold">Center</th>}
                  <th className="px-4 py-2 text-right font-semibold">Leads</th>
                  <th className="px-4 py-2 text-right font-semibold">Admissions</th>
                  <th className="px-4 py-2 text-right font-semibold">Conversion</th>
                  <th className="px-4 py-2 text-right font-semibold">Overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {team.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2">
                      <Link href={`/leads?counselor=${t.id}`} className="font-medium text-slate-900 hover:text-brand-700">
                        {t.name}
                      </Link>
                    </td>
                    {user.role === "ADMIN" && <td className="px-4 py-2 text-slate-600">{t.group}</td>}
                    <td className="px-4 py-2 text-right tabular-nums">{t.leads}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{t.won}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{t.leads ? ((t.won / t.leads) * 100).toFixed(1) : "0.0"}%</td>
                    <td className={`px-4 py-2 text-right tabular-nums ${t.overdue ? "font-medium text-red-600" : "text-slate-500"}`}>{t.overdue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
