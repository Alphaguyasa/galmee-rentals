import { typedNumber } from "@/lib/galmee/typed-number";

/** A part as typed: "2", "2.5" or "2,5"; left empty it is nothing. NaN when it is no number, and then nothing is split. */
export const typedPart = (text: string): number => (text.trim() === "" ? 0 : (typedNumber(text, 3) ?? Number.NaN));

/**
 * Splits one amount (a building's water or electricity bill) by parts: 1 each for equal parts, or the number of people
 * behind each door. Every part is a whole cent and all of them together are exactly the bill; the odd cents go to the
 * parts that lost most by rounding down. Null when there is nothing to split by.
 */
export function splitBill(amount: number, parts: readonly number[]): number[] | null {
  const cents = Math.round(amount * 100);
  const total = parts.reduce((n, p) => n + p, 0);
  if (!(cents > 0) || !(total > 0) || parts.some((p) => !Number.isFinite(p) || p < 0)) return null;
  const exact = parts.map((p) => (cents * p) / total);
  const down = exact.map(Math.floor);
  const order = exact.map((e, i) => ({ i, lost: e - down[i] })).sort((a, b) => b.lost - a.lost || a.i - b.i);
  let left = cents - down.reduce((n, d) => n + d, 0);
  for (const { i } of order) {
    if (left <= 0) break;
    if (parts[i] <= 0) continue;
    down[i]++;
    left--;
  }
  return down.map((d) => d / 100);
}
