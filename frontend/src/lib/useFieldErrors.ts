import { useCallback, useEffect, useRef, useState } from "react";

/** The errors of a form, one per field, shown together.
 *
 * `fields` gives each field's control id, in reading order. Showing errors
 * moves the focus to the first one, after the render, so a section that had to
 * open for it is open by then. */
export function useFieldErrors<K extends string>(fields: Record<K, string>) {
  const [errors, setErrors] = useState<Partial<Record<K, string>>>({});
  const focusRef = useRef<string | null>(null);
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;

  useEffect(() => {
    if (focusRef.current == null) return;
    document.getElementById(focusRef.current)?.focus();
    focusRef.current = null;
  }, [errors]);

  /** Replaces the errors. Returns whether there are any. */
  const show = useCallback((next: Partial<Record<K, string | null>>): boolean => {
    const order = Object.keys(fieldsRef.current) as K[];
    const wrong = order.filter((key) => next[key]);
    focusRef.current = wrong.length > 0 ? fieldsRef.current[wrong[0]] : null;
    setErrors(Object.fromEntries(wrong.map((key) => [key, next[key]])) as Partial<Record<K, string>>);
    return wrong.length > 0;
  }, []);

  /** For a field that was just corrected. */
  const clear = useCallback((...keys: K[]) => {
    setErrors((old) => {
      if (!keys.some((key) => old[key])) return old;
      const next = { ...old };
      for (const key of keys) delete next[key];
      return next;
    });
  }, []);

  return { errors, show, clear };
}
