import Papa from "papaparse";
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

  // Same formula-injection guard as the lead export
  const rows = table.rows.map((r) =>
    Object.fromEntries(
      table.columns.map((c) => {
        const v = r[c.key] ?? "";
        return [c.label, typeof v === "string" && /^[=+\-@]/.test(v) && !/^\+\d/.test(v) ? `'${v}` : v];
      }),
    ),
  );
  const csv = "﻿" + Papa.unparse({ fields: table.columns.map((c) => c.label), data: rows.map((r) => table.columns.map((c) => r[c.label])) });

  await audit({ actor: user, action: "report.export", entity: "Report", entityId: table.key, after: { rows: rows.length, params } });

  const stamp = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10); // IST date
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nextgen-report-${table.key}-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
