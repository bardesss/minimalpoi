import type { MapSettings, RouteLeg, RouteNode } from "../types/api";

// Share-link viewers never receive a stop's notes or linked place id.
export type PublicRouteNode = Omit<RouteNode, "notes" | "poi_id">;
import { apiFetch } from "./client";

export interface PublicRouteView {
  name: string;
  start_date: string;
  end_date: string | null;
  round_trip: boolean;
  scheduled_end_date: string;
  node_count: number;
  nodes: PublicRouteNode[];
  legs: RouteLeg[];
  total_distance_m: number;
  total_duration_s: number;
  // The share payload carries neither toggle: routes are plainly enabled if a
  // share resolves, and the public view gets no weather at all.
  map: Omit<MapSettings, "routes_enabled" | "weather_enabled">;
}
export interface PublicRouteResponse { locked: boolean; route: PublicRouteView | null; }

export function getPublicRoute(token: string): Promise<PublicRouteResponse> {
  return apiFetch<PublicRouteResponse>(`/api/public/routes/${encodeURIComponent(token)}`);
}
export function unlockPublicRoute(token: string, password: string): Promise<PublicRouteResponse> {
  return apiFetch<PublicRouteResponse>(`/api/public/routes/${encodeURIComponent(token)}/unlock`, { method: "POST", body: JSON.stringify({ password }) });
}
