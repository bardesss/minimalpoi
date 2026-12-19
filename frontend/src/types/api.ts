export type Role = "admin" | "member";

export interface UserRead {
  id: number;
  username: string;
  role: Role;
  preferred_team_id: number | null;
  disabled: boolean;
  created_at: string;
}

export interface SetupStatus {
  needs_setup: boolean;
}

export interface Category {
  id: number;
  name: string;
  color: string;
  icon: string | null;
  created_by: number;
}

export interface Poi {
  id: number;
  name: string;
  address: string | null;
  city: string | null;
  country_code: string | null;
  lat: number;
  lng: number;
  category_id: number | null;
  tags: string[];
  notes: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  image_url: string | null;
  source_url: string | null;
  created_by: number;
  created_at: string;
  updated_at: string;
  avg_rating: number | null;
  rating_count: number;
}

export type VisitedFilter = "any" | "visited" | "not";

export interface PoiFilter {
  search: string;
  categoryIds: number[];
  visited: VisitedFilter; // visited-by-me
}

export interface MapSettings {
  map_tile_url: string;
  /** Credit for raster tiles, as plain text. Empty means OpenStreetMap. */
  map_tile_attribution: string | null;
  default_map_center_lat: number;
  default_map_center_lng: number;
  default_map_zoom: number;
  routes_enabled: boolean;
  weather_enabled: boolean;
}

export interface PoiCreate {
  name: string;
  lat: number;
  lng: number;
  address?: string | null;
  city?: string | null;
  country_code?: string | null;
  category_id?: number | null;
  tags?: string[];
  notes?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  image_url?: string | null;
  source_url?: string | null;
}

export type PoiUpdate = Partial<PoiCreate>;

export interface DuplicateResult {
  duplicate_id: number | null;
}

export interface PlaceSearchResult {
  place_id: string;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  source?: "google" | "osm";
}

export interface PoiDraft {
  name: string | null;
  address: string | null;
  city: string | null;
  country_code: string | null;
  lat: number | null;
  lng: number | null;
  image_url: string | null;
  description: string | null;
  phone: string | null;
  website: string | null;
  source_url: string | null;
  field_sources: Record<string, string>;
}

export interface ImportRowError {
  row: number;
  reason: string;
}

export interface ImportResult {
  created: number;
  skipped: number;
  errors: ImportRowError[];
  created_ids: number[];
  /** Rows saved without their remote image (per-import fetch cap). */
  images_skipped?: number;
}

export interface Settings extends MapSettings {
  google_api_key_set: boolean;
  nominatim_url: string | null;
  cookie_secure: boolean;
}

export interface SettingsUpdate {
  google_api_key?: string | null;
  nominatim_url?: string | null;
  map_tile_url?: string;
  map_tile_attribution?: string | null;
  default_map_center_lat?: number;
  default_map_center_lng?: number;
  default_map_zoom?: number;
  cookie_secure?: boolean;
  routes_enabled?: boolean;
  weather_enabled?: boolean;
}

export interface TagInfo {
  tag: string;
  count: number;
}

export interface CategoryCreate {
  name: string;
  color?: string;
  icon?: string | null;
}

export type CategoryUpdate = Partial<CategoryCreate>;

export interface ApiTokenRead {
  id: number;
  name: string;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
}

export interface ApiTokenCreated extends ApiTokenRead {
  token: string;
}

export interface VersionInfo {
  current: string;
  latest: string | null;
  update_available: boolean;
}

export interface UserCreate {
  username: string;
  password: string;
  role: Role;
}

export interface UserUpdate {
  password?: string;
  role?: Role;
  disabled?: boolean;
}

export interface Team {
  id: number;
  name: string;
  created_by: number;
  member_ids: number[];
}

export interface TeamCreate {
  name: string;
  member_ids: number[];
}

export interface TeamCandidate {
  id: number;
  username: string;
}

export interface Visit {
  poi_id: number;
  user_id: number;
  team_id: number | null;
  rating: number | null;
  /** Set by the POI visits list; absent/null elsewhere. */
  username?: string | null;
}

export interface VisitUpsert {
  team_id?: number | null;
  rating?: number | null;
}

export interface Comment {
  id: number;
  poi_id: number;
  user_id: number;
  username: string;
  text: string;
  created_at: string;
}

export interface CommentCreate {
  text: string;
}

export type RouteNodeKind = "stay" | "stop";
export type RouteNodeRole = "start" | "end";
export type LegSource = "google" | "estimate";

export interface RouteSummary {
  id: number;
  name: string;
  start_date: string;
  end_date: string | null;
  scheduled_end_date: string;
  node_count: number;
  /** Stops and stays, without the start and end points. */
  stop_count: number;
  created_by: number;
  owner_username: string;
  team_id: number | null;
  team_name: string | null;
  round_trip: boolean;
}

export interface RouteNode {
  id: number;
  kind: RouteNodeKind;
  position: number;
  nights: number | null;
  notes: string | null;
  poi_id: number | null;
  name: string;
  lat: number;
  lng: number;
  arrive_date: string | null;
  depart_date: string | null;
  inbound_distance_m: number | null;
  inbound_duration_s: number | null;
  day_offset?: number | null;
  role: RouteNodeRole | null;
}

export interface RouteLeg {
  from_node_id: number;
  to_node_id: number;
  distance_m: number;
  duration_s: number;
  source: LegSource;
  geometry: string | null;
}

/** Without the summary's stop count: a detail has the nodes themselves. */
export interface RouteDetail extends Omit<RouteSummary, "stop_count"> {
  can_edit: boolean;
  nodes: RouteNode[];
  legs: RouteLeg[];
  attachments: RouteAttachment[];
  total_distance_m: number;
  total_duration_s: number;
  share?: ShareInfo | null;
}

export interface ShareInfo {
  token: string;
  url: string;
  expires_at: string | null;
  password_set: boolean;
}

export interface RouteAttachment {
  id: number;
  route_id: number;
  node_id: number | null;
  filename: string;
  content_type: string;
  size: number;
  uploaded_by: number;
  uploaded_at: string;
}

export interface RouteCreate { name: string; start_date: string; end_date?: string | null; team_id?: number | null; round_trip?: boolean; }
export interface RouteUpdate { name?: string; start_date?: string; end_date?: string | null; team_id?: number | null; round_trip?: boolean; }
export interface RouteNodeCreate {
  kind: RouteNodeKind;
  poi_id?: number | null;
  name?: string | null;
  lat?: number | null;
  lng?: number | null;
  nights?: number | null;
  notes?: string | null;
  position?: number | null;
  day_offset?: number | null;
  role?: RouteNodeRole | null;
}
export interface RouteNodeUpdate { nights?: number | null; notes?: string | null; position?: number | null; day_offset?: number | null; poi_id?: number | null; name?: string | null; lat?: number | null; lng?: number | null; }

/** One day's forecast, as the backend's Open-Meteo proxy returns it. */
export interface DayForecast {
  /** ISO date (YYYY-MM-DD), matching a day card's `dayKey`. */
  date: string;
  /** WMO weather code. See lib/weatherCode.ts for the icon/label mapping. */
  code: number;
  temp_max_c: number | null;
  temp_min_c: number | null;
  precip_mm: number | null;
  precip_prob: number | null;
}

export interface RouteWeather {
  /** Only the days a stay covers, inside the forecast horizon. Can be empty. */
  days: DayForecast[];
}
