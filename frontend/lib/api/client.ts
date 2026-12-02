import { ApiError, retrySeconds } from "@/lib/errors";
let refreshInFlight: Promise<void> | null = null;
async function decode(response: Response): Promise<unknown> {
  if (response.status === 204) return null;
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { detail: "The service returned an unreadable response." };
  }
}
async function refreshSession() {
  const r = await fetch("/api/session", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    cache: "no-store",
  });
  if (!r.ok) {
    window.dispatchEvent(new Event("session-expired"));
    throw new ApiError(r.status, await decode(r));
  }
  const me = await fetch("/api/backend/users/me/", { cache: "no-store" });
  if (!me.ok) {
    window.dispatchEvent(new Event("session-expired"));
    throw new ApiError(me.status, await decode(me));
  }
  window.dispatchEvent(
    new CustomEvent("session-user", { detail: await decode(me) }),
  );
}
export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
  retry = true,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/backend${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(503, {
      detail: "Unable to reach the service. Check your connection and retry.",
    });
  }
  if (response.status === 401 && retry && !path.startsWith("/auth/")) {
    refreshInFlight ??= refreshSession().finally(() => {
      refreshInFlight = null;
    });
    await refreshInFlight;
    return request<T>(path, method, body, false);
  }
  const data = await decode(response);
  if (!response.ok) {
    if (response.status === 403)
      window.dispatchEvent(new Event("permissions-changed"));
    throw new ApiError(
      response.status,
      data,
      retrySeconds(response.headers.get("Retry-After")),
    );
  }
  if (method !== "GET") window.dispatchEvent(new Event("api-updated"));
  return data as T;
}
export async function sessionRequest(
  method: "POST" | "DELETE",
  body?: unknown,
): Promise<void> {
  const response = await fetch("/api/session", {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok)
    throw new ApiError(
      response.status,
      await decode(response),
      retrySeconds(response.headers.get("Retry-After")),
    );
}
