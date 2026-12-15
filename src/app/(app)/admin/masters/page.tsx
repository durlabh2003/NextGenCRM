import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/db";
import { Card, CardHeader } from "@/components/ui/card";
import { ActionForm } from "@/components/ui/action-form";
import type { MasterKind } from "@/server/admin";
import { saveMasterAction } from "../actions";
import { SelectWithNew } from "@/components/admin/select-with-new";

export const metadata = { title: "Masters" };

type Field =
  | { name: string; label: string; type: "text" | "number" | "date"; required?: boolean; width?: string }
  | { name: string; label: string; type: "select"; options: { value: string; label: string }[]; required?: boolean; width?: string; allowNew?: { name: string; label: string } }
  | { name: string; label: string; type: "check" };
type Row = { id: string } & Record<string, unknown>;

const CATEGORY = [
  { value: "OPEN", label: "Open" },
  { value: "WON", label: "Won" },
  { value: "LOST", label: "Lost" },
];
const COLORS = ["sky", "indigo", "violet", "purple", "amber", "orange", "yellow", "teal", "emerald", "rose", "red", "slate"].map((c) => ({ value: c, label: c }));

const dateValue = (v: unknown) => (v instanceof Date ? new Date(v.getTime() + 330 * 60_000).toISOString().slice(0, 10) : "");

function Inputs({ fields, row }: { fields: Field[]; row?: Row }) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      {fields.map((f) => {
        const v = row?.[f.name];
        if (f.type === "check") {
          return (
            <label key={f.name} className="flex h-9 items-center gap-1.5 text-xs text-slate-600">
              <input type="checkbox" name={f.name} defaultChecked={row ? Boolean(v) : f.name === "isActive"} className="h-4 w-4 rounded border-slate-300" />
              {f.label}
            </label>
          );
        }
        return (
          <label key={f.name} className={`block ${f.width ?? "min-w-40 flex-1"}`}>
            <span className="label">
              {f.label}
              {f.required && " *"}
            </span>
            {f.type === "select" && f.allowNew ? (
              <SelectWithNew name={f.name} newName={f.allowNew.name} newLabel={f.allowNew.label} options={f.options} defaultValue={v == null ? undefined : String(v)} required={f.required} />
            ) : f.type === "select" ? (
              <select name={f.name} required={f.required} defaultValue={v == null ? "" : String(v)} className="field">
                {!f.required && <option value="">—</option>}
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                name={f.name}
                type={f.type}
                required={f.required}
                defaultValue={f.type === "date" ? dateValue(v) : v == null ? "" : String(v)}
                className="field"
              />
            )}
          </label>
        );
      })}
    </div>
  );
}

function MasterSection({ kind, title, subtitle, fields, rows, describe }: {
  kind: MasterKind;
  title: string;
  subtitle: string;
  fields: Field[];
  rows: Row[];
  describe: (r: Row) => React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader title={title} subtitle={`${subtitle} · ${rows.length} entries`} />
      <ul className="divide-y divide-slate-100">
        {rows.map((r) => (
          <li key={r.id} className="px-4 py-2.5">
            <details>
              <summary className="flex cursor-pointer list-none items-center gap-2 text-sm">
                <span className={r.isActive === false ? "text-slate-400 line-through" : "text-slate-900"}>{describe(r)}</span>
                <span className="ml-auto text-xs text-brand-700">Edit</span>
              </summary>
              <div className="mt-2 rounded-lg bg-slate-50 p-3">
                <ActionForm action={saveMasterAction}>
                  <input type="hidden" name="kind" value={kind} />
                  <input type="hidden" name="id" value={r.id} />
                  <Inputs fields={fields} row={r} />
                </ActionForm>
              </div>
            </details>
          </li>
        ))}
      </ul>
      <details className="border-t border-slate-100 px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium text-brand-700">+ Add</summary>
        <div className="mt-3">
          <ActionForm action={saveMasterAction} submitLabel="Add" resetOnSuccess>
            <input type="hidden" name="kind" value={kind} />
            <Inputs fields={fields} />
          </ActionForm>
        </div>
      </details>
    </Card>
  );
}

const muted = (s: React.ReactNode) => <span className="text-xs text-slate-500">{s}</span>;

export default async function MastersPage() {
  const user = await requireUser();
  if (!can(user, "admin.access")) notFound();

  const [universities, courses, specializations, sessions, lostReasons, leadStages, admissionStages] = await Promise.all([
    db.university.findMany({ orderBy: { name: "asc" } }),
    db.course.findMany({ orderBy: { name: "asc" } }),
    db.specialization.findMany({ include: { course: { select: { name: true } } }, orderBy: [{ course: { name: "asc" } }, { name: "asc" }] }),
    db.admissionSession.findMany({ orderBy: [{ startDate: "asc" }, { name: "asc" }] }),
    db.lostReason.findMany({ orderBy: { label: "asc" } }),
    db.leadStage.findMany({ orderBy: { order: "asc" }, include: { _count: { select: { leads: true } } } }),
    db.admissionStage.findMany({ orderBy: { order: "asc" }, include: { _count: { select: { applications: true } } } }),
  ]);
  const active: Field = { name: "isActive", label: "Active", type: "check" };
  const courseOptions = courses.map((c) => ({ value: c.id, label: c.name }));

  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-500">Entries are never deleted, so history stays intact. Untick <strong>Active</strong> to hide one from forms.</p>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <MasterSection
          kind="leadStage"
          title="Lead stages"
          subtitle="Pipeline order; Won = admission, Lost requires a reason"
          rows={leadStages}
          fields={[
            { name: "name", label: "Name", type: "text", required: true },
            { name: "order", label: "Order", type: "number", required: true, width: "w-20" },
            { name: "category", label: "Category", type: "select", options: CATEGORY, required: true, width: "w-28" },
            { name: "color", label: "Colour", type: "select", options: COLORS, required: true, width: "w-28" },
            { name: "isDefault", label: "Default for new leads", type: "check" },
            active,
          ]}
          describe={(r) => (
            <>
              {String(r.order)}. {String(r.name)} {muted(`· ${String(r.category).toLowerCase()}${r.isDefault ? " · default" : ""} · ${(r._count as { leads: number }).leads} leads`)}
            </>
          )}
        />
        <MasterSection
          kind="admissionStage"
          title="Admission stages"
          subtitle="Application pipeline; Won confirms the admission"
          rows={admissionStages}
          fields={[
            { name: "name", label: "Name", type: "text", required: true },
            { name: "order", label: "Order", type: "number", required: true, width: "w-20" },
            { name: "category", label: "Category", type: "select", options: CATEGORY, required: true, width: "w-28" },
            active,
          ]}
          describe={(r) => (
            <>
              {String(r.order)}. {String(r.name)} {muted(`· ${String(r.category).toLowerCase()} · ${(r._count as { applications: number }).applications} applications`)}
            </>
          )}
        />
        <MasterSection
          kind="university"
          title="Universities"
          subtitle="Universities you work with"
          rows={universities}
          fields={[
            { name: "name", label: "Name", type: "text", required: true },
            { name: "shortName", label: "Short name", type: "text", width: "w-28" },
            { name: "city", label: "City", type: "text", width: "w-32" },
            { name: "state", label: "State", type: "text", width: "w-32" },
            active,
          ]}
          describe={(r) => (
            <>
              {String(r.name)} {muted([r.shortName, r.city, r.state].filter(Boolean).join(" · "))}
            </>
          )}
        />
        <MasterSection
          kind="course"
          title="Courses"
          subtitle="Programmes students can apply for"
          rows={courses}
          fields={[
            { name: "name", label: "Name", type: "text", required: true },
            { name: "level", label: "Level (UG / PG / Diploma)", type: "text", width: "w-44" },
            { name: "durationMonths", label: "Months", type: "number", width: "w-24" },
            active,
          ]}
          describe={(r) => (
            <>
              {String(r.name)} {muted([r.level, r.durationMonths && `${String(r.durationMonths)} months`].filter(Boolean).join(" · "))}
            </>
          )}
        />
        <MasterSection
          kind="specialization"
          title="Specializations"
          subtitle="Belong to a course"
          rows={specializations}
          fields={[
            { name: "courseId", label: "Course", type: "select", options: courseOptions, required: true, width: "min-w-40", allowNew: { name: "newCourseName", label: "New course" } },
            { name: "name", label: "Name", type: "text", required: true },
            active,
          ]}
          describe={(r) => (
            <>
              {muted(`${(r.course as { name: string }).name} ·`)} {String(r.name)}
            </>
          )}
        />
        <div className="space-y-5">
          <MasterSection
            kind="session"
            title="Admission sessions"
            subtitle="Intakes such as January 2027"
            rows={sessions}
            fields={[
              { name: "name", label: "Name", type: "text", required: true },
              { name: "startDate", label: "Starts", type: "date", width: "w-40" },
              { name: "endDate", label: "Ends", type: "date", width: "w-40" },
              active,
            ]}
            describe={(r) => (
              <>
                {String(r.name)} {muted([dateValue(r.startDate), dateValue(r.endDate)].filter(Boolean).join(" → "))}
              </>
            )}
          />
          <MasterSection
            kind="lostReason"
            title="Lost reasons"
            subtitle="Asked when a lead is closed as lost"
            rows={lostReasons}
            fields={[{ name: "label", label: "Reason", type: "text", required: true }, active]}
            describe={(r) => String(r.label)}
          />
        </div>
      </div>
    </div>
  );
}
