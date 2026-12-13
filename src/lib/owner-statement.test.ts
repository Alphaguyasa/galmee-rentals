import { describe, expect, it } from "vitest";
import { ownerStatement, parseFeePercent, statementProperties } from "./owner-statement";

const bill = (propertyName: string, unitLabel: string, amount: number, paid: number, tenantName = "Renter") => ({
  propertyName, unitLabel, amount, paid, balance: amount - paid, tenantName, dueOn: "2026-12-10",
});

describe("parseFeePercent", () => {
  it("accepts 0 to 50 with up to two decimals, comma or dot", () => {
    expect(parseFeePercent("10")).toBe(10);
    expect(parseFeePercent("7,5")).toBe(7.5);
    expect(parseFeePercent(" 12.25 ")).toBe(12.25);
  });
  it("turns anything else into 0", () => {
    for (const s of [undefined, null, "", "51", "-5", "abc", "10%", "1.234", "100"]) expect(parseFeePercent(s)).toBe(0);
  });
});

describe("ownerStatement", () => {
  const rows = [
    bill("Bole House", "A10", 5000, 5000),
    bill("Bole House", "A2", 4000, 1000),
    bill("Kebele 03 Shops", "Shop 1", 3000, 0),
    bill("Bole House", "A3", 0.1, 0.1),
  ];

  it("lists only that property's units in reading order with exact totals", () => {
    const s = ownerStatement(rows, "Bole House", 0)!;
    expect(s.lines.map((l) => l.unitLabel)).toEqual(["A2", "A3", "A10"]);
    expect(s).toMatchObject({ billed: 9000.1, collected: 6000.1, outstanding: 3000, fee: 0, netToOwner: 6000.1 });
  });

  it("takes the agent's fee from what was collected, not from what was billed", () => {
    const s = ownerStatement(rows, "Bole House", 10)!;
    expect(s.fee).toBe(600.01);
    expect(s.netToOwner).toBe(5400.09);
  });

  it("never shows a credit as money owed", () => {
    const s = ownerStatement([{ ...bill("P", "1", 100, 150), balance: -50 }], "P", 0)!;
    expect(s.outstanding).toBe(0);
  });

  it("is null for a property without bills", () => {
    expect(ownerStatement(rows, "Nowhere", 10)).toBeNull();
  });

  it("offers each billed property once", () => {
    expect(statementProperties(rows)).toEqual(["Bole House", "Kebele 03 Shops"]);
  });
});
