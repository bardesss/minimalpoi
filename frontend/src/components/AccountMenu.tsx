import { theme } from "../theme";
import { useSchemePref, writeSchemePref } from "../lib/schemePref";
import MenuButton from "./MenuButton";

const roleBadge: Record<string, { bg: string; fg: string }> = {
  admin: { bg: theme.color.ink, fg: theme.color.surface0 },
  member: { bg: theme.color.rail, fg: theme.color.inkSoft },
};

const SCHEMES = ["system", "light", "dark"] as const;

/** Avatar button opening the account menu: who you are, Settings, theme, Log out.
 * Replaces the always-visible account footer so the list gets that space. */
export default function AccountMenu({ username, role, onLogout, onOpenSettings, updateAvailable }: { username: string; role: string; onLogout: () => void; onOpenSettings: () => void; updateAvailable: boolean }) {
  const scheme = useSchemePref();
  const badge = roleBadge[role] ?? roleBadge.member;
  const roleLabel = role.charAt(0).toUpperCase() + role.slice(1);
  return (
    <MenuButton
      ariaLabel={updateAvailable ? `Account (${username}), update available` : `Account (${username})`}
      menuLabel={`Account: ${username}, ${roleLabel}`}
      triggerStyle={{ position: "relative", width: 36, height: 36, padding: 0, border: `1px solid ${theme.color.ink}`, flex: "none" }}
      label={
        <>
          {username.slice(0, 1).toUpperCase()}
          {updateAvailable && (
            <span aria-hidden style={{ position: "absolute", top: -1, right: -1, width: 10, height: 10, background: theme.color.ink, border: `2px solid ${theme.color.surface0}` }} />
          )}
        </>
      }
      heading={
        <div style={{ lineHeight: 1.2 }}>
          <div style={{ fontSize: theme.text.body, fontWeight: 700, color: theme.color.ink }}>{username}</div>
          <span style={{ display: "inline-block", marginTop: 3, padding: "2px 9px", borderRadius: theme.radius.pill, fontSize: theme.text.small, fontWeight: 700, background: badge.bg, color: badge.fg }}>{roleLabel}</span>
        </div>
      }
      items={[
        { key: "settings", label: updateAvailable ? "Settings · update available" : "Settings", onSelect: onOpenSettings },
        ...SCHEMES.map((s) => ({ key: s, label: `Theme: ${s}`, checked: s === scheme, onSelect: () => writeSchemePref(s) })),
        { key: "logout", label: "Log out", onSelect: onLogout },
      ]}
    />
  );
}
