/* Which input came last, so a toast that appears later can tell whether the
 * person who caused it is still waiting at the keyboard. */
let keyboard = false;
let count = 0;
if (typeof document !== "undefined") {
  document.addEventListener("keydown", (e) => { if (!e.repeat) { keyboard = true; count += 1; } }, true);
  document.addEventListener("pointerdown", () => { keyboard = false; count += 1; }, true);
}

export interface InputMark { keyboard: boolean; count: number }

/** Take one when something is pressed. */
export const inputMark = (): InputMark => ({ keyboard, count });

/** Nothing was pressed since. */
export const nothingSince = (mark: InputMark): boolean => mark.count === count;

/** It was pressed on the keyboard, and nothing was pressed since. */
export const stillAtKeyboard = (mark: InputMark): boolean => mark.keyboard && nothingSince(mark);
