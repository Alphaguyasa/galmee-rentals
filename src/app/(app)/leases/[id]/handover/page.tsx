import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronLeft } from "lucide-react";
import { PaperLang } from "@/components/rentals/paper-lang";
import { PrintButton } from "@/components/rentals/print-button";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { getPaperLocale } from "@/lib/paper-locale";
import { getLease } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

const PARTS = ["walls", "floor", "doors", "windows", "power", "water", "toilet", "kitchen", "furniture"] as const;

/** One sheet filled in by hand twice, on moving in and on leaving, so nobody argues about the deposit later. */
export default async function HandoverPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidParam.safeParse(id).success) notFound();
  // Paper in the renter's language; what stays on the screen in ours.
  const locale = await getPaperLocale();
  const ts = await getTranslations("handover");
  const [lease, { tenant }, t] = await Promise.all([getLease(id), getSession(), getTranslations({ locale, namespace: "handover" })]);
  if (!lease) notFound();
  const moments = ["in", "out"] as const;

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-4 print:max-w-none">
      <Link href={`/leases/${id}`} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-primary print:hidden">
        <ChevronLeft className="size-4" aria-hidden />
        {lease.tenantName}
      </Link>
      <p className="text-sm text-muted-foreground print:hidden">{ts("hint")}</p>
      <PaperLang lang={locale} />
      <article lang={locale} className="grid gap-5 rounded-md border bg-card p-4 md:p-8 print:border-0 print:p-8">
        <header className="grid gap-1 border-b pb-3">
          <p className="font-bold break-words">{tenant.name}</p>
          <h1 className="text-xl font-bold">{t("title")}</h1>
          <p className="num text-sm break-words">
            {t("where", { property: lease.propertyName, unit: lease.unitLabel })} · {lease.tenantName} · {t("since", { date: formatEthiopianDate(lease.startOn, locale) })}
          </p>
        </header>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="w-1/4 border p-2 text-left font-bold">{t("part")}</th>
              {moments.map((m) => (
                <th key={m} className="border p-2 text-left font-bold">{t(m)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...PARTS, "other"].map((p) => (
              <tr key={p}>
                <th scope="row" className="h-12 border p-2 text-left font-normal">{t(`parts.${p}`)}</th>
                <td className="border" />
                <td className="border" />
              </tr>
            ))}
            {(["keys", "powerMeter", "waterMeter", "date"] as const).map((p) => (
              <tr key={p}>
                <th scope="row" className="h-10 border p-2 text-left font-bold">{t(p)}</th>
                <td className="border" />
                <td className="border" />
              </tr>
            ))}
            {(["signLandlord", "signRenter"] as const).map((p) => (
              <tr key={p}>
                <th scope="row" className="h-14 border p-2 text-left font-bold">{t(p)}</th>
                <td className="border" />
                <td className="border" />
              </tr>
            ))}
          </tbody>
        </table>
      </article>
      <PrintButton label={ts("print")} />
    </div>
  );
}
