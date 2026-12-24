import "server-only";
import { readByIds } from "@/lib/read-pages";
import { rentalErrorKey } from "@/lib/rental-errors";
import type { Repair, RepairStatus, RepairStep } from "@/lib/repairs";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "./rentals";
import { getSession } from "./session";

/**
 * What is broken (`rn_maintenance_reports`). Newer than the generated types; a database without it says the table is
 * unknown, and then no screen offers it.
 */
type Failure = { message: string; code?: string } | null;
type Row = { id: string; seq: number; property_id: string; unit_id: string | null; lease_id: string | null; body: string; urgent: boolean; status: RepairStatus; assigned_to: string | null; cost_id: string | null; steps: RepairStep[]; created_at: string };
type Query = {
  eq(column: string, value: string): Query;
  is(column: string, value: null): Query;
  not(column: string, operator: "is", value: null): Query;
  order(column: string, o?: { ascending: boolean }): Query;
  limit(n: number): PromiseLike<{ data: Row[] | null; error: Failure }>;
};
type Db = {
  from(table: "rn_maintenance_reports"): { select(columns: string): Query };
  rpc(fn: "rn_log_report", args: { p_property: string; p_unit: string | null; p_body: string; p_urgent: boolean; p_client_ref: string }): PromiseLike<{ error: Failure }>;
  rpc(fn: "rn_set_report_status", args: { p_report: string; p_status: RepairStatus; p_note: string | null; p_cost: number | null }): PromiseLike<{ error: Failure }>;
};
const db = async () => (await createClient()) as unknown as Db;
const COLUMNS = "id, seq, property_id, unit_id, lease_id, body, urgent, status, assigned_to, cost_id, steps, created_at";
const OPEN_SHOWN = 500;
const CLOSED_SHOWN = 100;

const unknownTable = (e: Failure) => e?.code === "PGRST205" || e?.code === "42P01";

/** How many repairs are open; null when the database does not know them yet. */
export async function countOpenRepairs(): Promise<number | null> {
  await getSession();
  const { data, error } = await (await db()).from("rn_maintenance_reports").select("id").is("closed_at", null).limit(OPEN_SHOWN);
  if (unknownTable(error)) return null;
  if (error) throw new Error("count repairs");
  return (data ?? []).length;
}

export type RepairList = { rows: Repair[]; renters: Map<string, { name: string; phone: string | null }> };

/** Every open repair and the last closed ones, of all doors or of one. */
export async function listRepairs(unit?: string): Promise<RepairList | null> {
  await getSession();
  const client = await db();
  // Not async: a query is run as soon as it is awaited.
  const base = () => {
    const q = client.from("rn_maintenance_reports").select(COLUMNS);
    return unit ? q.eq("unit_id", unit) : q;
  };
  const [open, closed] = await Promise.all([
    base().is("closed_at", null).order("created_at").limit(OPEN_SHOWN),
    base().not("closed_at", "is", null).order("closed_at", { ascending: false }).limit(CLOSED_SHOWN),
  ]);
  if (unknownTable(open.error)) return null;
  if (open.error || closed.error) throw new Error("load repairs");
  const rows = [...(open.data ?? []), ...(closed.data ?? [])];
  const supabase = await createClient();
  const ids = (pick: (r: Row) => string | null) => [...new Set(rows.flatMap((r) => pick(r) ?? []))];
  const [costs, leases] = await Promise.all([
    // Staff do not see costs: the database gives them none, and a repair is then shown without one.
    readByIds(ids((r) => r.cost_id), (some, a, b) => supabase.from("rn_costs").select("id, amount, void_reason").in("id", some).order("id").range(a, b)),
    readByIds(ids((r) => r.lease_id), (some, a, b) => supabase.from("rn_lease_board").select("id, tenant_name, tenant_phone, status").in("id", some).order("id").range(a, b)),
  ]);
  const amounts = new Map(costs.filter((c) => c.void_reason === null).map((c) => [c.id, Number(c.amount)]));
  return {
    rows: rows.map((r) => ({
      id: r.id, seq: r.seq, propertyId: r.property_id, unitId: r.unit_id, leaseId: r.lease_id, body: r.body, urgent: r.urgent, status: r.status, assignedTo: r.assigned_to,
      cost: r.cost_id ? (amounts.get(r.cost_id) ?? null) : null, steps: r.steps, at: r.created_at,
    })),
    // Somebody who moved out does not need to hear that the tap was repaired.
    renters: new Map(leases.filter((l) => l.status === "active").map((l) => [l.id!, { name: l.tenant_name ?? "", phone: l.tenant_phone }])),
  };
}

const done = (error: Failure): Result => (error ? { ok: false, error: rentalErrorKey(error.message) } : { ok: true, data: undefined });

export async function logRepair(i: { property: string; unit?: string; body: string; urgent: boolean; clientRef: string }): Promise<Result> {
  return done((await (await db()).rpc("rn_log_report", { p_property: i.property, p_unit: i.unit ?? null, p_body: i.body, p_urgent: i.urgent, p_client_ref: i.clientRef })).error);
}

export async function setRepairStatus(i: { report: string; status: RepairStatus; note?: string; cost?: number }): Promise<Result> {
  return done((await (await db()).rpc("rn_set_report_status", { p_report: i.report, p_status: i.status, p_note: i.note ?? null, p_cost: i.cost ?? null })).error);
}
