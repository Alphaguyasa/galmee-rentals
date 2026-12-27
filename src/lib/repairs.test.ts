import { describe, expect, it } from "vitest";
import { repairOrder, waitingDays, type Repair, type RepairStatus } from "./repairs";

const r = (id: string, status: RepairStatus, at: string, urgent = false, closed?: string): Repair => ({
  id, seq: 1, propertyId: "p", unitId: null, leaseId: null, body: "x", urgent, status, assignedTo: null, cost: null, at, byRenter: false, photos: [],
  steps: [{ status: "open", at }, ...(closed ? [{ status, at: closed }] : [])],
});

describe("repairs", () => {
  it("puts what is urgent first, then who has waited longest; closed ones by the day they were closed", () => {
    const { open, closed } = repairOrder([
      r("new", "open", "2026-12-20"), r("old", "assigned", "2026-12-01"), r("urgent", "open", "2026-12-22", true),
      r("f1", "fixed", "2026-11-01", false, "2026-12-21"), r("f2", "dismissed", "2026-12-10", true, "2026-12-11"),
    ]);
    expect(open.map((x) => x.id)).toEqual(["urgent", "old", "new"]);
    expect(closed.map((x) => x.id)).toEqual(["f1", "f2"]);
  });

  it("counts whole days", () => {
    expect(waitingDays("2026-12-20T10:00:00Z", Date.parse("2026-12-22T09:00:00Z"))).toBe(1);
    expect(waitingDays("2026-12-22T10:00:00Z", Date.parse("2026-12-22T09:59:00Z"))).toBe(0);
  });
});
