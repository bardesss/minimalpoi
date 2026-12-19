import { figureStyle, theme } from "../../theme";
import { plural } from "../../lib/plural";
import Button from "../ui/Button";

/** The row that says the list is not complete: how much of it shows, why, and
 * the way back. Without filters only its empty live region is left. */
export default function FilterStatus({ shown, total, names, onClear, mobile = false }: {
  shown: number;
  total: number;
  names: string[];
  onClear: () => void;
  mobile?: boolean;
}) {
  const active = names.length > 0;
  // With nothing left the empty state below names the filters and clears them.
  const detail = active && shown > 0;
  return (
    <div style={active ? { display: "flex", alignItems: "center", gap: theme.space.md, padding: mobile ? "0 20px" : "6px 20px", minHeight: mobile ? 44 : 38, borderBottom: theme.rule.line, fontSize: theme.text.small } : undefined}>
      <span role="status" style={{ ...figureStyle, flex: "none", fontSize: theme.text.body, color: theme.color.ink }}>
        {active && `${shown} of ${plural(total, "place")}`}
      </span>
      {detail && (
        <>
          <span title={names.join(", ")} style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: theme.color.inkSoft }}>{names.join(", ")}</span>
          <Button size="xs" onClick={onClear} style={{ flex: "none", fontSize: theme.text.small, minHeight: mobile ? 44 : undefined }}>Clear filters</Button>
        </>
      )}
    </div>
  );
}
