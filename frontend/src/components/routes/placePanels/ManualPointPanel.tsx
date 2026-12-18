import { useState } from "react";
import type { PlaceSelection } from "./placeSelection";
import Button from "../../ui/Button";
import { Input } from "../../ui/Input";
import { theme } from "../../../theme";

export default function ManualPointPanel({ onPick }: { onPick: (sel: PlaceSelection) => void }) {
  const [name, setName] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");

  function add() {
    const latN = Number(lat);
    const lngN = Number(lng);
    if (!name.trim() || lat.trim() === "" || lng.trim() === "" || Number.isNaN(latN) || Number.isNaN(lngN)) return;
    onPick({ name: name.trim(), lat: latN, lng: lngN });
  }

  return (
    <div style={{ display: "grid", gap: theme.space.md }}>
      <Input aria-label="Point name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
      <div style={{ display: "flex", gap: theme.space.md }}>
        <Input aria-label="Latitude" placeholder="Latitude" value={lat} onChange={(e) => setLat(e.target.value)} />
        <Input aria-label="Longitude" placeholder="Longitude" value={lng} onChange={(e) => setLng(e.target.value)} />
      </div>
      <Button variant="primary" onClick={add}>Add point</Button>
    </div>
  );
}
