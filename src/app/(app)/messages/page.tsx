import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, MessageSquareText } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { PaperLang } from "@/components/rentals/paper-lang";
import { PhoneMessages } from "@/components/galmee/phone-messages";
import type { Locale } from "@/i18n/config";
import { addisDay } from "@/lib/addis-time";
import { ETHIOPIAN_MONTHS, formatEthiopianDate, parseGregorian, toEthiopian } from "@/lib/ethiopian-date";
import type { PhoneMessageGroup } from "@/lib/galmee/phone-messages";
import { formatBirr } from "@/lib/money";
import { getPaperLocale } from "@/lib/paper-locale";
import { listPlannedRents } from "@/server/dal/corrections";
import { listDueSoon, listLate, listRentedDoors, listSeekersForEmptyDoors } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";

/** Rent reminders written and ready, sent from the landlord's own phone one tap at a time. */
export default async function MessagesPage() {
  const today = addisDay();
  const [{ tenant, userId }, late, soon, seekers, rented, planned, t, tLate, locale] = await Promise.all([getSession(), listLate(), listDueSoon(today), listSeekersForEmptyDoors(), listRentedDoors(), listPlannedRents(toEthiopian(parseGregorian(today))), getTranslations("phoneReminders"), getTranslations("late"), getLocale() as Promise<Locale>]);
  // What is sent is in the renter's language, the list itself in ours.
  const paper = await getPaperLocale();
  const say = await getTranslations({ locale: paper, namespace: "phoneReminders" });
  const sayDay = (d: string) => formatEthiopianDate(d, paper, { withEra: false });
  const sayBirr = (n: number) => formatBirr(n, paper);
  const day = (d: string) => formatEthiopianDate(d, locale, { withEra: false });
  const birr = (n: number) => formatBirr(n, locale);
  const lateNow = new Set(late.map((r) => r.leaseId));
  const text = (name: string, body: string) => say("text", { business: tenant.name, name, body });

  const groups: PhoneMessageGroup[] = [
    {
      title: t("late"),
      rows: late.map((r) => ({
        // A new week, a new reminder.
        key: `late:${r.leaseId}:${today.slice(0, 7)}:${Math.floor(Number(today.slice(8)) / 7)}`,
        name: r.tenantName,
        detail: `${birr(r.overdue)} · ${tLate("where", { property: r.propertyName, unit: r.unitLabel })}`,
        phone: r.tenantPhone,
        text: text(r.tenantName, say("lateText", { unit: r.unitLabel, amount: sayBirr(r.overdue), date: sayDay(r.oldestOverdueOn) })),
      })),
    },
    {
      title: t("soon"),
      // Whoever is late already gets that message; two at once only confuse.
      rows: soon
        .filter((r) => !lateNow.has(r.leaseId))
        .map((r) => ({
          key: `due:${r.leaseId}:${r.dueOn}`,
          name: r.tenantName,
          detail: `${birr(r.amount)} · ${t("dueOn", { date: day(r.dueOn) })}`,
          phone: r.tenantPhone,
          text: text(r.tenantName, say("soonText", { unit: r.unitLabel, amount: sayBirr(r.amount), date: sayDay(r.dueOn) })),
        })),
    },
    {
      title: t("newRents"),
      rows: rented.flatMap((r) => {
        const next = planned.get(r.leaseId)?.[0];
        if (!next || next.rent === r.rent) return [];
        const from = (lang: Locale) => `${ETHIOPIAN_MONTHS[lang][next.month - 1]} ${next.year}`;
        return [{
          key: `rent:${r.leaseId}:${next.year}-${next.month}:${next.rent}`,
          name: r.tenantName,
          detail: `${r.label} · ${t("newRentFrom", { amount: birr(next.rent), month: from(locale) })}`,
          phone: r.tenantPhone,
          text: text(r.tenantName, say("newRentText", { unit: r.label, before: sayBirr(r.rent), amount: sayBirr(next.rent), month: from(paper) })),
        }];
      }),
    },
    {
      title: t("seekers"),
      rows: seekers.map((s) => ({
        key: `door:${s.requestId}:${s.unitId}`,
        name: s.name,
        detail: `${s.propertyName}, ${s.unitLabel} · ${birr(s.rent)}`,
        phone: s.phone,
        text: text(s.name, say("seekerText", { property: s.propertyName, unit: s.unitLabel, amount: sayBirr(s.rent) })),
      })),
    },
  ].filter((g) => g.rows.length > 0);

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5">
      <div className="grid gap-1">
        <Link href="/late" className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-primary">
          <ChevronLeft className="size-4" aria-hidden />
          {tLate("title")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
      </div>
      {groups.length === 0 ? <EmptyState icon={MessageSquareText} message={t("empty")} /> : (
        <>
          <PaperLang lang={paper} />
          <PhoneMessages groups={groups} scope={`rentals:${tenant.id}:${userId}`} today={today} lang={locale} />
        </>
      )}
    </div>
  );
}
