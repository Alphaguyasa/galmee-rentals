import { z } from "zod";
import { CHARGE_KINDS } from "@/lib/corrections";
import { COST_KINDS } from "@/lib/costs";
import { plainTyped } from "@/lib/galmee/typed-number";
import { typedFixed, typedUnitPrice } from "@/lib/meter";
import { typedPart } from "@/lib/split-bill";

/** Numbers as people type them: "1,250.50" and "12,5". */
const typed = <T extends z.ZodType>(number: T) => z.preprocess(plainTyped, number);

export const MIN_PASSWORD = 10;

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().max(128),
});

export const signupSchema = credentialsSchema.extend({
  password: z.string().min(MIN_PASSWORD).max(128),
});

// Ethiopian mobile/landline: 09xxxxxxxx, 07xxxxxxxx or +2519xxxxxxxx; spaces and dashes allowed.
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^(\+251|0)[1-9]\d{8}$/));

export const onboardingSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  fullName: z.string().trim().min(2).max(120),
  phone: phoneSchema,
});

export function formToObject(formData: FormData, keys: readonly string[]) {
  return Object.fromEntries(keys.map((k) => [k, formData.get(k) ?? ""]));
}

const uuid = z.string().uuid();
const money = typed(z.coerce.number().positive().max(100_000_000));
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || undefined);
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optionalPhone = z.union([z.literal(""), phoneSchema]).transform((v) => v || undefined);

export const uuidParam = uuid;
export const searchParam = z.string().trim().max(60);

export const PAY_METHODS = ["cash", "telebirr", "cbe_birr", "bank", "other"] as const;
export const UNIT_KINDS = ["room", "apartment", "house", "shop", "office"] as const;
export const LISTING_KINDS = ["room", "apartment", "house", "shop", "office", "land"] as const;
export const DEALS = ["rent", "sale"] as const;

export const propertySchema = z.object({ name: z.string().trim().min(2).max(120), address: optionalText(200) });

export const unitSchema = z.object({
  property: uuid,
  label: z.string().trim().min(1).max(40),
  kind: z.enum(UNIT_KINDS),
  rent: typed(z.coerce.number().min(0).max(100_000_000)),
});

export const propertyUpdateSchema = propertySchema.extend({ property: uuid });
export const unitUpdateSchema = unitSchema.omit({ property: true }).extend({ unit: uuid, active: z.enum(["true", "false"]) });
export const renterSchema = z.object({ lease: uuid, name: z.string().trim().min(2).max(120), phone: optionalPhone });

export const startLeaseSchema = z.object({
  unit: uuid,
  name: z.string().trim().min(2).max(120),
  phone: optionalPhone,
  start: day,
  rent: money,
  dueDay: z.coerce.number().int().min(1).max(30),
  deposit: z.union([z.literal(""), typed(z.coerce.number().min(0).max(100_000_000))]).transform((v) => (v === "" ? 0 : v)),
  clientRef: uuid,
});

const reason = z.string().trim().min(3).max(200);
export const cancelPaymentSchema = z.object({ payment: uuid, reason });
export const rentChangeSchema = z.object({ lease: uuid, rent: money, from: z.string().regex(/^\d{4}-([1-9]|1[0-2])$/) });
export const raiseSchema = z.object({ property: uuid, from: z.string().regex(/^\d{4}-([1-9]|1[0-2])$/) });
export const rentAmount = money;
/** A bill beside the rent; "other" has to say what it is for. The database checks the same. */
export const chargeSchema = z
  .object({ lease: uuid, kind: z.enum(CHARGE_KINDS), amount: money, due: day, note: optionalText(200), clientRef: uuid })
  .refine((c) => c.kind !== "other" || (c.note ?? "").length >= 2, { message: "charge_note", path: ["note"] });
/** One bill of a building; the parts come as `part-<lease>` and `part-own`. */
export const sharedBillSchema = z
  .object({ property: uuid, kind: z.enum(CHARGE_KINDS), amount: money, due: day, note: optionalText(200), clientRef: uuid })
  .refine((c) => c.kind !== "other" || (c.note ?? "").length >= 2, { message: "charge_note", path: ["note"] });
export const METER_KINDS = ["electricity", "water"] as const;
/** The readings come as `before-<lease>` and `now-<lease>`. */
export const meterSchema = z.object({
  property: uuid,
  kind: z.enum(METER_KINDS),
  price: z.string().transform((v) => typedUnitPrice(v) ?? Number.NaN).pipe(z.number().min(0).max(100_000)),
  fixed: z.string().transform((v) => typedFixed(v) ?? Number.NaN).pipe(z.number().min(0).max(1_000_000)),
  due: day,
  clientRef: uuid,
});
export const billPart = z.string().transform(typedPart).pipe(z.number().min(0).max(10_000));
/** What a property cost; "other" has to say what it was. The database checks the same. */
export const costSchema = z
  .object({ property: uuid, unit: z.union([z.literal(""), uuid]).transform((v) => v || undefined), kind: z.enum(COST_KINDS), amount: money, day, note: optionalText(200), clientRef: uuid })
  .refine((c) => c.kind !== "other" || (c.note ?? "").length >= 2, { message: "charge_note", path: ["note"] });
export const voidCostSchema = z.object({ cost: uuid, reason: z.string().trim().min(2).max(200) });
export const voidChargeSchema = z.object({ invoice: uuid, reason: z.string().trim().min(2).max(200) });

/** What is broken; the unticked box is not sent at all. */
export const repairSchema = z.object({ property: uuid, unit: z.union([z.literal(""), uuid]).optional().transform((v) => v || undefined), body: z.string().trim().min(3).max(500), urgent: z.string().optional().transform((v) => v === "on"), clientRef: uuid });
export const repairStatusSchema = z
  .object({
    report: uuid,
    status: z.enum(["open", "assigned", "fixed", "dismissed"]),
    note: optionalText(120),
    cost: z.union([z.literal(""), typed(z.coerce.number().min(0).max(100_000_000))]).optional().transform((v) => v || undefined),
  })
  .refine((r) => (r.status !== "assigned" && r.status !== "dismissed") || (r.note ?? "").length >= (r.status === "assigned" ? 1 : 3), { message: "reason_required", path: ["note"] });

export const leaseTermSchema = z.object({ lease: uuid, until: day });
export const endLeaseSchema = z.object({ lease: uuid, end: day });

/** One move of a renter's deposit; money kept needs the reason. The database checks the same. */
export const depositMoveSchema = z
  .object({ lease: uuid, kind: z.enum(["received", "returned", "kept"]), amount: money, day, note: optionalText(200), clientRef: uuid })
  .refine((m) => m.kind !== "kept" || (m.note ?? "").length >= 2, { message: "reason_required", path: ["note"] });
export const voidDepositSchema = z.object({ move: uuid, reason: z.string().trim().min(2).max(200) });

export const listingSchema = z.object({
  title: z.string().trim().min(2).max(120),
  deal: z.enum(DEALS),
  kind: z.enum(LISTING_KINDS),
  area: optionalText(80),
  bedrooms: z.union([z.literal(""), z.coerce.number().int().min(0).max(50)]).transform((v) => (v === "" ? undefined : v)),
  price: money,
  ownerName: optionalText(120),
  ownerPhone: optionalPhone,
});

export const clientRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: optionalPhone,
  deal: z.enum(DEALS),
  kind: z.union([z.literal(""), z.enum(LISTING_KINDS)]).transform((v) => v || undefined),
  area: optionalText(80),
  minBedrooms: z.union([z.literal(""), z.coerce.number().int().min(0).max(50)]).transform((v) => (v === "" ? undefined : v)),
  maxPrice: money,
});

export const closeSchema = z.object({ id: uuid });
