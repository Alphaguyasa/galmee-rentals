import { z } from "zod";
import { ethMonthDays, ethToIso, isoToEth, shiftDay } from "@/lib/galmee/eth-calendar";
import { phoneSchema, UNIT_KINDS } from "@/server/validation";
import { plainNumber } from "@/lib/galmee/typed-number";

/**
 * Bringing an existing rent book into the app from Excel (saved as CSV): one row per door, with its renter
 * when it has one. Properties and doors that are missing are added; the renter moves in through the same
 * database function as the form, so bills are made the same way.
 */

/** Most rows one import may have. */
export const IMPORT_MAX_ROWS = 300;

export type ImportField = "property" | "door" | "kind" | "rent" | "renter" | "phone" | "paidUntil" | "dueDay" | "deposit";
type UnitKind = (typeof UNIT_KINDS)[number];

/**
 * Column titles accepted in the first row, in English, Amharic and Afaan Oromo.
 * Compared after lower-casing and removing spaces, dots, dashes and underscores.
 */
const HEADER_ALIASES: Record<ImportField, string[]> = {
  property: ["property", "building", "compound", "house", "ንብረት", "ህንፃ", "ሕንፃ", "ግቢ", "qabeenya", "gamoo", "mooraa"],
  door: ["door", "doorno", "doornumber", "unit", "room", "roomno", "roomnumber", "በር", "የበርቁጥር", "ክፍል", "የክፍልቁጥር", "balbala", "lakkoofsabalbalaa", "kutaa"],
  kind: ["type", "kind", "doortype", "ዓይነት", "አይነት", "gosa"],
  rent: ["rent", "monthlyrent", "rentamonth", "rentpermonth", "ኪራይ", "የወርኪራይ", "kiraa", "kiraajia", "kiraaji'aa"],
  renter: ["renter", "tenant", "name", "rentername", "tenantname", "fullname", "ተከራይ", "የተከራይስም", "ስም", "kireeffataa", "maqaa", "maqaakireeffataa"],
  phone: ["phone", "phonenumber", "mobile", "telephone", "ስልክ", "ስልክቁጥር", "bilbila", "lakkoofsabilbilaa"],
  paidUntil: ["paiduntil", "paidto", "paidupto", "paidthrough", "የተከፈለበትእስከ", "እስከየተከፈለ", "የተከፈለእስከ", "hangakaffalame", "kaffalamehanga"],
  dueDay: ["dueday", "payday", "rentday", "የክፍያቀን", "guyyaakaffaltii"],
  deposit: ["deposit", "guarantee", "ተቀማጭ", "ዋስትና", "qabsiisa"],
};

const KIND_ALIASES: Record<UnitKind, string[]> = {
  room: ["room", "ክፍል", "kutaa"],
  apartment: ["apartment", "flat", "condominium", "አፓርታማ", "ኮንዶሚኒየም", "apaartaamaa", "koondoominiyeemii"],
  house: ["house", "villa", "ቤት", "ቪላ", "mana"],
  shop: ["shop", "store", "ሱቅ", "suuqii"],
  office: ["office", "ቢሮ", "biiroo"],
};

function headerKey(s: string): string {
  return s.toLowerCase().replace(/[\s._\-()/:]+/g, "");
}

/** Names compared without caring about capitals or double spaces ("Bole  Road" is "bole road"). */
export const nameKey = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

function detectDelimiter(firstLine: string): string {
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length - 1] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

/**
 * Parses CSV text as saved by Excel or Google Sheets: optional BOM, comma, semicolon or tab
 * separators, quoted fields with doubled quotes and line breaks inside quotes. Blank rows are dropped.
 */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delim = detectDelimiter(firstLine);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"' && field === "") {
      quoted = true;
    } else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

export type ColumnMap = Partial<Record<ImportField, number>>;

/** Finds which column holds which field. Unknown columns are ignored. */
export function mapColumns(header: string[]): ColumnMap {
  const map: ColumnMap = {};
  header.forEach((title, index) => {
    const key = headerKey(title);
    for (const field of Object.keys(HEADER_ALIASES) as ImportField[]) {
      if (map[field] === undefined && HEADER_ALIASES[field].includes(key)) {
        map[field] = index;
        return;
      }
    }
  });
  return map;
}

const REQUIRED = ["property", "door", "rent"] as const;
export type MissingColumn = (typeof REQUIRED)[number];
export const missingColumns = (map: ColumnMap): MissingColumn[] => REQUIRED.filter((f) => map[f] === undefined);

function isoDay(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * A day as written in a rent book: 30/4/2019 or 2019-4-30 in the Ethiopian calendar, or 13/12/2026 in the
 * Gregorian one (day first). The two are told apart by the year: they are seven or eight years apart, and only
 * days near today make sense here. Returns YYYY-MM-DD (Gregorian), or null when it is not a real day.
 */
export function parseDay(text: string, today: string): string | null {
  const s = text.trim();
  const ymd = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (!ymd && !dmy) return null;
  const [y, m, d] = ymd ? [Number(ymd[1]), Number(ymd[2]), Number(ymd[3])] : [Number(dmy![3]), Number(dmy![2]), Number(dmy![1])];
  if (Math.abs(y - isoToEth(today).year) <= 3) {
    if (m < 1 || m > 13 || d < 1 || d > ethMonthDays(y, m)) return null;
    return ethToIso({ year: y, month: m, day: d });
  }
  return isoDay(y, m, d);
}

/** An amount in birr: "1,500", "1500.50", "ብር 1500" or "1500 ETB". Null when it is not a number. */
export function parseBirr(text: string): number | null {
  const s = plainNumber(text.replace(/ብር|birr|etb|br\.?/gi, "").trim());
  if (s === "") return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Number(s);
}

export type ImportRow = {
  property: string;
  door: string;
  kind: UnitKind;
  rent: number;
  renter?: { name: string; phone?: string; start: string; dueDay: number; deposit: number };
};

export type RowProblem = "property" | "door" | "kind" | "rent" | "renter" | "phone" | "paidUntil" | "dueDay" | "deposit" | "noRenter" | "doorTwice";

export type CheckedRow = {
  /** Line number in the file (the header is line 1). */
  line: number;
  property: string;
  door: string;
  renter: string;
  problems: RowProblem[];
  row?: ImportRow;
};

/** The database takes a move-in from 730 days back to 90 days ahead. */
const EARLIEST = -730;
const LATEST = 90;

/**
 * Checks each row. "Paid until" decides from when rent is counted: bills start the day after it, so a renter
 * who is up to date owes nothing now and one who is behind owes the missing months. Without it, rent counts
 * from today. Rows with problems are reported, never silently changed.
 */
export function checkRows(rows: string[][], map: ColumnMap, today: string): CheckedRow[] {
  const doors = new Set<string>();
  return rows.map((r, i) => {
    const cell = (f: ImportField) => (map[f] === undefined ? "" : (r[map[f]!] ?? "").trim().replace(/\s+/g, " "));
    const problems: RowProblem[] = [];

    const property = cell("property");
    if (property.length < 2 || property.length > 120) problems.push("property");
    const door = cell("door");
    if (door.length < 1 || door.length > 40) problems.push("door");
    const key = `${nameKey(property)}|${nameKey(door)}`;
    if (property && door && doors.has(key)) problems.push("doorTwice");
    doors.add(key);

    const kindText = headerKey(cell("kind"));
    const kind = kindText ? UNIT_KINDS.find((k) => KIND_ALIASES[k].includes(kindText)) : "room";
    if (!kind) problems.push("kind");

    const rent = parseBirr(cell("rent"));
    if (!rent || rent > 100_000_000) problems.push("rent");

    const name = cell("renter");
    const phoneText = cell("phone");
    const paidText = cell("paidUntil");
    const dueText = cell("dueDay");
    const depositText = cell("deposit");
    let renter: ImportRow["renter"];
    if (!name && (phoneText || paidText)) problems.push("noRenter");
    if (name) {
      if (name.length < 2 || name.length > 120) problems.push("renter");
      const phone = phoneText ? phoneSchema.safeParse(phoneText) : null;
      if (phone && !phone.success) problems.push("phone");
      const paidUntil = paidText ? parseDay(paidText, today) : null;
      const start = paidText ? paidUntil && shiftDay(paidUntil, 1) : today;
      if (!start || start < shiftDay(today, EARLIEST) || start > shiftDay(today, LATEST)) problems.push("paidUntil");
      const dueDay = dueText ? Number(dueText) : start ? Math.min(isoToEth(start).day, 30) : 1;
      if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 30) problems.push("dueDay");
      const deposit = parseBirr(depositText);
      if (deposit === null || deposit > 100_000_000) problems.push("deposit");
      if (start) renter = { name, phone: phone?.success ? phone.data : undefined, start, dueDay, deposit: deposit ?? 0 };
    }

    const checked: CheckedRow = { line: i + 2, property, door, renter: name, problems };
    if (problems.length === 0 && kind && rent) checked.row = { property, door, kind, rent, renter };
    return checked;
  });
}

const amount = z.number().positive().max(100_000_000);

/** What the browser sends to the server: only rows that passed the check. Checked again there. */
export const importPayloadSchema = z
  .array(
    z.object({
      property: z.string().trim().min(2).max(120),
      door: z.string().trim().min(1).max(40),
      kind: z.enum(UNIT_KINDS),
      rent: amount,
      renter: z
        .object({
          name: z.string().trim().min(2).max(120),
          phone: phoneSchema.optional(),
          start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          dueDay: z.number().int().min(1).max(30),
          deposit: z.number().min(0).max(100_000_000),
        })
        .optional(),
    }),
  )
  .min(1)
  .max(IMPORT_MAX_ROWS);

/**
 * The same renter in the same door always gets the same reference, so a file sent again after a dropped
 * connection never moves anyone in twice: the database returns the rental it already has.
 */
export async function rowRef(tenant: string, unit: string, name: string, start: string): Promise<string> {
  const text = ["rental-import", tenant, unit, nameKey(name), start].join("|");
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))).slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50; // version 5 style (name-based)
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** First row of the blank file offered for download. Amharic and Oromo titles are accepted too. */
export const TEMPLATE_HEADER = ["Property", "Door", "Type", "Rent", "Renter", "Phone", "Paid until", "Due day", "Deposit"];

/** The blank file as CSV text, with a BOM so Excel opens it as UTF-8 (Ethiopic names stay readable). */
export function templateCsv(): string {
  return `\uFEFF${TEMPLATE_HEADER.join(",")}\r\n`;
}
