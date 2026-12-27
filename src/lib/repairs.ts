/** What is broken and how far the repair is. */
export type RepairStatus = "open" | "assigned" | "fixed" | "dismissed";
export type RepairStep = { status: RepairStatus; note?: string; by?: string; at: string };
export type Repair = {
  id: string;
  seq: number;
  propertyId: string;
  unitId: string | null;
  leaseId: string | null;
  body: string;
  urgent: boolean;
  status: RepairStatus;
  assignedTo: string | null;
  cost: number | null;
  steps: RepairStep[];
  at: string;
  /** Written by the renter himself on Telegram. */
  byRenter: boolean;
  /** A short-lived link for each photo; null when one could not be made just now. */
  photos: (string | null)[];
};

export const isClosed = (r: Pick<Repair, "status">) => r.status === "fixed" || r.status === "dismissed";

/** Open ones first: what is urgent, then who has waited longest. Closed ones after them, the newest first. */
export function repairOrder(rows: readonly Repair[]): { open: Repair[]; closed: Repair[] } {
  const open = rows.filter((r) => !isClosed(r)).sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.at.localeCompare(b.at));
  const last = (r: Repair) => r.steps.at(-1)?.at ?? r.at;
  const closed = rows.filter(isClosed).sort((a, b) => last(b).localeCompare(last(a)));
  return { open, closed };
}

/** Whole days since it was written down. */
export const waitingDays = (at: string, now: number) => Math.max(0, Math.floor((now - Date.parse(at)) / 86_400_000));
