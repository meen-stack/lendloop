import { fail } from "./auth";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_LOAN_DAYS = 30;
const DAY = 86_400_000;

export function todayUtc(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

export function assertDay(value: string, label: string) {
  if (!ISO_DAY.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    fail("BAD_DATE", `${label} must be a date like 2027-01-31.`);
  }
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

/** Inclusive ranges [a1, a2] and [b1, b2] share at least one day. */
export function overlaps(a1: string, a2: string, b1: string, b2: string) {
  return a1 <= b2 && b1 <= a2;
}
