/** The Ethiopian tax year runs from Hamle 1 to Sene 30 and is named after the year it ends in. */
import { ethMonthDays, ethToIso, isoToEth } from "@/lib/galmee/eth-calendar";

export type EthMonthOf = { year: number; month: number };

export const taxYearOf = (day: string): number => {
  const e = isoToEth(day);
  return e.month >= 11 ? e.year + 1 : e.year;
};

/** Hamle, Nehase and Pagume of the year before, then Meskerem to Sene. */
export function taxYear(year: number): { from: string; to: string; months: EthMonthOf[] } {
  return {
    from: ethToIso({ year: year - 1, month: 11, day: 1 }),
    to: ethToIso({ year, month: 10, day: ethMonthDays(year, 10) }),
    months: [11, 12, 13].map((month) => ({ year: year - 1, month })).concat(Array.from({ length: 10 }, (_, i) => ({ year, month: i + 1 }))),
  };
}
export const monthKey = ({ year, month }: EthMonthOf): string => `${year}-${String(month).padStart(2, "0")}`;
