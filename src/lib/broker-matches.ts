/**
 * Order the listings matched to a client request for the broker: area named in the request first (when the
 * listing is in it), then the price closest under the budget, so the first call is the likeliest deal.
 */
export type MatchListing = { id: string; area: string | null; price: number };

export function orderMatches<T extends MatchListing>(matches: T[], request: { area: string | null; maxPrice: number }): (T & { under: number; sameArea: boolean })[] {
  const want = request.area?.trim().toLowerCase() || null;
  return matches
    .map((m) => ({
      ...m,
      under: Math.max(0, request.maxPrice - m.price),
      sameArea: Boolean(want && m.area && m.area.trim().toLowerCase().includes(want)),
    }))
    .sort((a, b) => Number(b.sameArea) - Number(a.sameArea) || a.under - b.under || a.id.localeCompare(b.id));
}
