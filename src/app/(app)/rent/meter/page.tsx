import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { meterBillsAction } from "@/actions/corrections";
import { ActionForm } from "@/components/rentals/action-form";
import { DateField } from "@/components/rentals/fields";
import { MeterBills } from "@/components/rentals/meter-bills";
import { addisDay } from "@/lib/addis-time";
import { shiftDay } from "@/lib/galmee/eth-calendar";
import { cn } from "@/lib/utils";
import { listLastReadings } from "@/server/dal/corrections";
import { listRentedDoors } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";
import { METER_KINDS } from "@/server/validation";

/** Bills from the meters of the doors of one building: each renter pays what his own meter counted. */
export default async function MeterPage({ searchParams }: { searchParams: Promise<{ property?: string; kind?: string }> }) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/rent");
  const [{ property, kind: asked }, t, tFix, tRent, rented] = await Promise.all([searchParams, getTranslations("meter"), getTranslations("corrections"), getTranslations("rent"), listRentedDoors()]);
  const kind = METER_KINDS.find((k) => k === asked) ?? "electricity";
  const buildings = [...new Map(rented.map((u) => [u.propertyId, u.propertyName]))].map(([id, name]) => ({ id, name }));
  const chosen = buildings.find((p) => p.id === property) ?? buildings[0];
  const rows = rented.filter((u) => u.propertyId === chosen?.id);
  const last = await listLastReadings(rows.map((u) => u.unitId), kind);
  const chip = (on: boolean) => cn("flex min-h-11 min-w-0 items-center rounded-md border px-3 text-sm break-words", on ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card");

  return (
    <div className="grid max-w-xl gap-4">
      <div className="grid gap-1">
        <Link href="/rent" className="inline-flex min-h-11 w-fit items-center text-sm font-semibold underline underline-offset-4">{tRent("back")}</Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      {!chosen ? <p>{t("nobody")}</p> : (
        <>
          <nav aria-label={tFix("billKind")} className="flex flex-wrap gap-2">
            {METER_KINDS.map((k) => <Link key={k} href={`/rent/meter?property=${chosen.id}&kind=${k}`} prefetch={false} aria-current={k === kind ? "page" : undefined} className={chip(k === kind)}>{tFix(`kinds.${k}`)}</Link>)}
          </nav>
          {buildings.length > 1 ? (
            <nav aria-label={tRent("colProperty")} className="flex flex-wrap gap-2">
              {buildings.map((p) => <Link key={p.id} href={`/rent/meter?property=${p.id}&kind=${kind}`} prefetch={false} aria-current={p.id === chosen.id ? "page" : undefined} className={chip(p.id === chosen.id)}>{p.name}</Link>)}
            </nav>
          ) : null}
          <ActionForm key={`${chosen.id}${kind}${[...last.readings.values()].join()}`} action={meterBillsAction} submitLabel={t("save")} className="grid gap-4">
            <input type="hidden" name="property" value={chosen.id} />
            <input type="hidden" name="kind" value={kind} />
            <MeterBills price={last.price} rows={rows.map((u) => ({ lease: u.leaseId, name: u.tenantName, door: u.label, before: last.readings.get(u.unitId) ?? null }))} />
            <DateField name="due" label={tFix("billDue")} defaultValue={shiftDay(addisDay(), 7)} />
          </ActionForm>
        </>
      )}
    </div>
  );
}
