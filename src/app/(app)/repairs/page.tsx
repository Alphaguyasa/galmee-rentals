import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Phone, Send, Wrench } from "lucide-react";
import { logRepairAction, repairStatusAction } from "@/actions/repairs";
import { EmptyState } from "@/components/galmee/empty-state";
import { SendText } from "@/components/galmee/send-text";
import { ShareTextButton } from "@/components/galmee/share-text-button";
import { ActionForm } from "@/components/rentals/action-form";
import { BirrField } from "@/components/rentals/birr-field";
import { CostPlace } from "@/components/rentals/cost-place";
import { Field } from "@/components/rentals/field";
import { PaperLang } from "@/components/rentals/paper-lang";
import { PhotoThumb } from "@/components/rentals/photo-thumb";
import type { Locale } from "@/i18n/config";
import { addisDay } from "@/lib/addis-time";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { getPaperLocale } from "@/lib/paper-locale";
import { repairOrder, waitingDays, type Repair, type RepairStatus } from "@/lib/repairs";
import { cn } from "@/lib/utils";
import { listDoors, listProperties } from "@/server/dal/rentals";
import { listRepairs } from "@/server/dal/repairs";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

/** What is broken, whom it was given to, and what was repaired; of all doors, or of one with everything it has cost. */
export default async function RepairsPage({ searchParams }: { searchParams: Promise<{ unit?: string }> }) {
  const asked = (await searchParams).unit;
  const unit = uuidParam.safeParse(asked).success ? asked : undefined;
  const [list, { profile, tenant }, t, tSettings, locale, paper, properties, doors] = await Promise.all([
    listRepairs(unit), getSession(), getTranslations("repairs"), getTranslations("settings"), getLocale() as Promise<Locale>, getPaperLocale(), listProperties(), listDoors(),
  ]);
  if (!list) notFound();
  const say = await getTranslations({ locale: paper, namespace: "repairs" });
  const canManage = profile.role !== "staff";
  const { open, closed } = repairOrder(list.rows);
  // eslint-disable-next-line react-hooks/purity -- a server component renders once per request
  const now = Date.now();
  const names = new Map(properties.map((p) => [p.id, p.name]));
  const labels = new Map(doors.map((d) => [d.id, d.label]));
  const door = doors.find((d) => d.id === unit);
  const place = (r: Repair) => [names.get(r.propertyId), r.unitId ? labels.get(r.unitId) : t("whole")].filter(Boolean).join(", ");
  const day = (iso: string) => formatEthiopianDate(addisDay(iso), locale, { withEra: false });
  const spent = closed.reduce((n, r) => n + Math.round((r.cost ?? 0) * 100), 0) / 100;

  const step = (r: Repair, status: RepairStatus, summary: string, submit: string, fields: React.ReactNode) => (
    <details>
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline underline-offset-4">
        {summary}
        <span className="sr-only"> (#{r.seq})</span>
      </summary>
      <ActionForm action={repairStatusAction} submitLabel={submit} variant="outline" className="my-2 grid gap-3">
        <input type="hidden" name="report" value={r.id} />
        <input type="hidden" name="status" value={status} />
        {fields}
      </ActionForm>
    </details>
  );
  const head = (r: Repair) => (
    <>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="num font-semibold">#{r.seq} · {place(r)}</span>
        {r.urgent && r.status !== "fixed" && r.status !== "dismissed" ? <span className="text-sm font-semibold text-destructive">{t("urgent")}</span> : null}
      </p>
      <p className="break-words whitespace-pre-line">{r.body}</p>
      {r.byRenter ? <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Send className="size-4 shrink-0" aria-hidden />{t("byRenter")}</p> : null}
      {r.photos.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2">
          {r.photos.map((url, i) => <li key={i}><PhotoThumb url={url} alt={t("photo", { n: i + 1, seq: r.seq })} noLink={t("photoNoLink")} /></li>)}
        </ul>
      ) : null}
    </>
  );

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5">
      <div className="grid gap-1">
        <Link href={door ? "/repairs" : "/"} className="inline-flex min-h-11 w-fit items-center text-sm font-semibold underline underline-offset-4">{t(door ? "all" : "back")}</Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        {door ? <p className="num font-semibold">{names.get(door.propertyId)}, {door.label}</p> : null}
        {door && canManage && spent > 0 ? <p className="num text-muted-foreground">{t("spent", { amount: formatBirr(spent, locale) })}</p> : null}
      </div>

      {properties.length > 0 ? (
        <details className="rounded-md border bg-card p-3" open={open.length === 0}>
          <summary className="cursor-pointer font-semibold">{t("add")}</summary>
          <ActionForm clearOnDone action={logRepairAction} submitLabel={t("save")} doneLabel={tSettings("saved")} className="mt-3 grid gap-3">
            {door ? (
              <>
                <input type="hidden" name="property" value={door.propertyId} />
                <input type="hidden" name="unit" value={door.id} />
              </>
            ) : (
              <CostPlace places={properties.map((p) => ({ id: p.id, name: p.name, doors: doors.filter((d) => d.active && d.propertyId === p.id).map((d) => ({ id: d.id, label: d.label })) }))} />
            )}
            <div className="grid gap-2">
              <label htmlFor="repair-body" className="text-sm font-medium">{t("body")}</label>
              <textarea id="repair-body" name="body" required minLength={3} maxLength={500} rows={3} className="w-full rounded-md border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" />
            </div>
            <label className="flex min-h-12 cursor-pointer items-center gap-3">
              <input type="checkbox" name="urgent" className="size-6 shrink-0 accent-primary" />
              {t("urgentAsk")}
            </label>
          </ActionForm>
        </details>
      ) : null}

      {open.length === 0 ? <EmptyState icon={Wrench} message={t("none")} /> : (
        <ul className="grid gap-3">
          {open.map((r) => {
            const renter = r.leaseId ? list.renters.get(r.leaseId) : undefined;
            const days = waitingDays(r.at, now);
            return (
              <li key={r.id} className={cn("grid gap-1 rounded-md border bg-card p-3", r.urgent && "border-destructive")}>
                {head(r)}
                <p className="num text-sm text-muted-foreground">{t("waiting", { days, date: day(r.at) })}{r.status === "assigned" ? ` · ${t("with", { name: r.assignedTo ?? "" })}` : ""}</p>
                {renter ? (
                  <p className="flex flex-wrap items-center gap-x-4 text-sm">
                    <Link href={`/leases/${r.leaseId}`} prefetch={false} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">{renter.name}</Link>
                    {renter.phone ? <a href={`tel:${renter.phone}`} className="num inline-flex min-h-11 items-center gap-1 text-primary"><Phone className="size-4" aria-hidden />{renter.phone}</a> : null}
                  </p>
                ) : null}
                <div className="grid gap-x-5 sm:flex sm:flex-wrap">
                  {step(r, "assigned", t(r.status === "assigned" ? "giveOther" : "give"), t("giveSave"), <Field id={`to-${r.id}`} name="note" label={t("giveTo")} required />)}
                  {step(r, "fixed", t("fixed"), t("fixedSave"), (
                    <>
                      <Field id={`done-${r.id}`} name="note" label={t("fixedNote")} />
                      {canManage ? <BirrField id={`cost-${r.id}`} name="cost" label={t("fixedCost")} /> : null}
                    </>
                  ))}
                  {step(r, "dismissed", t("dismiss"), t("dismissSave"), <Field id={`why-${r.id}`} name="note" label={t("dismissWhy")} required />)}
                </div>
                {/* For whoever repairs it: the place, what is broken and whom to call to be let in. */}
                <ShareTextButton lang={locale} label={t("share")} text={[`${tenant.name} #${r.seq}`, place(r), r.body, renter ? [renter.name, renter.phone].filter(Boolean).join(", ") : null].filter(Boolean).join("\n")} />
              </li>
            );
          })}
        </ul>
      )}

      {closed.length > 0 ? (
        <section className="grid gap-3" aria-labelledby="closed">
          <h2 id="closed" className="text-xl font-bold">{t("closed")}</h2>
          <PaperLang lang={paper} />
          <ul className="grid gap-3">
            {closed.map((r) => {
              const renter = r.leaseId ? list.renters.get(r.leaseId) : undefined;
              const last = r.steps.at(-1);
              return (
                <li key={r.id} className="grid gap-1 rounded-md border bg-card p-3">
                  {head(r)}
                  <p className="num text-sm text-muted-foreground">
                    {[t(`status.${r.status}`), last ? day(last.at) : null, last?.by, r.cost !== null ? formatBirr(r.cost, locale) : null].filter(Boolean).join(" · ")}
                  </p>
                  {last?.note ? <p className="text-sm break-words">{last.note}</p> : null}
                  {renter && r.status === "fixed" ? <SendText phone={renter.phone} lang={locale} text={say("fixedText", { business: tenant.name, name: renter.name, seq: r.seq, body: r.body })} /> : null}
                  {step(r, "open", t("reopen"), t("reopenSave"), <Field id={`again-${r.id}`} name="note" label={t("reopenWhy")} />)}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
