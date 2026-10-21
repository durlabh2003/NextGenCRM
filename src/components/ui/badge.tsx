import type { Priority } from "@prisma/client";
import { cn } from "@/lib/utils";

const STAGE_COLORS: Record<string, string> = {
  sky: "bg-sky-50 text-sky-700 ring-sky-200",
  indigo: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
  purple: "bg-purple-50 text-purple-700 ring-purple-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  orange: "bg-orange-50 text-orange-700 ring-orange-200",
  yellow: "bg-yellow-50 text-yellow-800 ring-yellow-200",
  teal: "bg-teal-50 text-teal-700 ring-teal-200",
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  rose: "bg-rose-50 text-rose-700 ring-rose-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
};

export function Badge({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", className)}>
      {children}
    </span>
  );
}

export function StageBadge({ name, color }: { name: string; color: string }) {
  return <Badge className={STAGE_COLORS[color] ?? STAGE_COLORS.slate}>{name}</Badge>;
}

/** Admission stages have no colour column; colour follows the stage category. */
export function AdmissionStageBadge({ name, category }: { name: string; category: string }) {
  const color = category === "WON" ? "emerald" : category === "LOST" ? "rose" : "indigo";
  return <StageBadge name={name} color={color} />;
}

const PRIORITY: Record<Priority, string> = {
  HOT: "bg-red-50 text-red-700 ring-red-200",
  WARM: "bg-amber-50 text-amber-800 ring-amber-200",
  COLD: "bg-sky-50 text-sky-700 ring-sky-200",
};
const PRIORITY_LABEL: Record<Priority, string> = { HOT: "Hot", WARM: "Warm", COLD: "Cold" };

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <Badge className={PRIORITY[priority]}>{PRIORITY_LABEL[priority]}</Badge>;
}

export function DuplicateBadge() {
  return <Badge className="bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200">Duplicate</Badge>;
}
