import { describe, expect, it } from "vitest";
import { raisedRent } from "./raise-rents";

describe("a new rent for many", () => {
  it("adds percent or birr and rounds up to the step", () => {
    expect(raisedRent(3000, { way: "percent", more: 10, round: 50 })).toBe(3300);
    expect(raisedRent(3150, { way: "percent", more: 10, round: 50 })).toBe(3500);
    expect(raisedRent(3150, { way: "percent", more: 10, round: 1 })).toBe(3465);
    expect(raisedRent(2999.5, { way: "birr", more: 200, round: 1 })).toBe(3200);
    expect(raisedRent(2480, { way: "birr", more: 300, round: 100 })).toBe(2800);
  });

  it("leaves the rent alone when nothing is added, also an odd one", () => {
    expect(raisedRent(2333.33, { way: "percent", more: 0, round: 100 })).toBe(2333.33);
  });
});
