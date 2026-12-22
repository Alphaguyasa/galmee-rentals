import type { AdLines } from "./vacancy-ad";

/** Portrait 4:5, the largest picture Telegram and Facebook show without cropping. */
export const CARD_W = 1080;
export const CARD_H = 1350;

type Measure = (text: string) => number;

/** Breaks text into lines no wider than `width`; the last allowed line ends in "…" when there is more. */
export function wrapLines(text: string, width: number, maxLines: number, measure: Measure): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  const fit = (s: string) => {
    if (measure(s) <= width) return s;
    let cut = s;
    while (cut.length > 1 && measure(`${cut}…`) > width) cut = cut.slice(0, -1);
    return `${cut.trimEnd()}…`;
  };
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (measure(next) <= width || !line) {
      line = next;
      continue;
    }
    if (lines.length === maxLines - 1) return [...lines, fit(`${line} ${words.slice(i).join(" ")}`)];
    lines.push(fit(line));
    line = words[i];
  }
  return line ? [...lines, fit(line)] : lines;
}

/** Largest size, from `px` down to `min`, at which the text fits on one line: the price and the phone are never cut. */
export function fitSize(px: number, min: number, width: number, measureAt: (px: number) => number): number {
  let size = px;
  while (size > min && measureAt(size) > width) size -= 2;
  return Math.max(size, min);
}

/** Part of a photo that fills a box without stretching it, taken from the middle. */
export function coverCrop(w: number, h: number, boxW: number, boxH: number): { x: number; y: number; w: number; h: number } {
  const scale = Math.max(boxW / w, boxH / h);
  const cw = boxW / scale;
  const ch = boxH / scale;
  return { x: (w - cw) / 2, y: (h - ch) / 2, w: cw, h: ch };
}

export type CardColors = { brand: string; onBrand: string; paper: string; ink: string; soft: string; band: string };
export type CardPhoto = { source: CanvasImageSource; width: number; height: number };

const M = 72;
const INNER = CARD_W - 2 * M;

/**
 * Draws the ad as a picture: with a photo on top, or without one as a plain sheet with bigger letters.
 * The rent is the largest thing on it. `family` is the page's own font list, so Amharic uses its font too.
 */
export function drawAdCard(ctx: CanvasRenderingContext2D, l: AdLines, photo: CardPhoto | null, c: CardColors, family: string) {
  const font = (px: number, weight: 400 | 600 | 700) => {
    ctx.font = `${weight} ${px}px ${family}`;
  };
  const measure: Measure = (t) => ctx.measureText(t).width;
  const text = (value: string, px: number, weight: 400 | 600 | 700, color: string, y: number, maxLines = 1, lead = 1.3): number => {
    font(px, weight);
    ctx.fillStyle = color;
    for (const row of wrapLines(value, INNER, maxLines, measure)) {
      ctx.fillText(row, M, y + px);
      y += px * lead;
    }
    return y;
  };

  /** One line, in smaller letters when it would not fit. */
  const line = (value: string, px: number, weight: 400 | 600 | 700, color: string, y: number, lead = 1.3) => {
    const size = fitSize(px, 28, INNER, (at) => {
      font(at, weight);
      return measure(value);
    });
    return text(value, size, weight, color, y, 1, lead);
  };

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = c.paper;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  const footerY = CARD_H - 210;
  let y: number;
  if (photo) {
    const h = 620;
    const crop = coverCrop(photo.width, photo.height, CARD_W, h);
    ctx.drawImage(photo.source, crop.x, crop.y, crop.w, crop.h, 0, 0, CARD_W, h);
    y = h + 34;
    y = line(l.title, 52, 700, c.ink, y);
  } else {
    ctx.fillStyle = c.brand;
    ctx.fillRect(0, 0, CARD_W, 300);
    text(l.title, 76, 700, c.onBrand, 64, 2, 1.2);
    y = 350;
  }
  if (l.place) y = text(l.place, photo ? 40 : 52, 400, c.soft, y + 4, photo ? 1 : 2);
  y = line(l.rent, photo ? 84 : 108, 700, c.brand, y + (photo ? 6 : 24), 1.25);
  if (l.negotiable) y = text(l.negotiable, 36, 400, c.soft, y - 4, 1);
  y = line(l.available, photo ? 38 : 46, 600, c.ink, y + (photo ? 4 : 16));

  // Amenities as chips; those that do not fit above the footer are left to the text.
  font(34, 600);
  const chipH = 64;
  let x = M;
  y += photo ? 12 : 28;
  for (const a of l.amenities) {
    const w = Math.min(measure(a) + 48, INNER);
    if (x + w > CARD_W - M) {
      x = M;
      y += chipH + 14;
    }
    if (y + chipH > footerY - 16) break;
    ctx.fillStyle = c.band;
    ctx.beginPath();
    ctx.roundRect(x, y, w, chipH, 12);
    ctx.fill();
    ctx.fillStyle = c.ink;
    ctx.fillText(a, x + 24, y + 44);
    x += w + 14;
  }

  ctx.fillStyle = c.brand;
  ctx.fillRect(0, footerY, CARD_W, CARD_H - footerY);
  if (l.phone) line(l.phone, 76, 700, c.onBrand, footerY + 22);
  line(l.business, l.phone ? 38 : 56, 600, c.onBrand, footerY + (l.phone ? 122 : 60));
  font(26, 400);
  ctx.textAlign = "right";
  ctx.fillText("Galmee", CARD_W - M, CARD_H - 24);
  ctx.textAlign = "left";
}
