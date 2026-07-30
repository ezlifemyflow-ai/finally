import type { ReactElement, ReactNode } from "react";

/**
 * Stand-ins for every recharts export the app uses, shared by the four chart
 * suites (MainChart, PnlChart, Sparkline, PortfolioHeatmap). Real recharts is
 * unassertable in jsdom: `ResponsiveContainer` measures its parent and jsdom
 * reports 0x0, so the chart renders nothing at all (phase-3 decision D-01).
 * These stubs instead surface the data and props a chart handed to recharts as
 * `data-*` attributes, which is what those tests actually care about.
 *
 * Consume with a dynamic import so the factory closes over nothing (Vitest
 * hoists `vi.mock` factories above imports):
 *
 *   vi.mock("recharts", async () => (await import("@/test/rechartsStubs")).rechartsStubs);
 *
 * Chart roots are `<svg>` rather than `<div>` on purpose: the real components
 * render SVG children (`<defs>`, `<linearGradient>`, `<stop>`, `<g>`, `<rect>`,
 * `<text>`), and React resolves those in the HTML namespace — spamming
 * "tag is unrecognized in this browser" to console.error — unless an `<svg>`
 * ancestor puts them in the SVG namespace.
 */

/**
 * Props merged into whatever element a chart passed as recharts' `content`.
 * A test writes this before rendering to drive a component's own un-exported
 * tooltip renderer (MainChart's `ChartTooltip`, PnlChart's `PnlTooltip`,
 * PortfolioHeatmap's `HeatmapTooltip`) without refactoring production code,
 * which phase 3 forbids (D-04). Same idea as `MockEventSource.instances` in
 * `mockEventSource.ts`: a module-level mutable handle, reset in `beforeEach`.
 */
export const tooltipProbe: { props: Record<string, unknown> } = { props: {} };

export const rechartsStubs = {
  ResponsiveContainer: ({ children }: { children?: ReactNode }) => (
    <div data-testid="responsive-container">{children}</div>
  ),
  AreaChart: ({ data, children }: { data?: unknown[]; children?: ReactNode }) => (
    <svg data-testid="area-chart" data-len={data?.length} data-json={JSON.stringify(data)}>
      {children}
    </svg>
  ),
  LineChart: ({ data, children }: { data?: unknown[]; children?: ReactNode }) => (
    <svg data-testid="line-chart" data-len={data?.length} data-json={JSON.stringify(data)}>
      {children}
    </svg>
  ),
  Treemap: ({
    data,
    content,
    children,
  }: {
    data?: unknown[];
    content?: ReactNode;
    children?: ReactNode;
  }) => (
    <svg data-testid="treemap" data-json={JSON.stringify(data)}>
      {content}
      {children}
    </svg>
  ),
  Area: ({ stroke, dataKey, fill }: { stroke?: string; dataKey?: string; fill?: string }) => (
    <g data-testid="area" data-stroke={stroke} data-key={dataKey} data-fill={fill} />
  ),
  Line: ({ stroke, dataKey }: { stroke?: string; dataKey?: string }) => (
    <g data-testid="line" data-stroke={stroke} data-key={dataKey} />
  ),
  XAxis: () => <g data-testid="x-axis" />,
  YAxis: () => <g data-testid="y-axis" />,
  ReferenceLine: ({ y }: { y?: number }) => <g data-testid="reference-line" data-y={String(y)} />,
  // The `ReactElement<Record<string, unknown>>` generic is load-bearing, not
  // decoration: React 19 defaults `ReactElement<P = unknown>`, so spreading
  // `content.props` without it fails `tsc --noEmit` with TS2698 while still
  // passing under Vitest (esbuild strips types without checking them). Because
  // `next build` type-checks `**/*.tsx` — test files included — that latent
  // error would surface as a broken `docker build`, not a failing test.
  Tooltip: ({ content }: { content?: ReactElement<Record<string, unknown>> }) => (
    <g data-testid="tooltip">
      {content ? <content.type {...content.props} {...tooltipProbe.props} /> : null}
    </g>
  ),
};
