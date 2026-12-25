const KNOWN = [
  "name_required", "bad_date", "bad_due_day", "bad_amount", "overpayment", "unit_not_found", "unit_occupied",
  "lease_not_found", "lease_not_active", "not_allowed", "not_demo_tenant", "already_loaded",
  "bad_kind", "property_not_found", "cost_not_found", "reason_required", "more_than_held", "move_not_found", "already_voided",
  "bad_month", "month_paid", "charge_not_found", "charge_paid", "payment_not_found",
  "report_not_found", "report_closed",
] as const;

export type RentalErrorKey = (typeof KNOWN)[number] | "generic" | "locked" | "name_taken" | "phone_taken" | "phone_of_other" | "end_later" | "door_rented" | "nothing_changed" | "meter_wrong" | "meter_empty";

/** Turns a database error message into a translation key; anything unknown stays generic. */
export function rentalErrorKey(message: string | undefined): RentalErrorKey {
  // The business may not record right now: the subscription is not paid, or Galmee holds the account.
  if (/^(locked|paused)$/.test(message?.trim() ?? "")) return "locked";
  return KNOWN.find((code) => message?.includes(code)) ?? "generic";
}
