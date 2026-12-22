import { getTranslations } from "next-intl/server";
import { addisDay } from "@/lib/addis-time";
import { parseGregorian, toEthiopian } from "@/lib/ethiopian-date";
import { billsCsv } from "@/lib/property-report";
import { parseEthMonth } from "@/lib/report-month";
import { listMonth } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";

/** The month's rent bills as CSV for owners and managers (same rows as the report screen). */
export async function GET(request: Request) {
  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") return new Response("Not found", { status: 404 });
  const url = new URL(request.url);
  const now = toEthiopian(parseGregorian(addisDay()));
  const { year, month } = parseEthMonth(url.searchParams.get("y"), url.searchParams.get("m"), { year: now.year, month: Math.min(now.month, 12) });
  const [rows, t, tFix] = await Promise.all([listMonth(year, month), getTranslations("rent"), getTranslations("corrections")]);
  const csv = billsCsv(rows.map((r) => ({ ...r, what: tFix(`kinds.${r.kind}`) })), t("csvHeader").split(","));
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="galmee-rentals-rent-${year}-${String(month).padStart(2, "0")}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
