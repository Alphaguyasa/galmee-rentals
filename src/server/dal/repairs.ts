import "server-only";
import { readByIds } from "@/lib/read-pages";
import { rentalErrorKey } from "@/lib/rental-errors";
import type { Repair, RepairStatus, RepairStep } from "@/lib/repairs";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "./rentals";
import { getSession } from "./session";

/**
 * What is broken (`rn_maintenance_reports`).
 */
type Failure = { message: string; code?: string } | null;
type Row = { id: string; seq: number; property_id: string; unit_id: string | null; lease_id: string | null; body: string; urgent: boolean; status: RepairStatus; assigned_to: string | null; cost_id: string | null; steps: RepairStep[]; created_at: string; reported_via: string; photo_paths: string[] };
/** SQL null: the generated argument types do not know that these may be empty. */
const SQL_NULL = null as unknown as string;
const COLUMNS = "id, seq, property_id, unit_id, lease_id, body, urgent, status, assigned_to, cost_id, steps, created_at, reported_via, photo_paths";
const PHOTO_BUCKET = "rn-repairs";
const LINK_SECONDS = 3600;
const OPEN_SHOWN = 500;
const CLOSED_SHOWN = 100;

const unknownTable = (e: Failure) => e?.code === "PGRST205" || e?.code === "42P01";

/** How many repairs are open; null when the database does not know them yet. */
export async function countOpenRepairs(): Promise<number | null> {
  await getSession();
  const { data, error } = await (await createClient()).from("rn_maintenance_reports").select("id").is("closed_at", null).limit(OPEN_SHOWN);
  if (unknownTable(error)) return null;
  if (error) throw new Error("count repairs");
  return (data ?? []).length;
}

/** A link for every photo of these repairs, asked for in one call. */
async function photoLinks(client: Awaited<ReturnType<typeof createClient>>, paths: string[]): Promise<Map<string, string | null>> {
  if (paths.length === 0) return new Map();
  // read-ok: a photo without a link is listed and says it cannot be shown now.
  const { data } = await client.storage.from(PHOTO_BUCKET).createSignedUrls(paths, LINK_SECONDS);
  return new Map((data ?? []).map((l) => [l.path ?? "", l.signedUrl || null]));
}

export type RepairList = { rows: Repair[]; renters: Map<string, { name: string; phone: string | null }> };

/** Every open repair and the last closed ones, of all doors or of one. */
export async function listRepairs(unit?: string): Promise<RepairList | null> {
  await getSession();
  const client = await createClient();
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
  // The status list is checked by the table; the steps are written by its functions only.
  const rows = [...open.data, ...closed.data] as unknown as Row[];
  const supabase = await createClient();
  const ids = (pick: (r: Row) => string | null) => [...new Set(rows.flatMap((r) => pick(r) ?? []))];
  const [costs, leases, links] = await Promise.all([
    // Staff do not see costs: the database gives them none, and a repair is then shown without one.
    readByIds(ids((r) => r.cost_id), (some, a, b) => supabase.from("rn_costs").select("id, amount, void_reason").in("id", some).order("id").range(a, b)),
    readByIds(ids((r) => r.lease_id), (some, a, b) => supabase.from("rn_lease_board").select("id, tenant_name, tenant_phone, status").in("id", some).order("id").range(a, b)),
    photoLinks(supabase, rows.flatMap((r) => r.photo_paths)),
  ]);
  const amounts = new Map(costs.filter((c) => c.void_reason === null).map((c) => [c.id, Number(c.amount)]));
  return {
    rows: rows.map((r) => ({
      id: r.id, seq: r.seq, propertyId: r.property_id, unitId: r.unit_id, leaseId: r.lease_id, body: r.body, urgent: r.urgent, status: r.status, assignedTo: r.assigned_to,
      cost: r.cost_id ? (amounts.get(r.cost_id) ?? null) : null, steps: r.steps, at: r.created_at,
      byRenter: r.reported_via === "bot", photos: r.photo_paths.map((path) => links.get(path) ?? null),
    })),
    // Somebody who moved out does not need to hear that the tap was repaired.
    renters: new Map(leases.filter((l) => l.status === "active").map((l) => [l.id!, { name: l.tenant_name ?? "", phone: l.tenant_phone }])),
  };
}

const done = (error: Failure): Result => (error ? { ok: false, error: rentalErrorKey(error.message) } : { ok: true, data: undefined });

export async function logRepair(i: { property: string; unit?: string; body: string; urgent: boolean; clientRef: string }): Promise<Result> {
  return done((await (await createClient()).rpc("rn_log_report", { p_property: i.property, p_unit: i.unit ?? SQL_NULL, p_body: i.body, p_urgent: i.urgent, p_client_ref: i.clientRef })).error);
}

export async function setRepairStatus(i: { report: string; status: RepairStatus; note?: string; cost?: number }): Promise<Result> {
  return done((await (await createClient()).rpc("rn_set_report_status", { p_report: i.report, p_status: i.status, p_note: i.note ?? SQL_NULL, p_cost: i.cost ?? (null as unknown as number) })).error);
}
