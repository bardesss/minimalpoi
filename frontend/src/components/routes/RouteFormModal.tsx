import { useEffect, useRef, useState, type ReactNode } from "react";
import type { RouteDetail, RouteNodeCreate } from "../../types/api";
import { ApiError, fieldErrorsOf } from "../../api/client";
import { moveFocus } from "../../lib/moveFocus";
import { theme } from "../../theme";
import { useCreateRoutePlan, useUpdateRoutePlan, usePois } from "../../queries/hooks";
import { useFieldErrors } from "../../lib/useFieldErrors";
import AddPlaceModal from "./AddPlaceModal";
import ModalShell from "../ui/ModalShell";
import Button from "../ui/Button";
import Checkbox from "../ui/Checkbox";
import { Field, FieldError } from "../ui/Field";
import { Input, Select } from "../ui/Input";
import Panel from "../ui/Panel";
import CloseButton from "../ui/CloseButton";
import SectionLabel from "../ui/SectionLabel";
import { useDiscardQuestion } from "../ui/useDiscardQuestion";

/** Human label for a chosen start/end place — a saved place name, or the ad-hoc point's name. */
function pointLabel(body: RouteNodeCreate, poiName: (id: number) => string | undefined): string {
  if (body.poi_id != null) return poiName(body.poi_id) ?? "Saved place";
  return body.name ?? "Point";
}

/** A place is chosen in another dialog, so the button is the field here. */
function PickPlace({ id, error, onClick, children }: { id: string; error?: string; onClick: () => void; children: ReactNode }) {
  return (
    <>
      <Button id={id} size="sm" aria-describedby={error ? `${id}-error` : undefined} onClick={onClick}>{children}</Button>
      {error && <FieldError id={`${id}-error`} style={{ marginTop: theme.space.xs }}>{error}</FieldError>}
    </>
  );
}

export default function RouteFormModal({
  teams,
  existing,
  onClose,
  onSaved,
}: {
  teams: { id: number; name: string }[];
  existing?: RouteDetail | null;
  onClose: () => void;
  onSaved: (route: RouteDetail) => void;
}) {
  const createPlan = useCreateRoutePlan();
  const updatePlan = useUpdateRoutePlan();
  const pois = usePois().data ?? [];
  const poiName = (id: number) => pois.find((p) => p.id === id)?.name;

  const editing = existing != null;
  const startNode = existing?.nodes.find((n) => n.role === "start") ?? null;
  const endNode = existing?.nodes.find((n) => n.role === "end") ?? null;

  const [name, setName] = useState(existing?.name ?? "");
  const [startDate, setStartDate] = useState(existing?.start_date ?? "");
  const [endDate, setEndDate] = useState(existing?.end_date ?? "");
  const [teamId, setTeamId] = useState(existing?.team_id != null ? String(existing.team_id) : "");
  const [roundTrip, setRoundTrip] = useState(existing?.round_trip ?? true);
  // Bookends start "clean": null means unchanged. A display label comes from the node.
  const [startBody, setStartBody] = useState<RouteNodeCreate | null>(null);
  const [endBody, setEndBody] = useState<RouteNodeCreate | null>(null);
  const [picking, setPicking] = useState<"start" | "end" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // "Set start place" makes way for "Change" once there is one.
  useEffect(() => { if (startBody) moveFocus(() => [document.getElementById("route-start-place")]); }, [startBody]);
  useEffect(() => { if (endBody) moveFocus(() => [document.getElementById("route-end-place")]); }, [endBody]);

  const startLabel = startBody ? pointLabel(startBody, poiName) : startNode?.name ?? null;
  const endLabel = endBody ? pointLabel(endBody, poiName) : endNode?.name ?? null;

  // Ensure the route's current team is representable in the select even if it's
  // no longer in the caller's `teams` list (e.g. team was removed from the user's set).
  const teamOptions =
    existing?.team_id != null && !teams.some((t) => t.id === existing.team_id)
      ? [...teams, { id: existing.team_id, name: existing.team_name ?? `Team ${existing.team_id}` }]
      : teams;

  const signature = JSON.stringify([name, startDate, endDate, teamId, roundTrip, startBody, endBody]);
  const baselineRef = useRef(signature);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const { requestClose, question } = useDiscardQuestion({ dirty: signature !== baselineRef.current, onClose, returnTo: () => cancelRef.current });

  const { errors, show, clear } = useFieldErrors({
    name: "route-name", start_date: "route-start", end_date: "route-end", start: "route-start-place", end: "route-end-place",
  });

  async function save() {
    setError(null);
    const wrong = {
      name: name.trim() === "" ? "Give the route a name" : null,
      start_date: startDate === "" ? "Pick a start date" : null,
      // ISO dates, so they compare as text.
      end_date: startDate !== "" && endDate !== "" && endDate < startDate ? "The end date is before the start date" : null,
      start: startLabel == null ? "Choose a start place" : null,
      end: !roundTrip && endLabel == null ? "Choose an end place" : null,
    };
    if (show(wrong)) return;
    try {
      const route = { name: name.trim(), ...(endDate ? { end_date: endDate } : { end_date: null }), ...(teamId ? { team_id: Number(teamId) } : { team_id: null }) };
      if (editing) {
        const saved = await updatePlan.mutateAsync({
          id: existing!.id,
          route: { ...route, start_date: startDate },
          roundTrip,
          start: startBody,          // null = unchanged
          end: roundTrip ? null : endBody,
          startNodeId: startNode?.id ?? null,
          endNodeId: endNode?.id ?? null,
        });
        onSaved(saved);
      } else {
        const created = await createPlan.mutateAsync({
          route: { name: name.trim(), start_date: startDate, ...(endDate ? { end_date: endDate } : {}), ...(teamId ? { team_id: Number(teamId) } : {}) },
          start: startBody!,
          end: roundTrip ? null : endBody,
        });
        onSaved(created);
      }
    } catch (err) {
      const atFields = fieldErrorsOf(err, ["name", "start_date", "end_date"]);
      if (atFields) show(atFields);
      else setError(err instanceof ApiError ? err.message : "Couldn't save the route. Check your connection and try again.");
    }
  }

  const pending = createPlan.isPending || updatePlan.isPending;
  const title = editing ? "Edit route" : "New route";
  const saveLabel = editing
    ? (updatePlan.isPending ? "Saving…" : "Save changes")
    : (createPlan.isPending ? "Creating…" : "Create route");

  return (
    <ModalShell
      label={title}
      onClose={requestClose}
      layout="sheet"
      desktopWidth={520}
      zIndex={2000}
      cardClassName="poi-scroll"
      afterCard={picking !== null ? (
        <AddPlaceModal
          kind="stop"
          role={picking}
          onClose={() => setPicking(null)}
          onSubmit={(body) => {
            clear(picking);
            if (picking === "start") setStartBody(body);
            else setEndBody(body);
            setPicking(null);
          }}
        />
      ) : null}
    >
        <div style={{ position: "sticky", top: 0, background: theme.color.surface0, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "22px 24px 16px", zIndex: 2 }}>
          <h2 style={{ margin: 0, fontSize: theme.text.title, fontWeight: 700, fontFamily: theme.font.cond, letterSpacing: ".01em" }}>{title}</h2>
          <CloseButton onClick={requestClose} />
        </div>

        <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div style={{ padding: `0 ${theme.space.xxl}px ${theme.space.md}px`, display: "flex", flexDirection: "column", gap: 14 }}>
          <Field id="route-name" label="Name" error={errors.name}>
            {(control) => <Input {...control} aria-label="Route name" value={name} onChange={(e) => { setName(e.target.value); clear("name"); }} placeholder="e.g. Alps loop" />}
          </Field>

          <div style={{ display: "flex", gap: theme.space.lg }}>
            <Field id="route-start" label="Start date" error={errors.start_date} style={{ flex: 1, minWidth: 0 }}>
              {(control) => <Input {...control} aria-label="Start date" type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); clear("start_date", "end_date"); }} />}
            </Field>
            <Field id="route-end" label="End date (optional)" error={errors.end_date} style={{ flex: 1, minWidth: 0 }}>
              {(control) => <Input {...control} aria-label="End date (optional)" type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); clear("end_date"); }} />}
            </Field>
          </div>

          {teamOptions.length > 0 && (
            <Field id="route-team" label="Team (optional)">
              {(control) => (
                <Select {...control} aria-label="Team (optional)" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                  <option value="">No team</option>
                  {teamOptions.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
              )}
            </Field>
          )}

          <div>
            <SectionLabel>Start place</SectionLabel>
            {startLabel ? (
              <Panel style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: theme.space.md, padding: `${theme.space.md}px ${theme.space.lg}px` }}>
                <span style={{ minWidth: 0, overflowWrap: "anywhere", fontFamily: theme.font.ui, fontSize: theme.text.body, fontWeight: 700, color: theme.color.ink }}>▶ {startLabel}</span>
                <Button id="route-start-place" size="xs" onClick={() => setPicking("start")}>Change</Button>
              </Panel>
            ) : (
              <PickPlace id="route-start-place" error={errors.start} onClick={() => setPicking("start")}>+ Set start place</PickPlace>
            )}
          </div>

          <Checkbox checked={roundTrip} onChange={(on) => { setRoundTrip(on); clear("end"); }}>Round trip (end where you start)</Checkbox>

          {!roundTrip && (
            <div>
              <SectionLabel>End place</SectionLabel>
              {endLabel ? (
                <Panel style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: theme.space.md, padding: `${theme.space.md}px ${theme.space.lg}px` }}>
                  <span style={{ minWidth: 0, overflowWrap: "anywhere", fontFamily: theme.font.ui, fontSize: theme.text.body, fontWeight: 700, color: theme.color.ink }}>■ {endLabel}</span>
                  <Button id="route-end-place" size="xs" onClick={() => setPicking("end")}>Change</Button>
                </Panel>
              ) : (
                <PickPlace id="route-end-place" error={errors.end} onClick={() => setPicking("end")}>+ Set end place</PickPlace>
              )}
            </div>
          )}
        </div>

        <div style={{ position: "sticky", bottom: 0, background: theme.color.surface0, display: "flex", flexDirection: "column", gap: theme.space.md, padding: "14px 24px 22px" }}>
          {error && <FieldError style={{ textAlign: "right" }}>{error}</FieldError>}
          {question ?? (
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <Button ref={cancelRef} onClick={requestClose}>Cancel</Button>
              <Button type="submit" pending={pending} variant="primary">{saveLabel}</Button>
            </div>
          )}
        </div>
        </form>
    </ModalShell>
  );
}
