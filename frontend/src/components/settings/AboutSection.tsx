import { useVersion } from "../../queries/hooks";
import { safeLinkHref } from "../../lib/safeUrl";
import { theme } from "../../theme";

const REPO_URL = "https://github.com/Bardesss/minimalpoi";
const RELEASES_URL = "https://github.com/Bardesss/minimalpoi/releases";

export default function AboutSection() {
  const { data } = useVersion();
  const releasesHref = safeLinkHref(RELEASES_URL);
  const repoHref = safeLinkHref(REPO_URL);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.space.lg }}>
      <div style={{ fontSize: theme.text.body }}>
        <span style={{ fontWeight: 700 }}>MinimalPOI</span>{" "}
        <span style={{ fontFamily: theme.font.mono, color: theme.color.textSecondary }}>v{data?.current ?? "…"}</span>
      </div>
      {data?.update_available && data.latest ? (
        <div role="status" style={{ fontSize: theme.text.small, color: theme.color.deepIndigoText, background: theme.color.tintBg, border: `1px solid ${theme.color.tintBorder}`, borderRadius: theme.radius.input, padding: "8px 10px" }}>
          Update available: <strong>v{data.latest}</strong>
          {releasesHref && <> · <a href={releasesHref} target="_blank" rel="noreferrer" style={{ color: theme.color.link }}>View releases</a></>}
        </div>
      ) : data?.latest ? (
        <div style={{ fontSize: theme.text.small, color: theme.color.textSecondary }}>You're up to date.</div>
      ) : null}
      {repoHref && (
        <div style={{ fontSize: theme.text.small }}>
          <a href={repoHref} target="_blank" rel="noreferrer" style={{ color: theme.color.link, fontWeight: 700 }}>View on GitHub →</a>
        </div>
      )}
    </div>
  );
}
