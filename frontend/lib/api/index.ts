import { request } from "./client";
import { routes as r, queryString as q } from "./routes";
import type * as T from "@/types/api";
import type {
  EmailConnectionStatus,
  EmailMessageLog,
  ResentInvitation,
} from "@/types/api";
function read<T>(path: string, filters?: T.Filters): Promise<T>;
function read<T>(
  path: string,
  filters?: Record<string, string | number | undefined>,
): Promise<T> {
  return request<T>(path + q(filters));
}
const list = <V>(path: string, filters?: T.Filters) =>
  request<T.Page<V>>(path + q(filters));
export const authApi = {
  register: (v: Record<string, string>) => request(r.auth.register, "POST", v),
  activate: (uid: string, token: string) =>
    request(r.auth.activate, "POST", { uid, token }),
  resend: (email: string) => request(r.auth.resend, "POST", { email }),
  resetPassword: (v: unknown) => request(r.auth.resetPassword, "POST", v),
  confirmPassword: (v: unknown) => request(r.auth.confirmPassword, "POST", v),
  setPassword: (v: unknown) => request(r.auth.setPassword, "POST", v),
  resetEmail: (v: unknown) => request(r.auth.resetEmail, "POST", v),
  confirmEmail: (v: unknown) => request(r.auth.confirmEmail, "POST", v),
  setEmail: (v: unknown) => request(r.auth.setEmail, "POST", v),
};
export const usersApi = {
  me: () => read<T.User>(r.me),
  update: (
    v: Partial<Pick<T.User, "first_name" | "last_name" | "username" | "phone">>,
  ) => request<T.User>(r.me, "PATCH", v),
  list: (f?: T.Filters) => list<T.User>(r.users, f),
  detail: (id: string) => read<T.User>(r.user(id)),
  patient: () => read<T.PatientProfile>(r.patientProfile),
  savePatient: (v: unknown, exists: boolean) =>
    request<T.PatientProfile>(r.patientProfile, exists ? "PATCH" : "POST", v),
  doctor: () => read<T.DoctorProfile>(r.doctorProfile),
  saveDoctor: (v: unknown, exists: boolean) =>
    request<T.DoctorProfile>(r.doctorProfile, exists ? "PATCH" : "POST", v),
};
export const clinicsApi = {
  list: (f?: T.Filters) => list<T.Clinic>(r.clinics, f),
  detail: (id: string) => read<T.Clinic>(r.clinic(id)),
  create: (v: T.ClinicInput) => request<T.Clinic>(r.clinics, "POST", v),
  update: (id: string, v: Partial<T.ClinicInput>) =>
    request<T.Clinic>(r.clinic(id), "PATCH", v),
  lifecycle: (id: string, a: "deactivate" | "reactivate") =>
    request<T.Clinic>(r.clinicLifecycle(id, a), "POST", {}),
  doctors: (id: string, f?: T.Filters) => list<T.Doctor>(r.doctors(id), f),
  patients: (id: string, search: string, page = 1) =>
    list<T.Patient>(r.patients(id), { search, page }),
  policy: (id: string) => read<T.AssignmentPolicy>(r.policy(id)),
};
export const clinicRequestsApi = {
  create: (v: T.ClinicRequestInput) =>
    request<T.ClinicRequest>(r.clinicRequests, "POST", v, false),
  verifyEmail: async (token: string): Promise<void> => {
    await request<unknown>(r.verifyClinicRequest, "POST", { token }, false);
  },
};
export const clinicRequestsAdminApi = {
  list: (f?: T.Filters) =>
    request<T.ClinicRequestReviewResponse>(r.adminClinicRequests + q(f)),
  approve: (id: string | number) =>
    request(r.approveClinicRequest(id), "POST", {}, false),
  reject: (id: string | number, reason?: string) =>
    request(r.rejectClinicRequest(id), "POST", reason ? { reason } : {}, false),
};
export const clinicAdminInvitationsApi = {
  accept: (token: string) =>
    request<T.ClinicAdminInvitationAcceptance>(
      r.acceptClinicAdminInvitation,
      "POST",
      { token },
      false,
    ),
};
export const membershipsApi = {
  list: (id: string, f?: T.Filters) => list<T.Membership>(r.memberships(id), f),
  detail: (id: string, n: number) => read<T.Membership>(r.membership(id, n)),
  create: (id: string, v: T.StaffInput & { user: string }) =>
    request<T.Membership>(r.memberships(id), "POST", v),
  update: (id: string, n: number, fee: string) =>
    request<T.Membership>(r.membership(id, n), "PATCH", {
      consultation_fee: fee,
    }),
  lifecycle: (
    id: string,
    n: number,
    a: "deactivate" | "reactivate",
    confirmFutureAppointments = false,
  ) =>
    request<T.MembershipLifecycleResult>(
      r.membershipLifecycle(id, n, a),
      "POST",
      {
        confirm_future_appointments: confirmFutureAppointments,
      },
    ),
};
export const invitationsApi = {
  list: (id: string, f?: T.Filters) => list<T.Invitation>(r.invitations(id), f),
  detail: (id: string, n: string) => read<T.Invitation>(r.invitation(id, n)),
  create: (id: string, v: T.StaffInput & { email: string }) =>
    request<T.Invitation>(r.invitations(id), "POST", v),
  revoke: (id: string, n: string) =>
    request<T.Invitation>(r.revokeInvitation(id, n), "POST", {}),
  accept: (
    v: T.StaffInvitationAcceptanceInput | T.NewStaffInvitationAcceptanceInput,
  ) =>
    request<T.StaffInvitationAcceptance>(r.acceptInvitation, "POST", v, false),
};
export const schedulesApi = {
  list: (f?: T.Filters) => list<T.Schedule>(r.schedules, f),
  detail: (id: number) => read<T.Schedule>(r.schedule(id)),
  create: (v: T.ScheduleInput) => request<T.Schedule>(r.schedules, "POST", v),
  update: (id: number, v: Partial<T.ScheduleInput>) =>
    request<T.Schedule>(r.schedule(id), "PATCH", v),
  slots: (clinic: string, doctor: string, date: string) =>
    read<T.Slots>(r.slots, { clinic, doctor, date }),
};
export const doctorLeavesApi = {
  list: (clinicId: string, f?: T.Filters) =>
    list<T.DoctorLeave>(r.doctorLeaves(clinicId), f),
  detail: (clinicId: string, leaveId: string) =>
    read<T.DoctorLeave>(r.doctorLeave(clinicId, leaveId)),
  create: (clinicId: string, body: T.DoctorLeaveInput) =>
    request<T.DoctorLeave>(r.doctorLeaves(clinicId), "POST", body),
  update: (
    clinicId: string,
    leaveId: string,
    body: Partial<T.DoctorLeaveInput>,
  ) => request<T.DoctorLeave>(r.doctorLeave(clinicId, leaveId), "PATCH", body),
};
export const clinicClosuresApi = {
  list: (clinicId: string, f?: T.Filters) =>
    list<T.ClinicClosure>(r.clinicClosures(clinicId), f),
  detail: (clinicId: string, closureId: string) =>
    read<T.ClinicClosure>(r.clinicClosure(clinicId, closureId)),
  create: (clinicId: string, body: T.ClinicClosureInput) =>
    request<T.ClinicClosure>(r.clinicClosures(clinicId), "POST", body),
  delete: (clinicId: string, closureId: string) =>
    request<void>(r.clinicClosure(clinicId, closureId), "DELETE"),
};
export const appointmentsApi = {
  list: (f?: T.Filters) => list<T.Appointment>(r.appointments, f),
  detail: (id: string) => read<T.Appointment>(r.appointment(id)),
  createPaid: (v: T.BookingInput) =>
    request<T.PaidBooking>(r.paidBooking, "POST", v),
  createManual: (v: T.BookingInput & { patient: string }) =>
    request<Pick<T.Appointment, "id" | "status">>(r.appointments, "POST", v),
  cancel: (id: string, reason: string) =>
    request<T.Appointment>(r.cancel(id), "POST", { reason }),
  status: (id: string, status: "CONFIRMED" | "COMPLETED" | "NO_SHOW") =>
    request<T.Appointment>(r.status(id), "PATCH", { status }),
};
export const paymentsApi = {
  detail: (id: string) => read<T.Payment>(r.payment(id)),
};
export const medicalRecordsApi = {
  list: (f?: T.Filters) => list<T.MedicalRecord>(r.records, f),
  detail: (id: string) => read<T.MedicalRecord>(r.record(id)),
  create: (v: T.RecordInput) => request<T.MedicalRecord>(r.records, "POST", v),
  update: (id: string, v: Omit<T.RecordInput, "appointment">) =>
    request<T.MedicalRecord>(r.record(id), "PATCH", v),
};
export const prescriptionsApi = {
  list: (f?: T.Filters) => list<T.Prescription>(r.prescriptions, f),
  detail: (id: string) => read<T.Prescription>(r.prescription(id)),
  create: (v: T.PrescriptionInput) =>
    request<T.Prescription>(r.prescriptions, "POST", v),
};
export const healthApi = {
  get: () => read<{ status: string; database: string }>(r.health),
};

export const communicationsApi = {
  status: (clinic_id: string) =>
    read<EmailConnectionStatus>(r.communications.status, { clinic_id }),
  connect: (clinic_id: string) =>
    read<{ auth_url: string }>(r.communications.connect, { clinic_id }),
  disconnect: (clinic_id: string) =>
    request<{ detail: string; clinic_id: string }>(
      r.communications.disconnect,
      "POST",
      { clinic_id },
    ),
  emails: (clinic_id: string, f?: T.Filters) =>
    list<EmailMessageLog>(r.communications.emails, { ...f, clinic_id }),
  resendStaffInvitationEmail: (clinic_id: string, invitation_id: string) =>
    request<ResentInvitation>(
      r.staffInvitationResendEmail(clinic_id, invitation_id),
      "POST",
    ),
};
