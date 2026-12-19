import { createContext, useCallback, useContext, useEffect, useId, useState } from "react";

/* How a form deep inside a dialog tells it that closing would drop something.
 * Several forms can say so at once, also ones that are out of view. */

type Report = (form: string, unsaved: boolean) => void;

/** Does nothing for a form that is not in a dialog that asks. */
export const UnsavedInputContext = createContext<Report>(() => {});

/** For the form. It no longer counts once `unsaved` is false or it is gone. */
export function useUnsavedInput(unsaved: boolean): void {
  const form = useId();
  const report = useContext(UnsavedInputContext);
  useEffect(() => {
    if (!unsaved) return;
    report(form, true);
    return () => report(form, false);
  }, [form, report, unsaved]);
}

/** For the dialog: whether any form in it has unsaved input, and the value for
 * `UnsavedInputContext` around them. */
export function useUnsavedForms(): { unsaved: boolean; report: Report } {
  const [forms, setForms] = useState<string[]>([]);
  const report = useCallback<Report>((form, unsaved) => {
    setForms((now) => (unsaved ? [...now, form] : now.filter((f) => f !== form)));
  }, []);
  return { unsaved: forms.length > 0, report };
}
