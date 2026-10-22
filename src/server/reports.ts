import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { leadScope } from "@/lib/rbac";
import { LEAD_SOURCES, label } from "@/lib/constants";
import { istDateStart } from "@/lib/utils";

export type ReportColumn = { key: string; label: string; numeric?: boolean };
export type ReportCell = string | number;
export type ReportTable = {
  key: string;
  title: string;
  subtitle: string;
  columns: ReportColumn[];
  rows: Record<string, ReportCell>[];
  /** Column whose value is drawn as a bar (share of the max). */
  barKey?: string;
};

export type ReportParams = { from?: string; to?: string; center?: string; month: string };

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);
const pctLabel = (n: number, d: number) => `${pct(n, d).toFixed(1)}%`;
type Count = { _count: { _all: number } };
const sumBy = <T extends Count>(arr: T[], pick: (x: T) => string | null, key: string | null) =>
  arr.filter((x) => pick(x) === key).reduce((n, x) => n + x._count._all, 0);

/** Current month in IST as "YYYY-MM". */
export function currentMonthIST(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7);
}

function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const start = new Date(`${month}-01T00:00:00+05:30`);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { start, end: new Date(`${next}-01T00:00:00+05:30`) };
}

/** Builds all report tables, or only `only` (CSV export) to skip the expensive ones it does not need. */
export async function buildReports(user: SessionUser, p: ReportParams, only?: string): Promise<ReportTable[]> {
  const want = (key: string) => !only || only === key;
  const isSuper = user.role === "SUPER_ADMIN";
  const isAdmin = isSuper || user.role === "CENTER_ADMIN";

  // Lead scope: role scope + optional center (Super Admin) + created-date range
  const and: Prisma.LeadWhereInput[] = [leadScope(user)];
  if (isSuper && p.center) and.push({ centerId: p.center });
  const from = istDateStart(p.from);
  const toStart = istDateStart(p.to);
  if (from || toStart) {
    and.push({ createdAt: { ...(from ? { gte: from } : {}), ...(toStart ? { lt: new Date(toStart.getTime() + 86_400_000) } : {}) } });
  }
  const scope: Prisma.LeadWhereInput = { AND: and };
  const withScope = (w: Prisma.LeadWhereInput): Prisma.LeadWhereInput => ({ AND: [scope, w] });
  const WON = { stage: { category: "WON" as const } };
  const LOST = { stage: { category: "LOST" as const } };

  const [total, stages, byStage, bySourceAll, bySourceWon, bySourceLost, byLostReason, campaigns, campaignsWon] = await Promise.all([
    db.lead.count({ where: scope }),
    db.leadStage.findMany({ orderBy: { order: "asc" }, select: { id: true, name: true } }),
    db.lead.groupBy({ by: ["stageId"], where: scope, _count: { _all: true } }),
    db.lead.groupBy({ by: ["source"], where: scope, _count: { _all: true } }),
    db.lead.groupBy({ by: ["source"], where: withScope(WON), _count: { _all: true } }),
    db.lead.groupBy({ by: ["source"], where: withScope(LOST), _count: { _all: true } }),
    db.lead.groupBy({ by: ["lostReason"], where: withScope({ ...LOST, lostReason: { not: null } }), _count: { _all: true } }),
    db.lead.groupBy({ by: ["utmCampaign", "campaignName", "source"], where: withScope({ OR: [{ utmCampaign: { not: null } }, { campaignName: { not: null } }] }), _count: { _all: true } }),
    db.lead.groupBy({ by: ["utmCampaign", "campaignName", "source"], where: withScope({ ...WON, OR: [{ utmCampaign: { not: null } }, { campaignName: { not: null } }] }), _count: { _all: true } }),
  ]);

  const tables: ReportTable[] = [];

  // 1. Stage funnel
  tables.push({
    key: "funnel",
    title: "Stage funnel",
    subtitle: "Where every lead in the period currently sits",
    barKey: "leads",
    columns: [
      { key: "stage", label: "Stage" },
      { key: "leads", label: "Leads", numeric: true },
      { key: "share", label: "Share", numeric: true },
    ],
    rows: stages.map((s) => {
      const n = sumBy(byStage, (b) => b.stageId, s.id);
      return { stage: s.name, leads: n, share: pctLabel(n, total) };
    }),
  });

  // 2. Center-wise performance (Super Admin)
  if (isSuper && want("centers")) {
    const [centers, cAll, cWon, cLost, cOpen, cApps] = await Promise.all([
      db.center.findMany({ where: p.center ? { id: p.center } : {}, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
      db.lead.groupBy({ by: ["centerId"], where: scope, _count: { _all: true } }),
      db.lead.groupBy({ by: ["centerId"], where: withScope(WON), _count: { _all: true } }),
      db.lead.groupBy({ by: ["centerId"], where: withScope(LOST), _count: { _all: true } }),
      db.lead.groupBy({ by: ["centerId"], where: withScope({ stage: { category: "OPEN" }, counselorId: null }), _count: { _all: true } }),
      db.application.findMany({ where: { lead: scope }, select: { lead: { select: { centerId: true } } } }),
    ]);
    tables.push({
      key: "centers",
      title: "Center-wise performance",
      subtitle: "Leads created in the period, by center",
      barKey: "leads",
      columns: [
        { key: "center", label: "Center" },
        { key: "leads", label: "Leads", numeric: true },
        { key: "unassigned", label: "Open & unassigned", numeric: true },
        { key: "applications", label: "Applications", numeric: true },
        { key: "admissions", label: "Admissions", numeric: true },
        { key: "lost", label: "Lost", numeric: true },
        { key: "conversion", label: "Conversion", numeric: true },
      ],
      rows: centers.map((c) => {
        const leads = sumBy(cAll, (x) => x.centerId, c.id);
        const won = sumBy(cWon, (x) => x.centerId, c.id);
        return {
          center: `${c.name} (${c.code})`,
          leads,
          unassigned: sumBy(cOpen, (x) => x.centerId, c.id),
          applications: cApps.filter((a) => a.lead.centerId === c.id).length,
          admissions: won,
          lost: sumBy(cLost, (x) => x.centerId, c.id),
          conversion: pctLabel(won, leads),
        };
      }),
    });
  }

  // 3. Counselor-wise performance + follow-up compliance
  if (want("counselors")) {
    const counselorWhere: Prisma.UserWhereInput = isSuper
      ? { role: "COUNSELOR", ...(p.center ? { centerId: p.center } : {}) }
      : user.role === "CENTER_ADMIN"
        ? { role: "COUNSELOR", centerId: user.centerId ?? "__none__" }
        : { id: user.id };
    const now = new Date();
    const fuWhere: Prisma.FollowUpWhereInput = {
      lead: leadScope(user),
      ...(from || toStart ? { dueAt: { ...(from ? { gte: from } : {}), ...(toStart ? { lt: new Date(toStart.getTime() + 86_400_000) } : {}) } } : {}),
    };
    const [counselors, kAll, kWon, kContacted, followUps] = await Promise.all([
      db.user.findMany({ where: counselorWhere, select: { id: true, name: true, isActive: true, center: { select: { code: true } } }, orderBy: { name: "asc" } }),
      db.lead.groupBy({ by: ["counselorId"], where: scope, _count: { _all: true } }),
      db.lead.groupBy({ by: ["counselorId"], where: withScope(WON), _count: { _all: true } }),
      db.lead.groupBy({ by: ["counselorId"], where: withScope({ lastContactedAt: { not: null } }), _count: { _all: true } }),
      db.followUp.findMany({ where: fuWhere, select: { assignedToId: true, status: true, dueAt: true, completedAt: true } }),
    ]);
    tables.push({
      key: "counselors",
      title: "Counselor performance",
      subtitle: "Leads created in the period · follow-ups due in the period · on time = done within 24 h of the due time (past-due follow-ups only)",
      barKey: "admissions",
      columns: [
        { key: "counselor", label: "Counselor" },
        ...(isSuper ? [{ key: "center", label: "Center" }] : []),
        { key: "leads", label: "Leads", numeric: true },
        { key: "contacted", label: "Contacted", numeric: true },
        { key: "admissions", label: "Admissions", numeric: true },
        { key: "conversion", label: "Conversion", numeric: true },
        { key: "fuDue", label: "Follow-ups", numeric: true },
        { key: "fuOnTime", label: "Done on time", numeric: true },
        { key: "fuOverdue", label: "Overdue now", numeric: true },
      ],
      rows: counselors.map((c) => {
        const leads = sumBy(kAll, (x) => x.counselorId, c.id);
        const won = sumBy(kWon, (x) => x.counselorId, c.id);
        const mine = followUps.filter((f) => f.assignedToId === c.id && f.status !== "CANCELLED");
        // Compliance only counts follow-ups whose due time has passed
        const due = mine.filter((f) => f.dueAt < now);
        const onTime = due.filter((f) => f.status === "DONE" && f.completedAt && f.completedAt.getTime() <= f.dueAt.getTime() + 86_400_000).length;
        return {
          counselor: c.name + (c.isActive ? "" : " (inactive)"),
          ...(isSuper ? { center: c.center?.code ?? "" } : {}),
          leads,
          contacted: pctLabel(sumBy(kContacted, (x) => x.counselorId, c.id), leads),
          admissions: won,
          conversion: pctLabel(won, leads),
          fuDue: mine.length,
          fuOnTime: due.length ? pctLabel(onTime, due.length) : "—",
          fuOverdue: mine.filter((f) => f.status === "PENDING" && f.dueAt < now).length,
        };
      }),
    });
  }

  // 4. Source performance
  tables.push({
    key: "sources",
    title: "Source performance",
    subtitle: "Which channels bring leads that convert",
    barKey: "leads",
    columns: [
      { key: "source", label: "Source" },
      { key: "leads", label: "Leads", numeric: true },
      { key: "admissions", label: "Admissions", numeric: true },
      { key: "lost", label: "Lost", numeric: true },
      { key: "conversion", label: "Conversion", numeric: true },
    ],
    rows: bySourceAll
      .map((s) => {
        const won = sumBy(bySourceWon, (x) => x.source, s.source);
        return { source: label(LEAD_SOURCES, s.source), leads: s._count._all, admissions: won, lost: sumBy(bySourceLost, (x) => x.source, s.source), conversion: pctLabel(won, s._count._all) };
      })
      .sort((a, b) => b.leads - a.leads),
  });

  // 5. Campaign (UTM) performance
  {
    const keyOf = (c: { utmCampaign: string | null; campaignName: string | null; source: string }) => `${c.utmCampaign ?? c.campaignName}|${c.source}`;
    const merged = new Map<string, { campaign: string; source: string; leads: number; won: number }>();
    for (const c of campaigns) {
      const k = keyOf(c);
      const cur = merged.get(k) ?? { campaign: (c.utmCampaign ?? c.campaignName)!, source: label(LEAD_SOURCES, c.source as never), leads: 0, won: 0 };
      cur.leads += c._count._all;
      merged.set(k, cur);
    }
    for (const c of campaignsWon) {
      const cur = merged.get(keyOf(c));
      if (cur) cur.won += c._count._all;
    }
    tables.push({
      key: "campaigns",
      title: "Campaign performance",
      subtitle: "Leads carrying a UTM campaign or campaign name (top 25)",
      barKey: "leads",
      columns: [
        { key: "campaign", label: "Campaign" },
        { key: "source", label: "Source" },
        { key: "leads", label: "Leads", numeric: true },
        { key: "admissions", label: "Admissions", numeric: true },
        { key: "conversion", label: "Conversion", numeric: true },
      ],
      rows: [...merged.values()]
        .sort((a, b) => b.leads - a.leads)
        .slice(0, 25)
        .map((c) => ({ campaign: c.campaign, source: c.source, leads: c.leads, admissions: c.won, conversion: pctLabel(c.won, c.leads) })),
    });
  }

  // 6. Lost-reason analysis
  {
    const lostTotal = byLostReason.reduce((n, r) => n + r._count._all, 0);
    tables.push({
      key: "lost",
      title: "Lost-reason analysis",
      subtitle: "Why closed leads were lost",
      barKey: "leads",
      columns: [
        { key: "reason", label: "Reason" },
        { key: "leads", label: "Leads", numeric: true },
        { key: "share", label: "Share", numeric: true },
      ],
      rows: byLostReason
        .sort((a, b) => b._count._all - a._count._all)
        .map((r) => ({ reason: r.lostReason ?? "—", leads: r._count._all, share: pctLabel(r._count._all, lostTotal) })),
    });
  }

  // 7. Applications by university
  if (want("universities")) {
    const apps = await db.application.findMany({
      where: { lead: scope },
      select: { university: { select: { name: true } }, submittedAt: true, stage: { select: { category: true } } },
    });
    const byUni = new Map<string, { total: number; submitted: number; won: number; lost: number }>();
    for (const a of apps) {
      const cur = byUni.get(a.university.name) ?? { total: 0, submitted: 0, won: 0, lost: 0 };
      cur.total++;
      if (a.submittedAt) cur.submitted++;
      if (a.stage.category === "WON") cur.won++;
      if (a.stage.category === "LOST") cur.lost++;
      byUni.set(a.university.name, cur);
    }
    tables.push({
      key: "universities",
      title: "Applications by university",
      subtitle: "Applications for leads created in the period",
      barKey: "applications",
      columns: [
        { key: "university", label: "University" },
        { key: "applications", label: "Applications", numeric: true },
        { key: "submitted", label: "Submitted", numeric: true },
        { key: "confirmed", label: "Enrolled", numeric: true },
        { key: "closed", label: "Rejected / withdrawn", numeric: true },
      ],
      rows: [...byUni.entries()]
        .sort((a, b) => b[1].total - a[1].total)
        .map(([name, v]) => ({ university: name, applications: v.total, submitted: v.submitted, confirmed: v.won, closed: v.lost })),
    });
  }

  // 8. Partner referrals (admins)
  if (isAdmin && want("partners")) {
    const [partners, pAll, pWon, pOpen] = await Promise.all([
      db.user.findMany({
        where: { role: "PARTNER", ...(isSuper ? {} : { centerId: user.centerId ?? "__none__" }) },
        select: { id: true, name: true, organizationName: true },
        orderBy: { name: "asc" },
      }),
      db.lead.groupBy({ by: ["partnerId"], where: withScope({ partnerId: { not: null } }), _count: { _all: true } }),
      db.lead.groupBy({ by: ["partnerId"], where: withScope({ ...WON, partnerId: { not: null } }), _count: { _all: true } }),
      db.lead.groupBy({ by: ["partnerId"], where: withScope({ stage: { category: "OPEN" }, partnerId: { not: null } }), _count: { _all: true } }),
    ]);
    tables.push({
      key: "partners",
      title: "Partner referrals",
      subtitle: "Referrals received in the period, by business partner",
      barKey: "referrals",
      columns: [
        { key: "partner", label: "Partner" },
        { key: "organisation", label: "Organisation" },
        { key: "referrals", label: "Referrals", numeric: true },
        { key: "open", label: "Still open", numeric: true },
        { key: "admissions", label: "Admissions", numeric: true },
        { key: "conversion", label: "Conversion", numeric: true },
      ],
      rows: partners
        .map((pt) => {
          const n = sumBy(pAll, (x) => x.partnerId, pt.id);
          const won = sumBy(pWon, (x) => x.partnerId, pt.id);
          return { partner: pt.name, organisation: pt.organizationName ?? "—", referrals: n, open: sumBy(pOpen, (x) => x.partnerId, pt.id), admissions: won, conversion: pctLabel(won, n) };
        })
        .sort((a, b) => b.referrals - a.referrals),
    });
  }

  if (want("targets")) tables.push(await targetReport(user, p));
  return tables;
}

/** Target vs achievement for one month: leads created and admissions confirmed in that month. */
async function targetReport(user: SessionUser, p: ReportParams): Promise<ReportTable> {
  const { start, end } = monthBounds(p.month);
  const isSuper = user.role === "SUPER_ADMIN";
  const targetWhere: Prisma.TargetWhereInput = isSuper
    ? p.center
      ? { OR: [{ centerId: p.center }, { user: { centerId: p.center } }] }
      : {}
    : user.role === "CENTER_ADMIN"
      ? { OR: [{ centerId: user.centerId ?? "__none__" }, { user: { centerId: user.centerId ?? "__none__" } }] }
      : { userId: user.id };

  const [targets, wonStages] = await Promise.all([
    db.target.findMany({
      where: { period: p.month, ...targetWhere },
      include: { user: { select: { name: true } }, center: { select: { name: true } } },
    }),
    db.leadStage.findMany({ where: { category: "WON" }, select: { id: true } }),
  ]);
  const scope = leadScope(user);
  const [leadsInMonth, wonChanges] = await Promise.all([
    db.lead.findMany({ where: { AND: [scope, { createdAt: { gte: start, lt: end } }] }, select: { counselorId: true, centerId: true } }),
    db.activity.findMany({
      where: { type: "STATUS_CHANGE", createdAt: { gte: start, lt: end }, lead: scope, OR: wonStages.map((s) => ({ meta: { path: ["to"], equals: s.id } })) },
      select: { leadId: true, lead: { select: { counselorId: true, centerId: true } } },
      distinct: ["leadId"],
    }),
  ]);

  const rows = targets
    .map((t) => {
      const isUser = !!t.userId;
      const leads = leadsInMonth.filter((l) => (isUser ? l.counselorId === t.userId : l.centerId === t.centerId)).length;
      const won = wonChanges.filter((w) => (isUser ? w.lead.counselorId === t.userId : w.lead.centerId === t.centerId)).length;
      return {
        name: isUser ? (t.user?.name ?? "—") : (t.center?.name ?? "—"),
        type: isUser ? "Counselor" : "Center",
        leadsTarget: t.leadsTarget,
        leads,
        leadsPct: pctLabel(leads, t.leadsTarget),
        admissionsTarget: t.admissionsTarget,
        admissions: won,
        admissionsPct: pctLabel(won, t.admissionsTarget),
      };
    })
    .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));

  return {
    key: "targets",
    title: "Target vs achievement",
    subtitle: `Month ${p.month} · leads created and admissions confirmed in the month${rows.length ? "" : " · set targets under Administration → Targets"}`,
    columns: [
      { key: "name", label: "Name" },
      { key: "type", label: "Type" },
      { key: "leadsTarget", label: "Leads target", numeric: true },
      { key: "leads", label: "Leads", numeric: true },
      { key: "leadsPct", label: "Achieved", numeric: true },
      { key: "admissionsTarget", label: "Admissions target", numeric: true },
      { key: "admissions", label: "Admissions", numeric: true },
      { key: "admissionsPct", label: "Achieved", numeric: true },
    ],
    rows,
  };
}

export function parseReportParams(sp: Record<string, string | string[] | undefined>): ReportParams {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  };
  const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  const month = one("month");
  return {
    from: date(one("from")),
    to: date(one("to")),
    center: one("center"),
    month: month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : currentMonthIST(),
  };
}
