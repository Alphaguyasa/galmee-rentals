"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BirrInput } from "@/components/galmee/birr-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { meterBill, typedFixed, typedReading, typedUnitPrice } from "@/lib/meter";
import { formatBirr } from "@/lib/money";
import { cn } from "@/lib/utils";

export type MeterRow = { lease: string; name: string; door: string; /** The reading of the last bill of this door. */ before: number | null };

/** Walk along the doors and type what each meter shows; a door left empty gets no bill. The server works it out again. */
export function MeterBills({ rows, price: lastPrice }: { rows: readonly MeterRow[]; price: string }) {
  const t = useTranslations("meter");
  const birr = useTranslations("common")("birr");
  const locale = useLocale() as Locale;
  const [price, setPrice] = useState(lastPrice);
  const [fixed, setFixed] = useState("");
  const [before, setBefore] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.lease, r.before === null ? "" : String(r.before)])));
  const [now, setNow] = useState<Record<string, string>>({});
  const unit = typedUnitPrice(price);
  const base = typedFixed(fixed);
  const bills = rows.map((r) => {
    const read = now[r.lease] ?? "";
    if (!read.trim()) return null;
    const from = typedReading(before[r.lease] ?? "");
    const to = typedReading(read);
    const bill = from === null || to === null || unit === null || base === null ? null : meterBill({ before: from, now: to, price: unit, fixed: base });
    return { back: from !== null && to !== null && to < from, bill };
  });
  const sum = bills.reduce((n, b) => n + Math.round((b?.bill?.amount ?? 0) * 100), 0) / 100;
  const count = bills.filter((b) => b?.bill).length;

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="grid content-end gap-2">
          <Label htmlFor="meter-price">{t("price")}</Label>
          <BirrInput id="meter-price" name="price" unitLabel={birr} required value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
        <div className="grid content-end gap-2">
          <Label htmlFor="meter-fixed">{t("fixed")}</Label>
          <BirrInput id="meter-fixed" name="fixed" unitLabel={birr} value={fixed} onChange={(e) => setFixed(e.target.value)} />
        </div>
      </div>
      <ul className="divide-y rounded-md border bg-card">
        {rows.map((r, i) => (
          <li key={r.lease} className="grid gap-2 p-3">
            <p className="font-semibold break-words">
              <span className="num">{r.door}</span> · {r.name}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1">
                <Label htmlFor={`before-${r.lease}`} className="text-sm font-normal text-muted-foreground">{t("before")}</Label>
                <Input id={`before-${r.lease}`} name={`before-${r.lease}`} inputMode="decimal" autoComplete="off" className="num h-12" value={before[r.lease]} onChange={(e) => setBefore({ ...before, [r.lease]: e.target.value })} />
              </div>
              <div className="grid gap-1">
                <Label htmlFor={`now-${r.lease}`} className="text-sm font-normal text-muted-foreground">{t("now")}</Label>
                <Input id={`now-${r.lease}`} name={`now-${r.lease}`} inputMode="decimal" autoComplete="off" className="num h-12" value={now[r.lease] ?? ""} onChange={(e) => setNow({ ...now, [r.lease]: e.target.value })} />
              </div>
            </div>
            {bills[i] ? (
              <p className={cn("num text-sm", bills[i].bill ? "font-semibold" : "text-destructive")} aria-live="polite">
                {bills[i].bill ? t("line", { used: bills[i].bill.used, amount: formatBirr(bills[i].bill.amount, locale) }) : t(bills[i].back ? "back" : "incomplete")}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="num font-semibold" aria-live="polite">{t("sum", { count, amount: formatBirr(sum, locale) })}</p>
    </div>
  );
}
