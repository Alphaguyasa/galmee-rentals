import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronLeft } from "lucide-react";
import { PaperLang } from "@/components/rentals/paper-lang";
import { PrintButton } from "@/components/rentals/print-button";
import { addisDay } from "@/lib/addis-time";
import { ETHIOPIAN_MONTHS, formatEthiopianDate } from "@/lib/ethiopian-date";
import { shiftDay } from "@/lib/galmee/eth-calendar";
import { formatBirr } from "@/lib/money";
import { getPaperLocale } from "@/lib/paper-locale";
import { cn } from "@/lib/utils";
import { getLease } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

const DAYS = [3, 7, 14, 30] as const;

/** A letter about late rent to hand over: every open bill, the sum, and until when it is to be paid. */
export default async function LateLetterPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ days?: string }> }) {
  const [{ id }, { days: wanted }] = await Promise.all([params, searchParams]);
  if (!uuidParam.safeParse(id).success) notFound();
  const { profile, tenant } = await getSession();
  if (profile.role === "staff") redirect(`/leases/${id}`);
  // Paper in the renter's language; what stays on the screen in ours.
  const locale = await getPaperLocale();
  const ts = await getTranslations("lateLetter");
  const [lease, t, tFix] = await Promise.all([getLease(id), getTranslations({ locale, namespace: "lateLetter" }), getTranslations({ locale, namespace: "corrections" })]);
  if (!lease) notFound();
  const today = addisDay();
  const late = lease.invoices.filter((i) => i.balance > 0 && i.dueOn < today).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  if (late.length === 0) redirect(`/leases/${id}`);
  const days = DAYS.find((d) => String(d) === wanted) ?? 7;
  const date = (d: string) => formatEthiopianDate(d, locale);
  const birr = (n: number) => formatBirr(n, locale);
  const sum = late.reduce((n, i) => n + Math.round(i.balance * 100), 0) / 100;

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-4 print:max-w-none">
      <Link href={`/leases/${id}`} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-primary print:hidden">
        <ChevronLeft className="size-4" aria-hidden />
        {lease.tenantName}
      </Link>
      <nav className="flex flex-wrap items-center gap-2 print:hidden" aria-label={ts("within")}>
        <span className="text-sm">{ts("within")}</span>
        {DAYS.map((d) => (
          <Link key={d} href={`/leases/${id}/letter?days=${d}`} replace aria-current={d === days ? "true" : undefined} className={cn("num inline-flex min-h-11 items-center rounded-md border px-3 text-sm font-semibold", d === days ? "border-primary bg-primary text-primary-foreground" : "bg-card")}>
            {ts("days", { count: d })}
          </Link>
        ))}
      </nav>
      <PaperLang lang={locale} />
      <article lang={locale} className="grid gap-5 rounded-md border bg-card p-4 md:p-8 print:border-0 print:p-10">
        <header className="flex flex-wrap items-baseline justify-between gap-2 border-b pb-3">
          <p className="text-xl font-bold break-words">{tenant.name}</p>
          <p className="num text-sm">{date(today)}</p>
        </header>
        <p>
          <span className="block font-semibold break-words">{lease.tenantName}</span>
          {t("where", { property: lease.propertyName, unit: lease.unitLabel })}
        </p>
        <h1 className="text-lg font-bold">{t("title")}</h1>
        <p>{t("body")}</p>
        <ul className="num divide-y border-y">
          {late.map((i) => (
            <li key={i.id} className="flex justify-between gap-3 py-2">
              <span className="min-w-0">
                {i.kind === "rent" ? t("rentOf", { month: `${ETHIOPIAN_MONTHS[locale][i.ethMonth - 1]} ${i.ethYear}` }) : tFix(`kinds.${i.kind}`)}
                <span className="block text-sm text-muted-foreground">{t("dueOn", { date: date(i.dueOn) })}</span>
              </span>
              <span className="font-semibold whitespace-nowrap">{birr(i.balance)}</span>
            </li>
          ))}
          <li className="flex justify-between gap-3 py-2 text-lg font-bold">
            <span>{t("sum")}</span>
            <span className="whitespace-nowrap">{birr(sum)}</span>
          </li>
        </ul>
        <p className="font-semibold">{t("until", { date: formatEthiopianDate(shiftDay(today, days), locale, { withEra: false }) })}</p>
        <p>{t("talk")}</p>
        <div className="grid grid-cols-2 gap-8 pt-14 break-inside-avoid">
          <p className="border-t border-foreground pt-1 text-sm">{t("sign")}</p>
          <p className="border-t border-foreground pt-1 text-sm">{t("received")}</p>
        </div>
      </article>
      <PrintButton label={ts("print")} />
    </div>
  );
}
