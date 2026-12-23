/** The amounts a renter usually hands over, for one tap: what is late, all that is owed, or whole months ahead. */
export type RentAmount = { kind: "late" | "owed" | "months"; months: number; amount: number };

export function usualAmounts({ overdue, owed, rent, active }: { overdue: number; owed: number; rent: number; active: boolean }): RentAmount[] {
  const list: RentAmount[] = [];
  if (overdue > 0 && overdue < owed) list.push({ kind: "late", months: 0, amount: overdue });
  if (owed > 0) list.push({ kind: "owed", months: 0, amount: owed });
  // Paying ahead starts with what is still open.
  if (active && rent > 0) for (const months of [1, 2, 3]) list.push({ kind: "months", months, amount: Math.round((owed + rent * months) * 100) / 100 });
  return list.filter((x, i) => list.findIndex((y) => y.amount === x.amount) === i);
}
