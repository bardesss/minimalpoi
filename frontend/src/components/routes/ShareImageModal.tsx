import { useEffect, useState } from "react";
import type { MapSettings, RouteDetail } from "../../types/api";
import { theme } from "../../theme";
import { SHARE_FORMATS, shareFormat, type ShareFormat, type ShareVariant } from "../../lib/share/shareFormats";
import { shareFilename, sharePdfFilename } from "../../lib/share/shareFilename";
import { triggerDownload } from "../../lib/download";
import ModalShell from "../ui/ModalShell";
import Button from "../ui/Button";
import { ChoiceChip } from "../ui/Chip";
import { FieldError } from "../ui/Field";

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
      cardStyle={{ padding: theme.space.xl, width: 420, maxWidth: "92vw", maxHeight: "90vh", overflowY: "auto" }}
    >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: theme.space.lg }}>
          <strong style={{ fontFamily: theme.font.ui }}>{heading}</strong>
          <Button aria-label="Close" size="xs" onClick={onClose}>×</Button>
        </div>

        <div style={{ display: "flex", gap: theme.space.sm, marginBottom: theme.space.md, flexWrap: "wrap" }}>
          {SHARE_FORMATS.map((f) => (
            <ChoiceChip key={f.key} selected={format === f.key} onClick={() => setFormat(f.key)}>{f.label}</ChoiceChip>
          ))}
          <ChoiceChip selected={format === "pdf"} onClick={() => setFormat("pdf")}>PDF</ChoiceChip>
        </div>
        <div style={{ display: "flex", gap: theme.space.sm, marginBottom: theme.space.lg, flexWrap: "wrap" }}>
          {VARIANTS.map((v) => (
            <ChoiceChip key={v.key} selected={variant === v.key} onClick={() => setVariant(v.key)}>{v.label}</ChoiceChip>
          ))}
        </div>

        <div style={{ minHeight: 160, display: "flex", alignItems: "center", justifyContent: "center", background: theme.color.rail, borderRadius: theme.radius.input, marginBottom: theme.space.lg, overflow: "hidden" }}>
          {busy ? <span style={{ fontSize: theme.text.body, color: theme.color.inkMuted }}>Rendering…</span>
            : error ? <FieldError role="status" style={{ fontSize: theme.text.body }}>{error}</FieldError>
            : url ? <img src={url} alt="Route preview" style={{ maxWidth: "100%", maxHeight: 360 }} />
            : null}
        </div>
        {format === "pdf" && (
          <p style={{ fontSize: theme.text.small, color: theme.color.inkSoft, margin: `0 0 ${theme.space.lg}px` }}>PDF: map above + full day-by-day itinerary.</p>
        )}

        <div style={{ display: "flex", gap: theme.space.md }}>
          <Button variant="primary" onClick={onDownload} disabled={format !== "pdf" && (busy || !!error || !blob)} pending={format === "pdf" && pdfBusy}>{format === "pdf" ? "Download PDF" : "Download"}</Button>
          {canShare && <Button onClick={onShare} disabled={format !== "pdf" && (busy || !!error || !blob)} pending={format === "pdf" && pdfBusy}>Share</Button>}
        </div>
    </ModalShell>
  );
}
