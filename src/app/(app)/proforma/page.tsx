import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { ProformaMaker } from "@/components/galmee/proforma-maker";
import type { Locale } from "@/i18n/config";
import { addisDay } from "@/lib/addis-time";
import { isoToEth } from "@/lib/galmee/eth-calendar";
import { newProforma, proformaNumber, proformaStrings } from "@/lib/galmee/proforma";
import { getPaperLocale } from "@/lib/paper-locale";
import { getLease, getUnit, listUnits } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

/** The written offer an office needs before it pays rent: for an empty door, or for a renter who pays some months ahead. */
export default async function ProformaPage({ searchParams }: { searchParams: Promise<{ unit?: string; lease?: string }> }) {
  const params = await searchParams;
  const id = (v: string | undefined) => (uuidParam.safeParse(v).success ? v! : null);
  const today = addisDay();
  const [{ tenant, userId }, unit, lease, doors, t, locale, paper] = await Promise.all([
    getSession(), id(params.unit) ? getUnit(params.unit!) : null, id(params.lease) ? getLease(params.lease!) : null, listUnits("", "all"), getTranslations("terms"), getLocale() as Promise<Locale>, getPaperLocale(),
  ]);
  const p = await getTranslations({ locale: paper, namespace: "proforma" });
  const line = (property: string, door: string) => p("line", { property, unit: door });
  const s = proformaStrings(locale);
  const start = newProforma({
    source: lease ? `lease:${lease.id}` : unit ? `unit:${unit.id}` : "",
    number: proformaNumber(isoToEth(today), 1),
    customer: lease?.tenantName,
    lang: paper,
    lines: lease ? [{ name: line(lease.propertyName, lease.unitLabel), qty: "3", price: String(lease.monthlyRent) }] : unit ? [{ name: line(unit.propertyName, unit.label), qty: "3", price: String(unit.monthlyRent) }] : undefined,
  });
  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5 print:max-w-none">
      <div className="grid gap-1 print:hidden">
        <Link href={lease ? `/leases/${lease.id}` : unit ? `/units/${unit.id}` : "/"} className="inline-flex min-h-11 w-fit items-center gap-2 text-sm text-primary">
          <ArrowLeft className="size-4" aria-hidden />
          {lease?.tenantName ?? (unit ? `${unit.propertyName}, ${unit.label}` : t("back"))}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{s.title}</h1>
        <p className="text-muted-foreground">{s.intro}</p>
      </div>
      <ProformaMaker
        lang={locale}
        scope={`rentals:${tenant.id}:${userId}`}
        today={today}
        business={{ name: tenant.name, logoUrl: tenant.logoUrl }}
        start={start}
        prices={doors.filter((d) => d.monthlyRent > 0).map((d) => ({ name: line(d.propertyName, d.label), price: d.monthlyRent }))}
      />
    </div>
  );
}
