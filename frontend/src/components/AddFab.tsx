import { theme } from "../theme";

export default function AddFab({ onClick, mobile = false }: { onClick: () => void; mobile?: boolean }) {
  if (mobile) {
    // A square "+" pinned top-left — clear of the top-right map controls and the
    // bottom sheet below.
    return (
      <button
        type="button"
        data-focus-id="add-place"
        onClick={onClick}
        aria-label="Add place"
        className="hover-fab"
        style={{
          position: "fixed",
          left: 16,
          top: "calc(env(safe-area-inset-top, 0px) + 16px)",
          zIndex: 1500,
          width: 52,
          height: 52,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          border: `2px solid ${theme.color.surface0}`,
          background: theme.color.ink,
          color: theme.color.surface0,
          fontSize: theme.text.hero,
          fontWeight: 700,
          lineHeight: 1,
          cursor: "pointer",
        }}
      >
        +
      </button>
    );
  }
  return (
    <button
      type="button"
      data-focus-id="add-place"
      onClick={onClick}
      className="hover-fab"
      style={{ position: "absolute", right: 22, bottom: 36, zIndex: 700, padding: "14px 22px 14px 18px", border: `2px solid ${theme.color.surface0}`, background: theme.color.ink, color: theme.color.surface0, fontFamily: theme.font.ui, fontWeight: 700, fontSize: theme.text.body, cursor: "pointer" }}
    >
      + Add place
    </button>
  );
}
