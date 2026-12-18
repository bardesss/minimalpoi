import { render, screen } from "@testing-library/react";
import CategoryChips from "./CategoryChips";
import PoiCard from "./PoiCard";
import { CategoryPill } from "../detail/DetailParts";
import { theme } from "../../theme";
import type { Category, Poi } from "../../types/api";

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
const pale: Category = { id: 1, name: "Pale", color: "#FFE9A8", icon: null, created_by: 1 };
const dark: Category = { id: 2, name: "Dark", color: "#1E3A5F", icon: null, created_by: 1 };

describe("text on a category colour", () => {
  it.each([[pale, theme.color.ink], [dark, theme.color.surface0]])("picks a readable colour for $name", (cat, expected) => {
    render(<CategoryChips categories={[cat]} activeIds={[cat.id]} onToggle={() => {}} onClear={() => {}} />);
    expect(screen.getByRole("button", { name: cat.name }).style.color).toBe(rgb(expected));
  });

  it("does the same on the detail badge", () => {
    render(<CategoryPill category={pale} />);
    expect(screen.getByText("Pale").style.color).toBe(rgb(theme.color.ink));
  });
});

it("draws the rating star in the photo badge's white, not in ink", () => {
  const poi = { id: 1, name: "A", tags: [], avg_rating: 4.5, rating_count: 2, image_url: null, address: null } as unknown as Poi;
  render(<PoiCard poi={poi} category={dark} selected={false} onSelect={() => {}} />);
  const badge = screen.getByLabelText(/Average rating 4.5/);
  expect(badge.style.color).toBe("rgb(255, 255, 255)");
  expect(screen.getByText("★").style.color).toBe("");
});

it("keeps the visited tick clear of the rating on a card without a photo", () => {
  const poi = { id: 1, name: "A", tags: [], avg_rating: 4.5, rating_count: 2, image_url: null, address: null } as unknown as Poi;
  render(<PoiCard poi={poi} category={dark} selected={false} onSelect={() => {}} visited />);
  const tick = screen.getByLabelText("Visited by you");
  // The band is only 44px high, too low to stack them: they sit side by side.
  const tickLeftEdge = parseInt(tick.style.right) + parseInt(tick.style.width);
  expect(parseInt(screen.getByLabelText(/Average rating/).style.right)).toBeGreaterThan(tickLeftEdge);
});
