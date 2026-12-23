"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { ActionState } from "@/actions/rentals";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/money";
import { shareRef } from "@/lib/shared-bill";
import { splitBill } from "@/lib/split-bill";
import * as corrections from "@/server/dal/corrections";
import { listUnits, type Result } from "@/server/dal/rentals";
import { getSession, getUserId } from "@/server/dal/session";
import { cancelPaymentSchema, chargeSchema, formToObject, rentChangeSchema, billPart, sharedBillSchema, voidChargeSchema } from "@/server/validation";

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

/** One bill of a building split over its renters. Sending the same form again bills only those still missing. */
export async function sharedBillAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await isManager())) return { error: "not_allowed" };
  const parsed = sharedBillSchema.safeParse(formToObject(formData, ["property", "kind", "amount", "due", "note", "clientRef"]));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { error: field === "amount" ? "bad_amount" : field === "note" ? "charge_note" : "form" };
  }
  const { property, amount, clientRef, ...bill } = parsed.data;
  // The renters are read again: the form may be older than a rental that ended or began.
  const renters = (await listUnits("", "all")).filter((u) => u.propertyId === property && u.leaseId);
  const parts: number[] = [];
  for (const key of [...renters.map((u) => u.leaseId), "own"]) {
    const part = billPart.safeParse(formData.get(`part-${key}`) ?? undefined);
    if (!part.success) return { error: "bill_parts" };
    parts.push(part.data);
  }
  const shares = splitBill(amount, parts);
  if (!shares) return { error: "bill_parts" };
  const [t, tErrors, locale] = await Promise.all([getTranslations("sharedBill"), getTranslations("errors"), getLocale() as Promise<Locale>]);
  const refused: string[] = [];
  let billed = 0;
  let sum = 0;
  for (const [i, u] of renters.entries()) {
    if (shares[i] <= 0) continue;
    const result = await corrections.addCharge({ ...bill, lease: u.leaseId!, amount: shares[i], clientRef: shareRef(clientRef, u.leaseId!) });
    if (result.ok) {
      billed++;
      sum += Math.round(shares[i] * 100);
    } else refused.push(`${u.tenantName}, ${u.label}: ${tErrors(result.error)}`);
  }
  revalidatePath("/", "layout");
  // Not "done" while a renter is missing: the form keeps its reference, so trying again adds only the missing ones.
  if (refused.length > 0) return { lines: [t("someMissing", { count: billed }), ...refused] };
  if (billed === 0) return { error: "bill_parts" };
  return { done: true, lines: [t("saved", { count: billed, amount: formatBirr(sum / 100, locale) })] };
}

export async function voidChargeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await isManager())) return { error: "not_allowed" };
  const parsed = voidChargeSchema.safeParse(formToObject(formData, ["invoice", "reason"]));
  if (!parsed.success) return { error: "reason_required" };
  return answer(await corrections.voidCharge(parsed.data.invoice, parsed.data.reason));
}
