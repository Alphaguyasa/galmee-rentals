"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { addisDay } from "@/lib/addis-time";
import { doorLabels } from "@/lib/door-labels";
import * as rentals from "@/server/dal/rentals";
import { getSession, getUserId } from "@/server/dal/session";
import { clientRequestSchema, closeSchema, endLeaseSchema, formToObject, listingSchema, propertySchema, propertyUpdateSchema, renterSchema, startLeaseSchema, unitSchema, unitUpdateSchema } from "@/server/validation";

/** `error` is a key in the `errors` message namespace. */
export type ActionState = { error?: string; /** The name an error speaks of. */ who?: string; done?: boolean; /** Said in place of the usual "done" note, one line each. */ lines?: string[] } | undefined;

// Server Actions are public endpoints: every one checks the login and validates; RLS and the RPCs re-check tenant and role.
async function requireLogin() {
  if (!(await getUserId())) redirect("/login");
}

async function requireManager(): Promise<ActionState | null> {
  const { profile } = await getSession();
  return profile.role === "staff" ? { error: "not_allowed" } : null;
}

function refreshAll() {
  revalidatePath("/", "layout");
}

export async function addPropertyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = propertySchema.safeParse(formToObject(formData, ["name", "address"]));
  if (!parsed.success) return { error: "form" };
  const result = await rentals.addProperty(parsed.data);
  if (!result.ok) return { error: result.error };
  refreshAll();
  return { done: true };
}

export async function addUnitAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = unitSchema.extend({ label: z.string().max(400) }).safeParse(formToObject(formData, ["property", "label", "kind", "rent"]));
  const labels = parsed.success ? doorLabels(parsed.data.label) : null;
  if (!parsed.success || !labels) return { error: "form" };
  const result = await rentals.addUnits({ property: parsed.data.property, labels, kind: parsed.data.kind, rent: parsed.data.rent });
  if (!result.ok) return { error: result.error };
  refreshAll();
  return { done: true };
}

export async function updatePropertyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = propertyUpdateSchema.safeParse(formToObject(formData, ["property", "name", "address"]));
  if (!parsed.success) return { error: "form" };
  const result = await rentals.updateProperty(parsed.data);
  if (!result.ok) return { error: result.error };
  refreshAll();
  return { done: true };
}

export async function updateUnitAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = unitUpdateSchema.safeParse(formToObject(formData, ["unit", "label", "kind", "rent", "active"]));
  if (!parsed.success) return { error: "form" };
  const result = await rentals.updateUnit({ ...parsed.data, active: parsed.data.active === "true" });
  if (!result.ok) return { error: result.error };
  refreshAll();
  return { done: true };
}

export async function updateRenterAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = renterSchema.safeParse(formToObject(formData, ["lease", "name", "phone"]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "phone" ? "phone" : "form" };
  const result = await rentals.updateRenter(parsed.data.lease, parsed.data);
  if (!result.ok) return { error: result.error };
  refreshAll();
  return { done: true };
}

export async function startLeaseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = startLeaseSchema.safeParse(formToObject(formData, ["unit", "name", "phone", "start", "rent", "dueDay", "deposit", "clientRef"]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "phone" ? "phone" : "form" };
  const result = await rentals.startLease(parsed.data);
  if (!result.ok) return { error: result.error, who: "who" in result ? result.who : undefined };
  refreshAll();
  redirect(`/leases/${result.data}`);
}

export async function endLeaseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = endLeaseSchema.safeParse(formToObject(formData, ["lease", "end"]));
  if (!parsed.success) return { error: "form" };
  // Ending stops the bills at once: with a day to come, the months until then would never be billed.
  if (parsed.data.end > addisDay()) return { error: "end_later" };
  const result = await rentals.endLease(parsed.data);
  if (!result.ok) return { error: result.error };
  refreshAll();
  return { done: true };
}

export async function generateInvoicesAction(): Promise<ActionState> {
  await requireLogin();
  const result = await rentals.generateInvoices();
  if (!result.ok) return { error: result.error };
  refreshAll();
  return { done: true };
}

export async function queueRemindersAction(): Promise<ActionState> {
  await requireLogin();
  const denied = await requireManager();
  if (denied) return denied;
  const result = await rentals.queueReminders();
  if (!result.ok) return { error: result.error };
  return { done: true };
}

const LISTING_FIELDS = ["title", "deal", "kind", "area", "bedrooms", "price", "ownerName", "ownerPhone"];
const REQUEST_FIELDS = ["name", "phone", "deal", "kind", "area", "minBedrooms", "maxPrice"];

function brokerAnswer(result: rentals.Result): ActionState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/broker");
  return { done: true };
}

export async function addListingAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const parsed = listingSchema.safeParse(formToObject(formData, LISTING_FIELDS));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "ownerPhone" ? "phone" : "form" };
  return brokerAnswer(await rentals.addListing(parsed.data));
}

export async function updateListingAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = listingSchema.extend(closeSchema.shape).safeParse(formToObject(formData, ["id", ...LISTING_FIELDS]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "ownerPhone" ? "phone" : "form" };
  const { id, ...listing } = parsed.data;
  return brokerAnswer(await rentals.updateListing(id, listing));
}

export async function addClientRequestAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const parsed = clientRequestSchema.safeParse(formToObject(formData, REQUEST_FIELDS));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "phone" ? "phone" : "form" };
  return brokerAnswer(await rentals.addClientRequest(parsed.data));
}

export async function updateClientRequestAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = clientRequestSchema.extend(closeSchema.shape).safeParse(formToObject(formData, ["id", ...REQUEST_FIELDS]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "phone" ? "phone" : "form" };
  const { id, ...request } = parsed.data;
  return brokerAnswer(await rentals.updateClientRequest(id, request));
}

async function setOpen(formData: FormData, open: boolean, write: (id: string, open: boolean) => Promise<rentals.Result>): Promise<ActionState> {
  await requireLogin();
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = closeSchema.safeParse(formToObject(formData, ["id"]));
  if (!parsed.success) return { error: "form" };
  return brokerAnswer(await write(parsed.data.id, open));
}

export async function closeListingAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return setOpen(formData, false, rentals.setListingOpen);
}
export async function reopenListingAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return setOpen(formData, true, rentals.setListingOpen);
}
export async function closeRequestAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return setOpen(formData, false, rentals.setClientRequestOpen);
}
export async function reopenRequestAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return setOpen(formData, true, rentals.setClientRequestOpen);
}

export async function alertSeekersAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireLogin();
  const denied = await requireManager();
  if (denied) return denied;
  const parsed = closeSchema.safeParse(formToObject(formData, ["id"]));
  if (!parsed.success) return { error: "form" };
  const result = await rentals.alertSeekers(parsed.data.id);
  if (!result.ok) return { error: result.error };
  revalidatePath(`/units/${parsed.data.id}`);
  return { done: true };
}

export async function loadDemoDataAction(): Promise<ActionState> {
  await requireLogin();
  const result = await rentals.loadDemoData();
  if (!result.ok) return { error: result.error };
  refreshAll();
  return { done: true };
}
