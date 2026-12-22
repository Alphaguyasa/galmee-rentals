import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, FileText, Lock, type LucideIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { moveDepositAction, voidDepositAction } from "@/actions/deposits";
import { ActionForm } from "@/components/rentals/action-form";
import { BirrField } from "@/components/rentals/birr-field";
import { ClientRef } from "@/components/rentals/client-ref";
import { Field } from "@/components/rentals/field";
import { DateField, SelectField } from "@/components/rentals/fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { DEPOSIT_KINDS, depositTotals, suggestSplit, type DepositKind, type DepositMove } from "@/lib/deposit";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { cn } from "@/lib/utils";

const ICON: Record<DepositKind, LucideIcon> = { received: ArrowDownLeft, returned: ArrowUpRight, kept: Lock };

/** The renter's deposit: what is held, every move of it, and (owner and manager) giving it back or keeping part. */
export async function DepositSection({
  lease,
  moves,
  agreed,
  owed,
  ended,
  today,
  locale,
  canManage,
}: {
  lease: string;
  moves: DepositMove[];
  agreed: number;
  owed: number;
  ended: boolean;
  today: string;
  locale: Locale;
  canManage: boolean;
}) {
  const t = await getTranslations("deposit");
  const totals = depositTotals(moves);
  const birr = (n: number) => formatBirr(n, locale);
  const date = (d: string) => formatEthiopianDate(d, locale, { withEra: false });
  if (moves.length === 0 && !canManage) return null;
  const split = suggestSplit(totals.held, owed);

  return (
    <section className="grid grid-cols-1 gap-3" aria-labelledby="deposit">
      <h2 id="deposit" className="text-xl font-bold">
        {t("title")}
      </h2>
      <div className={cn("grid gap-1 rounded-md border bg-card p-3", ended && totals.held > 0 && "border-warn")}>
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span>{ended && totals.held > 0 ? t("toGiveBack") : t("held")}</span>
          <span className={cn("num text-xl font-bold", ended && totals.held > 0 && "text-warn")}>{birr(totals.held)}</span>
        </p>
        {agreed > 0 && totals.received !== agreed ? <p className="num text-sm text-muted-foreground">{t("agreed", { amount: birr(agreed) })}</p> : null}
        {ended && totals.held > 0 && owed > 0 ? (
          <p className="num text-sm">{t("splitHint", { owed: birr(owed), keep: birr(split.keep), back: birr(split.giveBack) })}</p>
        ) : null}
      </div>

      {moves.length > 0 ? (
        <ul className="divide-y rounded-md border bg-card">
          {moves.map((m) => {
            const Icon = ICON[m.kind];
            return (
              <li key={m.id} className="grid gap-1 p-3">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex min-w-0 items-start gap-2">
                    <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="grid min-w-0">
                      <span className={cn("font-semibold", m.voided && "line-through")}>{t(`kinds.${m.kind}`)}</span>
                      <span className="text-sm break-words text-muted-foreground">{[date(m.day), m.by, m.note].filter(Boolean).join(" · ")}</span>
                      {m.voided ? <span className="text-sm break-words">{t("voided", { reason: m.voided.reason })}</span> : null}
                    </span>
                  </span>
                  <span className={cn("num shrink-0 font-semibold", m.voided && "text-muted-foreground line-through")}>{birr(m.amount)}</span>
                </div>
                {canManage && !m.voided ? (
                  <details>
                    <summary className="flex min-h-11 w-fit cursor-pointer items-center text-sm text-primary underline underline-offset-4">{t("cancel")}</summary>
                    <ActionForm action={voidDepositAction} submitLabel={t("cancelRow")} variant="outline" className="grid gap-2 pt-2">
                      <input type="hidden" name="move" value={m.id} />
                      <div className="grid gap-2">
                        <Label htmlFor={`reason-${m.id}`}>{t("cancelReason")}</Label>
                        <Input id={`reason-${m.id}`} name="reason" required minLength={2} maxLength={200} autoComplete="off" />
                      </div>
                    </ActionForm>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {moves.length > 0 ? (
        <Link href={`/leases/${lease}/deposit`} prefetch={false} className={cn(buttonVariants({ variant: "outline" }), "w-fit bg-card")}>
          <FileText className="size-4" aria-hidden />
          {t("slip")}
        </Link>
      ) : null}

      {canManage ? (
        <details className="rounded-md border bg-card" open={ended && totals.held > 0}>
          <summary className="flex min-h-12 cursor-pointer items-center px-3 font-semibold">{t("record")}</summary>
          <div className="border-t p-3">
            {/* A new key after each recorded row: the form starts empty with a fresh reference, so the next row is not taken for a repeat. */}
            <ActionForm key={moves.map((m) => m.id + Number(Boolean(m.voided))).join()} action={moveDepositAction} submitLabel={t("save")}>
              <ClientRef />
              <input type="hidden" name="lease" value={lease} />
              <SelectField name="kind" label={t("what")} defaultValue={totals.held > 0 ? "returned" : "received"} options={DEPOSIT_KINDS.map((k) => ({ value: k, label: t(`kinds.${k}`) }))} />
              <BirrField name="amount" label={t("amount")} required defaultValue={ended && split.giveBack > 0 ? String(split.giveBack) : undefined} />
              <DateField name="day" label={t("day")} defaultValue={today} />
              <Field name="note" label={t("note")} />
              <p className="text-sm text-muted-foreground">{t("keptHint")}</p>
            </ActionForm>
          </div>
        </details>
      ) : null}
    </section>
  );
}
