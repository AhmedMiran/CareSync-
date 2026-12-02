// @vitest-environment node
import { beforeEach, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
const cookieJar = vi.hoisted(() => new Map<string, string>());
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (key: string) =>
      cookieJar.has(key) ? { value: cookieJar.get(key) } : undefined,
  }),
}));
import { POST, PATCH, DELETE } from "@/app/api/session/route";
import {
  GET as backendGET,
  PUT as backendPUT,
  DELETE as backendDELETE,
} from "@/app/api/backend/[...path]/route";
beforeEach(() => {
  cookieJar.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
  vi.stubEnv("API_BASE_URL", "http://127.0.0.1:8000");
});
function request(
  method: string,
  body: unknown,
  origin = "http://localhost:3000",
) {
  return new NextRequest("http://localhost:3000/api/session", {
    method,
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
it("puts returned JWTs in HTTP-only cookies, never in the response JSON", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({ access: "access-test", refresh: "refresh-test" }),
          { status: 200 },
        ),
    ),
  );
  const response = await POST(
    request("POST", { email: "a@example.test", password: "secret" }),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ authenticated: true });
  expect(response.cookies.get("caresync_access")?.value).toBe("access-test");
  expect(response.headers.get("set-cookie")).toContain("HttpOnly");
  expect(response.headers.get("set-cookie")).toContain("SameSite=lax");
});
it("rejects cross-origin login before contacting Django", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const response = await POST(
    request(
      "POST",
      { email: "a@example.test", password: "secret" },
      "https://other.example",
    ),
  );
  expect(response.status).toBe(403);
  expect(fetcher).not.toHaveBeenCalled();
});
it("deletes both cookies when refresh fails", async () => {
  cookieJar.set("caresync_refresh", "expired");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 401 })),
  );
  const response = await PATCH(request("PATCH", {}));
  expect(response.status).toBe(401);
  expect(response.cookies.get("caresync_access")?.maxAge).toBe(0);
  expect(response.cookies.get("caresync_refresh")?.maxAge).toBe(0);
});
it("logout removes cookies without inventing a Django logout endpoint", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const response = await DELETE(request("DELETE", {}));
  expect(response.cookies.get("caresync_refresh")?.maxAge).toBe(0);
  expect(fetcher).not.toHaveBeenCalled();
});
it("forwards the access JWT through the backend proxy", async () => {
  cookieJar.set("caresync_access", "access-test");
  const fetcher = vi.fn(async () => new Response('{"status":"ok"}'));
  vi.stubGlobal("fetch", fetcher);

  const response = await backendGET(
    new NextRequest("http://localhost:3000/api/backend/health"),
    { params: Promise.resolve({ path: ["health"] }) },
  );

  expect(response.status).toBe(200);
  expect(fetcher).toHaveBeenCalledWith(
    "http://127.0.0.1:8000/health/",
    expect.objectContaining({
      headers: expect.objectContaining({
        Authorization: "JWT access-test",
      }),
    }),
  );
});
it("forwards clinic closure deletion through the authenticated backend proxy", async () => {
  cookieJar.set("caresync_access", "access-test");
  const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);

  const response = await backendDELETE(
    new NextRequest(
      "http://localhost:3000/api/backend/clinics/123e4567-e89b-12d3-a456-426614174000/closures/123e4567-e89b-12d3-a456-426614174001",
      {
        method: "DELETE",
        headers: { origin: "http://localhost:3000" },
      },
    ),
    {
      params: Promise.resolve({
        path: [
          "clinics",
          "123e4567-e89b-12d3-a456-426614174000",
          "closures",
          "123e4567-e89b-12d3-a456-426614174001",
        ],
      }),
    },
  );

  expect(response.status).toBe(204);
  expect(fetcher).toHaveBeenCalledWith(
    "http://127.0.0.1:8000/clinics/123e4567-e89b-12d3-a456-426614174000/closures/123e4567-e89b-12d3-a456-426614174001/",
    expect.objectContaining({
      method: "DELETE",
      headers: expect.objectContaining({
        Authorization: "JWT access-test",
      }),
    }),
  );
});
it("forwards PUT updates for clinic-scoped doctor leave", async () => {
  cookieJar.set("caresync_access", "access-test");
  const fetcher = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetcher);

  const response = await backendPUT(
    new NextRequest(
      "http://localhost:3000/api/backend/clinics/123e4567-e89b-12d3-a456-426614174000/doctor-leaves/123e4567-e89b-12d3-a456-426614174001",
      {
        method: "PUT",
        headers: {
          origin: "http://localhost:3000",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ is_active: false }),
      },
    ),
    {
      params: Promise.resolve({
        path: [
          "clinics",
          "123e4567-e89b-12d3-a456-426614174000",
          "doctor-leaves",
          "123e4567-e89b-12d3-a456-426614174001",
        ],
      }),
    },
  );

  expect(response.status).toBe(200);
  expect(fetcher).toHaveBeenCalledWith(
    "http://127.0.0.1:8000/clinics/123e4567-e89b-12d3-a456-426614174000/doctor-leaves/123e4567-e89b-12d3-a456-426614174001/",
    expect.objectContaining({
      method: "PUT",
      body: JSON.stringify({ is_active: false }),
      headers: expect.objectContaining({
        Authorization: "JWT access-test",
      }),
    }),
  );
});
it("returns a backend connectivity error when the upstream fetch fails", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new TypeError("fetch failed");
    }),
  );

  const response = await backendGET(
    new NextRequest("http://localhost:3000/api/backend/health"),
    { params: Promise.resolve({ path: ["health"] }) },
  );

  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({
    detail: expect.stringContaining("API_BASE_URL"),
  });
  expect(log).toHaveBeenCalledWith("Backend proxy request failed", {
    method: "GET",
    error: "TypeError",
  });
});
