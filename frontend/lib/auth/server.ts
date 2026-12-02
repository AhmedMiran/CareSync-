import "server-only";
import { NextResponse } from "next/server";
export const ACCESS = "caresync_access";
export const REFRESH = "caresync_refresh";
export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};
export function clearCookies(response: NextResponse) {
  response.cookies.set(ACCESS, "", { ...cookieOptions, maxAge: 0 });
  response.cookies.set(REFRESH, "", { ...cookieOptions, maxAge: 0 });
  return response;
}
export function privateResponse(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, private",
      "Referrer-Policy": "no-referrer",
    },
  });
}
export function backendUrl(path: string) {
  const base = (
    process.env.API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    "http://127.0.0.1:8000"
  ).replace(/\/$/, "");
  return `${base}${path}`;
}
export async function upstream(
  path: string,
  method: string,
  body?: string,
  token?: string,
) {
  return fetch(backendUrl(path), {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `JWT ${token}` } : {}),
    },
    body,
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(25000),
  });
}
export async function safeBody(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return { detail: "The backend could not complete this request." };
  }
}
