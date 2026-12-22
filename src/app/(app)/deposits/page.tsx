import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, PiggyBank } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { listHeldDeposits, type HeldDeposit } from "@/server/dal/deposits";
import { getSession } from "@/server/dal/session";

/** Money that belongs to the renters: every deposit still held, those who already left first. Owner and manager. */
export default async function DepositsPage() {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const [rows, t, tNav, locale] = await Promise.all([listHeldDeposits(), getTranslations("deposit"), getTranslations("nav"), getLocale() as Promise<Locale>]);
  const birr = (n: number) => formatBirr(n, locale);
  const total = rows.reduce((s, r) => s + Math.round(r.held * 100), 0) / 100;
  const left = rows.filter((r) => !r.active);
  const here = rows.filter((r) => r.active);
  const list = (items: HeldDeposit[]) => (
    <ListSheet>
      {items.map((r) => (
        <ListRow
          key={r.leaseId}
          href={`/leases/${r.leaseId}#deposit`}
          title={r.tenantName}
          sub={
            <>
              <span>{r.door}</span>
              {!r.active && r.endOn ? <span className="num">{t("leftOn", { date: formatEthiopianDate(r.endOn, locale, { withEra: false }) })}</span> : null}
            </>
          }
          right={<span className="num font-semibold">{birr(r.held)}</span>}
        />
      ))}
    </ListSheet>
  );

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5">
      <div className="grid gap-1">
        <Link href="/rent" className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-primary">
          <ChevronLeft className="size-4" aria-hidden />
          {tNav("rent")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("allTitle")}</h1>
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={PiggyBank} message={t("allNone")} />
      ) : (
        <>
          <MoneySummaryCard label={t("allHeld")} figure={birr(total)} sub={t("allCount", { count: rows.length })} />
          {left.length > 0 ? (
            <section className="grid gap-2">
              <h2 className="text-lg font-bold">{t("allLeft")}</h2>
              {list(left)}
            </section>
          ) : null}
          {here.length > 0 ? (
            <section className="grid gap-2">
              <h2 className="text-lg font-bold">{t("allHere")}</h2>
              {list(here)}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
