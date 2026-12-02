I want you to integrate Stripe payments into this existing Django REST Framework Clinic Appointment & Medical Records Platform.

First inspect the existing project carefully, especially:

- appointments/models.py
- appointments/serializers.py
- appointments/views.py
- appointments/urls.py
- clinics/models.py
- schedules/models.py
- settings.py
- root urls.py
- any existing service/helper files related to appointment creation

Also read AGENTS.md if it exists.

IMPORTANT:
Do not rewrite unrelated parts of the project.
Reuse the existing architecture and models wherever possible.
Keep the implementation clean, production-oriented, and easy to understand.

## Current Booking Flow

The application currently books appointments through:

POST /appointments/

The request contains approximately:

{
    "clinic": "uuid",
    "doctor": "uuid",
    "appointment_date": "YYYY-MM-DD",
    "start_time": "HH:MM:SS",
    "end_time": "HH:MM:SS",
    "reason": "optional"
}

Patients are automatically assigned to themselves.

The existing appointment booking logic already validates doctor schedules and prevents double booking/race conditions.

I now want Stripe payment to be part of this booking process.

# Desired Flow

I want the patient booking flow to become:

1. Patient selects clinic.
2. Patient selects doctor.
3. Patient selects date and available time slot.
4. Patient clicks "Book Appointment".
5. Backend validates that:
   - doctor exists
   - clinic exists
   - doctor belongs to / works at the clinic where applicable
   - selected slot belongs to doctor's schedule
   - slot is still available
6. Backend determines the appointment consultation fee from the backend.
7. NEVER trust an amount sent from the frontend.
8. Backend creates the appropriate Stripe payment object/session.
9. Backend returns the information required by the frontend to complete Stripe payment.
10. Patient completes payment using Stripe.
11. Stripe sends a webhook to our backend.
12. Backend verifies the Stripe webhook signature.
13. Only after verified successful payment should the appointment become paid/confirmed.
14. Failed or cancelled payments must NOT result in a confirmed appointment.
15. Duplicate Stripe webhook events must not create duplicate appointments or duplicate payments.

# Important Slot Reservation Problem

There is an important race-condition issue:

A user might begin Stripe payment for a slot while another user tries to book the same slot.

Inspect the current appointment transaction/double-booking implementation and design a safe solution.

Prefer a temporary reservation / pending appointment approach if appropriate.

For example:

AVAILABLE SLOT
      ↓
Create pending appointment/reservation
      ↓
Create Stripe PaymentIntent/Checkout Session
      ↓
Payment succeeds
      ↓
Stripe webhook
      ↓
Verify webhook
      ↓
Mark payment PAID
      ↓
Confirm appointment

If payment fails, is cancelled, or the reservation expires:

PENDING appointment/reservation
      ↓
CANCELLED / PAYMENT_FAILED / EXPIRED
      ↓
slot becomes available again

Do NOT hold database transactions open while waiting for Stripe or the frontend.

Implement the safest simple solution that fits the existing project.

# Stripe Integration Requirements

Use Stripe's official Python SDK.

Add Stripe through the project's dependency management system.

Do NOT hardcode any Stripe API keys.

Use environment variables such as:

STRIPE_SECRET_KEY
STRIPE_PUBLISHABLE_KEY
STRIPE_WEBHOOK_SECRET

Configure them safely in Django settings.

Never expose STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET to the frontend.

Only expose the publishable key if the frontend needs it.

# Payment Model

Inspect the existing models first.

If there is no payment model, create a clean Payment model associated with an Appointment.

A reasonable design may include fields such as:

- id
- appointment
- user/patient if necessary
- amount
- currency
- status
- stripe_payment_intent_id OR stripe_checkout_session_id
- stripe_event_id if useful for idempotency
- created_at
- updated_at

Use appropriate enums/choices such as:

PENDING
PAID
FAILED
CANCELLED
REFUNDED

Do not blindly use these exact fields if the existing architecture suggests something cleaner.

The database should store money using DecimalField, never float.

# Appointment Status

Inspect the existing Appointment model and its current status choices.

Do not unnecessarily break existing statuses.

If required, add an appropriate state such as:

PENDING_PAYMENT

Then the intended lifecycle should be approximately:

PENDING_PAYMENT
      ↓
Stripe payment successful
      ↓
CONFIRMED

and if payment fails/expires:

PENDING_PAYMENT
      ↓
CANCELLED / PAYMENT_FAILED

Choose the cleanest approach based on the existing model.

# Appointment Fee

Inspect whether doctors, clinics, schedules, or another model already contains a consultation/appointment fee.

If a fee already exists:
use that fee.

If no fee exists:
tell me where you recommend storing the consultation fee before adding it.

A likely location could be DoctorProfile, ClinicMembership, doctor-clinic relationship, or another existing model depending on the current architecture.

Do NOT make up a fee.

Do NOT trust:

{
    "amount": 5000
}

from the frontend.

The backend must calculate/read the amount itself.

# API Design

Create clean REST API endpoints appropriate for the existing architecture.

A possible design is:

POST /appointments/create-payment/

Request:

{
    "clinic": "...",
    "doctor": "...",
    "appointment_date": "...",
    "start_time": "...",
    "end_time": "...",
    "reason": "..."
}

The backend should:

- authenticate the patient
- validate booking information
- validate slot availability
- determine consultation fee
- create pending appointment/reservation
- create Stripe payment
- associate Stripe payment with that appointment
- return the information required for frontend payment

Example response conceptually:

{
    "appointment_id": "...",
    "payment_id": "...",
    "client_secret": "...",
    "amount": "...",
    "currency": "..."
}

Adapt this based on whether you choose Stripe PaymentIntent or Stripe Checkout.

Also create:

POST /payments/stripe/webhook/

The webhook must NOT require JWT authentication because Stripe calls it directly.

However, it MUST verify Stripe's webhook signature using:

STRIPE_WEBHOOK_SECRET

Do not mark payments successful simply because the frontend says payment succeeded.

Only trust verified Stripe webhook events / Stripe server-side verification.

# Stripe Webhook

Handle the Stripe event(s) required for the payment method you choose.

For successful payment:

1. Verify signature.
2. Identify payment/appointment using Stripe metadata or stored Stripe IDs.
3. Use database transaction.atomic() where appropriate.
4. Lock relevant rows with select_for_update() where needed.
5. Check if the payment has already been processed.
6. Mark Payment as PAID.
7. Mark Appointment as CONFIRMED.
8. Save Stripe identifiers safely.

The webhook MUST be idempotent.

If Stripe sends the same webhook twice, nothing should be duplicated.

Consider storing Stripe event IDs or checking existing payment state.

# Stripe Metadata

When creating the Stripe payment, attach useful metadata such as:

appointment_id
payment_id
patient_id

Do not put sensitive medical information into Stripe metadata.

Do NOT send:
- symptoms
- diagnosis
- medical record content
- prescription information
- other sensitive health information

# Security

Follow these rules strictly:

- never hardcode Stripe secret keys
- never log Stripe secrets
- never trust payment amount from frontend
- verify webhook signatures
- require authentication for payment creation
- ensure users can only pay for their own appointment
- prevent users from modifying payment state manually
- prevent duplicate appointments
- prevent duplicate payments
- use Decimal for monetary values
- convert amount correctly to Stripe's smallest currency unit
- use database transactions for final payment/appointment state updates
- don't expose unnecessary Stripe data
- don't expose medical data to Stripe

# Existing Appointment Rules

Preserve the existing booking behavior:

- patient is automatically assigned when the authenticated patient books
- admins/receptionists may have different booking behavior
- existing doctor schedule validation must continue working
- existing double-booking protection must continue working
- existing appointment cancellation/status endpoints should not be unnecessarily broken

Inspect existing permissions and preserve them.

# Cancellation

Inspect the existing:

POST /appointments/<id>/cancel/

Decide how cancellation should behave for a paid appointment.

For now:

DO NOT automatically implement Stripe refunds unless there is already a refund requirement.

Instead, structure the payment model so refunds can be added later.

If cancellation of a PAID appointment currently creates a business-rule problem, explain it to me.

# Frontend Contract

After implementing the backend, update the API integration documentation so the React frontend developer knows:

1. endpoint used to start appointment payment
2. request payload
3. response payload
4. how to use Stripe on frontend
5. what happens after successful payment
6. payment status endpoint if required
7. appointment status behavior
8. failed payment behavior
9. cancelled payment behavior
10. webhook is backend-only and must never be called manually by frontend

Keep frontend instructions framework-neutral where possible, but the frontend currently uses React.

# Tests

Add meaningful automated tests.

At minimum test:

1. authenticated patient can create payment for valid available slot
2. unauthenticated user cannot create payment
3. invalid doctor/clinic rejected
4. unavailable slot rejected
5. amount comes from backend and cannot be manipulated by frontend
6. pending appointment/payment is created correctly
7. valid Stripe webhook confirms payment
8. invalid webhook signature rejected
9. duplicate webhook does not duplicate processing
10. failed Stripe payment does not confirm appointment
11. two patients cannot successfully reserve/book the same slot
12. patient cannot pay for another patient's appointment

Mock Stripe API calls in unit tests.

Do not make real Stripe network calls during tests.

# Code Structure

Do not put all Stripe logic inside serializers or ViewSets.

Prefer clean separation such as:

payments/
    models.py
    serializers.py
    views.py
    urls.py
    services.py

OR use the existing project structure if it already has an appropriate payments module.

Stripe-specific business logic should preferably live in a service layer rather than being spread through serializers/views.

Example responsibilities:

services.py
- create Stripe payment
- process successful payment
- process webhook event
- payment-related transactional logic

views.py
- request validation
- permissions
- HTTP responses

models.py
- payment persistence

But first inspect the project and fit the implementation into the existing architecture.

# Migrations

If models are changed:

- create proper Django migrations
- do not delete or rewrite old migrations
- do not manually modify the database
- tell me exactly what migration was created

# Environment File

If the project has .env.example, update it with placeholders:

STRIPE_SECRET_KEY=
STRIPE_PUBLISHABLE_KEY=
STRIPE_WEBHOOK_SECRET=

Never put real secrets inside committed files.

Ensure .env is ignored by Git if appropriate.

# Before Changing Code

FIRST inspect the relevant files and give me a concise implementation plan containing:

1. existing appointment booking architecture
2. files that need modification
3. new files that need creation
4. where consultation fee currently comes from
5. proposed Payment model
6. proposed appointment/payment lifecycle
7. Stripe PaymentIntent vs Stripe Checkout recommendation for THIS project
8. how you will solve slot reservation/race conditions
9. API endpoints you plan to create
10. migrations required

DO NOT change any file in this first step.

Wait for my approval after presenting the plan.

Keep the explanation concise and avoid reading unrelated files.