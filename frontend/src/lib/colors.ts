/**
 * Color helpers for data-driven fills (see PortfolioHeatmap). Anchored to
 * the palette in tailwind.config.js so these never drift from the theme.
 */

const NEUTRAL = "#232937"; // base-600 -- flat/zero P&L
const UP_DIM = "#1c3a26"; // signal.up-dim -- small gain
const UP = "#3fb950"; // signal.up -- large gain
const DOWN_DIM = "#3a1e1d"; // signal.down-dim -- small loss
const DOWN = "#f85149"; // signal.down -- large loss

/** P&L% at which a heatmap cell reaches full color saturation. */
const SATURATION_CAP_PERCENT = 8;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
}

function lerpColor(from: string, to: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(from);
  const [r2, g2, b2] = hexToRgb(to);
  return rgbToHex([r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t]);
}

/**
 * Maps a position's P&L% to a fill color: gray at zero, scaling toward
 * saturated green (profit) or red (loss) as magnitude grows.
 */
export function pnlToFill(pnlPercent: number): string {
  if (!Number.isFinite(pnlPercent) || pnlPercent === 0) return NEUTRAL;
  const t = Math.min(Math.abs(pnlPercent) / SATURATION_CAP_PERCENT, 1);
  return pnlPercent > 0 ? lerpColor(UP_DIM, UP, t) : lerpColor(DOWN_DIM, DOWN, t);
}
