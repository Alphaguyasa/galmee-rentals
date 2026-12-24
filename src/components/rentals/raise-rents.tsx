"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { selectClass } from "@/components/rentals/fields";
import { BirrInput } from "@/components/galmee/birr-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Locale } from "@/i18n/config";
import { typedNumber } from "@/lib/galmee/typed-number";
import { formatBirr } from "@/lib/money";
import { raisedRent, ROUND_TO } from "@/lib/raise-rents";

export type RaiseRow = { lease: string; name: string; door: string; rent: number; /** A change agreed earlier that has not started. */ planned: string | null };

/** One rule for the building, and every rent can still be set by hand. Whoever keeps the old rent is not touched. */
export function RaiseRents({ rows }: { rows: readonly RaiseRow[] }) {
  const t = useTranslations("raise");
  const birr = useTranslations("common")("birr");
  const locale = useLocale() as Locale;
  const [way, setWay] = useState<"percent" | "birr">("percent");
  const [more, setMore] = useState("");
  const [round, setRound] = useState(50);
  const [own, setOwn] = useState<Record<string, string>>({});
  const rule = { way, more: typedNumber(more) ?? 0, round };
  const next = (r: RaiseRow) => own[r.lease] ?? String(raisedRent(r.rent, rule));
  const sum = (list: number[]) => list.reduce((a, b) => a + Math.round(b * 100), 0) / 100;
  // A new rule starts over: what was set by hand belonged to the old one.
  const rerule = (change: () => void) => {
    change();
    setOwn({});
  };

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="raise-more">{t("more")}</Label>
          <Input id="raise-more" inputMode="decimal" autoComplete="off" className="num h-12" value={more} onChange={(e) => rerule(() => setMore(e.target.value))} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="raise-way">{t("way")}</Label>
          <select id="raise-way" value={way} onChange={(e) => rerule(() => setWay(e.target.value as "percent" | "birr"))} className={selectClass}>
            <option value="percent">{t("percent")}</option>
            <option value="birr">{t("birr")}</option>
          </select>
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="raise-round">{t("round")}</Label>
        <select id="raise-round" value={round} onChange={(e) => rerule(() => setRound(Number(e.target.value)))} className={selectClass}>
          {ROUND_TO.map((n) => <option key={n} value={n}>{t("roundTo", { n })}</option>)}
        </select>
      </div>
      <ul className="divide-y rounded-md border bg-card">
        {rows.map((r) => (
          <li key={r.lease} className="grid gap-2 p-3">
            <label htmlFor={`rent-${r.lease}`} className="min-w-0">
              <span className="block font-semibold break-words">{r.name}</span>
              <span className="num block text-sm text-muted-foreground">{r.door} · {t("now", { amount: formatBirr(r.rent, locale) })}</span>
              {r.planned ? <span className="num block text-sm font-semibold text-owed">{r.planned}</span> : null}
            </label>
            <BirrInput id={`rent-${r.lease}`} name={`rent-${r.lease}`} unitLabel={birr} required value={next(r)} onChange={(e) => setOwn({ ...own, [r.lease]: e.target.value })} />
          </li>
        ))}
      </ul>
      <p className="num font-semibold" aria-live="polite">{t("sum", { before: formatBirr(sum(rows.map((r) => r.rent)), locale), after: formatBirr(sum(rows.map((r) => typedNumber(next(r)) ?? 0)), locale) })}</p>
    </div>
  );
}
