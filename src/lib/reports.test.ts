import { describe, expect, it } from "vitest";
import { billRow, owedRow, paymentRow, RENTAL_REPORTS, runnerClient, SOURCES } from "./reports";

describe("rentals reports", () => {
  it("joins each payment to its renter and unit, and labels the method", () => {
    const leases = new Map([["l1", { renter: "Abebe", phone: null, property: "Bole House", unit: "A2" }]]);
    expect(paymentRow({ id: "p", created_at: "2026-12-15T07:00:00Z", amount: "3500.004", method: "telebirr", reference: "TX1", lease_id: "l1" }, leases, (m) => m.toUpperCase()))
      .toEqual({ id: "p", created_at: "2026-12-15T07:00:00Z", renter: "Abebe", property: "Bole House", unit: "A2", amount: 3500, method: "TELEBIRR", reference: "TX1" });
    expect(paymentRow({ id: "q", created_at: "x", amount: 1, method: "cash", reference: null, lease_id: "gone" }, leases, (m) => m)).toMatchObject({ renter: "", unit: "" });
  });

  it("never shows a credit as owed on a bill", () => {
    expect(billRow({ id: "b", due_on: "2026-12-10", tenant_name: "A", property_name: "P", unit_label: "U", amount: 3000, paid: 3500, balance: -500 }))
      .toMatchObject({ amount: 3000, paid: 3500, balance: 0 });
  });

  it("maps the lease board to the owed list", () => {
    expect(owedRow({ id: "l", tenant_name: "Chaltu", tenant_phone: "0911", property_name: "P", unit_label: "B1", open_balance: "7000", overdue: 3500, oldest_overdue_on: "2026-11-10" }))
      .toEqual({ id: "l", renter: "Chaltu", phone: "0911", property: "P", unit: "B1", owed: 7000, overdue: 3500, oldest_overdue_on: "2026-11-10" });
  });

  it("passes the period to the named runner, and nothing to an unknown one", async () => {
    let got: unknown = "unset";
    const client = runnerClient({ [SOURCES.payments]: async (range) => ((got = range), { data: [], error: null }) });
    await client.from(SOURCES.payments).select("*").gte("created_at", "a").lt("created_at", "b").order("created_at").limit(5);
    expect(got).toEqual({ from: "a", to: "b" });
    const bad = await client.from("nope").select("*").limit(5);
    expect(bad.error?.message).toBe("unknown_report_source:nope");
    expect(RENTAL_REPORTS.map((d) => d.key)).toEqual(["payments", "bills", "owed"]);
  });
});
