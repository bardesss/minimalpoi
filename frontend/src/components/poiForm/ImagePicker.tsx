import { useState, type ChangeEvent } from "react";
import { ApiError } from "../../api/client";
import { moveFocus } from "../../lib/moveFocus";
import { safeImageCss } from "../../lib/safeUrl";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { theme } from "../../theme";
import Button from "../ui/Button";
import { buttonStyle, TOUCH } from "../ui/styles";
import { FieldError, FieldLabel } from "../ui/Field";


// The photo sub-flow of the POI form. Owns its own upload progress/error state
// so a failed or in-flight upload doesn't re-render the rest of the form; the
// resulting image URL lives in the parent, because both submit() and the
// enrich/place-search drafts write it.
// Visually hides a native file input while keeping it focusable/keyboard-reachable
// (screen readers and Tab still land on it; only sighted mouse users see the
// styled <label> button instead).
const hiddenInputStyle = { position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" } as const;

export function ImagePicker({
  imageUrl,
  onImageUrl,
  onUploadImage,
  mobile,
  onUploadingChange,
}: {
  imageUrl: string | null;
  onImageUrl: (url: string | null) => void;
  onUploadImage?: (file: File) => Promise<{ url: string }>;
  mobile?: boolean;
  onUploadingChange?: (uploading: boolean) => void;
}) {
  const touch = useNeedsTouchTargets();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const safeImage = safeImageCss(imageUrl);

  async function onPickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file later
    if (!file || !onUploadImage) return;
    setUploading(true);
    onUploadingChange?.(true);
    setUploadError(null);
    try {
      const { url } = await onUploadImage(file);
      onImageUrl(url);
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : "Upload failed. Try a different image.");
    } finally {
      setUploading(false);
      onUploadingChange?.(false);
    }
  }

  function removeImage() {
    onImageUrl(null);
    moveFocus(() => [document.getElementById("poi-image")]);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.space.md }}>
      <FieldLabel htmlFor="poi-image">Photo</FieldLabel>
      {safeImage && (
        <div aria-label="Image preview" style={{ width: 96, height: 64, borderRadius: theme.radius.input, backgroundImage: `url(${safeImage})`, backgroundSize: "cover", backgroundPosition: "center", border: `1px solid ${theme.color.line}` }} />
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {onUploadImage && (
          <>
            <input id="poi-image" type="file" accept="image/*" onChange={onPickFile} style={hiddenInputStyle} className="photo-file-input" />
            <label htmlFor="poi-image" className="hover-btn" style={{ ...buttonStyle(), ...(touch && { minHeight: TOUCH }), display: "inline-flex", alignItems: "center", padding: "8px 14px" }}>
              {imageUrl ? "Change photo" : "Add photo"}
            </label>
            {mobile && (
              <>
                <input id="poi-image-camera" type="file" accept="image/*" capture="environment" onChange={onPickFile} style={hiddenInputStyle} className="photo-file-input" />
                <label htmlFor="poi-image-camera" className="hover-btn" style={{ ...buttonStyle(), ...(touch && { minHeight: TOUCH }), display: "inline-flex", alignItems: "center", padding: "8px 14px" }}>
                  Take photo
                </label>
              </>
            )}
          </>
        )}
        {imageUrl && (
          <Button onClick={removeImage} size="sm">Remove image</Button>
        )}
      </div>
      {uploading && <span role="status" style={{ fontSize: theme.text.small, color: theme.color.inkMuted }}>Uploading…</span>}
      {uploadError && <FieldError role="status">{uploadError}</FieldError>}
    </div>
  );
}
