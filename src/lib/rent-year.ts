/** Every door of the business against the twelve months of an Ethiopian year: who paid which rent. */
import type { XlsxCell } from "@/lib/xlsx";

export type YearBill = { leaseId: string; tenantName: string; unitLabel: string; propertyName: string; month: number; amount: number; paid: number; balance: number; dueOn: string };
export type YearCell = { state: "paid" | "part" | "late" | "open"; amount: number; paid: number };
export type YearRow = { leaseId: string; tenantName: string; unitLabel: string; months: (YearCell | null)[]; paid: number; owed: number };
export type YearProperty = { propertyName: string; rows: YearRow[]; monthPaid: number[]; monthBilled: number[]; paid: number; owed: number };

const c = (n: number) => Math.round(n * 100);
const add = (list: readonly number[]) => list.reduce((s, n) => s + c(n), 0) / 100;

/** Properties by name, doors in the order people count them (Shop 2 before Shop 10); two renters of one door in the order they came. */
export function rentYear(bills: readonly YearBill[], today: string): { properties: YearProperty[]; paid: number; owed: number; billed: number } {
  const properties = new Map<string, Map<string, { row: YearRow; first: number }>>();
  for (const b of bills) {
    const leases = properties.get(b.propertyName) ?? new Map<string, { row: YearRow; first: number }>();
    properties.set(b.propertyName, leases);
    const entry = leases.get(b.leaseId) ?? { row: { leaseId: b.leaseId, tenantName: b.tenantName, unitLabel: b.unitLabel, months: Array<YearCell | null>(12).fill(null), paid: 0, owed: 0 }, first: b.month };
    leases.set(b.leaseId, entry);
    entry.first = Math.min(entry.first, b.month);
    const old = entry.row.months[b.month - 1];
    const amount = add([old?.amount ?? 0, b.amount]);
    const paid = add([old?.paid ?? 0, b.paid]);
    const left = c(amount) - c(paid);
    const late = b.dueOn < today || old?.state === "late";
    entry.row.months[b.month - 1] = { amount, paid, state: left <= 0 ? "paid" : late ? "late" : paid > 0 ? "part" : "open" };
  }
  const out = [...properties].map(([propertyName, leases]): YearProperty => {
    const rows = [...leases.values()]
      .sort((a, b) => a.row.unitLabel.localeCompare(b.row.unitLabel, "en", { numeric: true }) || a.first - b.first)
      .map(({ row }) => ({ ...row, paid: add(row.months.map((m) => m?.paid ?? 0)), owed: add(row.months.map((m) => Math.max(0, (m?.amount ?? 0) - (m?.paid ?? 0)))) }));
    const month = (key: "paid" | "amount") => Array.from({ length: 12 }, (_, i) => add(rows.map((r) => r.months[i]?.[key] ?? 0)));
    return { propertyName, rows, monthPaid: month("paid"), monthBilled: month("amount"), paid: add(rows.map((r) => r.paid)), owed: add(rows.map((r) => r.owed)) };
  });
  out.sort((a, b) => a.propertyName.localeCompare(b.propertyName));
  return { properties: out, paid: add(out.map((p) => p.paid)), owed: add(out.map((p) => p.owed)), billed: add(out.flatMap((p) => p.monthBilled)) };
}

export type YearLabels = { property: string; door: string; renter: string; paid: string; owed: string; total: string; monthName: (month: number) => string };

/** Rent paid per month as numbers; a month without a bill stays empty. */
export function rentYearSheet(year: ReturnType<typeof rentYear>, l: YearLabels): XlsxCell[][] {
  const sums = (key: "monthPaid") => Array.from({ length: 12 }, (_, i) => add(year.properties.map((p) => p[key][i])));
  return [
    [l.property, l.door, l.renter, ...Array.from({ length: 12 }, (_, i) => l.monthName(i + 1)), l.paid, l.owed],
    ...year.properties.flatMap((p) => p.rows.map((r): XlsxCell[] => [p.propertyName, r.unitLabel, r.tenantName, ...r.months.map((m) => (m ? m.paid : null)), r.paid, r.owed])),
    [l.total, null, null, ...sums("monthPaid"), year.paid, year.owed],
  ];
}

export type RentMoney = { day: string; propertyName: string; amount: number };

/** Money received per property and Ethiopian month of the day it came in, for the owner's tax papers. `monthKey` gives a sortable key and its name. */
export function receivedByProperty(money: readonly RentMoney[], months: readonly { key: string; name: string }[], keyOf: (day: string) => string, total: string, property: string): XlsxCell[][] {
  const by = new Map<string, Map<string, number>>();
  for (const m of money) {
    const row = by.get(m.propertyName) ?? new Map<string, number>();
    const key = keyOf(m.day);
    row.set(key, (row.get(key) ?? 0) + c(m.amount));
    by.set(m.propertyName, row);
  }
  const line = (name: string, value: (key: string) => number): XlsxCell[] => {
    const list = months.map((m) => value(m.key));
    return [name, ...list.map((v) => v / 100), list.reduce((s, v) => s + v, 0) / 100];
  };
  return [
    [property, ...months.map((m) => m.name), total],
    ...[...by].sort((a, b) => a[0].localeCompare(b[0])).map(([name, row]) => line(name, (k) => row.get(k) ?? 0)),
    line(total, (k) => [...by.values()].reduce((s, row) => s + (row.get(k) ?? 0), 0)),
  ];
}
