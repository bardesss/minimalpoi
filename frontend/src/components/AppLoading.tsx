import { theme } from "../theme";
import Wordmark from "./Wordmark";
import Band from "./ui/Band";
import VisuallyHidden from "./ui/VisuallyHidden";

// Full-screen branded splash shown while the first-run/setup check and the
// auth check are in flight, replacing the bare "Loading…" text that used to
// flash before the shell paints. Uses `position: fixed` so it covers the
// viewport regardless of where in the tree it renders (App root vs. RequireAuth).
export default function AppLoading() {
  return (
    <div
      role="status"
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 18,
        background: theme.color.page,
      }}
    >
      <Band style={{ padding: `${theme.space.lg}px ${theme.space.xl}px` }}>
        <Wordmark size="lg" />
      </Band>
      <div className="app-spinner" aria-hidden />
      <VisuallyHidden>Loading</VisuallyHidden>
    </div>
  );
}
