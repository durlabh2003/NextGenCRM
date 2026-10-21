import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/db";
import { STUDY_MODES, label } from "@/lib/constants";
import { formatDate } from "@/lib/utils";
import { APPLICATIONS_PAGE_SIZE, getApplicationOptions, listApplications, type ApplicationFilters } from "@/server/applications";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { AdmissionStageBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Applications" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  if (!can(user, "application.manage")) notFound();
  const sp = await searchParams;
  const f: ApplicationFilters = {
    q: one(sp.q)?.slice(0, 100),
    stage: one(sp.stage),
    university: one(sp.university),
    center: one(sp.center),
    page: Math.max(1, Number(one(sp.page)) || 1),
  };

  const [{ rows, total, pages, byStage }, options, centers] = await Promise.all([
    listApplications(user, f),
    getApplicationOptions(),
    user.role === "SUPER_ADMIN" ? db.center.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
  ]);
  const countFor = (id: string) => byStage.find((b) => b.stageId === id)?._count._all ?? 0;
  const allCount = byStage.reduce((n, b) => n + b._count._all, 0);
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: f.q, stage: f.stage, university: f.university, center: f.center, ...patch })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/applications?${s}` : "/applications";
  };

  return (
    <div>
      <PageHeader
        title="Applications"
        subtitle={`${total.toLocaleString("en-IN")} ${total === 1 ? "application" : "applications"} · add new ones from a lead's page`}
      />

      {/* Stage pipeline */}
      <div className="mb-4 flex flex-wrap gap-2">
        <Link href={qs({ stage: undefined, page: undefined })} className={`rounded-full border px-3 py-1 text-xs font-medium ${!f.stage ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"}`}>
          All <span className="tabular-nums opacity-80">{allCount}</span>
        </Link>
        {options.stages.map((s) => (
          <Link
            key={s.id}
            href={qs({ stage: s.id, page: undefined })}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${f.stage === s.id ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"}`}
          >
            {s.name} <span className="tabular-nums opacity-80">{countFor(s.id)}</span>
          </Link>
        ))}
      </div>

      <Card className="mb-4 p-4">
        <form className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5" action="/applications">
          <label className="block lg:col-span-2">
            <span className="label">Search</span>
            <input name="q" defaultValue={f.q} placeholder="Student, Lead ID, application / enrollment no." className="field" />
          </label>
          {f.stage && <input type="hidden" name="stage" value={f.stage} />}
          <label className="block">
            <span className="label">University</span>
            <select name="university" defaultValue={f.university ?? ""} className="field">
              <option value="">All</option>
              {options.universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          {user.role === "SUPER_ADMIN" && (
            <label className="block">
              <span className="label">Center</span>
              <select name="center" defaultValue={f.center ?? ""} className="field">
                <option value="">All</option>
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
            <Link href="/applications" className="text-xs text-slate-500 hover:text-slate-900">
              Reset
            </Link>
          </div>
        </form>
      </Card>

      <Card>
        {rows.length === 0 ? (
          <EmptyState title={allCount === 0 ? "No applications yet" : "No applications match these filters"}>
            {allCount === 0 ? (
              <>
                Open a lead and use <strong>Applications → Add application</strong> once the student is ready to apply.
              </>
            ) : (
              <Link href="/applications" className="text-brand-700 hover:underline">
                Clear filters
              </Link>
            )}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-semibold">Student</th>
                  <th className="px-4 py-2 font-semibold">University · Course</th>
                  <th className="px-4 py-2 font-semibold">Session · Mode</th>
                  <th className="px-4 py-2 font-semibold">Stage</th>
                  <th className="px-4 py-2 font-semibold">App / Enrollment no.</th>
                  {user.role !== "COUNSELOR" && <th className="px-4 py-2 font-semibold">Counselor</th>}
                  <th className="px-4 py-2 font-semibold">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2">
                      <Link href={`/leads/${a.lead.id}#applications`} className="font-medium text-slate-900 hover:text-brand-700">
                        {a.lead.fullName}
                      </Link>
                      <p className="font-mono text-xs text-slate-500">
                        {a.lead.leadCode}
                        {user.role === "SUPER_ADMIN" && ` · ${a.lead.center.code}`}
                      </p>
                    </td>
                    <td className="px-4 py-2">
                      <p className="text-slate-900">{a.university.name}</p>
                      <p className="text-xs text-slate-500">
                        {a.course.name}
                        {a.specialization && ` · ${a.specialization.name}`}
                      </p>
                    </td>
                    <td className="px-4 py-2 text-slate-600">
                      {[a.session?.name, a.studyMode ? label(STUDY_MODES, a.studyMode) : null].filter(Boolean).join(" · ") || "—"}
                    </td>
                    <td className="px-4 py-2">
                      <AdmissionStageBadge name={a.stage.name} category={a.stage.category} />
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-slate-600">
                      {a.applicationNo ?? "—"}
                      {a.enrollmentNo && <p className="text-emerald-700">{a.enrollmentNo}</p>}
                    </td>
                    {user.role !== "COUNSELOR" && <td className="px-4 py-2 text-slate-600">{a.lead.counselor?.name ?? "—"}</td>}
                    <td className="px-4 py-2 text-slate-500">{formatDate(a.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
            <span>
              {(f.page - 1) * APPLICATIONS_PAGE_SIZE + 1}–{Math.min(f.page * APPLICATIONS_PAGE_SIZE, total)} of {total}
            </span>
            <div className="flex gap-2">
              {f.page > 1 && <Link href={qs({ page: String(f.page - 1) })} className="rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-50">Previous</Link>}
              {f.page < pages && <Link href={qs({ page: String(f.page + 1) })} className="rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-50">Next</Link>}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
