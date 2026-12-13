export class ApiError extends Error {
  constructor(public status: number, message: string, public data: any) { super(message); }
}

/** JSON fetch against the same-origin Worker. Throws ApiError on non-2xx, TypeError when offline. */
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: opts.body ? { "content-type": "application/json" } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/api/auth")) window.dispatchEvent(new Event("auth:expired"));
    throw new ApiError(res.status, data?.error ?? data?.message ?? `Request failed (${res.status})`, data);
  }
  return data as T;
}

export const errorMessage = (e: unknown) =>
  e instanceof ApiError ? e.message : e instanceof TypeError ? "No connection. Check your signal and try again." : "Something went wrong.";
