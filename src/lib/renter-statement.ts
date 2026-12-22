import type { BillKind, Cancellation } from "@/lib/corrections";

/** Everything between a renter and the landlord in one stretch of time, with the balance after each line. Added in cents. */
export type StatementBill = { id: string; kind: BillKind; note: string | null; year: number; month: number; day: string; amount: number };
export type StatementPayment = { id: string; day: string; amount: number; method: string; receiptNo: string | null };
export type StatementEntry =
  | ({ type: "bill"; balance: number } & StatementBill)
  | ({ type: "payment"; balance: number } & StatementPayment)
  | { type: "cancelled"; id: string; day: string; amount: number; reason: string; balance: number };

export type RenterStatement = { opening: number; entries: StatementEntry[]; billed: number; paid: number; closing: number };

type Raw = StatementEntry extends infer E ? (E extends unknown ? Omit<E, "balance"> : never) : never;
const ORDER = { bill: 0, payment: 1, cancelled: 2 } as const;
/** What a line does to the balance, in cents: bills and cancelled payments add to what is owed, payments take from it. */
const effect = (e: Raw) => Math.round(e.amount * 100) * (e.type === "payment" ? -1 : 1);

/** `from` and `to` are days, both included. Below zero means rent paid ahead. */
export function renterStatement(
  bills: readonly StatementBill[],
  payments: readonly StatementPayment[],
  cancelled: readonly (Cancellation & { day: string })[],
  from: string,
  to: string,
): RenterStatement {
  const all: Raw[] = [
    ...bills.map((b) => ({ type: "bill" as const, ...b })),
    ...payments.map((p) => ({ type: "payment" as const, ...p })),
    ...cancelled.map((c) => ({ type: "cancelled" as const, id: c.paymentId, day: c.day, amount: c.amount, reason: c.reason })),
  ].sort((a, b) => a.day.localeCompare(b.day) || ORDER[a.type] - ORDER[b.type] || a.id.localeCompare(b.id));
  let balance = all.filter((e) => e.day < from).reduce((sum, e) => sum + effect(e), 0);
  const opening = balance;
  let billed = 0;
  let paid = 0;
  const entries: StatementEntry[] = [];
  for (const e of all) {
    if (e.day < from || e.day > to) continue;
    const change = effect(e);
    balance += change;
    if (e.type === "bill") billed += change;
    else paid -= change;
    entries.push({ ...e, balance: balance / 100 } as StatementEntry);
  }
  return { opening: opening / 100, entries, billed: billed / 100, paid: paid / 100, closing: balance / 100 };
}
