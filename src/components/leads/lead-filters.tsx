import Link from "next/link";
import type { LeadFormOptions } from "@/server/leads";
import type { LeadFilters as Filters } from "@/lib/validators";
import { INDIAN_STATES, LEAD_SOURCES, PRIORITIES, STUDY_MODES } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = {
  f: Filters;
  options: LeadFormOptions;
  show: { center: boolean; counselor: boolean; partner: boolean; duplicates: boolean };
};

function Sel({ name, value, children, label }: { name: string; value?: string; label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <select name={name} defaultValue={value ?? ""} className="field">
        <option value="">All</option>
        {children}
      </select>
    </label>
  );
}

const FU_CHIPS = [
  { v: "overdue", l: "Overdue" },
  { v: "today", l: "Due today" },
  { v: "upcoming", l: "Upcoming" },
  { v: "none", l: "No follow-up" },
] as const;

export function LeadFilters({ f, options, show }: Props) {
  const advancedCount = [f.mode, f.course, f.university, f.state, f.from, f.to, f.partner, f.dup].filter(Boolean).length;

  const chipHref = (fu?: string) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) {
      if (k === "page" || k === "fu" || v === undefined || v === "" || (Array.isArray(v) && !v.length)) continue;
      p.set(k, Array.isArray(v) ? v.join(",") : String(v));
    }
    if (fu) p.set("fu", fu);
    return `/leads?${p.toString()}`;
  };

  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-wrap gap-2">
        <Link href={chipHref()} className={cn("rounded-full border px-3 py-1 text-xs font-medium", !f.fu ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50")}>
          All
        </Link>
        {FU_CHIPS.map((c) => (
          <Link
            key={c.v}
            href={chipHref(c.v)}
            className={cn("rounded-full border px-3 py-1 text-xs font-medium", f.fu === c.v ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50")}
          >
            {c.l}
          </Link>
        ))}
      </div>

      <form method="get" action="/leads" className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        {f.fu && <input type="hidden" name="fu" value={f.fu} />}
        <input type="hidden" name="sort" value={f.sort} />
        <input type="hidden" name="dir" value={f.dir} />
        <input type="hidden" name="size" value={f.size} />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
          <label className="col-span-2 block">
            <span className="label">Search</span>
            <input name="q" defaultValue={f.q} placeholder="Name, Lead ID, mobile, email, city" className="field" />
          </label>
          <Sel name="stage" label="Stage" value={f.stage[0]}>
            {options.stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Sel>
          <Sel name="priority" label="Priority" value={f.priority[0]}>
            {PRIORITIES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Sel>
          <Sel name="source" label="Source" value={f.source[0]}>
            {LEAD_SOURCES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Sel>
          {show.center ? (
            <Sel name="center" label="Center" value={f.center}>
              {options.centers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Sel>
          ) : show.counselor ? (
            <Sel name="counselor" label="Counselor" value={f.counselor}>
              <option value="none">Unassigned</option>
              {options.counselors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Sel>
          ) : null}
        </div>

        <details className="group mt-3" open={advancedCount > 0}>
          <summary className="cursor-pointer select-none text-xs font-medium text-brand-700">
            More filters{advancedCount ? ` (${advancedCount})` : ""}
          </summary>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
            {show.center && show.counselor && (
              <Sel name="counselor" label="Counselor" value={f.counselor}>
                <option value="none">Unassigned</option>
                {options.counselors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Sel>
            )}
            {show.partner && (
              <Sel name="partner" label="Business partner" value={f.partner}>
                {options.partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.organizationName ?? p.name}
                  </option>
                ))}
              </Sel>
            )}
            <Sel name="course" label="Course" value={f.course}>
              {options.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Sel>
            <Sel name="university" label="University" value={f.university}>
              {options.universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Sel>
            <Sel name="mode" label="Study mode" value={f.mode}>
              {STUDY_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Sel>
            <Sel name="state" label="State" value={f.state}>
              {INDIAN_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Sel>
            <label className="block">
              <span className="label">Created from</span>
              <input type="date" name="from" defaultValue={f.from} className="field" />
            </label>
            <label className="block">
              <span className="label">Created to</span>
              <input type="date" name="to" defaultValue={f.to} className="field" />
            </label>
            {show.duplicates && (
              <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
                <input type="checkbox" name="dup" value="1" defaultChecked={!!f.dup} className="h-4 w-4 rounded border-slate-300" />
                Duplicates only
              </label>
            )}
          </div>
        </details>

        <div className="mt-3 flex gap-2">
          <Button type="submit" size="sm">
            Apply filters
          </Button>
          <Link href="/leads" className="inline-flex h-8 items-center rounded-lg px-3 text-xs font-medium text-slate-600 hover:bg-slate-100">
            Reset
          </Link>
        </div>
      </form>
    </div>
  );
}
