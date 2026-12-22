import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissing, type Cancellation, type EthMonth } from "@/lib/corrections";
import { readByIds, readPages } from "@/lib/read-pages";
import { rentalErrorKey } from "@/lib/rental-errors";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "./rentals";

// Not in the generated types until the tables are on the live database.
const untyped = async () => (await createClient()) as unknown as SupabaseClient;

const CANCEL_COLUMNS = "payment_id, lease_id, amount, method, reason, created_at";
type CancelRow = { payment_id: string; lease_id: string; amount: number | string; method: string; reason: string; created_at: string };
const toCancellation = (r: CancelRow): Cancellation => ({ paymentId: r.payment_id, leaseId: r.lease_id, amount: Number(r.amount), method: r.method, reason: r.reason, at: r.created_at });

/** Whether this database can change rents, bill water and electricity, and cancel payments. */
export const canCorrect = cache(async (): Promise<boolean> => {
  const { error } = await (await untyped()).from("rn_payment_cancellations").select("id").limit(1);
  if (error && !isMissing(error)) throw new Error(error.message);
  return !error;
});

export type LeaseCorrections = {
  cancelled: Map<string, Cancellation>;
  rents: (EthMonth & { oldRent: number; newRent: number })[];
};

/** What was corrected on this rental; null while the database cannot do it yet. */
export async function getCorrections(lease: string): Promise<LeaseCorrections | null> {
  if (!(await canCorrect())) return null;
  const db = await untyped();
  const [cancelled, rents] = await Promise.all([
    db.from("rn_payment_cancellations").select(CANCEL_COLUMNS).eq("lease_id", lease),
    db.from("rn_rent_changes").select("from_year, from_month, old_rent, new_rent").eq("lease_id", lease),
  ]);
  for (const r of [cancelled, rents]) if (r.error) throw new Error(r.error.message);
  type RentRow = { from_year: number; from_month: number; old_rent: number | string; new_rent: number | string };
  return {
    cancelled: new Map(((cancelled.data ?? []) as CancelRow[]).map((r) => [r.payment_id, toCancellation(r)])),
    rents: ((rents.data ?? []) as RentRow[]).map((r) => ({ year: r.from_year, month: r.from_month, oldRent: Number(r.old_rent), newRent: Number(r.new_rent) })),
  };
}

/** Cancellations made in [from, to), with who had recorded each payment. Empty while the database cannot cancel yet. */
export async function listCancellations(from: string, to: string): Promise<{ rows: Cancellation[]; recordedBy: Map<string, string | null> }> {
  if (!(await canCorrect())) return { rows: [], recordedBy: new Map() };
  const db = await untyped();
  const { rows } = await readPages<CancelRow>(
    async (a, b) => {
      const { data, error } = await db.from("rn_payment_cancellations").select(CANCEL_COLUMNS).gte("created_at", from).lt("created_at", to).order("created_at").order("payment_id").range(a, b);
      return { data: data as CancelRow[] | null, error };
    },
    20_000,
  );
  const supabase = await createClient();
  const payments = await readByIds(rows.map((r) => r.payment_id), (some, a, b) => supabase.from("rn_payments").select("id, created_by").in("id", some).order("id").range(a, b));
  return { rows: rows.map(toCancellation), recordedBy: new Map(payments.map((p) => [p.id, p.created_by])) };
}

/** What kind of bill each of these is and its note; empty while every bill is rent. */
export async function billKinds(leaseOrMonth: { lease: string } | EthMonth): Promise<Map<string, { kind: string; note: string | null }>> {
  if (!(await canCorrect())) return new Map();
  const db = await untyped();
  const { rows } = await readPages<{ id: string; kind: string; note: string | null }>(async (a, b) => {
    const base = db.from("rn_rent_invoices").select("id, kind, note").neq("kind", "rent");
    const q = "lease" in leaseOrMonth ? base.eq("lease_id", leaseOrMonth.lease) : base.eq("eth_year", leaseOrMonth.year).eq("eth_month", leaseOrMonth.month);
    const { data, error } = await q.order("id").range(a, b);
    return { data: data as { id: string; kind: string; note: string | null }[] | null, error };
  }, 20_000);
  return new Map(rows.map((r) => [r.id, { kind: r.kind, note: r.note }]));
}

async function call(fn: string, args: Record<string, unknown>): Promise<Result> {
  const { error } = await (await untyped()).rpc(fn, args);
  return error ? { ok: false, error: rentalErrorKey(error.message) } : { ok: true, data: undefined };
}

export const cancelPayment = (payment: string, reason: string) => call("rn_cancel_payment", { p_payment: payment, p_reason: reason });
export const changeRent = (i: { lease: string; rent: number } & EthMonth) => call("rn_change_rent", { p_lease: i.lease, p_rent: i.rent, p_year: i.year, p_month: i.month });
export const addCharge = (i: { lease: string; kind: string; amount: number; due: string; note?: string; clientRef: string }) =>
  call("rn_add_charge", { p_lease: i.lease, p_kind: i.kind, p_amount: i.amount, p_due: i.due, p_note: i.note ?? null, p_client_ref: i.clientRef });
export const voidCharge = (invoice: string, reason: string) => call("rn_void_charge", { p_invoice: invoice, p_reason: reason });
