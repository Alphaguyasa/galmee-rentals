"use server";

import { revalidatePath } from "next/cache";
import { shiftDay } from "@/lib/galmee/eth-calendar";
import { addisDay } from "@/lib/addis-time";
import { importPayloadSchema, nameKey, type ImportRow } from "@/lib/rental-import";
import { importRentals, type ImportCounts } from "@/server/dal/rental-import";
import { getSession } from "@/server/dal/session";

export type ImportResult = ({ ok: true } & ImportCounts) | { ok: false; error: "errorRole" | "errorInvalid" | "errorSave" };

/** Owner or manager: adds the checked rows of an imported rent book. The rows are checked again here. */
export async function importRentalsAction(rows: ImportRow[]): Promise<ImportResult> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { ok: false, error: "errorRole" };
  const parsed = importPayloadSchema.safeParse(rows);
  if (!parsed.success) return { ok: false, error: "errorInvalid" };
  const today = addisDay();
  const doors = new Set(parsed.data.map((r) => `${nameKey(r.property)}|${nameKey(r.door)}`));
  const badDay = parsed.data.some((r) => r.renter && (r.renter.start < shiftDay(today, -730) || r.renter.start > shiftDay(today, 90)));
  if (badDay || doors.size !== parsed.data.length) return { ok: false, error: "errorInvalid" };
  try {
    const counts = await importRentals(parsed.data);
    revalidatePath("/", "layout");
    return { ok: true, ...counts };
  } catch {
    // Doors saved before the failure stay; sending the file again adds only what is missing.
    revalidatePath("/", "layout");
    return { ok: false, error: "errorSave" };
  }
}
