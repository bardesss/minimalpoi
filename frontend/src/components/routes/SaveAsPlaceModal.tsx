import { useRef, useState } from "react";
import type { Category, RouteNode } from "../../types/api";
import { useCheckDuplicate, useCreatePoi } from "../../queries/hooks";
import { roundCoord } from "../../lib/geo";
import PoiFormModal from "../PoiFormModal";

// Turns an ad-hoc route point into a saved place. It goes through the normal
// place form rather than creating a POI straight from the node, so the stop
// gets the same duplicate check, category picker and enrichment as a place
// added from the map. The caller links the node to the new POI; the backend
// re-snapshots name/lat/lng from it on that PATCH, so nothing drifts.
export default function SaveAsPlaceModal({
  node,
  categories,
  onSaved,
  onClose,
}: {
  node: RouteNode;
  categories: Category[];
  onSaved: (poiId: number) => void;
  onClose: () => void;
}) {
  const createPoi = useCreatePoi();
  const checkDuplicate = useCheckDuplicate();
  const [duplicateId, setDuplicateId] = useState<number | null>(null);
  const dupSeqRef = useRef(0);

  // Only the latest check may set the banner; an older, slower response is dropped.
  async function runDuplicateCheck(body: { name: string; lat: number; lng: number; source_url?: string | null }) {
    const seq = ++dupSeqRef.current;
    try {
      const res = await checkDuplicate.mutateAsync(body);
      if (seq === dupSeqRef.current) setDuplicateId(res.duplicate_id);
    } catch {
      // Advisory only: a failed check just leaves the banner as it was.
    }
  }

  return (
    <PoiFormModal
      mode="add"
      initial={{
        name: node.name,
        address: null,
        city: null,
        country_code: null,
        lat: roundCoord(node.lat),
        lng: roundCoord(node.lng),
        category_id: null,
        tags: [],
        notes: null,
        phone: null,
        email: null,
        website: null,
        image_url: null,
      }}
      categories={categories}
      coords={null}
      onSubmit={async (payload) => {
        const created = await createPoi.mutateAsync(payload);
        onSaved(created.id);
      }}
      onClose={onClose}
      onCheckDuplicate={runDuplicateCheck}
      duplicateId={duplicateId}
    />
  );
}
