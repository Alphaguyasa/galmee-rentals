import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ChevronLeft, ChevronRight, Download, DoorOpen } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { PrintButton } from "@/components/rentals/print-button";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { addisDay } from "@/lib/addis-time";
import { ETHIOPIAN_MONTHS } from "@/lib/ethiopian-date";
import { isoToEth } from "@/lib/galmee/eth-calendar";
import { moneyBookStrings } from "@/lib/galmee/money-book";
import { formatBirr } from "@/lib/money";
import { rentYear, type YearCell } from "@/lib/rent-year";
import { parseEthMonth } from "@/lib/report-month";
import { taxYearOf } from "@/lib/tax-year";
import { cn } from "@/lib/utils";
import { listYearRents } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";

const MARK: Record<YearCell["state"], string> = { paid: "✓", part: "½", late: "✗", open: "○" };
const LOOK: Record<YearCell["state"], string> = { paid: "text-money-in", part: "font-bold", late: "bg-destructive/10 font-bold text-destructive", open: "text-muted-foreground" };

/** The rent book landlords keep on paper: every door, twelve months, who paid (owner and managers). */
export default async function RentYearPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  const { profile, tenant } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") notFound();
  const today = addisDay();
  const thisYear = isoToEth(today).year;
  const { year } = parseEthMonth((await searchParams).y, "1", { year: thisYear, month: 1 });
  const [bills, t, locale] = await Promise.all([listYearRents(year), getTranslations("rentYear"), getLocale() as Promise<Locale>]);
  const report = rentYear(bills, today);
  const money = (n: number) => formatBirr(n, locale);
  const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  const months = ETHIOPIAN_MONTHS[locale].slice(0, 12);
  const step = cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-12");
  const cell = "border border-foreground/50 px-1.5 py-1.5 text-center";
  const taxes = [taxYearOf(today) - 1, taxYearOf(today)];

  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="grid max-w-2xl gap-3 print:hidden">
        <Link href="/rent" className="flex h-11 items-center gap-2 justify-self-start text-sm text-primary">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <div className="grid gap-1">
          <h1 className="text-2xl font-bold">{t("title")}</h1>
          <p className="text-muted-foreground">{t("intro")}</p>
        </div>
        <nav aria-label={t("year")} className="flex items-center justify-between gap-2 rounded-md border bg-card p-1">
          <Link href={`/rent/year?y=${year - 1}`} prefetch={false} className={step} aria-label={t("yearBefore")}>
            <ChevronLeft aria-hidden />
          </Link>
          <p className="num text-lg font-bold">{year}</p>
          {year < thisYear ? (
            <Link href={`/rent/year?y=${year + 1}`} prefetch={false} className={step} aria-label={t("yearAfter")}>
              <ChevronRight aria-hidden />
            </Link>
          ) : (
            <span className="size-12" aria-hidden />
          )}
        </nav>
      </div>
      {report.properties.length === 0 ? (
        <EmptyState icon={DoorOpen} message={t("empty")} />
      ) : (
        <div className="rent-year grid grid-cols-1 gap-5">
          <div className="hidden justify-between gap-4 print:flex">
            <p className="font-bold">{tenant.name}</p>
            <p className="num">
              {t("title")} {year}
            </p>
          </div>
          <dl className="grid max-w-2xl grid-cols-2 divide-x rounded-md border bg-card">
            <div className="grid gap-0.5 p-3">
              <dt className="text-sm text-muted-foreground">{t("paid")}</dt>
              <dd className="num text-lg font-bold">{money(report.paid)}</dd>
            </div>
            <div className="grid gap-0.5 p-3">
              <dt className="text-sm text-muted-foreground">{t("owed")}</dt>
              <dd className={cn("num text-lg font-bold", report.owed > 0 && "text-destructive")}>{money(report.owed)}</dd>
            </div>
          </dl>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {(["paid", "part", "late", "open"] as const).map((s) => (
              <span key={s}>
                <span className={cn("inline-block w-6 text-center", LOOK[s])} aria-hidden>
                  {MARK[s]}
                </span>{" "}
                {t(`states.${s}`)}
              </span>
            ))}
          </p>
          {report.properties.map((p, i) => (
            <section key={p.propertyName} aria-labelledby={`property-${i}`} className="grid grid-cols-1 gap-2">
              <h2 id={`property-${i}`} className="text-lg font-bold break-words">
                {p.propertyName}
              </h2>
              <div role="region" aria-label={p.propertyName} tabIndex={0} className="relative overflow-x-auto rounded-md focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none print:overflow-visible">
                <table className="w-full border-collapse bg-card text-sm print:text-xs">
                  <thead>
                    <tr>
                      <th scope="col" className={cn(cell, "text-left")}>{t("door")}</th>
                      {months.map((m) => (
                        <th key={m} scope="col" className={cn(cell, "font-semibold")}>{m}</th>
                      ))}
                      <th scope="col" className={cn(cell, "text-right")}>{t("paid")}</th>
                      <th scope="col" className={cn(cell, "text-right")}>{t("owed")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.rows.map((r) => (
                      <tr key={r.leaseId} className="break-inside-avoid">
                        <th scope="row" className={cn(cell, "min-w-32 text-left font-medium")}>
                          <Link href={`/leases/${r.leaseId}`} prefetch={false} className="block min-h-11 text-primary underline-offset-4 hover:underline print:min-h-0 print:text-black">
                            {r.unitLabel}
                            <span className="block font-normal text-foreground">{r.tenantName}</span>
                          </Link>
                        </th>
                        {r.months.map((m, k) => (
                          <td key={k} className={cn(cell, m && LOOK[m.state])}>
                            {m ? (
                              <>
                                <span aria-hidden>{MARK[m.state]}</span>
                                <span className="sr-only">{t(`states.${m.state}`)}</span>
                                {m.state !== "paid" && m.paid > 0 ? <span className="num block text-xs whitespace-nowrap">{whole.format(m.paid)}</span> : null}
                              </>
                            ) : null}
                          </td>
                        ))}
                        <td className={cn(cell, "num text-right whitespace-nowrap")}>{whole.format(r.paid)}</td>
                        <td className={cn(cell, "num text-right whitespace-nowrap", r.owed > 0 && "font-bold text-destructive")}>{whole.format(r.owed)}</td>
                      </tr>
                    ))}
                    <tr className="break-inside-avoid font-semibold">
                      <th scope="row" className={cn(cell, "text-left")}>{t("total")}</th>
                      {p.monthPaid.map((v, k) => (
                        <td key={k} className={cn(cell, "num text-xs whitespace-nowrap")}>{p.monthBilled[k] > 0 ? whole.format(v) : ""}</td>
                      ))}
                      <td className={cn(cell, "num text-right whitespace-nowrap")}>{whole.format(p.paid)}</td>
                      <td className={cn(cell, "num text-right whitespace-nowrap")}>{whole.format(p.owed)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          ))}
          <div className="flex flex-wrap gap-2 print:hidden">
            <PrintButton label={t("print")} />
            <a href={`/rent/year/file?y=${year}`} download className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal")}>
              <Download aria-hidden />
              {t("file")}
            </a>
          </div>
        </div>
      )}
      <section aria-labelledby="tax" className="grid max-w-2xl gap-2 border-t pt-5 print:hidden">
        <h2 id="tax" className="text-lg font-bold">{t("taxTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("taxIntro")}</p>
        <div className="flex flex-wrap gap-2">
          {taxes.map((y) => (
            <a key={y} href={`/rent/book?tax=${y}`} download className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal")}>
              <Download aria-hidden />
              {t("taxFile", { year: y })}
            </a>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">{t("taxNote", { file: moneyBookStrings(locale).download })}</p>
      </section>
    </div>
  );
}
