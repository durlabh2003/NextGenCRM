import clsx, { type ClassValue } from "clsx";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export const TZ = "Asia/Kolkata";

/** Keeps the last 10 digits of an Indian mobile number (strips +91, 0, spaces, dashes). */
export function normalizePhone(v: string | null | undefined): string | null {
  if (!v) return null;
  const digits = v.replace(/\D/g, "");
  if (digits.length < 10) return digits || null;
  return digits.slice(-10);
}

export function normalizeEmail(v: string | null | undefined): string | null {
  const s = v?.trim().toLowerCase();
  return s ? s : null;
}

export function emptyToNull<T extends string | null | undefined>(v: T): string | null {
  if (v === undefined || v === null) return null;
  const t = v.trim();
  return t === "" ? null : t;
}

export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TZ,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(d));
}

export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric" }).format(
    new Date(d),
  );
}

/** Value for <input type="datetime-local"> in IST. */
export function toDateTimeLocalIST(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = new Date(d);
  const ist = new Date(date.getTime() + 330 * 60 * 1000);
  return ist.toISOString().slice(0, 16);
}

/** Parses a datetime-local value entered in IST into a UTC Date. */
export function fromDateTimeLocalIST(v: string | null | undefined): Date | null {
  if (!v) return null;
  const d = new Date(`${v}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Start/end of "today" in IST, as UTC Dates. */
export function istDayBounds(offsetDays = 0): { start: Date; end: Date } {
  const now = new Date();
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth();
  const day = ist.getUTCDate() + offsetDays;
  const start = new Date(Date.UTC(y, m, day, 0, 0, 0) - 330 * 60 * 1000);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

/** Parses "YYYY-MM-DD" as an IST calendar day start. */
export function istDateStart(v: string | undefined): Date | undefined {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  return new Date(`${v}T00:00:00+05:30`);
}

export function initials(name: string) {
  return name
    .replace(/[^\p{L}\s]/gu, " ") // "Owner (Super Admin)" → "OS", not "O("
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
