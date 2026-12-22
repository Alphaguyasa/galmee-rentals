import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronLeft } from "lucide-react";
import { RentalImport } from "@/components/rentals/rental-import";
import { addisDay } from "@/lib/addis-time";
import { getSession } from "@/server/dal/session";

/** The import action runs on this page; a full file needs more than the default time. */
export const maxDuration = 60;

/** Bring an existing rent book in from Excel. Owner and manager only. */
export default async function ImportPage() {
  const [{ profile }, t] = await Promise.all([getSession(), getTranslations("rentalImport")]);
  if (profile.role === "staff") redirect("/");
  return (
    <div className="grid max-w-xl grid-cols-1 gap-4">
      <div className="grid gap-1">
        <Link href="/settings" className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground"><ChevronLeft className="size-4" aria-hidden />{t("back")}</Link>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <RentalImport today={addisDay()} />
    </div>
  );
}
