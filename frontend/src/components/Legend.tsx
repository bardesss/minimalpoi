import type { Category } from "../types/api";
import { figureStyle, theme } from "../theme";

export default function Legend({ categories, counts, uncategorizedCount = 0 }: { categories: Category[]; counts: Record<number, number>; uncategorizedCount?: number }) {
  if (categories.length === 0 && uncategorizedCount === 0) return null;
  return (
    <div style={{ position: "absolute", left: 16, bottom: 16, zIndex: 600, maxWidth: 200, background: theme.color.surface0, border: theme.rule.edge, borderRadius: theme.radius.card, padding: "12px 14px" }}>
      <div style={{ fontSize: theme.text.small, fontWeight: 700, fontFamily: theme.font.cond, textTransform: "uppercase", letterSpacing: ".08em", color: theme.color.textPlaceholder, marginBottom: 8 }}>Categories</div>
      {categories.map((c) => (
        <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "2px 0" }}>
          <span style={{ width: 9, height: 9, background: c.color }} />
          <span style={{ fontSize: theme.text.small, fontWeight: 600, color: theme.color.textBody }}>{c.name}</span>
          <span style={{ marginLeft: "auto", ...figureStyle, fontSize: theme.text.small, color: theme.color.textInputIcon }}>{counts[c.id] ?? 0}</span>
        </div>
      ))}
      {uncategorizedCount > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "2px 0" }}>
          <span style={{ width: 9, height: 9, background: theme.color.fallbackPin }} />
          <span style={{ fontSize: theme.text.small, fontWeight: 600, color: theme.color.textBody }}>Uncategorized</span>
          <span style={{ marginLeft: "auto", ...figureStyle, fontSize: theme.text.small, color: theme.color.textInputIcon }}>{uncategorizedCount}</span>
        </div>
      )}
    </div>
  );
}
