import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PaperLang } from "@/components/rentals/paper-lang";
import { PrintButton } from "@/components/rentals/print-button";
import { buttonVariants } from "@/components/ui/button";
import { addisDay } from "@/lib/addis-time";
import { ETHIOPIAN_MONTHS, formatEthiopianDate } from "@/lib/ethiopian-date";
import { ethToIso, isoToEth, shiftDay } from "@/lib/galmee/eth-calendar";
import { formatBirr } from "@/lib/money";
import { getPaperLocale } from "@/lib/paper-locale";
import type { StatementEntry } from "@/lib/renter-statement";
import { cn } from "@/lib/utils";
import { getLease, getRenterStatement } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

/** One Ethiopian year between a renter and the landlord: every bill and payment with the balance after it, to print or save as PDF. */
export default async function RenterStatementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ y?: string }> }) {
  const [{ id }, { y }] = await Promise.all([params, searchParams]);
  if (!uuidParam.safeParse(id).success) notFound();
  const lease = await getLease(id);
  if (!lease) notFound();
  const today = addisDay();
  const thisYear = isoToEth(today).year;
  const firstYear = Math.min(isoToEth(lease.startOn).year, thisYear);
  const asked = Number(y);
  const year = Number.isInteger(asked) && asked >= firstYear && asked <= thisYear ? asked : thisYear;
  const from = ethToIso({ year, month: 1, day: 1 });
  const yearEnd = shiftDay(ethToIso({ year: year + 1, month: 1, day: 1 }), -1);
  const to = yearEnd < today ? yearEnd : today;
  // Paper in the renter's language; what stays on the screen in ours.
  const locale = await getPaperLocale();
  const ts = await getTranslations("renterStatement");
  const [s, { tenant }, t, tl, tFix, tMethods] = await Promise.all([
    getRenterStatement(id, from, to),
    getSession(),
    getTranslations({ locale, namespace: "renterStatement" }),
    getTranslations({ locale, namespace: "lease" }),
    getTranslations({ locale, namespace: "corrections" }),
    getTranslations({ locale, namespace: "methods" }),
  ]);
  const birr = (n: number) => formatBirr(Math.abs(n), locale);
  const day = (d: string) => formatEthiopianDate(d, locale, { withEra: false });
  const owed = (n: number) => (n < 0 ? t("ahead", { amount: birr(n) }) : birr(n));
  const what = (e: StatementEntry) => {
    if (e.type === "payment") return [t("payment"), tMethods.has(e.method) ? tMethods(e.method) : e.method, e.receiptNo].filter(Boolean).join(" · ");
    if (e.type === "cancelled") return `${t("cancelled")}: ${e.reason}`;
    return [`${tFix(`kinds.${e.kind}`)}${e.kind === "rent" ? ` ${ETHIOPIAN_MONTHS[locale][e.month - 1]} ${e.year}` : ""}`, e.note].filter(Boolean).join(" · ");
  };
  const step = (to: number) => `/leases/${id}/statement?y=${to}`;

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-4">
      <Link href={`/leases/${id}`} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-primary print:hidden">
        <ChevronLeft className="size-4" aria-hidden />
        {lease.tenantName}
      </Link>
      <nav aria-label={ts("yearNav")} className="flex items-center justify-between gap-2 print:hidden">
        {year > firstYear ? (
          <Link href={step(year - 1)} aria-label={ts("previous")} className={buttonVariants({ variant: "outline", size: "icon" })}><ChevronLeft aria-hidden /></Link>
        ) : <span className="size-11" />}
        <span className="num font-semibold">{ts("year", { year })}</span>
        {year < thisYear ? (
          <Link href={step(year + 1)} aria-label={ts("next")} className={buttonVariants({ variant: "outline", size: "icon" })}><ChevronRight aria-hidden /></Link>
        ) : <span className="size-11" />}
      </nav>
      <PaperLang lang={locale} />
      <article lang={locale} className="grid grid-cols-1 gap-5 rounded-md border bg-card p-4 md:p-8 print:border-0 print:p-10">
        <header className="flex flex-wrap items-baseline justify-between gap-2 border-b pb-3">
          <p className="text-xl font-bold break-words">{tenant.name}</p>
          <p className="num text-sm">{formatEthiopianDate(today, locale)}</p>
        </header>
        <div className="grid gap-1">
          <h1 className="text-xl font-bold">{t("title")}</h1>
          <p className="font-semibold break-words">{lease.tenantName}</p>
          <p className="text-muted-foreground">{tl("where", { property: lease.propertyName, unit: lease.unitLabel })}</p>
          <p className="num text-sm">{t("period", { from: day(from), to: day(to) })}</p>
        </div>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b align-bottom">
              <th scope="col" className="py-2 pr-2">{t("what")}</th>
              <th scope="col" className="py-2 pl-2 text-right">{t("amount")}</th>
              <th scope="col" className="py-2 pl-2 text-right">{t("balance")}</th>
            </tr>
          </thead>
          <tbody>
            {s.opening !== 0 ? (
              <tr className="border-b">
                <td className="py-2 pr-2" colSpan={2}>{t("opening")}</td>
                <td className="num py-2 pl-2 text-right">{owed(s.opening)}</td>
              </tr>
            ) : null}
            {s.entries.map((e) => (
              <tr key={`${e.type}-${e.id}`} className="break-inside-avoid border-b align-top">
                <td className="py-2 pr-2">
                  <span className="num block text-muted-foreground">{day(e.day)}</span>
                  <span className="block break-words">{what(e)}</span>
                </td>
                <td className={cn("num py-2 pl-2 text-right", e.type === "payment" && "font-semibold text-money-in")}>{e.type === "payment" ? "−" : "+"}{birr(e.amount)}</td>
                <td className="num py-2 pl-2 text-right">{owed(e.balance)}</td>
              </tr>
            ))}
            {s.entries.length === 0 ? <tr><td colSpan={3} className="py-3 text-muted-foreground">{t("empty")}</td></tr> : null}
          </tbody>
        </table>
        <dl className="ml-auto grid w-full max-w-sm gap-1">
          <div className="flex justify-between gap-3"><dt>{t("billed")}</dt><dd className="num">{birr(s.billed)}</dd></div>
          <div className="flex justify-between gap-3"><dt>{t("paid")}</dt><dd className="num">{birr(s.paid)}</dd></div>
          <div className="flex justify-between gap-3 border-t pt-1 text-lg font-bold"><dt>{t(year === thisYear ? "closing" : "closingPast")}</dt><dd className="num">{owed(s.closing)}</dd></div>
        </dl>
        <p className="text-sm text-muted-foreground">{t("note")}</p>
      </article>
      <PrintButton label={ts("print")} />
    </div>
  );
}
