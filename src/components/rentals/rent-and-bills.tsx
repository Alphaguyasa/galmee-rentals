import { getTranslations } from "next-intl/server";
import { addChargeAction, changeRentAction } from "@/actions/corrections";
import { ActionForm } from "@/components/rentals/action-form";
import { BirrField } from "@/components/rentals/birr-field";
import { Field } from "@/components/rentals/field";
import { DateField, SelectField } from "@/components/rentals/fields";
import type { Locale } from "@/i18n/config";
import { CHARGE_KINDS, monthsAhead, rentSteps, type EthMonth } from "@/lib/corrections";
import { ETHIOPIAN_MONTHS } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import type { LeaseCorrections } from "@/server/dal/corrections";

/** The rents so far and to come, and (owner and manager) a new rent or a water, electricity or other bill. */
export async function RentAndBills({
  lease,
  rent,
  fixes,
  now,
  today,
  locale,
  active,
  canManage,
}: {
  lease: string;
  rent: number;
  fixes: LeaseCorrections;
  now: EthMonth;
  today: string;
  locale: Locale;
  active: boolean;
  canManage: boolean;
}) {
  const t = await getTranslations("corrections");
  const month = (m: EthMonth) => `${ETHIOPIAN_MONTHS[locale][m.month - 1]} ${m.year}`;
  const { first, steps } = rentSteps(fixes.rents);
  return (
    <section className="grid grid-cols-1 gap-3" aria-labelledby="rent-and-bills">
      <h2 id="rent-and-bills" className="text-xl font-bold">{t("title")}</h2>
      {first !== null && steps.length > 0 ? (
        <ul className="num grid gap-1 rounded-md border bg-card p-3 text-sm">
          <li>{t("rentFirst", { amount: formatBirr(first, locale) })}</li>
          {steps.map((s) => <li key={`${s.year}-${s.month}`}>{t("rentFrom", { month: month(s), amount: formatBirr(s.rent, locale) })}</li>)}
        </ul>
      ) : null}
      {canManage && active ? (
        <details className="rounded-md border bg-card p-3">
          <summary className="cursor-pointer font-semibold">{t("rentOpen")}</summary>
          <p className="my-3 text-sm text-muted-foreground">{t("rentHint")}</p>
          <ActionForm action={changeRentAction} submitLabel={t("rentSave")} doneLabel={t("saved")} className="grid gap-3">
            <input type="hidden" name="lease" value={lease} />
            <BirrField id="new-rent" name="rent" label={t("rentNew")} required defaultValue={String(rent)} />
            <SelectField name="from" label={t("rentMonth")} options={monthsAhead(now, 13).map((m) => ({ value: `${m.year}-${m.month}`, label: month(m) }))} defaultValue={monthsAhead(now, 2).map((m) => `${m.year}-${m.month}`)[1]} />
          </ActionForm>
        </details>
      ) : null}
      {canManage ? (
        <details className="rounded-md border bg-card p-3">
          <summary className="cursor-pointer font-semibold">{t("billOpen")}</summary>
          <p className="my-3 text-sm text-muted-foreground">{t("billHint")}</p>
          <ActionForm clearOnDone action={addChargeAction} submitLabel={t("billSave")} doneLabel={t("saved")} className="grid gap-3">
            <input type="hidden" name="lease" value={lease} />
            <SelectField id="charge-kind" name="kind" label={t("billKind")} options={CHARGE_KINDS.map((k) => ({ value: k, label: t(`kinds.${k}`) }))} />
            <BirrField id="charge-amount" name="amount" label={t("billAmount")} required />
            <DateField name="due" label={t("billDue")} defaultValue={today} />
            <Field id="charge-note" name="note" label={t("billNote")} />
          </ActionForm>
        </details>
      ) : null}
    </section>
  );
}
