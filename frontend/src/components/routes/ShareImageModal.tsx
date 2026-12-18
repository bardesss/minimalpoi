import { useEffect, useState } from "react";
import type { MapSettings, RouteDetail } from "../../types/api";
import { ghostButtonStyle, primaryButtonStyle, theme, toggleChipStyle } from "../../theme";
import { SHARE_FORMATS, shareFormat, type ShareFormat, type ShareVariant } from "../../lib/share/shareFormats";
import { shareFilename, sharePdfFilename } from "../../lib/share/shareFilename";
import { triggerDownload } from "../../lib/download";
import ModalShell from "./ModalShell";

const VARIANTS: { key: ShareVariant; label: string }[] = [
  { key: "map", label: "Map background" },
  { key: "transparent", label: "Transparent" },
];

type OutputMode = ShareFormat | "pdf";

export default function ShareImageModal({ route, settings, onClose }: { route: RouteDetail; settings: MapSettings; onClose: () => void }) {
  const [format, setFormat] = useState<OutputMode>("square");
  const [variant, setVariant] = useState<ShareVariant>("map");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Separate from `busy`: PDF generation calls renderSharePdf fresh (it never
  // reuses the on-screen preview blob), so the Download/Share buttons in pdf
  // mode shouldn't sit disabled while the decorative landscape preview is
  // (re)loading in the background.
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError(null);
    const imgFormat = shareFormat(format === "pdf" ? "landscape" : format);
    import("../../lib/share/shareRender")
      .then(({ renderShareImage }) => renderShareImage({ route, settings, format: imgFormat, variant }))
      .then((b) => {
        if (cancelled) return;
        setBlob(b);
        setUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(b); });
      })
      .catch(() => { if (!cancelled) setError("Couldn't render the image. Try another format."); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [route, settings, format, variant]);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  async function onDownload() {
    if (format === "pdf") {
      setPdfBusy(true); setError(null);
      try {
        const { renderSharePdf } = await import("../../lib/share/sharePdf");
        const pdf = await renderSharePdf({ route, settings, variant });
        triggerDownload(pdf, sharePdfFilename(route.name));
      } catch { setError("Couldn't render the PDF. Try again."); }
      finally { setPdfBusy(false); }
      return;
    }
    if (blob) triggerDownload(blob, shareFilename(route.name, format, variant));
  }
  async function onShare() {
    if (format === "pdf") {
      setPdfBusy(true); setError(null);
      try {
        const { renderSharePdf } = await import("../../lib/share/sharePdf");
        const pdf = await renderSharePdf({ route, settings, variant });
        const file = new File([pdf], sharePdfFilename(route.name), { type: "application/pdf" });
        if (navigator.canShare?.({ files: [file] })) {
          try { await navigator.share({ files: [file], title: route.name }); } catch { /* dismissed */ }
        }
      } catch { setError("Couldn't render the PDF. Try again."); }
      finally { setPdfBusy(false); }
      return;
    }
    if (!blob) return;
    const file = new File([blob], shareFilename(route.name, format, variant), { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: route.name }); } catch { /* dismissed */ }
    }
  }
  const canShare = typeof navigator !== "undefined" && !!navigator.canShare;
  const heading = format === "pdf" ? "Share route PDF" : "Share route image";

  return (
    <ModalShell
      label={heading}
      onClose={onClose}
      tint="dark"
      cardStyle={{ background: theme.color.surface0, borderRadius: theme.radius.modal, padding: 16, width: 420, maxWidth: "92vw", maxHeight: "90vh", overflowY: "auto" }}
    >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <strong style={{ fontFamily: theme.font.ui }}>{heading}</strong>
          <button type="button" aria-label="Close" style={{ ...ghostButtonStyle, padding: "4px 10px" }} onClick={onClose}>×</button>
        </div>

        <div style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
          {SHARE_FORMATS.map((f) => (
            <button key={f.key} type="button" style={toggleChipStyle(format === f.key)} onClick={() => setFormat(f.key)}>{f.label}</button>
          ))}
          <button type="button" style={toggleChipStyle(format === "pdf")} onClick={() => setFormat("pdf")}>PDF</button>
        </div>
        <div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
          {VARIANTS.map((v) => (
            <button key={v.key} type="button" style={toggleChipStyle(variant === v.key)} onClick={() => setVariant(v.key)}>{v.label}</button>
          ))}
        </div>

        <div style={{ minHeight: 160, display: "flex", alignItems: "center", justifyContent: "center", background: theme.color.surface1, borderRadius: theme.radius.input, marginBottom: 12, overflow: "hidden" }}>
          {busy ? <span style={{ fontSize: theme.text.body, color: theme.color.textPlaceholder }}>Rendering…</span>
            : error ? <span role="status" style={{ fontSize: theme.text.body, color: theme.color.dangerText }}>{error}</span>
            : url ? <img src={url} alt="Route preview" style={{ maxWidth: "100%", maxHeight: 360 }} />
            : null}
        </div>
        {format === "pdf" && (
          <p style={{ fontSize: theme.text.small, color: theme.color.textSecondary, margin: "0 0 12px" }}>PDF: map above + full day-by-day itinerary.</p>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" style={primaryButtonStyle} onClick={onDownload} disabled={format === "pdf" ? pdfBusy : (busy || !!error || !blob)}>{format === "pdf" ? "Download PDF" : "Download"}</button>
          {canShare && <button type="button" style={ghostButtonStyle} onClick={onShare} disabled={format === "pdf" ? pdfBusy : (busy || !!error || !blob)}>Share</button>}
        </div>
    </ModalShell>
  );
}
