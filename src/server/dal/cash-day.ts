import "server-only";
import { cashDay, type CashDay } from "@/lib/galmee/cash-day";
import { addisDay, addisTime } from "@/lib/addis-time";
import { readByIds, readPages } from "@/lib/read-pages";
import { shiftDay } from "@/lib/galmee/eth-calendar";
import { createClient } from "@/lib/supabase/server";
import { cancelledAsMoney } from "@/lib/corrections";
import { listCancellations } from "./corrections";
import { getSession } from "./session";

/** Every payment recorded on one day (Addis Ababa). Staff get only what they took in themselves (`mine`: their name). */
export async function getCashDay(day: string): Promise<{ cash: CashDay; names: Map<string, string>; mine: string | null }> {
  const { profile, userId } = await getSession();
  const mineOnly = profile.role !== "owner" && profile.role !== "manager";
  const supabase = await createClient();
  const { rows, capped } = await readPages((from, to) => {
    let query = supabase
      .from("payments")
      .select("id, user_id, amount, method")
      .gte("created_at", `${day}T00:00:00+03:00`)
      .lt("created_at", `${shiftDay(day, 1)}T00:00:00+03:00`);
    if (mineOnly) query = query.eq("user_id", userId);
    return query.order("id").range(from, to);
  }, 20_000);
  // A total with payments missing would be a wrong number shown as a right one.
  if (capped) throw new Error("cash_day_too_many_payments");
  const cancelled = await listCancellations(`${day}T00:00:00+03:00`, `${shiftDay(day, 1)}T00:00:00+03:00`);
  const taken = cancelledAsMoney(cancelled.rows, cancelled.recordedBy).filter((c) => !mineOnly || c.userId === userId);
  // read-ok: only the names beside the figures; a line without one stays right.
  const { data: people } = await supabase.from("profiles").select("user_id, full_name");
  return {
    // Every payment is rent; deposits are kept apart from it (rn_deposit_moves).
    // A payment cancelled today is taken out of the money of whoever had recorded it; the count stays the payments taken.
    cash: { ...cashDay([...rows.map((p) => ({ userId: p.user_id, amount: Number(p.amount), method: p.method, current: true })), ...taken]), count: rows.length },
    names: new Map((people ?? []).map((p) => [p.user_id, p.full_name])),
    mine: mineOnly ? profile.fullName : null,
  };
}

export type RentMoneyDTO = { day: string; clock: string; amount: number; method: string; reference: string | null; propertyName: string; door: string; tenantName: string; by: string | null };

/** Every payment of a renter on the days from..to (both included), cancelled ones again as minus on the day they were cancelled. Null for staff. */
export async function listRentMoney(from: string, to: string): Promise<RentMoneyDTO[] | null> {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") return null;
  const since = `${from}T00:00:00+03:00`;
  const before = `${shiftDay(to, 1)}T00:00:00+03:00`;
  const supabase = await createClient();
  const [paid, cancelled, people] = await Promise.all([
    readPages((a, b) => supabase.from("rn_payments").select("id, lease_id, amount, method, reference, created_at, created_by").gte("created_at", since).lt("created_at", before).order("created_at").order("id").range(a, b), 50_000),
    listCancellations(since, before),
    supabase.from("profiles").select("user_id, full_name"),
  ]);
  if (paid.capped) throw new Error("rent_money_too_many_payments");
  const leases = await readByIds([...new Set([...paid.rows.map((p) => p.lease_id), ...cancelled.rows.map((c) => c.leaseId)])], (some, a, b) =>
    supabase.from("rn_lease_board").select("id, tenant_name, property_name, unit_label").in("id", some).order("id").range(a, b),
  );
  const where = new Map(leases.map((l) => [l.id, l]));
  // read-ok: only the names beside the figures; a line without one stays right.
  const names = new Map((people.data ?? []).map((p) => [p.user_id, p.full_name]));
  const line = (p: { leaseId: string; at: string; amount: number; method: string; reference: string | null; by: string | null }): RentMoneyDTO => {
    const l = where.get(p.leaseId);
    return { day: addisDay(p.at), clock: addisTime(p.at), amount: p.amount, method: p.method, reference: p.reference, propertyName: l?.property_name ?? "", door: l?.unit_label ?? "", tenantName: l?.tenant_name ?? "", by: (p.by && names.get(p.by)) || null };
  };
  return [
    ...paid.rows.map((p) => line({ leaseId: p.lease_id, at: p.created_at, amount: Number(p.amount), method: p.method, reference: p.reference, by: p.created_by })),
    ...cancelled.rows.map((c) => line({ leaseId: c.leaseId, at: c.at, amount: -c.amount, method: c.method, reference: null, by: cancelled.recordedBy.get(c.paymentId) ?? null })),
  ];
}
