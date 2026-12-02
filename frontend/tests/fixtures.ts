import type { User, Appointment, MedicalRecord, Clinic } from "@/types/api";
export const ids = {
  user: "11111111-1111-4111-8111-111111111111",
  doctor: "22222222-2222-4222-8222-222222222222",
  clinic: "33333333-3333-4333-8333-333333333333",
  other: "44444444-4444-4444-8444-444444444444",
  appointment: "55555555-5555-4555-8555-555555555555",
  payment: "66666666-6666-4666-8666-666666666666",
  record: "77777777-7777-4777-8777-777777777777",
  prescription: "88888888-8888-4888-8888-888888888888",
  invitation: "99999999-9999-4999-8999-999999999999",
};
export const user: User = {
  id: ids.user,
  first_name: "Aisha",
  last_name: "Khan",
  username: "aisha",
  email: "aisha@example.test",
  phone: "",
  is_platform_admin: false,
  patient_profile: null,
  doctor_profile: null,
  memberships: [],
};
export const clinic: Clinic = {
  id: ids.clinic,
  name: "Harbor Clinic",
  email: "clinic@example.test",
  phone: "+10000000000",
  address: "12 Harbor Road",
  timezone: "Asia/Karachi",
  is_active: true,
  deactivated_at: null,
  deactivated_by: null,
};
export const appointment: Appointment = {
  id: ids.appointment,
  clinic: ids.clinic,
  clinic_name: clinic.name,
  doctor: ids.doctor,
  doctor_name: "Dr Sam Noor",
  patient: ids.user,
  patient_name: "Aisha Khan",
  appointment_date: "2030-10-07",
  start_time: "09:00:00",
  end_time: "09:30:00",
  reason: "Checkup",
  status: "CONFIRMED",
  cancellation: null,
  refund: null,
  created_at: "2030-01-01T00:00:00Z",
  updated_at: "2030-01-01T00:00:00Z",
};
export const record: MedicalRecord = {
  id: ids.record,
  appointment: ids.appointment,
  clinic: ids.clinic,
  clinic_name: clinic.name,
  doctor: ids.doctor,
  doctor_name: appointment.doctor_name,
  patient: ids.user,
  patient_name: "Aisha Khan",
  symptoms: "Symptom text",
  diagnosis: "Visit diagnosis",
  treatment_plan: "Follow-up plan",
  vital_signs: { pulse: 72 },
  notes: "AUTHOR ONLY",
  prescriptions: [],
  created_at: "2030-01-01T00:00:00Z",
  updated_at: "2030-01-01T00:00:00Z",
};
export function page<T>(results: T[]) {
  return { count: results.length, next: null, previous: null, results };
}
export function doctorUser(): User {
  return {
    ...user,
    id: ids.doctor,
    first_name: "Sam",
    memberships: [
      {
        id: 1,
        clinic_id: ids.clinic,
        clinic_name: clinic.name,
        role: "DOCTOR",
        is_active: true,
      },
    ],
  };
}
