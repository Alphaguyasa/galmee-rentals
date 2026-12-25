import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { CalendarDays, CircleCheck, Clock, FileText, Megaphone, Phone, TriangleAlert, Wrench, type LucideIcon } from "lucide-react";
import { CustomerTelegramCard } from "@/components/telegram/customer-telegram-card";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import { StatusBadge } from "@/components/galmee/status-badge";
import { endLeaseAction } from "@/actions/rentals";
import { ActionForm } from "@/components/rentals/action-form";
import { voidChargeAction } from "@/actions/corrections";
import { RentAndBills } from "@/components/rentals/rent-and-bills";
import { DepositSection } from "@/components/rentals/deposit-section";
import { LeaseTermForm } from "@/components/rentals/lease-term-form";
import { PaperLang } from "@/components/rentals/paper-lang";
import { PayFields } from "@/components/rentals/pay-fields";
import { PayForm } from "@/components/rentals/pay-form";
import { RenterEdit } from "@/components/rentals/renter-edit";
import { Field } from "@/components/rentals/field";
import { DateField } from "@/components/rentals/fields";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { addisDay } from "@/lib/addis-time";
import { ETHIOPIAN_MONTHS, formatEthiopianDate, parseGregorian, toEthiopian } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { getPaperLocale } from "@/lib/paper-locale";
import { usualAmounts } from "@/lib/rent-amounts";
import { cn } from "@/lib/utils";
import { getCorrections } from "@/server/dal/corrections";
import { listDepositMoves } from "@/server/dal/deposits";
import { getLease, type InvoiceRow } from "@/server/dal/rentals";
import { getLeaseTerm } from "@/server/dal/lease-terms";
import { countOpenRepairs } from "@/server/dal/repairs";
import { getSession } from "@/server/dal/session";
import { ShareTextButton } from "@/components/galmee/share-text-button";
import { balanceShareText } from "@/lib/galmee/balance-share";
import { PAY_METHODS, uuidParam } from "@/server/validation";

function invoiceState(i: InvoiceRow, today: string) {
  if (i.balance <= 0) return "paid" as const;
  if (i.dueOn < today) return "late" as const;
  return i.paid > 0 ? ("part" as const) : ("due" as const);
}

const STATE_TONE = { paid: "ok", late: "urgent", part: "warn", due: "neutral" } as const;
const STATE_ICON: Record<keyof typeof STATE_TONE, LucideIcon> = { paid: CircleCheck, late: TriangleAlert, part: Clock, due: Clock };

export default async function LeasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidParam.safeParse(id).success) notFound();
  const [lease, moves, fixes, tFix, t, tMethods, locale, { profile, tenant }] = await Promise.all([getLease(id), listDepositMoves(id), getCorrections(id), getTranslations("corrections"), getTranslations("lease"), getTranslations("methods"), getLocale() as Promise<Locale>, getSession()]);
  if (!lease) notFound();
  const tAd = await getTranslations("ad");
  const [term, tTerms, tProforma, paper, repairs, tRepairs] = await Promise.all([getLeaseTerm(id), getTranslations("terms"), getTranslations("proforma"), getPaperLocale(), countOpenRepairs(), getTranslations("repairs")]);
  const today = addisDay();
  const canManage = profile.role !== "staff";
  const active = lease.status === "active";
  const months = ETHIOPIAN_MONTHS[locale];
  const suggested = lease.overdue > 0 ? lease.overdue : lease.openBalance > 0 ? lease.openBalance : lease.monthlyRent;

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-6">
      <header className="grid gap-1">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{lease.tenantName}</h1>
        <p className="text-muted-foreground">
          {t("where", { property: lease.propertyName, unit: lease.unitLabel })}
          {active ? null : `, ${t("ended", { date: formatEthiopianDate(lease.endOn!, locale, { withEra: false }) })}`}
        </p>
        {lease.tenantPhone ? (
          <a href={`tel:${lease.tenantPhone}`} className={cn(buttonVariants({ variant: "outline" }), "mt-2 h-12 w-fit gap-2")}>
            <Phone aria-hidden className="size-4" />
            <span className="num">{lease.tenantPhone}</span>
          </a>
        ) : null}
        {active && repairs !== null ? (
          <Link href={`/repairs?unit=${lease.unitId}`} prefetch={false} className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 w-fit bg-card whitespace-normal")}>
            <Wrench className="size-4" aria-hidden />
            {tRepairs("doorLink")}
          </Link>
        ) : null}
        {canManage ? <RenterEdit lease={lease.id} name={lease.tenantName} phone={lease.tenantPhone} /> : null}
      </header>

      {lease.emptyUnitId ? (
        <section className="grid gap-3 rounded-md border border-primary bg-accent p-3">
          <p className="font-semibold">{t("unitEmpty", { unit: lease.unitLabel })}</p>
          <div className="flex flex-wrap gap-2">
            <Link href={`/units/${lease.emptyUnitId}/ad`} className={buttonVariants()}><Megaphone aria-hidden className="size-5" />{tAd("open")}</Link>
            <Link href={`/units/${lease.emptyUnitId}`} className={cn(buttonVariants({ variant: "outline" }), "bg-card")}>{t("newRenter")}</Link>
          </div>
        </section>
      ) : null}

      {lease.overdue > 0 ? (
        <MoneySummaryCard tone="owed" label={t("late")} figure={formatBirr(lease.overdue, locale)} sub={`${t("owes")}: ${formatBirr(lease.openBalance, locale)}`} />
      ) : (
        <MoneySummaryCard label={t("owes")} figure={formatBirr(lease.openBalance, locale)} />
      )}
      {lease.openBalance > 0 ? (
        <div className="grid justify-items-start gap-1">
          <PaperLang lang={paper} />
          <ShareTextButton
            lang={locale}
            text={balanceShareText({
              lang: paper,
              business: tenant.name,
              name: lease.tenantName,
              balance: lease.openBalance,
              entries: lease.payments.filter((p) => !fixes.cancelled.has(p.id)).map((p) => ({ at: p.createdAt, kind: "paid" as const, amount: p.amount })),
            })}
          />
        </div>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        <div>
          <dt className="text-sm text-muted-foreground">{t("rent")}</dt>
          <dd className="num">{formatBirr(lease.monthlyRent, locale)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">{t("nextDue")}</dt>
          <dd className="num">{lease.nextDueOn ? formatEthiopianDate(lease.nextDueOn, locale, { withEra: false }) : t("nothingDue")}</dd>
        </div>
        {active && term.until ? (
          <div>
            <dt className="text-sm text-muted-foreground">{tTerms("lastDay")}</dt>
            <dd className={cn("num", term.until < today && "font-semibold text-destructive")}>{formatEthiopianDate(term.until, locale, { withEra: false })}</dd>
          </div>
        ) : null}
        {lease.advance > 0 ? (
          <div>
            <dt className="text-sm text-muted-foreground">{t("prepaid")}</dt>
            <dd className="num font-semibold text-warn">{formatBirr(lease.advance, locale)}</dd>
          </div>
        ) : null}
      </dl>
      {active && canManage && term.known ? <LeaseTermForm lease={lease.id} until={term.until} startOn={lease.startOn} today={today} /> : null}

      {active || lease.openBalance > 0 ? (
        <section className="grid gap-3 rounded-md border bg-card p-3">
          <h2 className="text-xl font-bold">{t("takeRent")}</h2>
          <PayForm lease={lease.id} submitLabel={t("record")}>
            <PayFields
              key={`${lease.openBalance}:${lease.monthlyRent}`}
              start={String(suggested)}
              amounts={usualAmounts({ overdue: lease.overdue, owed: lease.openBalance, rent: lease.monthlyRent, active })}
              methods={PAY_METHODS.map((m) => ({ value: m, label: tMethods(m) }))}
            />
          </PayForm>
          {active ? <p className="text-sm text-muted-foreground">{t("advanceNote")}</p> : null}
        </section>
      ) : null}

      <section className="grid gap-2">
        <h2 className="text-xl font-bold">{t("schedule")}</h2>
        {lease.invoices.length === 0 ? (
          <EmptyState icon={CalendarDays} message={t("noInvoices")} />
        ) : (
          <ListSheet>
            {lease.invoices.map((i) => {
              const state = invoiceState(i, today);
              return (
                <ListRow
                  key={i.id}
                  title={i.kind === "rent" ? `${months[i.ethMonth - 1]} ${i.ethYear}` : tFix(`kinds.${i.kind}`)}
                  sub={
                    <>
                      <span className="num">{t("dueOn", { date: formatEthiopianDate(i.dueOn, locale, { withEra: false }) })}</span>
                      {i.note ? <span className="block break-words">{i.note}</span> : null}
                    </>
                  }
                  right={
                    <>
                      <span className="num font-semibold">{formatBirr(i.amount, locale)}</span>
                      <StatusBadge tone={STATE_TONE[state]} icon={STATE_ICON[state]}>
                        <span className="num">{t(`states.${state}`, { amount: formatBirr(i.balance, locale) })}</span>
                      </StatusBadge>
                    </>
                  }
                />
              );
            })}
          </ListSheet>
        )}
        {canManage
          ? lease.invoices
              .filter((i) => i.kind !== "rent" && i.paid === 0)
              .map((i) => (
                <details key={i.id} className="rounded-md border bg-card p-3">
                  <summary className="num cursor-pointer text-sm font-semibold">{tFix("billVoid", { kind: tFix(`kinds.${i.kind}`), amount: formatBirr(i.amount, locale) })}</summary>
                  <ActionForm action={voidChargeAction} submitLabel={tFix("billVoidYes")} variant="destructive" className="mt-3 grid gap-3">
                    <input type="hidden" name="invoice" value={i.id} />
                    <Field id={`void-${i.id}`} name="reason" label={tFix("why")} required />
                  </ActionForm>
                </details>
              ))
          : null}
      </section>

      <RentAndBills lease={lease.id} rent={lease.monthlyRent} fixes={fixes} now={toEthiopian(parseGregorian(today))} today={today} locale={locale} active={active} canManage={canManage} />

      {lease.payments.length > 0 ? (
        <section className="grid gap-2">
          <h2 className="text-xl font-bold">{t("payments")}</h2>
          <ListSheet>
            {lease.payments.map((p) => (
              <ListRow
                key={p.id}
                href={`/receipts/${p.id}`}
                title={<span className="num">{formatEthiopianDate(p.createdAt, locale, { withEra: false })}</span>}
                sub={
                  <>
                    {`${tMethods(p.method)}${p.reference ? `, ${p.reference}` : ""}`}
                    {fixes.cancelled.has(p.id) ? <span className="font-semibold text-destructive">{tFix("cancelled")}</span> : null}
                  </>
                }
                right={<span className={cn("num font-semibold", fixes.cancelled.has(p.id) ? "line-through" : "text-money-in")}>{formatBirr(p.amount, locale)}</span>}
              />
            ))}
          </ListSheet>
        </section>
      ) : null}

      {canManage ? (
        <div className="flex flex-wrap gap-2">
          <Link href={`/leases/${lease.id}/contract`} prefetch={false} className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 bg-card whitespace-normal")}>
            <FileText className="size-4" aria-hidden />
            {t("contract")}
          </Link>
          {active ? (
            <Link href={`/proforma?lease=${lease.id}`} prefetch={false} className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 bg-card whitespace-normal")}>
              <FileText className="size-4" aria-hidden />
              {tProforma("link")}
            </Link>
          ) : null}
          <Link href={`/leases/${lease.id}/handover`} prefetch={false} className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 bg-card whitespace-normal")}>
            <FileText className="size-4" aria-hidden />
            {t("handover")}
          </Link>
          {lease.overdue > 0 ? (
            <Link href={`/leases/${lease.id}/letter`} prefetch={false} className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 bg-card whitespace-normal")}>
              <FileText className="size-4" aria-hidden />
              {t("lateLetter")}
            </Link>
          ) : null}
        </div>
      ) : null}

      {lease.invoices.length > 0 || lease.payments.length > 0 ? (
        <Link href={`/leases/${lease.id}/statement`} prefetch={false} className={cn(buttonVariants({ variant: "outline" }), "w-fit bg-card")}>
          <FileText className="size-4" aria-hidden />
          {t("statement")}
        </Link>
      ) : null}

      <DepositSection lease={lease.id} moves={moves} agreed={lease.deposit} owed={lease.openBalance} ended={!active} today={today} locale={locale} canManage={canManage} />

      {active && lease.customerId ? <CustomerTelegramCard customerId={lease.customerId} phone={lease.tenantPhone} /> : null}

      {active && canManage ? (
        <section className="grid gap-3 rounded-md border p-3">
          <h2 className="font-semibold">{t("endTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("endNote")} {t("endLater")}</p>
          <ActionForm action={endLeaseAction} submitLabel={t("end")} variant="outline">
            <input type="hidden" name="lease" value={lease.id} />
            <DateField name="end" label={t("endDate")} defaultValue={today} min={lease.startOn} />
          </ActionForm>
        </section>
      ) : null}

      <Link href="/" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
        {t("back")}
      </Link>
    </div>
  );
}
