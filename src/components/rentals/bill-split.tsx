"use client";

import { typedNumber } from "@/lib/galmee/typed-number";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BirrInput } from "@/components/galmee/birr-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/money";
import { splitBill } from "@/lib/split-bill";

export type BillRenter = { lease: string; name: string; door: string };

const part = (typed: string | undefined) => {
  const n = Number((typed ?? "1").trim() || 0);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

/** The whole amount and the parts of each renter, with what each will owe before anything is saved. The server splits again. */
export function BillSplit({ renters }: { renters: readonly BillRenter[] }) {
  const t = useTranslations("sharedBill");
  const tCommon = useTranslations("common");
  const locale = useLocale() as Locale;
  const [amount, setAmount] = useState("");
  const [parts, setParts] = useState<Record<string, string>>({});
  const [own, setOwn] = useState("0");
  const shares = splitBill(typedNumber(amount) ?? 0, [...renters.map((r) => part(parts[r.lease])), part(own)]);
  const share = (i: number) => (shares ? formatBirr(shares[i], locale) : "–");
  const field = "num h-12 w-20 text-center";

  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="shared-amount">{t("amount")}</Label>
        <BirrInput id="shared-amount" name="amount" unitLabel={tCommon("birr")} required value={amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <div className="grid gap-1">
        <p className="font-semibold">{t("parts")}</p>
        <p className="text-sm text-muted-foreground">{t("partsHint")}</p>
      </div>
      <ul className="divide-y rounded-md border bg-card">
        {renters.map((r, i) => (
          <li key={r.lease} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 p-3">
            <label htmlFor={`part-${r.lease}`} className="min-w-0">
              <span className="block font-semibold break-words">{r.name}</span>
              <span className="num block text-sm text-muted-foreground">{r.door} · <b className="text-foreground">{share(i)}</b></span>
            </label>
            <Input id={`part-${r.lease}`} name={`part-${r.lease}`} inputMode="decimal" autoComplete="off" value={parts[r.lease] ?? "1"} onChange={(e) => setParts({ ...parts, [r.lease]: e.target.value })} className={field} />
          </li>
        ))}
        <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 p-3">
          <label htmlFor="part-own" className="min-w-0">
            <span className="block font-semibold">{t("own")}</span>
            <span className="num block text-sm text-muted-foreground">{t("ownHint")} · <b className="text-foreground">{share(renters.length)}</b></span>
          </label>
          <Input id="part-own" name="part-own" inputMode="decimal" autoComplete="off" value={own} onChange={(e) => setOwn(e.target.value)} className={field} />
        </li>
      </ul>
    </div>
  );
}
