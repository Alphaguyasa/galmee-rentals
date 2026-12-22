/** Rents that change, bills beside the rent, and payments taken back. */

/** Ready reasons; "other" is typed. The words are stored as chosen, in the language of the screen. */
export const CANCEL_REASONS = ["wrongRenter", "wrongAmount", "twice"] as const;
export const CHARGE_KINDS = ["water", "electricity", "other"] as const;
export const BILL_KINDS = ["rent", ...CHARGE_KINDS] as const;
export type BillKind = (typeof BILL_KINDS)[number];
export const billKind = (v: unknown): BillKind => BILL_KINDS.find((k) => k === v) ?? "rent";

/** The data API's "no such table", "no such function" and "no such column": the database part is not there yet. */
const MISSING = new Set(["PGRST205", "PGRST202", "PGRST200", "42P01", "42883", "42703"]);
export const isMissing = (error: { code?: string | null } | null | undefined): boolean => MISSING.has(error?.code ?? "");

export type Cancellation = { paymentId: string; leaseId: string; amount: number; method: string; reason: string; at: string };

/** A cancellation is taken out of the money of its own day, from the person who had recorded the payment. */
export function cancelledAsMoney(rows: readonly Cancellation[], recordedBy: ReadonlyMap<string, string | null>) {
  return rows.map((c) => ({ userId: recordedBy.get(c.paymentId) ?? null, amount: -c.amount, method: c.method, current: true }));
}

export type EthMonth = { year: number; month: number };

/** This Ethiopian month and the ones after it, as offered for a new rent. Pagume is not billed, so months run 1 to 12. */
export function monthsAhead(now: EthMonth, count: number): EthMonth[] {
  const start = now.year * 12 + Math.min(now.month, 12) - 1;
  return Array.from({ length: count }, (_, i) => ({ year: Math.floor((start + i) / 12), month: ((start + i) % 12) + 1 }));
}

export type RentStep = EthMonth & { rent: number };

/** The rents one after the other, oldest first, starting with the one before any change. Same rent twice in a row is one step. */
export function rentSteps(changes: readonly (EthMonth & { oldRent: number; newRent: number })[]): { first: number | null; steps: RentStep[] } {
  const sorted = [...changes].sort((a, b) => a.year - b.year || a.month - b.month);
  const first = sorted[0]?.oldRent ?? null;
  let last = first;
  const steps: RentStep[] = [];
  for (const c of sorted) {
    if (c.newRent === last) continue;
    steps.push({ year: c.year, month: c.month, rent: c.newRent });
    last = c.newRent;
  }
  return { first, steps };
}
