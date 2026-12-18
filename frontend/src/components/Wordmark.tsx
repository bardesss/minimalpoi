import { theme } from "../theme";

const SIZES = {
  sm: { square: 15, fontSize: theme.text.lead, gap: 9 },
  lg: { square: 20, fontSize: theme.text.title, gap: theme.space.lg },
} as const;

/** The name as it would appear on a station sign: a platform-yellow square and
 * spaced capitals. It only draws the sign's face, so place it on an ink band. */
export default function Wordmark({ size = "sm" }: { size?: keyof typeof SIZES }) {
  const { square, fontSize, gap } = SIZES[size];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap, color: theme.color.page }}>
      <span aria-hidden style={{ width: square, height: square, flex: "none", background: theme.color.platform }} />
      <span style={{ fontFamily: theme.font.cond, fontSize, fontWeight: 700, lineHeight: 1, letterSpacing: ".17em", textTransform: "uppercase", whiteSpace: "nowrap" }}>MinimalPOI</span>
    </span>
  );
}
