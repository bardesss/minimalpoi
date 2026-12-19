import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState } from "react";

/* How a form deep inside a dialog tells it that closing would drop something.
 * Several forms can say so at once, also ones that are out of view. */

/** What is asked before it is dropped. */
export interface DropQuestion {
  question: string;
  detail?: string;
  confirmLabel: string;
}

/** `null` when there is nothing to drop any more. */
type Report = (form: string, drops: "changes" | DropQuestion | null) => void;

/** Does nothing for a form that is not in a dialog that asks. */
export const UnsavedInputContext = createContext<Report>(() => {});

/** For the form. It no longer counts once `unsaved` is false or it is gone.
 * `about` is for something other than changes; keep it the same object. */
export function useUnsavedInput(unsaved: boolean, about?: DropQuestion): void {
  const form = useId();
  const report = useContext(UnsavedInputContext);
  useEffect(() => {
    if (!unsaved) return;
    report(form, about ?? "changes");
    return () => report(form, null);
  }, [form, report, unsaved, about]);
}

/** For the dialog: whether any form in it has unsaved input, what to ask when
 * it is not about changes alone, and the value for `UnsavedInputContext`. */
export function useUnsavedForms(): { unsaved: boolean; about: DropQuestion | undefined; report: Report } {
  const [forms, setForms] = useState<{ form: string; drops: "changes" | DropQuestion }[]>([]);
  const report = useCallback<Report>((form, drops) => {
    setForms((now) => [...now.filter((f) => f.form !== form), ...(drops ? [{ form, drops }] : [])]);
  }, []);
  const about = useMemo(() => {
    const own = forms.map((f) => f.drops).find((drops) => drops !== "changes");
    if (!own || !forms.some((f) => f.drops === "changes")) return own;
    return { ...own, detail: [own.detail, "Changes you did not save are dropped too."].filter(Boolean).join(" ") };
  }, [forms]);
  return { unsaved: forms.length > 0, about, report };
}
