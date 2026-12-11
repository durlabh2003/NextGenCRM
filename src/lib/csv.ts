import Papa from "papaparse";

/**
 * Neutralise spreadsheet formula injection: a cell starting with = + - @ (or tab / CR) is run as a formula
 * by Excel and Sheets, so prefix it with '. Plain phone numbers such as "+91 98765 43210" are left as they are.
 */
export function csvCell(v: unknown): unknown {
  if (typeof v !== "string") return v;
  if (/^\+[\d\s()-]+$/.test(v)) return v;
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

/** CSV with a UTF-8 BOM (so Excel reads Hindi/accents) and the header row even when there are no rows. */
export function toCsv(fields: string[], rows: Record<string, unknown>[]): string {
  return "﻿" + Papa.unparse({ fields, data: rows.map((r) => fields.map((f) => csvCell(r[f] ?? ""))) });
}

/** Today's date in India (YYYY-MM-DD), for export filenames. */
export const istDateStamp = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
