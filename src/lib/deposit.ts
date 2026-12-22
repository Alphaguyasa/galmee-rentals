/** What happened to a renter's deposit: money received, given back, or kept for damage or unpaid rent. */
export const DEPOSIT_KINDS = ["received", "returned", "kept"] as const;
export type DepositKind = (typeof DEPOSIT_KINDS)[number];
export type DepositMove = { id: string; kind: DepositKind; amount: number; day: string; note: string | null; by: string | null; voided: { reason: string } | null };
export type DepositTotals = { received: number; returned: number; kept: number; held: number };

/** Adds the moves up in cents; cancelled ones do not count. */
export function depositTotals(moves: readonly Pick<DepositMove, "kind" | "amount" | "voided">[]): DepositTotals {
  const sum = (kind: DepositKind) => moves.filter((m) => m.kind === kind && !m.voided).reduce((s, m) => s + Math.round(m.amount * 100), 0);
  const [received, returned, kept] = DEPOSIT_KINDS.map(sum);
  return { received: received / 100, returned: returned / 100, kept: kept / 100, held: (received - returned - kept) / 100 };
}

/**
 * How a deposit splits when the renter leaves: unpaid rent can be kept from it, the rest goes back.
 * A suggestion for the form, never recorded by itself.
 */
export function suggestSplit(held: number, owed: number): { keep: number; giveBack: number } {
  const keep = Math.min(Math.max(0, Math.round(held * 100)), Math.max(0, Math.round(owed * 100)));
  return { keep: keep / 100, giveBack: Math.max(0, Math.round(held * 100) - keep) / 100 };
}
