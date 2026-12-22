import { describe, expect, it } from "vitest";
import { depositTotals, suggestSplit } from "./deposit";

describe("depositTotals", () => {
  it("counts what is still held and leaves cancelled rows out", () => {
    expect(
      depositTotals([
        { kind: "received", amount: 9000.1, voided: null },
        { kind: "received", amount: 500, voided: { reason: "typed twice" } },
        { kind: "kept", amount: 1500.05, voided: null },
        { kind: "returned", amount: 7000, voided: null },
      ]),
    ).toEqual({ received: 9000.1, returned: 7000, kept: 1500.05, held: 500.05 });
  });
});

describe("suggestSplit", () => {
  it("covers unpaid rent first and gives the rest back", () => {
    expect(suggestSplit(9000, 2500.5)).toEqual({ keep: 2500.5, giveBack: 6499.5 });
    expect(suggestSplit(9000, 12000)).toEqual({ keep: 9000, giveBack: 0 });
    expect(suggestSplit(9000, 0)).toEqual({ keep: 0, giveBack: 9000 });
  });
});
