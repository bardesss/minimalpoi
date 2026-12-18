import type { Category } from "../types/api";
import { theme } from "../theme";

export type ColorSpec = string | unknown[];

export function categoryColorExpression(categories: Category[]): ColorSpec {
  if (categories.length === 0) return theme.color.inkMuted;
  const expr: unknown[] = ["match", ["get", "category_id"]];
  for (const c of categories) {
    expr.push(c.id, c.color);
  }
  expr.push(theme.color.inkMuted);
  return expr;
}
