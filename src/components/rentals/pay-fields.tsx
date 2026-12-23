"use client";

import { typedNumber } from "@/lib/galmee/typed-number";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { selectClass } from "@/components/rentals/fields";
import { BirrInput } from "@/components/galmee/birr-input";
import { CashGiven } from "@/components/galmee/cash-given";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/money";
import type { RentAmount } from "@/lib/rent-amounts";

/** The rent a renter hands over: the usual amounts in one tap, and the change to give back for cash. */
export function PayFields({ start, amounts, methods }: { start: string; amounts: RentAmount[]; methods: { value: string; label: string }[] }) {
  const t = useTranslations("lease");
  const tCommon = useTranslations("common");
  const locale = useLocale() as Locale;
  const [text, setText] = useState(start);
  const [method, setMethod] = useState("cash");
  const box = useRef<HTMLDivElement>(null);
  const birr = (n: number) => formatBirr(n, locale);

  // The form empties itself after a recorded payment; what is kept here must follow.
  useEffect(() => {
    const form = box.current?.closest("form");
    const empty = () => {
      setText("");
      setMethod("cash");
    };
    form?.addEventListener("reset", empty);
    return () => form?.removeEventListener("reset", empty);
  }, []);

  const amount = typedNumber(text) ?? 0;
  return (
    <div ref={box} className="grid gap-3">
      <div className="grid gap-2">
        <Label htmlFor="amount">{t("amount")}</Label>
        <BirrInput id="amount" name="amount" required unitLabel={tCommon("birr")} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          {amounts.map((a) => (
            <Button
              key={`${a.kind}${a.months}`}
              type="button"
              variant="outline"
              aria-pressed={amount === a.amount}
              className="h-auto min-h-11 whitespace-normal aria-pressed:border-primary aria-pressed:bg-accent"
              onClick={() => setText(String(a.amount))}
            >
              {t(`quick.${a.kind}`, { count: a.months, amount: birr(a.amount) })}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="method">{t("method")}</Label>
        <select id="method" name="method" value={method} onChange={(e) => setMethod(e.target.value)} className={selectClass}>
          {methods.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      {method === "cash" && amount > 0 ? <CashGiven key={amount} total={amount} lang={locale} birr={birr} /> : null}
      <div className="grid gap-2">
        <Label htmlFor="reference">{t("reference")}</Label>
        <Input id="reference" name="reference" maxLength={80} autoComplete="off" />
      </div>
    </div>
  );
}
