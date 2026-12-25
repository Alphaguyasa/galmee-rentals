import "server-only";
import { createClient } from "@/lib/supabase/server";
import { listCancellations } from "./corrections";
import { getSession } from "./session";

/** Rows read per request (the API returns at most 1000) and the most read from one table. */
const PAGE = 1000;
export const EXPORT_ROW_CAP = 50_000;

type Table =
  | "profiles"
  | "customers"
  | "rn_properties"
  | "rn_units"
  | "rn_leases"
  | "rn_rent_invoices"
  | "rn_payments"
  | "rn_listings"
  | "rn_client_requests" | "rn_deposit_moves"
  | "rn_costs"
  | "rn_lease_terms"
  | "rn_rent_changes"
  | "rn_maintenance_reports";

type Query = {
  order(column: string): Query;
  range(from: number, to: number): PromiseLike<{ data: unknown[] | null; error: { message: string; code?: string } | null }>;
};

export type ExportTable = { rows: Record<string, unknown>[]; truncated: boolean };

export type TenantExportDTO = {
  tenantName: string;
  staff: ExportTable;
  customers: ExportTable;
  properties: ExportTable;
  units: ExportTable;
  leases: ExportTable;
  invoices: ExportTable;
  payments: ExportTable;
  listings: ExportTable;
  requests: ExportTable;
  deposits: ExportTable;
  terms: ExportTable;
  rentChanges: ExportTable;
  costs: ExportTable;
  /** Null while the database does not have them yet. */
  repairs: ExportTable | null;
};

export type ExportResult = { ok: true; data: TenantExportDTO } | { ok: false; code: "forbidden" | "generic" };

/**
 * Everything this landlord or broker has in Galmee, for the owner to keep or take elsewhere.
 * Row-level security limits every read to the caller's own business; the owner check is
 * here because the file holds every renter's phone and payments.
 */
export async function exportTenantData(): Promise<ExportResult> {
  const session = await getSession();
  if (session.profile.role !== "owner") return { ok: false, code: "forbidden" };
  // Read-only, column lists fixed in this file; a loose builder type covers every table alike.
  const db = (await createClient()) as unknown as { from(table: Table): { select(columns: string): Query } };

  /** For a table that is newer than some databases: null when it is unknown there. */
  async function readNewer(table: Table, columns: string, order: string): Promise<ExportTable | null> {
    const { error } = await db.from(table).select("id").order("id").range(0, 0);
    if (error?.code === "PGRST205" || error?.code === "42P01") return null;
    return readAll(table, columns, order);
  }

  async function readAll(table: Table, columns: string, order: string): Promise<ExportTable> {
    // A unique last sort key keeps pages from repeating or skipping rows.
    const keys = order === "id" || !columns.split(", ").includes("id") ? [order] : [order, "id"];
    const sorted = (q: Query) => keys.reduce((acc, k) => acc.order(k), q);
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; from < EXPORT_ROW_CAP; from += PAGE) {
      const to = Math.min(from + PAGE, EXPORT_ROW_CAP) - 1;
      const { data, error } = await sorted(db.from(table).select(columns)).range(from, to);
      if (error) throw new Error(`export_${table}`);
      const page = (data ?? []) as unknown as Record<string, unknown>[];
      rows.push(...page);
      if (page.length < to - from + 1) return { rows, truncated: false };
    }
    // Exactly at the cap: one more read tells whether anything was left out.
    const { data, error } = await sorted(db.from(table).select(order)).range(EXPORT_ROW_CAP, EXPORT_ROW_CAP);
    if (error) throw new Error(`export_${table}`);
    return { rows, truncated: (data ?? []).length > 0 };
  }

  try {
    const [staff, customers, properties, units, leases, invoices, payments, listings, requests, deposits, costs, repairs, terms, rentChanges] = await Promise.all([
      readAll("profiles", "user_id, full_name", "user_id"),
      readAll("customers", "id, name, phone", "id"),
      readAll("rn_properties", "id, name, address, active, created_at", "created_at"),
      readAll("rn_units", "id, property_id, label, kind, monthly_rent, active, created_at", "created_at"),
      readAll("rn_leases", "id, unit_id, customer_id, start_on, end_on, monthly_rent, due_day, deposit, advance, status, created_by, created_at", "created_at"),
      readAll("rn_rent_invoices", "id, lease_id, eth_year, eth_month, due_on, amount, paid, balance, voided, created_at, kind, note, void_reason", "due_on"),
      readAll("rn_payments", "id, lease_id, amount, method, reference, receipt_no, created_by, created_at, client_ref", "created_at"),
      readAll("rn_listings", "id, title, kind, deal, area, bedrooms, price, owner_name, owner_phone, status, created_at", "created_at"),
      readAll("rn_client_requests", "id, client_name, client_phone, deal, kind, area, min_bedrooms, max_price, status, created_at", "created_at"),
      readAll("rn_deposit_moves", "id, lease_id, kind, amount, moved_on, note, created_by, created_at, voided_at, void_reason", "created_at"),
      readAll("rn_costs", "id, property_id, unit_id, kind, amount, spent_on, note, created_by_name, created_at, void_reason", "spent_on"),
      readNewer("rn_maintenance_reports", "id, seq, property_id, unit_id, lease_id, body, urgent, status, assigned_to, cost_id, steps, created_at, closed_at", "created_at"),
      readAll("rn_lease_terms", "lease_id, until", "lease_id"),
      readAll("rn_rent_changes", "id, lease_id, from_year, from_month, old_rent, new_rent, created_by, created_at", "created_at"),
    ]);
    // Bills beside the rent say what they are, and a cancelled payment why.
    const cancelled = await listCancellations("2000-01-01T00:00:00Z", new Date(Date.now() + 86_400_000).toISOString());
    const gone = new Map(cancelled.rows.map((c) => [c.paymentId, c]));
    for (const p of payments.rows) {
      const c = gone.get(String(p.id));
      if (c) Object.assign(p, { cancelled_at: c.at, cancel_reason: c.reason });
    }
    return { ok: true, data: { tenantName: session.tenant.name, staff, customers, properties, units, leases, invoices, payments, listings, requests, deposits, costs, repairs, terms, rentChanges } };
  } catch {
    return { ok: false, code: "generic" };
  }
}
