import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { sharedBillAction } from "@/actions/corrections";
import { ActionForm } from "@/components/rentals/action-form";
import { BillSplit } from "@/components/rentals/bill-split";
import { Field } from "@/components/rentals/field";
import { DateField, SelectField } from "@/components/rentals/fields";
import { addisDay } from "@/lib/addis-time";
import { CHARGE_KINDS } from "@/lib/corrections";
import { shiftDay } from "@/lib/galmee/eth-calendar";
import { cn } from "@/lib/utils";
import { listProperties, listUnits } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";

/** One bill of a whole building, split over its renters: one water meter, one electricity meter, a guard, a cleaner. */
export default async function SharedBillPage({ searchParams }: { searchParams: Promise<{ property?: string }> }) {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/rent");
  const [{ property }, t, tFix, tRent, units, properties] = await Promise.all([
    searchParams, getTranslations("sharedBill"), getTranslations("corrections"), getTranslations("rent"), listUnits("", "all"), listProperties(),
  ]);
  const rented = units.filter((u) => u.leaseId);
  const buildings = properties.filter((p) => rented.some((u) => u.propertyId === p.id));
  const chosen = buildings.find((p) => p.id === property) ?? buildings[0];
  const renters = rented.filter((u) => u.propertyId === chosen?.id).map((u) => ({ lease: u.leaseId!, name: u.tenantName ?? "", door: u.label }));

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
                <Link key={p.id} href={`/rent/bill?property=${p.id}`} prefetch={false} aria-current={p.id === chosen.id ? "page" : undefined}
                  className={cn("flex min-h-11 min-w-0 items-center rounded-md border px-3 text-sm break-words", p.id === chosen.id ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card")}>
                  {p.name}
                </Link>
              ))}
            </nav>
          ) : null}
          <ActionForm key={chosen.id} clearOnDone action={sharedBillAction} submitLabel={t("save", { count: renters.length })} className="grid gap-4">
            <input type="hidden" name="property" value={chosen.id} />
            <SelectField name="kind" label={tFix("billKind")} options={CHARGE_KINDS.map((k) => ({ value: k, label: tFix(`kinds.${k}`) }))} />
            <BillSplit renters={renters} />
            <DateField name="due" label={tFix("billDue")} defaultValue={shiftDay(addisDay(), 7)} />
            <Field name="note" label={tFix("billNote")} />
          </ActionForm>
        </>
      )}
    </div>
  );
}
