"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/actions/rentals";
import type { Result } from "@/server/dal/rentals";
import { logRepair, setRepairStatus } from "@/server/dal/repairs";
import { getUserId } from "@/server/dal/session";
import { formToObject, repairSchema, repairStatusSchema } from "@/server/validation";

// Everybody in the business may write a repair down and move it on; a cost is refused by the database unless an owner or manager adds it.
function answer(result: Result): ActionState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  return { done: true };
}

export async function logRepairAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getUserId())) redirect("/login");
  const parsed = repairSchema.safeParse(formToObject(formData, ["property", "unit", "body", "urgent", "clientRef"]));
  if (!parsed.success) return { error: "form" };
  return answer(await logRepair(parsed.data));
}

export async function repairStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getUserId())) redirect("/login");
  const parsed = repairStatusSchema.safeParse(formToObject(formData, ["report", "status", "note", "cost"]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "cost" ? "bad_amount" : parsed.error.issues[0]?.path[0] === "note" ? "reason_required" : "form" };
  return answer(await setRepairStatus(parsed.data));
}
