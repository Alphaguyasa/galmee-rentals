import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { addisDay } from "@/lib/addis-time";
import { monthDays } from "@/lib/costs";
import { ETHIOPIAN_MONTHS } from "@/lib/ethiopian-date";
import { isoToEth } from "@/lib/galmee/eth-calendar";
import { moneyBook } from "@/lib/galmee/money-book";
import { receivedByProperty } from "@/lib/rent-year";
import { parseEthMonth } from "@/lib/report-month";
import { monthKey, taxYear, taxYearOf } from "@/lib/tax-year";
import { buildXlsx } from "@/lib/xlsx";
import { listRentMoney } from "@/server/dal/cash-day";

/** Money received from renters as an Excel file for the accountant: one Ethiopian month (`y`, `m`), or a whole tax year (`tax`). */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const today = addisDay();
  const now = isoToEth(today);
  const tax = params.has("tax") ? parseEthMonth(params.get("tax"), "1", { year: taxYearOf(today), month: 1 }).year : null;
  const one = parseEthMonth(params.get("y"), params.get("m"), { year: now.year, month: Math.min(now.month, 12) });
  const range = tax === null ? monthDays(one.year, one.month) : taxYear(tax);
  const money = await listRentMoney(range.from, range.to);
  if (!money) return new Response(null, { status: 404 });
  const [t, tMethods, locale] = await Promise.all([getTranslations("rentYear"), getTranslations("methods"), getLocale() as Promise<Locale>]);
  const sheets = moneyBook(
    locale,
    money.map((p) => ({ ...p, forWhat: [p.propertyName, p.door, p.tenantName].filter(Boolean).join(" · ") })),
    (key) => (tMethods.has(key) ? tMethods(key) : key),
  );
  // The month of money that came in between Sene 30 and Hamle 1 is the one of its day, so Pagume has a column of its own.
  const months = tax === null ? [one, ...(one.month === 12 ? [{ year: one.year, month: 13 }] : [])] : taxYear(tax).months;
  const byProperty = receivedByProperty(money, months.map((m) => ({ key: monthKey(m), name: `${ETHIOPIAN_MONTHS[locale][m.month - 1]} ${m.year}` })), (day) => monthKey(isoToEth(day)), t("total"), t("property"));
  const name = tax === null ? monthKey(one) : `tax-year-${tax}`;
  return new Response(buildXlsx([{ name: t("byProperty"), rows: byProperty }, ...sheets]).buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="rent-received-${name}.xlsx"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
