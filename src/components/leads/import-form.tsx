"use client";

import { useActionState, useState } from "react";
import { importLeadsAction, type ImportState } from "@/app/(app)/leads/actions";
import { LEAD_SOURCES } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const TEMPLATE_HEADERS = [
  "Name", "Mobile", "WhatsApp", "Email", "City", "State", "Qualification", "Passing Year", "Course", "Specialization",
  "University", "Session", "Study Mode", "Source", "Campaign", "UTM Source", "UTM Medium", "UTM Campaign",
  "Center Code", "Counsellor Email", "Priority", "Career Goals", "Notes",
];
const TEMPLATE_ROW = [
  "Riya Sharma", "+91 98765 43210", "", "riya@example.com", "Noida", "Uttar Pradesh", "Graduate", "2022", "MBA", "Marketing",
  "Amity University Online", "January 2027", "Online", "Meta Ads", "MBA Oct Leadgen", "facebook", "cpc", "oct26_online_mba",
  "NOI", "", "Hot", "Promotion in current job", "Asked about weekend classes",
];

export function ImportForm({
  isSuperAdmin,
  centers,
  counselors,
}: {
  isSuperAdmin: boolean;
  centers: { id: string; name: string; code: string }[];
  counselors: { id: string; name: string; centerId: string | null }[];
}) {
  const [state, action, pending] = useActionState(importLeadsAction, { ok: false } as ImportState);
  const [centerId, setCenterId] = useState(centers.length === 1 ? centers[0]!.id : "");
  const templateHref = `data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE_HEADERS.join(",") + "\n" + TEMPLATE_ROW.map((v) => `"${v}"`).join(",") + "\n")}`;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="1. Prepare your file"
          action={
            <a href={templateHref} download="nextgen-lead-import-template.csv" className="text-sm font-medium text-brand-700 hover:underline">
              Download template
            </a>
          }
        />
        <div className="space-y-2 p-4 text-sm text-slate-600">
          <p>
            Required columns: <strong>Name</strong> and <strong>Mobile</strong>. Course, university, session, center and counsellor are matched by
            name (case-insensitive). Unknown values fail that row only.
          </p>
          <p className="text-xs text-slate-500">Accepted headers: {TEMPLATE_HEADERS.join(", ")}.</p>
        </div>
      </Card>

      <Card>
        <CardHeader title="2. Upload" />
        <form action={action} className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="label">CSV file</span>
            <input type="file" name="file" accept=".csv,text/csv" required className="field file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-1 file:text-brand-700" />
          </label>
          {isSuperAdmin && (
            <label className="block">
              <span className="label">Default center (when the row has none)</span>
              <select name="centerId" className="field" value={centerId} onChange={(e) => setCenterId(e.target.value)}>
                <option value="">— none (row must specify) —</option>
                {centers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block">
            <span className="label">Default counsellor (optional)</span>
            <select name="counselorId" className="field" defaultValue="">
              <option value="">Unassigned</option>
              {counselors
                .filter((c) => !centerId || c.centerId === centerId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Default source (when the row has none)</span>
            <select name="source" className="field" defaultValue="OTHER">
              {LEAD_SOURCES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-center justify-end gap-3 sm:col-span-2">
            {pending && <span className="text-sm text-slate-500">Importing… this can take a minute for large files.</span>}
            <Button type="submit" disabled={pending}>
              {pending ? "Importing…" : "Import leads"}
            </Button>
          </div>
        </form>
      </Card>

      {state.error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{state.error}</div>}

      {state.summary && (
        <Card>
          <CardHeader title="3. Result" subtitle={state.message} />
          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
            {[
              ["Rows", state.summary.total],
              ["Created", state.summary.created],
              ["Flagged duplicate", state.summary.duplicates],
              ["Failed", state.summary.failed],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">{k}</p>
                <p className="text-xl font-semibold tabular-nums">{v}</p>
              </div>
            ))}
          </div>
          {state.summary.rows.some((r) => r.status !== "created") && (
            <div className="max-h-80 overflow-y-auto border-t border-slate-100">
              <table className="min-w-full text-sm">
                <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Row</th>
                    <th className="px-4 py-2">Status</th>
                    <th className="px-4 py-2">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.summary.rows
                    .filter((r) => r.status !== "created")
                    .map((r) => (
                      <tr key={r.row}>
                        <td className="px-4 py-1.5 tabular-nums">{r.row}</td>
                        <td className={cn("px-4 py-1.5 font-medium", r.status === "failed" ? "text-red-600" : "text-fuchsia-700")}>{r.status}</td>
                        <td className="px-4 py-1.5 text-slate-600">{r.message ?? r.leadCode}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
