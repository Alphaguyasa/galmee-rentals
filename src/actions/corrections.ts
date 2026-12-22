"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/actions/rentals";
import * as corrections from "@/server/dal/corrections";
import type { Result } from "@/server/dal/rentals";
import { getSession, getUserId } from "@/server/dal/session";
import { cancelPaymentSchema, chargeSchema, formToObject, rentChangeSchema, voidChargeSchema } from "@/server/validation";

// Server Actions are public endpoints: every one checks the login and validates; the RPCs check business and role again.
async function isManager(): Promise<boolean> {
  if (!(await getUserId())) redirect("/login");
  return (await getSession()).profile.role !== "staff";
}

function answer(result: Result): ActionState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  return { done: true };
}

export async function cancelPaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await isManager())) return { error: "not_allowed" };
  const parsed = cancelPaymentSchema.safeParse(formToObject(formData, ["payment", "reason"]));
  if (!parsed.success) return { error: "reason_required" };
  return answer(await corrections.cancelPayment(parsed.data.payment, parsed.data.reason));
}

export async function changeRentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await isManager())) return { error: "not_allowed" };
  const parsed = rentChangeSchema.safeParse(formToObject(formData, ["lease", "rent", "from"]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "rent" ? "bad_amount" : "form" };
  const [year, month] = parsed.data.from.split("-").map(Number);
  return answer(await corrections.changeRent({ lease: parsed.data.lease, rent: parsed.data.rent, year, month }));
}

export async function addChargeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await isManager())) return { error: "not_allowed" };
  const parsed = chargeSchema.safeParse(formToObject(formData, ["lease", "kind", "amount", "due", "note", "clientRef"]));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { error: field === "amount" ? "bad_amount" : field === "note" ? "charge_note" : "form" };
  }
  return answer(await corrections.addCharge(parsed.data));
}

export async function voidChargeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await isManager())) return { error: "not_allowed" };
  const parsed = voidChargeSchema.safeParse(formToObject(formData, ["invoice", "reason"]));
  if (!parsed.success) return { error: "reason_required" };
  return answer(await corrections.voidCharge(parsed.data.invoice, parsed.data.reason));
}
