import { describe, expect, it } from "vitest";
import { receivedByProperty, rentYear, rentYearSheet, type YearBill } from "./rent-year";

const bill = (leaseId: string, unitLabel: string, month: number, amount: number, paid: number, dueOn = "2026-10-01", propertyName = "Bole"): YearBill => ({ leaseId, tenantName: `T${leaseId}`, unitLabel, propertyName, month, amount, paid, balance: amount - paid, dueOn });

describe("rentYear", () => {
  const bills = [bill("2", "Shop 10", 1, 100, 100), bill("1", "Shop 2", 1, 4500.1, 4500.1), bill("1", "Shop 2", 2, 4500.1, 2000), bill("1", "Shop 2", 3, 4500, 0, "2026-12-30"), bill("1", "Shop 2", 4, 4500, 10, "2026-12-30"), bill("3", "Shop 2", 5, 50, 0), bill("4", "A", 1, 7, 7, "2026-10-01", "Atena")];
  const y = rentYear(bills, "2026-12-23");

  it("puts doors in order, one line per renter, with the state of each month", () => {
    expect(y.properties.map((p) => p.propertyName)).toEqual(["Atena", "Bole"]);
    const bole = y.properties[1];
    expect(bole.rows.map((r) => [r.unitLabel, r.leaseId])).toEqual([["Shop 2", "1"], ["Shop 2", "3"], ["Shop 10", "2"]]);
    expect(bole.rows[0].months.slice(0, 5).map((m) => m?.state ?? null)).toEqual(["paid", "late", "open", "part", null]);
    expect([bole.rows[0].paid, bole.rows[0].owed]).toEqual([6510.1, 11490.1]);
  });

  it("adds up the months and the year", () => {
    expect(y.properties[1].monthPaid.slice(0, 4)).toEqual([4600.1, 2000, 0, 10]);
    expect([y.paid, y.owed, y.billed]).toEqual([6617.1, 11540.1, 18157.2]);
    const sheet = rentYearSheet(y, { property: "P", door: "D", renter: "R", paid: "Paid", owed: "Owed", total: "Total", monthName: (m) => `M${m}` });
    expect(sheet).toHaveLength(6);
    expect(sheet[2].slice(0, 8)).toEqual(["Bole", "Shop 2", "T1", 4500.1, 2000, 0, 10, null]);
    expect(sheet.at(-1)?.slice(-2)).toEqual([6617.1, 11540.1]);
  });
});

describe("receivedByProperty", () => {
  it("counts money in the month it came, with corrections as minus", () => {
    const rows = receivedByProperty([{ day: "2026-07-09", propertyName: "B", amount: 0.1 }, { day: "2026-07-10", propertyName: "B", amount: 0.2 }, { day: "2026-08-09", propertyName: "A", amount: 50 }, { day: "2026-08-10", propertyName: "A", amount: -20 }], [{ key: "07", name: "Hamle" }, { key: "08", name: "Nehase" }], (d) => d.slice(5, 7), "Total", "Property");
    expect(rows).toEqual([["Property", "Hamle", "Nehase", "Total"], ["A", 0, 30, 30], ["B", 0.3, 0, 0.3], ["Total", 0.3, 30, 30.3]]);
  });
});
