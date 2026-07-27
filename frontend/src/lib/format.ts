/**
 * Display formatters shared across the terminal UI. All price/currency
 * values assume USD (PLAN.md has no multi-currency requirement).
 */

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "$190.50", or "—" when no live value is available yet. */
export function formatPrice(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return currencyFormatter.format(value);
}

/** "$10,000.00" -- always defined, no sign. */
export function formatCurrencyPrecise(value: number): string {
  return currencyFormatter.format(value);
}

/** "+$150.32" / "−$45.10" / "$0.00" -- currency with an explicit sign. */
export function formatSignedCurrency(value: number): string {
  if (!Number.isFinite(value) || value === 0) return currencyFormatter.format(0);
  const sign = value > 0 ? "+" : "−";
  return `${sign}${currencyFormatter.format(Math.abs(value))}`;
}

/** "+2.34%" / "−1.20%" / "0.00%" -- percentage values are already *100 (see backend). */
export function formatPercent(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0.00%";
  const sign = value > 0 ? "+" : "−";
  return `${sign}${Math.abs(value).toFixed(2)}%`;
}

/** "10" / "2.5" / "0.3333" -- fractional shares, trimmed to 4 decimals max. */
export function formatQuantity(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return value.toFixed(4).replace(/\.?0+$/, "");
}

/**
 * "14:32:05" -- accepts a Unix-seconds number (SSE ticks, backend
 * PriceUpdate.timestamp) or an ISO date string (portfolio_snapshots.recorded_at).
 */
export function formatTime(value: number | string): string {
  const date = typeof value === "number" ? new Date(value * 1000) : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("en-US", { hour12: false });
}
