"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { getOffline } from "@/lib/offline";
import { payRpcArgs } from "@/lib/offline-pay";
import { rentalErrorKey } from "@/lib/rental-errors";

type Note = { kind: "error"; key: string } | { kind: "queued" } | null;

/**
 * Rent payment on the lease page. Sends straight to the server and opens the receipt when
 * the network is there; otherwise the payment waits on this phone (same client_ref, so it is
 * never recorded twice) and the sync chip sends it when the network is back.
 */
export function PayForm({ lease, submitLabel, children }: { lease: string; submitLabel: string; children: React.ReactNode }) {
  const t = useTranslations("errors");
  const tSync = useTranslations("sync");
  const router = useRouter();
  const [note, setNote] = useState<Note>(null);
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const args = payRpcArgs({ ...Object.fromEntries(new FormData(form)), lease, clientRef });
    if (!args) return setNote({ kind: "error", key: "form" });
    startTransition(async () => {
      try {
        const res = await getOffline().engine.callOrQueue("rn_record_payment", args);
        if (res.status === "rejected") return setNote({ kind: "error", key: rentalErrorKey(res.error.message) });
        setClientRef(crypto.randomUUID());
        form.reset();
        if (res.status === "queued") return setNote({ kind: "queued" });
        setNote(null);
        // Straight to the receipt, so it can be printed or shown to the tenant.
        router.push(typeof res.data === "string" ? `/receipts/${res.data}` : `/leases/${lease}`);
        router.refresh();
      } catch {
        setNote({ kind: "error", key: "generic" });
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      {children}
      {note?.kind === "error" ? (
        <p role="alert" className="text-sm text-destructive">
          {t(note.key)}
        </p>
      ) : null}
      {note?.kind === "queued" ? (
        <p role="status" className="text-sm font-medium">
          {tSync("queued")}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {submitLabel}
      </Button>
    </form>
  );
}
