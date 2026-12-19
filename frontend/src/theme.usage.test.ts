import * as tokens from "./theme";

const { theme } = tokens;

// Scans the source for style literals that bypass the token module. Without it
// the old look creeps back one inline style at a time.
const sources = import.meta.glob(["./**/*.{ts,tsx}", "!./**/*.test.{ts,tsx}", "!./test/**", "!./theme.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

function offenders(pattern: RegExp, allow: string[] = []): string[] {
  return Object.entries(sources)
    .filter(([file]) => !allow.includes(file))
    .flatMap(([file, src]) => src.split("\n").flatMap((line, i) => (pattern.test(line) ? [`${file}:${i + 1} ${line.trim().slice(0, 120)}`] : [])));
}

describe("inline styles use the tokens", () => {
  it("scans the source tree", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
  });

  it("takes font sizes from theme.text", () => {
    // `fontSize: number` (a type) and computed canvas sizes are fine.
    expect(offenders(/fontSize:(?:[^,}]*[?:])?\s*["'`]?\d|font-size:\s*\d/, ["./lib/share/shareLayout.ts"])).toEqual([]);
  });

  it("rounds no corners", () => {
    expect(offenders(/border(Top|Bottom)?(Left|Right)?Radius:\s*["'`]?[1-9]|border-radius:\s*[1-9]/)).toEqual([]);
  });

  it("casts no shadows", () => {
    expect(offenders(/boxShadow|box-shadow/)).toEqual([]);
  });

  it("asks for no font weight we do not bundle", () => {
    expect(offenders(/fontWeight:[^,}]*\b[89]00\b|font-weight:\s*[89]00/)).toEqual([]);
  });

  it("takes white from the token", () => {
    expect(offenders(/#fff(fff)?\b|["'`]white["'`]/i)).toEqual([]);
  });

  it("takes spacing that is on the scale from theme.space", () => {
    // Values between the steps (5, 7, 10, 14...) are left as they are.
    const step = `(?:${Object.values(theme.space).join("|")})`;
    const key = "(?:padding|margin)(?:Top|Right|Bottom|Left|Inline|Block)?|gap|rowGap|columnGap";
    expect(offenders(new RegExp(`\\b(?:${key}): (?:[^,{}]*[?:] )?(?:${step}(?=[,\\s}])|["'](?:(?:0|${step}px)(?: |(?=["'])))+["'])`))).toEqual([]);
  });

  it("draws the map and the shared files with fixed colours, which a canvas can read", () => {
    const drawn = Object.keys(sources).filter((f) => /^\.\/(map|lib\/share)\//.test(f));
    expect(drawn.length).toBeGreaterThan(10);
    const tokens = offenders(/theme\.(color|rule|scrim)|routeDayColor\(/);
    expect(tokens.filter((hit) => drawn.some((f) => hit.startsWith(`${f}:`)))).toEqual([]);
    // In these two only the cards on the map are styled.
    const layers = /^\.\/components\/(MapView|routes\/RouteMap)\.tsx:/;
    expect(offenders(/theme\.(color\.(?!inkMuted\b)|rule|scrim)|routeDayColor\(/).filter((hit) => layers.test(hit))).toEqual([]);
  });

  it("holds no colour from the old palette", () => {
    expect(offenders(/#(4f46e5|6366f1|4338ca|3730a3|f4f5ff|d7d5f7|eef0fe|f0eeec|6b655d|f5f4f2|fafaf9|1a1a1a|e7e5e1|f59e0b|2563eb|888888)\b|rgba\((79, ?70, ?229|26, ?24, ?22)/i)).toEqual([]);
  });
});

// The names from before the primitives. Tests are scanned too: one that still
// builds on an old name would keep it alive.
describe("removed theme names", () => {
  const everything = import.meta.glob(["./**/*.{ts,tsx}", "!./theme.usage.test.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  const STYLES = ["inputStyle", "monoInputStyle", "textareaStyle", "fieldLabelStyle", "primaryButtonStyle", "ghostButtonStyle", "dangerButtonStyle", "resultButtonStyle", "toggleChipStyle"];
  const COLORS = ["primary", "textPrimary", "textBody", "deepIndigoText", "link", "starActive", "textSecondary", "textMuted", "textPlaceholder", "textInputIcon", "textCoord", "fallbackPin", "borderStd", "starInactive", "borderSubtle", "borderCard", "tintBorder", "surface1", "tintBg", "mapBg", "pageBg", "dangerText", "dangerBorder", "primaryHover"];
  const found = (pattern: RegExp) => Object.entries(everything).flatMap(([file, src]) => src.split("\n").flatMap((line, i) => (pattern.test(line) ? [`${file}:${i + 1} ${line.trim().slice(0, 120)}`] : [])));

  it("are not used anywhere", () => {
    expect(Object.keys(everything)).toContain("./theme.ts");
    expect(found(new RegExp(`\\b(${STYLES.join("|")})\\b`))).toEqual([]);
    expect(found(new RegExp(`\\bcolor\\.(${COLORS.join("|")})\\b`))).toEqual([]);
  });

  it("are not defined again", () => {
    expect(STYLES.filter((name) => name in tokens)).toEqual([]);
    expect(COLORS.filter((name) => name in theme.color)).toEqual([]);
  });
});
