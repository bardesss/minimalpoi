// frontend/src/components/Sidebar/SidebarContent.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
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
  it("prompts for a first place when no filter is in play", () => {
    renderSidebar();
    expect(screen.getByText(/add your first place/i)).toBeInTheDocument();
  });

  it("blames the search term, not the account, when a search hides everything", () => {
    renderSidebar({ search: "braies" });
    expect(screen.queryByText(/add your first place/i)).not.toBeInTheDocument();
  });

  it("blames the category filter when one is active", () => {
    renderSidebar({ activeCategoryIds: [3] });
    expect(screen.queryByText(/add your first place/i)).not.toBeInTheDocument();
  });

  it("blames the visited filter when it is not the default", () => {
    renderSidebar({ visited: "not" });
    expect(screen.queryByText(/add your first place/i)).not.toBeInTheDocument();
  });

  it("treats whitespace as no search", () => {
    renderSidebar({ search: "   " });
    expect(screen.getByText(/add your first place/i)).toBeInTheDocument();
  });
});
