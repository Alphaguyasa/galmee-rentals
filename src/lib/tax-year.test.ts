import { describe, expect, it } from "vitest";
import { shiftDay } from "@/lib/galmee/eth-calendar";
import { monthKey, taxYear, taxYearOf } from "./tax-year";

describe("the tax year", () => {
  it("runs from Hamle 1 to Sene 30 without a gap", () => {
    expect(taxYear(2018)).toMatchObject({ from: "2025-07-08", to: "2026-07-07" });
    for (let y = 2010; y < 2025; y++) expect(shiftDay(taxYear(y).to, 1)).toBe(taxYear(y + 1).from);
    expect(taxYear(2018).months.map(monthKey)).toEqual(["2017-11", "2017-12", "2017-13", "2018-01", "2018-02", "2018-03", "2018-04", "2018-05", "2018-06", "2018-07", "2018-08", "2018-09", "2018-10"]);
  });
  it("knows the year of a day", () => expect(["2026-07-07", "2026-07-08", "2026-12-23"].map(taxYearOf)).toEqual([2018, 2019, 2019]));
});
