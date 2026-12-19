import type { ComponentType } from "react";
import AboutSection from "./AboutSection";
import ApiTokensSection from "./ApiTokensSection";
import BackupSection from "./BackupSection";
import CategoriesSection from "./CategoriesSection";
import FeaturesSection from "./FeaturesSection";
import ImportExportSection from "./ImportExportSection";
import MapSection from "./MapSection";
import PlaceSearchSection from "./PlaceSearchSection";
import PreferencesSection from "./PreferencesSection";
import TagsSection from "./TagsSection";
import TeamsSection from "./TeamsSection";
import UsersSection from "./UsersSection";

export type SectionKey =
  | "preferences" | "apitokens"
  | "teams" | "categories" | "tags" | "importexport"
  | "users" | "placesearch" | "map" | "features" | "backup"
  | "about";

export interface SectionDef {
  key: SectionKey;
  label: string;
  adminOnly: boolean;
  Component: ComponentType;
}

export interface SectionGroup {
  label: string | null;
  sections: SectionDef[];
}

/** Grouped by who a change affects: only you, everyone's places, or the whole
 * instance. Tags are shared but admin-only, as renaming one changes the places
 * of others too. */
const GROUPS: SectionGroup[] = [
  { label: "You", sections: [
    { key: "preferences", label: "Preferences", adminOnly: false, Component: PreferencesSection },
    { key: "apitokens", label: "API access", adminOnly: false, Component: ApiTokensSection },
  ] },
  { label: "Shared", sections: [
    { key: "teams", label: "Teams", adminOnly: false, Component: TeamsSection },
    { key: "categories", label: "Categories", adminOnly: false, Component: CategoriesSection },
    { key: "tags", label: "Tags", adminOnly: true, Component: TagsSection },
    { key: "importexport", label: "Import & export", adminOnly: false, Component: ImportExportSection },
  ] },
  { label: "Administration", sections: [
    { key: "users", label: "Users", adminOnly: true, Component: UsersSection },
    { key: "placesearch", label: "Place search", adminOnly: true, Component: PlaceSearchSection },
    { key: "map", label: "Map", adminOnly: true, Component: MapSection },
    { key: "features", label: "Features & security", adminOnly: true, Component: FeaturesSection },
    { key: "backup", label: "Backup & restore", adminOnly: true, Component: BackupSection },
  ] },
  { label: null, sections: [
    { key: "about", label: "About", adminOnly: false, Component: AboutSection },
  ] },
];

/** The groups with the sections this user may see. */
export function groupsFor(isAdmin: boolean): SectionGroup[] {
  return GROUPS
    .map((g) => ({ ...g, sections: g.sections.filter((s) => isAdmin || !s.adminOnly) }))
    .filter((g) => g.sections.length > 0);
}
