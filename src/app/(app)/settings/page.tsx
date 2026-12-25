import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, CreditCard, FileSpreadsheet, Send, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { saveAutoRemindersAction } from "@/actions/deposits";
import { addPropertyAction, updatePropertyAction, updateUnitAction } from "@/actions/rentals";
import { ActionForm } from "@/components/rentals/action-form";
import { BirrField } from "@/components/rentals/birr-field";
import { DoorAddForm } from "@/components/rentals/door-add-form";
import { Field } from "@/components/rentals/field";
import { SelectField } from "@/components/rentals/fields";
import type { Locale } from "@/i18n/config";
import { subscriptionStrings } from "@/lib/galmee/billing-payments";
import { formatBirr } from "@/lib/money";
import { getAutoReminders } from "@/server/dal/deposits";
import { listDoors, listProperties } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";
import { UNIT_KINDS } from "@/server/validation";

export default async function SettingsPage() {
  const { profile } = await getSession();
  if (profile.role === "staff") redirect("/");
  const [t, tKinds, locale, properties, doors, autoReminders] = await Promise.all([getTranslations("settings"), getTranslations("unitKinds"), getLocale() as Promise<Locale>, listProperties(), listDoors(), getAutoReminders()]);
  const tTelegram = await getTranslations("telegram");
  const kindOptions = UNIT_KINDS.map((k) => ({ value: k, label: tKinds(k) }));

  return (
    <div className="grid max-w-2xl gap-8">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <Link href="/staff" className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 font-semibold md:max-w-md">
        <Users className="size-5 text-muted-foreground" aria-hidden />
        <span className="flex-1">{t("staffLink")}</span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>
      <Link href="/telegram" prefetch={false} className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 font-semibold md:max-w-md">
        <Send className="size-5 text-muted-foreground" aria-hidden />
        <span className="flex-1">{tTelegram("link")}</span>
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
            <li key={p.id} className="grid gap-2 border-b py-3">
              <details>
                <summary className="cursor-pointer">
                  <span className="font-medium">{p.name}</span>
                  {p.address ? <span className="block text-sm text-muted-foreground">{p.address}</span> : null}
                </summary>
                <ActionForm action={updatePropertyAction} submitLabel={t("save")} doneLabel={t("saved")} className="mt-3 grid gap-3 rounded-md border bg-card p-3">
                  <input type="hidden" name="property" value={p.id} />
                  <Field id={`name-${p.id}`} name="name" label={t("propertyName")} required defaultValue={p.name} />
                  <Field id={`address-${p.id}`} name="address" label={t("address")} defaultValue={p.address ?? ""} />
                </ActionForm>
              </details>
              <ul className="grid gap-1 pl-3">
                {doors
                  .filter((u) => u.propertyId === p.id)
                  .map((u) => (
                    <li key={u.id}>
                      <details>
                        <summary className="num min-h-11 cursor-pointer content-center text-sm text-muted-foreground">
                          {u.label}, {tKinds(u.kind)}, {formatBirr(u.monthlyRent, locale)}
                          {u.active ? "" : ` · ${t("doorOff")}`}
                        </summary>
                        <ActionForm action={updateUnitAction} submitLabel={t("save")} doneLabel={t("saved")} className="my-2 grid gap-3 rounded-md border bg-card p-3">
                          <input type="hidden" name="unit" value={u.id} />
                          <Field id={`label-${u.id}`} name="label" label={t("unitLabel")} required defaultValue={u.label} />
                          <SelectField id={`kind-${u.id}`} name="kind" label={t("kind")} defaultValue={u.kind} options={kindOptions} />
                          <BirrField id={`rent-${u.id}`} name="rent" label={t("rentAsked")} required defaultValue={String(u.monthlyRent)} />
                          <SelectField id={`active-${u.id}`} name="active" label={t("doorState")} defaultValue={String(u.active)} options={[{ value: "true", label: t("doorOn") }, { value: "false", label: t("doorOff") }]} />
                        </ActionForm>
                      </details>
                    </li>
                  ))}
              </ul>
            </li>
          ))}
        </ul>
        <ActionForm clearOnDone action={addPropertyAction} submitLabel={t("addProperty")} doneLabel={t("added")} className="grid gap-3 rounded-md border bg-card p-3">
          <Field name="name" label={t("propertyName")} required />
          <Field name="address" label={t("address")} />
        </ActionForm>
      </section>

      {properties.length > 0 ? (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">{t("units")}</h2>
          <DoorAddForm properties={properties} kinds={kindOptions} taken={doors.map(({ propertyId, label }) => ({ propertyId, label }))} />
        </section>
      ) : null}
    </div>
  );
}
