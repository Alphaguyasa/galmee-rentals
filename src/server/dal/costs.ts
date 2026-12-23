import "server-only";
import { COST_KINDS, type Cost } from "@/lib/costs";
import { readPages } from "@/lib/read-pages";
import { rentalErrorKey } from "@/lib/rental-errors";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "./rentals";

/**
 * What a property costs (`rn_costs`, owner and managers). Newer than the generated types; a database without it answers
 * with an error: then there are no costs and no screen offers them.
 */
type Row = { id: string; property_id: string; unit_id: string | null; kind: string; amount: number | string; spent_on: string; note: string | null; created_by_name: string | null; void_reason: string | null };
type Answer<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
type Ordered = { order(column: string, o?: { ascending: boolean }): Ordered; range(a: number, b: number): Answer<Row[]> };
type Db = {
  from(table: "rn_costs"): { select(columns: string): { gte(c: string, v: string): { lte(c: string, v: string): Ordered } } };
  rpc(fn: "rn_add_cost" | "rn_void_cost", args: Record<string, unknown>): Answer<unknown>;
};
const db = async () => (await createClient()) as unknown as Db;

/** Every cost with its day in the period, newest first, cancelled ones too; null when this database has no costs. */
export async function listCosts(from: string, to: string): Promise<Cost[] | null> {
  const supabase = await db();
  try {
    const { rows } = await readPages(
      (a, b) =>
        supabase.from("rn_costs").select("id, property_id, unit_id, kind, amount, spent_on, note, created_by_name, void_reason").gte("spent_on", from).lte("spent_on", to)
          .order("spent_on", { ascending: false }).order("id").range(a, b),
      20_000,
    );
    return rows.map((r) => ({
      id: r.id, propertyId: r.property_id, unitId: r.unit_id, kind: COST_KINDS.find((k) => k === r.kind) ?? "other", amount: Number(r.amount), day: r.spent_on, note: r.note, by: r.created_by_name, voidReason: r.void_reason,
    }));
  } catch {
    return null;
  }
}

async function call(fn: "rn_add_cost" | "rn_void_cost", args: Record<string, unknown>): Promise<Result> {
  const { error } = await (await db()).rpc(fn, args);
  return error ? { ok: false, error: rentalErrorKey(error.message) } : { ok: true, data: undefined };
}

export const addCost = (i: { property: string; unit?: string; kind: string; amount: number; day: string; note?: string; clientRef: string }) =>
  call("rn_add_cost", { p_property: i.property, p_unit: i.unit ?? null, p_kind: i.kind, p_amount: i.amount, p_day: i.day, p_note: i.note ?? null, p_client_ref: i.clientRef });
export const voidCost = (cost: string, reason: string) => call("rn_void_cost", { p_cost: cost, p_reason: reason });
