/** An Ethiopian month from the query string (?y=2019&m=3), or the fallback when missing or out of range. */
export function parseEthMonth(y: string | null | undefined, m: string | null | undefined, fallback: { year: number; month: number }) {
  const year = Number(y);
  const month = Number(m);
  if (Number.isInteger(year) && Number.isInteger(month) && year >= 1990 && year <= 2200 && month >= 1 && month <= 12) return { year, month };
  return fallback;
}
