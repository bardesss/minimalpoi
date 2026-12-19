import { useEffect, useRef, type MutableRefObject } from "react";
// maplibre-gl 6 dropped the default export; the namespace import replaces it.
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import type { Category, MapSettings, Poi } from "../types/api";
import { categoryColorExpression } from "../map/colorExpression";
import { toFeatureCollection } from "../map/featureCollection";
import { useIsDark } from "../lib/schemePref";
import { MAP_FONT, isDarkMap, mapStyleKey, resolveMapStyle } from "../map/style";
import { buildPoiMiniCard } from "./PoiMiniCard";
import { palette, theme } from "../theme";
import { useApplyMapInsets } from "../map/useMapInsets";

interface Props {
  pois: Poi[];
  categories: Category[];
  settings: MapSettings;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onMapClick: (lng: number, lat: number) => void;
  addMode: boolean;
  visitedPoiIds: Set<number>;
  mapRef: MutableRefObject<MlMap | null>;
  /** Fires after the user finishes panning/zooming — used to re-sort the list by distance. */
  onMoveEnd?: (center: { lng: number; lat: number }) => void;
  /** Fires when the GeolocateControl gets a location fix — seeds the distance sort from the user's real position. */
  onUserLocate?: (center: { lng: number; lat: number }) => void;
  /** Pin to ring while its list card is hovered/focused. */
  highlightId?: number | null;
  /** Draggable pin shown while adding/editing a place; null hides it. */
  draftPin?: { lng: number; lat: number } | null;
  /** Fires with the new coordinates when the draft pin is dragged. */
  onDraftPinMove?: (c: { lng: number; lat: number }) => void;
}

const DRAFT_PIN_LABEL = "Place location (drag to move)";

const VISITED_RING_COLOR = palette.light.ink;

/** The pins are drawn on the canvas, so the keyboard cannot reach them. The list
 * has the same places, and opens them. */
function addPoiLayers(map: MlMap, color: ReturnType<typeof categoryColorExpression>, selectedId: number | null, highlightId: number | null, ringColor: string) {
  map.addLayer({
    id: "clusters",
    type: "circle",
    source: "pois",
    filter: ["has", "point_count"],
    paint: {
      "circle-color": palette.light.surface0,
      "circle-stroke-color": palette.light.ink,
      "circle-stroke-width": 1.5,
      "circle-radius": ["step", ["get", "point_count"], 16, 10, 20, 50, 26],
    },
  });
  map.addLayer({
    id: "cluster-count",
    type: "symbol",
    source: "pois",
    filter: ["has", "point_count"],
    layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": MAP_FONT, "text-size": 13 },
    paint: { "text-color": palette.light.ink },
  });
  // Visited halo: a larger filled circle drawn behind the dot, so visited
  // places read as a colored ring at a glance.
  map.addLayer({
    id: "poi-visited",
    type: "circle",
    source: "pois",
    filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "visited"], true]],
    paint: { "circle-color": VISITED_RING_COLOR, "circle-radius": 11, "circle-stroke-color": palette.light.surface0, "circle-stroke-width": 1.5 },
  });
  map.addLayer({
    id: "unclustered",
    type: "circle",
    source: "pois",
    filter: ["!", ["has", "point_count"]],
    paint: { "circle-color": color as never, "circle-radius": 7, "circle-stroke-color": palette.light.surface0, "circle-stroke-width": 2 },
  });
  map.addLayer({
    id: "poi-hover",
    type: "circle",
    source: "pois",
    filter: ["==", ["get", "id"], highlightId ?? -1],
    paint: { "circle-color": "rgba(0,0,0,0)", "circle-radius": 13, "circle-stroke-color": ringColor, "circle-stroke-width": 3 },
  });
  map.addLayer({
    id: "poi-selected",
    type: "circle",
    source: "pois",
    filter: ["==", ["get", "id"], selectedId ?? -1],
    paint: { "circle-color": color as never, "circle-radius": 11, "circle-stroke-color": palette.light.surface0, "circle-stroke-width": 3 },
  });
}

/** Adds the clustered POI source and its layers. Safe to call again after a
 * style swap (which drops every custom source/layer); a no-op if already there. */
function addPoiSourceAndLayers(map: MlMap, pois: Poi[], visited: Set<number>, categories: Category[], selectedId: number | null, highlightId: number | null, ringColor: string) {
  if (map.getSource("pois")) return;
  map.addSource("pois", {
    type: "geojson",
    data: toFeatureCollection(pois, visited),
    cluster: true,
    clusterMaxZoom: 13,
    clusterRadius: 50,
  });
  addPoiLayers(map, categoryColorExpression(categories), selectedId, highlightId, ringColor);
}

export default function MapView({ pois, categories, settings, selectedId, onSelect, onMapClick, addMode, visitedPoiIds, mapRef, onMoveEnd, onUserLocate, highlightId = null, draftPin = null, onDraftPinMove }: Props) {
  const dark = useIsDark();
  // What has no light edge of its own needs another colour on the dark basemap.
  const darkMap = isDarkMap(settings, dark);
  const ringColorRef = useRef("");
  ringColorRef.current = darkMap ? palette.dark.ink : palette.light.ink;
  const pinColor = darkMap ? palette.dark.inkMuted : palette.light.ink;
  const pinColorRef = useRef(pinColor);
  const containerRef = useRef<HTMLDivElement | null>(null);
  // Keep latest callbacks/flags in refs so the load handler closure stays current.
  const onSelectRef = useRef(onSelect);
  const onMapClickRef = useRef(onMapClick);
  const addModeRef = useRef(addMode);
  const visitedRef = useRef(visitedPoiIds);
  const onMoveEndRef = useRef(onMoveEnd);
  const onUserLocateRef = useRef(onUserLocate);
  const onDraftPinMoveRef = useRef(onDraftPinMove);
  const draftMarkerRef = useRef<InstanceType<typeof maplibregl.Marker> | null>(null);
  // pois/categories/selectedId arrive asynchronously (queries) and may land
  // before OR after the map's "load" event. The load handler must read their
  // latest values via refs — otherwise a source created after the data has
  // already arrived gets seeded with the stale initial (empty) values.
  const poisRef = useRef(pois);
  const categoriesRef = useRef(categories);
  const selectedIdRef = useRef(selectedId);
  const highlightIdRef = useRef(highlightId);
  onSelectRef.current = onSelect;
  onMapClickRef.current = onMapClick;
  addModeRef.current = addMode;
  visitedRef.current = visitedPoiIds;
  onMoveEndRef.current = onMoveEnd;
  onUserLocateRef.current = onUserLocate;
  onDraftPinMoveRef.current = onDraftPinMove;
  poisRef.current = pois;
  categoriesRef.current = categories;
  selectedIdRef.current = selectedId;
  highlightIdRef.current = highlightId;

  // Init once.
  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: resolveMapStyle(settings, dark),
      center: [settings.default_map_center_lng, settings.default_map_center_lat],
      zoom: settings.default_map_zoom,
      // attributionControl defaults to showing; the option takes
      // false | AttributionControlOptions (not true), so we omit it here.
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const geolocate = new maplibregl.GeolocateControl({
      trackUserLocation: true,
      positionOptions: { enableHighAccuracy: true },
    });
    map.addControl(geolocate, "top-right");
    // maplibre-gl 6 delivers a GeolocatePositionEvent (not the raw
    // GeolocationPosition); `coords` is unchanged, and the event map infers it.
    geolocate.on("geolocate", (e) => {
      onUserLocateRef.current?.({ lng: e.coords.longitude, lat: e.coords.latitude });
    });

    map.on("load", () => {
      addPoiSourceAndLayers(map, poisRef.current, visitedRef.current, categoriesRef.current, selectedIdRef.current, highlightIdRef.current, ringColorRef.current);
    });

    // Which marker's hover mini-card is currently shown, so we rebuild the DOM
    // card only when the pointer moves onto a *different* marker — not on every
    // pointer move over the same one.
    let hoveredId: number | null = null;

    map.on("click", "unclustered", (e) => {
      const f = e.features?.[0];
      // While a place's pin is being placed, a marker click must not change
      // the selection underneath the open form; the general map click below
      // still moves the pin.
      if (f && !addModeRef.current) onSelectRef.current(Number((f.properties as { id: number }).id));
      hoveredId = null;
      hoverPopup.remove();
    });
    map.on("click", "clusters", (e) => {
      const f = e.features?.[0];
      const clusterId = f?.properties?.cluster_id;
      const src = map.getSource("pois") as GeoJSONSource | undefined;
      if (clusterId == null || !src) return;
      void src.getClusterExpansionZoom(clusterId).then((zoom) => {
        const geom = f!.geometry as unknown as { coordinates: [number, number] };
        map.easeTo({ center: geom.coordinates, zoom });
      });
    });
    map.on("click", (e) => {
      if (addModeRef.current) onMapClickRef.current(e.lngLat.lng, e.lngLat.lat);
    });
    map.on("moveend", () => {
      const c = map.getCenter();
      onMoveEndRef.current?.({ lng: c.lng, lat: c.lat });
    });

    // Hover affordance: pointer cursor on markers/clusters, plus a mini info card
    // (thumbnail, name, website) on individual markers so you get a preview
    // without clicking. buildPoiMiniCard sets user strings via textContent /
    // safe helpers (never innerHTML), so this stays safe from injection.
    const catColor = (id: number | null) => categoriesRef.current.find((c) => c.id === id)?.color ?? theme.color.inkMuted;
    const hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, focusAfterOpen: false, offset: 12, maxWidth: "220px" });
    for (const layer of ["unclustered", "clusters"]) {
      map.on("mouseenter", layer, () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; });
    }
    map.on("mousemove", "unclustered", (e) => {
      const f = e.features?.[0];
      if (!f) return;
      const id = Number((f.properties as { id: number }).id);
      if (id === hoveredId) return; // card for this marker is already shown
      const poi = poisRef.current.find((p) => p.id === id);
      if (!poi) return;
      hoveredId = id;
      const card = buildPoiMiniCard({ poi, color: catColor(poi.category_id), pinned: false });
      hoverPopup.setLngLat([poi.lng, poi.lat]).setDOMContent(card).addTo(map);
    });
    map.on("mouseleave", "unclustered", () => { hoveredId = null; hoverPopup.remove(); });

    // The map lives in a flex sibling of the 480px→0 collapsing sidebar; when
    // that animates, the container resizes and MapLibre must repaint to fill it.
    // The reference uses the same ResizeObserver approach.
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draggable pin shown while adding/editing a place. Runs after the init
  // effect above, which is when `mapRef.current` first becomes available.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!draftPin) {
      draftMarkerRef.current?.remove();
      draftMarkerRef.current = null;
      return;
    }
    if (pinColorRef.current !== pinColor) {
      // A marker keeps the colour it was made with.
      pinColorRef.current = pinColor;
      draftMarkerRef.current?.remove();
      draftMarkerRef.current = null;
    }
    if (!draftMarkerRef.current) {
      const marker = new maplibregl.Marker({ draggable: true, color: pinColor });
      marker.setLngLat([draftPin.lng, draftPin.lat]).addTo(map);
      marker.getElement().setAttribute("aria-label", DRAFT_PIN_LABEL);
      marker.on("dragend", () => {
        const { lng, lat } = marker.getLngLat();
        onDraftPinMoveRef.current?.({ lng, lat });
      });
      draftMarkerRef.current = marker;
    } else {
      draftMarkerRef.current.setLngLat([draftPin.lng, draftPin.lat]);
    }
    // Keyed on the coordinates (not the `draftPin` object) so a new object
    // with the same lng/lat doesn't move the marker unnecessarily.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftPin?.lng, draftPin?.lat, pinColor, mapRef]);

  // Remove the draft marker on unmount.
  useEffect(() => {
    return () => {
      draftMarkerRef.current?.remove();
      draftMarkerRef.current = null;
    };
  }, []);

  // Centre the camera on the part of the map not covered by the sheet/panel.
  useApplyMapInsets(mapRef);

  // Update source data when filtered pois or my-visited set change.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("pois") as GeoJSONSource | undefined;
    if (src) src.setData(toFeatureCollection(pois, visitedPoiIds));
  }, [pois, visitedPoiIds, mapRef]);

  // Recolour the pins when categories change after the layers were added
  // (e.g. a category colour edit). Skips the first run: the load handler
  // already paints with the current categories.
  const lastCategoriesRef = useRef(categories);
  useEffect(() => {
    if (lastCategoriesRef.current === categories) return;
    lastCategoriesRef.current = categories;
    const map = mapRef.current;
    if (!map) return;
    const color = categoryColorExpression(categories);
    for (const id of ["unclustered", "poi-selected"]) {
      if (map.getLayer(id)) map.setPaintProperty(id, "circle-color", color as never);
    }
  }, [categories, mapRef]);

  // Swap the basemap when the tile URL, the raster attribution or the scheme changes. setStyle drops our
  // source and layers, so re-add them once the new style has loaded.
  const styleKey = mapStyleKey(settings, dark);
  const lastStyleKeyRef = useRef(styleKey);
  useEffect(() => {
    if (lastStyleKeyRef.current === styleKey) return;
    lastStyleKeyRef.current = styleKey;
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(resolveMapStyle(settings, dark), { diff: false });
    map.once("style.load", () => {
      addPoiSourceAndLayers(map, poisRef.current, visitedRef.current, categoriesRef.current, selectedIdRef.current, highlightIdRef.current, ringColorRef.current);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleKey, mapRef]);

  // Update selection ring.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer("poi-selected")) return;
    map.setFilter("poi-selected", ["==", ["get", "id"], selectedId ?? -1]);
  }, [selectedId, mapRef]);

  // Ring the pin whose list card is hovered/focused.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer("poi-hover")) return;
    map.setFilter("poi-hover", ["==", ["get", "id"], highlightId ?? -1]);
  }, [highlightId, mapRef]);

  return <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />;
}
