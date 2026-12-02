import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { allowedProxyPath, validOrigin } from "@/lib/auth/proxy-policy";
import { ACCESS, privateResponse, upstream, safeBody } from "@/lib/auth/server";
export const dynamic = "force-dynamic";
async function handler(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const path = "/" + (await params).path.join("/") + "/";
  if (!allowedProxyPath(path, req.method))
    return privateResponse({ detail: "This operation is not supported." }, 405);
  if (req.method !== "GET" && !validOrigin(req))
    return privateResponse({ detail: "Request origin is not allowed." }, 403);
  const token = (await cookies()).get(ACCESS)?.value;
  try {
    const body = req.method === "GET" ? undefined : await req.text();
    if (body && body.length > 262144)
      return privateResponse({ detail: "Request is too large." }, 413);
    const response = await upstream(
      path + req.nextUrl.search,
      req.method,
      body,
      token,
    );
    if (response.status === 204)
      return new NextResponse(null, {
        status: 204,
        headers: { "Cache-Control": "no-store, private" },
      });
    const result = privateResponse(
      await safeBody(response),
      response.status >= 300 && response.status < 400 ? 502 : response.status,
    );
    const retry = response.headers.get("Retry-After");
    if (retry) result.headers.set("Retry-After", retry);
    return result;
  } catch (error) {
    console.error("Backend proxy request failed", {
      method: req.method,
      error: error instanceof Error ? error.name : "UnknownError",
    });
    return privateResponse(
      {
        detail:
          "Next.js could not connect to or get a response from the backend. Check that Django is running and API_BASE_URL points to a host reachable from Next.js. No operation has been confirmed.",
      },
      503,
    );
  }
}
export {
  handler as GET,
  handler as POST,
  handler as PUT,
  handler as PATCH,
  handler as DELETE,
};
