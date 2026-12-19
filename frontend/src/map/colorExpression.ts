import type { Category } from "../types/api";
import { palette } from "../theme";

export type ColorSpec = string | unknown[];

export function categoryColorExpression(categories: Category[]): ColorSpec {
  if (categories.length === 0) return palette.light.inkMuted;
  const expr: unknown[] = ["match", ["get", "category_id"]];
  for (const c of categories) {
    expr.push(c.id, c.color);
  }
  expr.push(palette.light.inkMuted);
  return expr;
}
