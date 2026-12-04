// Browser-side helper for calling the app's API. Always resolves (never throws)
// and always returns a staff-friendly message on failure.

export type ApiResult<T> = { ok: true; data: T } | { ok: false; message: string };

const OFFLINE = "Can't reach the system right now. Check the connection and try again.";
const GENERIC = "Something went wrong. Please try again.";

export async function api<T>(url: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      return { ok: false, message: GENERIC };
    }
    const r = json as Partial<{ ok: boolean; data: T; message: string }>;
    if (r && r.ok === true) return { ok: true, data: r.data as T };
    return { ok: false, message: typeof r?.message === "string" ? r.message : GENERIC };
  } catch {
    return { ok: false, message: OFFLINE };
  }
}
