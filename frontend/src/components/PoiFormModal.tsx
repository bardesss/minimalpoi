import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Category, PlaceSearchResult, PoiCreate, PoiDraft, TagInfo } from "../types/api";
import { ApiError, fieldErrorsOf } from "../api/client";
import { theme } from "../theme";
import { useIsMobile } from "../lib/useMediaQuery";
import { useSidebarWidth } from "../lib/layout";
import { useMapInset } from "../map/useMapInsets";
import { coordError, parseCoord, parseCoordPair, roundCoord } from "../lib/geo";
import { useFieldErrors } from "../lib/useFieldErrors";
import PhoneInput from "./PhoneInput";
import TagInput from "./TagInput";
import { ImagePicker } from "./poiForm/ImagePicker";
import { EnrichSection } from "./poiForm/EnrichSection";
import { PlaceSearchSection } from "./poiForm/PlaceSearchSection";
import Button from "./ui/Button";
import ConfirmBar from "./ui/ConfirmBar";
import { Field, FieldError, FieldLabel } from "./ui/Field";
import { Input, Select, Textarea } from "./ui/Input";
import ModalShell from "./ui/ModalShell";
import CloseButton from "./ui/CloseButton";

export interface PoiFormInitial {
  name: string;
  address: string | null;
  city: string | null;
  country_code: string | null;
  lat: number;
  lng: number;
  category_id: number | null;
  tags: string[];
  notes: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  image_url: string | null;
}

/** Each field that can show an error, by the API's name for it, in the order of the form. */
const FIELD_IDS = {
  name: "poi-name", address: "poi-address", lat: "poi-lat", lng: "poi-lng",
  email: "poi-email", website: "poi-website", notes: "poi-notes",
};
const FIELDS = Object.keys(FIELD_IDS) as (keyof typeof FIELD_IDS)[];

const nn = (s: string) => (s.trim() === "" ? null : s.trim());

export default function PoiFormModal({
  mode,
  initial,
  categories,
  coords,
  onSubmit,
  onClose,
  onCheckDuplicate,
  duplicateId,
  onEnrich,
  onSearchPlaces,
  onPickPlace,
  onUploadImage,
  getMapCenter,
  onPickingChange,
  tagSuggestions = [],
  onLocated,
  onCoordsChange,
  coversMap,
}: {
  mode: "add" | "edit";
  initial: PoiFormInitial | null;
  categories: Category[];
  tagSuggestions?: TagInfo[];
  coords: { lng: number; lat: number } | null;
  onSubmit: (payload: PoiCreate) => void | Promise<void>;
  onClose: () => void;
  onCheckDuplicate: (body: { name: string; lat: number; lng: number; source_url?: string | null }) => void | Promise<void>;
  duplicateId: number | null;
  onEnrich?: (url: string) => Promise<PoiDraft>;
  onSearchPlaces?: (query: string) => Promise<PlaceSearchResult[]>;
  onPickPlace?: (placeId: string) => Promise<PoiDraft>;
  onUploadImage?: (file: File) => Promise<{ url: string }>;
  /** Centre of the map behind the form. Without it the form offers no picking on the map. */
  getMapCenter?: () => { lng: number; lat: number } | null;
  /** Picking on the map started or ended, for whatever covers the map to make
   * room. Closing the form ends it too, without a call. */
  onPickingChange?: (picking: boolean) => void;
  onLocated?: (c: { lat: number; lng: number }) => void;
  /** Valid parsed coordinates, or null, every time the lat/lng fields change. */
  onCoordsChange?: (c: { lat: number; lng: number } | null) => void;
  /** Desktop only: the sidebar is collapsed, so the docked panel sits over the map. */
  coversMap?: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [categoryId, setCategoryId] = useState<string>(initial?.category_id != null ? String(initial.category_id) : "");
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [address, setAddress] = useState(initial?.address ?? "");
  // City + country code are not edited directly; they ride along from
  // enrichment (or the existing place in edit mode) so the card can show them.
  const [city, setCity] = useState<string | null>(initial?.city ?? null);
  const [countryCode, setCountryCode] = useState<string | null>(initial?.country_code ?? null);
  const [lat, setLat] = useState(initial ? String(initial.lat) : coords ? String(coords.lat) : "");
  const [lng, setLng] = useState(initial ? String(initial.lng) : coords ? String(coords.lng) : "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [website, setWebsite] = useState(initial?.website ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");

  const [imageUrl, setImageUrl] = useState<string | null>(initial?.image_url ?? null);
  // Set by enrichment / place search drafts; sent on create and the duplicate check.
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [fieldSources, setFieldSources] = useState<Record<string, string>>({});
  const [enrichHost, setEnrichHost] = useState<string | null>(null);
  const [filledCount, setFilledCount] = useState(0);

  const [saving, setSaving] = useState(false);
  const { errors, show: showErrors, clear: clearErrors } = useFieldErrors(FIELD_IDS);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Controls the mobile "Edit coordinates" disclosure so a coordinate-related
  // save error is visible instead of hidden behind the closed <details>.
  const [coordsOpen, setCoordsOpen] = useState(false);

  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const canLocate = typeof navigator !== "undefined" && "geolocation" in navigator && window.isSecureContext !== false;

  // Guards the geolocation callbacks (which can resolve after the form has
  // unmounted) against updating state or calling onLocated post-unmount.
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Mobile "pick on map" (add mode only): collapses the sheet to a peek so
  // the already-pannable map behind it is visible, under a fixed crosshair.
  const [pickStarted, setPickStarted] = useState(false);
  const isMobile = useIsMobile();
  // Turned to desktop width, where a click on the map does it, the form is back.
  const picking = pickStarted && isMobile;
  function setPicking(next: boolean) {
    setPickStarted(next);
    onPickingChange?.(next);
  }
  const useThisLocationRef = useRef<HTMLButtonElement>(null);
  const pickOnMapRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Tracks the previous `picking` value so the focus effect below can tell an
  // actual true→false transition apart from the initial mount (where picking
  // starts false and there's no "Pick on map" button to steal focus from yet).
  const wasPickingRef = useRef(picking);

  // Moves focus into/out of pick mode so keyboard/AT users aren't dropped to
  // <body> when the focused button unmounts (the sheet swaps its whole body).
  useEffect(() => {
    if (picking) {
      useThisLocationRef.current?.focus();
    } else if (wasPickingRef.current) {
      // No such button at desktop width.
      (pickOnMapRef.current ?? cancelRef.current)?.focus();
    }
    wasPickingRef.current = picking;
  }, [picking]);

  const isAdd = mode === "add";
  const sidebarWidth = useSidebarWidth();

  // Click-to-place / map-center updates flow in via `coords`: always in add
  // mode, and on desktop (where the docked form sits over the interactive
  // map) in edit mode too. Mobile edit stays a modal sheet with no map
  // interaction behind it, so it doesn't pick up `coords`. Each one counts
  // once: turning a phone must not undo what was typed or picked since.
  const seenCoordsRef = useRef<typeof coords>(null);
  useEffect(() => {
    if (coords === seenCoordsRef.current) return;
    seenCoordsRef.current = coords;
    if (coords && (mode === "add" || !isMobile)) {
      setLat(String(roundCoord(coords.lat)));
      setLng(String(roundCoord(coords.lng)));
    }
  }, [coords, mode, isMobile]);

  // Latest-callback ref (as MapView does for its map-instance callbacks) so
  // the effect below depends only on [lat, lng]. AppShell (Task 3) passes an
  // inline arrow that sets state with a fresh object on every call; if that
  // callback were itself a dependency, each render would hand the effect a
  // new function identity, re-firing it, calling setState again, and looping.
  const onCoordsChangeRef = useRef(onCoordsChange);
  onCoordsChangeRef.current = onCoordsChange;

  // Reports the currently-parsed, in-range coordinates (or null) so a parent
  // can mirror them onto a draggable map pin. Not called on unmount — the
  // parent clears its own pin when it closes the form.
  useEffect(() => {
    if (!onCoordsChangeRef.current) return;
    const latNum = parseCoord(lat);
    const lngNum = parseCoord(lng);
    const valid = latNum !== null && lngNum !== null && latNum >= -90 && latNum <= 90 && lngNum >= -180 && lngNum <= 180;
    onCoordsChangeRef.current(valid ? { lat: latNum, lng: lngNum } : null);
  }, [lat, lng]);

  // Dirty = any user-visible field differs from what the form opened with. In
  // add mode lat/lng are excluded: they are seeded/updated by map clicks and
  // aren't something the user typed.
  const signature = JSON.stringify([
    name, categoryId, tags, address, city, countryCode, isAdd ? null : [lat, lng], phone, email, website, notes, imageUrl, sourceUrl,
  ]);
  const baselineRef = useRef(signature);
  const isDirty = signature !== baselineRef.current;
  const [askingDiscard, setAskingDiscard] = useState(false);
  const discardRef = useRef<HTMLDivElement>(null);
  const requestClose = () => {
    if (!isDirty) onClose();
    // Asked already, and closing again from outside the question: back to it.
    else if (askingDiscard) discardRef.current?.querySelector("button")?.focus();
    else setAskingDiscard(true);
  };
  function keepEditing() {
    flushSync(() => setAskingDiscard(false));
    // ConfirmBar returns the focus, unless it came from a button it replaced.
    if (document.activeElement === document.body) (picking ? useThisLocationRef : cancelRef).current?.focus();
  }
  // Takes the place of the buttons at the bottom, which stay in view however
  // far the form is scrolled.
  const discardQuestion = askingDiscard && (
    <div ref={discardRef}>
      <ConfirmBar question="Discard changes?" confirmLabel="Discard" onConfirm={onClose} onCancel={keepEditing} />
    </div>
  );
  // On desktop the docked panel covers the map's left edge only when the
  // sidebar it replaces is collapsed (`coversMap`); otherwise it sits beside
  // the sidebar and the map needs no extra inset.
  useMapInset("poi-form", !isMobile && coversMap ? { left: sidebarWidth } : null);

  function applyDraft(draft: PoiDraft, source: string | null) {
    if (draft.name != null) setName(draft.name);
    if (draft.address != null) setAddress(draft.address);
    if (draft.city != null) setCity(draft.city);
    if (draft.country_code != null) setCountryCode(draft.country_code);
    if (draft.lat != null) setLat(String(roundCoord(draft.lat)));
    if (draft.lng != null) setLng(String(roundCoord(draft.lng)));
    if (draft.phone != null) setPhone(draft.phone);
    if (draft.website != null) setWebsite(draft.website);
    if (draft.description != null) setNotes(draft.description);
    if (draft.image_url != null) setImageUrl(draft.image_url);
    if (draft.source_url != null) setSourceUrl(draft.source_url);
    setFieldSources(draft.field_sources);
    setFilledCount(Object.keys(draft.field_sources).length);
    setEnrichHost(source);
  }

  const caption = (field: string) =>
    fieldSources[field] ? (
      <span style={{ fontFamily: theme.font.mono, fontSize: theme.text.small, color: theme.color.inkMuted }}>from {fieldSources[field]}</span>
    ) : null;

  const wrongFields = () => ({
    name: name.trim() === "" ? "Give the place a name" : null,
    lat: coordError(lat, "lat"),
    lng: coordError(lng, "lng"),
  });

  /** Shows the errors, if any, and opens the section they are in on a phone. */
  function reject(next: Parameters<typeof showErrors>[0]): boolean {
    if (next.lat || next.lng) setCoordsOpen(true);
    return showErrors(next);
  }

  // A pin drag, a pasted pair and a lookup correct these too, not only typing.
  useEffect(() => {
    const wrong = wrongFields();
    clearErrors(...(["name", "lat", "lng"] as const).filter((key) => !wrong[key]));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads exactly these three
  }, [name, lat, lng, clearErrors]);

  async function submit() {
    if (uploading) return;
    const latNum = parseCoord(lat);
    const lngNum = parseCoord(lng);
    setSaveError(null);
    if (reject(wrongFields()) || latNum === null || lngNum === null) return;
    const payload: PoiCreate = {
      name: name.trim(),
      address: nn(address),
      city,
      country_code: countryCode,
      lat: latNum,
      lng: lngNum,
      category_id: categoryId === "" ? null : Number(categoryId),
      tags,
      notes: nn(notes),
      phone: nn(phone),
      email: nn(email),
      website: nn(website),
      image_url: imageUrl,
      ...(sourceUrl ? { source_url: sourceUrl } : {}),
    };
    setSaving(true);
    try {
      await onSubmit(payload);
    } catch (err) {
      const atFields = fieldErrorsOf(err, FIELDS);
      if (atFields) reject(atFields);
      else setSaveError(err instanceof ApiError ? err.message : "Couldn't save the place. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  // `lat`/`lng` state hasn't updated yet right after a caller sets it (e.g.
  // just before this runs), so an explicit `{ lat, lng }` lets locate/pick
  // check duplicates against the new coordinates instead of the stale ones.
  function maybeCheckDuplicate(explicit?: { lat: number; lng: number }) {
    if (mode !== "add" || !name.trim()) return;
    const latNum = explicit ? explicit.lat : parseCoord(lat);
    const lngNum = explicit ? explicit.lng : parseCoord(lng);
    if (latNum === null || lngNum === null) return;
    // The check is advisory: a failure must not surface as an unhandled rejection.
    Promise.resolve(onCheckDuplicate({ name: name.trim(), lat: latNum, lng: lngNum, ...(sourceUrl ? { source_url: sourceUrl } : {}) })).catch(() => {});
  }

  function confirmPick() {
    const c = getMapCenter?.();
    if (c) {
      const rLat = roundCoord(c.lat);
      const rLng = roundCoord(c.lng);
      setLat(String(rLat));
      setLng(String(rLng));
      setPicking(false);
      maybeCheckDuplicate({ lat: rLat, lng: rLng });
    } else {
      setPicking(false);
    }
  }

  function cancelPick() {
    setPicking(false);
  }

  function useMyLocation() {
    setLocating(true);
    setLocateError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!mountedRef.current) return;
        const rLat = roundCoord(pos.coords.latitude);
        const rLng = roundCoord(pos.coords.longitude);
        setLat(String(rLat));
        setLng(String(rLng));
        setLocateError(null);
        setLocating(false);
        onLocated?.({ lat: rLat, lng: rLng });
        maybeCheckDuplicate({ lat: rLat, lng: rLng });
      },
      (err) => {
        if (!mountedRef.current) return;
        setLocating(false);
        setLocateError(
          err.code === 1
            ? "Location permission was denied."
            : err.code === 3
            ? "Finding your location timed out."
            : "Couldn't find your location.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  }

  return (
    <ModalShell
      {...(picking ? { label: "Pick a location on the map" } : { labelledBy: "poi-form-title" })}
      onClose={requestClose}
      layout="docked"
      // On a phone the map stays in use behind the form while adding (pick on
      // map), and is covered while editing.
      modal={!isAdd}
      desktopWidth={sidebarWidth}
      zIndex={2000}
      cardClassName="poi-scroll"
      cardStyle={picking ? { maxHeight: "none", overflowY: "visible" } : undefined}
      afterCard={picking && (
        <div
          aria-hidden="true"
          style={{ position: "fixed", top: "50%", left: "50%", transform: "translate(-50%, -50%)", width: 28, height: 28, pointerEvents: "none", zIndex: 2001 }}
        >
          <div style={{ position: "absolute", top: "50%", left: 0, right: 0, height: 4, marginTop: -2, background: theme.color.ink, border: `1px solid ${theme.color.surface0}` }} />
          <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 4, marginLeft: -2, background: theme.color.ink, border: `1px solid ${theme.color.surface0}` }} />
          <div style={{ position: "absolute", top: "50%", left: "50%", width: 12, height: 12, marginTop: -6, marginLeft: -6, background: theme.color.ink, border: `2px solid ${theme.color.surface0}` }} />
        </div>
      )}
    >
      {picking ? (
        <div style={{ display: "flex", flexDirection: "column", gap: theme.space.md, padding: "18px 24px" }}>
          <p style={{ margin: 0, fontSize: theme.text.small, fontWeight: 700, color: theme.color.ink }}>Pan the map so the crosshair marks the spot.</p>
          {discardQuestion || (
            <div style={{ display: "flex", gap: 10 }}>
              <Button onClick={cancelPick} style={{ flex: 1, minHeight: 44 }}>Cancel</Button>
              <Button ref={useThisLocationRef} onClick={confirmPick} variant="primary" style={{ flex: 1, minHeight: 44 }}>Use this location</Button>
            </div>
          )}
        </div>
      ) : (
      <>
      <div style={{ position: "sticky", top: 0, background: theme.color.surface0, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "22px 24px 16px", zIndex: 2 }}>
        <h2 id="poi-form-title" style={{ margin: 0, fontSize: theme.text.title, fontWeight: 700, fontFamily: theme.font.cond, letterSpacing: ".01em" }}>{mode === "add" ? "Add a new place" : "Edit place"}</h2>
        <CloseButton onClick={requestClose} size={isMobile ? 44 : 30} />
      </div>

      <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div style={{ padding: `0 ${theme.space.xxl}px ${theme.space.md}px`, display: "flex", flexDirection: "column", gap: 14 }}>
        {isAdd && onSearchPlaces && (
          <PlaceSearchSection onSearchPlaces={onSearchPlaces} onPickPlace={onPickPlace} onApplyDraft={applyDraft} />
        )}

        {isAdd && onEnrich && (
          <EnrichSection onEnrich={onEnrich} onApplyDraft={applyDraft} filledCount={filledCount} enrichHost={enrichHost} />
        )}

        <ImagePicker imageUrl={imageUrl} onImageUrl={setImageUrl} onUploadingChange={setUploading} onUploadImage={onUploadImage} mobile={isMobile} />

        {duplicateId != null && (
          <div role="status" style={{ padding: "10px 12px", borderRadius: theme.radius.input, background: theme.color.rail, border: `1px solid ${theme.color.line}`, color: theme.color.ink, fontSize: theme.text.small }}>
            This looks like a possible duplicate of an existing place. You can still save it.
          </div>
        )}

        <div>
          <Field id="poi-name" label="Name" error={errors.name}>
            {(control) => <Input {...control} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => maybeCheckDuplicate()} placeholder="e.g. Café Modern" />}
          </Field>
          {caption("name")}
        </div>

        <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: theme.space.lg }}>
          <Field id="poi-category" label="Category" style={{ flex: 1 }}>
            {(control) => (
              <Select {...control} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Uncategorized</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            )}
          </Field>
          <div style={{ flex: 1 }}>
            <FieldLabel htmlFor="poi-tags">Tags</FieldLabel>
            <TagInput inputId="poi-tags" value={tags} onChange={setTags} suggestions={tagSuggestions} />
          </div>
        </div>

        <div>
          <Field id="poi-address" label="Address" error={errors.address}>
            {(control) => <Input {...control} value={address} onChange={(e) => { setAddress(e.target.value); clearErrors("address"); }} placeholder="Street 12, Amsterdam" />}
          </Field>
          {caption("address")}
        </div>

        {(() => {
          const coordFields = (
            <div style={{ display: "flex", gap: theme.space.lg }}>
              <div style={{ flex: 1 }}>
                <Field id="poi-lat" label="Latitude" error={errors.lat}>
                  {(control) => (
                    <Input
                      {...control}
                      mono
                      value={lat}
                      onChange={(e) => {
                        setSaveError(null);
                        const pair = parseCoordPair(e.target.value);
                        if (pair) {
                          setLat(String(pair.lat));
                          setLng(String(pair.lng));
                        } else {
                          setLat(e.target.value);
                        }
                      }}
                      onBlur={() => maybeCheckDuplicate()}
                      placeholder="52.3676"
                    />
                  )}
                </Field>
                {caption("lat")}
              </div>
              <div style={{ flex: 1 }}>
                <Field id="poi-lng" label="Longitude" error={errors.lng}>
                  {(control) => <Input {...control} mono value={lng} onChange={(e) => { setSaveError(null); setLng(e.target.value); }} onBlur={() => maybeCheckDuplicate()} placeholder="4.9041" />}
                </Field>
                {caption("lng")}
              </div>
            </div>
          );
          const locateButton = isAdd && canLocate && (
            <Button onClick={useMyLocation} pending={locating} pendingLabel="Locating…" style={{ alignSelf: "flex-start", minHeight: isMobile ? 44 : undefined }}>
              Use my location
            </Button>
          );
          const locateStatus = locateError && (
            <FieldError role="status">{locateError}</FieldError>
          );
          if (isMobile) {
            const hasCoords = lat !== "" && lng !== "";
            const latNum = Number(lat);
            const lngNum = Number(lng);
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: theme.space.md }}>
                <span style={{ fontFamily: theme.font.mono, fontSize: theme.text.body, color: theme.color.inkMuted }}>
                  {hasCoords && Number.isFinite(latNum) && Number.isFinite(lngNum)
                    ? `${latNum.toFixed(5)}, ${lngNum.toFixed(5)}`
                    : "No location yet"}
                </span>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  {locateButton}
                  {isAdd && getMapCenter && (
                    <Button ref={pickOnMapRef} onClick={() => setPicking(true)} style={{ alignSelf: "flex-start", minHeight: 44 }}>Pick on map</Button>
                  )}
                </div>
                {locateStatus}
                <details open={coordsOpen} onToggle={(e) => setCoordsOpen(e.currentTarget.open)}>
                  <summary style={{ fontSize: theme.text.small, fontWeight: 700, color: theme.color.ink, cursor: "pointer" }}>Edit coordinates</summary>
                  <div style={{ marginTop: 10 }}>{coordFields}</div>
                </details>
              </div>
            );
          }
          return (
            <>
              {coordFields}
              {getMapCenter && (
                <p style={{ margin: "-6px 0 0", fontSize: theme.text.small, color: theme.color.inkMuted }}>
                  Click the map or drag the pin to set the location.
                </p>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: theme.space.md }}>
                {locateButton}
                {locateStatus}
              </div>
            </>
          );
        })()}

        <div>
          <FieldLabel htmlFor="poi-phone">Phone</FieldLabel>
          <PhoneInput id="poi-phone" value={phone} onChange={setPhone} />
          {caption("phone")}
        </div>

        <Field id="poi-email" label="Email" error={errors.email}>
          {(control) => <Input {...control} type="email" value={email} onChange={(e) => { setEmail(e.target.value); clearErrors("email"); }} placeholder="name@example.com" />}
        </Field>

        <div>
          <Field id="poi-website" label="Website" error={errors.website}>
            {(control) => <Input {...control} type="url" inputMode="url" value={website} onChange={(e) => { setWebsite(e.target.value); clearErrors("website"); }} placeholder="https://…" />}
          </Field>
          {caption("website")}
        </div>

        <Field id="poi-notes" label="Notes" error={errors.notes}>
          {(control) => <Textarea {...control} rows={3} value={notes} onChange={(e) => { setNotes(e.target.value); clearErrors("notes"); }} placeholder="Anything worth remembering…" />}
        </Field>
      </div>

      <div style={{ position: "sticky", bottom: 0, background: theme.color.surface0, display: "flex", flexDirection: "column", gap: theme.space.md, padding: "14px 24px 22px" }}>
        {saveError && (
          <FieldError style={{ textAlign: "right" }}>{saveError}</FieldError>
        )}
        {discardQuestion || (
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <Button ref={cancelRef} onClick={requestClose}>Cancel</Button>
            <Button type="submit" disabled={uploading} pending={saving} pendingLabel="Saving…" variant="primary">{mode === "add" ? "Add place" : "Save changes"}</Button>
          </div>
        )}
      </div>
      </form>
      </>
      )}
    </ModalShell>
  );
}
