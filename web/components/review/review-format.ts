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
export const money = (value: number | null | undefined) =>
  value == null
    ? "Not available"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
      }).format(value);
