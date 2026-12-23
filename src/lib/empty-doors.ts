import { gregorianToJdn, parseGregorian } from "./ethiopian-date";

/** An empty door: since when, how many days, and whether anybody ever rented it here. */
export type EmptyDoor = { since: string; days: number; neverRented: boolean };

const jdn = (day: string) => gregorianToJdn(parseGregorian(day));

/**
 * Since when each of these doors is empty: the day after its last rental ended, or the day it was added when nobody
 * rented it yet. `endOn` is the last day of a rental.
 */
export function emptySince(doors: readonly { id: string; addedOn: string }[], ended: readonly { unitId: string; endOn: string }[], today: string): Map<string, EmptyDoor> {
  const last = new Map<string, string>();
  for (const l of ended) if (l.endOn > (last.get(l.unitId) ?? "")) last.set(l.unitId, l.endOn);
  return new Map(
    doors.map((d) => {
      const since = last.get(d.id) ?? d.addedOn;
      return [d.id, { since, days: Math.max(0, jdn(today) - jdn(since)), neverRented: !last.has(d.id) }];
    }),
  );
}
