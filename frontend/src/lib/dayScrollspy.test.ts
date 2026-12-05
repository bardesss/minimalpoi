import { describe, expect, it } from "vitest";
import { activeDayFromScroll, isScrolledToBottom, SPY_TOP_LINE, type VisibleDay } from "./dayScrollspy";

const days = (...pairs: [string, number][]): VisibleDay[] => pairs.map(([key, top]) => ({ key, top }));

describe("activeDayFromScroll", () => {
  it("leaves the highlight alone when no day is on screen", () => {
    expect(activeDayFromScroll([], false)).toBeNull();
    expect(activeDayFromScroll([], true)).toBeNull();
  });

  it("picks the day that has crossed the reading line mid-list", () => {
    // Measured in a browser on a four-day route: day 1 scrolled past, day 2 at
    // the top of the view, days 3 and 4 below it.
    const visible = days(["d2", 10], ["d3", 309], ["d4", 442]);
    expect(activeDayFromScroll(visible, false)).toBe("d2");
  });

  it("picks the deepest day on screen once the itinerary bottoms out", () => {
    // The regression this rule exists for: the same screenful as above, but the
    // container cannot scroll any further, so day 2 would hold the highlight
    // for ever and days 3 and 4 would be unreachable by scrolling.
    const visible = days(["d2", 10], ["d3", 309], ["d4", 442]);
    expect(activeDayFromScroll(visible, true)).toBe("d4");
  });

  it("strands nothing when the last screenful is several short days", () => {
    // Quiet days render as a single line, so a route can end with a stack of
    // them inside one screenful.
    const visible = days(["d3", 20], ["d4", 60], ["d5", 100], ["d6", 140]);
    expect(activeDayFromScroll(visible, true)).toBe("d6");
  });

  it("keeps a day taller than the viewport active while its card top is above the line", () => {
    const visible = days(["d2", -800]);
    expect(activeDayFromScroll(visible, false)).toBe("d2");
  });

  it("holds the first day on screen while nothing has crossed the line yet", () => {
    // The top of the itinerary: the route's title block still sits above day 1.
    const visible = days(["d1", 210], ["d2", 520]);
    expect(activeDayFromScroll(visible, false)).toBe("d1");
  });

  it("handles a single day shorter than the viewport, scrolled or not", () => {
    const visible = days(["d1", 30]);
    expect(activeDayFromScroll(visible, false)).toBe("d1");
    expect(activeDayFromScroll(visible, true)).toBe("d1");
  });

  it("treats a day exactly on the line as having crossed it", () => {
    const visible = days(["d1", -10], ["d2", SPY_TOP_LINE], ["d3", SPY_TOP_LINE + 1]);
    expect(activeDayFromScroll(visible, false)).toBe("d2");
  });

  it("takes a caller's reading line", () => {
    const visible = days(["d1", 10], ["d2", 100]);
    expect(activeDayFromScroll(visible, false, 120)).toBe("d2");
  });
});

const scroller = (scrollHeight: number, clientHeight: number, scrollTop: number) =>
  ({ scrollHeight, clientHeight, scrollTop }) as unknown as Element;

describe("isScrolledToBottom", () => {
  it("is false with no element", () => {
    expect(isScrolledToBottom(null)).toBe(false);
  });

  it("is false for a container that cannot scroll", () => {
    // A route that simply fits: nothing was scrolled to get here.
    expect(isScrolledToBottom(scroller(600, 600, 0))).toBe(false);
    expect(isScrolledToBottom(scroller(400, 600, 0))).toBe(false);
  });

  it("is false partway down", () => {
    expect(isScrolledToBottom(scroller(1290, 697, 100))).toBe(false);
  });

  it("is true at the bottom, and within a few pixels of it", () => {
    expect(isScrolledToBottom(scroller(1290, 697, 593))).toBe(true);
    expect(isScrolledToBottom(scroller(1290, 697, 588))).toBe(true);
    expect(isScrolledToBottom(scroller(1290, 697, 560))).toBe(false);
  });
});
