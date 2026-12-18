import { Navigation } from "lucide-react";
import { ghostButtonStyle, theme } from "../../theme";
import { appleMapsUrl, coordsText, googleMapsDirUrl, toGpx, type Waypoint } from "../../lib/routeNav";
import { triggerDownload } from "../../lib/download";
import ModalShell from "./ModalShell";

// Fallback picker when the OS share sheet is unavailable (desktop). Reuses the
// app's overlay + card styling. Each action fires then closes. `title` names
// whatever is being navigated: a whole day, or a single hop between two stops.
export default function NavigateModal({ title, waypoints, onClose }: {
  title: string;
  waypoints: Waypoint[];
  onClose: () => void;
}) {
  function openUrl(url: string) {
    window.open(url, "_blank", "noopener");
    onClose();
  }

  function downloadGpx() {
    const blob = new Blob([toGpx(waypoints, title)], { type: "application/gpx+xml" });
    // A hop title carries an arrow between the two stop names, so strip
    // anything that is not filename-safe rather than only collapsing spaces.
    const slug = title.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase();
    triggerDownload(blob, `${slug}.gpx`);
    onClose();
  }

  async function copyCoords() {
    try {
      await navigator.clipboard.writeText(coordsText(waypoints));
    } catch {
      /* clipboard unavailable — nothing to do */
    }
    onClose();
  }

  // Offer the native OS share sheet when the browser supports it (mobile). It
  // shares a Google Maps directions link for the stops being navigated.
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function shareOs() {
    try {
      await navigator.share({
        title,
        text: `${title}: ${waypoints.map((w) => w.name).join(" → ")}`,
        url: googleMapsDirUrl(waypoints),
      });
    } catch {
      /* user dismissed the share sheet */
    }
    onClose();
  }

  const rowStyle = { ...ghostButtonStyle, width: "100%", textAlign: "left" as const, marginBottom: 8 };

  return (
    <ModalShell
      onClose={onClose}
      backdropProps={{ "data-testid": "navmodal-backdrop" }}
      cardStyle={{ background: theme.color.surface0, borderRadius: theme.radius.modal, border: theme.rule.edge, padding: 20, width: 320, maxWidth: "92vw" }}
    >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <strong style={{ fontSize: theme.text.body, color: theme.color.textPrimary, display: "flex", alignItems: "center", gap: 8 }}>
            <Navigation size={16} aria-hidden />
            {title}
          </strong>
          <button type="button" aria-label="Close" onClick={onClose} style={{ width: 28, height: 28, borderRadius: theme.radius.icon, border: "none", background: theme.color.surface1, color: theme.color.textSecondary, cursor: "pointer" }}>×</button>
        </div>
        {canShare && (
          <button type="button" style={rowStyle} onClick={shareOs}>Share…</button>
        )}
        <button type="button" style={rowStyle} onClick={() => openUrl(googleMapsDirUrl(waypoints))}>Open in Google Maps</button>
        <button type="button" style={rowStyle} onClick={() => openUrl(appleMapsUrl(waypoints))}>Open in Apple Maps <span style={{ color: theme.color.textPlaceholder, fontWeight: 400 }}>· single stop</span></button>
        <button type="button" style={rowStyle} onClick={downloadGpx}>Download GPX</button>
        <button type="button" style={{ ...rowStyle, marginBottom: 0 }} onClick={copyCoords}>Copy coordinates</button>
    </ModalShell>
  );
}
