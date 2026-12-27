import { describe, expect, it } from "vitest";
import { checkRows, importPayloadSchema, mapColumns, missingColumns, parseBirr, parseCsv, parseDay, rowRef, TEMPLATE_HEADER, templateCsv } from "./rental-import";

const TODAY = "2026-12-22"; // Tahsas 13, 2019

function check(csv: string) {
  const [header, ...rows] = parseCsv(csv);
  return checkRows(rows, mapColumns(header), TODAY);
}

describe("columns", () => {
  it("knows English, Amharic and Oromo titles, and every title of the blank file", () => {
    expect(mapColumns(["ንብረት", "የበር ቁጥር", "ኪራይ", "ተከራይ"])).toEqual({ property: 0, door: 1, rent: 2, renter: 3 });
    expect(mapColumns(["Qabeenya", "Balbala", "Kiraa", "Kireeffataa"])).toEqual({ property: 0, door: 1, rent: 2, renter: 3 });
    expect(Object.keys(mapColumns(parseCsv(templateCsv())[0]))).toHaveLength(TEMPLATE_HEADER.length);
  });
  it("says which required columns are missing", () => {
    expect(missingColumns(mapColumns(["Renter", "Door"]))).toEqual(["property", "rent"]);
  });
});

describe("parseDay", () => {
  it("reads Ethiopian and Gregorian days, told apart by the year", () => {
    expect(parseDay("30/4/2019", TODAY)).toBe("2027-01-08");
    expect(parseDay("2019-4-30", TODAY)).toBe("2027-01-08");
    expect(parseDay("08/01/2027", TODAY)).toBe("2027-01-08");
    expect(parseDay("2027-01-08", TODAY)).toBe("2027-01-08");
  });
  it("refuses days that do not exist", () => {
    for (const bad of ["31/4/2019", "7/13/2019", "31/02/2027", "Tahsas 30", "30/4/19", ""]) expect(parseDay(bad, TODAY)).toBeNull();
  });
});

describe("checkRows", () => {
  it("reads a let door, an empty door and the defaults", () => {
    const [full, empty, plain] = check(
      "Property,Door,Type,Rent,Renter,Phone,Paid until,Due day,Deposit\nBole Road,A1,Shop,\"4,500\",Hana Bekele,0911 000 001,30/4/2019,5,9000\nBole Road,A2,,3000,,,,,\nBole Road,A3,ቤት,3000 birr,Dawit,,,,",
    );
    expect(full.row).toEqual({ property: "Bole Road", door: "A1", kind: "shop", rent: 4500, renter: { name: "Hana Bekele", phone: "0911000001", start: "2027-01-09", dueDay: 5, deposit: 9000 } });
    expect(empty.row).toEqual({ property: "Bole Road", door: "A2", kind: "room", rent: 3000, renter: undefined });
    expect(plain.row?.renter).toEqual({ name: "Dawit", phone: undefined, start: TODAY, dueDay: 13, deposit: 0 });
    expect(plain.row?.kind).toBe("house");
  });

  it("reports every problem and keeps the row out", () => {
    const rows = check(
      "Property,Door,Type,Rent,Renter,Phone,Paid until,Due day,Deposit\n,1,castle,0,Al,12,soon,31,x\nBole,1,,100,,0911000001,,,\nBole,2,,100,Abel,,1/1/2015,,\nbole ,2,,100,Abel,,,,",
    );
    expect(rows[0].problems).toEqual(["property", "kind", "rent", "phone", "paidUntil", "dueDay", "deposit"]);
    expect(rows[1].problems).toEqual(["noRenter"]);
    expect(rows[2].problems).toEqual(["paidUntil"]);
    expect(rows[3].problems).toEqual(["doorTwice"]);
    expect(rows.every((r) => r.row === undefined)).toBe(true);
  });

  it("sends only what the server accepts", () => {
    const rows = check("Property,Door,Rent,Renter\nBole,1,100,Abel\nBole,2,100,").flatMap((r) => (r.row ? [r.row] : []));
    expect(importPayloadSchema.safeParse(rows).success).toBe(true);
    expect(importPayloadSchema.safeParse([{ ...rows[0], rent: -1 }]).success).toBe(false);
  });
});

describe("rowRef", () => {
  it("is the same for the same renter, door and day, and different otherwise", async () => {
    const ref = await rowRef("t", "u1", "Hana  Bekele", TODAY);
    expect(ref).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await rowRef("t", "u1", "hana bekele", TODAY)).toBe(ref);
    expect(await rowRef("t", "u2", "Hana Bekele", TODAY)).not.toBe(ref);
  });
});

it("reads a sheet with decimal commas", () => {
  expect([parseBirr("2500,50"), parseBirr("ብር 2500,5"), parseBirr("12,500"), parseBirr("1,2500")]).toEqual([2500.5, 2500.5, 12500, null]);
});
