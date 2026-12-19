/* What the signed-in person could still do (an Undo button) must not be left
 * for the next one at the same screen. */
const listeners = new Set<() => void>();

export function onSessionEnd(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function sessionEnded(): void {
  for (const listener of [...listeners]) listener();
}
