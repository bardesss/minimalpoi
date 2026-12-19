import type { RouteDetail, RouteLeg, RouteNode, RouteNodeKind } from "../../types/api";
import { shareStats } from "./shareStats";
import { inboundLegs, itineraryDays } from "../routeDays";
import { formatDayLabel } from "../formatDayLabel";
import { formatTravel } from "../formatTravel";

export interface SharePdfLeg { text: string; estimate: boolean }
export interface SharePdfRow { seq: number; name: string; kind: RouteNodeKind; note: string | null; inboundLeg: SharePdfLeg | null }
export interface SharePdfDay { label: string; drivingTotal: string | null; rows: SharePdfRow[] }
export interface SharePdfBookend { label: string; name: string; inboundLeg?: SharePdfLeg | null }
export interface SharePdfModel {
  header: { name: string; dateRange: string; stats: ReturnType<typeof shareStats> };
  startBookend: SharePdfBookend | null;
  endBookend: SharePdfBookend | null;
  days: SharePdfDay[];
}

// Windows-1252 characters outside Latin-1 (its 0x80-0x9F block), which the
// PDF's built-in Helvetica can draw.
const WINANSI_EXTRAS = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

/** True when jsPDF's built-in (WinAnsi-encoded) fonts can draw every character. */
export function isWinAnsi(s: string): boolean {
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    if (code <= 0x7f || (code >= 0xa0 && code <= 0xff) || WINANSI_EXTRAS.has(ch)) continue;
    return false;
  }
  return true;
}

/** The day label in the user's language, or English when that language needs
 * glyphs the PDF font lacks (e.g. Polish "ŚR", Cyrillic). */
function pdfDayLabel(dayKey: string): string {
  const label = formatDayLabel(dayKey);
  return isWinAnsi(label) ? label : formatDayLabel(dayKey, "en-GB");
}

const pdfLeg = (leg: RouteLeg | undefined): SharePdfLeg | null =>
  leg ? { text: formatTravel(leg.distance_m, leg.duration_s), estimate: leg.source === "estimate" } : null;

export function sharePdfModel(route: RouteDetail): SharePdfModel {
  const middle = route.nodes.filter((n) => n.role == null);
  const startNode = route.nodes.find((n) => n.role === "start") ?? null;
  const endNode = route.nodes.find((n) => n.role === "end") ?? null;

  const indexById = new Map(middle.map((n, i) => [n.id, i]));
  const inbound = inboundLegs(route);

  const toRow = (n: RouteNode): SharePdfRow => ({
    seq: indexById.get(n.id)! + 1,
    name: n.name,
    kind: n.kind,
    note: n.notes,
    inboundLeg: pdfLeg(inbound.get(n.id)),
  });

  const days: SharePdfDay[] = itineraryDays(route).map((g) => ({
    label: pdfDayLabel(g.dayKey),
    drivingTotal: g.driving_distance_m > 0 ? formatTravel(g.driving_distance_m, g.driving_duration_s) : null,
    rows: g.nodes.map(toRow),
  }));

  const endLeg = endNode ? pdfLeg(inbound.get(endNode.id)) : null;
  let endBookend: SharePdfBookend | null = null;
  if (route.round_trip) {
    if (endNode || startNode) endBookend = { label: "Ending point", name: `Return to ${startNode?.name ?? "start"}`, inboundLeg: endLeg };
  } else if (endNode) {
    endBookend = { label: "Ending point", name: endNode.name, inboundLeg: endLeg };
  }

  return {
    header: {
      name: route.name,
      dateRange: `${route.start_date} → ${route.end_date ?? route.scheduled_end_date}`,
      stats: shareStats(route),
    },
    startBookend: startNode ? { label: "Starting point", name: startNode.name } : null,
    endBookend,
    days,
  };
}
