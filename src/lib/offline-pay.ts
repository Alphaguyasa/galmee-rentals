import { z } from "zod";
import { PAY_METHODS } from "@/server/validation";
import { plainTyped } from "@/lib/galmee/typed-number";

/** Numbers as people type them: "1,250.50" and "12,5". */
const typed = <T extends z.ZodType>(number: T) => z.preprocess(plainTyped, number);

/** Calls that may wait on this phone for the network. `rn_record_payment` is idempotent on `p_client_ref`. */
export const QUEUEABLE_RPCS = ["rn_record_payment"] as const;
export type QueueableRpc = (typeof QUEUEABLE_RPCS)[number];

const payment = z.object({
  lease: z.string().uuid(),
  amount: typed(z.coerce.number().positive().max(100_000_000)),
  method: z.enum(PAY_METHODS),
  reference: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => (v ? v : undefined)),
  clientRef: z.string().uuid(),
});

/**
 * Turns the lease page's rent payment form into `rn_record_payment` arguments with the form's client_ref,
 * so a payment that reached the server but lost its answer is not written twice when its
 * queued copy replays. Null when the form is invalid.
 */
export function payRpcArgs(form: Record<string, unknown>): Record<string, unknown> | null {
  const p = payment.safeParse(form);
  if (!p.success) return null;
  return {
    p_lease: p.data.lease,
    p_amount: p.data.amount,
    p_method: p.data.method,
    p_reference: p.data.reference,
    p_client_ref: p.data.clientRef,
  };
}

/** The amount of a queued payment, for its line in the waiting list. */
export function queuedAmount(args: Record<string, unknown>): number {
  const n = Number(args.p_amount);
  return Number.isFinite(n) ? n : 0;
}
