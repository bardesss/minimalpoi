import { useEffect, useRef } from "react";
// maplibre-gl 6 dropped the default export; the namespace import replaces it.
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MlMap, MapGeoJSONFeature } from "maplibre-gl";
import type { Category, MapSettings, Poi, RouteLeg, RouteNode, RouteNodeKind } from "../../types/api";
import { useIsDark } from "../../lib/schemePref";
import { MAP_FONT, mapStyleKey, resolveMapStyle } from "../../map/style";
import { routeLine } from "../../map/routeLine";
import { toFeatureCollection } from "../../map/featureCollection";
import { categoryColorExpression } from "../../map/colorExpression";
import { DAY_COLOR_EXPRESSION } from "../../map/dayColor";
import { ROUTE_PIN_LAYER, addHighlightImage, highlightLayer, redrawPinImages, whenPlateFontLoads, withPinImages } from "../../map/routePins";
import { routeSignature } from "../../lib/routeSignature";
import { useIsMobile } from "../../lib/useMediaQuery";
import { buildPoiMiniCard } from "../PoiMiniCard";
import { palette, theme } from "../../theme";
import type { StopState } from "../../lib/stopState";
import { useApplyMapInsets } from "../../map/useMapInsets";

// Stable default so the redraw effect's deps don't churn when the caller omits
// the prop (a fresh `new Map()` literal would be a new identity every render).
const EMPTY_DAY_INDEX = new Map<number, number>();

function fitToNodes(map: MlMap, nodes: RouteNode[]) {
  if (nodes.length === 0) return;
  let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
  for (const n of nodes) {
    minLng = Math.min(minLng, n.lng);
    minLat = Math.min(minLat, n.lat);
    maxLng = Math.max(maxLng, n.lng);
    maxLat = Math.max(maxLat, n.lat);
  }
  if (nodes.length === 1) {
    map.easeTo({ center: [nodes[0].lng, nodes[0].lat], zoom: Math.max(map.getZoom(), 11) });
  } else {
    map.fitBounds([[minLng, minLat], [maxLng, maxLat]], { padding: 80, maxZoom: 13, duration: 500 });
  }
}

// Nearby saved POIs: small category-colored dots, clustered at low zoom. Added
// BEFORE the route layers so the numbered route markers always sit on top.
function addPoiLayers(map: MlMap, color: ReturnType<typeof categoryColorExpression>) {
  map.addLayer({
    id: "route-poi-clusters",
    type: "circle",
    source: "route-pois",
    filter: ["has", "point_count"],
    paint: {
      "circle-color": palette.light.surface0,
      "circle-stroke-color": palette.light.ink,
      "circle-stroke-width": 1.5,
      "circle-radius": ["step", ["get", "point_count"], 14, 10, 18, 50, 24],
    },
  });
  map.addLayer({
    id: "route-poi-cluster-count",
    type: "symbol",
    source: "route-pois",
    filter: ["has", "point_count"],
    layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": MAP_FONT, "text-size": 12 },
    paint: { "text-color": palette.light.ink },
  });
  map.addLayer({
    id: "route-poi-unclustered",
    type: "circle",
    source: "route-pois",
    filter: ["!", ["has", "point_count"]],
    paint: { "circle-color": color as never, "circle-radius": 6, "circle-stroke-color": palette.light.surface0, "circle-stroke-width": 1.5 },
  });
}

function addRouteLayers(map: MlMap) {
  // Light on both sides of the line, so its colour holds on a dark basemap.
  map.addLayer({
    id: "route-line-casing",
    type: "line",
    source: "route-line",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": palette.light.surface0, "line-width": 7 },
  });
  map.addLayer({
    id: "route-line",
    type: "line",
    source: "route-line",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["case", ["get", "passed"], palette.light.live, DAY_COLOR_EXPRESSION as never],
      "line-width": 4,
    },
  });
  // Each hop's distance/time, drawn along the segment it belongs to — the same
  // number the itinerary's LegRow shows, where you're actually looking. Added
  // before the point layers so a numbered pin always wins the overlap.
  //
  // A white halo rather than Google's filled pill: a pill needs an SDF sprite to
  // back `text-background`, and a halo reads cleanly over every basemap for free.
  map.addLayer({
    id: "route-leg-labels",
    type: "symbol",
    source: "route-line",
    filter: ["has", "label"],
    layout: {
      "symbol-placement": "line-center",
      "text-field": ["get", "label"],
      "text-font": MAP_FONT,
      "text-size": 11,
      "text-padding": 6,
      // Cull on collision instead of overlapping: on a dense multi-day route the
      // labels that survive are the ones with room, which stays readable.
      // Overlapping them turns the line into noise.
      "text-allow-overlap": false,
    },
    paint: {
      // Not the green of the travelled line: that is too light for text.
      "text-color": ["case", ["get", "passed"], palette.light.inkSoft, DAY_COLOR_EXPRESSION as never],
      "text-halo-color": palette.light.surface0,
      // Wide enough to lift the figures off the line they sit on.
      "text-halo-width": 2.5,
    },
  });
  map.addLayer(ROUTE_PIN_LAYER);
}

// The pin drawn on top at a point. MapLibre draws pins in route order across
// tiles, but lists the hits tile by tile, so the first one can be a lower pin.
function topPin(hits: MapGeoJSONFeature[] = []) {
  return [...hits].sort((a, b) => b.properties.order - a.properties.order)[0];
}

export default function RouteMap({ nodes, legs, pois, categories, settings, canAdd, onAddNode, addNote, passedNodeIds, states, highlightNodeId, poiById, onOpenPoi, dayIndexByNode = EMPTY_DAY_INDEX, focusNodes = null, focusTick = 0 }: {
  nodes: RouteNode[];
  legs: RouteLeg[];
  pois: Poi[];
  categories: Category[];
  settings: MapSettings;
  canAdd: boolean;
  onAddNode: (poiId: number, kind: RouteNodeKind) => void;
  /** Which day a place would go into, for the add buttons on its card. */
  addNote?: (poi: Poi) => string | undefined;
  /** Stops of the days behind us: the line into them is drawn as travelled. */
  passedNodeIds: Set<number>;
  /** What each stop's plate looks like, as in the itinerary. */
  states: Map<number, StopState>;
  highlightNodeId: number | null;
  poiById: Record<number, Poi>;
  onOpenPoi: (poiId: number) => void;
  dayIndexByNode?: Map<number, number>;
  /** The nodes the camera should frame instead of the whole route — the day
   * chosen in the day tabs, plus the previous day's last node so the drive into
   * it is in frame. `null` (the default, and what the public share view passes)
   * means the whole route, exactly as before. */
  focusNodes?: RouteNode[] | null;
  /** Rises on every click in the day strip. A click frames the day even when it
   * is already the chosen one, since the user may have moved the map since. */
  focusTick?: number;
}) {
  const isMobile = useIsMobile();
  const dark = useIsDark();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MlMap | null>(null);
  // Only re-fit the camera when the pins actually move — not on every refetch or
  // a teammate's live-sync edit, which yield new array identities with the same
  // coordinates (the camera-hijack fix).
  const lastFitSigRef = useRef<string>("");
  // Latest values for the once-only load handler's closure (queries resolve
  // asynchronously and may land before or after "load").
  const nodesRef = useRef(nodes);
  const legsRef = useRef(legs);
  const poisRef = useRef(pois);
  const categoriesRef = useRef(categories);
  const canAddRef = useRef(canAdd);
  const onAddNodeRef = useRef(onAddNode);
  const addNoteRef = useRef(addNote);
  const passedRef = useRef(passedNodeIds);
  const statesRef = useRef(states);
  const highlightRef = useRef(highlightNodeId);
  const isMobileRef = useRef(isMobile);
  const poiByIdRef = useRef(poiById);
  const onOpenPoiRef = useRef(onOpenPoi);
  const dayIndexByNodeRef = useRef(dayIndexByNode);
  const focusNodesRef = useRef(focusNodes);
  const focusTickRef = useRef(focusTick);
  const lastFitTickRef = useRef(focusTick);
  // The itinerary-hover mini card (Task 4): a single reused popup instance,
  // shown/hidden as highlightNodeId changes.
  const hoverCardRef = useRef<maplibregl.Popup | null>(null);
  // The currently-open PINNED card (nearby dot or on-route pin click), if any.
  // A ref (not a plain closure variable) because both the once-only init
  // effect's click/hover handlers AND the separate highlightNodeId effect
  // need to read/suppress against it — only one card (pinned or transient) is
  // ever shown at a time. Nulled by each pinned popup's own "close" listener,
  // so it self-clears whether dismissed via the card's × button, a map click
  // (MapLibre's default closeOnClick), or closeOpenCards().
  const openPopupRef = useRef<maplibregl.Popup | null>(null);
  nodesRef.current = nodes;
  legsRef.current = legs;
  poisRef.current = pois;
  categoriesRef.current = categories;
  canAddRef.current = canAdd;
  onAddNodeRef.current = onAddNode;
  addNoteRef.current = addNote;
  passedRef.current = passedNodeIds;
  statesRef.current = states;
  highlightRef.current = highlightNodeId;
  isMobileRef.current = isMobile;
  poiByIdRef.current = poiById;
  onOpenPoiRef.current = onOpenPoi;
  dayIndexByNodeRef.current = dayIndexByNode;
  focusNodesRef.current = focusNodes;
  focusTickRef.current = focusTick;

  // Plain category color for a POI (the mini card applies its own tint).
  const categoryColorFor = (poi: Poi) =>
    categoriesRef.current.find((c) => c.id === poi.category_id)?.color ?? theme.color.inkMuted;

  const drawnRoute = () => routeLine(nodesRef.current, legsRef.current, passedRef.current, dayIndexByNodeRef.current, statesRef.current);

  // Our sources and layers, from the latest props. Runs on load and again after
  // a basemap change, since setStyle drops them. Both can run on one style when
  // the basemap changes before load, or twice in a row, so later calls do nothing.
  const addRouteContent = (map: MlMap) => {
    if (map.getSource("route-pois")) return;
    map.addSource("route-pois", {
      type: "geojson",
      data: toFeatureCollection(poisRef.current),
      cluster: true,
      clusterMaxZoom: 13,
      clusterRadius: 50,
    });
    addPoiLayers(map, categoryColorExpression(categoriesRef.current));

    const { line, points } = drawnRoute();
    map.addSource("route-line", { type: "geojson", data: line });
    map.addSource("route-points", { type: "geojson", data: withPinImages(map, points) });
    addRouteLayers(map);
    addHighlightImage(map);
    map.addLayer(highlightLayer(highlightRef.current ?? -1));
  };

  // Frames the chosen day, or the whole route, when its stops moved or the day
  // was clicked. A tick that drops to 0 is the page switching routes, not a click.
  const frameRoute = (map: MlMap) => {
    const target = focusNodesRef.current ?? nodesRef.current;
    const sig = routeSignature(target);
    const clicked = focusTickRef.current > lastFitTickRef.current;
    lastFitTickRef.current = focusTickRef.current;
    if (!clicked && sig === lastFitSigRef.current) return;
    fitToNodes(map, target);
    lastFitSigRef.current = sig;
  };

  // Init once.
  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: resolveMapStyle(settings, dark),
      center: [settings.default_map_center_lng, settings.default_map_center_lat],
      zoom: settings.default_map_zoom,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(
      new maplibregl.GeolocateControl({
        trackUserLocation: true,
        positionOptions: { enableHighAccuracy: true },
      }),
      "top-right",
    );

    map.on("load", () => {
      addRouteContent(map);
      frameRoute(map);
      whenPlateFontLoads(() => {
        if (mapRef.current === map) redrawPinImages(map, drawnRoute().points);
      });
    });

    map.on("click", "route-poi-clusters", (e) => {
      const f = e.features?.[0];
      const clusterId = f?.properties?.cluster_id;
      const src = map.getSource("route-pois") as GeoJSONSource | undefined;
      if (clusterId == null || !src) return;
      void src.getClusterExpansionZoom(clusterId).then((zoom) => {
        const geom = f!.geometry as unknown as { coordinates: [number, number] };
        map.easeTo({ center: geom.coordinates, zoom });
      });
    });

    // At most one pinned mini card open at a time — clicking a new dot/pin
    // closes whatever was open before (and any transient hover card).
    const closeOpenCards = () => {
      openPopupRef.current?.remove();
      openPopupRef.current = null;
      routePointHoverPopup.remove();
      hoverCardRef.current?.remove();
    };

    map.on("click", "route-poi-unclustered", (e) => {
      const f = e.features?.[0];
      if (!f) return;
      const id = Number((f.properties as { id: number }).id);
      const poi = poisRef.current.find((p) => p.id === id);
      if (!poi) return;
      closeOpenCards();
      const el = buildPoiMiniCard({
        poi, color: categoryColorFor(poi), pinned: true,
        onOpen: () => { onOpenPoiRef.current(poi.id); popup.remove(); },
        onClose: () => popup.remove(),
        onAdd: canAddRef.current ? (kind) => { onAddNodeRef.current(poi.id, kind); popup.remove(); } : undefined,
        addNote: addNoteRef.current?.(poi),
        bigTap: isMobileRef.current,
      });
      const popup = new maplibregl.Popup({ closeButton: false, offset: 12, maxWidth: "220px" })
        .setLngLat([poi.lng, poi.lat])
        .setDOMContent(el)
        .addTo(map);
      // Self-clears the ref on ANY dismissal path (× button, closeOpenCards(),
      // or MapLibre's own closeOnClick) so hover suppression below can't stick.
      popup.on("close", () => { if (openPopupRef.current === popup) openPopupRef.current = null; });
      openPopupRef.current = popup;
    });

    // On-route pins: click opens a pinned card (Open only — it's already on the
    // route); hover shows a transient preview, mirroring MapView's pattern.
    const routePointHoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, focusAfterOpen: false, offset: 12, maxWidth: "220px" });

    map.on("click", "route-points", (e) => {
      const f = topPin(e.features);
      if (!f) return;
      const id = Number((f.properties as { id: number }).id);
      const node = nodesRef.current.find((n) => n.id === id);
      if (!node) return;
      closeOpenCards();
      const poi = node.poi_id != null ? poiByIdRef.current[node.poi_id] : undefined;
      const el = poi
        ? buildPoiMiniCard({
            poi, color: categoryColorFor(poi), pinned: true,
            onOpen: () => { onOpenPoiRef.current(poi.id); popup.remove(); },
            onClose: () => popup.remove(),
            bigTap: isMobileRef.current,
          })
        : buildPoiMiniCard({
            poi: { name: node.name, image_url: null, website: null } as unknown as Poi,
            color: theme.color.inkMuted,
            pinned: true,
            onClose: () => popup.remove(),
            bigTap: isMobileRef.current,
          });
      const popup = new maplibregl.Popup({ closeButton: false, offset: 12, maxWidth: "220px" })
        .setLngLat([node.lng, node.lat])
        .setDOMContent(el)
        .addTo(map);
      popup.on("close", () => { if (openPopupRef.current === popup) openPopupRef.current = null; });
      openPopupRef.current = popup;
    });

    // Transient hover preview — suppressed while a pinned card is open so the
    // two never show at once.
    map.on("mousemove", "route-points", (e) => {
      if (openPopupRef.current) return;
      const f = topPin(e.features);
      if (!f) return;
      const id = Number((f.properties as { id: number }).id);
      const node = nodesRef.current.find((n) => n.id === id);
      if (!node) return;
      const poi = node.poi_id != null ? poiByIdRef.current[node.poi_id] : undefined;
      const card = poi
        ? buildPoiMiniCard({ poi, color: categoryColorFor(poi), pinned: false })
        : buildPoiMiniCard({ poi: { name: node.name, image_url: null, website: null } as unknown as Poi, color: theme.color.inkMuted, pinned: false });
      routePointHoverPopup.setLngLat([node.lng, node.lat]).setDOMContent(card).addTo(map);
    });
    map.on("mouseleave", "route-points", () => { routePointHoverPopup.remove(); });

    for (const layer of ["route-poi-unclustered", "route-poi-clusters", "route-points"]) {
      map.on("mouseenter", layer, () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; });
    }

    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Centre the camera on the part of the map not covered by the sheet/panel.
  useApplyMapInsets(mapRef);

  // Redraw the route when the node chain or leg geometry changes. The line/points
  // always redraw; the camera only re-fits when the pins it frames actually move.
  //
  // The camera fits `focusNodes ?? nodes` — the day chosen in the day tabs, or
  // the whole route when there is none. Both targets go through the same
  // signature guard, which is what keeps the two from fighting: a refetch or a
  // teammate's live-sync edit still can't hijack the camera, and a node change
  // while a day is focused re-fits to that day rather than yanking back out to
  // the whole route.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const lineSrc = map.getSource("route-line") as GeoJSONSource | undefined;
    const pointSrc = map.getSource("route-points") as GeoJSONSource | undefined;
    if (!lineSrc || !pointSrc) return;
    const { line, points } = routeLine(nodes, legs, passedNodeIds, dayIndexByNode, states);
    lineSrc.setData(line);
    pointSrc.setData(withPinImages(map, points));
    frameRoute(map);
  }, [nodes, legs, passedNodeIds, dayIndexByNode, states, focusNodes, focusTick]);

  // Swap the basemap when the tile URL, the raster attribution or the scheme changes.
  const styleKey = mapStyleKey(settings, dark);
  const lastStyleKeyRef = useRef(styleKey);
  useEffect(() => {
    if (lastStyleKeyRef.current === styleKey) return;
    lastStyleKeyRef.current = styleKey;
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(resolveMapStyle(settings, dark), { diff: false });
    map.once("style.load", () => {
      addRouteContent(map);
      frameRoute(map); // for a day clicked in the meantime
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleKey]);

  // Update the nearby-POI dots when the filtered set changes.
  useEffect(() => {
    const map = mapRef.current;
    const src = map?.getSource("route-pois") as GeoJSONSource | undefined;
    if (src) src.setData(toFeatureCollection(pois));
  }, [pois]);

  // Recolor the dots if categories change.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer("route-poi-unclustered")) return;
    map.setPaintProperty("route-poi-unclustered", "circle-color", categoryColorExpression(categories) as never);
  }, [categories]);

  // Highlight the hovered/focused itinerary row's point on the map, and show a
  // transient mini card on it (desktop hover/focus preview).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer("route-point-highlight")) return;
    map.setFilter("route-point-highlight", ["==", ["get", "id"], highlightNodeId ?? -1]);

    if (highlightNodeId == null) {
      hoverCardRef.current?.remove();
      return;
    }
    if (openPopupRef.current) {
      // A pinned card is already open — suppress the transient hover card so
      // only one card is ever visible at a time.
      hoverCardRef.current?.remove();
      return;
    }
    const node = nodesRef.current.find((n) => n.id === highlightNodeId);
    if (!node) {
      hoverCardRef.current?.remove();
      return;
    }
    const poi = node.poi_id != null ? poiByIdRef.current[node.poi_id] : undefined;
    const card = poi
      ? buildPoiMiniCard({ poi, color: categoryColorFor(poi), pinned: false })
      : buildPoiMiniCard({ poi: { name: node.name, image_url: null, website: null } as unknown as Poi, color: theme.color.inkMuted, pinned: false });
    if (!hoverCardRef.current) {
      hoverCardRef.current = new maplibregl.Popup({ closeButton: false, closeOnClick: false, focusAfterOpen: false, offset: 12, maxWidth: "220px" });
    }
    hoverCardRef.current.setLngLat([node.lng, node.lat]).setDOMContent(card).addTo(map);
  }, [highlightNodeId]);

  return <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />;
}
