import "server-only";
import { COST_KINDS, type Cost } from "@/lib/costs";
import { readPages } from "@/lib/read-pages";
import { rentalErrorKey } from "@/lib/rental-errors";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "./rentals";

// What a property costs (`rn_costs`): owner and managers only.
type Fns = Database["public"]["Functions"];

/** Every cost with its day in the period, newest first, cancelled ones too. */
export async function listCosts(from: string, to: string): Promise<Cost[]> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (a, b) =>
      supabase.from("rn_costs").select("id, property_id, unit_id, kind, amount, spent_on, note, created_by_name, void_reason").gte("spent_on", from).lte("spent_on", to)
        .order("spent_on", { ascending: false }).order("id").range(a, b),
    20_000,
  );
  return rows.map((r) => ({
    id: r.id, propertyId: r.property_id, unitId: r.unit_id, kind: COST_KINDS.find((k) => k === r.kind) ?? "other", amount: Number(r.amount), day: r.spent_on, note: r.note, by: r.created_by_name, voidReason: r.void_reason,
  }));
}

/** The database takes a missing door or note as null; the generated types only know text. */
const orNull = (v: string | undefined) => (v ?? null) as string;

async function call<F extends "rn_add_cost" | "rn_void_cost">(fn: F, args: Fns[F]["Args"]): Promise<Result> {
  const { error } = await (await createClient()).rpc(fn, args as never);
  return error ? { ok: false, error: rentalErrorKey(error.message) } : { ok: true, data: undefined };
}

export const addCost = (i: { property: string; unit?: string; kind: string; amount: number; day: string; note?: string; clientRef: string }) =>
  call("rn_add_cost", { p_property: i.property, p_unit: orNull(i.unit), p_kind: i.kind, p_amount: i.amount, p_day: i.day, p_note: orNull(i.note), p_client_ref: i.clientRef });
export const voidCost = (cost: string, reason: string) => call("rn_void_cost", { p_cost: cost, p_reason: reason });
