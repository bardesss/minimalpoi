import { useState } from "react";
import type { PlaceSelection } from "./placeSelection";
import Button from "../../ui/Button";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";
import { coordError, parseCoord } from "../../../lib/geo";
import { useFieldErrors } from "../../../lib/useFieldErrors";
import { theme } from "../../../theme";

export default function ManualPointPanel({ onPick }: { onPick: (sel: PlaceSelection) => void }) {
  const [name, setName] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const { errors, show, clear } = useFieldErrors({ name: "point-name", lat: "point-lat", lng: "point-lng" });

  function add() {
    const latN = parseCoord(lat);
    const lngN = parseCoord(lng);
    const wrong = {
      name: name.trim() === "" ? "Give the point a name" : null,
      lat: coordError(lat, "lat"),
      lng: coordError(lng, "lng"),
    };
    if (show(wrong) || latN === null || lngN === null) return;
    onPick({ name: name.trim(), lat: latN, lng: lngN });
  }

  return (
    <div style={{ display: "grid", gap: theme.space.lg }}>
      <Field id="point-name" label="Point name" error={errors.name}>
        {(control) => <Input {...control} value={name} onChange={(e) => { setName(e.target.value); clear("name"); }} />}
      </Field>
      <div style={{ display: "flex", gap: theme.space.md }}>
        <Field id="point-lat" label="Latitude" error={errors.lat} style={{ flex: 1, minWidth: 0 }}>
          {(control) => <Input {...control} mono placeholder="52.3676" value={lat} onChange={(e) => { setLat(e.target.value); clear("lat"); }} />}
        </Field>
        <Field id="point-lng" label="Longitude" error={errors.lng} style={{ flex: 1, minWidth: 0 }}>
          {(control) => <Input {...control} mono placeholder="4.9041" value={lng} onChange={(e) => { setLng(e.target.value); clear("lng"); }} />}
        </Field>
      </div>
      <Button variant="primary" onClick={add}>Add point</Button>
    </div>
  );
}
