import { memo, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { Category, Poi, RouteNode } from "../../types/api";
import { PLATE, theme } from "../../theme";
import type { StopState } from "../../lib/stopState";
import StopPlate, { LineColumn, RowCaption } from "./StopPlate";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { TOUCH } from "../ui/styles";
import { useUpdateNode } from "../../queries/hooks";
import { useRemoveStop } from "../../queries/useDeletes";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Bookmark, Navigation } from "lucide-react";
import { formatDateRange } from "../../lib/formatDate";
import { inputMark, nothingSince } from "../../lib/inputMark";
import { byFocusId } from "../../lib/moveFocus";
import { hopWaypoints } from "../../lib/routeNav";
import MenuButton from "../MenuButton";
import Flag from "../Flag";
import Button from "../ui/Button";
import ConfirmBar from "../ui/ConfirmBar";
import { listOf } from "../../lib/plural";
import { safeImageCss } from "../../lib/safeUrl";
import { cityFromAddress, countryCodeFromAddress } from "../../lib/country";
import { CategoryIcon } from "../../lib/categoryIcon";

function iconBtnStyle(size: number): CSSProperties {
  return {
    border: `1px solid ${theme.color.edge}`,
    background: theme.color.surface0,
    color: theme.color.ink,
    borderRadius: theme.radius.icon,
    width: size,
    height: size,
    padding: 0,
    fontFamily: theme.font.ui,
    fontWeight: 700,
    fontSize: size >= 36 ? theme.text.lead : theme.text.body,
    cursor: "pointer",
    lineHeight: 1,
  };
}

// One stop or multi-night stay. Dragging happens via the grip handle only
// (never the whole row, to avoid nesting an interactive role inside the row's
// own action buttons) unless `pinned` (start/end places, which never
// reorder). Stays show arrive→depart dates and a nights stepper; stops just
// show their name. The plate sits on the route line, see StopPlate.
//
// Wrapped in React.memo at the bottom of the file: hovering any row sets
// hoverNodeId on RoutesPage, which re-renders every row (each carrying a
// useSortable subscription). Dragging is unaffected — the sortable state comes
// from useSortable inside the row, whose own subscription still drives
// re-renders that memo cannot block.
function RouteNodeRow({
  node,
  routeId,
  canEdit,
  pinned = false,
  seq,
  state = "ahead",
  lineBefore = null,
  lineAfter = null,
  gutter = 0,
  caption,
  children,
  onHover,
  ordered,
  onNavigate,
  poi,
  category,
  onSaveAsPlace,
  fileNames,
}: {
  node: RouteNode;
  routeId: number;
  canEdit: boolean;
  pinned?: boolean;
  seq?: number;
  state?: StopState;
  /** The route line's colour above and below the plate; null ends it there.
   * Plain strings, like everything else the memo below compares. */
  lineBefore?: string | null;
  lineAfter?: string | null;
  /** Width kept free left of the plate in rows without a grip, so the line
   * runs straight past them. */
  gutter?: number;
  /** A small label above the name, for the start and end points. */
  caption?: string;
  children?: ReactNode;
  onHover?: (id: number | null) => void;
  /** The route's flat ordered nodes, used only to find what follows this one.
   * Must be a stable identity: the row is memo-wrapped (see below). */
  ordered?: RouteNode[];
  onNavigate?: (nodeId: number) => void;
  /** The place this stop links to. Must come straight out of the parent's
   * stable poiById map, never a fresh object literal: the row is memo-wrapped
   * (see below) and a new identity on every render would defeat it. */
  poi?: Poi;
  category?: Category;
  /** Offered on ad-hoc stops only: turns this bare point into a saved place. */
  onSaveAsPlace?: (node: RouteNode) => void;
  /** The names of this stop's files, one per line. They are deleted with it. A
   * plain string, like the rest the memo compares. */
  fileNames?: string;
}) {
  // "late": the server asked for it, and the user has gone on with something else.
  const [confirming, setConfirming] = useState<boolean | "late">(false);
  const updateNode = useUpdateNode(routeId);
  const removeStop = useRemoveStop(routeId);
  const touch = useNeedsTouchTargets();
  // Same signal as the grip: a touch-desktop/iPad (coarse pointer, not
  // necessarily narrow viewport) gets big icon buttons too, for consistency.
  const iconBtn = iconBtnStyle(touch ? TOUCH : 24);
  const isStay = node.kind === "stay";
  const draggable = canEdit && !pinned;

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: node.id, disabled: !draggable });
  const sortableStyle: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  };

  function setNights(next: number) {
    updateNode.mutate({ nodeId: node.id, body: { nights: Math.min(365, Math.max(0, next)) } });
  }

  // Navigating a stop means driving to whatever comes next in route order, so
  // the last node has nowhere to go and shows no navigate button.
  // The start is not editable here, but it can be navigated from.
  const hasNext = (canEdit || pinned) && ordered != null && hopWaypoints(ordered, node.id).length > 0;
  const nextName = hasNext && ordered[ordered.findIndex((n) => n.id === node.id) + 1].role === "end" ? "the ending point" : "the next stop";

  // Place details for a linked stop. The public share view passes no POIs, so
  // all of this collapses to nothing there.
  const thumb = poi ? safeImageCss(poi.image_url) : null;
  const city = poi ? poi.city ?? cityFromAddress(poi.address) : "";
  const countryCode = poi ? poi.country_code ?? countryCodeFromAddress(poi.address) : null;
  const hasMeta = poi != null && (category != null || city !== "" || countryCode != null || poi.avg_rating != null);

  const files = fileNames ? fileNames.split("\n") : [];
  // A teammate deleted the last file: the question is gone, also when a new one comes.
  useEffect(() => { if (!fileNames) setConfirming(false); }, [fileNames]);
  async function remove() {
    const pressed = inputMark();
    if (await removeStop(node)) setConfirming(nothingSince(pressed) ? true : "late");
  }

  // The bookmark glyph says a stop is a saved place; for the ones that aren't,
  // the menu offers to make them one.
  const menuItems = [
    ...(node.poi_id == null && canEdit
      ? [{ key: "save", label: "Save as place", onSelect: () => onSaveAsPlace?.(node) }]
      : []),
    { key: "remove", label: "Remove from route", danger: true, onSelect: () => (files.length > 0 ? setConfirming(true) : void remove()) },
  ];

  const dragHandleProps = draggable
    ? { ...attributes, ...listeners, "aria-label": `Reorder ${node.name}`, role: "button" as const }
    : {};

  // The grip is the sole drag target, on desktop as well as mobile — dragging
  // by the whole row would nest an interactive role inside the row's own
  // action buttons (an a11y anti-pattern). Mobile additionally relies on this
  // being handle-only so a finger can scroll the sheet by touching the row
  // body without accidentally reordering it (the "fat finger" fix). Keyboard
  // reorder still works because dnd-kit's KeyboardSensor operates on whichever
  // element is focused, i.e. the grip.
  const handleDrag = draggable ? dragHandleProps : {};

  return (
    <div
      ref={setNodeRef}
      data-focus-id={`stop:${node.id}`}
      onMouseEnter={() => onHover?.(node.id)}
      onMouseLeave={() => onHover?.(null)}
      onFocus={() => onHover?.(node.id)}
      onBlur={() => onHover?.(null)}
      // A finger cannot point at a row, so a tap shows where the stop is.
      onClick={touch ? () => onHover?.(node.id) : undefined}
      style={{
        display: "flex",
        gap: PLATE.gap,
        alignItems: "flex-start",
        padding: `${theme.space.md}px 0`,
        ...sortableStyle,
      }}
    >
      {!draggable && gutter > 0 && <span aria-hidden style={{ flex: "none", width: gutter }} />}
      {draggable && (
        <span
          {...handleDrag}
          style={{
            flex: "none",
            width: touch ? TOUCH : 26,
            height: touch ? TOUCH : 26,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: theme.color.inkMuted,
            cursor: "grab",
            touchAction: "none",
          }}
        >
          <GripVertical size={touch ? 20 : 16} />
        </span>
      )}
      <LineColumn before={isDragging ? null : lineBefore} after={isDragging ? null : lineAfter} bleed={theme.space.md}>
        <StopPlate
          label={node.role === "start" ? "▶" : node.role === "end" ? "■" : seq != null ? String(seq) : isStay ? "★" : "·"}
          state={state}
          stay={isStay}
        />
      </LineColumn>

      {thumb && (
        <span
          data-testid="stop-thumb"
          aria-hidden
          style={{
            flex: "none",
            width: 44,
            height: 44,
            borderRadius: theme.radius.input,
            background: `center/cover no-repeat url("${thumb}")`,
          }}
        />
      )}

      <div style={{ flex: 1, minWidth: 0 }}>
        {caption && <RowCaption>{caption}</RowCaption>}
        <div style={{ display: "flex", alignItems: "center", gap: theme.space.md }}>
          <span data-testid="stop-name" style={{ minWidth: 0, overflowWrap: "anywhere", fontFamily: theme.font.ui, fontWeight: 700, fontSize: theme.text.body, lineHeight: 1.3, color: theme.color.ink }}>{node.name}</span>
          {state === "unavailable" && (
            <span style={{ flex: "none", padding: "1px 5px", background: theme.color.delay, color: theme.color.surface0, fontFamily: theme.font.cond, fontSize: theme.text.micro, fontWeight: 700, whiteSpace: "nowrap" }}>Place deleted</span>
          )}
          {node.poi_id != null && state !== "unavailable" && (
            <span aria-label="Saved place" title="Saved place" style={{ flex: "none", display: "inline-flex", color: theme.color.inkMuted }}>
              <Bookmark size={13} />
            </span>
          )}
          {(canEdit || hasNext) && (
            <span style={{ marginLeft: "auto", display: "flex", gap: theme.space.xs, alignItems: "center" }}>
              {hasNext && (
                <button
                  type="button"
                  aria-label={`Navigate from ${node.name} to ${nextName}`}
                  title={`Navigate to ${nextName}`}
                  style={{ ...iconBtn, display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                  onClick={() => onNavigate?.(node.id)}
                >
                  <Navigation size={touch ? 17 : 13} aria-hidden />
                </button>
              )}
              {canEdit && <MenuButton
                label="⋯"
                ariaLabel={`More actions for ${node.name}`}
                menuLabel={`Actions for ${node.name}`}
                align="right"
                triggerStyle={iconBtn}
                items={menuItems}
              />}
            </span>
          )}
        </div>

        {hasMeta && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 3, flexWrap: "wrap", fontSize: theme.text.small, color: theme.color.inkMuted }}>
            {category && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: theme.space.xs, minWidth: 0 }}>
                <CategoryIcon name={category.icon} size={12} color={category.color} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{category.name}</span>
              </span>
            )}
            {(city || countryCode) && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, minWidth: 0 }}>
                {city && <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{city}</span>}
                <Flag code={countryCode} />
              </span>
            )}
            {poi?.avg_rating != null && (
              <span
                aria-label={`Average rating ${poi.avg_rating.toFixed(1)} from ${poi.rating_count} ${poi.rating_count === 1 ? "rating" : "ratings"}`}
                style={{ display: "inline-flex", alignItems: "center", gap: 3, fontWeight: 700 }}
              >
                <span aria-hidden style={{ color: theme.color.ink }}>★</span>
                {poi.avg_rating.toFixed(1)} ({poi.rating_count})
              </span>
            )}
          </div>
        )}

        {isStay && (
          <div style={{ display: "flex", alignItems: "center", gap: theme.space.lg, marginTop: theme.space.xs, flexWrap: "wrap" }}>
            {node.arrive_date && node.depart_date && (
              <span style={{ fontFamily: theme.font.ui, fontSize: theme.text.small, color: theme.color.inkMuted }}>
                {formatDateRange(node.arrive_date, node.depart_date)}
              </span>
            )}
            <span style={{ display: "flex", alignItems: "center", gap: theme.space.sm, fontSize: theme.text.small, color: theme.color.inkSoft }}>
              {canEdit && (
                <Button aria-label="One fewer night" style={iconBtn} pending={updateNode.isPending} onClick={() => setNights((node.nights ?? 0) - 1)}>−</Button>
              )}
              <span>{node.nights ?? 0} {(node.nights ?? 0) === 1 ? "night" : "nights"}</span>
              {canEdit && (
                <Button aria-label="One more night" style={iconBtn} pending={updateNode.isPending} onClick={() => setNights((node.nights ?? 0) + 1)}>+</Button>
              )}
            </span>
          </div>
        )}

        {node.notes && (
          <p style={{ margin: `${theme.space.xs}px 0 0`, fontSize: theme.text.small, lineHeight: 1.5, color: theme.color.ink }}>{node.notes}</p>
        )}

        {confirming && files.length > 0 && (
          <div style={{ marginTop: theme.space.md }}>
            <ConfirmBar
              question={`Remove ${node.name} and its ${files.length === 1 ? "file" : `${files.length} files`}?`}
              detail={`${listOf(files)} ${files.length === 1 ? "is" : "are"} deleted for good.`}
              confirmLabel="Remove stop"
              takeFocus={confirming !== "late"}
              focusAfter={() => byFocusId(`stop:${node.id}`)}
              onConfirm={() => { setConfirming(false); void remove(); }}
              onCancel={() => setConfirming(false)}
            />
          </div>
        )}

        {children}
      </div>
    </div>
  );
}

export default memo(RouteNodeRow);
