/** The server's own minimum for a new password. */
const MIN_LENGTH = 8;

/** What is wrong with a new password, or null. */
export function passwordError(password: string): string | null {
  // Counted like the server does, in characters rather than UTF-16 units.
  return [...password].length < MIN_LENGTH ? `Use at least ${MIN_LENGTH} characters` : null;
}
