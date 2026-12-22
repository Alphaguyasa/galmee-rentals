import { describe, expect, it } from "vitest";
import { renterStatement, type StatementBill, type StatementPayment } from "./renter-statement";

const bill = (id: string, day: string, amount: number): StatementBill => ({ id, kind: "rent", note: null, year: 2019, month: 1, day, amount });
const pay = (id: string, day: string, amount: number): StatementPayment => ({ id, day, amount, method: "cash", receiptNo: null });
const cancel = (paymentId: string, day: string, amount: number) => ({ paymentId, leaseId: "l", amount, method: "cash", reason: "twice", at: day, day });

describe("renterStatement", () => {
  const bills = [bill("b1", "2026-08-01", 4000), bill("b2", "2026-09-15", 4000.5), bill("b3", "2026-10-15", 4000.5)];
  const payments = [pay("p1", "2026-08-03", 3000), pay("p2", "2026-09-15", 5000), pay("p3", "2026-09-16", 5000)];

  it("carries over what was owed before, and runs the balance line by line", () => {
    const s = renterStatement(bills, payments, [cancel("p3", "2026-09-20", 5000)], "2026-09-11", "2026-10-31");
    expect(s.opening).toBe(1000);
    expect(s.entries.map((e) => [e.type, e.balance])).toEqual([["bill", 5000.5], ["payment", 0.5], ["payment", -4999.5], ["cancelled", 0.5], ["bill", 4001]]);
    expect([s.billed, s.paid, s.closing]).toEqual([8001, 5000, 4001]);
  });
  it("is just the balance when nothing happened", () => {
    expect(renterStatement(bills, payments, [], "2027-01-01", "2027-02-01")).toEqual({ opening: -999, entries: [], billed: 0, paid: 0, closing: -999 });
  });
  it("opening plus bills minus payments is the closing balance", () => {
    const s = renterStatement(bills, payments, [], "2026-08-02", "2026-09-30");
    expect(s.opening + s.billed - s.paid).toBeCloseTo(s.closing, 2);
  });
});
