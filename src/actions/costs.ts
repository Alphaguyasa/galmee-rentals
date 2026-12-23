"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/actions/rentals";
import * as costs from "@/server/dal/costs";
import type { Result } from "@/server/dal/rentals";
import { getSession, getUserId } from "@/server/dal/session";
import { costSchema, formToObject, voidCostSchema } from "@/server/validation";

// Server Actions are public endpoints: every one checks the login and validates; the database checks business and role again.
async function isManager(): Promise<boolean> {
  if (!(await getUserId())) redirect("/login");
  return (await getSession()).profile.role !== "staff";
}

function answer(result: Result): ActionState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/rent", "layout");
  return { done: true };
}

export async function addCostAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await isManager())) return { error: "not_allowed" };
  const parsed = costSchema.safeParse(formToObject(formData, ["property", "unit", "kind", "amount", "day", "note", "clientRef"]));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { error: field === "amount" ? "bad_amount" : field === "note" ? "charge_note" : "form" };
  }
  return answer(await costs.addCost(parsed.data));
}

export async function voidCostAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await isManager())) return { error: "not_allowed" };
  const parsed = voidCostSchema.safeParse(formToObject(formData, ["cost", "reason"]));
  if (!parsed.success) return { error: "reason_required" };
  return answer(await costs.voidCost(parsed.data.cost, parsed.data.reason));
}
