import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronLeft } from "lucide-react";
import { PaperLang } from "@/components/rentals/paper-lang";
import { PrintButton } from "@/components/rentals/print-button";
import { addisDay } from "@/lib/addis-time";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { getPaperLocale } from "@/lib/paper-locale";
import { getLeaseTerm } from "@/server/dal/lease-terms";
import { getLease } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

const RULES = ["pay", "bills", "care", "sublet", "repairs", "leave", "deposit"] as const;

/** The rental on paper for both to sign. A starting point: every line can be left off, and there is room to write. */
export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidParam.safeParse(id).success) notFound();
  const { profile, tenant } = await getSession();
  if (profile.role === "staff") redirect(`/leases/${id}`);
  // Paper in the renter's language; what stays on the screen in ours.
  const locale = await getPaperLocale();
  const ts = await getTranslations("contract");
  const [lease, term, t] = await Promise.all([getLease(id), getLeaseTerm(id), getTranslations({ locale, namespace: "contract" })]);
  if (!lease) notFound();
  const date = (d: string) => formatEthiopianDate(d, locale);
  const birr = (n: number) => formatBirr(n, locale);
  const facts: [string, string][] = [
    [t("landlord"), tenant.name],
    [t("renter"), lease.tenantName],
    ...(lease.tenantPhone ? [[t("phone"), lease.tenantPhone] as [string, string]] : []),
    [t("place"), t("placeValue", { property: lease.propertyName, unit: lease.unitLabel })],
    [t("start"), date(lease.startOn)],
    ...(term.until ? [[t("until"), date(term.until)] as [string, string]] : []),
    [t("rent"), birr(lease.monthlyRent)],
    [t("dueDay"), t("dueDayValue", { day: lease.dueDay })],
    [t("deposit"), lease.deposit > 0 ? birr(lease.deposit) : t("noDeposit")],
  ];

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-4 print:max-w-none">
      <Link href={`/leases/${id}`} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-primary print:hidden">
        <ChevronLeft className="size-4" aria-hidden />
        {lease.tenantName}
      </Link>
      <p className="rounded-md border bg-card p-3 text-sm print:hidden">{ts("advice")}</p>
      <PaperLang lang={locale} />
      <article lang={locale} className="grid gap-5 rounded-md border bg-card p-4 md:p-8 print:border-0 print:p-10">
        <header className="flex flex-wrap items-baseline justify-between gap-2 border-b pb-3">
          <h1 className="text-xl font-bold">{t("title")}</h1>
          <p className="num text-sm">{date(addisDay())}</p>
        </header>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 print:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label} className="grid gap-0.5">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="num font-semibold break-words">{value}</dd>
            </div>
          ))}
          {(term.until ? (["idRenter"] as const) : (["idRenter", "until"] as const)).map((k) => (
            <div key={k} className="grid gap-0.5">
              <dt className="text-sm text-muted-foreground">{t(k)}</dt>
              <dd className="min-h-7 border-b border-foreground/50" />
            </div>
          ))}
        </dl>
        <section className="grid gap-2" aria-labelledby="rules">
          <h2 id="rules" className="font-bold">{t("rules")}</h2>
          <p className="text-sm text-muted-foreground print:hidden">{ts("rulesHint")}</p>
          <ol className="ms-5 grid list-decimal gap-1.5 text-sm">
            {RULES.map((k) => (
              <li key={k} className="has-[input:not(:checked)]:text-muted-foreground has-[input:not(:checked)]:print:hidden">
                <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 print:min-h-0 print:py-0">
                  <input type="checkbox" defaultChecked className="mt-0.5 size-5 shrink-0 accent-primary print:hidden" />
                  <span>{t(`rule.${k}`, { day: lease.dueDay })}</span>
                </label>
              </li>
            ))}
          </ol>
          <div className="grid gap-7 pt-5" aria-hidden>
            {[1, 2, 3].map((n) => (
              <div key={n} className="border-b border-foreground/50" />
            ))}
          </div>
        </section>
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 pt-12 break-inside-avoid">
          {(["signLandlord", "signRenter", "witness1", "witness2"] as const).map((k) => (
            <p key={k} className="border-t border-foreground pt-1 text-sm">{t(k)}</p>
          ))}
        </div>
      </article>
      <PrintButton label={ts("print")} />
    </div>
  );
}
