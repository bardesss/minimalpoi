import { describe, expect, it } from "vitest";
import { activeFilterNames } from "./activeFilters";
import { UNCATEGORIZED_ID } from "./filterPois";
import { sampleCategories } from "../test/msw";

const names = (over: Partial<Parameters<typeof activeFilterNames>[0]>) =>
  activeFilterNames({ search: "", categoryIds: [], visited: "any", ...over }, sampleCategories);

describe("activeFilterNames", () => {
  it("is empty when nothing filters, also with only spaces typed", () => {
    expect(names({})).toEqual([]);
    expect(names({ search: "   " })).toEqual([]);
  });
  it("names the search, the categories and the visited filter", () => {
    expect(names({ search: " coffee ", categoryIds: [1, UNCATEGORIZED_ID], visited: "not" }))
      .toEqual(["“coffee”", "Restaurants", "Uncategorized", "Not visited"]);
    expect(names({ visited: "visited" })).toEqual(["Visited"]);
  });
});
