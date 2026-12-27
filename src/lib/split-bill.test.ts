import { describe, expect, it } from "vitest";
import { shareRef } from "./shared-bill";
import { splitBill, typedPart } from "./split-bill";

const sum = (a: number[]) => Math.round(a.reduce((n, x) => n + x * 100, 0)) / 100;

describe("splitBill", () => {
  it("gives equal parts that add up to the bill to the cent", () => {
    expect(splitBill(1000, [1, 1, 1])).toEqual([333.34, 333.33, 333.33]);
    expect(splitBill(900, [1, 1, 1])).toEqual([300, 300, 300]);
  });
  it("splits by people, and nothing for a door with nobody", () => {
    expect(splitBill(1200, [4, 1, 0, 1])).toEqual([800, 200, 0, 200]);
  });
  it("always adds up", () => {
    for (const [amount, parts] of [[1234.57, [3, 2, 7, 1]], [0.05, [1, 1, 1]], [99.99, [2.5, 1.5, 0, 3]]] as const) expect(sum(splitBill(amount, parts)!)).toBe(amount);
  });
  it("refuses a split by nothing", () => {
    expect(splitBill(100, [])).toBeNull();
    expect(splitBill(100, [0, 0])).toBeNull();
    expect(splitBill(0, [1])).toBeNull();
    expect(splitBill(100, [1, Number.NaN])).toBeNull();
  });
});

describe("typedPart", () => {
  it("reads a part with a point or a comma, and an empty one as nothing", () => {
    expect([typedPart("2.5"), typedPart("2,5"), typedPart(" 3 "), typedPart("")]).toEqual([2.5, 2.5, 3, 0]);
  });
  it("lets nothing be split while a part is no number", () => {
    expect(splitBill(100, [1, typedPart("two")])).toBeNull();
  });
});

describe("shareRef", () => {
  it("is the same for the same form and renter, and a valid reference", () => {
    const form = "11111111-1111-4111-8111-111111111111";
    expect(shareRef(form, "a")).toBe(shareRef(form, "a"));
    expect(shareRef(form, "a")).not.toBe(shareRef(form, "b"));
    expect(shareRef(form, "a")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
