import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { addCostAction, voidCostAction } from "@/actions/costs";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import { ActionForm } from "@/components/rentals/action-form";
import { BirrField } from "@/components/rentals/birr-field";
import { CostPlace } from "@/components/rentals/cost-place";
import { Field } from "@/components/rentals/field";
import { DateField, SelectField } from "@/components/rentals/fields";
import { ReasonForm } from "@/components/rentals/reason-form";
import type { Locale } from "@/i18n/config";
import { addisDay } from "@/lib/addis-time";
import { COST_KINDS, COST_VOID_REASONS, costsByProperty, monthDays } from "@/lib/costs";
import { ETHIOPIAN_MONTHS, formatEthiopianDate, parseGregorian, toEthiopian } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { parseEthMonth } from "@/lib/report-month";
import { cn } from "@/lib/utils";
import { listCosts } from "@/server/dal/costs";
import { listDoors, listProperties } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";

/** What the properties cost in one Ethiopian month: repairs, taxes, wages. Owner and managers. */
export default async function CostsPage({ searchParams }: { searchParams: Promise<{ y?: string; m?: string }> }) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/rent");
  const { y, m } = await searchParams;
  const today = addisDay();
  const now = toEthiopian(parseGregorian(today));
  const current = { year: now.year, month: Math.min(now.month, 12) };
  const { year, month } = parseEthMonth(y, m, current);
  const { from, to } = monthDays(year, month);
  const [costs, t, tFix, tRent, locale, properties, doors] = await Promise.all([
    listCosts(from, to), getTranslations("costs"), getTranslations("corrections"), getTranslations("rent"), getLocale() as Promise<Locale>, listProperties(), listDoors(),
  ]);
  if (!costs) notFound();
  const { total } = costsByProperty(costs);
  const names = new Map(properties.map((p) => [p.id, p.name]));
  const labels = new Map(doors.map((d) => [d.id, d.label]));
  const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  const atCurrent = year === current.year && month === current.month;
  const monthName = (mm: number) => ETHIOPIAN_MONTHS[locale][mm - 1];
  const chip = "flex h-11 items-center rounded-md bg-secondary px-3";

  return (
    <div className="grid max-w-xl gap-4">
      <div className="grid gap-1">
        <Link href={`/rent?y=${year}&m=${month}`} className="inline-flex min-h-11 w-fit items-center text-sm font-semibold underline underline-offset-4">{tRent("back")}</Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
      </div>
      <nav aria-label={tRent("monthNav")} className="flex items-center justify-between gap-2 text-sm">
        <Link href={`/rent/costs?y=${prev.year}&m=${prev.month}`} className={chip}>{monthName(prev.month)}</Link>
        {atCurrent ? <span /> : <Link href={`/rent/costs?y=${next.year}&m=${next.month}`} className={chip}>{monthName(next.month)}</Link>}
      </nav>
      <MoneySummaryCard size="md" label={`${monthName(month)} ${year}`} figure={formatBirr(total, locale)} />

      {properties.length > 0 ? (
        <details className="rounded-md border bg-card p-3" open={costs.length === 0}>
          <summary className="cursor-pointer font-semibold">{t("add")}</summary>
          <ActionForm clearOnDone action={addCostAction} submitLabel={t("save")} doneLabel={tFix("saved")} className="mt-3 grid gap-3">
            <CostPlace places={properties.map((p) => ({ id: p.id, name: p.name, doors: doors.filter((d) => d.active && d.propertyId === p.id).map((d) => ({ id: d.id, label: d.label })) }))} />
            <SelectField id="cost-kind" name="kind" label={tFix("billKind")} options={COST_KINDS.map((k) => ({ value: k, label: t(`kinds.${k}`) }))} />
            <BirrField id="cost-amount" name="amount" label={tFix("billAmount")} required />
            <DateField name="day" label={t("day")} defaultValue={atCurrent ? today : from} />
            <Field id="cost-note" name="note" label={t("note")} />
          </ActionForm>
        </details>
      ) : null}

      {costs.length === 0 ? <p className="text-muted-foreground">{t("empty")}</p> : (
        <ul className="divide-y rounded-md border bg-card">
          {costs.map((c) => (
            <li key={c.id} className="grid gap-1 p-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className={cn("min-w-0 font-semibold break-words", c.voidReason && "line-through")}>{t(`kinds.${c.kind}`)}{c.note ? `: ${c.note}` : ""}</span>
                <span className={cn("num shrink-0 font-semibold", c.voidReason && "line-through")}>{formatBirr(c.amount, locale)}</span>
              </div>
              <p className="num text-sm break-words text-muted-foreground">
                {[formatEthiopianDate(c.day, locale, { withEra: false }), names.get(c.propertyId), c.unitId ? labels.get(c.unitId) : null, c.by].filter(Boolean).join(" · ")}
              </p>
              {c.voidReason ? <p className="text-sm font-semibold text-destructive">{tFix("cancelled")}: {c.voidReason}</p> : (
                <details>
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm text-muted-foreground underline underline-offset-4">{tFix("paymentOpen")}</summary>
                  <ReasonForm action={voidCostAction} reasons={COST_VOID_REASONS.map((r) => t(`voidReasons.${r}`))} submitLabel={t("void")}>
                    <input type="hidden" name="cost" value={c.id} />
                  </ReasonForm>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
