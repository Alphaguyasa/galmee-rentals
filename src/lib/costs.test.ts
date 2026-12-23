import { describe, expect, it } from "vitest";
import { costsByProperty, monthDays, type Cost } from "./costs";

const cost = (propertyId: string, amount: number, voidReason: string | null = null): Cost => ({ id: `${propertyId}${amount}`, propertyId, unitId: null, kind: "repair", amount, day: "2026-12-23", note: null, by: null, voidReason });

describe("monthDays", () => {
  it("runs from day 1 to day 30", () => {
    expect(monthDays(2019, 4)).toEqual({ from: "2026-12-10", to: "2027-01-08" }); // Tahsas
  });
  it("counts Pagume with Nehase, also in a leap year", () => {
    expect(monthDays(2018, 12)).toEqual({ from: "2026-08-07", to: "2026-09-10" });
    expect(monthDays(2019, 12)).toEqual({ from: "2027-08-07", to: "2027-09-11" });
  });
});

describe("costsByProperty", () => {
  it("adds up per property and leaves out what was cancelled", () => {
    const r = costsByProperty([cost("a", 0.1), cost("a", 0.2), cost("b", 500), cost("b", 90, "Twice")]);
    expect(r.total).toBe(500.3);
    expect([...r.by]).toEqual([["a", 0.3], ["b", 500]]);
  });
});
