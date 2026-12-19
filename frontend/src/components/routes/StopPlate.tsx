import type { CSSProperties, ReactNode } from "react";
import type { StopState } from "../../lib/stopState";
import { PLATE, PLATE_LOOK, theme } from "../../theme";

const STATE_WORD: Record<StopState, string> = { done: ", done", now: ", today", ahead: "", unavailable: ", place deleted" };

const hidden: CSSProperties = { position: "absolute", width: 1, height: 1, margin: -1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" };

function spokenName(label: string, stay: boolean): string {
  if (label === "▶") return "Start";
  if (label === "■") return "End";
  return `${stay ? "Stay" : "Stop"} ${label}`;
}

/** A stop's numbered plate. The map draws the same one, see map/routePins.ts. */
export default function StopPlate({ label, state, stay }: { label: string; state: StopState; stay: boolean }) {
  const look = PLATE_LOOK[state];
  return (
    <span
      data-testid="stop-plate"
      data-state={state}
      style={{
        position: "relative",
        flex: "none",
        boxSizing: "border-box",
        width: PLATE.size,
        height: PLATE.size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: theme.color[look.fill],
        color: theme.color[look.text],
        borderStyle: "solid",
        borderColor: theme.color[look.edge],
        borderWidth: PLATE.edge,
        borderBottomWidth: stay ? PLATE.stayEdge : PLATE.edge,
        fontFamily: theme.font.cond,
        fontSize: theme.text.body,
        fontWeight: 700,
        lineHeight: 1,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      <span aria-hidden>{label}</span>
      <span style={hidden}>{spokenName(label, stay)}{STATE_WORD[state]}</span>
    </span>
  );
}

/** The small label above the start and end points of a route. */
export function RowCaption({ children }: { children: ReactNode }) {
  return <p style={{ margin: 0, fontFamily: theme.font.cond, fontSize: theme.text.micro, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".05em", color: theme.color.inkMuted }}>{children}</p>;
}

const WIDTH = 3;
const line = (color: string): CSSProperties => ({ position: "absolute", left: (PLATE.size - WIDTH) / 2, width: WIDTH, background: color });

/** The column the route line runs through, with a plate on it or without (a
 * leg). `before` and `after` are the line's colour above and below the plate;
 * null ends the line there. `bleed` carries it over the row's own padding. */
export function LineColumn({ before, after, bleed = 0, children }: { before: string | null; after: string | null; bleed?: number; children?: ReactNode }) {
  const half = PLATE.size / 2;
  return (
    <span data-testid="route-line" style={{ position: "relative", flex: "none", width: PLATE.size, alignSelf: "stretch" }}>
      {before && <span aria-hidden data-line="before" style={{ ...line(before), top: -bleed, height: half + bleed }} />}
      {after && <span aria-hidden data-line="after" style={{ ...line(after), top: half, bottom: -bleed }} />}
      {children}
    </span>
  );
}
