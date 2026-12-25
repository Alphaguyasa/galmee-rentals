import { describe, expect, it } from "vitest";
import { tenantExportSheets, type TenantExportInput } from "./tenant-export";

const t = (key: string, values?: Record<string, string | number>) => (values ? `${key}(${Object.values(values).join(",")})` : key);
const table = (rows: Record<string, unknown>[], truncated = false) => ({ rows, truncated });

const data: TenantExportInput = {
  tenantName: "Test Landlord",
  staff: table([{ user_id: "u1", full_name: "Mulu" }]),
  customers: table([{ id: "c1", name: "Hana", phone: "0911000002" }]),
  properties: table([{ id: "p1", name: "Bole Building", address: null, active: true, created_at: "2026-10-01" }]),
  units: table([{ id: "u-1", property_id: "p1", label: "A-3", kind: "apartment", monthly_rent: "6000.00", active: true, created_at: "2026-10-01" }]),
  leases: table([{ id: "l1", unit_id: "u-1", customer_id: "c1", start_on: "2026-10-11", end_on: null, monthly_rent: 6000, due_day: 1, deposit: 12000, advance: 0, status: "active", created_by: "u1", created_at: "2026-10-11" }]),
  invoices: table([{ id: "i1", lease_id: "l1", eth_year: 2019, eth_month: 3, due_on: "2026-11-10", amount: 6000, paid: 2000, balance: 4000, voided: false, created_at: "2026-11-10" }]),
  payments: table([{ id: "y1", lease_id: "l1", amount: "2000.00", method: "telebirr", reference: "TX1", receipt_no: "RN-000012", created_by: "u1", created_at: "2026-11-12T08:00:00Z", client_ref: "r1" }], true),
  listings: table([]),
  requests: table([]),
  terms: table([{ lease_id: "l1", until: "2027-10-10" }]),
  rentChanges: table([{ id: "rc1", lease_id: "l1", from_year: 2019, from_month: 5, old_rent: "6000.00", new_rent: "6600.00", created_by: "u1", created_at: "2026-12-01" }]),
  deposits: table([{ id: "d1", lease_id: "l1", kind: "kept", amount: "1200.50", moved_on: "2026-12-19", note: "Broken window", created_by: "u1" }]),
  costs: table([{ id: "k1", property_id: "p1", unit_id: null, kind: "repair", amount: "850.00", spent_on: "2026-12-20", note: "Roof", created_by_name: "Mulu", created_at: "2026-12-20", void_reason: null }]),
  repairs: table([{ id: "m1", seq: 1, property_id: "p1", unit_id: "u-1", lease_id: "l1", body: "Roof leaks", urgent: true, status: "fixed", assigned_to: "Girma", cost_id: "k1", steps: [{ status: "open" }, { status: "fixed", note: "New sheet" }], created_at: "2026-12-18", closed_at: "2026-12-20" }]),
};

describe("tenantExportSheets", () => {
  const sheets = tenantExportSheets(data, t, "2026-12-09T10:00:00Z", 50000);
  const sheet = (name: string) => sheets.find((s) => s.name === name)!;

  it("starts with About, then one sheet per kind of record", () => {
    expect(sheets.map((s) => s.name)).toEqual([
      "sheet.about", "sheet.leases", "sheet.payments", "sheet.invoices", "sheet.rentChanges", "sheet.deposits", "sheet.costs", "sheet.repairs", "sheet.units", "sheet.properties", "sheet.listings", "sheet.requests",
    ]);
  });

  it("puts renter, property and unit beside every lease, payment and bill", () => {
    expect(sheet("sheet.leases").rows[1].slice(0, 8)).toEqual(["Hana", "0911000002", "Bole Building", "A-3", "2026-10-11", "2027-10-10", null, 6000]);
    expect(sheet("sheet.payments").rows[1].slice(1, 7)).toEqual(["RN-000012", "Hana", "Bole Building", "A-3", 2000, "telebirr"]);
    expect(sheet("sheet.invoices").rows[1].slice(0, 9)).toEqual(["2019-03", "2026-11-10", "Hana", "Bole Building", "A-3", 6000, 2000, 4000, "no"]);
  });

  it("keeps every move of a deposit with the renter and the reason", () => {
    expect(sheet("sheet.deposits").rows[1].slice(0, 8)).toEqual(["2026-12-19", "Hana", "Bole Building", "A-3", "kept", 1200.5, "Broken window", "Mulu"]);
  });

  it("keeps every rent that was changed, and from which month", () => {
    expect(sheet("sheet.rentChanges").rows[1].slice(1, 8)).toEqual(["Hana", "Bole Building", "A-3", "2019-05", 6000, 6600, "Mulu"]);
  });

  it("keeps what each property costs", () => {
    expect(sheet("sheet.costs").rows[1].slice(0, 7)).toEqual(["2026-12-20", "Bole Building", null, "repair", 850, "Roof", "Mulu"]);
  });

  it("keeps the repairs with what was done and what it cost, once the database has them", () => {
    expect(sheet("sheet.repairs").rows[1]).toEqual([1, "2026-12-18", "Bole Building", "A-3", "Hana", "Roof leaks", "fixed", "Girma", "New sheet", 850, "2026-12-20", "m1"]);
    expect(tenantExportSheets({ ...data, repairs: null }, t, "2026-12-09T10:00:00Z", 50000).map((s) => s.name)).not.toContain("sheet.repairs");
  });

  it("says in About which sheet stopped at the row cap", () => {
    const about = sheet("sheet.about").rows;
    expect(about.find((r) => r[0] === "sheet.payments")).toEqual(["sheet.payments", 1, "about.truncated(50000)"]);
    expect(about.find((r) => r[0] === "sheet.leases")?.[2]).toBeNull();
  });
});
