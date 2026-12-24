import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { SendText } from "@/components/galmee/send-text";
import { LeaseTermForm } from "@/components/rentals/lease-term-form";
import { PaperLang } from "@/components/rentals/paper-lang";
import type { Locale } from "@/i18n/config";
import { addisDay } from "@/lib/addis-time";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { shiftDay } from "@/lib/galmee/eth-calendar";
import { formatBirr } from "@/lib/money";
import { getPaperLocale } from "@/lib/paper-locale";
import { ENDING_DAYS } from "@/lib/lease-terms";
import { cn } from "@/lib/utils";
import { listTermsUntil } from "@/server/dal/lease-terms";
import { listRentedDoors } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";

/** Contracts that run out in the next months or already have: time to agree on a new one, or on a day to leave. */
export default async function EndingPage() {
  const today = addisDay();
  const [terms, doors, { profile, tenant }, t, locale, paper] = await Promise.all([
    listTermsUntil(shiftDay(today, ENDING_DAYS)), listRentedDoors(), getSession(), getTranslations("terms"), getLocale() as Promise<Locale>, getPaperLocale(),
  ]);
  const say = await getTranslations({ locale: paper, namespace: "terms" });
  const rows = doors.flatMap((d) => (terms.has(d.leaseId) ? [{ ...d, until: terms.get(d.leaseId)! }] : [])).sort((a, b) => a.until.localeCompare(b.until));
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5">
      <div className="grid gap-1">
        <Link href="/" className="inline-flex min-h-11 w-fit items-center text-sm font-semibold underline underline-offset-4">{t("back")}</Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro", { days: ENDING_DAYS })}</p>
      </div>
      {rows.length === 0 ? <EmptyState icon={CalendarDays} message={t("none")} /> : (
        <>
          <PaperLang lang={paper} />
          <ul className="grid gap-3">
            {rows.map((r) => (
              <li key={r.leaseId} className="grid gap-2 rounded-md border bg-card p-3">
                <div>
                  <Link href={`/leases/${r.leaseId}`} prefetch={false} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">{r.tenantName}</Link>
                  <p className="num text-sm text-muted-foreground">{r.propertyName}, {r.label} · {formatBirr(r.rent, locale)}</p>
                  <p className={cn("num text-sm font-semibold", r.until < today ? "text-destructive" : "text-warn")}>{t(r.until < today ? "over" : "ends", { date: formatEthiopianDate(r.until, locale, { withEra: false }) })}</p>
                </div>
                <SendText
                  phone={r.tenantPhone}
                  lang={locale}
                  text={say(r.until < today ? "overText" : "endsText", { business: tenant.name, name: r.tenantName, unit: r.label, date: formatEthiopianDate(r.until, paper, { withEra: false }) })}
                />
                {profile.role !== "staff" ? <LeaseTermForm lease={r.leaseId} until={r.until} startOn={r.startOn} today={today} /> : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
