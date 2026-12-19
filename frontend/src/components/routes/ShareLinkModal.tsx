import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { RouteDetail, ShareInfo } from "../../types/api";
import { theme } from "../../theme";
import ModalShell from "./ModalShell";
import { fieldErrorsOf } from "../../api/client";
import { passwordError } from "../../lib/password";
import { moveFocus, REDRAW_MS } from "../../lib/moveFocus";
import { useFieldErrors } from "../../lib/useFieldErrors";
import { deleteShare, putShare, regenerateShare } from "../../api/share";
import Button from "../ui/Button";
import ConfirmBar from "../ui/ConfirmBar";
import { ChoiceChip } from "../ui/Chip";
import { FieldError } from "../ui/Field";
import { Input } from "../ui/Input";
import SectionLabel from "../ui/SectionLabel";

type ExpiryPreset = "never" | "7d" | "30d" | "custom";

const DAY_MS = 24 * 60 * 60 * 1000;

function isoInDays(days: number): string {
  return new Date(Date.now() + days * DAY_MS).toISOString();
}

function isoFromDateInput(value: string): string {
  // <input type="date"> gives "YYYY-MM-DD"; treat it as end-of-day UTC.
  return new Date(`${value}T23:59:59.999Z`).toISOString();
}

export default function ShareLinkModal({ route, onClose }: { route: RouteDetail; onClose: () => void }) {
  const qc = useQueryClient();
  const [share, setShare] = useState<ShareInfo | null>(route.share ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { errors, show, clear } = useFieldErrors({ password: "share-link-password" });
  const [confirming, setConfirming] = useState<"regenerate" | "revoke" | null>(null);
  const [copied, setCopied] = useState(false);
  const [password, setPassword] = useState("");
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPreset>(share?.expires_at ? "custom" : "never");
  const [customDate, setCustomDate] = useState(share?.expires_at ? share.expires_at.slice(0, 10) : "");

  const url = share ? `${window.location.origin}/s/${share.token}` : null;

  const createRef = useRef<HTMLButtonElement | null>(null);
  const copyRef = useRef<HTMLButtonElement | null>(null);

  const copiedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current);
  }, []);

  /** Runs a share mutation; returns whether it succeeded, so callers can chain success-only side effects (e.g. clearing a form field) without also doing so on error.
   * Every button is disabled meanwhile, which takes the focus off the one that was pressed. It gets it back, unless `focusAfter` names something better for a success. */
  async function run(action: () => Promise<ShareInfo | null>, focusAfter?: () => (Element | null)[]): Promise<boolean> {
    const pressed = document.activeElement;
    let ok = false;
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      setShare(result);
      qc.invalidateQueries({ queryKey: ["routes", route.id] });
      ok = true;
    } catch (err) {
      const atFields = fieldErrorsOf(err, ["password"]);
      if (atFields) show(atFields);
      else setError("Something went wrong. Try again.");
    }
    setBusy(false);
    moveFocus(() => [...(ok && focusAfter ? focusAfter() : []), pressed], { waitMs: REDRAW_MS });
    return ok;
  }
  const passwordField = () => [document.getElementById("share-link-password"), copyRef.current];

  function onCreate() {
    void run(() => putShare(route.id, {}), () => [copyRef.current]);
  }

  function onRegenerate() {
    void run(() => regenerateShare(route.id)).then((ok) => { if (ok) setConfirming(null); });
  }

  function onRevoke() {
    void run(async () => {
      await deleteShare(route.id);
      return null;
    }).then((ok) => { if (ok) setConfirming(null); });
  }

  function onExpiryChange(preset: ExpiryPreset) {
    setExpiryPreset(preset);
    if (preset === "custom") return; // wait for the date picker
    const expires_at = preset === "never" ? null : preset === "7d" ? isoInDays(7) : isoInDays(30);
    void run(() => putShare(route.id, { expires_at }));
  }

  function onCustomDateChange(value: string) {
    setCustomDate(value);
    if (!value) return;
    void run(() => putShare(route.id, { expires_at: isoFromDateInput(value) }));
  }

  function onSetPassword() {
    if (show({ password: passwordError(password) })) return;
    void run(() => putShare(route.id, { password }), passwordField).then((ok) => {
      if (ok) setPassword("");
    });
  }

  function onRemovePassword() {
    void run(() => putShare(route.id, { remove_password: true }), passwordField);
  }

  async function onCopy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current);
      copiedTimeoutRef.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable (permissions/browser support) — URL is still shown for manual copy
    }
  }

  return (
    <ModalShell
      label="Public link"
      onClose={onClose}
      tint="dark"
      edge="none"
      cardStyle={{ padding: theme.space.xl, width: 420, maxWidth: "92vw", maxHeight: "90vh", overflowY: "auto" }}
    >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: theme.space.lg }}>
          <strong style={{ fontFamily: theme.font.ui }}>Public link</strong>
          <Button aria-label="Close" size="xs" onClick={onClose}>×</Button>
        </div>

        {error && <FieldError role="status" style={{ fontSize: theme.text.body, marginBottom: 14 }}>{error}</FieldError>}

        {!share ? (
          <>
            <p style={{ fontSize: theme.text.body, color: theme.color.inkSoft, marginTop: 0 }}>
              Anyone with this link can view a read-only copy of this route.
            </p>
            <Button ref={createRef} variant="primary" onClick={onCreate} disabled={busy}>Create public link</Button>
          </>
        ) : (
          <>
            <div style={{ display: "flex", gap: theme.space.md, marginBottom: 14 }}>
              <Input readOnly aria-label="Public link URL" value={url ?? ""} style={{ flex: 1 }} onFocus={(e) => e.currentTarget.select()} />
              <Button ref={copyRef} onClick={onCopy}>{copied ? "Copied" : "Copy"}</Button>
            </div>

            <div style={{ marginBottom: 14 }}>
              <SectionLabel>Expires</SectionLabel>
              <div style={{ display: "flex", gap: theme.space.sm, flexWrap: "wrap", marginBottom: expiryPreset === "custom" ? theme.space.md : 0 }}>
                <ChoiceChip selected={expiryPreset === "never"} onClick={() => onExpiryChange("never")} disabled={busy}>Never</ChoiceChip>
                <ChoiceChip selected={expiryPreset === "7d"} onClick={() => onExpiryChange("7d")} disabled={busy}>7 days</ChoiceChip>
                <ChoiceChip selected={expiryPreset === "30d"} onClick={() => onExpiryChange("30d")} disabled={busy}>30 days</ChoiceChip>
                <ChoiceChip selected={expiryPreset === "custom"} onClick={() => setExpiryPreset("custom")} disabled={busy}>Custom</ChoiceChip>
              </div>
              {expiryPreset === "custom" && (
                <Input
                  type="date"
                  aria-label="Custom expiry date"
                  value={customDate}
                  onChange={(e) => onCustomDateChange(e.target.value)}
                  disabled={busy}
                />
              )}
            </div>

            <div style={{ marginBottom: 14 }}>
              <SectionLabel htmlFor="share-link-password">
                Password
              </SectionLabel>
              <div style={{ display: "flex", gap: theme.space.md }}>
                <Input
                  id="share-link-password"
                  type="password"
                  placeholder={share.password_set ? "New password" : "Optional password"}
                  autoComplete="off"
                  invalid={errors.password != null}
                  aria-describedby={errors.password ? "share-link-password-error" : undefined}
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); clear("password"); }}
                  style={{ flex: 1 }}
                />
                <Button onClick={onSetPassword} disabled={!password || busy}>
                  {share.password_set ? "Change" : "Set"}
                </Button>
                {share.password_set && (
                  <Button onClick={onRemovePassword} disabled={busy}>Remove password</Button>
                )}
              </div>
              {errors.password && <FieldError id="share-link-password-error" style={{ marginTop: theme.space.xs }}>{errors.password}</FieldError>}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: theme.space.md, justifyContent: "space-between" }}>
              <Button onClick={() => setConfirming("regenerate")} disabled={busy}>Regenerate</Button>
              <Button variant="danger" onClick={() => setConfirming("revoke")} disabled={busy}>Revoke</Button>
              {confirming === "regenerate" && (
                <ConfirmBar
                  key="regenerate"
                  question="Make a new link?"
                  detail="The current one stops working for everyone who has it."
                  confirmLabel="Make new link"
                  onConfirm={onRegenerate}
                  onCancel={() => setConfirming(null)}
                  pending={busy}
                />
              )}
              {confirming === "revoke" && (
                <ConfirmBar
                  key="revoke"
                  question="Revoke the public link?"
                  detail="Everyone who has it loses access at once."
                  confirmLabel="Revoke link"
                  onConfirm={onRevoke}
                  focusAfter={() => [createRef.current]}
                  onCancel={() => setConfirming(null)}
                  pending={busy}
                />
              )}
            </div>
          </>
        )}
    </ModalShell>
  );
}
