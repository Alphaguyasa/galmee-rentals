import type { XlsxCell, XlsxSheet } from "@/lib/xlsx";

type Row = Record<string, unknown>;
type Table = { rows: Row[]; truncated: boolean };

export type TenantExportInput = {
  tenantName: string;
  staff: Table;
  customers: Table;
  properties: Table;
  units: Table;
  leases: Table;
  invoices: Table;
  payments: Table;
  listings: Table;
  requests: Table;
  deposits: Table;
  terms: Table;
  rentChanges: Table;
  costs: Table;
  repairs: Table | null;
};

/** Translator for keys under `export` (sheet.*, col.*, about.*, yes, no). */
export type ExportT = (key: string, values?: Record<string, string | number>) => string;

const text = (v: unknown): XlsxCell => (v === null || v === undefined || v === "" ? null : String(v));
const num = (v: unknown): XlsxCell => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
const money = (v: unknown): XlsxCell => {
  const n = num(v);
  return typeof n === "number" ? Math.round(n * 100) / 100 : null;
};
const index = (rows: Row[], key: string) => new Map(rows.map((r) => [String(r[key]), r]));

/**
 * The owner's full export as workbook sheets: one sheet per kind of record, with the renter,
 * property and unit beside their ids so the file reads without the app, and an "About" sheet
 * first that says when it was made and whether a sheet hit the row cap.
 */
export function tenantExportSheets(data: TenantExportInput, t: ExportT, exportedAt: string, rowCap: number): XlsxSheet[] {
  const yesNo = (v: unknown): XlsxCell => (v === null || v === undefined ? null : v ? t("yes") : t("no"));
  const customers = index(data.customers.rows, "id");
  const properties = index(data.properties.rows, "id");
  const units = index(data.units.rows, "id");
  const leases = index(data.leases.rows, "id");
  const staff = index(data.staff.rows, "user_id");

  const unitOf = (id: unknown) => (id ? units.get(String(id)) : undefined);
  const property = (unitId: unknown): XlsxCell => text(properties.get(String(unitOf(unitId)?.property_id))?.name);
  const lease = (id: unknown) => (id ? leases.get(String(id)) : undefined);
  const renter = (leaseId: unknown): XlsxCell => text(customers.get(String(lease(leaseId)?.customer_id))?.name);
  const leaseUnit = (leaseId: unknown): XlsxCell => text(unitOf(lease(leaseId)?.unit_id)?.label);
  const leaseProperty = (leaseId: unknown): XlsxCell => property(lease(leaseId)?.unit_id);
  const person = (id: unknown): XlsxCell => (id ? text(staff.get(String(id))?.full_name) : null);
  const head = (...keys: string[]) => keys.map((k) => t(`col.${k}`));

  const costs = index(data.costs.rows, "id");
  const terms = index(data.terms.rows, "lease_id");
  const lastNote = (steps: unknown): XlsxCell => (Array.isArray(steps) ? text((steps.at(-1) as { note?: string } | undefined)?.note) : null);

  const sheets: { key: string; table: Table; rows: XlsxCell[][] }[] = [
    {
      key: "leases",
      table: data.leases,
      rows: [
        head("renter", "phone", "property", "unit", "startOn", "agreedUntil", "endOn", "rent", "dueDay", "deposit", "advance", "status", "recordedBy", "created", "id"),
        ...data.leases.rows.map((r) => {
          const c = customers.get(String(r.customer_id));
          return [
            text(c?.name), text(c?.phone), property(r.unit_id), text(unitOf(r.unit_id)?.label), text(r.start_on), text(terms.get(String(r.id))?.until), text(r.end_on), money(r.monthly_rent),
            num(r.due_day), money(r.deposit), money(r.advance), text(r.status), person(r.created_by), text(r.created_at), text(r.id),
          ];
        }),
      ],
    },
    {
      key: "payments",
      table: data.payments,
      rows: [
        head("created", "receiptNo", "renter", "property", "unit", "amount", "method", "reference", "recordedBy", "voidedAt", "voidReason", "id", "clientRef"),
        ...data.payments.rows.map((r) => [
          text(r.created_at), text(r.receipt_no), renter(r.lease_id), leaseProperty(r.lease_id), leaseUnit(r.lease_id), money(r.amount), text(r.method), text(r.reference),
          person(r.created_by), text(r.cancelled_at), text(r.cancel_reason), text(r.id), text(r.client_ref),
        ]),
      ],
    },
    {
      key: "invoices",
      table: data.invoices,
      rows: [
        head("ethMonth", "dueOn", "renter", "property", "unit", "amount", "paid", "balance", "voided", "kind", "note", "voidReason", "id"),
        ...data.invoices.rows.map((r) => [
          r.eth_year && r.eth_month ? `${r.eth_year}-${String(r.eth_month).padStart(2, "0")}` : null, text(r.due_on), renter(r.lease_id),
          leaseProperty(r.lease_id), leaseUnit(r.lease_id), money(r.amount), money(r.paid), money(r.balance), yesNo(r.voided), text(r.kind ?? "rent"), text(r.note), text(r.void_reason), text(r.id),
        ]),
      ],
    },
    {
      key: "rentChanges",
      table: data.rentChanges,
      rows: [
        head("created", "renter", "property", "unit", "fromMonth", "oldRent", "newRent", "recordedBy", "id"),
        ...data.rentChanges.rows.map((r) => [
          text(r.created_at), renter(r.lease_id), leaseProperty(r.lease_id), leaseUnit(r.lease_id), `${r.from_year}-${String(r.from_month).padStart(2, "0")}`,
          money(r.old_rent), money(r.new_rent), person(r.created_by), text(r.id),
        ]),
      ],
    },
    {
      key: "deposits",
      table: data.deposits,
      rows: [
        head("day", "renter", "property", "unit", "kind", "amount", "note", "recordedBy", "voidedAt", "voidReason", "created", "id"),
        ...data.deposits.rows.map((r) => [
          text(r.moved_on), renter(r.lease_id), leaseProperty(r.lease_id), leaseUnit(r.lease_id), text(r.kind), money(r.amount), text(r.note),
          person(r.created_by), text(r.voided_at), text(r.void_reason), text(r.created_at), text(r.id),
        ]),
      ],
    },
    {
      key: "costs",
      table: data.costs,
      rows: [
        head("day", "property", "unit", "kind", "amount", "note", "recordedBy", "voidReason", "created", "id"),
        ...data.costs.rows.map((r) => [
          text(r.spent_on), text(properties.get(String(r.property_id))?.name), text(unitOf(r.unit_id)?.label), text(r.kind), money(r.amount), text(r.note),
          text(r.created_by_name), text(r.void_reason), text(r.created_at), text(r.id),
        ]),
      ],
    },
    ...(data.repairs
      ? [
          {
            key: "repairs",
            table: data.repairs,
            rows: [
              head("number", "created", "property", "unit", "renter", "what", "status", "assignedTo", "note", "amount", "closedAt", "id"),
              ...data.repairs.rows.map((r) => [
                num(r.seq), text(r.created_at), text(properties.get(String(r.property_id))?.name), text(unitOf(r.unit_id)?.label), renter(r.lease_id), text(r.body), text(r.status),
                text(r.assigned_to), lastNote(r.steps), money(costs.get(String(r.cost_id))?.amount), text(r.closed_at), text(r.id),
              ]),
            ],
          },
        ]
      : []),
    {
      key: "units",
      table: data.units,
      rows: [
        head("property", "unit", "kind", "rent", "active", "created", "id"),
        ...data.units.rows.map((r) => [
          text(properties.get(String(r.property_id))?.name), text(r.label), text(r.kind), money(r.monthly_rent), yesNo(r.active), text(r.created_at), text(r.id),
        ]),
      ],
    },
    {
      key: "properties",
      table: data.properties,
      rows: [
        head("name", "address", "active", "created", "id"),
        ...data.properties.rows.map((r) => [text(r.name), text(r.address), yesNo(r.active), text(r.created_at), text(r.id)]),
      ],
    },
    {
      key: "listings",
      table: data.listings,
      rows: [
        head("title", "kind", "deal", "area", "bedrooms", "price", "ownerName", "ownerPhone", "status", "created", "id"),
        ...data.listings.rows.map((r) => [
          text(r.title), text(r.kind), text(r.deal), text(r.area), num(r.bedrooms), money(r.price), text(r.owner_name), text(r.owner_phone), text(r.status),
          text(r.created_at), text(r.id),
        ]),
      ],
    },
    {
      key: "requests",
      table: data.requests,
      rows: [
        head("client", "phone", "deal", "kind", "area", "bedrooms", "maxPrice", "status", "created", "id"),
        ...data.requests.rows.map((r) => [
          text(r.client_name), text(r.client_phone), text(r.deal), text(r.kind), text(r.area), num(r.min_bedrooms), money(r.max_price), text(r.status),
          text(r.created_at), text(r.id),
        ]),
      ],
    },
  ];

  const about: XlsxCell[][] = [
    [t("about.field"), t("about.value")],
    [t("about.business"), data.tenantName],
    [t("about.exportedAt"), exportedAt],
    [t("about.dates"), t("about.datesNote")],
    [],
    [t("about.sheet"), t("about.rows")],
    ...sheets.map((s) => [t(`sheet.${s.key}`), s.rows.length - 1, s.table.truncated ? t("about.truncated", { cap: rowCap }) : null]),
  ];

  return [{ name: t("sheet.about"), rows: about }, ...sheets.map((s) => ({ name: t(`sheet.${s.key}`), rows: s.rows }))];
}
