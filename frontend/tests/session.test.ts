import { it, expect, vi, afterEach } from "vitest";
import { request, sessionRequest } from "@/lib/api/client";
import { user } from "./fixtures";
afterEach(() => vi.unstubAllGlobals());
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
it("refreshes once for concurrent failures, reloads current user, and retries with no browser token", async () => {
  let refreshed = false;
  const fetcher = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/session") {
        await new Promise((r) => setTimeout(r, 5));
        refreshed = true;
        return json({ authenticated: true });
      }
      if (url === "/api/backend/users/me/" && refreshed) return json(user);
      expect(init?.headers).not.toHaveProperty("Authorization");
      return refreshed ? json({ ok: true }) : json({ detail: "Expired" }, 401);
    },
  );
  vi.stubGlobal("fetch", fetcher);
  await Promise.all([request("/appointments/"), request("/clinics/")]);
  expect(
    fetcher.mock.calls.filter(([url]) => url === "/api/session"),
  ).toHaveLength(1);
  expect(
    fetcher.mock.calls.some(([url]) => url === "/api/backend/users/me/"),
  ).toBe(true);
});
it("ends the session on refresh failure without looping", async () => {
  const listener = vi.fn();
  window.addEventListener("session-expired", listener);
  const fetcher = vi.fn(async () => json({ detail: "Expired" }, 401));
  vi.stubGlobal("fetch", fetcher);
  await expect(request("/appointments/")).rejects.toMatchObject({
    status: 401,
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(listener).toHaveBeenCalled();
  window.removeEventListener("session-expired", listener);
});
it("login and logout use same-origin session calls", async () => {
  const fetcher = vi.fn<
    (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  >(async () => json({ authenticated: true }));
  vi.stubGlobal("fetch", fetcher);
  await sessionRequest("POST", {
    email: "a@example.test",
    password: "test-password",
  });
  await sessionRequest("DELETE");
  expect(fetcher.mock.calls[0]?.[0]).toBe("/api/session");
  expect(fetcher.mock.calls[1]?.[1]?.method).toBe("DELETE");
});
