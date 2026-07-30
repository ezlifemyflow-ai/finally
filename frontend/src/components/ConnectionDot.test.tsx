import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConnectionDot } from "./ConnectionDot";

describe("ConnectionDot", () => {
  it("announces a healthy stream as Live and paints the dot with the up signal color", () => {
    render(<ConnectionDot status="connected" />);

    const root = screen.getByRole("status");
    expect(root).toHaveAccessibleName("Market data connection: Live");
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(root.firstElementChild!.className).toContain("bg-signal-up");
  });

  it("announces a retrying stream as Reconnecting and pulses a yellow dot", () => {
    render(<ConnectionDot status="reconnecting" />);

    const root = screen.getByRole("status");
    expect(root).toHaveAccessibleName("Market data connection: Reconnecting");
    expect(screen.getByText("Reconnecting")).toBeInTheDocument();
    // The pulse animation is the visual signal that distinguishes "retrying" from
    // a steady state, so it is asserted separately from the color token.
    expect(root.firstElementChild!.className).toContain("bg-accent-yellow");
    expect(root.firstElementChild!.className).toContain("animate-pulse-dot");
  });

  it("announces a dead stream as Offline and paints the dot with the down signal color", () => {
    render(<ConnectionDot status="disconnected" />);

    const root = screen.getByRole("status");
    expect(root).toHaveAccessibleName("Market data connection: Offline");
    expect(screen.getByText("Offline")).toBeInTheDocument();
    expect(root.firstElementChild!.className).toContain("bg-signal-down");
  });

  it("hides the color dot from assistive tech so the status is announced once, as text", () => {
    render(<ConnectionDot status="connected" />);

    const dot = screen.getByRole("status").firstElementChild!;
    expect(dot.getAttribute("aria-hidden")).not.toBeNull();
  });
});
