import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";
import { AUDIT_PAGE_SIZE, listAudit } from "@/server/admin";
import { Card, EmptyState } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Audit log" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  if (!can(user, "audit.view") || (user.role !== "SUPER_ADMIN" && user.role !== "CENTER_ADMIN")) notFound();
  const sp = await searchParams;
  const f = {
    action: sp.action?.trim().slice(0, 60) || undefined,
    entity: sp.entity || undefined,
    actor: sp.actor || undefined,
    page: Math.max(1, Number(sp.page) || 1),
  };
  const { rows, total, pages, entities } = await listAudit(user, f);
  const qs = (page: number) => {
    const p = new URLSearchParams();
    if (f.action) p.set("action", f.action);
    if (f.entity) p.set("entity", f.entity);
    if (f.actor) p.set("actor", f.actor);
    p.set("page", String(page));
    return `/admin/audit?${p.toString()}`;
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <form action="/admin/audit" className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="label">Action starts with</span>
            <input name="action" defaultValue={f.action} placeholder="lead.export, user., login" className="field w-56" />
          </label>
          <label className="block">
            <span className="label">Entity</span>
            <select name="entity" defaultValue={f.entity ?? ""} className="field w-44">
              <option value="">All</option>
              {entities.map((e) => (
                <option key={e}>{e}</option>
              ))}
            </select>
          </label>
          {f.actor && <input type="hidden" name="actor" value={f.actor} />}
          <Button type="submit" size="sm">
            Apply
          </Button>
          <Link href="/admin/audit" className="text-xs text-slate-500 hover:text-slate-900">
            Reset
          </Link>
          <span className="ml-auto text-xs text-slate-500">{total.toLocaleString("en-IN")} entries{user.role === "CENTER_ADMIN" ? ` · ${user.centerName}` : ""}</span>
        </form>
      </Card>

      <Card>
        {rows.length === 0 ? (
          <EmptyState title="No audit entries match" />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-semibold">When</th>
                  <th className="px-4 py-2 font-semibold">Who</th>
                  <th className="px-4 py-2 font-semibold">Action</th>
                  <th className="px-4 py-2 font-semibold">Entity</th>
                  <th className="px-4 py-2 font-semibold">Details</th>
                  <th className="px-4 py-2 font-semibold">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className="align-top hover:bg-slate-50">
                    <td className="whitespace-nowrap px-4 py-2 text-slate-600">{formatDateTime(r.createdAt)}</td>
                    <td className="px-4 py-2">
                      {r.actor ? (
                        <Link href={`/admin/audit?actor=${r.actorId}`} className="text-slate-900 hover:text-brand-700" title={r.actor.email}>
                          {r.actor.name}
                        </Link>
                      ) : (
                        <span className="text-slate-400">System</span>
                      )}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-slate-700">{r.action}</td>
                    <td className="px-4 py-2 text-slate-600">
                      {r.entity === "Lead" && r.entityId ? (
                        <Link href={`/leads/${r.entityId}`} className="hover:text-brand-700">
                          Lead
                        </Link>
                      ) : (
                        r.entity
                      )}
                    </td>
                    <td className="max-w-md px-4 py-2">
                      {r.before || r.after ? (
                        <details>
                          <summary className="cursor-pointer text-xs text-brand-700">View</summary>
                          <div className="mt-1 grid gap-2 text-xs">
                            {r.before != null && (
                              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-red-50 p-2 text-red-900">{JSON.stringify(r.before, null, 2)}</pre>
                            )}
                            {r.after != null && (
                              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-emerald-50 p-2 text-emerald-900">{JSON.stringify(r.after, null, 2)}</pre>
                            )}
                          </div>
                        </details>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-slate-500">{r.ip ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
            <span>
              {(f.page - 1) * AUDIT_PAGE_SIZE + 1}–{Math.min(f.page * AUDIT_PAGE_SIZE, total)} of {total}
            </span>
            <div className="flex gap-2">
              {f.page > 1 && <Link href={qs(f.page - 1)} className="rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-50">Previous</Link>}
              {f.page < pages && <Link href={qs(f.page + 1)} className="rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-50">Next</Link>}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
