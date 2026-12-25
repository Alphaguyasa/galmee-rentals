import "server-only";
import { rentalErrorKey } from "@/lib/rental-errors";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "./rentals";
import { getSession } from "./session";

/**
 * Until when a contract was agreed (`rn_lease_terms`).
 */
type Failure = { message: string; code?: string } | null;
type Row = { lease_id: string; until: string };
/** SQL null: the generated argument types do not know that these may be empty. */
const SQL_NULL = null as unknown as string;
const MAX = 1000;

function rows({ data, error }: { data: Row[] | null; error: Failure }): Row[] | null {
  if (error?.code === "PGRST205" || error?.code === "42P01") return null;
  if (error) throw new Error("load lease terms");
  return data ?? [];
}

/** The last day agreed on: `known` is false when the database cannot keep one yet. */
export async function getLeaseTerm(lease: string): Promise<{ known: boolean; until: string | null }> {
  await getSession();
  const client = await createClient();
  const found = rows(await client.from("rn_lease_terms").select("lease_id, until").eq("lease_id", lease).limit(1));
  return { known: found !== null, until: found?.[0]?.until ?? null };
}

/** Contracts whose last day is not after `day`, the soonest first; also those already over. */
export async function listTermsUntil(day: string): Promise<Map<string, string>> {
  await getSession();
  const client = await createClient();
  const found = rows(await client.from("rn_lease_terms").select("lease_id, until").lte("until", day).order("until").order("lease_id").limit(MAX));
  return new Map((found ?? []).map((r) => [r.lease_id, r.until]));
}

export async function setLeaseTerm(lease: string, until: string | null): Promise<Result> {
  const client = await createClient();
  const { error } = await client.rpc("rn_set_lease_term", { p_lease: lease, p_until: until ?? SQL_NULL });
  return error ? { ok: false, error: rentalErrorKey(error.message) } : { ok: true, data: undefined };
}
