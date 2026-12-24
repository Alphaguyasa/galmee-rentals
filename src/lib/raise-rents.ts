/** A new rent for the renters of a building: so much percent or so much birr more, rounded to what people pay in notes. */
export const ROUND_TO = [1, 10, 50, 100] as const;
export type Raise = { way: "percent" | "birr"; more: number; round: number };

/** Up to the next step, never below what it was asked to be; the rent as it is when nothing is added. */
export function raisedRent(rent: number, raise: Raise): number {
  if (raise.more === 0) return rent;
  const exact = raise.way === "percent" ? rent * (1 + raise.more / 100) : rent + raise.more;
  // Cents first, so 10% of 3,000 is 3,300 and not 3,300.0000000000005 rounded up to 3,350.
  const cents = Math.round(exact * 100);
  const step = Math.max(1, Math.round(raise.round * 100));
  return (Math.ceil(cents / step) * step) / 100;
}
