"use client";

import { typedNumber } from "@/lib/galmee/typed-number";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Camera, Check, Copy, Download, Share2, Trash2 } from "lucide-react";
import { BirrInput } from "@/components/galmee/birr-input";
import { EthDateFields } from "@/components/galmee/period-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { locales, type Locale } from "@/i18n/config";
import { CARD_H, CARD_W, drawAdCard, type CardColors, type CardPhoto } from "@/lib/ad-card";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { isoToEth, shiftDay } from "@/lib/galmee/eth-calendar";
import { fieldsToDay } from "@/lib/galmee/period-picker";
import { AMENITIES, adLines, adProblems, adText, amenityName, readDraft, type AdDraft, type UnitKind } from "@/lib/vacancy-ad";
import { cn } from "@/lib/utils";

// Fixed colours: the picture leaves the app, so it does not follow the screen theme.
const COLORS: CardColors = { brand: "#136065", onBrand: "#ffffff", paper: "#fdfdfb", ink: "#172a2b", soft: "#4a5a59", band: "#e4ecea" };
const MAX_PHOTO_MB = 20;
const LANG_NAMES: Record<Locale, string> = { am: "አማርኛ", om: "Afaan Oromoo", en: "English" };

const storageKey = (unit: string) => `galmee-rentals-ad-${unit}`;

function keptDraft(unit: string, start: AdDraft): AdDraft {
  try {
    return readDraft(localStorage.getItem(storageKey(unit)), start);
  } catch {
    return start;
  }
}

const parseAmount = (s: string) => typedNumber(s) ?? 0;

/** Makes the "for rent" post of an empty unit: text and picture, shared from the owner's own phone. */
export default function AdMaker({ unit, kind, business, start, today }: { unit: string; kind: UnitKind; business: string; start: AdDraft; today: string }) {
  const t = useTranslations("ad");
  const tc = useTranslations("common");
  const locale = useLocale() as Locale;
  const [draft, setDraft] = useState(() => keptDraft(unit, start));
  const [rentText, setRentText] = useState(() => (draft.rent > 0 ? String(draft.rent) : ""));
  const [lang, setLang] = useState<Locale>(locale);
  const [photo, setPhoto] = useState<CardPhoto | null>(null);
  const [note, setNote] = useState<"copied" | "saved" | "failed" | "badPhoto" | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const set = (patch: Partial<AdDraft>) => {
    setNote(null);
    setDraft((d) => ({ ...d, ...patch }));
  };
  const lines = adLines({ ...draft, kind, business }, lang, today);
  const text = adText(lines);
  const problems = adProblems(draft);
  const ready = problems.length === 0;
  const cardKey = JSON.stringify(lines);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey(unit), JSON.stringify(draft));
    } catch {
      // Private window or full storage: the ad still works, it is only not remembered.
    }
  }, [draft, unit]);

  useEffect(() => {
    let current = true;
    const family = getComputedStyle(document.body).fontFamily;
    const draw = () => {
      const ctx = canvasRef.current?.getContext("2d");
      if (current && ctx) drawAdCard(ctx, JSON.parse(cardKey), photo, COLORS, family);
    };
    draw();
    // The first drawing may use a fallback letter shape; draw again once the app's own fonts are in.
    void Promise.all((["400", "600", "700"] as const).map((w) => document.fonts.load(`${w} 40px ${family}`, "Aaሀበ"))).then(draw, () => undefined);
    return () => {
      current = false;
    };
  }, [cardKey, photo]);

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setNote(null);
    if (!file.type.startsWith("image/") || file.size > MAX_PHOTO_MB * 1024 * 1024) return setNote("badPhoto");
    try {
      const bitmap = await createImageBitmap(file);
      setPhoto({ source: bitmap, width: bitmap.width, height: bitmap.height });
    } catch {
      setNote("badPhoto");
    }
  }

  const picture = () => new Promise<File>((resolve, reject) => {
    canvasRef.current?.toBlob((b) => (b ? resolve(new File([b], "for-rent.jpg", { type: "image/jpeg" })) : reject(new Error("no picture"))), "image/jpeg", 0.9);
  });

  async function save() {
    try {
      const url = URL.createObjectURL(await picture());
      const a = document.createElement("a");
      a.href = url;
      a.download = "for-rent.jpg";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setNote("saved");
    } catch {
      setNote("failed");
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setNote("copied");
    } catch {
      setNote("failed");
    }
  }

  async function share() {
    setNote(null);
    try {
      const files = [await picture()];
      if (navigator.canShare?.({ files })) await navigator.share({ files, text });
      else if (navigator.share) await navigator.share({ text });
      else {
        // No share menu (a computer): the picture is saved and the text copied, ready to paste.
        await save();
        await copy();
      }
    } catch (e) {
      // Closing the share menu is not a failure.
      if (!(e instanceof DOMException && e.name === "AbortError")) setNote("failed");
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 md:items-start">
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="ad-place">{t("place")}</Label>
          <Input id="ad-place" value={draft.place} maxLength={80} autoComplete="off" placeholder={t("placeExample")} onChange={(e) => set({ place: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="ad-rent">{t("rent")}</Label>
            <BirrInput id="ad-rent" unitLabel={tc("birr")} value={rentText} onChange={(e) => { setRentText(e.target.value); set({ rent: parseAmount(e.target.value) }); }} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ad-rooms">{t("rooms")}</Label>
            <Input id="ad-rooms" inputMode="numeric" maxLength={2} autoComplete="off" className="num" value={draft.rooms ?? ""} onChange={(e) => set({ rooms: Math.min(Number(e.target.value.replace(/\D/g, "")), 50) || null })} />
          </div>
        </div>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" className="size-5 accent-primary" checked={draft.negotiable} onChange={(e) => set({ negotiable: e.target.checked })} />
          {t("negotiable")}
        </label>
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">{t("amenities")}</legend>
          <div className="flex flex-wrap gap-2">
            {AMENITIES.map((a) => {
              const on = draft.amenities.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ amenities: on ? draft.amenities.filter((x) => x !== a) : [...draft.amenities, a] })}
                  className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-sm", on ? "border-primary bg-accent font-semibold" : "bg-card")}
                >
                  {on ? <Check className="size-4 text-primary" aria-hidden /> : null}
                  {amenityName(a, locale)}
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="grid gap-2">
          <EthDateFields legend={t("from")} lang={locale} today={shiftDay(today, 366)} value={isoToEth(draft.availableFrom)} onChange={(e) => set({ availableFrom: fieldsToDay(e) })} />
          <p className="num text-sm text-muted-foreground" aria-live="polite">{draft.availableFrom > today ? formatEthiopianDate(draft.availableFrom, locale) : t("freeNow")}</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ad-phone">{t("phone")}</Label>
          <Input id="ad-phone" type="tel" inputMode="tel" maxLength={20} autoComplete="off" className="num" value={draft.phone} onChange={(e) => set({ phone: e.target.value })} />
        </div>
        <div className="grid gap-2">
          <span className="text-sm font-medium" id="ad-photo-label">{t("photo")}</span>
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-md border bg-card px-4 text-sm font-bold focus-within:ring-[3px] focus-within:ring-ring/50">
              <Camera className="size-5" aria-hidden />
              {photo ? t("photoChange") : t("photoAdd")}
              <input type="file" accept="image/*" className="sr-only" aria-describedby="ad-photo-hint" onChange={(e) => { void choosePhoto(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {photo ? (
              <Button type="button" variant="outline" onClick={() => setPhoto(null)}><Trash2 className="size-5" aria-hidden />{t("photoRemove")}</Button>
            ) : null}
          </div>
          <p id="ad-photo-hint" className="text-sm text-muted-foreground">{t("photoHint")}</p>
        </div>
      </div>

      <div className="grid gap-4">
        <div role="group" aria-label={t("language")} className="flex flex-wrap gap-2">
          {locales.map((l) => (
            <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => { setNote(null); setLang(l); }} className={cn("inline-flex min-h-11 items-center rounded-md border px-3 text-sm font-semibold", l === lang ? "bg-primary text-primary-foreground" : "bg-card")}>
              {LANG_NAMES[l]}
            </button>
          ))}
        </div>
        <canvas ref={canvasRef} width={CARD_W} height={CARD_H} role="img" aria-label={t("pictureAlt")} className="h-auto w-full rounded-md border" />
        <p lang={lang} data-testid="ad-text" className="rounded-md border bg-card p-3 break-words whitespace-pre-line">{text}</p>
        {!ready ? (
          <ul className="grid gap-1 text-sm font-semibold text-destructive">
            {problems.map((p) => <li key={p}>{t(`need.${p}`)}</li>)}
          </ul>
        ) : null}
        <div className="grid gap-2">
          <Button type="button" size="lg" disabled={!ready} onClick={() => void share()}><Share2 className="size-5" aria-hidden />{t("share")}</Button>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2">
            <Button type="button" variant="outline" disabled={!ready} onClick={() => void copy()} className="h-auto min-h-12 whitespace-normal"><Copy className="size-5" aria-hidden />{t("copy")}</Button>
            <Button type="button" variant="outline" disabled={!ready} onClick={() => void save()} className="h-auto min-h-12 whitespace-normal"><Download className="size-5" aria-hidden />{t("save")}</Button>
          </div>
          <p role="status" className={cn("text-sm empty:hidden", note === "failed" || note === "badPhoto" ? "text-destructive" : "text-muted-foreground")}>{note ? t(`note.${note}`) : ""}</p>
        </div>
      </div>
    </div>
  );
}
