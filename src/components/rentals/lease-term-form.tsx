import { getTranslations } from "next-intl/server";
import { clearLeaseTermAction, setLeaseTermAction } from "@/actions/corrections";
import { ActionForm } from "@/components/rentals/action-form";
import { DateField } from "@/components/rentals/fields";
import { shiftDay } from "@/lib/galmee/eth-calendar";

/** The last day of the contract: written down, moved on when a new one is agreed, or taken off. */
export async function LeaseTermForm({ lease, until, startOn, today }: { lease: string; until: string | null; startOn: string; today: string }) {
  const t = await getTranslations("terms");
  // An Ethiopian year from now (or from the old last day), which is what most contracts are made for.
  const next = shiftDay(until && until > today ? until : today, 365);
  return (
    <details className="rounded-md border bg-card p-3">
      <summary className="cursor-pointer font-semibold">{t(until ? "change" : "set")}</summary>
      <ActionForm key={until ?? ""} action={setLeaseTermAction} submitLabel={t("save")} doneLabel={t("saved")} className="mt-3 grid gap-3">
        <input type="hidden" name="lease" value={lease} />
        <DateField name="until" label={t("lastDay")} defaultValue={next} min={shiftDay(startOn, 1)} />
      </ActionForm>
      {until ? (
        <ActionForm action={clearLeaseTermAction} submitLabel={t("clear")} variant="outline" size="sm" className="mt-3 grid justify-items-start gap-2">
          <input type="hidden" name="lease" value={lease} />
        </ActionForm>
      ) : null}
    </details>
  );
}
