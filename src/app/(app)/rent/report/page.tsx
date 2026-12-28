import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Download, FileText } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { addisDay } from "@/lib/addis-time";
import { costsByProperty, monthDays } from "@/lib/costs";
import { ETHIOPIAN_MONTHS, parseGregorian, toEthiopian } from "@/lib/ethiopian-date";
import { moneyBookStrings } from "@/lib/galmee/money-book";
import { formatBirr } from "@/lib/money";
import { statementProperties } from "@/lib/owner-statement";
import { propertyReport } from "@/lib/property-report";
import { parseEthMonth } from "@/lib/report-month";
import { cn } from "@/lib/utils";
import { listCosts } from "@/server/dal/costs";
import { listMonth, listProperties } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";

/** Owner/manager: collected vs still owed per property for one Ethiopian month, with a CSV of the bills. */
export default async function RentReportPage({ searchParams }: { searchParams: Promise<{ y?: string; m?: string }> }) {
  const { y, m } = await searchParams;
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") notFound();
  const now = toEthiopian(parseGregorian(addisDay()));
  const { year, month } = parseEthMonth(y, m, { year: now.year, month: Math.min(now.month, 12) });
  const days = monthDays(year, month);
  const [t, tCosts, locale, rows, costs, places] = await Promise.all([getTranslations("rent"), getTranslations("costs"), getLocale() as Promise<Locale>, listMonth(year, month), listCosts(days.from, days.to), listProperties()]);
  const spent = costsByProperty(costs);
  const placeIds = new Map(places.map((p) => [p.name, p.id]));
  const report = propertyReport(rows);
  // The owner's statement is about rent: a property with only a water or electricity bill this month has none.
  const withRent = new Set(statementProperties(rows.filter((r) => r.kind === "rent")));
  const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  const monthName = (mm: number) => ETHIOPIAN_MONTHS[locale][mm - 1];
  const money = (n: number) => formatBirr(n, locale);

  return (
    <div className="grid gap-4">
      <Link href={`/rent?y=${year}&m=${month}`} className="flex h-11 items-center gap-2 justify-self-start text-sm text-primary">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-2xl font-bold">{t("reportTitle")}</h1>
        <p className="font-semibold">
          {monthName(month)} {year}
        </p>
        <p className="text-sm text-muted-foreground">{t("reportIntro")}</p>
      </div>

      <nav aria-label={t("monthNav")} className="flex items-center justify-between gap-2 text-sm">
        <Link href={`/rent/report?y=${prev.year}&m=${prev.month}`} className="flex h-11 items-center rounded-md bg-secondary px-3">
          {monthName(prev.month)}
        </Link>
        <Link href={`/rent/report?y=${next.year}&m=${next.month}`} className="flex h-11 items-center rounded-md bg-secondary px-3">
          {monthName(next.month)}
        </Link>
      </nav>

      {rows.length === 0 ? (
        <p className="text-muted-foreground">{t("empty")}</p>
      ) : (
        <>
          <ul className="grid gap-3">
            {[...report.properties, report.total].map((p, i, all) => {
              const isTotal = i === all.length - 1;
              return (
                <li key={isTotal ? "__total" : p.propertyName} className={cn("grid gap-2 rounded-md border p-3", isTotal ? "border-primary bg-card" : "bg-card")}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <h2 className="font-semibold break-words">{isTotal ? t("total") : p.propertyName}</h2>
                    <span className={cn("text-sm", p.unpaidBills > 0 ? "font-semibold text-destructive" : "text-muted-foreground")}>
                      {t("unpaidBills", { count: p.unpaidBills })}
                    </span>
                  </div>
                  <dl className="grid grid-cols-3 gap-2 text-sm">
                    <div className="grid gap-0.5">
                      <dt className="text-muted-foreground">{t("colBilled")}</dt>
                      <dd className="num font-semibold">{money(p.billed)}</dd>
                    </div>
                    <div className="grid gap-0.5">
                      <dt className="text-muted-foreground">{t("colCollected")}</dt>
                      <dd className="num font-semibold">{money(p.collected)}</dd>
                    </div>
                    <div className="grid gap-0.5">
                      <dt className="text-muted-foreground">{t("colOutstanding")}</dt>
                      <dd className={cn("num font-semibold", p.outstanding > 0 ? "text-destructive" : "")}>{money(p.outstanding)}</dd>
                    </div>
                  </dl>
                  <Spent label={tCosts("title")} left={tCosts("left")} cost={isTotal ? spent.total : (spent.by.get(placeIds.get(p.propertyName) ?? "") ?? 0)} collected={p.collected} money={money} />
                  {isTotal || !withRent.has(p.propertyName) ? null : (
                    <Link
                      href={`/rent/report/statement?y=${year}&m=${month}&p=${encodeURIComponent(p.propertyName)}`}
                      className="flex h-11 items-center gap-2 justify-self-start text-sm font-semibold text-primary underline underline-offset-4"
                    >
                      <FileText className="size-4" aria-hidden />
                      {t("ownerStatement")}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
          <a href={`/rent/report/csv?y=${year}&m=${month}`} className={cn(buttonVariants({ variant: "outline" }), "justify-self-start")} download>
            <Download aria-hidden />
            {t("download")}
          </a>
        </>
      )}
      <a href={`/rent/book?y=${year}&m=${month}`} className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 justify-self-start whitespace-normal")} download>
        <Download aria-hidden />
        {moneyBookStrings(locale).download}
      </a>
      {profile.role === "owner" ? <ExportAll /> : null}
    </div>
  );
}

/** What was spent in the month, and what is left of the rent and bills that came in. */
function Spent({ label, left, cost, collected, money }: { label: string; left: string; cost: number; collected: number; money: (n: number) => string }) {
  const rest = (Math.round(collected * 100) - Math.round(cost * 100)) / 100;
  return (
    <dl className="grid grid-cols-2 gap-2 border-t pt-2 text-sm">
      <div className="grid gap-0.5">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="num font-semibold">{money(cost)}</dd>
      </div>
      <div className="grid gap-0.5">
        <dt className="text-muted-foreground">{left}</dt>
        <dd className={cn("num font-bold", rest < 0 && "text-destructive")}>{money(rest)}</dd>
      </div>
    </dl>
  );
}

/** The owner's one-file copy of every record (served by /rent/export-all). */
async function ExportAll() {
  const t = await getTranslations("export");
  return (
    <section aria-labelledby="export-all" className="grid gap-2 border-t pt-5 md:max-w-md">
      <h2 id="export-all" className="text-lg font-bold">
        {t("title")}
      </h2>
      <p className="text-muted-foreground">{t("hint")}</p>
      <a href="/rent/export-all" download className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 justify-self-start py-2 whitespace-normal")}>
        <Download aria-hidden />
        {t("button")}
      </a>
    </section>
  );
}
