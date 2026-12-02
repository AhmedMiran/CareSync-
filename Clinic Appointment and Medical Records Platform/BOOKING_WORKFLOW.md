# Scheduling and appointment workflow

## Why schedules and appointments are separate

A `DoctorSchedule` is recurring availability, not a reservation. It says that a
doctor normally works at a clinic on a weekday, for example every Tuesday from
09:00 to 17:00 with 30-minute slots.

An `Appointment` is one patient's reservation on one calendar date, for example
Tuesday 2026-09-08 from 09:00 to 09:30. Active appointments make their matching
generated slot unavailable.

## Correct booking flow

1. A platform admin or clinic admin assigns an active `DOCTOR` membership and a
   positive consultation fee for the doctor at the clinic.
2. The doctor, clinic admin, or platform admin creates the recurring weekly
   schedule with `POST /schedules/`.
3. The client requests
   `GET /schedules/available-slots/?doctor=<uuid>&clinic=<uuid>&date=YYYY-MM-DD`.
4. The client displays only entries whose `is_available` value is `true` and
   sends the returned `start_time` and `end_time` unchanged.
5. A patient starts a paid booking with
   `POST /appointments/create-payment/`. The backend reserves the slot as
   `PENDING_PAYMENT` and returns a Stripe `client_secret`.
6. A verified Stripe success webhook changes the appointment to `CONFIRMED`.
   Failed or cancelled payment releases the appointment slot.

Clinic admins and receptionists may record manual/offline bookings for a patient
with `POST /appointments/`. These start as `PENDING` and can then be confirmed by
the assigned doctor or clinic staff. Patients cannot use this endpoint to bypass
payment.

## Roles

| Role | Schedule management | Appointment access |
| --- | --- | --- |
| Platform admin | Manage every schedule | View and manage every appointment |
| Clinic admin | Manage doctors' schedules in their clinic | Book for patients and manage clinic appointments |
| Doctor | Manage only their own schedule | View assigned appointments; cancel or update their status |
| Receptionist | Cannot change doctor availability | Book for patients and manage appointments in their clinic |
| Patient | Read available slots only | Pay/book for self, view own appointments, and cancel own appointments |

## Status lifecycle

- Paid booking: `PENDING_PAYMENT` -> `CONFIRMED` after the Stripe webhook.
- Manual booking: `PENDING` -> `CONFIRMED` or `CANCELLED`.
- Confirmed visit: `CONFIRMED` -> `COMPLETED`, `NO_SHOW`, or `CANCELLED`.
- `CANCELLED`, `PAYMENT_FAILED`, `COMPLETED`, and `NO_SHOW` are terminal.

Booking input must match a generated slot exactly. For a 30-minute schedule that
starts at 09:00, `09:00-09:30` is valid; `09:05-09:35` and `09:00-09:29` are not.
