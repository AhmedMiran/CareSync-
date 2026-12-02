# Stripe Payment Implementation

## What Was Added

Stripe payments are now integrated through a new `payments` Django app. Appointment payment creation reserves a slot with `PENDING_PAYMENT`, creates a Stripe PaymentIntent, and returns a `client_secret` for the frontend. Appointments are only marked `CONFIRMED` after a verified Stripe webhook reports successful payment.

## Main Flow

1. Patient calls `POST /appointments/create-payment/` with clinic, doctor, date, slot, and optional reason.
2. Backend validates the doctor, clinic, doctor membership, schedule, and slot availability.
3. Backend reads the consultation fee from the doctor `ClinicMembership.consultation_fee`.
4. Backend creates an appointment with status `PENDING_PAYMENT`.
5. Backend creates a `Payment` row with status `PENDING`.
6. Backend creates a Stripe PaymentIntent and returns its `client_secret`.
7. Stripe sends `POST /payments/stripe/webhook/`.
8. Backend verifies the Stripe signature and confirms the appointment only for `payment_intent.succeeded`.

## Environment

Set these variables before running payment flows:

```env
STRIPE_SECRET_KEY=
STRIPE_PUBLISHABLE_KEY=
STRIPE_WEBHOOK_SECRET=replace-with-provider-issued-secret
STRIPE_CURRENCY=usd
```

The Stripe Python SDK is required:

```powershell
pip install stripe
```

## Database

Run migrations:

```powershell
python manage.py migrate
```

Created migrations:

- `clinics/migrations/0003_clinicmembership_consultation_fee.py`
- `appointments/migrations/0002_remove_appointment_prevent_double_booking_and_more.py`
- `payments/migrations/0001_initial.py`

## Changed Files

- Added `payments/` app with model, serializers, services, views, URLs, and tests.
- Added `consultation_fee` to `ClinicMembership`.
- Added appointment statuses `PENDING_PAYMENT` and `PAYMENT_FAILED`.
- Updated appointment double-booking constraint to reserve `PENDING_PAYMENT` slots.
- Fixed appointment validation to use `django.utils.timezone`.
- Fixed available-slot generation to treat `PENDING_PAYMENT`, `PENDING`, and `CONFIRMED` as unavailable.

## Verification

Tests run:

```powershell
$env:DATABASE_URL='sqlite:///test_stripe.sqlite3'; python manage.py test appointments
```

Result: 11 tests passed. Stripe API calls are mocked in tests.
