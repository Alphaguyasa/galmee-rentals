import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { cancelPaymentAction } from "@/actions/corrections";
import { ReasonForm } from "@/components/rentals/reason-form";
import { PaperLang } from "@/components/rentals/paper-lang";
import { PrintReceiptButton } from "@/components/galmee/print-receipt-button";
import { Receipt } from "@/components/galmee/receipt";
import { SendText } from "@/components/galmee/send-text";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { CANCEL_REASONS } from "@/lib/corrections";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { getPaperLocale } from "@/lib/paper-locale";
import { rentReceiptData } from "@/lib/rent-receipt";
import { cn } from "@/lib/utils";
import { getCorrections } from "@/server/dal/corrections";
import { getRentReceipt } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

const RECEIPT_ID = "rent-receipt";

/** The receipt for one rent payment: printable at 58 or 80 mm, and reprintable any time. */
export default async function RentReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ w?: string }>;
}) {
  const parsed = uuidParam.safeParse((await params).id);
  if (!parsed.success) notFound();
  const width = (await searchParams).w === "80" ? 80 : 58;

  const [session, payment, t, tFix, locale] = await Promise.all([
    getSession(),
    getRentReceipt(parsed.data),
    getTranslations("receipt"),
    getTranslations("corrections"),
    getLocale() as Promise<Locale>,
  ]);
  if (!payment) notFound();
  // The receipt and its text in the renter's language, the rest in ours.
  const paper = await getPaperLocale();
  const [r, rLease, rFix] = await Promise.all([getTranslations({ locale: paper, namespace: "receipt" }), getTranslations({ locale: paper, namespace: "lease" }), getTranslations({ locale: paper, namespace: "corrections" })]);
  const fixes = await getCorrections(payment.leaseId);
  const cancelled = fixes.cancelled.get(parsed.data) ?? null;
  const receipt = rentReceiptData(payment, { name: session.tenant.name }, paper, {
    rentFor: (month) => r("rentFor", { month }),
    billFor: (kind, month) => `${rFix(`kinds.${kind}`)}: ${month}`,
    prepaid: r("prepaid"),
    payment: r("payment"),
    door: (door) => door,
  });
  const data = cancelled ? { ...receipt, footer: rFix("cancelled") } : receipt;
  const text = [
    `${session.tenant.name}, ${formatEthiopianDate(payment.createdAt, paper)}`,
    `${payment.tenantName}, ${payment.door}`,
    ...receipt.lines.map((l) => `${l.name}: ${formatBirr(l.total ?? 0, paper)}`),
    `${rLease("paidNow")}: ${formatBirr(payment.amount, paper)}`,
    payment.snapshot && payment.snapshot.balanceAfter > 0 ? `${rLease("owes")}: ${formatBirr(payment.snapshot.balanceAfter, paper)}` : null,
    payment.receiptNo,
  ]
    .filter(Boolean)
    .join("\n");
  const base = `/receipts/${parsed.data}`;

  return (
    <div className="grid max-w-md gap-5">
      <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
      {cancelled ? (
        <p role="status" className="rounded-md border border-destructive p-3">
          <span className="font-bold text-destructive">{tFix("cancelled")}</span>
          <span className="block text-sm">{formatEthiopianDate(cancelled.at, locale)} · {cancelled.reason}</span>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("widthLabel")}>
        <span className="text-sm text-muted-foreground">{t("widthLabel")}</span>
        {([58, 80] as const).map((w) => (
          <Link
            key={w}
            href={w === 80 ? `${base}?w=80` : base}
            replace
            aria-current={w === width ? "true" : undefined}
            className={cn(
              "rounded-md border px-3 py-1.5 text-sm font-semibold",
              w === width ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            {t(w === 80 ? "width80" : "width58")}
          </Link>
        ))}
      </div>

      <PaperLang lang={paper} />
      <Receipt data={data} width={width} id={RECEIPT_ID} />
      {payment.receiptNo ? null : <p className="text-sm text-muted-foreground">{t("noNumber")}</p>}

      <div className="grid grid-cols-2 gap-2">
        <PrintReceiptButton targetId={RECEIPT_ID} label={t("print")} />
        <Link href={`/leases/${payment.leaseId}`} className={cn(buttonVariants({ variant: "outline" }))}>
          {t("back")}
        </Link>
      </div>
      {cancelled ? null : <SendText phone={payment.tenantPhone} text={text} lang={locale} />}
      {fixes && !cancelled && session.profile.role !== "staff" ? (
        <details className="rounded-md border bg-card p-3">
          <summary className="cursor-pointer font-semibold">{tFix("paymentOpen")}</summary>
          <p className="my-3 text-sm">{tFix("paymentExplain", { amount: formatBirr(payment.amount, locale) })}</p>
          <ReasonForm action={cancelPaymentAction} reasons={CANCEL_REASONS.map((r) => tFix(`cancelReasons.${r}`))} submitLabel={tFix("paymentYes")}>
            <input type="hidden" name="payment" value={parsed.data} />
          </ReasonForm>
        </details>
      ) : null}
    </div>
  );
}
