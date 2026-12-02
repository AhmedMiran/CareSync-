export function errorFields(body: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  function walk(v: unknown, path: string) {
    if (typeof v === "string") result[path || "detail"] = v;
    else if (Array.isArray(v)) {
      if (v.every((x) => typeof x === "string"))
        result[path || "detail"] = v.join(" ");
      else v.forEach((x, i) => walk(x, `${path}.${i}`));
    } else if (v && typeof v === "object")
      Object.entries(v).forEach(([k, x]) => walk(x, path ? `${path}.${k}` : k));
  }
  walk(body, "");
  return result;
}
export class ApiError extends Error {
  constructor(
    public status: number,
    public body: unknown,
    public retryAfter: number = 0,
  ) {
    super(
      Object.values(errorFields(body)).join(" ") ||
        "The request could not be completed.",
    );
  }
}
export const statusMessages: Record<number, string> = {
  400: "Please check the details below.",
  401: "Your session has expired. Please sign in again.",
  403: "You no longer have permission for this action.",
  404: "This item was not found or is no longer available to you.",
  405: "This operation is not supported.",
  429: "Too many requests. Please wait before retrying.",
  500: "Something went wrong. Please try again.",
  503: "The service is temporarily unavailable. No success has been confirmed.",
};
export function retrySeconds(value: string | null) {
  if (!value) return 0;
  const n = Number(value);
  return Number.isFinite(n)
    ? Math.max(0, n)
    : Math.max(0, Math.ceil((Date.parse(value) - Date.now()) / 1000));
}
