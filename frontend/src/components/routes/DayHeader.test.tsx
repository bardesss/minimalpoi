import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DayHeader from "./DayHeader";

const base = { label: "THU 16 JUL", dayNumber: 3, distance_m: 232000, duration_s: 16080, muted: false, stopCount: 3 };

describe("DayHeader", () => {
  it("shows the Day N marker", () => {
    render(<DayHeader {...base} collapsed={false} onToggle={() => {}} onNavigate={() => {}} />);
    expect(screen.getByText("Day 3")).toBeInTheDocument();
  });

  it("shows the stop count only when collapsed", () => {
    const { rerender } = render(<DayHeader {...base} collapsed onToggle={() => {}} onNavigate={() => {}} />);
    expect(screen.getByText(/3 stops/)).toBeInTheDocument();
    rerender(<DayHeader {...base} collapsed={false} onToggle={() => {}} onNavigate={() => {}} />);
    expect(screen.queryByText(/3 stops/)).not.toBeInTheDocument();
  });

  it("keeps the day and the stop count whole on a narrow screen", () => {
    render(<DayHeader {...base} collapsed onToggle={() => {}} onNavigate={() => {}} />);
    expect(screen.getByText("Day 3").style.whiteSpace).toBe("nowrap");
    expect(screen.getByText(/3 stops/).style.whiteSpace).toBe("nowrap");
  });

  it("fires onToggle when the day header is clicked", async () => {
    const onToggle = vi.fn();
    render(<DayHeader {...base} collapsed={false} onToggle={onToggle} onNavigate={() => {}} />);
    // ^THU anchors to the toggle button; the Navigate button is "Navigate THU 16 JUL".
    await userEvent.click(screen.getByRole("button", { name: /^THU 16 JUL/ }));
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("fires onNavigate — not onToggle — when navigate is clicked", async () => {
    const onToggle = vi.fn();
    const onNavigate = vi.fn();
    render(<DayHeader {...base} collapsed={false} onToggle={onToggle} onNavigate={onNavigate} />);
    await userEvent.click(screen.getByRole("button", { name: /navigate/i }));
    expect(onNavigate).toHaveBeenCalledOnce();
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("shows a color dot when color is given", () => {
    render(<DayHeader {...base} collapsed={false} onToggle={() => {}} onNavigate={() => {}} color="#e11d48" />);
    const dot = screen.getByTestId("day-color");
    expect(dot.style.background).toBe("rgb(225, 29, 72)");
  });

  it("omits the color dot when color is not given", () => {
    render(<DayHeader {...base} collapsed={false} onToggle={() => {}} onNavigate={() => {}} />);
    expect(screen.queryByTestId("day-color")).not.toBeInTheDocument();
  });

  it("shows the forecast temps and an accessible label", () => {
    render(
      <DayHeader
        {...base}
        collapsed={false}
        onToggle={() => {}}
        onNavigate={() => {}}
        forecast={{ date: "2026-07-16", code: 61, temp_max_c: 23.6, temp_min_c: 12.5, precip_mm: 3.1, precip_prob: 70 }}
      />,
    );
    const wx = screen.getByTestId("day-weather");
    expect(wx).toHaveTextContent("24° / 13°");
    expect(wx).toHaveAttribute("aria-label", "Rain, 24° / 13°");
    expect(wx).toHaveAttribute("title", "Rain");
  });

  it("labels a forecast with no temperatures by its condition alone", () => {
    render(
      <DayHeader
        {...base}
        collapsed={false}
        onToggle={() => {}}
        onNavigate={() => {}}
        forecast={{ date: "2026-07-16", code: 0, temp_max_c: null, temp_min_c: null, precip_mm: null, precip_prob: null }}
      />,
    );
    expect(screen.getByTestId("day-weather")).toHaveAttribute("aria-label", "Clear");
  });

  // The inert default is what keeps the public share view and the toggle-off
  // state exactly as they were.
  it("renders nothing for weather when no forecast is given", () => {
    render(<DayHeader {...base} collapsed={false} onToggle={() => {}} onNavigate={() => {}} />);
    expect(screen.queryByTestId("day-weather")).not.toBeInTheDocument();
  });

  // The date used to break at its spaces into "MA / 7 / DEC" once the forecast
  // joined the driving total on the right of the same row.
  it("keeps the date on one line and lets the row wrap instead", () => {
    render(<DayHeader {...base} collapsed={false} onToggle={() => {}} onNavigate={() => {}} />);
    const date = screen.getByText("THU 16 JUL");
    expect(date.style.whiteSpace).toBe("nowrap");
    const toggle = screen.getByRole("button", { name: /^THU 16 JUL/ });
    // No `min-width: 0`, so the button keeps its content width and the cluster
    // beside it is what moves to a second line when the sheet is too narrow.
    expect(toggle.style.minWidth).toBe("");
    expect(toggle.parentElement?.style.flexWrap).toBe("wrap");
  });

  it("gives the Navigate button a ≥44px touch target on mobile", () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: true,
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      onchange: null,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      render(<DayHeader {...base} collapsed={false} onToggle={() => {}} onNavigate={() => {}} />);
      const nav = screen.getByRole("button", { name: /navigate/i });
      const minW = parseInt(nav.style.minWidth || nav.style.width || "0", 10);
      const minH = parseInt(nav.style.minHeight || nav.style.height || "0", 10);
      expect(minW).toBeGreaterThanOrEqual(44);
      expect(minH).toBeGreaterThanOrEqual(44);
    } finally {
      window.matchMedia = original;
    }
  });
});
