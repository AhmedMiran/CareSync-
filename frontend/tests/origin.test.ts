import { afterEach, expect, it, vi } from "vitest";
import { validOrigin } from "@/lib/auth/proxy-policy";
afterEach(() => vi.unstubAllEnvs());
function request(origin: string) {
  return new Request("http://localhost:3000/api/session", {
    headers: { origin },
  });
}
it("accepts same-port loopback aliases in development", () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
  expect(validOrigin(request("http://127.0.0.1:3000"))).toBe(true);
  expect(validOrigin(request("http://[::1]:3000"))).toBe(true);
});
it("rejects other ports, hosts and malformed origins", () => {
  vi.stubEnv("NODE_ENV", "development");
  for (const origin of [
    "http://127.0.0.1:4000",
    "http://attacker.test:3000",
    "null",
    "https://127.0.0.1:3000",
  ])
    expect(validOrigin(request(origin))).toBe(false);
});
it("keeps production restricted to the configured origin", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://clinic.example");
  expect(validOrigin(request("http://127.0.0.1:3000"))).toBe(false);
  expect(validOrigin(request("https://clinic.example"))).toBe(true);
});
