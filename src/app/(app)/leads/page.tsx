import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { parseLeadFilters, type LeadFilters as Filters } from "@/lib/validators";
import { getLeadFormOptions, listLeads } from "@/server/leads";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { LeadFilters } from "@/components/leads/lead-filters";
import { LeadTable } from "@/components/leads/lead-table";

export const metadata = { title: "Leads" };

function toQuery(f: Filters, patch: Partial<Record<keyof Filters, string | number | undefined>> = {}) {
  const p = new URLSearchParams();
  const merged: Record<string, unknown> = { ...f, ...patch };
  for (const [k, v] of Object.entries(merged)) {
    if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) continue;
    p.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  return p.toString();
}

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const f = parseLeadFilters(await searchParams);
  const [{ rows, total, pages }, options] = await Promise.all([listLeads(user, f), getLeadFormOptions(user)]);
  const filtered = toQuery(f, { page: undefined, size: undefined, sort: undefined, dir: undefined }) !== "";
  const from = total === 0 ? 0 : (f.page - 1) * f.size + 1;
  const to = Math.min(f.page * f.size, total);

  return (
    <div>
      <PageHeader
        title={f.dup ? "Duplicate leads" : "Leads"}
        subtitle={`${total.toLocaleString("en-IN")} ${total === 1 ? "lead" : "leads"}${user.role === "CENTER" ? ` in ${user.centerName}` : user.role === "COUNSELLOR" ? " assigned to you" : ""}`}
        actions={
          <>
            {can(user, "lead.export") && (
              <a href={`/api/leads/export?${toQuery(f, { page: undefined, size: undefined })}`} className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50">
                Export CSV
              </a>
            )}
            {can(user, "lead.import") && (
              <LinkButton href="/leads/import" variant="secondary">
                Import
              </LinkButton>
            )}
            {can(user, "lead.create") && <LinkButton href="/leads/new">+ New lead</LinkButton>}
          </>
        }
      />

      <LeadFilters
        f={f}
        options={options}
        show={{
          center: user.role === "ADMIN",
          counselor: user.role === "ADMIN" || user.role === "CENTER",
          duplicates: true,
        }}
      />

      {rows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white">
          {filtered ? (
            <EmptyState title="No leads match these filters">
              <Link href="/leads" className="text-brand-700 hover:underline">
                Clear filters
              </Link>
            </EmptyState>
          ) : (
            <EmptyState title="No leads yet">
              {can(user, "lead.create") ? (
                <span>
                  <Link href="/leads/new" className="text-brand-700 hover:underline">
                    Add your first lead
                  </Link>
                  {can(user, "lead.import") && (
                    <>
                      {" "}or{" "}
                      <Link href="/leads/import" className="text-brand-700 hover:underline">
                        import a CSV
                      </Link>
                    </>
                  )}
                  .
                </span>
              ) : (
                "Leads assigned to you will appear here."
              )}
            </EmptyState>
          )}
        </div>
      ) : (
        <LeadTable
          rows={rows}
          options={{ counselors: options.counselors, centers: options.centers, stages: options.stages, lostReasons: options.lostReasons }}
          perms={{
            bulk: can(user, "lead.bulk"),
            transfer: can(user, "lead.transfer"),
            delete: can(user, "lead.delete"),
            export: can(user, "lead.export"),
            showCenter: user.role === "ADMIN",
            showCounselor: user.role === "ADMIN" || user.role === "CENTER",
          }}
        />
      )}

      <div className="mt-4 flex flex-col items-center justify-between gap-3 text-sm text-slate-600 sm:flex-row">
        <div className="flex items-center gap-2">
          <span>
            Showing {from}–{to} of {total.toLocaleString("en-IN")}
          </span>
          <span className="text-slate-300">|</span>
          {[25, 50, 100].map((n) => (
            <Link key={n} href={`/leads?${toQuery(f, { size: n, page: 1 })}`} className={n === f.size ? "font-semibold text-slate-900" : "text-brand-700 hover:underline"}>
              {n}
            </Link>
          ))}
          <span>per page</span>
        </div>
        <div className="flex items-center gap-1">
          <PageLink disabled={f.page <= 1} href={`/leads?${toQuery(f, { page: f.page - 1 })}`}>
            ← Prev
          </PageLink>
          <span className="px-2">
            Page {f.page} of {pages}
          </span>
          <PageLink disabled={f.page >= pages} href={`/leads?${toQuery(f, { page: f.page + 1 })}`}>
            Next →
          </PageLink>
        </div>
      </div>
    </div>
  );
}

function PageLink({ href, disabled, children }: { href: string; disabled: boolean; children: React.ReactNode }) {
  if (disabled) return <span className="rounded-md px-3 py-1.5 text-slate-300">{children}</span>;
  return (
    <Link href={href} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 hover:bg-slate-50">
      {children}
    </Link>
  );
}
