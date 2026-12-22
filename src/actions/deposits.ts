"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/actions/rentals";
import { moveDeposit, saveAutoReminders, voidDepositMove } from "@/server/dal/deposits";
import { getSession, getUserId } from "@/server/dal/session";
import { depositMoveSchema, formToObject, voidDepositSchema } from "@/server/validation";

/** Owners and managers; the database checks the same again. */
async function managerSession() {
  if (!(await getUserId())) redirect("/login");
  const session = await getSession();
  return session.profile.role === "staff" ? null : session;
}

export async function moveDepositAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await managerSession())) return { error: "not_allowed" };
  const parsed = depositMoveSchema.safeParse(formToObject(formData, ["lease", "kind", "amount", "day", "note", "clientRef"]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message === "reason_required" ? "reason_required" : parsed.error.issues[0]?.path[0] === "amount" ? "bad_amount" : "form" };
  const result = await moveDeposit(parsed.data);
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  return { done: true };
}

export async function voidDepositAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await managerSession())) return { error: "not_allowed" };
  const parsed = voidDepositSchema.safeParse(formToObject(formData, ["move", "reason"]));
  if (!parsed.success) return { error: "reason_required" };
  const result = await voidDepositMove(parsed.data.move, parsed.data.reason);
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  return { done: true };
}

export async function saveAutoRemindersAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await managerSession();
  if (!session) return { error: "not_allowed" };
  const result = await saveAutoReminders(session.tenant.id, formData.get("reminders") === "on");
  if (!result.ok) return { error: result.error };
  revalidatePath("/settings");
  return { done: true };
}
