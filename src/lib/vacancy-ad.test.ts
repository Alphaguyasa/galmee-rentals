import { describe, expect, it } from "vitest";
import { coverCrop, fitSize, wrapLines } from "./ad-card";
import { adLines, adProblems, adText, readDraft, type AdDraft, type VacancyAd } from "./vacancy-ad";

const TODAY = "2026-12-22"; // Tahsas 13, 2019
const ad: VacancyAd = {
  kind: "house", rooms: 2, place: "  Arada,  near the  stadium ", rent: 4500, negotiable: true, availableFrom: "2027-01-09",
  amenities: ["parking", "water"], phone: "0911 234 567", business: "Bekele Rentals",
};

describe("vacancy ad text", () => {
  it("says everything that was filled in, in each language", () => {
    expect(adText(adLines(ad, "en", TODAY))).toBe(
      "🏠 House for rent · 2 rooms\n📍 Arada, near the stadium\n💰 4,500 birr a month (the price can be discussed)\n✅ Water inside, Parking\n📅 Free from Tir 1, 2019 E.C.\n📞 0911 234 567 (Bekele Rentals)",
    );
    expect(adText(adLines(ad, "am", TODAY))).toContain("🏠 የሚከራይ ቤት · 2 ክፍል\n");
    expect(adText(adLines(ad, "am", TODAY))).toContain("💰 በወር 4,500 ብር (ዋጋው ይደራደራል)");
    expect(adText(adLines(ad, "om", TODAY))).toContain("💰 Ji'atti birrii 4,500 (gatiin ni mari'atama)");
  });

  it("leaves out what was not filled in, and says free now for today or earlier", () => {
    const text = adText(adLines({ ...ad, kind: "shop", rooms: null, place: "", negotiable: false, amenities: [], availableFrom: TODAY }, "en", TODAY));
    expect(text).toBe("🏠 Shop for rent\n💰 4,500 birr a month\n📅 Free now\n📞 0911 234 567 (Bekele Rentals)");
  });

  it("asks for a price, a place and a phone that can be called", () => {
    expect(adProblems(ad)).toEqual([]);
    expect(adProblems({ rent: 0, place: " ", phone: "123" })).toEqual(["rent", "place", "phone"]);
  });
});

describe("draft kept on the phone", () => {
  const start: AdDraft = { rooms: null, place: "", rent: 3000, negotiable: false, availableFrom: TODAY, amenities: [], phone: "0911000000" };

  it("comes back as it was left", () => {
    const draft: AdDraft = { rooms: 3, place: "Bole", rent: 5000, negotiable: true, availableFrom: "2027-01-09", amenities: ["water"], phone: "0922000000" };
    expect(readDraft(JSON.stringify(draft), start)).toEqual(draft);
  });

  it("ignores broken or foreign values, and a day that has passed", () => {
    for (const bad of [null, "", "{", "null", "[]", '"x"']) expect(readDraft(bad, start)).toEqual(start);
    expect(readDraft(JSON.stringify({ rooms: -1, rent: "5", place: 4, amenities: ["pool", "tiles"], availableFrom: "2026-11-01" }), start)).toEqual({ ...start, amenities: ["tiles"] });
  });
});

describe("ad picture layout", () => {
  const measure = (t: string) => t.length * 10;

  it("wraps at words and marks what does not fit", () => {
    expect(wrapLines("one two three four", 90, 3, measure)).toEqual(["one two", "three", "four"]);
    expect(wrapLines("one two three four", 90, 2, measure)).toEqual(["one two", "three fo…"]);
    expect(wrapLines("verylongsinglewordhere", 90, 2, measure)).toEqual(["verylong…"]);
    expect(wrapLines("  ", 90, 2, measure)).toEqual([]);
  });

  it("makes letters smaller so a price is never cut, down to a readable size", () => {
    const width = (chars: number) => (px: number) => chars * px * 0.5;
    expect(fitSize(108, 28, 936, width(10))).toBe(108);
    expect(fitSize(108, 28, 936, width(20))).toBe(92);
    expect(fitSize(108, 28, 936, width(200))).toBe(28);
  });

  it("takes the middle of the photo without stretching it", () => {
    const wide = coverCrop(4000, 3000, 1080, 620);
    expect(wide.x).toBeCloseTo(0);
    expect(wide.w).toBeCloseTo(4000);
    const tall = coverCrop(3000, 4000, 1080, 620);
    expect(tall.w / tall.h).toBeCloseTo(1080 / 620);
    expect(tall.y).toBeGreaterThan(0);
  });
});
