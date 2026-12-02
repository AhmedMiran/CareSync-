import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { z } from "zod";
import {
  ACCESS,
  REFRESH,
  cookieOptions,
  clearCookies,
  privateResponse,
  upstream,
  safeBody,
} from "@/lib/auth/server";
import { validOrigin } from "@/lib/auth/proxy-policy";
import { routes } from "@/lib/api/routes";
export const dynamic = "force-dynamic";
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
const tokens = z.object({
  access: z.string().min(1),
  refresh: z.string().optional(),
});
export async function POST(req: NextRequest) {
  if (!validOrigin(req))
    return privateResponse({ detail: "Request origin is not allowed." }, 403);
  try {
    const parsed = loginSchema.safeParse(await req.json());
    if (!parsed.success)
      return privateResponse(
        { detail: "Enter a valid email and password." },
        400,
      );
    const response = await upstream(
      routes.auth.login,
      "POST",
      JSON.stringify(parsed.data),
    );
    const data = await safeBody(response);
    if (!response.ok) {
      const result = privateResponse(data, response.status);
      const retry = response.headers.get("Retry-After");
      if (retry) result.headers.set("Retry-After", retry);
      return result;
    }
    const pair = tokens.parse(data);
    if (!pair.refresh)
      return privateResponse(
        { detail: "The server did not return a session." },
        502,
      );
    const result = privateResponse({ authenticated: true });
    result.cookies.set(ACCESS, pair.access, { ...cookieOptions, maxAge: 900 });
    result.cookies.set(REFRESH, pair.refresh, {
      ...cookieOptions,
      maxAge: 604800,
    });
    return result;
  } catch {
    return privateResponse(
      { detail: "Sign-in is temporarily unavailable." },
      503,
    );
  }
}
export async function PATCH(req: NextRequest) {
  if (!validOrigin(req))
    return privateResponse({ detail: "Request origin is not allowed." }, 403);
  const refresh = (await cookies()).get(REFRESH)?.value;
  if (!refresh)
    return clearCookies(
      privateResponse({ detail: "Please sign in again." }, 401),
    );
  try {
    const response = await upstream(
      routes.auth.refresh,
      "POST",
      JSON.stringify({ refresh }),
    );
    if (!response.ok)
      return clearCookies(
        privateResponse(
          { detail: "Your session has expired. Please sign in again." },
          401,
        ),
      );
    const pair = tokens.parse(await safeBody(response));
    const result = privateResponse({ authenticated: true });
    result.cookies.set(ACCESS, pair.access, { ...cookieOptions, maxAge: 900 });
    if (pair.refresh)
      result.cookies.set(REFRESH, pair.refresh, {
        ...cookieOptions,
        maxAge: 604800,
      });
    return result;
  } catch {
    return clearCookies(
      privateResponse(
        { detail: "Unable to refresh your session. Please sign in again." },
        401,
      ),
    );
  }
}
export async function DELETE(req: NextRequest) {
  if (!validOrigin(req))
    return privateResponse({ detail: "Request origin is not allowed." }, 403);
  return clearCookies(privateResponse({ authenticated: false }));
}
