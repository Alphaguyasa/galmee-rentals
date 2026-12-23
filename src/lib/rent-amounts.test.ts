import { describe, expect, it } from "vitest";
import { usualAmounts } from "./rent-amounts";

const of = (i: Parameters<typeof usualAmounts>[0]) => usualAmounts(i).map((x) => [x.kind, x.months, x.amount]);

describe("amounts a renter usually pays", () => {
  it("offers what is late, all that is owed, and months ahead on top", () => {
    expect(of({ overdue: 4500, owed: 9000, rent: 4500.5, active: true })).toEqual([["late", 0, 4500], ["owed", 0, 9000], ["months", 1, 13500.5], ["months", 2, 18001], ["months", 3, 22501.5]]);
  });
  it("is short when nothing is owed, and has no months after the rental ended", () => {
    expect(of({ overdue: 0, owed: 0, rent: 1000, active: true })).toEqual([["months", 1, 1000], ["months", 2, 2000], ["months", 3, 3000]]);
    expect(of({ overdue: 500, owed: 500, rent: 1000, active: false })).toEqual([["owed", 0, 500]]);
  });
});
