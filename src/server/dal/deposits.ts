import "server-only";
import { DEPOSIT_KINDS, type DepositKind, type DepositMove } from "@/lib/deposit";
import { rentalErrorKey } from "@/lib/rental-errors";
import { readByIds, readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "./rentals";

const fail = (error: { message: string; code?: string }): { ok: false; error: string } => ({ ok: false, error: error.code === "42501" ? "not_allowed" : rentalErrorKey(error.message) });
const isKind = (k: string): k is DepositKind => (DEPOSIT_KINDS as readonly string[]).includes(k);

/** Every move of one renter's deposit, oldest first, cancelled ones included. */
export async function listDepositMoves(lease: string): Promise<DepositMove[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("rn_deposit_moves")
    .select("id, kind, amount, moved_on, note, created_by, voided_at, void_reason")
    .eq("lease_id", lease)
    .order("moved_on")
    .order("created_at")
    .order("id")
    .limit(200);
  if (error) throw error;
  const ids = [...new Set(data.flatMap((m) => (m.created_by ? [m.created_by] : [])))];
  const people = ids.length ? await supabase.from("profiles").select("user_id, full_name").in("user_id", ids) : null;
  // read-ok: only the names beside the figures; a line without one stays right.
  const names = new Map((people?.data ?? []).map((p) => [p.user_id, p.full_name]));
  return data.flatMap((m) =>
    isKind(m.kind)
      ? [{
          id: m.id, kind: m.kind, amount: Number(m.amount), day: m.moved_on, note: m.note, by: m.created_by ? (names.get(m.created_by) ?? null) : null,
          voided: m.voided_at ? { reason: m.void_reason ?? "" } : null,
        }]
      : [],
  );
}

/** Safe to repeat with the same reference: the database returns the row already recorded. */
export async function moveDeposit(i: { lease: string; kind: DepositKind; amount: number; day: string; note?: string; clientRef: string }): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("rn_deposit_move", { p_lease: i.lease, p_kind: i.kind, p_amount: i.amount, p_day: i.day, p_note: i.note, p_client_ref: i.clientRef });
  return error ? fail(error) : { ok: true, data: undefined };
}

export async function voidDepositMove(move: string, reason: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("rn_void_deposit_move", { p_move: move, p_reason: reason });
  return error ? fail(error) : { ok: true, data: undefined };
}

export type HeldDeposit = { leaseId: string; tenantName: string; door: string; held: number; active: boolean; endOn: string | null };

/** Every deposit still held, renters who already left first: that money has to go back. */
export async function listHeldDeposits(): Promise<HeldDeposit[]> {
  const supabase = await createClient();
  const { rows } = await readPages((from, to) => supabase.from("rn_deposits").select("lease_id, held").gt("held", 0).order("lease_id").range(from, to), 20_000);
  const held = new Map(rows.map((r) => [r.lease_id!, Number(r.held)]));
  const leases = await readByIds([...held.keys()], (some, from, to) =>
    supabase.from("rn_lease_board").select("id, tenant_name, property_name, unit_label, status, end_on").in("id", some).order("id").range(from, to),
  );
  return leases
    .map((l) => ({ leaseId: l.id!, tenantName: l.tenant_name ?? "", door: `${l.property_name ?? ""} · ${l.unit_label ?? ""}`, held: held.get(l.id!) ?? 0, active: l.status === "active", endOn: l.end_on }))
    .sort((a, b) => Number(a.active) - Number(b.active) || b.held - a.held || a.tenantName.localeCompare(b.tenantName));
}

/** Whether rent reminder SMS go out by themselves every night. Off until an owner or manager switches it on. */
export async function getAutoReminders(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("rn_settings").select("reminders").maybeSingle();
  if (error) throw error;
  return data?.reminders ?? false;
}

export async function saveAutoReminders(tenantId: string, on: boolean): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.from("rn_settings").upsert({ tenant_id: tenantId, reminders: on, updated_at: new Date().toISOString() });
  return error ? fail(error) : { ok: true, data: undefined };
}
