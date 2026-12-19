import { useEffect, type CSSProperties, type MouseEvent } from "react";
import { NavLink, useMatch } from "react-router-dom";
import { MapPin, Route } from "lucide-react";
import { moveFocus, REDRAW_MS } from "../lib/moveFocus";
import { loadRoutesPage } from "../pages/loadRoutesPage";
import { useNeedsTouchTargets } from "../lib/useNeedsTouchTargets";
import { theme } from "../theme";
import { TOUCH } from "./ui/styles";

function prefetchRoutes() {
  // Best effort: a failed prefetch just means the route loads on click.
  loadRoutesPage().catch(() => {});
}

/** Every page has its own toggle, so the link that was pressed goes away. */
function followToPage(e: MouseEvent<HTMLAnchorElement>) {
  const link = e.currentTarget;
  moveFocus(
    () => [document.querySelector(`nav[aria-label="Sections"] a[aria-current="page"][href="${link.getAttribute("href")}"]`)],
    { leaving: link, waitMs: REDRAW_MS },
  );
}

/** Warm the lazy routes chunk once the browser is idle, so the first switch
 * to Routes renders straight away instead of flashing the full-screen loader. */
function usePrefetchRoutesWhenIdle(skip: boolean) {
  useEffect(() => {
    if (skip) return;
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(prefetchRoutes, { timeout: 5000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(prefetchRoutes, 2000);
    return () => window.clearTimeout(id);
  }, [skip]);
}

const seg = (active: boolean, touch: boolean): CSSProperties => ({
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: touch ? TOUCH : 34,
  height: touch ? TOUCH : 30,
  borderRadius: theme.radius.icon,
  color: active ? theme.color.surface0 : theme.color.inkSoft,
  background: active ? theme.color.ink : "transparent",
});

/**
 * Toggle between the Map and Routes sections: icon-only, compact enough for
 * the desktop sidebar header and the mobile sheet's 52px handle row (beside
 * the centred grip). The accessible name comes from aria-label (also a hover
 * tooltip).
 *
 * The active segment comes from NavLink's own `isActive` (which already emits
 * aria-current), rather than a prop drilled down from the page — one source of
 * truth, so the highlight and aria-current cannot desync.
 */
export default function NavToggle() {
  const onRoutes = useMatch("/routes/*") != null;
  const touch = useNeedsTouchTargets();
  usePrefetchRoutesWhenIdle(onRoutes);
  return (
    <nav
      aria-label="Sections"
      className="on-paper ring-inside"
      style={{
        display: "inline-flex",
        gap: 3,
        padding: 3,
        background: theme.color.surface0,
        border: `1px solid ${theme.color.edge}`,
        borderRadius: theme.radius.icon,
      }}
    >
      <NavLink to="/" end onClick={followToPage} aria-label="Map" title="Map" style={({ isActive }) => seg(isActive, touch)}>
        <MapPin size={16} aria-hidden />
      </NavLink>
      <NavLink
        to="/routes"
        aria-label="Routes"
        title="Routes"
        onClick={followToPage}
        onPointerEnter={prefetchRoutes}
        onFocus={prefetchRoutes}
        style={({ isActive }) => seg(isActive, touch)}
      >
        <Route size={16} aria-hidden />
      </NavLink>
    </nav>
  );
}
