import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CircleCheck, Phone } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListSheet } from "@/components/galmee/list-row";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import { PrintButton } from "@/components/rentals/print-button";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { addisDay } from "@/lib/addis-time";
import { daysBetween, formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { cn } from "@/lib/utils";
import { listDueSoon, listLate } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";

export default async function LatePage() {
  const [t, tMsg, locale, rows, { tenant }, soon] = await Promise.all([getTranslations("late"), getTranslations("phoneReminders"), getLocale() as Promise<Locale>, listLate(), getSession(), listDueSoon(addisDay())]);
  const total = rows.reduce((sum, r) => sum + r.overdue, 0);
  const today = addisDay();
  // The round on paper: who is late and who is due in the next days, door by door as one walks.
  const round = [
    ...rows.map((r) => ({ key: r.leaseId, property: r.propertyName, door: r.unitLabel, name: r.tenantName, phone: r.tenantPhone, late: r.overdue, due: 0 })),
    ...soon.map((r) => ({ key: r.leaseId, property: r.propertyName, door: r.unitLabel, name: r.tenantName, phone: r.tenantPhone, late: 0, due: r.amount })),
  ];
  const visits = [...new Map(round.map((r) => r.key).map((k) => [k, round.filter((r) => r.key === k)])).values()]
    .map((same) => ({ ...same[0], late: same.reduce((n, r) => n + r.late, 0), due: same.reduce((n, r) => n + r.due, 0) }))
    .sort((a, b) => a.property.localeCompare(b.property) || a.door.localeCompare(b.door, "en", { numeric: true }));
  const sum = (of: (r: (typeof visits)[number]) => number) => visits.reduce((n, r) => n + Math.round(of(r) * 100), 0) / 100;
  return (
    <div className="grid gap-4">
      <h1 className="text-[1.5625rem] leading-tight font-bold print:hidden">{t("title")}</h1>
      <Link href="/messages" className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-primary underline underline-offset-4 print:hidden">{tMsg("link")}</Link>
      {rows.length === 0 ? (
        <div className="print:hidden"><EmptyState icon={CircleCheck} message={t("empty")} /></div>
      ) : (
        <div className="grid gap-4 print:hidden">
          <MoneySummaryCard tone="owed" label={t("title")} figure={formatBirr(total, locale)} sub={t("count", { count: rows.length })} />
          <ListSheet>
            {rows.map((r) => (
              <li key={r.leaseId} className="grid gap-2 p-3">
                <Link href={`/leases/${r.leaseId}`} className="flex items-start gap-3 rounded-sm focus-visible:bg-band focus-visible:outline-none active:bg-band">
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="font-semibold break-words">{r.tenantName}</span>
                    <span className="text-sm text-muted-foreground">{t("where", { property: r.propertyName, unit: r.unitLabel })}</span>
                    <span className="num text-sm text-muted-foreground">
                      {t("since", { date: formatEthiopianDate(r.oldestOverdueOn, locale, { withEra: false }), days: Math.max(0, -daysBetween(r.oldestOverdueOn, today)), months: r.months })}
                    </span>
                  </span>
                  <span className="num shrink-0 text-right font-bold text-owed">{formatBirr(r.overdue, locale)}</span>
                </Link>
                {r.tenantPhone ? (
                  <a href={`tel:${r.tenantPhone}`} className={cn(buttonVariants({ variant: "outline" }), "h-12 w-full gap-2")}>
                    <Phone aria-hidden className="size-4" />
                    <span className="num">{t("call", { phone: r.tenantPhone })}</span>
                  </a>
                ) : null}
              </li>
            ))}
          </ListSheet>
        </div>
      )}
      {visits.length > 0 ? (
        <>
          <PrintButton label={t("roundPrint")} />
          <section className="galmee-report-paper hidden print:block">
            <header className="mb-3 flex items-baseline justify-between gap-4">
              <h2 className="text-lg font-bold">{tenant.name}: {t("round")}</h2>
              <p className="num text-sm">{formatEthiopianDate(today, locale)}</p>
            </header>
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr>
                  {["roundDoor", "roundRenter", "roundLate", "roundDue", "roundPaid", "roundSign"].map((k) => <th key={k} scope="col" className="border border-black px-2 py-1">{t(k)}</th>)}
                </tr>
              </thead>
              <tbody>
                {visits.map((r) => (
                  <tr key={r.key} className="break-inside-avoid">
                    <td className="border border-black px-2 py-2">{r.door}<span className="block text-xs">{r.property}</span></td>
                    <td className="border border-black px-2 py-2">{r.name}<span className="num block text-xs">{r.phone}</span></td>
                    <td className="num border border-black px-2 py-2 text-right whitespace-nowrap">{r.late > 0 ? formatBirr(r.late, locale) : ""}</td>
                    <td className="num border border-black px-2 py-2 text-right whitespace-nowrap">{r.due > 0 ? formatBirr(r.due, locale) : ""}</td>
                    <td className="w-1/6 border border-black" />
                    <td className="w-1/6 border border-black" />
                  </tr>
                ))}
                <tr className="font-bold">
                  <td colSpan={2} className="border border-black px-2 py-2">{t("roundSum")}</td>
                  <td className="num border border-black px-2 py-2 text-right whitespace-nowrap">{formatBirr(sum((r) => r.late), locale)}</td>
                  <td className="num border border-black px-2 py-2 text-right whitespace-nowrap">{formatBirr(sum((r) => r.due), locale)}</td>
                  <td className="border border-black" />
                  <td className="border border-black" />
                </tr>
              </tbody>
            </table>
          </section>
        </>
      ) : null}
    </div>
  );
}
