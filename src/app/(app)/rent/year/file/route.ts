import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { addisDay } from "@/lib/addis-time";
import { ETHIOPIAN_MONTHS } from "@/lib/ethiopian-date";
import { isoToEth } from "@/lib/galmee/eth-calendar";
import { rentYear, rentYearSheet } from "@/lib/rent-year";
import { parseEthMonth } from "@/lib/report-month";
import { buildXlsx } from "@/lib/xlsx";
import { listYearRents } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";

/** The rents of an Ethiopian year as an Excel file (owner and managers). */
export async function GET(request: Request) {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") return new Response(null, { status: 404 });
  const today = addisDay();
  const { year } = parseEthMonth(new URL(request.url).searchParams.get("y"), "1", { year: isoToEth(today).year, month: 1 });
  const [bills, t, locale] = await Promise.all([listYearRents(year), getTranslations("rentYear"), getLocale() as Promise<Locale>]);
  const rows = rentYearSheet(rentYear(bills, today), { property: t("property"), door: t("door"), renter: t("renter"), paid: t("paid"), owed: t("owed"), total: t("total"), monthName: (m) => ETHIOPIAN_MONTHS[locale][m - 1] });
  return new Response(buildXlsx([{ name: `${t("sheet")} ${year}`, rows }]).buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="rents-${year}.xlsx"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
