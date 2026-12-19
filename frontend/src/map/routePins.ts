import type { ExpressionSpecification, Map as MlMap, SymbolLayerSpecification } from "maplibre-gl";
import type { StopState } from "../lib/stopState";
import { PLATE, PLATE_LOOK, palette, theme } from "../theme";

// Geometry in CSS pixels. Every plate has a light edge outside its ink one, so
// it stands out on a dark basemap as well as on a light one.
const HALO = 2;
const SIZE = PLATE.size + 2 * HALO;
const LABEL_FONT = (px: number) => `700 ${px}px 'Barlow Semi Condensed', system-ui, sans-serif`;
const RING = { size: 40, halo: 2, width: 3 };

interface PlateProps { kind: string; state: StopState; role?: string; seq?: number }

/** What is on a plate: a glyph for the start and end, otherwise the number. */
export const plateLabel = ({ role, seq }: { role?: string; seq?: number }) => (role === "start" ? "▶" : role === "end" ? "■" : String(seq ?? ""));

/**
 * The route's stops, each one image holding the plate and its number or glyph.
 *
 * They are not a plate layer plus a label layer, because MapLibre then paints
 * every label above every plate: overlapping ones either lose a number to
 * collision or print two on top of each other. A symbol layer with both an icon
 * and text has the same problem, as it paints all its icons first. With the
 * label inside the image, an upper plate hides the lower one's number with it.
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

/** The frame around the stop whose itinerary row is hovered or focused. */
export const highlightLayer = (nodeId: number): SymbolLayerSpecification => ({
  id: "route-point-highlight",
  type: "symbol",
  source: "route-points",
  filter: ["==", ["get", "id"], nodeId],
  layout: { "icon-image": "route-pin-highlight", "icon-allow-overlap": true, "icon-ignore-placement": true },
});

/** Draws one plate centred on (x, y), the same plate as StopPlate. `size` is
 * its width without the light edge. */
export function drawPlate(ctx: CanvasRenderingContext2D, { x, y, size = PLATE.size, label, state, stay }: {
  x: number; y: number; size?: number; label: string; state: StopState; stay: boolean;
}) {
  const unit = size / PLATE.size;
  const left = x - size / 2;
  const top = y - size / 2;
  const edge = PLATE.edge * unit;
  const bottom = (stay ? PLATE.stayEdge : PLATE.edge) * unit;
  const halo = HALO * unit;
  const look = PLATE_LOOK[state];
  ctx.fillStyle = palette.light.surface0;
  ctx.fillRect(left - halo, top - halo, size + 2 * halo, size + 2 * halo);
  ctx.fillStyle = palette.light[look.edge];
  ctx.fillRect(left, top, size, size);
  ctx.fillStyle = palette.light[look.fill];
  ctx.fillRect(left + edge, top + edge, size - 2 * edge, size - edge - bottom);
  ctx.fillStyle = palette.light[look.text];
  ctx.font = LABEL_FONT(theme.text.body * unit);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x, top + edge + (size - edge - bottom) / 2 + unit);
}

const pixelRatio = () => Math.max(2, Math.ceil(window.devicePixelRatio || 1));

function image(size: number, draw: (ctx: CanvasRenderingContext2D) => void): ImageData {
  const ratio = pixelRatio();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size * ratio;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(ratio, ratio);
  draw(ctx);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

const plateName = (p: PlateProps) => `route-pin-${p.state}-${p.kind}-${plateLabel(p)}`;
const plateImage = (p: PlateProps) => image(SIZE, (ctx) => drawPlate(ctx, { x: SIZE / 2, y: SIZE / 2, label: plateLabel(p), state: p.state, stay: p.kind === "stay" }));

/** Names each point's image in a `pin` property and registers the images the
 * map does not have yet. Call it before handing the points to the source. */
export function withPinImages(map: MlMap, points: GeoJSON.FeatureCollection): GeoJSON.FeatureCollection {
  return {
    ...points,
    features: points.features.map((f) => {
      const props = f.properties as PlateProps;
      const pin = plateName(props);
      if (!map.hasImage(pin)) map.addImage(pin, plateImage(props), { pixelRatio: pixelRatio() });
      return { ...f, properties: { ...props, pin } };
    }),
  };
}

export function addHighlightImage(map: MlMap) {
  if (map.hasImage("route-pin-highlight")) return;
  const { size, halo, width } = RING;
  map.addImage("route-pin-highlight", image(size, (ctx) => {
    ctx.fillStyle = palette.light.surface0;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = palette.light.ink;
    ctx.fillRect(halo, halo, size - 2 * halo, size - 2 * halo);
    ctx.clearRect(halo + width, halo + width, size - 2 * (halo + width), size - 2 * (halo + width));
  }), { pixelRatio: pixelRatio() });
}

/** Canvas text does not wait for a web font: plates drawn before it arrived
 * carry the fallback. `onReady` runs once the plates' font is there. */
export function whenPlateFontLoads(onReady: () => void) {
  void document.fonts?.load(LABEL_FONT(theme.text.body)).then(onReady, () => {});
}

/** Draws the images of these points again, in place. */
export function redrawPinImages(map: MlMap, points: GeoJSON.FeatureCollection) {
  for (const f of points.features) {
    const props = f.properties as PlateProps;
    const pin = plateName(props);
    if (map.hasImage(pin)) map.updateImage(pin, plateImage(props));
  }
  map.triggerRepaint(); // an idle map would keep showing the old ones
}
