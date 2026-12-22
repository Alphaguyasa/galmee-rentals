import type { Locale } from "@/i18n/config";
import { formatEthDay } from "@/lib/galmee/eth-calendar";

/** What a renter asks about first, in the order it is printed. */
export const AMENITIES = ["water", "meter", "toilet", "fence", "parking", "tiles"] as const;
export type Amenity = (typeof AMENITIES)[number];
export const UNIT_KINDS = ["room", "apartment", "house", "shop", "office"] as const;
export type UnitKind = (typeof UNIT_KINDS)[number];

export type VacancyAd = {
  kind: UnitKind;
  /** Number of rooms; null when it does not apply (a shop) or was left empty. */
  rooms: number | null;
  /** Neighbourhood and a landmark people know. */
  place: string;
  rent: number;
  negotiable: boolean;
  /** First day it can be rented, 'YYYY-MM-DD'. */
  availableFrom: string;
  amenities: Amenity[];
  phone: string;
  business: string;
};

type Words = {
  title: Record<UnitKind, string>;
  rooms: (n: number) => string;
  perMonth: (birr: string) => string;
  negotiable: string;
  from: (day: string) => string;
  now: string;
  amenity: Record<Amenity, string>;
};

const WORDS: Record<Locale, Words> = {
  en: {
    title: { room: "Room for rent", apartment: "Apartment for rent", house: "House for rent", shop: "Shop for rent", office: "Office for rent" },
    rooms: (n) => `${n} ${n === 1 ? "room" : "rooms"}`,
    perMonth: (b) => `${b} birr a month`,
    negotiable: "the price can be discussed",
    from: (d) => `Free from ${d}`,
    now: "Free now",
    amenity: { water: "Water inside", meter: "Own electric meter", toilet: "Own toilet", fence: "Fenced compound", parking: "Parking", tiles: "Tiled floor" },
  },
  am: {
    title: { room: "የሚከራይ ክፍል", apartment: "የሚከራይ አፓርታማ", house: "የሚከራይ ቤት", shop: "የሚከራይ ሱቅ", office: "የሚከራይ ቢሮ" },
    rooms: (n) => `${n} ክፍል`,
    perMonth: (b) => `በወር ${b} ብር`,
    negotiable: "ዋጋው ይደራደራል",
    from: (d) => `ከ${d} ጀምሮ`,
    now: "አሁን ክፍት ነው",
    amenity: { water: "ውሃ ከውስጥ", meter: "የራሱ ቆጣሪ", toilet: "የራሱ ሽንት ቤት", fence: "አጥር ያለው ግቢ", parking: "የመኪና ማቆሚያ", tiles: "ሴራሚክ ወለል" },
  },
  om: {
    title: { room: "Kutaa kiraa", apartment: "Apaartaamaa kiraa", house: "Mana kiraa", shop: "Suuqii kiraa", office: "Biiroo kiraa" },
    rooms: (n) => `Kutaa ${n}`,
    perMonth: (b) => `Ji'atti birrii ${b}`,
    negotiable: "gatiin ni mari'atama",
    from: (d) => `${d} irraa eegalee`,
    now: "Amma duwwaa dha",
    amenity: { water: "Bishaan keessaa", meter: "Lakkooftuu mataa isaa", toilet: "Mana fincaanii mataa isaa", fence: "Mooraa dallaa qabu", parking: "Bakka konkolaataa", tiles: "Lafa seeraamikii" },
  },
};

export const amenityName = (a: Amenity, lang: Locale) => WORDS[lang].amenity[a];

const BIRR = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

export type AdLines = {
  title: string;
  place: string;
  rent: string;
  negotiable: string | null;
  available: string;
  amenities: string[];
  phone: string;
  business: string;
};

/** Every line of the ad in one language; the text and the picture are both made from these. */
export function adLines(ad: VacancyAd, lang: Locale, today: string): AdLines {
  const w = WORDS[lang];
  return {
    title: [w.title[ad.kind], ad.rooms ? w.rooms(ad.rooms) : null].filter(Boolean).join(" · "),
    place: clean(ad.place),
    rent: w.perMonth(BIRR.format(ad.rent)),
    negotiable: ad.negotiable ? w.negotiable : null,
    available: ad.availableFrom > today ? w.from(formatEthDay(ad.availableFrom, lang)) : w.now,
    amenities: AMENITIES.filter((a) => ad.amenities.includes(a)).map((a) => w.amenity[a]),
    phone: clean(ad.phone),
    business: clean(ad.business),
  };
}

/** The post as text, for Telegram, Facebook or an SMS. Says only what was filled in. */
export function adText(l: AdLines): string {
  return [
    `🏠 ${l.title}`,
    l.place ? `📍 ${l.place}` : null,
    `💰 ${l.rent}${l.negotiable ? ` (${l.negotiable})` : ""}`,
    l.amenities.length ? `✅ ${l.amenities.join(", ")}` : null,
    `📅 ${l.available}`,
    l.phone ? `📞 ${l.phone} (${l.business})` : `📞 ${l.business}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** What still keeps the ad from being useful: a renter needs a price, a place and a number to call. */
export function adProblems(ad: Pick<VacancyAd, "rent" | "place" | "phone">): ("rent" | "place" | "phone")[] {
  const problems: ("rent" | "place" | "phone")[] = [];
  if (!(ad.rent > 0)) problems.push("rent");
  if (clean(ad.place).length < 2) problems.push("place");
  if (!/^(\+251|0)[1-9]\d{8}$/.test(ad.phone.replace(/[\s-]/g, ""))) problems.push("phone");
  return problems;
}

export type AdDraft = Omit<VacancyAd, "kind" | "business">;

/** Reads a draft kept on the phone; anything unexpected in it is ignored and the starting value stays. */
export function readDraft(raw: string | null, start: AdDraft): AdDraft {
  if (!raw) return start;
  let d: Partial<Record<keyof AdDraft, unknown>>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return start;
    d = parsed;
  } catch {
    return start;
  }
  const text = (v: unknown, or: string, max: number) => (typeof v === "string" ? v.slice(0, max) : or);
  return {
    rooms: d.rooms === null || (typeof d.rooms === "number" && Number.isInteger(d.rooms) && d.rooms > 0 && d.rooms <= 50) ? (d.rooms as number | null) : start.rooms,
    place: text(d.place, start.place, 80),
    rent: typeof d.rent === "number" && d.rent >= 0 && Number.isFinite(d.rent) ? d.rent : start.rent,
    negotiable: typeof d.negotiable === "boolean" ? d.negotiable : start.negotiable,
    // A day that has passed means "free now", which is what the starting value says.
    availableFrom: typeof d.availableFrom === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.availableFrom) && d.availableFrom > start.availableFrom ? d.availableFrom : start.availableFrom,
    amenities: Array.isArray(d.amenities) ? AMENITIES.filter((a) => (d.amenities as unknown[]).includes(a)) : start.amenities,
    phone: text(d.phone, start.phone, 20),
  };
}
