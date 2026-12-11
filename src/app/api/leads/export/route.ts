import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { can, leadScope } from "@/lib/rbac";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { parseLeadFilters } from "@/lib/validators";
import { buildLeadWhere, leadListInclude } from "@/server/leads";
import { LEAD_SOURCES, STUDY_MODES, label } from "@/lib/constants";
import { formatDateTime } from "@/lib/utils";
import { istDateStamp, toCsv } from "@/lib/csv";

const MAX_EXPORT = 50_000;
const EXPORT_COLUMNS = [
  "Lead ID", "Name", "Mobile", "WhatsApp", "Email", "City", "State", "Qualification", "Passing Year", "Course", "Specialization",
  "University", "Session", "Study Mode", "Source", "Campaign", "UTM Source", "UTM Medium", "UTM Campaign", "Center", "Counsellor",
  "Stage", "Priority", "Lost Reason", "Duplicate", "Last Contacted", "Next Follow-up", "Created At", "Career Goals",
];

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

  const rows: Record<string, unknown>[] = leads.map((l) => ({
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
    Counsellor: l.counselor?.name ?? "",
    Stage: l.stage.name,
    Priority: l.priority,
    "Lost Reason": l.lostReason ?? "",
    Duplicate: l.isDuplicate ? "Yes" : "No",
    "Last Contacted": l.lastContactedAt ? formatDateTime(l.lastContactedAt) : "",
    "Next Follow-up": l.nextFollowUpAt ? formatDateTime(l.nextFollowUpAt) : "",
    "Created At": formatDateTime(l.createdAt),
    "Career Goals": l.careerGoals ?? "",
  }));

  const csv = toCsv(EXPORT_COLUMNS, rows);

  await audit({ actor: user, action: "lead.export", entity: "Lead", after: { count: rows.length, filters: sp } });

  const stamp = istDateStamp();
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nextgen-leads-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
