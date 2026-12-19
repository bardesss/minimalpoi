import { useState } from "react";
import { useUnsavedInput } from "./unsavedInput";

/** A form over stored values: what the user typed lies on top of what is stored.
 * Two settings forms share one query, so a save in one brings new stored values
 * to the other, and those must not replace what is typed there. */
export function useSettingsForm<F extends object>(stored: F | undefined) {
  const [edits, setEdits] = useState<Partial<F>>({});
  // Typing the stored value again leaves an edit that changes nothing.
  useUnsavedInput(stored != null && (Object.keys(edits) as (keyof F)[]).some((key) => edits[key] !== stored[key]));
  return {
    form: stored && { ...stored, ...edits },
    set: (patch: Partial<F>) => setEdits((now) => ({ ...now, ...patch })),
    /** `sent` is the form as it was saved: what was typed since then stays. */
    saved: (sent: F) => setEdits((now) => {
      const left = { ...now };
      for (const key of Object.keys(now) as (keyof F)[]) if (now[key] === sent[key]) delete left[key];
      return left;
    }),
  };
}
