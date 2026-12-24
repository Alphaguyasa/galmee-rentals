"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { ActionState } from "@/actions/rentals";
import type { Locale } from "@/i18n/config";
import { meterBill, meterNote, typedReading } from "@/lib/meter";
import { formatBirr } from "@/lib/money";
import { shareRef } from "@/lib/shared-bill";
import { splitBill } from "@/lib/split-bill";
import * as corrections from "@/server/dal/corrections";
import { setLeaseTerm } from "@/server/dal/lease-terms";
import { listRentedDoors, listUnits, type RentedDoor, type Result } from "@/server/dal/rentals";
import { getSession, getUserId } from "@/server/dal/session";
import { cancelPaymentSchema, chargeSchema, formToObject, leaseTermSchema, meterSchema, raiseSchema, rentAmount, rentChangeSchema, billPart, sharedBillSchema, voidChargeSchema } from "@/server/validation";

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

/** A new rent for the renters of a building. The same change sent again changes nothing, so trying once more is safe. */
export async function raiseRentsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await isManager())) return { error: "not_allowed" };
  const parsed = raiseSchema.safeParse(formToObject(formData, ["property", "from"]));
  if (!parsed.success) return { error: "form" };
  const [year, month] = parsed.data.from.split("-").map(Number);
  // The renters are read again: the form may be older than a rental that ended or began.
  const wanted: { door: RentedDoor; rent: number }[] = [];
  for (const door of (await listRentedDoors()).filter((d) => d.propertyId === parsed.data.property)) {
    const typed = formData.get(`rent-${door.leaseId}`);
    if (typed === null) continue;
    const rent = rentAmount.safeParse(typed);
    if (!rent.success) return { error: "bad_amount" };
    if (rent.data !== door.rent) wanted.push({ door, rent: rent.data });
  }
  if (wanted.length === 0) return { error: "nothing_changed" };
  const [t, tErrors] = await Promise.all([getTranslations("raise"), getTranslations("errors")]);
  const refused: string[] = [];
  for (const { door, rent } of wanted) {
    const result = await corrections.changeRent({ lease: door.leaseId, rent, year, month });
    if (!result.ok) refused.push(`${door.tenantName}, ${door.label}: ${tErrors(result.error)}`);
  }
  revalidatePath("/", "layout");
  const saved = t("saved", { count: wanted.length - refused.length });
  return refused.length > 0 ? { lines: [saved, ...refused] } : { done: true, lines: [saved] };
}

/** Until when the contract was agreed. */
export async function setLeaseTermAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await isManager())) return { error: "not_allowed" };
  const parsed = leaseTermSchema.safeParse(formToObject(formData, ["lease", "until"]));
  if (!parsed.success) return { error: "bad_date" };
  return answer(await setLeaseTerm(parsed.data.lease, parsed.data.until));
}

export async function clearLeaseTermAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await isManager())) return { error: "not_allowed" };
  const parsed = leaseTermSchema.pick({ lease: true }).safeParse(formToObject(formData, ["lease"]));
  if (!parsed.success) return { error: "form" };
  return answer(await setLeaseTerm(parsed.data.lease, null));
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

/** A bill for every door whose meter was read. Sending the same form again bills only those still missing. */
export async function meterBillsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await isManager())) return { error: "not_allowed" };
  const parsed = meterSchema.safeParse(formToObject(formData, ["property", "kind", "price", "fixed", "due", "clientRef"]));
  if (!parsed.success) return { error: ["price", "fixed"].includes(String(parsed.error.issues[0]?.path[0])) ? "bad_amount" : "form" };
  const { property, kind, price, fixed, due, clientRef } = parsed.data;
  const text = (key: string) => String(formData.get(key) ?? "");
  const bills: { door: RentedDoor; amount: number; note: string }[] = [];
  for (const door of (await listRentedDoors()).filter((d) => d.propertyId === property)) {
    if (!text(`now-${door.leaseId}`).trim()) continue;
    const before = typedReading(text(`before-${door.leaseId}`));
    const now = typedReading(text(`now-${door.leaseId}`));
    const bill = before === null || now === null ? null : meterBill({ before, now, price, fixed });
    // Nothing is billed while one door is wrong: half a building billed is harder to put right.
    if (before === null || now === null || !bill) return { error: "meter_wrong" };
    bills.push({ door, amount: bill.amount, note: meterNote({ before, now, price, fixed }) });
  }
  if (bills.length === 0) return { error: "meter_empty" };
  const [t, tErrors, locale] = await Promise.all([getTranslations("sharedBill"), getTranslations("errors"), getLocale() as Promise<Locale>]);
  const refused: string[] = [];
  let sum = 0;
  for (const { door, amount, note } of bills) {
    const result = await corrections.addCharge({ lease: door.leaseId, kind, amount, due, note, clientRef: shareRef(clientRef, door.leaseId) });
    if (result.ok) sum += Math.round(amount * 100);
    else refused.push(`${door.tenantName}, ${door.label}: ${tErrors(result.error)}`);
  }
  // Not refreshed while a door is missing: the page would start again with the new readings of the others.
  if (refused.length > 0) return { lines: [t("someMissing", { count: bills.length - refused.length }), ...refused] };
  revalidatePath("/", "layout");
  return { done: true, lines: [t("saved", { count: bills.length, amount: formatBirr(sum / 100, locale) })] };
}

export async function voidChargeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await isManager())) return { error: "not_allowed" };
  const parsed = voidChargeSchema.safeParse(formToObject(formData, ["invoice", "reason"]));
  if (!parsed.success) return { error: "reason_required" };
  return answer(await corrections.voidCharge(parsed.data.invoice, parsed.data.reason));
}
