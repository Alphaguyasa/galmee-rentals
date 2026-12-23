/**
 * The statement an agent hands a landlord: every unit of one property for one Ethiopian
 * month, what was billed, collected and is still owed, the agent's fee on what was
 * collected, what was spent on the property and what goes to the owner. Money is added in cents so sums never drift.
 */
import type { BillRow } from "@/lib/property-report";

export type StatementLine = { unitLabel: string; tenantName: string; dueOn: string; billed: number; collected: number; outstanding: number };

export type OwnerStatement = {
  propertyName: string;
  lines: StatementLine[];
  billed: number;
  collected: number;
  outstanding: number;
  feePercent: number;
  fee: number;
  /** Repairs and other costs of the property in the month. */
  costs: number;
  netToOwner: number;
};

/** Highest agent fee accepted, in percent. */
export const MAX_FEE_PERCENT = 50;

/** The agent's fee from the address bar: 0 to 50 %, at most two decimals; anything else is 0. */
export function parseFeePercent(text: string | null | undefined): number {
  if (!text) return 0;
  const s = text.trim().replace(",", ".");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) return 0;
  const n = Number(s);
  return n <= MAX_FEE_PERCENT ? n : 0;
}

const cents = (n: number) => Math.round(n * 100);

/** Unit labels in the order people read them: "A2" before "A10", "Shop 3" before "Shop 12". */
const byUnit = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** The statement for one property, or null when that property has no bills in the month. */
export function ownerStatement(rows: BillRow[], propertyName: string, feePercent: number, costs = 0): OwnerStatement | null {
  const mine = rows.filter((r) => r.propertyName === propertyName);
  if (mine.length === 0) return null;
  const lines = mine
    .map((r) => ({
      unitLabel: r.unitLabel,
      tenantName: r.tenantName,
      dueOn: r.dueOn,
      billed: r.amount,
      collected: r.paid,
      outstanding: Math.max(r.balance, 0),
    }))
    .sort((a, b) => byUnit.compare(a.unitLabel, b.unitLabel) || a.dueOn.localeCompare(b.dueOn));
  const billed = lines.reduce((s, l) => s + cents(l.billed), 0);
  const collected = lines.reduce((s, l) => s + cents(l.collected), 0);
  const outstanding = lines.reduce((s, l) => s + cents(l.outstanding), 0);
  const fee = Math.round((collected * feePercent) / 100);
  return {
    propertyName,
    lines,
    billed: billed / 100,
    collected: collected / 100,
    outstanding: outstanding / 100,
    feePercent,
    fee: fee / 100,
    costs,
    netToOwner: (collected - fee - cents(costs)) / 100,
  };
}

/** Properties that have bills in the month, in name order, for the statement picker. */
export function statementProperties(rows: BillRow[]): string[] {
  return [...new Set(rows.map((r) => r.propertyName))].sort((a, b) => a.localeCompare(b));
}
