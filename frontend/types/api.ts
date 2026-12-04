export type UUID = string;
export type Role = "DOCTOR" | "RECEPTIONIST" | "CLINIC_ADMIN";
export type WorkspaceRole = Role | "PATIENT" | "PLATFORM_ADMIN";
export interface Page<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}
export interface PatientProfile {
  id: number;
  date_of_birth: string | null;
  gender: string;
  blood_group: string;
  emergency_contact: string;
}
export interface DoctorProfile {
  id: number;
  license_number: string;
  specialization: string;
  bio: string;
}
export interface MembershipSummary {
  id: number;
  clinic_id: UUID;
  clinic_name: string;
  role: Role;
  is_active: boolean;
}
export interface User {
  id: UUID;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  is_platform_admin: boolean;
  is_active?: boolean;
  patient_profile: PatientProfile | null;
  doctor_profile: DoctorProfile | null;
  memberships: MembershipSummary[];
}
export interface Clinic {
  id: UUID;
  name: string;
  email: string;
  phone: string;
  address: string;
  timezone: string;
  is_active: boolean;
  deactivated_at: string | null;
  deactivated_by: UUID | null;
}
export type ClinicInput = Pick<
  Clinic,
  "name" | "email" | "phone" | "address" | "timezone"
>;
export interface ClinicRequestInput {
  clinic_name: string;
  clinic_email: string;
  clinic_phone: string;
  clinic_address: string;
  timezone: string;
  contact_name: string;
  contact_email: string;
  contact_role?: string;
  message?: string;
}
export interface ClinicRequest {
  id: string | number;
  status: "PENDING_VERIFICATION";
  created_at: string;
}
export interface ClinicRequestReviewItem extends Omit<
  ClinicRequestInput,
  "contact_role" | "message"
> {
  id: string | number;
  contact_role?: string | null;
  message?: string | null;
  status: string;
  created_at: string;
}
export type ClinicRequestReviewResponse =
  ClinicRequestReviewItem[] | Page<ClinicRequestReviewItem>;
export interface ClinicAdminInvitationAcceptance {
  clinic_id: UUID;
  membership_id: string | number;
  role: "CLINIC_ADMIN";
  confirmation_email_sent: boolean;
}
export interface Doctor {
  doctor_id: UUID;
  full_name: string;
  specialization: string;
  consultation_fee: string;
}
export interface Patient {
  id: UUID;
  full_name: string;
  email: string;
  phone: string | null;
}
export interface Membership {
  id: number;
  user: Pick<User, "id" | "email" | "first_name" | "last_name">;
  clinic: { id: UUID; Clinic_name: string; role: Role };
  role: Role;
  is_active: boolean;
  consultation_fee: string;
  deactivated_at: string | null;
}
export interface MembershipLifecycleResult extends Membership {
  cancelled_appointments: number;
  patient_notifications_failed: number;
}
export interface AssignmentPolicy {
  actor_scope: string;
  clinic_active: boolean;
  can_assign: boolean;
  allowed_roles: Role[];
}
export interface StaffInput {
  role: Role;
  consultation_fee?: string;
}
export interface Invitation {
  id: UUID;
  clinic: UUID;
  email: string;
  role: Role;
  consultation_fee: string;
  invited_by: UUID;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  is_pending: boolean;
  created_at: string;
}
export interface StaffInvitationAcceptanceInput {
  token: string;
}
export interface NewStaffInvitationAcceptanceInput {
  token: string;
  first_name: string;
  last_name: string;
  username: string;
  phone: string;
  password: string;
  re_password: string;
}
export interface StaffInvitationAcceptance {
  detail: string;
  clinic_id: UUID;
  membership_id: number;
  role: Role;
  user_id: UUID;
  account_created: boolean;
  confirmation_email_sent: boolean;
}
export interface ScheduleInput {
  clinic: UUID;
  doctor?: UUID;
  day_of_week: number;
  start_time: string;
  end_time: string;
  slot_duration_mins: number;
  is_active: boolean;
}
export interface Schedule extends ScheduleInput {
  id: number;
  doctor?: UUID;
}
export interface DoctorLeaveInput {
  doctor?: UUID;
  start_date: string;
  end_date: string;
  is_full_day: boolean;
  start_time: string | null;
  end_time: string | null;
  reason: string;
  is_active?: boolean;
}
export interface DoctorLeave {
  id: UUID;
  clinic: UUID;
  doctor: UUID;
  doctor_name: string;
  start_date: string;
  end_date: string;
  is_full_day: boolean;
  start_time: string | null;
  end_time: string | null;
  reason: string;
  is_active: boolean;
  created_by: UUID | null;
  created_at: string;
  updated_at: string;
}
export interface ClinicClosureInput {
  closure_date: string;
  is_full_day: boolean;
  start_time: string | null;
  end_time: string | null;
  reason: string;
}
export interface ClinicClosure extends ClinicClosureInput {
  id: UUID;
  clinic: UUID;
  created_at: string;
  updated_at: string;
}
export type UnavailableReason =
  "CLINIC_CLOSED" | "DOCTOR_UNAVAILABLE" | "BOOKED" | "PAST";
export interface Slot {
  start_time: string;
  end_time: string;
  is_available: boolean;
  unavailable_reason?: UnavailableReason | null;
}
export interface Slots {
  doctor_id: UUID;
  clinic_id: UUID;
  date: string;
  timezone: string;
  total_slots: number;
  slots: Slot[];
}
export const appointmentStatuses = [
  "PENDING_PAYMENT",
  "PENDING",
  "CONFIRMED",
  "CANCELLATION_PENDING",
  "CANCELLED",
  "PAYMENT_FAILED",
  "COMPLETED",
  "NO_SHOW",
  "EXPIRED",
] as const;
export type AppointmentStatus = (typeof appointmentStatuses)[number];
export type PaymentStatus =
  | "PENDING"
  | "PAID"
  | "FAILED"
  | "CANCELLED"
  | "REFUND_PENDING"
  | "REFUND_FAILED"
  | "REFUNDED";
export interface Refund {
  id: UUID;
  amount: string;
  currency: string;
  status: "PENDING" | "SUCCEEDED" | "FAILED";
}
export interface BookingInput {
  clinic: UUID;
  doctor: UUID;
  appointment_date: string;
  start_time: string;
  end_time: string;
  reason: string;
}
export interface Appointment extends BookingInput {
  id: UUID;
  patient: UUID;
  clinic_name: string;
  doctor_name: string;
  patient_name: string;
  status: AppointmentStatus;
  cancellation: {
    cancelled_at: string;
    cancelled_by: UUID;
    actor_role: string;
    reason: string;
    refundable: boolean;
  } | null;
  refund: Refund | null;
  created_at: string;
  updated_at: string;
}
export interface PaidBooking {
  appointment_id: UUID;
  payment_id: UUID;
  client_secret: string;
  publishable_key: string;
  amount: string;
  currency: string;
  status: PaymentStatus;
}
export interface Payment {
  id: UUID;
  appointment_id: UUID;
  amount: string;
  currency: string;
  status: PaymentStatus;
  refund: Refund | null;
  created_at: string;
  updated_at: string;
}
export interface Medication {
  id?: UUID;
  medication_name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}
export interface PrescriptionInput {
  medical_record: UUID;
  general_instructions: string;
  items: Medication[];
}
export interface Prescription extends PrescriptionInput {
  id: UUID;
  clinic: UUID;
  doctor: UUID;
  doctor_name: string;
  patient: UUID;
  patient_name: string;
  created_at: string;
}
export interface RecordInput {
  appointment: UUID;
  symptoms: string;
  diagnosis: string;
  treatment_plan: string;
  vital_signs: Record<string, unknown>;
  notes?: string;
}
export interface MedicalRecord extends RecordInput {
  id: UUID;
  clinic: UUID;
  doctor: UUID;
  patient: UUID;
  clinic_name: string;
  doctor_name: string;
  patient_name: string;
  prescriptions: Pick<
    Prescription,
    "id" | "general_instructions" | "items" | "created_at"
  >[];
  created_at: string;
  updated_at: string;
}
export interface EmailConnectionStatus {
  clinic_id: UUID;
  is_connected: boolean;
  sender_email: string | null;
  sender_name: string | null;
  connected_at: string | null;
  updated_at: string | null;
}

export interface EmailMessageLog {
  id: UUID;
  clinic: UUID;
  clinic_name: string;
  recipient: string;
  subject: string;
  provider: "gmail" | "platform";
  status: "sent" | "failed" | "pending";
  error_message: string | null;
  sent_at: string | null;
  created_at: string;
  source_type: string | null;
  source_id: UUID | null;
}

export type EmailMessageLogPage = Page<EmailMessageLog>;

export interface ResentInvitation extends Invitation {
  email_status?: string;
  email_error?: string | null;
  email_sent_at?: string | null;
}

export type Filters = Record<string, string | number | undefined>;
