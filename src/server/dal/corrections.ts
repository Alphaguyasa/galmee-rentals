import "server-only";
import type { Cancellation, EthMonth } from "@/lib/corrections";
import { priceOf, readingOf } from "@/lib/meter";
import { readByIds, readPages } from "@/lib/read-pages";
import type { Database } from "@/lib/database.types";
import { rentalErrorKey } from "@/lib/rental-errors";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "./rentals";

const CANCEL_COLUMNS = "payment_id, lease_id, amount, method, reason, created_at";
type CancelRow = { payment_id: string; lease_id: string; amount: number; method: string; reason: string; created_at: string };
const toCancellation = (r: CancelRow): Cancellation => ({ paymentId: r.payment_id, leaseId: r.lease_id, amount: Number(r.amount), method: r.method, reason: r.reason, at: r.created_at });

export type LeaseCorrections = {
  cancelled: Map<string, Cancellation>;
  rents: (EthMonth & { oldRent: number; newRent: number })[];
};

/** What was corrected on this rental. */
export async function getCorrections(lease: string): Promise<LeaseCorrections> {
  const db = await createClient();
  const [cancelled, rents] = await Promise.all([
    db.from("rn_payment_cancellations").select(CANCEL_COLUMNS).eq("lease_id", lease),
    db.from("rn_rent_changes").select("from_year, from_month, old_rent, new_rent").eq("lease_id", lease),
  ]);
  for (const r of [cancelled, rents]) if (r.error) throw new Error(r.error.message);
  return {
    cancelled: new Map((cancelled.data ?? []).map((r) => [r.payment_id, toCancellation(r)])),
    rents: (rents.data ?? []).map((r) => ({ year: r.from_year, month: r.from_month, oldRent: Number(r.old_rent), newRent: Number(r.new_rent) })),
  };
}

/** Rents already agreed on that start in a later month, by rental, the soonest first. */
export async function listPlannedRents(now: EthMonth): Promise<Map<string, (EthMonth & { rent: number })[]>> {
  const db = await createClient();
  const { rows } = await readPages((a, b) => db.from("rn_rent_changes").select("id, lease_id, from_year, from_month, new_rent").gte("from_year", now.year).order("from_year").order("from_month").order("id").range(a, b), 20_000);
  const out = new Map<string, (EthMonth & { rent: number })[]>();
  for (const r of rows) {
    if (r.from_year === now.year && r.from_month <= Math.min(now.month, 12)) continue;
    out.set(r.lease_id, [...(out.get(r.lease_id) ?? []), { year: r.from_year, month: r.from_month, rent: Number(r.new_rent) }]);
  }
  return out;
}

/** Cancellations made in [from, to), with who had recorded each payment. */
export async function listCancellations(from: string, to: string): Promise<{ rows: Cancellation[]; recordedBy: Map<string, string | null> }> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (a, b) => supabase.from("rn_payment_cancellations").select(CANCEL_COLUMNS).gte("created_at", from).lt("created_at", to).order("created_at").order("payment_id").range(a, b),
    20_000,
  );
  const payments = await readByIds(rows.map((r) => r.payment_id), (some, a, b) => supabase.from("rn_payments").select("id, created_by").in("id", some).order("id").range(a, b));
  return { rows: rows.map(toCancellation), recordedBy: new Map(payments.map((p) => [p.id, p.created_by])) };
}

/** What kind of bill each of these is and its note, without the rent bills. */
export async function billKinds(leaseOrMonth: { lease: string } | EthMonth): Promise<Map<string, { kind: string; note: string | null }>> {
  const db = await createClient();
  const { rows } = await readPages((a, b) => {
    const base = db.from("rn_rent_invoices").select("id, kind, note").neq("kind", "rent");
    const q = "lease" in leaseOrMonth ? base.eq("lease_id", leaseOrMonth.lease) : base.eq("eth_year", leaseOrMonth.year).eq("eth_month", leaseOrMonth.month);
    return q.order("id").range(a, b);
  }, 20_000);
  return new Map(rows.map((r) => [r.id, { kind: r.kind, note: r.note }]));
}

/** The last meter reading of each door, also from the renter before, and the price it was billed at. */
export async function listLastReadings(units: readonly string[], kind: string): Promise<{ readings: Map<string, number>; price: string }> {
  const db = await createClient();
  const leases = await readByIds(units, (some, a, b) => db.from("rn_leases").select("id, unit_id").in("unit_id", some).order("id").range(a, b));
  const unitOf = new Map(leases.map((l) => [l.id, l.unit_id]));
  const bills = await readByIds([...unitOf.keys()], (some, a, b) =>
    db.from("rn_rent_invoices").select("id, lease_id, note, created_at").eq("kind", kind).eq("voided", false).not("note", "is", null).in("lease_id", some).order("created_at", { ascending: false }).order("id").range(a, b),
  );
  const readings = new Map<string, number>();
  let price = "";
  for (const bill of bills.sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    const unit = unitOf.get(bill.lease_id);
    const reading = readingOf(bill.note);
    if (!unit || reading === null) continue;
    price ||= priceOf(bill.note);
    if (!readings.has(unit)) readings.set(unit, reading);
  }
  return { readings, price };
}

type Fns = Database["public"]["Functions"];

/** `fn` is checked against the database's functions; arguments stay loose because SQL nulls are typed as optional. */
async function call(fn: keyof Fns, args: Record<string, unknown>): Promise<Result> {
  const { error } = await (await createClient()).rpc(fn, args as never);
  return error ? { ok: false, error: rentalErrorKey(error.message) } : { ok: true, data: undefined };
}

export const cancelPayment = (payment: string, reason: string) => call("rn_cancel_payment", { p_payment: payment, p_reason: reason });
export const changeRent = (i: { lease: string; rent: number } & EthMonth) => call("rn_change_rent", { p_lease: i.lease, p_rent: i.rent, p_year: i.year, p_month: i.month });
export const addCharge = (i: { lease: string; kind: string; amount: number; due: string; note?: string; clientRef: string }) =>
  call("rn_add_charge", { p_lease: i.lease, p_kind: i.kind, p_amount: i.amount, p_due: i.due, p_note: i.note ?? null, p_client_ref: i.clientRef });
export const voidCharge = (invoice: string, reason: string) => call("rn_void_charge", { p_invoice: invoice, p_reason: reason });
