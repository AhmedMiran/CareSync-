# Clinic Appointment and Medical Records Platform - API Documentation

This document outlines all available endpoints in the backend, their access controls (permissions), and the actions that can be performed through them.

## 1. Authentication (Djoser)
The application uses Djoser for authentication. Standard endpoints are available under the `/auth/` prefix.
- `POST /auth/users/`: Register a new user
- `POST /auth/jwt/create/`: Obtain JWT token
- `POST /auth/jwt/refresh/`: Refresh JWT token
- `POST /auth/jwt/verify/`: Verify JWT token

---

## 2. Clinic Onboarding Requests (`/onboarding/clinic-requests/`)
- **`POST /onboarding/clinic-requests/`**
  - **Access**: Public; no account is required.
  - **Action**: Submit a clinic onboarding request with clinic and contact details, including the clinic's IANA timezone (for example, `Asia/Karachi`).
  - **Result**: Stores the request with `PENDING_VERIFICATION` status and emails a one-time verification link. This endpoint does not create a clinic or grant platform access.
- **`POST /onboarding/clinic-requests/verify/`**
  - **Access**: Public.
  - **Action**: The Next.js verification page submits `{"token": "<token>"}` after the applicant clicks its confirmation button. The backend verifies the email and moves the request to `PENDING_REVIEW`.
- **`GET /onboarding/admin/clinic-requests/`**
  - **Access**: Platform Admin.
  - **Action**: List requests waiting for review.
- **`POST /onboarding/admin/clinic-requests/<id>/approve/`**
  - **Access**: Platform Admin.
  - **Action**: Create the clinic, mark the request approved, and email the verified contact a one-time invitation to become `CLINIC_ADMIN`. No membership is created at approval.
- **`POST /onboarding/admin/clinic-requests/<id>/reject/`**
  - **Access**: Platform Admin.
  - **Action**: Reject the request and email the contact, optionally including a reason.
- **`POST /onboarding/clinic-invitations/accept/`**
  - **Access**: Authenticated user whose account email matches the invitation email.
  - **Action**: Submit `{"token": "<token>"}` to accept the clinic-admin invitation. The backend creates or reactivates the `CLINIC_ADMIN` membership and emails an acceptance confirmation.

## 3. Users Management (`/users/`)

### Current User Endpoints
- **`GET /users/me/`**
  - **Access**: Any Authenticated User
  - **Action**: Fetch current authenticated user's base profile.
- **`PATCH /users/me/`**
  - **Access**: Any Authenticated User
  - **Action**: Update `first_name`, `last_name`, or `phone`.

### Patient Profile
- **`GET /users/me/patient-profile/`**
  - **Access**: Any Authenticated User
  - **Action**: Fetch the user's patient medical details profile.
- **`PATCH /users/me/patient-profile/`**
  - **Access**: Any Authenticated User
  - **Action**: Update the user's patient medical details.

### Doctor Profile
- **`GET /users/me/doctor-profile/`**
  - **Access**: Authenticated + Approved Doctor (`IsApprovedDoctor`)
  - **Action**: Fetch doctor credentials profile.
- **`POST /users/me/doctor-profile/`**
  - **Access**: Authenticated + Approved Doctor
  - **Action**: Create a doctor profile.
- **`PATCH /users/me/doctor-profile/`**
  - **Access**: Authenticated + Approved Doctor
  - **Action**: Update doctor credentials.

### Admin User Management
- **`GET /users/`**
  - **Access**: Platform Admins
  - **Action**: List all users registered on the platform.

---

## 4. Clinics Management (`/clinics/`)

### Clinics CRUD
- **`GET /clinics/`**
  - **Access**: Any Authenticated User
  - **Action**: View the list of all clinics.
- **`GET /clinics/<pk>/`**
  - **Access**: Any Authenticated User
  - **Action**: Retrieve details of a specific clinic.
- **`GET /clinics/<pk>/doctors/`**
  - **Access**: Any Authenticated User
  - **Action**: List active doctors at an active clinic. Returns a paginated response whose `results` contain `doctor_id`, `full_name`, `specialization`, and `consultation_fee`.
- **`GET /clinics/<pk>/patients/?search=<term>`**
  - **Access**: Platform Admins, or active Clinic Admins and Receptionists at that clinic
  - **Action**: Search active registered patient accounts by name, username, email, or phone. Requires at least two search characters and returns a paginated response whose `results` contain `id`, `full_name`, `email`, and `phone`.
- **`POST /clinics/`**
  - **Access**: Platform Admins (`IsPlatformAdmin`)
  - **Action**: Register/Create a new clinic.
- **`PUT / PATCH /clinics/<pk>/`**
  - **Access**: Clinic Admins (for their own clinic) or Platform Admins
  - **Action**: Update clinic details.
- **`DELETE /clinics/<pk>/`**
  - **Access**: Platform Admins
  - **Action**: Delete a clinic entirely.

### Clinic Memberships (Staff Management)
*Endpoints nested under specific clinic: `/clinics/<clinic_pk>/memberships/`*
- **`GET .../memberships/`**
  - **Access**: Clinic Admins or Platform Admins
  - **Action**: List all staff (Doctors, Receptionists) working at this clinic.
- **`POST .../memberships/`**
  - **Access**: Clinic Admins or Platform Admins. Only Platform Admins can directly assign the `CLINIC_ADMIN` role.
  - **Action**: Assign memberships. Clinic-admin access for a clinic onboarding request is granted through the invitation acceptance endpoint.
- **`GET / PUT / PATCH / DELETE .../memberships/<pk>/`**
  - **Access**: Clinic Admins or Platform Admins
  - **Action**: Retrieve, update, or remove a specific staff member from the clinic.

### Staff Invitations
- **`GET /clinics/<clinic_id>/staff-assignment-policy/`**
  - **Access**: Platform Admins, or active Clinic Admins for this clinic.
  - **Action**: Return whether assignment is currently allowed, the available roles, actor scope, and clinic active state.
- **`GET /clinics/<clinic_id>/staff-invitations/`**
  - **Access**: Platform Admins, or active Clinic Admins for this clinic.
  - **Action**: Return paginated invitation history, including pending, accepted, revoked, and expired invitations.
- **`POST /clinics/<clinic_id>/staff-invitations/`**
  - **Access**: Platform Admins, or active Clinic Admins for this clinic.
  - **Body**: `email`, `role` (`DOCTOR` or `RECEPTIONIST`), and `consultation_fee`. Doctor fees must be positive; other roles must use `0.00`.
  - **Action**: Create a seven-day, one-time invitation and email its acceptance link. The token is not returned in API responses.
- **`GET /clinics/<clinic_id>/staff-invitations/<invitation_id>/`**
  - **Access**: Platform Admins, or active Clinic Admins for this clinic.
  - **Action**: Retrieve one invitation.
- **`POST /clinics/<clinic_id>/staff-invitations/<invitation_id>/revoke/`**
  - **Access**: Platform Admins, or active Clinic Admins for this clinic.
  - **Action**: Revoke a pending, unexpired invitation.
- **`POST /clinics/staff-invitations/accept/`**
  - **Existing account**: Authenticated user sends `{"token": "<token>"}`.
  - **New account**: Public request sends the token plus `first_name`, `last_name`, `username`, `phone`, `password`, and `re_password`. The invitation supplies the email and role.
  - **Action**: Verify the token, create or reactivate the matching clinic membership, and send an acceptance confirmation email.

---

## 5. Schedules & Availability (`/schedules/`)

### Public Availability
- **`GET /schedules/available-slots/`**
  - **Access**: Any Authenticated User
  - **Action**: Get available booking slots. Requires query parameters: `doctor`, `clinic`, and `date` (YYYY-MM-DD). Slots overlapping an active clinic closure or the doctor's active leave are returned as unavailable.

### Doctor Schedules CRUD
- **`GET /schedules/`**
  - **Access**: 
    - Platform Admins: View all schedules across the platform.
    - Clinic Admins: View schedules for doctors in their clinic(s).
    - Doctors: View only their own schedules.
  - **Action**: List weekly shifts/schedules.
- **`POST /schedules/`**
  - **Access**: 
    - Admins: Must specify the `doctor_id`.
    - Doctors: Auto-assigned to themselves.
  - **Action**: Create a new schedule/shift block.
- **`GET / PUT / PATCH / DELETE /schedules/<pk>/`**
  - **Access**: Admins or the owning Doctor.
  - **Action**: Retrieve, update, or delete a specific schedule block.

### Doctor Leave
- **`GET /clinics/<clinic_pk>/doctor-leaves/`**
  - **Access**: Platform Admins, clinic admins for that clinic, and active doctors in that clinic.
  - **Action**: List leave records. Doctors see only their own records; clinic/platform admins can see leave for clinic doctors. Uses schedule pagination (`page` and `page_size`).
- **`POST /clinics/<clinic_pk>/doctor-leaves/`**
  - **Access**: Same clinic-scoped roles as above.
  - **Action**: Create leave. Doctors omit `doctor` to create leave for themselves. Clinic/platform admins must supply the UUID of an active doctor at the clinic.
- **`GET /clinics/<clinic_pk>/doctor-leaves/<leave_id>/`**
  - **Access**: Same clinic-scoped roles; doctors can access only their own leave.
- **`PUT /clinics/<clinic_pk>/doctor-leaves/<leave_id>/`** and **`PATCH /clinics/<clinic_pk>/doctor-leaves/<leave_id>/`**
  - **Access**: Same clinic-scoped roles.
  - **Action**: Update leave. Set `is_active` to `false` to deactivate while preserving the record; reactivate with `true` after resolving any conflicts. Delete is not supported.

Example full-day leave payload:
```json
{
  "doctor": "doctor-uuid",
  "start_date": "2026-07-20",
  "end_date": "2026-07-21",
  "is_full_day": true,
  "reason": "Annual leave"
}
```

For doctor self-service, omit `doctor`. Full-day leave supports one date or an inclusive date range; partial-day leave must be a single date and requires `start_time` and `end_time` (`HH:MM[:SS]`). Leave is rejected if it overlaps an existing pending-payment, pending, or confirmed appointment, or another active leave. Appointment conflicts are returned as `conflicting_appointments` with a `detail` message. New appointments are also rejected if they overlap active leave. No existing appointments are automatically cancelled.

---

## 6. Appointments (`/appointments/`)

### Appointments CRUD
- **`GET /appointments/`**
  - **Access**:
    - Platform Admins: View all appointments.
    - Clinic Admins: View appointments for their clinic(s).
    - Doctors: View their own assigned appointments.
    - Patients: View their own booked appointments.
  - **Action**: List medical appointments (supports filtering and search).
- **`POST /appointments/`**
  - **Access**: Same as above (`IsAppointmentParticipantOrAdmin`)
  - **Action**: Create/Book a new appointment. (Patients default to self; Staff/Admins can specify a `patient_id` override).
- **`GET / PUT / PATCH / DELETE /appointments/<pk>/`**
  - **Access**: Participants of the appointment or Admins.
  - **Action**: Retrieve, modify, or delete the appointment.

### Appointment Actions
- **`POST /appointments/<pk>/cancel/`**
  - **Access**: Participants or Admins.
  - **Action**: Cancel an active booking (cannot cancel if already cancelled or completed).
- **`PATCH /appointments/<pk>/update-status/`**
  - **Access**: Doctors and Admins.
  - **Action**: Update the state of an appointment (e.g., to `CONFIRMED`, `COMPLETED`, `NO_SHOW`).

---

## 7. Medical Records & Prescriptions (`/medical/`)

### Electronic Health Records (EHR)
- **`GET /medical/records/`**
  - **Access**:
    - Platform Admins: View all records.
    - Clinic Admins: View records belonging to their clinic(s).
    - Doctors: View records they authored.
    - Patients: View their own medical records.
  - **Action**: List and search patient Electronic Health Records.
- **`POST /medical/records/`**
  - **Access**: Doctors and Admins (`CanManageMedicalRecords`)
  - **Action**: Create a new medical record (auto-assigns the requester as the doctor).
- **`GET / PUT / PATCH / DELETE /medical/records/<pk>/`**
  - **Access**: Participants/Admins.
  - **Action**: Retrieve, update, or delete a specific medical record.

### Prescriptions
- **`GET /medical/prescriptions/`**
  - **Access**: Same as medical records.
  - **Action**: List structured prescriptions.
- **`POST /medical/prescriptions/`**
  - **Access**: Doctors and Admins.
  - **Action**: Issue a new prescription.
- **`GET / PUT / PATCH / DELETE /medical/prescriptions/<pk>/`**
  - **Access**: Participants/Admins.
  - **Action**: Retrieve, update, or delete a specific prescription.
