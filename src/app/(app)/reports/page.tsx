import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { RentalsReportsView } from "@/components/rentals/reports-view";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { getSession } from "@/server/dal/session";

/** Owners and managers: rent collected, bills due and who owes, for today, this week, this Ethiopian month or any days. */
export default async function ReportsPage() {
  const { profile, tenant } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") notFound();
  const [t, locale] = await Promise.all([getTranslations("reports"), getLocale()]);
  return (
    <div className="grid gap-4">
      <Link href="/rent" className="flex h-11 items-center gap-2 justify-self-start text-sm text-primary print:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <div className="grid gap-1 print:hidden">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      <RentalsReportsView lang={locale} today={addisDay()} business={tenant.name} />
    </div>
  );
}
