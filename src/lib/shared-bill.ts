import { createHash } from "node:crypto";

/** One steady reference per renter of a shared bill, so sending the same form again bills nobody twice. */
export function shareRef(formRef: string, lease: string): string {
  const h = createHash("sha256").update(`${formRef}:${lease}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
