import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronLeft } from "lucide-react";
import { PaperLang } from "@/components/rentals/paper-lang";
import { PrintButton } from "@/components/rentals/print-button";
import { addisDay } from "@/lib/addis-time";
import { depositTotals } from "@/lib/deposit";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { getPaperLocale } from "@/lib/paper-locale";
import { listDepositMoves } from "@/server/dal/deposits";
import { getLease } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

/** The deposit on paper for the renter and the landlord to sign: received, kept with the reason, given back, still held. */
export default async function DepositSlipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidParam.safeParse(id).success) notFound();
  // Paper in the renter's language; what stays on the screen in ours.
  const locale = await getPaperLocale();
  const ts = await getTranslations("deposit");
  const [lease, moves, { tenant }, t, tl] = await Promise.all([
    getLease(id),
    listDepositMoves(id),
    getSession(),
    getTranslations({ locale, namespace: "deposit" }),
    getTranslations({ locale, namespace: "lease" }),
  ]);
  const live = moves.filter((m) => !m.voided);
  if (!lease || live.length === 0) notFound();
  const totals = depositTotals(live);
  const birr = (n: number) => formatBirr(n, locale);
  const date = (d: string) => formatEthiopianDate(d, locale);

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-4">
      <Link href={`/leases/${id}#deposit`} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-primary print:hidden">
        <ChevronLeft className="size-4" aria-hidden />
        {lease.tenantName}
      </Link>
      <PaperLang lang={locale} />
      <article lang={locale} className="grid gap-5 rounded-md border bg-card p-4 md:p-8 print:border-0 print:p-14">
        <header className="flex flex-wrap items-baseline justify-between gap-2 border-b pb-3">
          <p className="text-xl font-bold break-words">{tenant.name}</p>
          <p className="num text-sm">{date(addisDay())}</p>
        </header>
        <div className="grid gap-1">
          <h1 className="text-xl font-bold">{t("slipTitle")}</h1>
          <p className="font-semibold break-words">{lease.tenantName}</p>
          <p className="text-muted-foreground">{tl("where", { property: lease.propertyName, unit: lease.unitLabel })}</p>
          <p className="num text-sm">{lease.endOn && lease.status !== "active" ? t("fromTo", { from: date(lease.startOn), to: date(lease.endOn) }) : t("from", { from: date(lease.startOn) })}</p>
        </div>
        <table className="w-full text-left text-sm">
          <tbody>
            {live.map((m) => (
              <tr key={m.id} className="border-b align-top">
                <td className="num py-2 pr-2 whitespace-nowrap">{formatEthiopianDate(m.day, locale, { withEra: false })}</td>
                <th scope="row" className="py-2 pr-2 font-medium">
                  {t(`kinds.${m.kind}`)}
                  {m.note ? <span className="block font-normal break-words text-muted-foreground">{m.note}</span> : null}
                </th>
                <td className="num py-2 text-right whitespace-nowrap">
                  {m.kind === "received" ? "" : "−"}
                  {birr(m.amount)}
                </td>
              </tr>
            ))}
            <tr className="font-bold">
              <td />
              <th scope="row" className="py-2">{t("held")}</th>
              <td className="num py-2 text-right whitespace-nowrap">{birr(totals.held)}</td>
            </tr>
          </tbody>
        </table>
        <div className="grid grid-cols-2 gap-8 pt-14">
          <p className="border-t border-foreground pt-1 text-sm">{t("renterSignature")}</p>
          <p className="border-t border-foreground pt-1 text-sm">{t("landlordSignature")}</p>
        </div>
      </article>
      <PrintButton label={ts("print")} />
    </div>
  );
}
