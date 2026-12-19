import type { RouteLeg } from "../../types/api";
import { PLATE, figureStyle, theme } from "../../theme";
import { formatDistance, formatDuration } from "../../lib/formatTravel";
import { LineColumn } from "./StopPlate";

// The stretch of line between two stops, with how far and how long it is. Shows
// an "est." pill when the numbers came from the haversine fallback rather than
// Google Directions. `gutter` is the width of the rows' grip column.
export default function LegRow({ leg, color, gutter }: { leg: RouteLeg; color: string; gutter: number }) {
  const figure = { ...figureStyle, flex: "none", fontSize: theme.text.small } as const;
  return (
    <div style={{ display: "flex", gap: PLATE.gap, color: theme.color.inkSoft }}>
      {gutter > 0 && <span aria-hidden style={{ flex: "none", width: gutter }} />}
      <LineColumn before={color} after={color} />
      <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: theme.space.md, padding: `${theme.space.sm}px 0` }}>
        <span style={figure}>{formatDistance(leg.distance_m)}</span>
        <span aria-hidden style={{ flex: 1, borderTop: `2px dotted ${theme.color.line}` }} />
        <span style={figure}>{formatDuration(leg.duration_s)}</span>
        {leg.source === "estimate" && (
          <span
            title="Straight-line estimate"
            style={{
              flex: "none",
              padding: "0 5px",
              border: `1px solid ${theme.color.edge}`,
              fontFamily: theme.font.cond,
              fontSize: theme.text.micro,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: ".05em",
            }}
          >
            est.
          </span>
        )}
      </div>
    </div>
  );
}
