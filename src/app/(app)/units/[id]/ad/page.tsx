import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronLeft } from "lucide-react";
import { AdMakerLoader } from "@/components/rentals/ad-maker-loader";
import { addisDay } from "@/lib/addis-time";
import { UNIT_KINDS } from "@/lib/vacancy-ad";
import { getAdContact, getUnit } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

/** "For rent" post for an empty unit: text and picture to share from the phone. */
export default async function UnitAdPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidParam.safeParse(id).success) notFound();
  const [unit, contact, t, { tenant }] = await Promise.all([getUnit(id), getAdContact(id), getTranslations("ad"), getSession()]);
  if (!unit) notFound();
  // A let unit is never advertised.
  if (unit.leaseId) redirect(`/leases/${unit.leaseId}`);
  const today = addisDay();
  return (
    <div className="grid max-w-4xl gap-4">
      <div className="grid gap-1">
        <Link href={`/units/${id}`} className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground"><ChevronLeft className="size-4" aria-hidden />{unit.propertyName}, {unit.label}</Link>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <AdMakerLoader
        unit={unit.id}
        kind={UNIT_KINDS.find((k) => k === unit.kind) ?? "house"}
        business={tenant.name}
        today={today}
        start={{ rooms: null, place: contact.address ?? "", rent: unit.monthlyRent, negotiable: false, availableFrom: today, amenities: [], phone: contact.phone ?? "" }}
      />
    </div>
  );
}
