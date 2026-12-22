import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, CreditCard, FileSpreadsheet, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { saveAutoRemindersAction } from "@/actions/deposits";
import { addPropertyAction, addUnitAction } from "@/actions/rentals";
import { ActionForm } from "@/components/rentals/action-form";
import { BirrField } from "@/components/rentals/birr-field";
import { Field } from "@/components/rentals/field";
import { SelectField } from "@/components/rentals/fields";
import type { Locale } from "@/i18n/config";
import { subscriptionStrings } from "@/lib/galmee/billing-payments";
import { formatBirr } from "@/lib/money";
import { getAutoReminders } from "@/server/dal/deposits";
import { listProperties, listUnits } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";
import { UNIT_KINDS } from "@/server/validation";

export default async function SettingsPage() {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const [t, tKinds, locale, properties, units, autoReminders] = await Promise.all([getTranslations("settings"), getTranslations("unitKinds"), getLocale() as Promise<Locale>, listProperties(), listUnits("", "all"), getAutoReminders()]);
  const kindOptions = UNIT_KINDS.map((k) => ({ value: k, label: tKinds(k) }));

  return (
    <div className="grid max-w-2xl gap-8">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <Link href="/staff" className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 font-semibold md:max-w-md">
        <Users className="size-5 text-muted-foreground" aria-hidden />
        <span className="flex-1">{t("staffLink")}</span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>
      <Link href="/settings/import" className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 font-semibold md:max-w-md">
        <FileSpreadsheet className="size-5 text-muted-foreground" aria-hidden />
        <span className="flex-1">{t("importLink")}</span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>
      <Link href="/subscription" className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 font-semibold md:max-w-md">
        <CreditCard className="size-5 text-muted-foreground" aria-hidden />
        <span className="flex-1">{subscriptionStrings(locale).title}</span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>

      <section className="grid gap-2 md:max-w-md" aria-labelledby="auto">
        <h2 id="auto" className="text-lg font-semibold">{t("autoTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("autoBills")}</p>
        <ActionForm key={String(autoReminders)} action={saveAutoRemindersAction} submitLabel={t("autoSave")} doneLabel={t("autoSaved")} className="grid gap-3 rounded-md border bg-card p-3">
          <label className="flex min-h-12 cursor-pointer items-start gap-3">
            <input type="checkbox" name="reminders" defaultChecked={autoReminders} className="mt-0.5 size-6 shrink-0 accent-primary" />
            <span className="grid gap-0.5">
              <span className="font-semibold">{t("autoReminders")}</span>
              <span className="text-sm text-muted-foreground">{t("autoRemindersHint")}</span>
            </span>
          </label>
        </ActionForm>
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">{t("properties")}</h2>
        {properties.length === 0 ? <p className="text-muted-foreground">{t("noProperties")}</p> : null}
        <ul>
          {properties.map((p) => (
            <li key={p.id} className="border-b py-2">
              <span className="font-medium">{p.name}</span>
              {p.address ? <span className="block text-sm text-muted-foreground">{p.address}</span> : null}
              <ul className="num mt-1 text-sm text-muted-foreground">
                {units
                  .filter((u) => u.propertyId === p.id)
                  .map((u) => (
                    <li key={u.id}>
                      {u.label}, {tKinds(u.kind)}, {formatBirr(u.monthlyRent, locale)}
                    </li>
                  ))}
              </ul>
            </li>
          ))}
        </ul>
        <ActionForm action={addPropertyAction} submitLabel={t("addProperty")} doneLabel={t("added")} className="grid gap-3 rounded-md border bg-card p-3">
          <Field name="name" label={t("propertyName")} required />
          <Field name="address" label={t("address")} />
        </ActionForm>
      </section>

      {properties.length > 0 ? (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">{t("units")}</h2>
          <ActionForm action={addUnitAction} submitLabel={t("addUnit")} doneLabel={t("added")} className="grid gap-3 rounded-md border bg-card p-3">
            <SelectField name="property" label={t("property")} options={properties.map((p) => ({ value: p.id, label: p.name }))} />
            <Field name="label" label={t("unitLabel")} required />
            <SelectField name="kind" label={t("kind")} defaultValue="room" options={kindOptions} />
            <BirrField name="rent" label={t("monthlyRent")} required />
          </ActionForm>
        </section>
      ) : null}
    </div>
  );
}
