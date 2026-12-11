import { istDateStamp, toCsv } from "@/lib/csv";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { buildReports, parseReportParams } from "@/server/reports";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user, "reports.view")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  const params = parseReportParams(sp);
  const table = (await buildReports(user, params, sp.report)).find((t) => t.key === sp.report);
  if (!table) return NextResponse.json({ error: "Unknown report" }, { status: 404 });

  const fields = table.columns.map((c) => c.label);
  const rows = table.rows.map((r) => Object.fromEntries(table.columns.map((c) => [c.label, r[c.key]])));
  const csv = toCsv(fields, rows);

  await audit({ actor: user, action: "report.export", entity: "Report", entityId: table.key, after: { rows: rows.length, params } });

  const stamp = istDateStamp();
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nextgen-report-${table.key}-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
