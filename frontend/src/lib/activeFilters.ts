import type { Category, PoiFilter } from "../types/api";
import { UNCATEGORIZED_ID } from "./filterPois";

/** What is narrowing the place list, in the words the controls use. Empty when
 * nothing is. */
export function activeFilterNames({ search, categoryIds, visited }: PoiFilter, categories: Category[]): string[] {
  const names: string[] = [];
  const term = search.trim();
  if (term) names.push(`“${term}”`);
  for (const id of categoryIds) {
    const name = id === UNCATEGORIZED_ID ? "Uncategorized" : categories.find((c) => c.id === id)?.name;
    if (name) names.push(name);
  }
  if (visited !== "any") names.push(visited === "visited" ? "Visited" : "Not visited");
  return names;
}
