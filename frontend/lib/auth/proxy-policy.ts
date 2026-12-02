const uuid = "[0-9a-fA-F-]{36}";
const rules: [RegExp, string[]][] = [
  [/^\/health\/$/, ["GET"]],
  [/^\/auth\/users\/$/, ["POST"]],
  [
    /^\/auth\/users\/(activation|resend_activation|reset_password|reset_password_confirm|set_password|reset_email|reset_email_confirm|set_email)\/$/,
    ["POST"],
  ],
  [/^\/onboarding\/clinic-requests\/$/, ["POST"]],
  [/^\/onboarding\/clinic-requests\/verify\/$/, ["POST"]],
  [/^\/onboarding\/admin\/clinic-requests\/$/, ["GET"]],
  [
    /^\/onboarding\/admin\/clinic-requests\/[A-Za-z0-9_-]+\/(approve|reject)\/$/,
    ["POST"],
  ],
  [/^\/onboarding\/clinic-invitations\/accept\/$/, ["POST"]],
  [/^\/users\/$/, ["GET"]],
  [/^\/users\/me\/$/, ["GET", "PATCH"]],
  [
    /^\/users\/me\/(patient-profile|doctor-profile)\/$/,
    ["GET", "POST", "PATCH"],
  ],
  [new RegExp(`^/users/${uuid}/$`), ["GET"]],
  [/^\/clinics\/$/, ["GET", "POST"]],
  [/^\/clinics\/staff-invitations\/accept\/$/, ["POST"]],
  [new RegExp(`^/clinics/${uuid}/$`), ["GET", "PATCH"]],
  [new RegExp(`^/clinics/${uuid}/closures/$`), ["GET", "POST"]],
  [new RegExp(`^/clinics/${uuid}/closures/${uuid}/$`), ["GET", "DELETE"]],
  [new RegExp(`^/clinics/${uuid}/doctor-leaves/$`), ["GET", "POST"]],
  [
    new RegExp(`^/clinics/${uuid}/doctor-leaves/${uuid}/$`),
    ["GET", "PUT", "PATCH"],
  ],
  [
    new RegExp(
      `^/clinics/${uuid}/(doctors|patients|staff-assignment-policy)/$`,
    ),
    ["GET"],
  ],
  [new RegExp(`^/clinics/${uuid}/(deactivate|reactivate)/$`), ["POST"]],
  [
    new RegExp(`^/clinics/${uuid}/(memberships|staff-invitations)/$`),
    ["GET", "POST"],
  ],
  [new RegExp(`^/clinics/${uuid}/memberships/[0-9]+/$`), ["GET", "PATCH"]],
  [
    new RegExp(
      `^/clinics/${uuid}/memberships/[0-9]+/(deactivate|reactivate)/$`,
    ),
    ["POST"],
  ],
  [new RegExp(`^/clinics/${uuid}/staff-invitations/${uuid}/$`), ["GET"]],
  [
    new RegExp(`^/clinics/${uuid}/staff-invitations/${uuid}/revoke/$`),
    ["POST"],
  ],
  [/^\/communications\/status\/$/, ["GET"]],
  [/^\/communications\/connect\/$/, ["GET"]],
  [/^\/communications\/disconnect\/$/, ["POST"]],
  [/^\/communications\/emails\/$/, ["GET"]],
  [
    new RegExp(`^/clinics/${uuid}/staff-invitations/${uuid}/resend-email/$`),
    ["POST"],
  ],
  [/^\/schedules\/$/, ["GET", "POST"]],
  [/^\/schedules\/[0-9]+\/$/, ["GET", "PATCH"]],
  [/^\/schedules\/available-slots\/$/, ["GET"]],
  [/^\/appointments\/$/, ["GET", "POST"]],
  [/^\/appointments\/create-payment\/$/, ["POST"]],
  [new RegExp(`^/appointments/${uuid}/$`), ["GET"]],
  [new RegExp(`^/appointments/${uuid}/cancel/$`), ["POST"]],
  [new RegExp(`^/appointments/${uuid}/update-status/$`), ["PATCH"]],
  [new RegExp(`^/payments/${uuid}/$`), ["GET"]],
  [/^\/medical\/(records|prescriptions)\/$/, ["GET", "POST"]],
  [new RegExp(`^/medical/records/${uuid}/$`), ["GET", "PATCH"]],
  [new RegExp(`^/medical/prescriptions/${uuid}/$`), ["GET"]],
];
export function allowedProxyPath(path: string, method: string) {
  return rules.some(
    ([pattern, methods]) => pattern.test(path) && methods.includes(method),
  );
}
export function validOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const target = new URL(request.url);
  const trusted = process.env.NEXT_PUBLIC_APP_URL || target.origin;
  if (origin === trusted) return true;
  if (process.env.NODE_ENV === "production") return false;
  if (origin === target.origin) return true;
  try {
    const source = new URL(origin);
    const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
    return (
      source.origin === origin &&
      loopback.has(source.hostname) &&
      loopback.has(target.hostname) &&
      source.protocol === target.protocol &&
      source.port === target.port
    );
  } catch {
    return false;
  }
}
