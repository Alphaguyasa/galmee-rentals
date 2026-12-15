/**
 * Rentals reports for the Galmee report screen: rent collected, bills due and who owes now. Each source name is a
 * small runner doing the real queries (renter and unit joined in the app) and handing back flat rows; RLS keeps
 * everything to this business.
 */
import type { ReportClient, ReportDef, ReportRow } from "@/lib/galmee/report";

export type Range = { from: string; to: string };
type RunnerResult = { data: ReportRow[] | null; error: { message: string } | null };
export type SourceRunner = (range: Range | null, limit: number) => PromiseLike<RunnerResult>;

/** A ReportClient over named runners, so the kit's fetcher (cache, stale copy, row cap) is reused as is. */
export function runnerClient(runners: Record<string, SourceRunner>): ReportClient {
  return {
    from(view: string) {
      const run = runners[view];
      const range: Partial<Range> = {};
      const filter = {
        gte(_c: string, v: string) {
          range.from = v;
          return filter;
        },
        lt(_c: string, v: string) {
          range.to = v;
          return filter;
        },
        order() {
          return filter;
        },
        limit(n: number): PromiseLike<RunnerResult> {
          if (!run) return Promise.resolve({ data: null, error: { message: `unknown_report_source:${view}` } });
          return run(range.from && range.to ? { from: range.from, to: range.to } : null, n);
        },
      };
      return { select: () => filter };
    },
    rpc(fn: string) {
      return { limit: () => Promise.resolve({ data: null, error: { message: `unknown_report_source:${fn}` } }) };
    },
  };
}

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const cents = (n: number) => Math.round(n * 100) / 100;

export type LeaseInfo = { renter: string; phone: string | null; property: string; unit: string };

export function paymentRow(
  p: { id: string; created_at: string; amount: unknown; method: string; reference: string | null; lease_id: string },
  leases: Map<string, LeaseInfo>,
  methodLabel: (m: string) => string,
): ReportRow {
  const l = leases.get(p.lease_id);
  return {
    id: p.id,
    created_at: p.created_at,
    renter: l?.renter ?? "",
    property: l?.property ?? "",
    unit: l?.unit ?? "",
    amount: cents(num(p.amount)),
    method: methodLabel(p.method),
    reference: p.reference ?? "",
  };
}

export function billRow(b: {
  id: string | null; due_on: string | null; tenant_name: string | null; property_name: string | null; unit_label: string | null;
  amount: unknown; paid: unknown; balance: unknown;
}): ReportRow {
  return {
    id: b.id ?? "",
    due_on: b.due_on ?? "",
    renter: b.tenant_name ?? "",
    property: b.property_name ?? "",
    unit: b.unit_label ?? "",
    amount: cents(num(b.amount)),
    paid: cents(num(b.paid)),
    balance: cents(Math.max(0, num(b.balance))),
  };
}

export function owedRow(l: {
  id: string | null; tenant_name: string | null; tenant_phone: string | null; property_name: string | null; unit_label: string | null;
  open_balance: unknown; overdue: unknown; oldest_overdue_on: string | null;
}): ReportRow {
  return {
    id: l.id ?? "",
    renter: l.tenant_name ?? "",
    phone: l.tenant_phone ?? "",
    property: l.property_name ?? "",
    unit: l.unit_label ?? "",
    owed: cents(num(l.open_balance)),
    overdue: cents(num(l.overdue)),
    oldest_overdue_on: l.oldest_overdue_on ?? "",
  };
}

const L = (en: string, am: string, om: string) => ({ en, am, om });
const RENTER = { key: "renter", label: L("Renter", "ተከራይ", "Kireeffataa") } as const;
const PROPERTY = { key: "property", label: L("Property", "ንብረት", "Qabeenya") } as const;
const UNIT = { key: "unit", label: L("Unit", "ክፍል", "Kutaa") } as const;

export const SOURCES = { payments: "rn:payments", bills: "rn:bills", owed: "rn:owed" } as const;

export const RENTAL_REPORTS: ReportDef[] = [
  {
    key: "payments",
    title: L("Rent collected", "የተሰበሰበ ኪራይ", "Kiraa walitti qabame"),
    source: { view: SOURCES.payments },
    tiles: [
      { key: "amount", label: L("Collected", "የተሰበሰበ", "Kan walitti qabame"), agg: "sum", col: "amount", money: true },
      { key: "count", label: L("Payments", "ክፍያዎች", "Kaffaltii"), agg: "count" },
      { key: "avg", label: L("Average", "አማካይ", "Giddugaleessa"), agg: "avg", col: "amount", money: true },
    ],
    columns: [
      { key: "created_at", label: L("Date", "ቀን", "Guyyaa"), eth_date: true },
      RENTER, PROPERTY, UNIT,
      { key: "amount", label: L("Amount", "መጠን", "Hanga"), money: true },
      { key: "method", label: L("Method", "መንገድ", "Mala") },
      { key: "reference", label: L("Reference", "ማጣቀሻ", "Ragaa") },
    ],
  },
  {
    key: "bills",
    title: L("Rent bills due", "የሚደርሱ የኪራይ ሂሳቦች", "Herrega kiraa ga'u"),
    source: { view: SOURCES.bills },
    dateCol: "due_on",
    tiles: [
      { key: "amount", label: L("Billed", "የተጠየቀ", "Kan gaafatame"), agg: "sum", col: "amount", money: true },
      { key: "paid", label: L("Paid", "የተከፈለ", "Kaffalame"), agg: "sum", col: "paid", money: true },
      { key: "balance", label: L("Still owed", "ያልተከፈለ", "Kan hin kaffalamne"), agg: "sum", col: "balance", money: true },
      { key: "count", label: L("Bills", "ሂሳቦች", "Herregoota"), agg: "count" },
    ],
    columns: [
      { key: "due_on", label: L("Due", "የሚደርስበት", "Guyyaa ga'u"), eth_date: true },
      RENTER, PROPERTY, UNIT,
      { key: "amount", label: L("Rent", "ኪራይ", "Kiraa"), money: true },
      { key: "paid", label: L("Paid", "የተከፈለ", "Kaffalame"), money: true },
      { key: "balance", label: L("Owed", "ያልተከፈለ", "Hafe"), money: true },
    ],
  },
  {
    key: "owed",
    title: L("Who owes now", "አሁን ያልከፈሉ", "Kan amma liqeeffate"),
    source: { view: SOURCES.owed },
    tiles: [
      { key: "owed", label: L("Owed now", "አሁን ያልተከፈለ", "Liqaa amma"), agg: "sum", col: "owed", money: true },
      { key: "overdue", label: L("Past due", "ጊዜው ያለፈ", "Yeroon darbe"), agg: "sum", col: "overdue", money: true },
      { key: "count", label: L("Leases owing", "ያልከፈሉ ውሎች", "Waliigaltee liqaa qaban"), agg: "count" },
    ],
    columns: [
      RENTER,
      { key: "phone", label: L("Phone", "ስልክ", "Bilbila") },
      PROPERTY, UNIT,
      { key: "owed", label: L("Owed", "ያልተከፈለ", "Liqaa"), money: true },
      { key: "overdue", label: L("Past due", "ጊዜው ያለፈ", "Yeroon darbe"), money: true },
      { key: "oldest_overdue_on", label: L("Oldest due", "የቆየው", "Kan durii"), eth_date: true },
    ],
  },
];
