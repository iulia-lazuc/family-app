/** Amounts are kept in whole bani (1 leu = 100 bani). */
export { formatLei } from "./i18n";

/** Parses user input like "12", "12.5" or "12,50" into bani; null when invalid or not positive. */
export function parseLeiToBani(input: string): number | null {
  const clean = input.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const bani = Math.round(Number(clean) * 100);
  return bani > 0 ? bani : null;
}
