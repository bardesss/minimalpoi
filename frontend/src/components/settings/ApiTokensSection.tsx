import { useRef, useState } from "react";
import { useCreateToken, useRevokeToken, useTokens } from "../../queries/hooks";
import { moveFocus, REDRAW_MS } from "../../lib/moveFocus";
import { useUnsavedInput, type DropQuestion } from "../../lib/unsavedInput";
import { useToast } from "../Toast";
import type { ApiTokenCreated } from "../../types/api";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { theme } from "../../theme";
import AsyncList from "../ui/AsyncList";
import Button from "../ui/Button";
import ConfirmBar from "../ui/ConfirmBar";
import { Field, FieldLabel } from "../ui/Field";
import { Input } from "../ui/Input";
import { controlStyle, TOUCH } from "../ui/styles";
import Panel from "../ui/Panel";
import { useDiscardQuestion } from "../ui/useDiscardQuestion";
import { rowName } from "./rowName";
import { sectionTab } from "./sectionTab";


function formatDate(iso: string | null): string {
  if (!iso) return "Never";
  return new Date(iso).toLocaleDateString();
}

// The API (and so the MCP endpoint) is always served from the same origin as
// the SPA, including behind a reverse proxy - the app only ever calls /api/*.
const mcpUrl = `${window.location.origin}/api/mcp`;

// The token is saved, so this is not about changes: only the server's hash stays.
const detail = "The token was saved, but it can't be shown again. Make sure you have copied it.";
const ON_CLOSE: DropQuestion = { question: "Close and hide the new token?", detail, confirmLabel: "Close anyway" };
const ON_CREATE: DropQuestion = { question: "Create another and hide this token?", detail, confirmLabel: "Create anyway" };

export default function ApiTokensSection() {
  const touch = useNeedsTouchTargets();
  const tokensQuery = useTokens();
  const createToken = useCreateToken();
  const revokeToken = useRevokeToken();
  const { notify } = useToast();
  const [name, setName] = useState("");
  useUnsavedInput(name !== "");
  const [confirming, setConfirming] = useState<number | null>(null);
  const [revealed, setRevealed] = useState<ApiTokenCreated | null>(null);
  const [copied, setCopied] = useState<"token" | "url" | null>(null);

  // Apart from `copied`, which only says which button was pressed last.
  const [tokenCopied, setTokenCopied] = useState(false);
  const uncopied = revealed != null && !tokenCopied;
  useUnsavedInput(uncopied, ON_CLOSE);

  const copyRef = useRef<HTMLButtonElement | null>(null);
  const createRef = useRef<HTMLButtonElement | null>(null);
  const { discardFirst, question } = useDiscardQuestion({ dirty: uncopied, about: ON_CREATE, returnTo: () => createRef.current });

  async function create() {
    if (name.trim() === "") return;
    const pressed = document.activeElement;
    try {
      const created = await createToken.mutateAsync(name.trim());
      setName("");
      setRevealed(created);
      setCopied(null);
      setTokenCopied(false);
      // The name is empty again, which disables the button that was pressed.
      moveFocus(() => [copyRef.current], { leaving: pressed, waitMs: REDRAW_MS });
      notify("Token created");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not create token", "error");
    }
  }

  function closeRevealed() {
    setRevealed(null);
    moveFocus(() => [document.getElementById("new-token-name"), sectionTab()]);
  }

  function remove(id: number) {
    revokeToken.mutate(id, {
      onSuccess: () => { setConfirming(null); setRevealed((now) => (now?.id === id ? null : now)); notify("Token revoked"); },
      onError: (e) => notify(e instanceof Error ? e.message : "Revoke failed", "error"),
    });
  }

  async function copy(text: string, what: "token" | "url") {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      if (what === "token") setTokenCopied(true);
    } catch {
      // clipboard unavailable (permissions/browser support) — value is still shown for manual copy
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.space.xl }}>
      <p style={{ fontSize: theme.text.body, color: theme.color.inkSoft, margin: 0 }}>
        API tokens let external tools (like an MCP client) act on your behalf. Keep them secret.
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: theme.space.sm }}>
        <FieldLabel>MCP server URL</FieldLabel>
        <div style={{ display: "flex", gap: theme.space.md, alignItems: "center" }}>
          <code style={{ ...controlStyle({ mono: true }), flex: 1, display: "block", wordBreak: "break-all" }}>{mcpUrl}</code>
          <Button aria-label="Copy MCP server URL" onClick={() => copy(mcpUrl, "url")} style={{ padding: "6px 14px", flexShrink: 0 }}>{copied === "url" ? "Copied" : "Copy"}</Button>
        </div>
        <p style={{ fontSize: theme.text.small, color: theme.color.inkSoft, margin: 0 }}>
          Streamable HTTP transport, with the header <code style={{ fontFamily: theme.font.mono }}>Authorization: Bearer &lt;token&gt;</code>.
        </p>
      </div>

      {revealed && (
        <div style={{ border: `1px solid ${theme.color.line}`, background: theme.color.rail, borderRadius: theme.radius.card, padding: 14, display: "flex", flexDirection: "column", gap: theme.space.md }}>
          <p style={{ margin: 0, fontSize: theme.text.small, fontWeight: 700, color: theme.color.ink }}>
            Copy this token now. It won&apos;t be shown again.
          </p>
          <div style={{ display: "flex", gap: theme.space.md, alignItems: "center" }}>
            {/* Without HTTPS the browser has no clipboard for the button, so it is copied by hand. */}
            <code onCopy={() => { if (window.getSelection()?.toString().trim() === revealed.token) setTokenCopied(true); }} style={{ ...controlStyle({ mono: true }), flex: 1, display: "block", wordBreak: "break-all" }}>{revealed.token}</code>
            <Button ref={copyRef} aria-label="Copy token" onClick={() => copy(revealed.token, "token")} variant="primary" size="sm" style={{ flexShrink: 0 }}>{copied === "token" ? "Copied" : "Copy"}</Button>
          </div>
          <button type="button" onClick={closeRevealed} style={{ alignSelf: "flex-start", ...(touch && { minHeight: TOUCH, minWidth: TOUCH }), background: "none", border: "none", padding: 0, fontSize: theme.text.small, fontWeight: 700, color: theme.color.inkSoft, cursor: "pointer" }}>
            Done
          </button>
        </div>
      )}

      <AsyncList query={tokensQuery} what="the API tokens" rowHeight={48} empty="No API tokens yet.">{(tokens) => (
        <div style={{ display: "flex", flexDirection: "column", gap: theme.space.md }}>
          {tokens.map((t) => (
            <Panel key={t.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", flexWrap: "wrap" }}>
              <span style={rowName}>{t.name}</span>
              <span style={{ fontSize: theme.text.small, color: theme.color.inkSoft, fontFamily: theme.font.mono }}>{t.prefix}…</span>
              <span style={{ fontSize: theme.text.small, color: theme.color.inkMuted }}>Created {formatDate(t.created_at)}</span>
              <span style={{ fontSize: theme.text.small, color: theme.color.inkMuted }}>Last used {formatDate(t.last_used_at)}</span>
              <Button aria-label={`Revoke ${t.name}`} data-row-action="token" onClick={() => setConfirming(t.id)} variant="danger" size="sm">Revoke</Button>
              {confirming === t.id && (
                <ConfirmBar
                  question={`Revoke ${t.name}?`}
                  detail="Anything using it stops working at once."
                  confirmLabel="Revoke token"
                  onConfirm={() => remove(t.id)}
                  onCancel={() => setConfirming(null)}
                  pending={revokeToken.isPending}
                  focusAfter={() => [sectionTab()]}
                />
              )}
            </Panel>
          ))}
        </div>
      )}</AsyncList>

      <div style={{ display: "flex", gap: theme.space.md, alignItems: "flex-end", flexWrap: "wrap" }}>
        <Field id="new-token-name" label="Token name" style={{ flex: 1, minWidth: 160 }}>
          {(control) => <Input {...control} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Claude Desktop" />}
        </Field>
        <Button ref={createRef} onClick={() => discardFirst(create)} disabled={name.trim() === ""} pending={createToken.isPending} variant="primary">
          Create token
        </Button>
        {question && <div style={{ flex: "1 1 100%" }}>{question}</div>}
      </div>
    </div>
  );
}
