import { ApiError } from "../api/client";

/** How long a message about something that went wrong stays. */
export const ERROR_MS = 8000;

/** The end of "Couldn't do this": the server's reason, or else the likely one.
 * A proxy can refuse without a message. */
export const because = (e: unknown): string =>
  e instanceof ApiError ? `: ${e.message || `the server answered ${e.status}`}` : ". Check your connection and try again.";
