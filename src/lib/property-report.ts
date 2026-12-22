/**
 * Collected vs outstanding per property for one Ethiopian month, from the month's rent bills.
 * Money is added in cents so sums never drift.
 */
export type BillRow = { propertyName: string; amount: number; paid: number; balance: number; tenantName: string; unitLabel: string; dueOn: string };
/** A bill with what it is for, in the reader's language, as the last column of the CSV. */
export type NamedBill = BillRow & { what: string };

export type PropertyTotals = { propertyName: string; bills: number; billed: number; collected: number; outstanding: number; unpaidBills: number };

const cents = (n: number) => Math.round(n * 100);

export function propertyReport(rows: BillRow[]): { properties: PropertyTotals[]; total: PropertyTotals } {
  const by = new Map<string, { bills: number; billed: number; collected: number; outstanding: number; unpaid: number }>();
  for (const r of rows) {
    const p = by.get(r.propertyName) ?? { bills: 0, billed: 0, collected: 0, outstanding: 0, unpaid: 0 };
    p.bills += 1;
    p.billed += cents(r.amount);
    p.collected += cents(r.paid);
    p.outstanding += cents(Math.max(r.balance, 0));
    if (r.balance > 0) p.unpaid += 1;
    by.set(r.propertyName, p);
  }
  const out = (name: string, p: { bills: number; billed: number; collected: number; outstanding: number; unpaid: number }): PropertyTotals => ({
    propertyName: name,
    bills: p.bills,
    billed: p.billed / 100,
    collected: p.collected / 100,
    outstanding: p.outstanding / 100,
    unpaidBills: p.unpaid,
  });
  const properties = [...by.entries()].map(([name, p]) => out(name, p)).sort((a, b) => b.outstanding - a.outstanding || a.propertyName.localeCompare(b.propertyName));
  const sum = [...by.values()].reduce(
    (a, p) => ({ bills: a.bills + p.bills, billed: a.billed + p.billed, collected: a.collected + p.collected, outstanding: a.outstanding + p.outstanding, unpaid: a.unpaid + p.unpaid }),
    { bills: 0, billed: 0, collected: 0, outstanding: 0, unpaid: 0 },
  );
  return { properties, total: out("", sum) };
}

/** One CSV field: quoted when needed; a leading = + - @ is neutralised so a spreadsheet never runs it as a formula. */
export function csvField(value: string | number): string {
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The month's bills as CSV, one row per bill, with a header row. Starts with a BOM so Excel reads Amharic. */
export function billsCsv(rows: NamedBill[], header: string[]): string {
  const lines = [header, ...rows.map((r) => [r.propertyName, r.unitLabel, r.tenantName, r.dueOn, r.amount.toFixed(2), r.paid.toFixed(2), Math.max(r.balance, 0).toFixed(2), r.what])];
  return "﻿" + lines.map((l) => l.map(csvField).join(",")).join("\r\n") + "\r\n";
}
