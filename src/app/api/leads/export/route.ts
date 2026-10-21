import Papa from "papaparse";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { can, leadScope } from "@/lib/rbac";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { parseLeadFilters } from "@/lib/validators";
import { buildLeadWhere, leadListInclude } from "@/server/leads";
import { LEAD_SOURCES, STUDY_MODES, label } from "@/lib/constants";
import { formatDateTime } from "@/lib/utils";

const MAX_EXPORT = 50_000;

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user, "lead.export")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  const ids = sp.ids?.split(",").filter(Boolean).slice(0, 1000);
  const where = ids?.length ? { AND: [{ id: { in: ids } }, leadScope(user)] } : buildLeadWhere(user, parseLeadFilters(sp));

  const leads = await db.lead.findMany({
    where,
    include: { ...leadListInclude, session: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: MAX_EXPORT,
  });

  const isPartner = user.role === "PARTNER";
  const rows = leads.map((l) =>
    isPartner
      ? {
          "Lead ID": l.leadCode,
          Name: l.fullName,
          City: l.city ?? "",
          Course: l.course?.name ?? "",
          Specialization: l.specialization?.name ?? "",
          University: l.university?.name ?? "",
          Stage: l.stage.name,
          "Next Follow-up": l.nextFollowUpAt ? formatDateTime(l.nextFollowUpAt) : "",
          "Referred On": formatDateTime(l.createdAt),
        }
      : {
          "Lead ID": l.leadCode,
          Name: l.fullName,
          Mobile: l.mobile,
          WhatsApp: l.whatsapp ?? "",
          Email: l.email ?? "",
          City: l.city ?? "",
          State: l.state ?? "",
          Qualification: l.qualification ?? "",
          "Passing Year": l.passingYear ?? "",
          Course: l.course?.name ?? "",
          Specialization: l.specialization?.name ?? "",
          University: l.university?.name ?? "",
          Session: l.session?.name ?? "",
          "Study Mode": l.studyMode ? label(STUDY_MODES, l.studyMode) : "",
          Source: label(LEAD_SOURCES, l.source),
          Campaign: l.campaignName ?? "",
          "UTM Source": l.utmSource ?? "",
          "UTM Medium": l.utmMedium ?? "",
          "UTM Campaign": l.utmCampaign ?? "",
          Center: l.center.name,
          Counselor: l.counselor?.name ?? "",
          Partner: l.partner ? (l.partner.organizationName ?? l.partner.name) : "",
          Stage: l.stage.name,
          Priority: l.priority,
          "Lost Reason": l.lostReason ?? "",
          Duplicate: l.isDuplicate ? "Yes" : "No",
          "Last Contacted": l.lastContactedAt ? formatDateTime(l.lastContactedAt) : "",
          "Next Follow-up": l.nextFollowUpAt ? formatDateTime(l.nextFollowUpAt) : "",
          "Created At": formatDateTime(l.createdAt),
          "Career Goals": l.careerGoals ?? "",
        },
  );

  // Neutralise spreadsheet formula injection (=, +, -, @ at cell start)
  const safe = rows.map((r) =>
    Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" && /^[=+\-@]/.test(v) && !/^\+\d/.test(v) ? `'${v}` : v])),
  );
  const csv = "﻿" + Papa.unparse(safe);

  await audit({ actor: user, action: "lead.export", entity: "Lead", after: { count: rows.length, filters: sp } });

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nextgen-leads-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
