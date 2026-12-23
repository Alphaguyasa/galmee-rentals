import { shiftDay } from "./galmee/eth-calendar";
import { toGregorian } from "./ethiopian-date";

export const COST_KINDS = ["repair", "tax", "utilities", "wages", "other"] as const;
export type CostKind = (typeof COST_KINDS)[number];
export const COST_VOID_REASONS = ["wrongAmount", "wrongProperty", "twice"] as const;

export type Cost = { id: string; propertyId: string; unitId: string | null; kind: CostKind; amount: number; day: string; note: string | null; by: string | null; voidReason: string | null };

const pad = (n: number) => String(n).padStart(2, "0");
const firstDay = (year: number, month: number) => {
  const g = toGregorian({ year, month, day: 1 });
  return `${g.year}-${pad(g.month)}-${pad(g.day)}`;
};

/** First and last day of an Ethiopian month as rent is counted: the days of Pagume belong to Nehase. */
export function monthDays(year: number, month: number): { from: string; to: string } {
  const next = month === 12 ? firstDay(year + 1, 1) : firstDay(year, month + 1);
  return { from: firstDay(year, month), to: shiftDay(next, -1) };
}

const cents = (n: number) => Math.round(n * 100);

/** What was spent, by property, without cancelled lines. */
export function costsByProperty(costs: readonly Cost[]): { total: number; by: Map<string, number> } {
  const by = new Map<string, number>();
  for (const c of costs) if (c.voidReason === null) by.set(c.propertyId, (by.get(c.propertyId) ?? 0) + cents(c.amount));
  return { total: [...by.values()].reduce((a, b) => a + b, 0) / 100, by: new Map([...by].map(([id, n]) => [id, n / 100])) };
}

