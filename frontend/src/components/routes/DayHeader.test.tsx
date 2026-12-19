import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DayHeader from "./DayHeader";
import { theme } from "../../theme";

const base = { label: "THU 16 JUL", dayNumber: 3, distance_m: 232000, duration_s: 16080, muted: false, stopCount: 3 };

describe("DayHeader", () => {
  it("shows the Day N marker", () => {
    render(<DayHeader {...base} collapsed={false} onToggle={() => {}} onNavigate={() => {}} />);
    expect(screen.getByText("Day 3")).toBeInTheDocument();
  });

  it("is titled with the place, with the date and figures under it", () => {
    render(<DayHeader {...base} place="Ütia de Börz" collapsed={false} onToggle={() => {}} onNavigate={() => {}} />);
    const title = screen.getByTestId("day-title");
    expect(title).toHaveTextContent("Ütia de Börz");
    expect(title.style.whiteSpace).toBe("");
    expect(title.style.overflowWrap).toBe("anywhere");
    expect(title.nextElementSibling).toHaveTextContent("THU 16 JUL · Day 3 · 3 stops · 232 km · 4 h 28 min");
  });

  it("is titled with the date when the day has no place, and counts one stop as one", () => {
    render(<DayHeader {...base} distance_m={0} stopCount={1} collapsed onToggle={() => {}} onNavigate={() => {}} />);
    expect(screen.getByTestId("day-title")).toHaveTextContent("THU 16 JUL");
    expect(screen.getByTestId("day-title").nextElementSibling).toHaveTextContent(/^Day 3 · 1 stop$/);
  });

  it("sits on the panel with a frame rule under it", () => {
    const { container } = render(<DayHeader {...base} collapsed={false} onToggle={() => {}} onNavigate={() => {}} />);
    const header = container.firstChild as HTMLElement;
    expect(header.style.background).toBe(theme.color.surface0);
    expect(header.style.borderBottom).toBe(theme.rule.edge);
  });

  it("keeps each figure whole on a narrow screen", () => {
    render(<DayHeader {...base} place="Fanes" collapsed onToggle={() => {}} onNavigate={() => {}} />);
    for (const figure of ["THU 16 JUL", "Day 3", "3 stops", "232 km · 4 h 28 min"]) {
      expect(screen.getByText(figure).style.whiteSpace).toBe("nowrap");
    }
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
