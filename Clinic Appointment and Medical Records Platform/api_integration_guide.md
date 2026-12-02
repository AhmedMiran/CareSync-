# 🚀 Clinic Platform API Integration Guide

This document is designed for the React frontend team to seamlessly integrate with the Django REST Framework (DRF) backend. It outlines the key endpoints, required payloads, response schemas, and implementation advice for state management.

---

## 📌 1. Authentication & Users

### 1.1 User Login (JWT Generation)
**Endpoint Overview**: `POST /auth/jwt/create/`
- **Description**: Authenticate a user and receive JWT access/refresh tokens.
- **Roles**: All (Public)

**Request Requirements**:
- **Headers**: `Content-Type: application/json`
- **Body**:
  ```json
  {
    "email": "user@example.com",  // [REQUIRED] String
    "password": "securepassword"  // [REQUIRED] String
  }
  ```

**Response Schemas**:
- **200 OK**:
  ```json
  {
    "refresh": "eyJ0eXAiOiJKV1QiLCJhb...",
    "access": "eyJ0eXAiOiJKV1QiLCJhb...",
    "is_platform_admin": false,
    "roles": ["DOCTOR", "CLINIC_ADMIN"],
    "admin_clinic_ids": ["uuid-string"]
  }
  ```
- **401 Unauthorized**: `{"detail": "No active account found with the given credentials"}`

**Frontend Implementation Notes**:
- **State Management**: Store `access` token in memory or secure storage (like encrypted cookies/localStorage). 
- **Role Routing**: Use the custom claims (`is_platform_admin`, `roles`, `admin_clinic_ids`) returned directly in the login response to drive role-based routing (e.g., redirecting doctors to the Doctor Dashboard).


### 1.2 User Registration
**Endpoint Overview**: `POST /users/`
- **Description**: Register a new user account.
- **Roles**: All (Public)

**Request Requirements**:
- **Headers**: `Content-Type: application/json`
- **Body**:
  ```json
  {
    "first_name": "John",          // [REQUIRED] String
    "last_name": "Doe",            // [REQUIRED] String
    "username": "johndoe",         // [REQUIRED] String
    "email": "john@example.com",   // [REQUIRED] String (Used for login)
    "password": "securepassword",  // [REQUIRED] String
    "phone": "1234567890"          // [OPTIONAL] String
  }
  ```

**Response Schemas**:
- **201 Created**: Returns the created user object.
- **400 Bad Request**: Returns field-specific validation errors (e.g., `{"email": ["This field must be unique."]}`).


### 1.3 Fetch Current User Profile
**Endpoint Overview**: `GET /users/me/`
- **Description**: Fetch the authenticated user's base account details, nested profile objects (patient/doctor), and clinic memberships.
- **Roles**: Authenticated Users

**Request Requirements**:
- **Headers**: `Authorization: Bearer <access_token>`

**Response Schemas**:
- **200 OK**:
  ```json
  {
    "id": "uuid-string",
    "email": "john@example.com",
    "first_name": "John",
    "last_name": "Doe",
    "phone": "1234567890",
    "is_platform_admin": false,
    "patient_profile": {
      "id": 1,
      "date_of_birth": "1990-01-01",
      "gender": "MALE",
      "blood_group": "O+",
      "emergency_contact": "0987654321"
    },
    "doctor_profile": {
      "id": 1,
      "license_number": "DOC-123",
      "specialization": "Cardiology",
      "bio": "Experienced cardiologist."
    },
    "memberships": [
      {
        "id": 1,
        "clinic_id": "uuid-string",
        "clinic_name": "City Health",
        "role": "DOCTOR",
        "is_active": true
      }
    ]
  }
  ```

**Frontend Implementation Notes**:
- **Caching**: Fetch this once on app load (after login) and store in a global context (e.g., Redux, Zustand, or React Context) to populate user avatars and names throughout the app.
- **Dynamic Response**: If a user is purely a patient (no memberships and not an admin), `doctor_profile` and `memberships` will be omitted from the response.

### 1.4 Manage Doctor Profile
**Endpoint Overview**: `POST /users/me/doctor-profile/`
- **Description**: Create doctor credentials (requires `IsApprovedDoctor` permission or Admin intervention in some setups).
- **Roles**: Authenticated, IsApprovedDoctor

**Request Requirements**:
- **Headers**: `Authorization: Bearer <access_token>`
- **Body**:
  ```json
  {
    "license_number": "MED-789",  // [REQUIRED] String
    "specialization": "Pediatrics",// [REQUIRED] String
    "bio": "Specialist in children's health." // [OPTIONAL] String
  }
  ```

---

## 🏥 2. Clinics & Memberships

### 2.1 List / Manage Clinics
**Endpoint Overview**: `GET /clinics/` & `POST /clinics/`
- **Description**: List all clinics or create a new clinic (Admin only).
- **Roles**: GET: Authenticated Users | POST/DELETE: Platform Admin | PATCH: Clinic Admin

**Request Requirements (POST)**:
- **Headers**: `Authorization: Bearer <access_token>`
- **Body**:
  ```json
  {
    "name": "General Hospital",       // [REQUIRED] String
    "email": "contact@general.com",   // [REQUIRED] String
    "phone": "+123456789",            // [REQUIRED] String
    "address": "123 Main St",         // [REQUIRED] String
    "is_active": true                 // [OPTIONAL] Boolean
  }
  ```

**Response Schemas**:
- **200 OK (GET)**: Paginated response with `count`, `next`, `previous`, and `results` fields. `results` is an array of Clinic objects. The default page size is 20; use `?page=<number>` to select a page or `?page_size=<number>` to choose a page size (up to 100).

### 2.2 Discover Doctors at a Clinic
**Endpoint Overview**: `GET /clinics/<clinic_pk>/doctors/`
- **Description**: List active doctors assigned to an active clinic.
- **Roles**: Any authenticated user.
- **Response**: Paginated object with `count`, `next`, `previous`, and `results`. Each doctor result contains `doctor_id`, `full_name`, `specialization`, and `consultation_fee`.
- **Pagination**: Defaults to 20 results. Use `?page=<number>` or `?page_size=<number>` (maximum 100).

**Endpoint Overview**: `GET /clinics/<clinic_pk>/patients/?search=<term>`
- **Description**: Search active registered patient accounts by first name, last name, username, email, or phone for manual appointment booking.
- **Roles**: Platform Admin, or active Clinic Admin/Receptionist membership at this clinic.
- **Request**: `search` must contain at least two characters.
- **Response**: Paginated object with `count`, `next`, `previous`, and `results`. Each patient result contains `id`, `full_name`, `email`, and `phone`.
- **Pagination**: Defaults to 20 results. Use `&page=<number>` or `&page_size=<number>` (maximum 100).

### 2.3 Manage Clinic Staff (Memberships)
**Endpoint Overview**: `GET /clinics/<clinic_pk>/memberships/` & `POST /clinics/<clinic_pk>/memberships/`
- **Description**: Retrieve or assign staff to a specific clinic.
- **Roles**: Clinic Admin (for their clinic), Platform Admin

**Request Requirements (POST)**:
- **Headers**: `Authorization: Bearer <access_token>`
- **Body**:
  ```json
  {
    "user": "uuid-string",            // [REQUIRED] UUID of the User
    "role": "DOCTOR",                 // [REQUIRED] String (CLINIC_ADMIN, DOCTOR, RECEPTIONIST, PATIENT)
    "is_active": true                 // [OPTIONAL] Boolean
  }
  ```
  *(Note: `clinic` is inferred from the URL `clinic_pk`)*

---

## 📅 3. Schedules (Doctor Availability)

### 3.1 Fetch Available Slots
**Endpoint Overview**: `GET /schedules/available-slots/`
- **Description**: Retrieve generated available slots for a specific doctor at a clinic on a given date.
- **Roles**: All Authenticated Users (Patients Booking)

**Request Requirements**:
- **Headers**: `Authorization: Bearer <access_token>`
- **Query Parameters**:
  - `doctor`: [REQUIRED] UUID of the doctor
  - `clinic`: [REQUIRED] UUID of the clinic
  - `date`: [REQUIRED] String in format `YYYY-MM-DD`

**Response Schemas**:
- **200 OK**:
  ```json
  {
    "doctor_id": "uuid-string",
    "clinic_id": "uuid-string",
    "date": "2026-08-10",
    "total_slots": 4,
    "slots": [
      "09:00:00",
      "09:30:00",
      "10:00:00",
      "10:30:00"
    ]
  }
  ```

**Frontend Implementation Notes**:
- **Booking Flow**: Build a 3-step wizard (Select Clinic -> Select Doctor -> Select Date/Slot) using this endpoint for the final step.


### 3.2 Manage Doctor Schedules
**Endpoint Overview**: `POST /schedules/`
- **Description**: Add weekly schedule blocks for a doctor.
- **Roles**: Doctors (for themselves), Clinic Admins, Platform Admins

**Request Requirements**:
- **Headers**: `Authorization: Bearer <access_token>`
- **Body (If Doctor)**:
  ```json
  {
    "clinic": "uuid-string",        // [REQUIRED] UUID
    "day_of_week": 1,               // [REQUIRED] Integer (0=Monday, 6=Sunday)
    "start_time": "09:00:00",       // [REQUIRED] Time String
    "end_time": "17:00:00",         // [REQUIRED] Time String
    "slot_duration_mins": 30        // [OPTIONAL] Integer (Default 30)
  }
  ```
- **Body (If Admin)**: Must also include `"doctor": "uuid-string"` as they can create schedules for others.

---

## 🩺 4. Appointments

### 4.1 Book an Appointment
**Endpoint Overview**: `POST /appointments/`
- **Description**: Book a time slot. Prevents double bookings and ensures schedule alignment.
- **Roles**: Patients, Receptionists, Admins

**Request Requirements**:
- **Headers**: `Authorization: Bearer <access_token>`
- **Body**:
  ```json
  {
    "clinic": "uuid-string",        // [REQUIRED] UUID
    "doctor": "uuid-string",        // [REQUIRED] UUID
    "appointment_date": "2026-08-10",// [REQUIRED] String YYYY-MM-DD
    "start_time": "09:00:00",       // [REQUIRED] Time String
    "end_time": "09:30:00",         // [REQUIRED] Time String
    "reason": "Routine Checkup",    // [OPTIONAL] String
    "patient": "uuid-string"        // [OPTIONAL] UUID (Admins/Receptionists only. Patients auto-assigned to self)
  }
  ```

**Response Schemas**:
- **201 Created**: Returns the booked appointment.
- **400 Bad Request**: Returns specific errors e.g. `{"slot_error": "This slot was just booked by another user."}`

**Frontend Implementation Notes**:
- **Race Conditions**: Always handle `400 Bad Request` with `slot_error` gracefully by prompting the user to pick another slot (the system prevents double-booking at the database transaction level).


### 4.2 Update Appointment Status & Cancel
**Endpoint Overview**: 
- `PATCH /appointments/<id>/update-status/` (Doctors/Admins)
- `POST /appointments/<id>/cancel/` (All Participants)

**Request Requirements (Update Status)**:
- **Body**:
  ```json
  {
    "status": "CONFIRMED" // [REQUIRED] String. Options: CONFIRMED, CANCELLED, COMPLETED, NO_SHOW
  }
  ```

**Frontend Implementation Notes**:
- Ensure your UI restricts status transitions based on logic (e.g., Cannot transition from `CANCELLED` to `COMPLETED`).

---

## 📋 5. Medical Records & Prescriptions

### 5.1 Create Medical Record
**Endpoint Overview**: `POST /medical/records/`
- **Description**: Doctors create an Electronic Health Record (EHR) during/after an appointment.
- **Roles**: Doctors

**Request Requirements**:
- **Headers**: `Authorization: Bearer <access_token>`
- **Body**:
  ```json
  {
    "patient": "uuid-string",       // [REQUIRED] UUID
    "clinic": "uuid-string",        // [REQUIRED] UUID
    "appointment": "uuid-string",   // [OPTIONAL] UUID
    "symptoms": "Cough and fever",  // [REQUIRED] String
    "diagnosis": "Viral Infection", // [REQUIRED] String
    "treatment_plan": "Rest",       // [OPTIONAL] String
    "notes": "Patient is improving",// [OPTIONAL] String
    "vital_signs": {                // [OPTIONAL] JSON Object. Defaults to empty {}
      "bp": "120/80",
      "temp": "98.6F"
    }
  }
  ```
  *(Note: `doctor` is automatically assigned to the authenticated user)*

### 5.2 Create Prescription
**Endpoint Overview**: `POST /medical/prescriptions/`
- **Description**: Add a medication prescription attached to a medical record.
- **Roles**: Doctors

**Request Requirements**:
- **Headers**: `Authorization: Bearer <access_token>`
- **Body**:
  ```json
  {
    "medical_record": "uuid-string",            // [REQUIRED] UUID
    "general_instructions": "Take after meals", // [OPTIONAL] String
    "items": [                                  // [REQUIRED] Array
      {
        "medication_name": "Amoxicillin",       // [REQUIRED] String
        "dosage": "500mg",                      // [REQUIRED] String
        "frequency": "Twice daily",             // [REQUIRED] String
        "duration": "7 days",                   // [REQUIRED] String
        "instructions": "Before sleep"          // [OPTIONAL] String
      }
    ]
  }
  ```
  *(Note: `patient`, `clinic`, and `doctor` are automatically inferred from the provided `medical_record` ID)*

**Response Schemas**:
- **201 Created**: Returns the populated prescription with nested items.

**Frontend Implementation Notes**:
- **Form UI**: For prescriptions, use a dynamic "Add Medication" array form field (e.g., React Hook Form `useFieldArray`) so doctors can quickly add multiple medications before submitting the single JSON payload.
- **Null Handling**: Ensure `vital_signs` payload is sent as an empty object `{}` rather than `null` if the doctor leaves vitals blank.

---

## 6. Stripe Payments

### 6.1 Create Appointment Payment

**Endpoint Overview**: `POST /appointments/create-payment/`
- **Description**: Validates appointment details, reserves the selected slot, creates a Stripe PaymentIntent, and returns the data needed by the frontend to complete payment.
- **Roles**: Authenticated Patients

**Request Requirements**:
- **Headers**: `Authorization: Bearer <access_token>`
- **Body**:
  ```json
  {
    "clinic": "uuid-string",
    "doctor": "uuid-string",
    "appointment_date": "2026-08-10",
    "start_time": "09:00:00",
    "end_time": "09:30:00",
    "reason": "Routine Checkup"
  }
  ```

Do not send an amount from the frontend. The backend calculates the amount from the doctor's clinic membership consultation fee.

**Response Schemas**:
- **201 Created**:
  ```json
  {
    "appointment_id": "uuid-string",
    "payment_id": "uuid-string",
    "client_secret": "pi_xxx_secret_xxx",
    "publishable_key": "pk_test_xxx",
    "amount": "75.50",
    "currency": "usd",
    "status": "PENDING"
  }
  ```

**Frontend Implementation Notes**:
- Use `publishable_key` with Stripe.js on the frontend.
- Use `client_secret` to confirm the PaymentIntent.
- After frontend payment confirmation, poll or fetch `GET /payments/<payment_id>/` or refresh the appointment.
- Do not mark an appointment paid or confirmed from frontend state alone. The backend confirms the appointment only after Stripe sends a verified webhook.

### 6.2 Fetch Payment Status

**Endpoint Overview**: `GET /payments/<payment_id>/`
- **Description**: Returns the current payment status for an authorized participant/admin.
- **Roles**: Payment patient, appointment doctor, clinic admin/receptionist for the appointment clinic, platform admin

**Response Schemas**:
- **200 OK**:
  ```json
  {
    "id": "uuid-string",
    "appointment_id": "uuid-string",
    "amount": "75.50",
    "currency": "usd",
    "status": "PAID",
    "created_at": "2026-09-05T10:00:00Z",
    "updated_at": "2026-09-05T10:01:00Z"
  }
  ```

### 6.3 Stripe Webhook

**Endpoint Overview**: `POST /payments/stripe/webhook/`
- **Description**: Backend-only endpoint called by Stripe.
- **Roles**: Public URL, but protected by Stripe webhook signature verification.

**Frontend Implementation Notes**:
- The frontend must never call this endpoint manually.
- Successful Stripe payment changes payment status from `PENDING` to `PAID` and appointment status from `PENDING_PAYMENT` to `CONFIRMED`.
- Failed payment changes payment status to `FAILED` and appointment status to `PAYMENT_FAILED`.
- Cancelled payment changes payment status to `CANCELLED` and appointment status to `CANCELLED`.
- Duplicate Stripe webhook events are ignored safely.
