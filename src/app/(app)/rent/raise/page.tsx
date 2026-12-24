import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { raiseRentsAction } from "@/actions/corrections";
import { ActionForm } from "@/components/rentals/action-form";
import { SelectField } from "@/components/rentals/fields";
import { RaiseRents } from "@/components/rentals/raise-rents";
import type { Locale } from "@/i18n/config";
import { addisDay } from "@/lib/addis-time";
import { monthsAhead, type EthMonth } from "@/lib/corrections";
import { ETHIOPIAN_MONTHS, parseGregorian, toEthiopian } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { cn } from "@/lib/utils";
import { listPlannedRents } from "@/server/dal/corrections";
import { listRentedDoors } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";

/** A new rent for all renters of a building from one month on, instead of opening every renter. */
export default async function RaiseRentsPage({ searchParams }: { searchParams: Promise<{ property?: string }> }) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/rent");
  const now = toEthiopian(parseGregorian(addisDay()));
  const [{ property }, t, tFix, tRent, locale, rented, planned] = await Promise.all([
    searchParams, getTranslations("raise"), getTranslations("corrections"), getTranslations("rent"), getLocale() as Promise<Locale>, listRentedDoors(), listPlannedRents(now),
  ]);
  const buildings = [...new Map(rented.map((u) => [u.propertyId, u.propertyName]))].map(([id, name]) => ({ id, name }));
  const chosen = buildings.find((p) => p.id === property) ?? buildings[0];
  const rows = rented.filter((u) => u.propertyId === chosen?.id);
  const month = (m: EthMonth) => `${ETHIOPIAN_MONTHS[locale][m.month - 1]} ${m.year}`;
  const ahead = monthsAhead(now, 13);

  return (
    <div className="grid max-w-xl gap-4">
      <div className="grid gap-1">
        <Link href="/rent" className="inline-flex min-h-11 w-fit items-center text-sm font-semibold underline underline-offset-4">{tRent("back")}</Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      {!chosen ? <p>{t("nobody")}</p> : (
        <>
          {buildings.length > 1 ? (
            <nav aria-label={tRent("colProperty")} className="flex flex-wrap gap-2">
              {buildings.map((p) => (
                <Link key={p.id} href={`/rent/raise?property=${p.id}`} prefetch={false} aria-current={p.id === chosen.id ? "page" : undefined}
                  className={cn("flex min-h-11 min-w-0 items-center rounded-md border px-3 text-sm break-words", p.id === chosen.id ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card")}>
                  {p.name}
                </Link>
              ))}
            </nav>
          ) : null}
          <ActionForm key={chosen.id} action={raiseRentsAction} submitLabel={t("save")} className="grid gap-4">
            <input type="hidden" name="property" value={chosen.id} />
            <SelectField name="from" label={tFix("rentMonth")} options={ahead.map((m) => ({ value: `${m.year}-${m.month}`, label: month(m) }))} defaultValue={`${ahead[1].year}-${ahead[1].month}`} />
            <RaiseRents
              rows={rows.map((u) => ({
                lease: u.leaseId, name: u.tenantName, door: u.label, rent: u.rent,
                planned: planned.get(u.leaseId)?.map((c) => tFix("rentFrom", { month: month(c), amount: formatBirr(c.rent, locale) })).join(", ") ?? null,
              }))}
            />
          </ActionForm>
          <p className="text-sm text-muted-foreground">
            {t("tell")} <Link href="/messages" prefetch={false} className="font-semibold underline underline-offset-4">{t("tellLink")}</Link>
          </p>
        </>
      )}
    </div>
  );
}
