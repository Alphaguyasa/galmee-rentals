import { getLocale, getTranslations } from "next-intl/server";
import { Phone } from "lucide-react";
import { addClientRequestAction, addListingAction, closeListingAction, closeRequestAction, reopenListingAction, reopenRequestAction, updateClientRequestAction, updateListingAction } from "@/actions/rentals";
import { ActionForm } from "@/components/rentals/action-form";
import { orderMatches } from "@/lib/broker-matches";
import { BirrField } from "@/components/rentals/birr-field";
import { Field } from "@/components/rentals/field";
import { SelectField } from "@/components/rentals/fields";
import type { Locale } from "@/i18n/config";
import { formatBirr } from "@/lib/money";
import { listBroker, listClosedBroker, type ListingRow, type RequestRow } from "@/server/dal/rentals";
import { getSession } from "@/server/dal/session";
import { DEALS, LISTING_KINDS } from "@/server/validation";

export default async function BrokerPage() {
  const [t, tKinds, locale, { listings, requests }, { profile }, closed, tSettings] = await Promise.all([getTranslations("broker"), getTranslations("listingKinds"), getLocale() as Promise<Locale>, listBroker(), getSession(), listClosedBroker(), getTranslations("settings")]);
  // Staff can add listings and requests; only an owner or manager may close them.
  const canClose = profile.role !== "staff";
  const dealOptions = DEALS.map((d) => ({ value: d, label: t(`deals.${d}`) }));
  const kindOptions = LISTING_KINDS.map((k) => ({ value: k, label: tKinds(k) }));

  // The same fields to add and to put right; each needs ids of its own, because several forms are on the page.
  const requestFields = (r?: RequestRow) => {
    const id = r?.id ?? "new-request";
    return (
      <>
        <Field id={`name-${id}`} name="name" label={t("clientName")} required defaultValue={r?.clientName} />
        <Field id={`phone-${id}`} name="phone" label={t("phone")} type="tel" inputMode="tel" defaultValue={r?.clientPhone ?? undefined} />
        <SelectField id={`deal-${id}`} name="deal" label={t("deal")} defaultValue={r?.deal ?? "rent"} options={dealOptions} />
        <SelectField id={`kind-${id}`} name="kind" label={t("kind")} defaultValue={r?.kind ?? ""} options={[{ value: "", label: t("kindAny") }, ...kindOptions]} />
        <Field id={`area-${id}`} name="area" label={t("area")} defaultValue={r?.area ?? undefined} />
        <Field id={`bedrooms-${id}`} name="minBedrooms" label={t("minBedroomsField")} type="number" inputMode="numeric" min={0} max={50} defaultValue={r?.minBedrooms?.toString()} />
        <BirrField id={`price-${id}`} name="maxPrice" label={t("maxPrice")} required defaultValue={r?.maxPrice.toString()} />
      </>
    );
  };
  const listingFields = (l?: ListingRow) => {
    const id = l?.id ?? "new-listing";
    return (
      <>
        <Field id={`title-${id}`} name="title" label={t("title_")} required defaultValue={l?.title} />
        <SelectField id={`deal-${id}`} name="deal" label={t("deal")} defaultValue={l?.deal ?? "rent"} options={dealOptions} />
        <SelectField id={`kind-${id}`} name="kind" label={t("kind")} defaultValue={l?.kind ?? "house"} options={kindOptions} />
        <Field id={`area-${id}`} name="area" label={t("area")} defaultValue={l?.area ?? undefined} />
        <Field id={`bedrooms-${id}`} name="bedrooms" label={t("bedroomsField")} type="number" inputMode="numeric" min={0} max={50} defaultValue={l?.bedrooms?.toString()} />
        <BirrField id={`price-${id}`} name="price" label={t("price")} required defaultValue={l?.price.toString()} />
        <Field id={`owner-${id}`} name="ownerName" label={t("ownerName")} defaultValue={l?.ownerName ?? undefined} />
        <Field id={`owner-phone-${id}`} name="ownerPhone" label={t("ownerPhone")} type="tel" inputMode="tel" defaultValue={l?.ownerPhone ?? undefined} />
      </>
    );
  };
  const correct = (name: string, id: string, action: typeof updateListingAction, fields: React.ReactNode) =>
    canClose ? (
      <details>
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline underline-offset-4">
          {t("change")}
          <span className="sr-only"> ({name})</span>
        </summary>
        <ActionForm action={action} submitLabel={tSettings("save")} doneLabel={tSettings("saved")} variant="outline" className="my-2 grid gap-3 rounded-md border bg-card p-3">
          <input type="hidden" name="id" value={id} />
          {fields}
        </ActionForm>
      </details>
    ) : null;
  const closedList = (rows: { id: string; name: string; price: number }[], action: typeof reopenListingAction) =>
    canClose && rows.length > 0 ? (
      <details className="rounded-md border bg-card p-3">
        <summary className="cursor-pointer font-medium">{t("closed", { count: rows.length })}</summary>
        <ul className="mt-2 divide-y">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block break-words">{r.name}</span>
                <span className="num block text-sm text-muted-foreground">{formatBirr(r.price, locale)}</span>
              </span>
              <ActionForm action={action} submitLabel={t("reopen")} size="sm" variant="outline" className="contents">
                <input type="hidden" name="id" value={r.id} />
              </ActionForm>
            </li>
          ))}
        </ul>
      </details>
    ) : null;

  return (
    <div className="grid max-w-2xl gap-8">
      <h1 className="text-2xl font-bold">{t("title")}</h1>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">{t("requests")}</h2>
        {requests.length === 0 ? <p className="text-muted-foreground">{t("noRequests")}</p> : null}
        <ul className="grid gap-4">
          {requests.map((r) => (
            <li key={r.id} className="grid gap-2 border-b pb-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{r.clientName}</p>
                  <p className="num text-sm text-muted-foreground">
                    {[t(`deals.${r.deal}`), r.kind ? tKinds(r.kind) : null, r.area, r.minBedrooms ? t("minBedrooms", { count: r.minBedrooms }) : null, t("wants", { price: formatBirr(r.maxPrice, locale) })].filter(Boolean).join(", ")}
                  </p>
                </div>
                {canClose ? (
                  <ActionForm action={closeRequestAction} submitLabel={t("close")} size="sm" variant="outline" className="contents">
                    <input type="hidden" name="id" value={r.id} />
                  </ActionForm>
                ) : null}
              </div>
              {r.clientPhone ? (
                <a href={`tel:${r.clientPhone}`} className="num inline-flex w-fit items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
                  <Phone aria-hidden className="size-4" />
                  {r.clientPhone}
                </a>
              ) : null}
              <p className="text-sm font-medium">{r.matches.length > 0 ? t("matches", { count: r.matches.length }) : t("noMatch")}</p>
              {r.matches.length > 0 ? (
                <ul className="grid gap-1.5 text-sm">
                  {orderMatches(r.matches, r).map((m) => (
                    <li key={m.id} className="grid gap-1 rounded-md border bg-card px-3 py-2">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 font-medium break-words">{m.title}</span>
                        <span className="num shrink-0 font-semibold">{formatBirr(m.price, locale)}</span>
                      </div>
                      <p className="num text-xs text-muted-foreground">
                        {[m.area, m.bedrooms ? t("bedrooms", { count: m.bedrooms }) : null, m.under > 0 ? t("underBudget", { amount: formatBirr(m.under, locale) }) : t("atBudget")]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {m.ownerPhone ? (
                        <a
                          href={`tel:${m.ownerPhone}`}
                          className="num inline-flex min-h-11 w-fit items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
                        >
                          <Phone aria-hidden className="size-4" />
                          {m.ownerName ? `${m.ownerName}, ${m.ownerPhone}` : m.ownerPhone}
                          <span className="sr-only"> ({t("ownerOf", { title: m.title })})</span>
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {correct(r.clientName, r.id, updateClientRequestAction, requestFields(r))}
            </li>
          ))}
        </ul>
        {closedList(closed.requests, reopenRequestAction)}
        <details className="rounded-md border bg-card p-3">
          <summary className="cursor-pointer font-medium">{t("addRequest")}</summary>
          <ActionForm clearOnDone action={addClientRequestAction} submitLabel={t("addRequest")} doneLabel={t("added")} className="mt-3 grid gap-3">
            {requestFields()}
          </ActionForm>
        </details>
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">{t("listings")}</h2>
        {listings.length === 0 ? <p className="text-muted-foreground">{t("noListings")}</p> : null}
        <ul>
          {listings.map((l) => (
            <li key={l.id} className="border-b py-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{l.title}</p>
                  <p className="num text-sm text-muted-foreground">
                    {[t(`deals.${l.deal}`), tKinds(l.kind), l.area, l.bedrooms ? t("bedrooms", { count: l.bedrooms }) : null, formatBirr(l.price, locale)].filter(Boolean).join(", ")}
                  </p>
                  {l.ownerName || l.ownerPhone ? (
                    <p className="num text-sm text-muted-foreground">{t("owner", { name: [l.ownerName, l.ownerPhone].filter(Boolean).join(", ") })}</p>
                  ) : null}
                </div>
                {canClose ? (
                  <ActionForm action={closeListingAction} submitLabel={t("close")} size="sm" variant="outline" className="contents">
                    <input type="hidden" name="id" value={l.id} />
                  </ActionForm>
                ) : null}
              </div>
              {correct(l.title, l.id, updateListingAction, listingFields(l))}
            </li>
          ))}
        </ul>
        {closedList(closed.listings.map((l) => ({ id: l.id, name: l.title, price: l.price })), reopenListingAction)}
        <details className="rounded-md border bg-card p-3">
          <summary className="cursor-pointer font-medium">{t("addListing")}</summary>
          <ActionForm clearOnDone action={addListingAction} submitLabel={t("addListing")} doneLabel={t("added")} className="mt-3 grid gap-3">
            {listingFields()}
          </ActionForm>
        </details>
      </section>
    </div>
  );
}
