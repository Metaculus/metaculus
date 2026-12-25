/**
 * Formats a forecast percentage with a sign, keeping up to `decimals` decimal
 * places but trimming trailing zeros. Small values are preserved (0.2 → "+0.2%")
 * rather than rounded away to "0%".
 */
export function formatSignedPercent(
  value: number | null,
  decimals = 1
): string {
  if (value == null) return "—";
  // Signed by the shown number, so 0.03 reads "0%", not "+0%".
  const rounded = Number(value.toFixed(decimals));
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "";
  return `${sign}${Math.abs(rounded)}%`;
}
