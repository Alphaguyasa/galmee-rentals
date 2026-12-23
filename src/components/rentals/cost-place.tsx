"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { selectClass } from "@/components/rentals/fields";
import { Label } from "@/components/ui/label";

type Place = { id: string; name: string; doors: { id: string; label: string }[] };

/** The property a cost is for and, when it is about one door, that door of the same property. */
export function CostPlace({ places }: { places: readonly Place[] }) {
  const t = useTranslations("costs");
  const [property, setProperty] = useState(places[0]?.id ?? "");
  const doors = places.find((p) => p.id === property)?.doors ?? [];
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor="cost-property">{t("property")}</Label>
        <select id="cost-property" name="property" value={property} onChange={(e) => setProperty(e.target.value)} className={selectClass}>
          {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="cost-unit">{t("door")}</Label>
        <select key={property} id="cost-unit" name="unit" defaultValue="" className={selectClass}>
          <option value="">{t("wholeProperty")}</option>
          {doors.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
        </select>
      </div>
    </>
  );
}
