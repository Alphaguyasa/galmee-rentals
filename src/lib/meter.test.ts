import { describe, expect, it } from "vitest";
import { meterBill, meterNote, priceOf, readingOf, typedFixed, typedReading, typedUnitPrice } from "./meter";

describe("a bill from the meter", () => {
  it("is what was used times the price, and the fixed part", () => {
    expect(meterBill({ before: 120, now: 145, price: 6.5, fixed: 20 })).toEqual({ used: 25, amount: 182.5 });
    expect(meterBill({ before: 10.125, now: 12.5, price: 3.33, fixed: 0 })).toEqual({ used: 2.375, amount: 7.91 });
  });

  it("is no bill when the meter runs backwards or nothing comes out", () => {
    expect(meterBill({ before: 145, now: 120, price: 6.5, fixed: 0 })).toBeNull();
    expect(meterBill({ before: 120, now: 120, price: 6.5, fixed: 0 })).toBeNull();
    expect(meterBill({ before: 120, now: 120, price: 6.5, fixed: 20 })).toEqual({ used: 0, amount: 20 });
  });

  it("keeps the readings in the note, where the next bill finds them", () => {
    const note = meterNote({ before: 120, now: 1145.5, price: 6.5, fixed: 20 });
    expect(note).toBe("120 → 1145.5: 1025.5 × 6.5 + 20");
    expect(readingOf(note)).toBe(1145.5);
    expect(priceOf(note)).toBe("6.5");
    expect(priceOf("Guard")).toBe("");
    expect(readingOf(meterNote({ before: 0, now: 8, price: 2, fixed: 0 }))).toBe(8);
    expect(readingOf("Broken pipe, 12 → 15")).toBeNull();
    expect(readingOf(null)).toBeNull();
  });

  it("reads what people type", () => {
    expect(typedReading("1,145.5")).toBe(1145.5);
    expect(typedReading("abc")).toBeNull();
    expect(typedFixed("")).toBe(0);
    expect(typedFixed("20,5")).toBe(20.5);
    expect(typedFixed("x")).toBeNull();
  });

  it("knows electricity prices of four decimals, and offers them again as they were", () => {
    const price = typedUnitPrice("2.4735");
    expect(price).toBe(2.4735);
    expect(typedUnitPrice("")).toBeNull();
    const meter = { before: 100, now: 300, price: price!, fixed: 0 };
    expect(meterBill(meter)).toEqual({ used: 200, amount: 494.7 });
    expect(meterNote(meter)).toBe("100 → 300: 200 × 2.4735");
    expect(priceOf(meterNote(meter))).toBe("2.4735");
  });
});
