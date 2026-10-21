"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { LeadListRow, LeadFormOptions } from "@/server/leads";
import { bulkLeadAction } from "@/app/(app)/leads/actions";
import { DuplicateBadge, PriorityBadge, StageBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LEAD_SOURCES, PRIORITIES, label } from "@/lib/constants";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import type { ActionState } from "@/lib/validators";

type Perms = { bulk: boolean; transfer: boolean; delete: boolean; export: boolean; showCenter: boolean; showCounselor: boolean; isPartner: boolean };

function SortHeader({ field, children, className }: { field: string; children: React.ReactNode; className?: string }) {
  const sp = useSearchParams();
  const pathname = usePathname();
  const current = sp.get("sort") ?? "createdAt";
  const dir = sp.get("dir") ?? "desc";
  const active = current === field;
  const next = new URLSearchParams(sp.toString());
  next.set("sort", field);
  next.set("dir", active && dir === "desc" ? "asc" : "desc");
  next.delete("page");
  return (
    <th className={cn("px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500", className)}>
      <Link href={`${pathname}?${next.toString()}`} className={cn("inline-flex items-center gap-1 hover:text-slate-900", active && "text-slate-900")}>
        {children}
        <span className="text-[10px]">{active ? (dir === "desc" ? "▼" : "▲") : ""}</span>
      </Link>
    </th>
  );
}

function FollowUpCell({ at }: { at: Date | string | null }) {
  if (!at) return <span className="text-slate-400">—</span>;
  const d = new Date(at);
  const overdue = d.getTime() < Date.now();
  return <span className={cn("whitespace-nowrap", overdue ? "font-medium text-red-600" : "text-slate-700")}>{formatDateTime(d)}</span>;
}

export function LeadTable({ rows, perms, options }: { rows: LeadListRow[]; perms: Perms; options: Pick<LeadFormOptions, "counselors" | "centers" | "stages" | "lostReasons"> }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<"" | "assign" | "unassign" | "transfer" | "stage" | "priority" | "delete">("");
  const [stageId, setStageId] = useState("");
  const [state, action, pending] = useActionState(bulkLeadAction, { ok: false } as ActionState);

  const allChecked = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const selectedRows = useMemo(() => rows.filter((r) => selected.has(r.id)), [rows, selected]);
  const lostStage = options.stages.find((s) => s.id === stageId)?.category === "LOST";

  // clear selection after a successful bulk action
  useEffect(() => {
    if (state.ok) {
      setSelected(new Set());
      setBulk("");
    }
  }, [state]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div>
      {state.message && <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">{state.message}</div>}
      {state.error && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{state.error}</div>}

      {perms.bulk && selected.size > 0 && (
        <form action={action} className="mb-3 flex flex-wrap items-end gap-2 rounded-xl border border-brand-200 bg-brand-50 p-3">
          {[...selected].map((id) => (
            <input key={id} type="hidden" name="ids" value={id} />
          ))}
          <p className="mr-2 self-center text-sm font-medium text-brand-900">{selected.size} selected</p>
          <select name="action" value={bulk} onChange={(e) => setBulk(e.target.value as typeof bulk)} className="field w-auto" required>
            <option value="">Choose action…</option>
            <option value="assign">Assign counselor</option>
            <option value="unassign">Remove counselor</option>
            {perms.transfer && <option value="transfer">Transfer to center</option>}
            <option value="stage">Change stage</option>
            <option value="priority">Change priority</option>
            {perms.delete && <option value="delete">Delete</option>}
          </select>
          {bulk === "assign" && (
            <select name="counselorId" className="field w-auto" required>
              <option value="">Counselor…</option>
              {options.counselors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {perms.showCenter ? ` — ${options.centers.find((x) => x.id === c.centerId)?.code ?? ""}` : ""}
                </option>
              ))}
            </select>
          )}
          {bulk === "transfer" && (
            <select name="centerId" className="field w-auto" required>
              <option value="">Center…</option>
              {options.centers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {bulk === "stage" && (
            <>
              <select name="stageId" className="field w-auto" required value={stageId} onChange={(e) => setStageId(e.target.value)}>
                <option value="">Stage…</option>
                {options.stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {lostStage && (
                <select name="lostReason" className="field w-auto" required>
                  <option value="">Lost reason…</option>
                  {options.lostReasons.map((r) => (
                    <option key={r.label} value={r.label}>
                      {r.label}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
          {bulk === "priority" && (
            <select name="priority" className="field w-auto" required>
              {PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          )}
          <Button
            type="submit"
            size="md"
            variant={bulk === "delete" ? "danger" : "primary"}
            disabled={pending || !bulk}
            onClick={(e) => {
              if (bulk === "delete" && !window.confirm(`Delete ${selected.size} lead(s)? They can be restored from the database by an administrator.`)) e.preventDefault();
            }}
          >
            {pending ? "Applying…" : "Apply"}
          </Button>
          {perms.export && (
            <a
              className="ml-auto self-center text-sm font-medium text-brand-700 hover:underline"
              href={`/api/leads/export?ids=${selectedRows.map((r) => r.id).join(",")}`}
            >
              Export selected
            </a>
          )}
          <button type="button" className="self-center text-sm text-slate-500 hover:text-slate-900" onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50">
            <tr>
              {perms.bulk && (
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    checked={allChecked}
                    onChange={() => setSelected(allChecked ? new Set() : new Set(rows.map((r) => r.id)))}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                </th>
              )}
              <SortHeader field="fullName">Student</SortHeader>
              <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Course</th>
              <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Stage</th>
              <SortHeader field="priority">Priority</SortHeader>
              <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Source</th>
              {perms.showCenter && <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Center</th>}
              {perms.showCounselor && <th className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Counselor</th>}
              <SortHeader field="nextFollowUpAt">Next follow-up</SortHeader>
              <SortHeader field="createdAt">Created</SortHeader>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id} className={cn("hover:bg-slate-50", selected.has(r.id) && "bg-brand-50/50")}>
                {perms.bulk && (
                  <td className="px-3 py-2.5">
                    <input type="checkbox" aria-label={`Select ${r.fullName}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} className="h-4 w-4 rounded border-slate-300" />
                  </td>
                )}
                <td className="px-3 py-2.5">
                  <Link href={`/leads/${r.id}`} className="font-medium text-slate-900 hover:text-brand-700">
                    {r.fullName}
                  </Link>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                    <span className="font-mono">{r.leadCode}</span>
                    {!perms.isPartner && <span>· {r.mobile}</span>}
                    {r.city && <span>· {r.city}</span>}
                    {r.isDuplicate && !perms.isPartner && <DuplicateBadge />}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-slate-700">
                  <div>{r.course?.name ?? "—"}</div>
                  <div className="text-xs text-slate-500">{r.specialization?.name ?? r.university?.shortName ?? ""}</div>
                </td>
                <td className="px-3 py-2.5">
                  <StageBadge name={r.stage.name} color={r.stage.color} />
                </td>
                <td className="px-3 py-2.5">
                  <PriorityBadge priority={r.priority} />
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                  {label(LEAD_SOURCES, r.source)}
                  {r.partner && !perms.isPartner && <div className="text-xs text-slate-500">via {r.partner.organizationName ?? r.partner.name}</div>}
                </td>
                {perms.showCenter && <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">{r.center.code}</td>}
                {perms.showCounselor && (
                  <td className="whitespace-nowrap px-3 py-2.5">{r.counselor?.name ?? <span className="text-amber-700">Unassigned</span>}</td>
                )}
                <td className="px-3 py-2.5">
                  <FollowUpCell at={r.nextFollowUpAt} />
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">{formatDate(r.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
