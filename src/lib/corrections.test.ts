import { describe, expect, it } from "vitest";
import { billKind, cancelledAsMoney, isMissing, monthsAhead, rentSteps } from "./corrections";
import { cashDay } from "./galmee/cash-day";

describe("monthsAhead", () => {
  it("goes over the Ethiopian new year without Pagume", () => {
    expect(monthsAhead({ year: 2018, month: 11 }, 4)).toEqual([{ year: 2018, month: 11 }, { year: 2018, month: 12 }, { year: 2019, month: 1 }, { year: 2019, month: 2 }]);
  });
  it("counts Pagume as Nehase, as the bills do", () => {
    expect(monthsAhead({ year: 2018, month: 13 }, 2)).toEqual([{ year: 2018, month: 12 }, { year: 2019, month: 1 }]);
  });
});

describe("rentSteps", () => {
  it("tells the rents in order, also when a later one was entered first", () => {
    const steps = rentSteps([
      { year: 2019, month: 5, oldRent: 4000, newRent: 5000 },
      { year: 2019, month: 4, oldRent: 4000, newRent: 4500 },
    ]);
    expect(steps).toEqual({ first: 4000, steps: [{ year: 2019, month: 4, rent: 4500 }, { year: 2019, month: 5, rent: 5000 }] });
  });
  it("leaves out a change that was put back", () => {
    expect(rentSteps([{ year: 2019, month: 5, oldRent: 4000, newRent: 4000 }])).toEqual({ first: 4000, steps: [] });
    expect(rentSteps([])).toEqual({ first: null, steps: [] });
  });
});

describe("cancelled payments and kinds", () => {
  it("takes the money from the person who had recorded it", () => {
    const cancel = { paymentId: "p", leaseId: "l", amount: 700, method: "cash", reason: "twice", at: "" };
    const day = cashDay([{ userId: "clerk", amount: 1400, method: "cash", current: true }, ...cancelledAsMoney([cancel], new Map([["p", "clerk"]]))]);
    expect(day.cash).toBe(700);
    expect(day.people).toHaveLength(1);
  });
  it("treats a bill without a kind as rent, and knows a missing table", () => {
    expect(billKind(undefined)).toBe("rent");
    expect(billKind("water")).toBe("water");
    expect(isMissing({ code: "42703" })).toBe(true);
    expect(isMissing({ code: "42501" })).toBe(false);
  });
});
