import { typedNumber } from "@/lib/galmee/typed-number";

/**
 * A water or electricity bill from the meter of a door. The readings are kept in the note of the bill
 * ("120 → 145: 25 × 6.5 + 20"), which every language reads, the renter sees on the statement, and the next bill starts from.
 */
export type Meter = { before: number; now: number; price: number; fixed: number };

const plain = (n: number) => String(Math.round(n * 1000) / 1000);

/** What is to pay, to the cent; null when the meter would run backwards, or nothing comes out. */
export function meterBill({ before, now, price, fixed }: Meter): { used: number; amount: number } | null {
  if (now < before || price < 0 || fixed < 0) return null;
  const used = Math.round((now - before) * 1000) / 1000;
  const amount = Math.round(used * price * 100 + fixed * 100) / 100;
  return amount > 0 ? { used, amount } : null;
}

export const meterNote = (m: Meter) => `${plain(m.before)} → ${plain(m.now)}: ${plain(m.now - m.before)} × ${plain(m.price)}${m.fixed > 0 ? ` + ${plain(m.fixed)}` : ""}`;

/** The reading a bill ended with, from its note; null for a bill that was not made from a meter. */
export function readingOf(note: string | null): number | null {
  const m = /^(\d+(?:\.\d+)?) → (\d+(?:\.\d+)?):/.exec(note ?? "");
  return m ? Number(m[2]) : null;
}

/** The price of one unit a bill was made with, to offer it again. */
export const priceOf = (note: string | null) => /^[\d.]+ → [\d.]+: [\d.]+ × (\d+(?:\.\d+)?)/.exec(note ?? "")?.[1] ?? "";

/** A reading as typed: up to three decimals, a comma for thousands. */
export const typedReading = (text: string) => typedNumber(text, 3);
