// frontend/src/components/Sidebar/SidebarContent.test.tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SidebarContent, { type SidebarContentProps } from "./SidebarContent";

// SidebarContent owns the filter inputs, so it is the only component that can
// tell an empty result ("your filters hid everything") from an empty account
// ("you have not added a place yet"). These tests pin that wiring.
function renderSidebar(overrides: Partial<SidebarContentProps> = {}) {
  const props: SidebarContentProps = {
    search: "",
    onSearch: () => {},
    categories: [],
    activeCategoryIds: [],
    onToggleCategory: () => {},
    onClearCategories: () => {},
    hasUncategorized: false,
    visited: "any",
    onVisitedChange: () => {},
    pois: [],
    total: 0,
    onClearFilters: () => {},
    onAddPlace: () => {},
    categoriesById: {},
    myVisitedPoiIds: new Set<number>(),
    selectedId: null,
    onSelect: () => {},
    isLoading: false,
    isError: false,
    onRetry: () => {},
    viewMode: "fit",
    onViewModeChange: () => {},
    sortMode: "recent",
    onSortChange: () => {},
    density: "cards",
    onDensityChange: () => {},
    ...overrides,
  };
  return render(<SidebarContent {...props} />);
}

describe("SidebarContent empty states", () => {
  it("offers to add a first place when there are none, even with a filter on", async () => {
    const onAddPlace = vi.fn();
    renderSidebar({ search: "braies", onAddPlace });
    expect(screen.getByText("No places yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add place" }));
    expect(onAddPlace).toHaveBeenCalledTimes(1);
  });

  it("names every filter that hides the places, and offers to clear them", async () => {
    const onClearFilters = vi.fn();
    renderSidebar({
      total: 47, search: "braies", activeCategoryIds: [3], visited: "not", onClearFilters,
      categories: [{ id: 3, name: "Nature", color: "#2F9E63", icon: null, created_by: 1 }],
    });
    expect(screen.queryByText("No places yet")).not.toBeInTheDocument();
    expect(screen.getByText("No places match “braies”, Nature, Not visited")).toBeInTheDocument();
    expect(screen.getByText("Your 47 places are still there.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  it("says neither while the places are loading", () => {
    renderSidebar({ search: "braies", isLoading: true });
    expect(screen.queryByText("No places yet")).not.toBeInTheDocument();
    expect(screen.queryByText(/of 0 places/)).not.toBeInTheDocument();
  });
});
