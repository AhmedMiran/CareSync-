const id = (value: string | number) => encodeURIComponent(String(value));
const item = (root: string, value: string | number) => `${root}${id(value)}/`;
export const routes = {
  auth: {
    register: "/auth/users/",
    login: "/auth/jwt/create/",
    refresh: "/auth/jwt/refresh/",
    activate: "/auth/users/activation/",
    resend: "/auth/users/resend_activation/",
    resetPassword: "/auth/users/reset_password/",
    confirmPassword: "/auth/users/reset_password_confirm/",
    setPassword: "/auth/users/set_password/",
    resetEmail: "/auth/users/reset_email/",
    confirmEmail: "/auth/users/reset_email_confirm/",
    setEmail: "/auth/users/set_email/",
  },
  clinicRequests: "/onboarding/clinic-requests/",
  verifyClinicRequest: "/onboarding/clinic-requests/verify/",
  adminClinicRequests: "/onboarding/admin/clinic-requests/",
  approveClinicRequest: (id: string | number) =>
    `${item("/onboarding/admin/clinic-requests/", id)}approve/`,
  rejectClinicRequest: (id: string | number) =>
    `${item("/onboarding/admin/clinic-requests/", id)}reject/`,
  acceptClinicAdminInvitation: "/onboarding/clinic-invitations/accept/",
  users: "/users/",
  user: (v: string) => item("/users/", v),
  me: "/users/me/",
  patientProfile: "/users/me/patient-profile/",
  doctorProfile: "/users/me/doctor-profile/",
  clinics: "/clinics/",
  clinic: (v: string) => item("/clinics/", v),
  doctors: (v: string) => `${item("/clinics/", v)}doctors/`,
  patients: (v: string) => `${item("/clinics/", v)}patients/`,
  policy: (v: string) => `${item("/clinics/", v)}staff-assignment-policy/`,
  clinicLifecycle: (v: string, action: "deactivate" | "reactivate") =>
    `${item("/clinics/", v)}${action}/`,
  memberships: (v: string) => `${item("/clinics/", v)}memberships/`,
  membership: (v: string, n: number) =>
    `${item("/clinics/", v)}memberships/${id(n)}/`,
  membershipLifecycle: (v: string, n: number, a: "deactivate" | "reactivate") =>
    `${item("/clinics/", v)}memberships/${id(n)}/${a}/`,
  invitations: (v: string) => `${item("/clinics/", v)}staff-invitations/`,
  invitation: (v: string, n: string) =>
    `${item("/clinics/", v)}staff-invitations/${id(n)}/`,
  revokeInvitation: (v: string, n: string) =>
    `${item("/clinics/", v)}staff-invitations/${id(n)}/revoke/`,
  acceptInvitation: "/clinics/staff-invitations/accept/",
  schedules: "/schedules/",
  schedule: (v: number) => item("/schedules/", v),
  clinicClosures: (clinicId: string) =>
    `${item("/clinics/", clinicId)}closures/`,
  clinicClosure: (clinicId: string, closureId: string) =>
    `${item(item("/clinics/", clinicId) + "closures/", closureId)}`,
  doctorLeaves: (clinicId: string) =>
    `${item("/clinics/", clinicId)}doctor-leaves/`,
  doctorLeave: (clinicId: string, leaveId: string) =>
    `${item(item("/clinics/", clinicId) + "doctor-leaves/", leaveId)}`,
  slots: "/schedules/available-slots/",
  appointments: "/appointments/",
  appointment: (v: string) => item("/appointments/", v),
  paidBooking: "/appointments/create-payment/",
  cancel: (v: string) => `${item("/appointments/", v)}cancel/`,
  status: (v: string) => `${item("/appointments/", v)}update-status/`,
  payment: (v: string) => item("/payments/", v),
  records: "/medical/records/",
  record: (v: string) => item("/medical/records/", v),
  prescriptions: "/medical/prescriptions/",
  prescription: (v: string) => item("/medical/prescriptions/", v),
  health: "/health/",
  communications: {
    status: "/communications/status/",
    connect: "/communications/connect/",
    disconnect: "/communications/disconnect/",
    emails: "/communications/emails/",
  },
  staffInvitationResendEmail: (clinic_id: string, invitation_id: string) =>
    `${item("/clinics/", clinic_id)}staff-invitations/${id(invitation_id)}/resend-email/`,
} as const;
export function queryString(
  filters: Record<string, string | number | undefined> = {},
) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(filters))
    if (v !== undefined && v !== "") q.set(k, String(v));
  return q.size ? `?${q}` : "";
}
