import type { ExpressionSpecification, Map as MlMap, SymbolLayerSpecification } from "maplibre-gl";
import { ROUTE_PASSED_COLOR, routeDayColor, theme } from "../theme";
import { MAP_FONT } from "./style";

// Pin geometry in CSS pixels: a 12px disc inside a 2px ring, plus a pixel of
// margin so the anti-aliased edge is not cut off.
const RADIUS = 12;
const RING = 2;
const SIZE = 2 * (RADIUS + RING + 1);
const CANVAS_FONT = `"${MAP_FONT[0].replace(/ Bold$/, "")}", system-ui, sans-serif`;

interface PinProps { kind: string; day: number; passed: boolean; role?: string; seq?: number }

const pinLabel = ({ role, seq }: PinProps) => (role === "start" ? "▶" : role === "end" ? "■" : String(seq ?? ""));

/**
 * The route's pins, each one image holding the disc and its number or glyph.
 *
 * They are not a circle layer plus a label layer, because MapLibre then paints
 * every label above every disc: overlapping pins either lose a number to
 * collision or print two on top of each other. A symbol layer with both an icon
 * and text has the same problem, as it paints all its icons first. With the
 * label inside the image, an upper pin hides the lower pin's number with it.
 */
export const ROUTE_PIN_LAYER: SymbolLayerSpecification = {
  id: "route-points",
  type: "symbol",
  source: "route-points",
  layout: {
    "icon-image": ["get", "pin"] as ExpressionSpecification,
    "icon-allow-overlap": true,
    "icon-padding": 0,
    "symbol-sort-key": ["get", "order"] as ExpressionSpecification, // later stops on top
  },
};

// Stays get a filled disc; stops a hollow one, both coloured by the day they
// belong to. Passed stops are dimmed over an opaque base, so the pin below
// cannot show through.
function drawPin(props: PinProps, ratio: number): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE * ratio;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(ratio, ratio);
  const disc = (radius: number, color: string) => {
    ctx.beginPath();
    ctx.arc(SIZE / 2, SIZE / 2, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };
  const color = routeDayColor(props.day);
  const solid = props.passed || props.kind === "stay";
  if (props.passed) {
    disc(RADIUS + RING, theme.color.surface0);
    ctx.globalAlpha = 0.55;
    disc(RADIUS + RING, ROUTE_PASSED_COLOR);
    ctx.globalAlpha = 0.75;
  } else {
    disc(RADIUS + RING / 2, solid ? color : theme.color.surface0);
    ctx.strokeStyle = color;
    ctx.lineWidth = RING;
    ctx.stroke();
  }
  ctx.fillStyle = solid ? theme.color.surface0 : color;
  ctx.font = `700 ${props.role ? 13 : 12}px ${CANVAS_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(pinLabel(props), SIZE / 2, SIZE / 2);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** Names each point's image in a `pin` property and registers the images the
 * map does not have yet. Call it before handing the points to the source. */
export function withPinImages(map: MlMap, points: GeoJSON.FeatureCollection): GeoJSON.FeatureCollection {
  const ratio = Math.max(2, Math.ceil(window.devicePixelRatio || 1));
  return {
    ...points,
    features: points.features.map((f) => {
      const props = f.properties as PinProps;
      const look = props.passed ? "passed" : `${props.kind}-${routeDayColor(props.day)}`;
      const pin = `route-pin-${look}-${pinLabel(props)}`;
      if (!map.hasImage(pin)) map.addImage(pin, drawPin(props, ratio), { pixelRatio: ratio });
      return { ...f, properties: { ...props, pin } };
    }),
  };
}
