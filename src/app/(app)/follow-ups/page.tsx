import Link from "next/link";
import { notFound } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { can, leadScope } from "@/lib/rbac";
import { db } from "@/lib/db";
import { FOLLOW_UP_TYPES, label } from "@/lib/constants";
import { formatDateTime, istDayBounds } from "@/lib/utils";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { PriorityBadge, StageBadge } from "@/components/ui/badge";
import { CompleteFollowUpForm } from "@/components/leads/lead-actions";

export const metadata = { title: "Follow-ups" };

export default async function FollowUpsPage({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const user = await requireUser();
  if (!can(user, "followup.manage")) notFound();
  const { who } = await searchParams;
  const isAdmin = user.role === "SUPER_ADMIN" || user.role === "CENTER_ADMIN";
  const mineOnly = !isAdmin || who === "me";

  const today = istDayBounds();
  const weekEnd = istDayBounds(7).end;
  const base: Prisma.FollowUpWhereInput = {
    status: "PENDING",
    lead: leadScope(user),
    ...(mineOnly ? { assignedToId: user.id } : {}),
  };
  const include = {
    lead: { select: { id: true, fullName: true, leadCode: true, mobile: true, priority: true, stage: { select: { name: true, color: true } }, course: { select: { name: true } } } },
    assignedTo: { select: { name: true } },
  } satisfies Prisma.FollowUpInclude;

  const [overdue, dueToday, upcoming, byCounselor] = await Promise.all([
    db.followUp.findMany({ where: { ...base, dueAt: { lt: today.start } }, include, orderBy: { dueAt: "asc" }, take: 200 }),
    db.followUp.findMany({ where: { ...base, dueAt: { gte: today.start, lt: today.end } }, include, orderBy: { dueAt: "asc" }, take: 200 }),
    db.followUp.findMany({ where: { ...base, dueAt: { gte: today.end, lt: weekEnd } }, include, orderBy: { dueAt: "asc" }, take: 200 }),
    isAdmin
      ? db.followUp.groupBy({
          by: ["assignedToId"],
          where: { status: "PENDING", lead: leadScope(user), dueAt: { lt: today.end } },
          _count: { _all: true },
        })
      : Promise.resolve([] as { assignedToId: string; _count: { _all: number } }[]),
  ]);

  const names = isAdmin && byCounselor.length
    ? new Map((await db.user.findMany({ where: { id: { in: byCounselor.map((b) => b.assignedToId) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]))
    : new Map<string, string>();

  const groups = [
    { title: "Overdue", items: overdue, tone: "text-red-600" },
    { title: "Due today", items: dueToday, tone: "text-amber-700" },
    { title: "Next 7 days", items: upcoming, tone: "text-slate-700" },
  ];

  return (
    <div>
      <PageHeader
        title="Follow-ups"
        subtitle={mineOnly ? "Your pending follow-ups" : user.role === "CENTER_ADMIN" ? `All counselors in ${user.centerName}` : "All centers"}
        actions={
          isAdmin && (
            <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm">
              <Link href="/follow-ups" className={`rounded-md px-3 py-1 ${!mineOnly ? "bg-brand-600 text-white" : "text-slate-600"}`}>
                Team
              </Link>
              <Link href="/follow-ups?who=me" className={`rounded-md px-3 py-1 ${mineOnly ? "bg-brand-600 text-white" : "text-slate-600"}`}>
                Mine
              </Link>
            </div>
          )
        }
      />

      {isAdmin && !mineOnly && byCounselor.length > 0 && (
        <Card className="mb-5">
          <CardHeader title="Due or overdue by assignee" />
          <div className="flex flex-wrap gap-2 p-4">
            {byCounselor
              .sort((a, b) => b._count._all - a._count._all)
              .map((b) => (
                <span key={b.assignedToId} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm">
                  {names.get(b.assignedToId) ?? "—"} <strong className="ml-1">{b._count._all}</strong>
                </span>
              ))}
          </div>
        </Card>
      )}

      <div className="space-y-5">
        {groups.map((g) => (
          <Card key={g.title}>
            <CardHeader title={`${g.title} (${g.items.length})`} />
            {g.items.length === 0 ? (
              <EmptyState title="Nothing here" />
            ) : (
              <ul className="divide-y divide-slate-100">
                {g.items.map((f) => (
                  <li key={f.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/leads/${f.lead.id}`} className="font-medium text-slate-900 hover:text-brand-700">
                          {f.lead.fullName}
                        </Link>
                        <StageBadge name={f.lead.stage.name} color={f.lead.stage.color} />
                        <PriorityBadge priority={f.lead.priority} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        <span className={g.tone}>{formatDateTime(f.dueAt)}</span> · {label(FOLLOW_UP_TYPES, f.type)} · {f.lead.mobile}
                        {f.lead.course && ` · ${f.lead.course.name}`}
                        {!mineOnly && ` · ${f.assignedTo.name}`}
                      </p>
                      {f.notes && <p className="mt-0.5 text-sm text-slate-600">{f.notes}</p>}
                    </div>
                    <div className="sm:w-72 sm:text-right">
                      <CompleteFollowUpForm followUpId={f.id} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
