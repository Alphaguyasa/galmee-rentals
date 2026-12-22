import { describe, expect, it } from "vitest";
import { billsCsv, csvField, propertyReport } from "./property-report";

const row = (propertyName: string, amount: number, paid: number, extra: object = {}) => ({
  propertyName, amount, paid, balance: amount - paid, tenantName: "T", unitLabel: "U", dueOn: "2026-12-10", ...extra,
});

describe("propertyReport", () => {
  it("adds up per property, most outstanding first, and the total", () => {
    const r = propertyReport([row("Bole", 5000, 5000), row("Bole", 4000.1, 1000), row("Piassa", 3000, 0), row("Kazanchis", 2000, 2000)]);
    expect(r.properties.map((p) => p.propertyName)).toEqual(["Bole", "Piassa", "Kazanchis"]);
    expect(r.properties[0]).toEqual({ propertyName: "Bole", bills: 2, billed: 9000.1, collected: 6000, outstanding: 3000.1, unpaidBills: 1 });
    expect(r.total).toMatchObject({ bills: 4, billed: 14000.1, collected: 8000, outstanding: 6000.1, unpaidBills: 2 });
  });
  it("does not count overpaid bills as negative outstanding", () => {
    const r = propertyReport([row("Bole", 1000, 1500)]);
    expect(r.total).toMatchObject({ collected: 1500, outstanding: 0, unpaidBills: 0 });
  });
  it("is empty for a month with no bills", () => {
    expect(propertyReport([])).toEqual({ properties: [], total: { propertyName: "", bills: 0, billed: 0, collected: 0, outstanding: 0, unpaidBills: 0 } });
  });
});

describe("csv", () => {
  it("quotes commas and neutralises formulas", () => {
    expect(csvField('Bole, "A"')).toBe('"Bole, ""A"""');
    expect(csvField("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvField(12)).toBe("12");
  });
  it("writes a BOM, a header and one line per bill", () => {
    const csv = billsCsv([{ ...row("ቦሌ", 5000, 1000), what: "Rent" }], ["Property", "Unit", "Tenant", "Due", "Rent", "Paid", "Owed", "Bill"]);
    expect(csv.startsWith("﻿Property,Unit,Tenant,Due,Rent,Paid,Owed,Bill\r\n")).toBe(true);
    expect(csv).toContain("ቦሌ,U,T,2026-12-10,5000.00,1000.00,4000.00,Rent\r\n");
  });
});
