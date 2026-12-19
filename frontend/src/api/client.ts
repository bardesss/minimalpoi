export class ApiError extends Error {
  status: number;
  /** What a 422 says per field, by the name the API uses. Empty otherwise. */
  fields: Record<string, string>;
  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.fields = fields;
    this.name = "ApiError";
    this.status = status;
  }
}

/** The server's errors, to show at their fields: only when the form has a place
 * for each of them, otherwise null and the message belongs to the whole form. */
export function fieldErrorsOf<K extends string>(error: unknown, known: readonly K[]): Partial<Record<K, string>> | null {
  if (!(error instanceof ApiError)) return null;
  const names = Object.keys(error.fields);
  if (names.length === 0 || !names.every((name) => (known as readonly string[]).includes(name))) return null;
  return error.fields as Partial<Record<K, string>>;
}

type UnauthorizedHandler = () => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

/** Register the callback fired when an authenticated request comes back 401.
 * AuthContext uses it to drop the signed-in user, so a session that died
 * server-side (expired cookie, bumped token_version, a cookie the browser
 * refused to store) lands on the login page instead of leaving every query
 * retrying against a session that no longer exists. Pass null to clear. */
export function setUnauthorizedHandler(fn: UnauthorizedHandler | null): void {
  unauthorizedHandler = fn;
}

// Paths where a 401 is an ordinary answer rather than a dead session: the auth
// endpoints (a wrong password, or the bootstrap probe while signed out) and the
// public share links, whose visitors have no session to end.
const SESSION_EXEMPT_PREFIXES = ["/api/auth/", "/api/public/"];

function notifyIfSessionLost(path: string, status: number): void {
  if (status !== 401) return;
  if (SESSION_EXEMPT_PREFIXES.some((prefix) => path.startsWith(prefix))) return;
  unauthorizedHandler?.();
}

interface ValidationItem {
  loc?: unknown[];
  msg?: unknown;
}

/** The message to show for an error body: a string `detail`; for a pydantic
 * 422 list, "<field>: <msg>" of the first item plus " (+N more)"; slowapi's
 * 429 `error`; otherwise null (the caller falls back to statusText). */
function errorMessage(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const { detail, error } = data as { detail?: unknown; error?: unknown };
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as ValidationItem;
    if (typeof first?.msg === "string") {
      const field = Array.isArray(first.loc) && first.loc.length > 0 ? String(first.loc[first.loc.length - 1]) : "";
      const more = detail.length > 1 ? ` (+${detail.length - 1} more)` : "";
      return `${field ? `${field}: ` : ""}${first.msg}${more}`;
    }
  }
  if (typeof error === "string") return error;
  return null;
}

function fieldMessages(data: unknown): Record<string, string> {
  const detail = (data as { detail?: unknown } | null)?.detail;
  if (!Array.isArray(detail)) return {};
  const fields: Record<string, string> = {};
  for (const item of detail as ValidationItem[]) {
    const name = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : undefined;
    if (typeof name !== "string" || typeof item.msg !== "string") continue;
    fields[name] ??= item.msg.replace(/^Value error, /, "");
  }
  return fields;
}

async function toApiError(path: string, res: Response): Promise<ApiError> {
  let detail = res.statusText;
  let fields: Record<string, string> = {};
  try {
    const body: unknown = await res.json();
    detail = errorMessage(body) ?? detail;
    fields = fieldMessages(body);
  } catch {
    // non-JSON error body; keep statusText
  }
  notifyIfSessionLost(path, res.status);
  return new ApiError(res.status, detail, fields);
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body !== undefined && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(path, { ...init, headers, credentials: "include" });
  if (!res.ok) throw await toApiError(path, res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

// Downloads (backup, exports) can't go through apiFetch — they want the raw body,
// not parsed JSON — but they should still share its credential handling and its
// `detail`-extracting error path instead of surfacing a bare statusText.
export async function fetchBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  const res = await fetch(path, { ...init, headers: new Headers(init.headers), credentials: "include" });
  if (!res.ok) throw await toApiError(path, res);
  return res.blob();
}
