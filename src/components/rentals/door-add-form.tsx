"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { addUnitAction } from "@/actions/rentals";
import { ActionForm } from "@/components/rentals/action-form";
import { selectClass } from "@/components/rentals/fields";
import { BirrInput } from "@/components/galmee/birr-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { doorLabels } from "@/lib/door-labels";

/** One door or a whole building of them: what will be added stands under the field before it is saved. */
export function DoorAddForm({ properties, kinds, taken }: { properties: { id: string; name: string }[]; kinds: { value: string; label: string }[]; taken: { propertyId: string; label: string }[] }) {
  const t = useTranslations("settings");
  const birr = useTranslations("common")("birr");
  const [typed, setTyped] = useState("");
  const [property, setProperty] = useState(properties[0].id);
  const labels = typed.trim() ? doorLabels(typed) : null;
  const known = new Set(taken.filter((d) => d.propertyId === property).map((d) => d.label));
  const fresh = labels?.filter((l) => !known.has(l)) ?? [];
  const there = labels?.filter((l) => known.has(l)) ?? [];
  return (
    <ActionForm key={taken.length} clearOnDone action={addUnitAction} submitLabel={t("addUnit")} doneLabel={t("added")} className="grid gap-3 rounded-md border bg-card p-3">
      <div className="grid gap-2">
        <Label htmlFor="property">{t("property")}</Label>
        <select id="property" name="property" value={property} onChange={(e) => setProperty(e.target.value)} className={selectClass}>
          {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="label">{t("unitLabels")}</Label>
        <Input id="label" name="label" autoComplete="off" required maxLength={400} value={typed} onChange={(e) => setTyped(e.target.value)} aria-describedby="label-hint" />
        <p id="label-hint" className="text-sm break-words text-muted-foreground" aria-live="polite">
          {labels === null
            ? t(typed.trim() ? "unitLabelsWrong" : "unitLabelsHint")
            : [fresh.length > 1 ? t("doorsToAdd", { count: fresh.length, doors: fresh.join(", ") }) : "", there.length > 0 ? t("doorsThere", { doors: there.join(", ") }) : ""].filter(Boolean).join(" ")}
        </p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="kind">{t("kind")}</Label>
        <select id="kind" name="kind" defaultValue="room" className={selectClass}>
          {kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="rent">{t("monthlyRent")}</Label>
        <BirrInput id="rent" name="rent" unitLabel={birr} required />
      </div>
    </ActionForm>
  );
}
