"use client";

import { useState } from "react";
import Papa from "papaparse";
import { importLeadsAction, type ImportState } from "@/app/(app)/leads/actions";
import type { ImportSummary } from "@/server/import";
import { LEAD_SOURCES } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Rows per request: each batch finishes in a few seconds, well inside Vercel's time limit. */
const BATCH_SIZE = 100;
const MAX_ROWS = 2000;
const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");
const NAME_HEADERS = ["name", "fullname", "studentname", "studentfullname"];
const MOBILE_HEADERS = ["mobile", "phone", "mobilenumber", "mobileno", "phonenumber", "contact", "phoneno", "contactno", "contactnumber", "mobilephone", "studentmobile", "cell", "whatsapp", "whatsappnumber", "whatsappno"];
const CENTER_HEADERS = ["center", "centercode", "centre"];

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
  const [state, setState] = useState<ImportState>({ ok: false });
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return setState({ ok: false, error: "Choose a CSV file." });
    if (/\.(xlsx?|ods|numbers)$/i.test(file.name)) {
      return setState({ ok: false, error: "This is a spreadsheet file. In Excel or Google Sheets use File → Save as / Download → CSV, then upload the .csv file." });
    }
    if (!/\.csv$/i.test(file.name)) return setState({ ok: false, error: "Only .csv files are supported." });
    if (file.size > 5 * 1024 * 1024) return setState({ ok: false, error: "File is larger than 5 MB." });

    const parsed = Papa.parse<string[]>((await file.text()).replace(/^\uFEFF/, ""), { skipEmptyLines: "greedy" });
    const [header, ...body] = parsed.data;
    if (!header || body.length === 0) return setState({ ok: false, error: "The file has no data rows." });
    if (body.length > MAX_ROWS) return setState({ ok: false, error: `Maximum ${MAX_ROWS} rows per import. Split the file and try again.` });
    const cols = header.map(norm);
    if (!cols.some((c) => NAME_HEADERS.includes(c)) || !cols.some((c) => MOBILE_HEADERS.includes(c))) {
      return setState({ ok: false, error: `The first row must be column names including "Name" and "Mobile". Found: ${header.slice(0, 8).join(", ") || "nothing"}. Download the template to see the expected columns.` });
    }
    // Admin: every row needs a center, from its own column or the Default center
    if (isSuperAdmin && !centerId && !createMissing) {
      if (centers.length === 0) return setState({ ok: false, error: "There are no centers yet. Tick \"Add missing centers and masters\", or add a center under Administration → Centers." });
      if (centers.length > 1) {
        const ci = cols.findIndex((c) => CENTER_HEADERS.includes(c));
        const missing = ci < 0 ? body.length : body.filter((r) => !r[ci]?.trim()).length;
        if (missing > 0) return setState({ ok: false, error: `${missing} row${missing === 1 ? " has" : "s have"} no Center Code. Pick a Default center above, or tick "Add missing centers and masters".` });
      }
    }

    setPending(true);
    setState({ ok: false });
    const total: ImportSummary = { total: body.length, created: 0, duplicates: 0, withNotes: 0, failed: 0, rows: [], added: [] };
    const finish = (error?: string) => {
      const done = `${total.created} created (${total.duplicates} flagged duplicate, ${total.withNotes} with notes), ${total.failed} failed`;
      setState({ ok: !error, error, message: error ? `Stopped early: ${done}.` : `Import finished: ${done}.`, summary: total });
      setPending(false);
      setProgress("");
    };

    for (let start = 0; start < body.length; start += BATCH_SIZE) {
      const batch = body.slice(start, start + BATCH_SIZE);
      const end = start + batch.length;
      setProgress(`Importing rows ${start + 1}–${end} of ${body.length}…`);
      const fd = new FormData();
      fd.set("file", new File([Papa.unparse([header, ...batch])], file.name, { type: "text/csv" }));
      for (const k of ["centerId", "counselorId", "source"]) {
        const v = form.get(k);
        if (typeof v === "string" && v) fd.set(k, v);
      }
      fd.set("rowOffset", String(start));
      if (isSuperAdmin && createMissing) fd.set("createMissing", "on");
      let res: ImportState;
      try {
        res = await importLeadsAction({ ok: false }, fd);
      } catch {
        return finish(
          `The server did not finish rows ${start + 1}–${end}. Rows before that were imported; some rows of this batch may have been too. ` +
            `Remove the first ${start} rows from the file and import the rest: anything already imported will be flagged as a duplicate.`,
        );
      }
      if (!res.summary) return finish(`${res.error ?? "Import failed"} (rows ${start + 1}–${end}). Rows before ${start + 1} were imported.`);
      total.created += res.summary.created;
      total.duplicates += res.summary.duplicates;
      total.withNotes += res.summary.withNotes;
      total.failed += res.summary.failed;
      total.rows.push(...res.summary.rows);
      total.added.push(...res.summary.added.filter((a) => !total.added.includes(a)));
    }
    finish();
  }
  const [centerId, setCenterId] = useState(centers.length === 1 ? centers[0]!.id : "");
  const [createMissing, setCreateMissing] = useState(true);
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
            name (case-insensitive). With "Add missing centers and masters" ticked, any new one is created; otherwise it is left blank and noted on that row. Only rows with no phone number at all are skipped.
          </p>
          <p className="text-xs text-slate-500">Accepted headers: {TEMPLATE_HEADERS.join(", ")}.</p>
        </div>
      </Card>

      <Card>
        <CardHeader title="2. Upload" />
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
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
          {isSuperAdmin && (
            <label className="flex items-start gap-2 text-sm sm:col-span-2">
              <input type="checkbox" className="mt-0.5" checked={createMissing} onChange={(e) => setCreateMissing(e.target.checked)} />
              <span>
                <span className="font-medium text-slate-800">Add missing centers and masters</span>
                <span className="block text-xs text-slate-500">
                  Centers, courses, specializations, universities and sessions named in the file but not set up yet are created, and rows with no
                  center go to the Default center (or a new &quot;Head Office&quot;). Untick to leave unknown values blank instead.
                </span>
              </span>
            </label>
          )}
          <div className="flex items-center justify-end gap-3 sm:col-span-2">
            {pending && <span className="text-sm text-slate-500">{progress}</span>}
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
          {state.summary.added.length > 0 && (
            <div className="mx-4 mt-4 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
              <p className="font-medium">Added to the app from this file ({state.summary.added.length}). Review them under Administration:</p>
              <p className="mt-1 text-xs">{state.summary.added.join(" · ")}</p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-5">
            {[
              ["Rows", state.summary.total],
              ["Created", state.summary.created],
              ["Flagged duplicate", state.summary.duplicates],
              ["Imported with notes", state.summary.withNotes],
              ["Failed", state.summary.failed],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">{k}</p>
                <p className="text-xl font-semibold tabular-nums">{v}</p>
              </div>
            ))}
          </div>
          {state.summary.rows.some((r) => r.status !== "created" || r.notes) && (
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
                    .filter((r) => r.status !== "created" || r.notes)
                    .map((r) => (
                      <tr key={r.row}>
                        <td className="px-4 py-1.5 tabular-nums">{r.row}</td>
                        <td className={cn("px-4 py-1.5 font-medium whitespace-nowrap", r.status === "failed" ? "text-red-600" : r.status === "duplicate" ? "text-fuchsia-700" : "text-amber-700")}>
                          {r.status === "failed" ? "not imported" : r.status === "duplicate" ? "duplicate" : "imported"}
                        </td>
                        <td className="px-4 py-1.5 text-slate-600">
                          {r.message ?? r.leadCode}
                          {r.notes?.map((n) => (
                            <span key={n} className="block text-xs text-amber-700">• {n}</span>
                          ))}
                        </td>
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
