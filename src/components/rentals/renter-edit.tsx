import { getTranslations } from "next-intl/server";
import { updateRenterAction } from "@/actions/rentals";
import { ActionForm } from "@/components/rentals/action-form";
import { Field } from "@/components/rentals/field";

/** Correct a renter's name or phone (owner and manager). */
export async function RenterEdit({ lease, name, phone }: { lease: string; name: string; phone: string | null }) {
  const t = await getTranslations("lease");
  return (
    <details className="mt-2 rounded-md border bg-card p-3">
      <summary className="cursor-pointer font-semibold">{t("edit")}</summary>
      <ActionForm action={updateRenterAction} submitLabel={t("editSave")} doneLabel={t("editSaved")} className="mt-3 grid gap-3">
        <input type="hidden" name="lease" value={lease} />
        <Field id="edit-name" name="name" label={t("name")} required defaultValue={name} />
        <Field id="edit-phone" name="phone" label={t("phone")} type="tel" inputMode="tel" defaultValue={phone ?? ""} />
      </ActionForm>
    </details>
  );
}
