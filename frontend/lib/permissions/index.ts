import type {
  User,
  Role,
  Appointment,
  MedicalRecord,
  WorkspaceRole,
} from "@/types/api";
export function hasRole(user: User | undefined, clinic: string, roles: Role[]) {
  return Boolean(
    user?.memberships.some(
      (m) => m.is_active && m.clinic_id === clinic && roles.includes(m.role),
    ),
  );
}
export function canManageClinic(u: User | undefined, c: string) {
  return Boolean(u?.is_platform_admin || hasRole(u, c, ["CLINIC_ADMIN"]));
}
export function canBookManual(u: User | undefined, c: string) {
  return Boolean(
    u?.is_platform_admin || hasRole(u, c, ["CLINIC_ADMIN", "RECEPTIONIST"]),
  );
}
export function canSchedule(u: User | undefined, c: string) {
  return canManageClinic(u, c) || hasRole(u, c, ["DOCTOR"]);
}
export function canAuthor(u: User | undefined, c: string) {
  return hasRole(u, c, ["DOCTOR"]);
}
export function statusActions(
  u: User,
  a: Appointment,
): ("CONFIRMED" | "COMPLETED" | "NO_SHOW")[] {
  const elevated =
    canManageClinic(u, a.clinic) ||
    (u.id === a.doctor && hasRole(u, a.clinic, ["DOCTOR"]));
  if (
    a.status === "PENDING" &&
    (elevated || hasRole(u, a.clinic, ["RECEPTIONIST"]))
  )
    return ["CONFIRMED"];
  if (a.status === "CONFIRMED" && elevated) return ["COMPLETED", "NO_SHOW"];
  return [];
}
export function canCancel(u: User, a: Appointment) {
  return (
    ["PENDING", "PENDING_PAYMENT", "CONFIRMED"].includes(a.status) &&
    (u.id === a.patient ||
      canBookManual(u, a.clinic) ||
      (u.id === a.doctor && hasRole(u, a.clinic, ["DOCTOR"])))
  );
}
export function canReadClinical(
  u: User,
  r: Pick<MedicalRecord, "patient" | "doctor">,
) {
  return u.id === r.patient || u.id === r.doctor;
}
export function canEditClinical(
  u: User,
  r: Pick<MedicalRecord, "doctor" | "clinic">,
) {
  return u.id === r.doctor && canAuthor(u, r.clinic);
}
export function rolesFor(u: User, c: string): WorkspaceRole[] {
  return [
    ...(u.is_platform_admin ? ["PLATFORM_ADMIN" as const] : []),
    ...Array.from(
      new Set(
        u.memberships
          .filter((m) => m.is_active && m.clinic_id === c)
          .map((m) => m.role),
      ),
    ),
    "PATIENT",
  ];
}
export function canManageEmailConfig(
  u: User | undefined,
  c: string,
  role: WorkspaceRole,
) {
  if (role === "PLATFORM_ADMIN") return Boolean(u?.is_platform_admin);
  return role === "CLINIC_ADMIN" && canManageClinic(u, c);
}
export function navigation(role: WorkspaceRole) {
  const shared = [
    ["Overview", "/dashboard"],
    ["Appointments", "/appointments"],
    ["Find a clinic", "/clinics"],
  ];
  if (role === "PATIENT")
    return [
      ...shared,
      ["Book appointment", "/book"],
      ["Medical records", "/medical-records"],
      ["Prescriptions", "/prescriptions"],
    ];
  if (role === "DOCTOR")
    return [
      ...shared,
      ["Weekly schedules", "/schedules"],
      ["Doctor leave", "/leave"],
      ["Authored records", "/medical-records"],
      ["Prescriptions", "/prescriptions"],
    ];
  if (role === "RECEPTIONIST")
    return [...shared, ["Manual booking", "/book/manual"]];
  return [
    ...shared,
    ["Manual booking", "/book/manual"],
    ["Staff", "/staff"],
    ["Invitations", "/invitations"],
    ["Weekly schedules", "/schedules"],
    ["Clinic closures", "/closures"],
    ["Doctor leave", "/leave"],
    ...(role === "PLATFORM_ADMIN"
      ? [
          ["User directory", "/users"],
          ["Clinic requests", "/onboarding/clinic-requests"],
          ["Operations", "/operations"],
        ]
      : []),
  ];
}
