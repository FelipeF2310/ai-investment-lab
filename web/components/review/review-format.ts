export const pct = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value)
    ? "Not available"
    : `${(value * 100).toFixed(1)}%`;
export const num = (value: number | null | undefined, digits = 0) =>
  value == null
    ? "Not available"
    : value.toLocaleString("en-US", {
        maximumFractionDigits: digits,
        minimumFractionDigits: digits,
      });
// Compare and present the same USD cents. Keep the original numbers in the
// calculations and decision record, including fractions below one cent.
export function displayedDollars(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return null;
  return Number(value.toFixed(2)) || 0;
}
export function money(
  value: number | null | undefined,
  fallback = "Not available",
) {
  const dollars = displayedDollars(value);
  if (dollars == null) return fallback;
  return dollars.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(dollars) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}
