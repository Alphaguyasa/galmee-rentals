import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { PrintStatementButton } from "@/components/rentals/print-statement-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { addisDay } from "@/lib/addis-time";
import { costsByProperty, monthDays } from "@/lib/costs";
import { ETHIOPIAN_MONTHS, formatEthiopianDate, parseGregorian, toEthiopian } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { MAX_FEE_PERCENT, ownerStatement, parseFeePercent, statementProperties } from "@/lib/owner-statement";
import { parseEthMonth } from "@/lib/report-month";
import { cn } from "@/lib/utils";
import { listCosts } from "@/server/dal/costs";
import { listMonth, listProperties } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";

type Search = { y?: string; m?: string; p?: string; fee?: string };

/** Owner/manager: the statement for one property and one Ethiopian month, ready to print or save as PDF for the landlord. */
export default async function OwnerStatementPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const { profile, tenant } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") notFound();
  const now = toEthiopian(parseGregorian(addisDay()));
  const { year, month } = parseEthMonth(sp.y, sp.m, { year: now.year, month: Math.min(now.month, 12) });
  const days = monthDays(year, month);
  const [t, tCosts, locale, rows, costs, places] = await Promise.all([getTranslations("statement"), getTranslations("costs"), getLocale() as Promise<Locale>, listMonth(year, month), listCosts(days.from, days.to), listProperties()]);
  // Water, electricity and other bills are not the owner's rent, and carry no agent fee.
  const rents = rows.filter((r) => r.kind === "rent");
  const properties = statementProperties(rents);
  const property = typeof sp.p === "string" && properties.includes(sp.p) ? sp.p : properties[0];
  const feePercent = parseFeePercent(sp.fee);
  const place = places.find((p) => p.name === property)?.id;
  const mine = costs.filter((c) => c.propertyId === place && c.voidReason === null);
  const spent = costsByProperty(mine).total;
  const statement = property ? ownerStatement(rents, property, feePercent, spent) : null;
  const money = (n: number) => formatBirr(n, locale);
  const period = `${ETHIOPIAN_MONTHS[locale][month - 1]} ${year}`;
  const today = addisDay();

  return (
    <div className="grid gap-4">
      <Link href={`/rent/report?y=${year}&m=${month}`} className="flex h-11 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <h1 className="text-2xl font-bold print:hidden">{t("title")}</h1>

      {!statement ? (
        <p className="text-muted-foreground">{t("empty", { period })}</p>
      ) : (
        <>
          <form method="get" className="grid gap-3 rounded-md border bg-card p-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end print:hidden">
            <input type="hidden" name="y" value={year} />
            <input type="hidden" name="m" value={month} />
            <div className="grid gap-2">
              <Label htmlFor="p">{t("property")}</Label>
              <select id="p" name="p" defaultValue={property} className="h-12 rounded-md border bg-background px-3">
                {properties.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="fee">{t("feeLabel")}</Label>
              <Input id="fee" name="fee" inputMode="decimal" defaultValue={feePercent ? String(feePercent) : ""} placeholder="0" aria-describedby="fee-hint" />
            </div>
            <button type="submit" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
              {t("show")}
            </button>
            <p id="fee-hint" className="text-sm text-muted-foreground sm:col-span-3">
              {t("feeHint", { max: MAX_FEE_PERCENT })}
            </p>
          </form>

          <article
            id="owner-statement"
            aria-labelledby="statement-title"
            className="galmee-receipt statement-a4 grid gap-4 rounded-md border bg-card p-4 text-sm"
          >
            <header className="grid gap-1 border-b pb-3">
              <p className="font-semibold">{tenant.name}</p>
              <h2 id="statement-title" className="text-xl font-bold break-words">
                {t("sheetTitle", { property: statement.propertyName })}
              </h2>
              <p>
                {t("period", { period })} · {t("issued", { date: formatEthiopianDate(today, locale) })}
              </p>
            </header>

            <div className="overflow-x-auto print:overflow-visible" role="region" aria-labelledby="statement-title" tabIndex={0}>
              <table className="ledger w-full min-w-[34rem] border-collapse text-left print:min-w-0">
                <thead>
                  <tr className="border-b">
                    <th scope="col" className="py-2 pr-2">{t("colUnit")}</th>
                    <th scope="col" className="py-2 pr-2">{t("colRenter")}</th>
                    <th scope="col" className="py-2 pr-2">{t("colDue")}</th>
                    <th scope="col" className="py-2 pr-2 text-right">{t("colBilled")}</th>
                    <th scope="col" className="py-2 pr-2 text-right">{t("colCollected")}</th>
                    <th scope="col" className="py-2 text-right">{t("colOutstanding")}</th>
                  </tr>
                </thead>
                <tbody>
                  {statement.lines.map((l, i) => (
                    <tr key={`${l.unitLabel}-${i}`} className="border-b align-top">
                      <td className="py-2 pr-2 font-medium">{l.unitLabel}</td>
                      <td className="py-2 pr-2 break-words">{l.tenantName}</td>
                      <td className="py-2 pr-2">{formatEthiopianDate(l.dueOn, locale, { withEra: false })}</td>
                      <td className="num py-2 pr-2 text-right">{money(l.billed)}</td>
                      <td className="num py-2 pr-2 text-right">{money(l.collected)}</td>
                      <td className={cn("num py-2 text-right", l.outstanding > 0 && "font-semibold text-destructive print:text-black")}>{money(l.outstanding)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-semibold">
                    <th scope="row" colSpan={3} className="py-2 pr-2">
                      {t("total")}
                    </th>
                    <td className="num py-2 pr-2 text-right">{money(statement.billed)}</td>
                    <td className="num py-2 pr-2 text-right">{money(statement.collected)}</td>
                    <td className="num py-2 text-right">{money(statement.outstanding)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <dl className="grid gap-1 justify-self-end text-right sm:min-w-64">
              <div className="flex justify-between gap-6">
                <dt>{t("collected")}</dt>
                <dd className="num">{money(statement.collected)}</dd>
              </div>
              {statement.feePercent > 0 ? (
                <div className="flex justify-between gap-6">
                  <dt>{t("fee", { percent: statement.feePercent })}</dt>
                  <dd className="num">− {money(statement.fee)}</dd>
                </div>
              ) : null}
              {mine.map((c) => (
                <div key={c.id} className="flex justify-between gap-6">
                  <dt className="min-w-0 text-left break-words">{tCosts(`kinds.${c.kind}`)}{c.note ? `: ${c.note}` : ""}</dt>
                  <dd className="num shrink-0">− {money(c.amount)}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-6 border-t pt-1 text-base font-bold">
                <dt>{t("net")}</dt>
                <dd className="num">{money(statement.netToOwner)}</dd>
              </div>
            </dl>

            <p className="text-muted-foreground print:text-black">{t("note")}</p>
            <div className="grid grid-cols-2 gap-6 pt-6">
              <p className="border-t pt-1">{t("signAgent")}</p>
              <p className="border-t pt-1">{t("signOwner")}</p>
            </div>
          </article>

          <div className="print:hidden">
            <PrintStatementButton targetId="owner-statement" label={t("print")} />
            <p className="mt-2 text-sm text-muted-foreground">{t("printHint")}</p>
          </div>
        </>
      )}
    </div>
  );
}
