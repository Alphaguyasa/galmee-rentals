import "server-only";
import type { YearBill } from "@/lib/rent-year";
import { billKind, type BillKind } from "@/lib/corrections";
import { rentalErrorKey } from "@/lib/rental-errors";
import { phoneForms, phoneSearch } from "@/lib/phone";
import { sameName } from "@/lib/same-name";
import { emptySince, type EmptyDoor } from "@/lib/empty-doors";
import { readByIds, readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import type { Enums } from "@/lib/database.types";
import { addisDay } from "@/lib/addis-time";
import { shiftDay } from "@/lib/galmee/eth-calendar";
import { renterStatement, type RenterStatement } from "@/lib/renter-statement";
import { billKinds, getCorrections } from "./corrections";
import { getSession } from "./session";
import { parseSnapshot, type StoredRentPayment } from "@/lib/rent-receipt";

export type Result<T = void> = { ok: true; data: T } | { ok: false; error: string };

function fail(error: { message: string; code?: string } | null): { ok: false; error: string } {
  // `paused` (Galmee holds the account) also comes with this code.
  if (error?.code === "42501" && rentalErrorKey(error.message) !== "locked") return { ok: false, error: "not_allowed" };
  if (error?.code === "23505") return { ok: false, error: "name_taken" };
  return { ok: false, error: rentalErrorKey(error?.message) };
}

/** Commas and parentheses would break a PostgREST `or` filter; wildcards would widen it. */
function safeTerm(q: string) {
  return q.replace(/[,()%_*\\]/g, " ").trim();
}

const n = (v: number | null | undefined) => v ?? 0;

export type UnitFilter = "all" | "vacant" | "late";

export type UnitRow = {
  id: string;
  propertyId: string;
  propertyName: string;
  label: string;
  kind: string;
  monthlyRent: number;
  leaseId: string | null;
  tenantName: string | null;
  overdue: number;
  oldestOverdueOn: string | null;
};

export async function listUnits(q: string, filter: UnitFilter): Promise<UnitRow[]> {
  const supabase = await createClient();
  const term = safeTerm(q);
  const phone = phoneSearch(term);
  // The totals on the first screen are added up from these rows, so every door is read.
  const { rows } = await readPages((from, to) => {
    let query = supabase
      .from("rn_unit_board")
      .select("id, property_id, property_name, label, kind, monthly_rent, lease_id, tenant_name, overdue, oldest_overdue_on")
      .eq("active", true);
    if (term) query = query.or(`tenant_name.ilike.%${term}%,tenant_phone.ilike.%${phone ?? term}%,label.ilike.%${term}%,property_name.ilike.%${term}%`);
    if (filter === "vacant") query = query.is("lease_id", null);
    if (filter === "late") query = query.gt("overdue", 0);
    return query.order("property_name").order("label").order("id").range(from, to);
  }, 20_000);
  return rows.map((u) => ({
    id: u.id!,
    propertyId: u.property_id!,
    propertyName: u.property_name!,
    label: u.label!,
    kind: u.kind!,
    monthlyRent: n(u.monthly_rent),
    leaseId: u.lease_id,
    tenantName: u.tenant_name,
    overdue: n(u.overdue),
    oldestOverdueOn: u.oldest_overdue_on,
  }));
}

export type RentedDoor = { unitId: string; propertyId: string; propertyName: string; label: string; leaseId: string; tenantName: string; tenantPhone: string | null; /** What this renter pays, not what is asked for the door. */ rent: number; startOn: string };

/** Every door somebody rents, with the renter's own rent. */
export async function listRentedDoors(): Promise<RentedDoor[]> {
  const doors = (await listUnits("", "all")).filter((u) => u.leaseId);
  const supabase = await createClient();
  const leases = await readByIds(doors.map((u) => u.leaseId!), (some, from, to) => supabase.from("rn_lease_board").select("id, monthly_rent, tenant_phone, start_on").in("id", some).order("id").range(from, to));
  const own = new Map(leases.map((l) => [l.id, l]));
  return doors.map((u) => ({ unitId: u.id, propertyId: u.propertyId, propertyName: u.propertyName, label: u.label, leaseId: u.leaseId!, tenantName: u.tenantName ?? "", tenantPhone: own.get(u.leaseId!)?.tenant_phone ?? null, rent: Number(own.get(u.leaseId!)?.monthly_rent ?? u.monthlyRent), startOn: own.get(u.leaseId!)?.start_on ?? "" }));
}

/** Since when each of these empty doors is empty. */
export async function listEmptySince(units: readonly string[], today: string): Promise<Map<string, EmptyDoor>> {
  if (units.length === 0) return new Map();
  const supabase = await createClient();
  const [doors, ended] = await Promise.all([
    readByIds(units, (some, from, to) => supabase.from("rn_units").select("id, created_at").in("id", some).order("id").range(from, to)),
    readByIds(units, (some, from, to) => supabase.from("rn_leases").select("id, unit_id, end_on").in("unit_id", some).eq("status", "ended").not("end_on", "is", null).order("id").range(from, to)),
  ]);
  return emptySince(
    doors.map((d) => ({ id: d.id, addedOn: addisDay(d.created_at) })),
    ended.flatMap((l) => (l.end_on ? [{ unitId: l.unit_id, endOn: l.end_on }] : [])),
    today,
  );
}

export type PropertyRow = { id: string; name: string; address: string | null };

export async function listProperties(): Promise<PropertyRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("rn_properties").select("id, name, address").eq("active", true).order("name");
  if (error) throw error;
  return data;
}

export async function getUnit(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("rn_unit_board").select("id, property_name, label, kind, monthly_rent, lease_id").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { id: data.id!, propertyName: data.property_name!, label: data.label!, kind: data.kind!, monthlyRent: n(data.monthly_rent), leaseId: data.lease_id };
}

/** What an ad starts from: the property's address and the business's phone. */
export async function getAdContact(unitId: string): Promise<{ address: string | null; phone: string | null }> {
  const supabase = await createClient();
  const { tenant } = await getSession();
  const [unit, business] = await Promise.all([
    supabase.from("rn_units").select("rn_properties(address)").eq("id", unitId).maybeSingle(),
    supabase.from("tenants").select("phone").eq("id", tenant.id).maybeSingle(),
  ]);
  if (unit.error) throw unit.error;
  if (business.error) throw business.error;
  return { address: unit.data?.rn_properties?.address ?? null, phone: business.data?.phone ?? null };
}

export type LateRow = {
  leaseId: string;
  tenantName: string;
  tenantPhone: string | null;
  propertyName: string;
  unitLabel: string;
  overdue: number;
  months: number;
  oldestOverdueOn: string;
};

export async function listLate(): Promise<LateRow[]> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("rn_lease_board")
        .select("id, tenant_name, tenant_phone, property_name, unit_label, overdue, overdue_count, oldest_overdue_on")
        .gt("overdue", 0)
        .order("oldest_overdue_on")
        .order("id")
        .range(from, to),
    20_000,
  );
  return rows.map((l) => ({
    leaseId: l.id!,
    tenantName: l.tenant_name!,
    tenantPhone: l.tenant_phone,
    propertyName: l.property_name!,
    unitLabel: l.unit_label!,
    overdue: n(l.overdue),
    months: n(l.overdue_count),
    oldestOverdueOn: l.oldest_overdue_on!,
  }));
}

export type DueSoonRow = { leaseId: string; tenantName: string; tenantPhone: string | null; unitLabel: string; propertyName: string; amount: number; dueOn: string };

/** Open bills that fall due from today to three days ahead, one line per renter. */
export async function listDueSoon(today: string): Promise<DueSoonRow[]> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("rn_invoice_board")
        .select("id, lease_id, due_on, balance, tenant_name, unit_label, property_name")
        .gt("balance", 0)
        .gte("due_on", today)
        .lte("due_on", shiftDay(today, 3))
        .order("due_on")
        .order("id")
        .range(from, to),
    20_000,
  );
  const leases = await readByIds([...new Set(rows.map((r) => r.lease_id!))], (some, from, to) => supabase.from("rn_lease_board").select("id, tenant_phone").in("id", some).order("id").range(from, to));
  const phones = new Map(leases.map((l) => [l.id, l.tenant_phone]));
  const byLease = new Map<string, DueSoonRow>();
  for (const r of rows) {
    const row = byLease.get(r.lease_id!) ?? { leaseId: r.lease_id!, tenantName: r.tenant_name!, tenantPhone: phones.get(r.lease_id!) ?? null, unitLabel: r.unit_label!, propertyName: r.property_name ?? "", amount: 0, dueOn: r.due_on! };
    row.amount = (Math.round(row.amount * 100) + Math.round(n(r.balance) * 100)) / 100;
    byLease.set(r.lease_id!, row);
  }
  return [...byLease.values()];
}

export type InvoiceRow = { id: string; kind: BillKind; note: string | null; ethYear: number; ethMonth: number; dueOn: string; amount: number; paid: number; balance: number };

export type LeaseCard = {
  id: string;
  customerId: string | null;
  tenantName: string;
  tenantPhone: string | null;
  propertyName: string;
  unitLabel: string;
  unitId: string;
  /** Set on an ended rental whose unit nobody has taken since. */
  emptyUnitId: string | null;
  status: string;
  startOn: string;
  endOn: string | null;
  monthlyRent: number;
  dueDay: number;
  deposit: number;
  advance: number;
  openBalance: number;
  overdue: number;
  nextDueOn: string | null;
  invoices: InvoiceRow[];
  payments: { id: string; amount: number; method: Enums<"pay_method">; reference: string | null; createdAt: string }[];
};

export async function getLease(id: string): Promise<LeaseCard | null> {
  const supabase = await createClient();
  const [board, invoices, payments, kinds] = await Promise.all([
    supabase
      .from("rn_lease_board")
      .select("id, customer_id, tenant_name, tenant_phone, property_name, unit_id, unit_label, status, start_on, end_on, monthly_rent, due_day, deposit, advance, open_balance, overdue, next_due_on")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("rn_rent_invoices").select("id, eth_year, eth_month, due_on, amount, paid, balance").eq("lease_id", id).eq("voided", false).order("due_on", { ascending: false }).limit(60),
    supabase.from("rn_payments").select("id, amount, method, reference, created_at").eq("lease_id", id).order("created_at", { ascending: false }).limit(60),
    billKinds({ lease: id }),
  ]);
  if (board.error) throw board.error;
  if (invoices.error) throw invoices.error;
  if (payments.error) throw payments.error;
  const l = board.data;
  if (!l) return null;
  const unit = l.status === "ended" && l.unit_id ? await getUnit(l.unit_id) : null;
  return {
    id: l.id!,
    customerId: l.customer_id,
    tenantName: l.tenant_name!,
    tenantPhone: l.tenant_phone,
    propertyName: l.property_name!,
    unitLabel: l.unit_label!,
    unitId: l.unit_id!,
    emptyUnitId: unit && !unit.leaseId ? unit.id : null,
    status: l.status!,
    startOn: l.start_on!,
    endOn: l.end_on,
    monthlyRent: n(l.monthly_rent),
    dueDay: n(l.due_day),
    deposit: n(l.deposit),
    advance: n(l.advance),
    openBalance: n(l.open_balance),
    overdue: n(l.overdue),
    nextDueOn: l.next_due_on,
    invoices: invoices.data.map((i) => ({ id: i.id, kind: billKind(kinds.get(i.id)?.kind), note: kinds.get(i.id)?.note ?? null, ethYear: i.eth_year, ethMonth: i.eth_month, dueOn: i.due_on, amount: i.amount, paid: i.paid, balance: n(i.balance) })),
    payments: payments.data.map((p) => ({ id: p.id, amount: p.amount, method: p.method, reference: p.reference, createdAt: p.created_at })),
  };
}

/** Every bill and payment of one rental from the first day of a period to the last, with what was owed before it. */
export async function getRenterStatement(lease: string, from: string, to: string): Promise<RenterStatement> {
  const supabase = await createClient();
  const [bills, payments, kinds, fixes] = await Promise.all([
    readPages((a, b) => supabase.from("rn_rent_invoices").select("id, eth_year, eth_month, due_on, amount").eq("lease_id", lease).eq("voided", false).lte("due_on", to).order("due_on").order("id").range(a, b), 20_000),
    readPages((a, b) => supabase.from("rn_payments").select("id, amount, method, receipt_no, created_at").eq("lease_id", lease).order("created_at").order("id").range(a, b), 20_000),
    billKinds({ lease }),
    getCorrections(lease),
  ]);
  return renterStatement(
    bills.rows.map((b) => ({ id: b.id, kind: billKind(kinds.get(b.id)?.kind), note: kinds.get(b.id)?.note ?? null, year: b.eth_year, month: b.eth_month, day: b.due_on, amount: b.amount })),
    payments.rows.map((p) => ({ id: p.id, day: addisDay(p.created_at), amount: p.amount, method: p.method, receiptNo: p.receipt_no })),
    [...fixes.cancelled.values()].map((c) => ({ ...c, day: addisDay(c.at) })),
    from,
    to,
  );
}

export async function addProperty(input: { name: string; address?: string }): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.from("rn_properties").insert({ name: input.name, address: input.address ?? null });
  return error ? fail(error) : { ok: true, data: undefined };
}

/** One door or several of the same kind and rent; those the property already has are left as they are. */
export async function addUnits(input: { property: string; labels: string[]; kind: string; rent: number }): Promise<Result> {
  const supabase = await createClient();
  const known = await supabase.from("rn_units").select("label").eq("property_id", input.property).in("label", input.labels);
  if (known.error) return fail(known.error);
  const there = new Set(known.data.map((u) => u.label));
  const fresh = input.labels.filter((l) => !there.has(l));
  if (fresh.length === 0) return { ok: false, error: "name_taken" };
  const { error } = await supabase.from("rn_units").insert(fresh.map((label) => ({ property_id: input.property, label, kind: input.kind, monthly_rent: input.rent })));
  return error ? fail(error) : { ok: true, data: undefined };
}

/** Corrects a property's name and address. */
export async function updateProperty(input: { property: string; name: string; address?: string }): Promise<Result> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("rn_properties").update({ name: input.name, address: input.address ?? null }).eq("id", input.property).select("id");
  if (error) return fail(error);
  return data.length === 1 ? { ok: true, data: undefined } : { ok: false, error: "not_allowed" };
}

/** Corrects a door. A door someone rents cannot be taken off the list; the rent asked here is for the next renter. */
export async function updateUnit(input: { unit: string; label: string; kind: string; rent: number; active: boolean }): Promise<Result> {
  const supabase = await createClient();
  if (!input.active) {
    const rented = await supabase.from("rn_leases").select("id").eq("unit_id", input.unit).eq("status", "active").limit(1);
    if (rented.error) return fail(rented.error);
    if (rented.data.length > 0) return { ok: false, error: "door_rented" };
  }
  const { data, error } = await supabase.from("rn_units").update({ label: input.label, kind: input.kind, monthly_rent: input.rent, active: input.active }).eq("id", input.unit).select("id");
  if (error) return fail(error);
  return data.length === 1 ? { ok: true, data: undefined } : { ok: false, error: "not_allowed" };
}

export type DoorRow = { id: string; propertyId: string; label: string; kind: string; monthlyRent: number; active: boolean };

/** Every door for Setup, also those taken off the list. */
export async function listDoors(): Promise<DoorRow[]> {
  const supabase = await createClient();
  const { rows } = await readPages((from, to) => supabase.from("rn_units").select("id, property_id, label, kind, monthly_rent, active").order("label").order("id").range(from, to), 20_000);
  return rows.map((u) => ({ id: u.id, propertyId: u.property_id, label: u.label, kind: u.kind, monthlyRent: u.monthly_rent, active: u.active }));
}

/** Corrects a renter's name and phone; a phone another renter has is refused. */
export async function updateRenter(lease: string, input: { name: string; phone?: string }): Promise<Result> {
  const supabase = await createClient();
  const { data: row, error } = await supabase.from("rn_leases").select("customer_id").eq("id", lease).maybeSingle();
  if (error) return fail(error);
  if (!row) return { ok: false, error: "lease_not_found" };
  if (input.phone) {
    const other = await supabase.from("customers").select("id").in("phone", phoneForms(input.phone)).neq("id", row.customer_id).limit(1);
    if (other.error) return fail(other.error);
    if (other.data.length > 0) return { ok: false, error: "phone_taken" };
  }
  const saved = await supabase.from("customers").update({ name: input.name, phone: input.phone ?? null }).eq("id", row.customer_id).select("id");
  if (saved.error) return fail(saved.error);
  return saved.data.length === 1 ? { ok: true, data: undefined } : { ok: false, error: "not_allowed" };
}

export type StartLeaseResult = Result<string> | { ok: false; error: "phone_of_other"; who: string };

export async function startLease(input: { unit: string; name: string; phone?: string; start: string; rent: number; dueDay: number; deposit: number; clientRef: string }): Promise<StartLeaseResult> {
  const supabase = await createClient();
  if (input.phone) {
    // `rn_start_lease` takes whoever has this phone. Somebody of another name would get this renter's rent and debt.
    const owner = await supabase.from("customers").select("name").eq("phone", input.phone).order("created_at").limit(1);
    if (owner.error) return fail(owner.error);
    if (owner.data[0] && !sameName(owner.data[0].name, input.name)) return { ok: false, error: "phone_of_other", who: owner.data[0].name };
  }
  const { data, error } = await supabase.rpc("rn_start_lease", {
    p_unit: input.unit,
    p_name: input.name,
    p_phone: input.phone ?? "",
    p_start: input.start,
    p_rent: input.rent,
    p_due_day: input.dueDay,
    p_deposit: input.deposit,
    p_client_ref: input.clientRef,
  });
  return error ? fail(error) : { ok: true, data };
}

export async function endLease(input: { lease: string; end: string }): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("rn_end_lease", { p_lease: input.lease, p_end: input.end });
  return error ? fail(error) : { ok: true, data: undefined };
}

/** Queues today's SMS reminders (3 days before and on the due date); each goes out once. */
export async function queueReminders(): Promise<Result<number>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("rn_queue_reminders");
  return error ? fail(error) : { ok: true, data };
}

export async function generateInvoices(): Promise<Result<number>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("rn_generate_invoices");
  return error ? fail(error) : { ok: true, data };
}

export type MonthRow = { id: string; kind: BillKind; leaseId: string; dueOn: string; amount: number; paid: number; balance: number; tenantName: string; unitLabel: string; propertyName: string };

export async function listMonth(year: number, month: number): Promise<MonthRow[]> {
  const supabase = await createClient();
  // The month's totals are added up from these rows, so every bill has to be read.
  const [{ rows }, kinds] = await Promise.all([readPages(
    (from, to) =>
      supabase
        .from("rn_invoice_board")
        .select("id, lease_id, due_on, amount, paid, balance, tenant_name, unit_label, property_name")
        .eq("eth_year", year)
        .eq("eth_month", month)
        .order("due_on")
        .order("property_name")
        .order("id")
        .range(from, to),
    20_000,
  ), billKinds({ year, month })]);
  return rows.map((i) => ({
    id: i.id!,
    kind: billKind(kinds.get(i.id!)?.kind),
    leaseId: i.lease_id!,
    dueOn: i.due_on!,
    amount: n(i.amount),
    paid: n(i.paid),
    balance: n(i.balance),
    tenantName: i.tenant_name!,
    unitLabel: i.unit_label!,
    propertyName: i.property_name!,
  }));
}

/** Every rent bill of an Ethiopian year; water, electricity and other bills are left out. */
export async function listYearRents(year: number): Promise<YearBill[]> {
  const supabase = await createClient();
  const [{ rows, capped }, other] = await Promise.all([
    readPages(
      (from, to) =>
        supabase.from("rn_invoice_board").select("id, lease_id, eth_month, due_on, amount, paid, balance, tenant_name, unit_label, property_name").eq("eth_year", year).order("id").range(from, to),
      50_000,
    ),
    readPages((from, to) => supabase.from("rn_rent_invoices").select("id").eq("eth_year", year).neq("kind", "rent").order("id").range(from, to), 50_000),
  ]);
  // Sums with bills missing would be wrong numbers shown as right ones.
  if (capped || other.capped) throw new Error("rent_year_too_many_bills");
  const notRent = new Set(other.rows.map((r) => r.id));
  return rows.flatMap((i) =>
    i.id && !notRent.has(i.id) && i.eth_month! >= 1 && i.eth_month! <= 12
      ? [{ leaseId: i.lease_id!, tenantName: i.tenant_name!, unitLabel: i.unit_label!, propertyName: i.property_name!, month: i.eth_month!, amount: n(i.amount), paid: n(i.paid), balance: n(i.balance), dueOn: i.due_on! }]
      : [],
  );
}

export type ListingRow = { id: string; title: string; deal: string; kind: string; area: string | null; bedrooms: number | null; price: number; ownerName: string | null; ownerPhone: string | null };
export type RequestRow = { id: string; clientName: string; clientPhone: string | null; deal: string; kind: string | null; area: string | null; minBedrooms: number | null; maxPrice: number; matches: ListingRow[] };

const LISTING_COLUMNS = "id, title, deal, kind, area, bedrooms, price, owner_name, owner_phone";

export async function listBroker(): Promise<{ listings: ListingRow[]; requests: RequestRow[] }> {
  const supabase = await createClient();
  const [listings, requests, matches] = await Promise.all([
    supabase.from("rn_listings").select(LISTING_COLUMNS).eq("status", "open").order("created_at", { ascending: false }).limit(200),
    supabase.from("rn_client_requests").select("id, client_name, client_phone, deal, kind, area, min_bedrooms, max_price").eq("status", "open").order("created_at", { ascending: false }).limit(200),
    readPages(
      (from, to) => supabase.from("rn_listing_matches").select("request_id, listing_id").order("request_id").order("listing_id").range(from, to),
      20_000,
    ),
  ]);
  if (listings.error) throw listings.error;
  if (requests.error) throw requests.error;
  const rows: ListingRow[] = listings.data.map((l) => ({ id: l.id, title: l.title, deal: l.deal, kind: l.kind, area: l.area, bedrooms: l.bedrooms, price: l.price, ownerName: l.owner_name, ownerPhone: l.owner_phone }));
  const byId = new Map(rows.map((l) => [l.id, l]));
  return {
    listings: rows,
    requests: requests.data.map((r) => ({
      id: r.id,
      clientName: r.client_name,
      clientPhone: r.client_phone,
      deal: r.deal,
      kind: r.kind,
      area: r.area,
      minBedrooms: r.min_bedrooms,
      maxPrice: r.max_price,
      matches: matches.rows.filter((m) => m.request_id === r.id).flatMap((m) => {
        const hit = byId.get(m.listing_id!);
        return hit ? [hit] : [];
      }),
    })),
  };
}

type ListingInput = { title: string; deal: string; kind: string; area?: string; bedrooms?: number; price: number; ownerName?: string; ownerPhone?: string };
const listingRow = (i: ListingInput) => ({
  title: i.title, deal: i.deal, kind: i.kind, area: i.area ?? null, bedrooms: i.bedrooms ?? null, price: i.price, owner_name: i.ownerName ?? null, owner_phone: i.ownerPhone ?? null,
});
type RequestInput = { name: string; phone?: string; deal: string; kind?: string; area?: string; minBedrooms?: number; maxPrice: number };
const requestRow = (i: RequestInput) => ({
  client_name: i.name, client_phone: i.phone ?? null, deal: i.deal, kind: i.kind ?? null, area: i.area ?? null, min_bedrooms: i.minBedrooms ?? null, max_price: i.maxPrice,
});
/** RLS hides rows the caller may not change, so an empty result means "not allowed or gone". */
const changed = ({ data, error }: { data: unknown[] | null; error: { code?: string; message: string } | null }): Result =>
  error ? fail(error) : (data ?? []).length === 0 ? { ok: false, error: "not_allowed" } : { ok: true, data: undefined };

export async function addListing(input: ListingInput): Promise<Result> {
  const { error } = await (await createClient()).from("rn_listings").insert(listingRow(input));
  return error ? fail(error) : { ok: true, data: undefined };
}

/** Another price, another phone, something typed wrong. */
export async function updateListing(id: string, input: ListingInput): Promise<Result> {
  return changed(await (await createClient()).from("rn_listings").update(listingRow(input)).eq("id", id).select("id"));
}

export async function addClientRequest(input: RequestInput): Promise<Result> {
  const { error } = await (await createClient()).from("rn_client_requests").insert(requestRow(input));
  return error ? fail(error) : { ok: true, data: undefined };
}

export async function updateClientRequest(id: string, input: RequestInput): Promise<Result> {
  return changed(await (await createClient()).from("rn_client_requests").update(requestRow(input)).eq("id", id).select("id"));
}

/** Closed when it is rented, sold or found; open again when that falls through. */
export async function setListingOpen(id: string, open: boolean): Promise<Result> {
  return changed(await (await createClient()).from("rn_listings").update({ status: open ? "open" : "closed" }).eq("id", id).select("id"));
}

export async function setClientRequestOpen(id: string, open: boolean): Promise<Result> {
  return changed(await (await createClient()).from("rn_client_requests").update({ status: open ? "open" : "closed" }).eq("id", id).select("id"));
}

const CLOSED_SHOWN = 30;

/** The last ones that were closed, to open again. */
export async function listClosedBroker(): Promise<{ listings: { id: string; title: string; price: number }[]; requests: { id: string; name: string; price: number }[] }> {
  const supabase = await createClient();
  const [listings, requests] = await Promise.all([
    supabase.from("rn_listings").select("id, title, price").eq("status", "closed").order("created_at", { ascending: false }).limit(CLOSED_SHOWN),
    supabase.from("rn_client_requests").select("id, client_name, max_price").eq("status", "closed").order("created_at", { ascending: false }).limit(CLOSED_SHOWN),
  ]);
  if (listings.error) throw listings.error;
  if (requests.error) throw requests.error;
  return { listings: listings.data, requests: requests.data.map((r) => ({ id: r.id, name: r.client_name, price: r.max_price })) };
}

export type SeekerMatch = { requestId: string; name: string; phone: string | null; maxPrice: number; alerted: boolean };

/** Open "rent" client requests that fit this vacant door (kind, budget, area). */
export async function listSeekersForUnit(unitId: string): Promise<SeekerMatch[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("rn_vacancy_matches")
    .select("request_id, client_name, client_phone, max_price, alerted")
    .eq("unit_id", unitId)
    .order("max_price", { ascending: true })
    .limit(100);
  if (error) throw error;
  return data.map((m) => ({ requestId: m.request_id!, name: m.client_name!, phone: m.client_phone, maxPrice: n(m.max_price), alerted: Boolean(m.alerted) }));
}

export type SeekerForDoor = { unitId: string; requestId: string; name: string; phone: string | null; propertyName: string; unitLabel: string; kind: string; rent: number };

/** Everybody looking for a place that one of the empty doors would suit, one line per person: the cheapest door that fits. */
export async function listSeekersForEmptyDoors(): Promise<SeekerForDoor[]> {
  const supabase = await createClient();
  // One line per person and door: fifty people and fifty doors are more than one answer of the database holds.
  const { rows: data } = await readPages(
    (from, to) => supabase.from("rn_vacancy_matches").select("unit_id, request_id, client_name, client_phone").order("request_id").order("unit_id").range(from, to),
    50_000,
  );
  const doors = await readByIds([...new Set(data.map((m) => m.unit_id!))], (some, from, to) => supabase.from("rn_unit_board").select("id, property_name, label, kind, monthly_rent, lease_id").in("id", some).order("id").range(from, to));
  const byId = new Map(doors.filter((d) => !d.lease_id).map((d) => [d.id, d]));
  const best = new Map<string, SeekerForDoor>();
  for (const m of data) {
    const d = byId.get(m.unit_id!);
    if (!d) continue;
    const known = best.get(m.request_id!);
    if (known && known.rent <= n(d.monthly_rent)) continue;
    best.set(m.request_id!, { unitId: d.id!, requestId: m.request_id!, name: m.client_name!, phone: m.client_phone, propertyName: d.property_name!, unitLabel: d.label!, kind: d.kind!, rent: n(d.monthly_rent) });
  }
  return [...best.values()];
}

/** Queues one SMS per matching seeker not yet told about this door; returns how many were queued. */
export async function alertSeekers(unitId: string): Promise<Result<number>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("rn_alert_seekers", { p_unit: unitId });
  return error ? fail(error) : { ok: true, data: data ?? 0 };
}

export async function loadDemoData(): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("rn_load_demo");
  return error ? fail(error) : { ok: true, data: undefined };
}

/** A rent payment with what the receipt needs. Reprints read the stored row, never recomputed balances. */
export async function getRentReceipt(id: string): Promise<(StoredRentPayment & { leaseId: string }) | null> {
  const supabase = await createClient();
  const pay = await supabase.from("rn_payments").select("lease_id, receipt_no, receipt, created_at, amount, method, reference").eq("id", id).maybeSingle();
  if (pay.error) throw pay.error;
  if (!pay.data) return null;
  const row = pay.data;
  const lease = await supabase
    .from("rn_lease_board")
    .select("tenant_name, tenant_phone, property_name, unit_label")
    .eq("id", row.lease_id)
    .maybeSingle();
  if (lease.error) throw lease.error;
  if (!lease.data) return null;
  return {
    leaseId: row.lease_id,
    receiptNo: row.receipt_no,
    createdAt: row.created_at,
    amount: row.amount,
    method: row.method,
    reference: row.reference,
    tenantName: lease.data.tenant_name ?? "",
    tenantPhone: lease.data.tenant_phone,
    door: `${lease.data.property_name ?? ""} · ${lease.data.unit_label ?? ""}`,
    snapshot: parseSnapshot(row.receipt),
  };
}
