# Environment

| Variable                   | Purpose                                                               | Local value             |
| -------------------------- | --------------------------------------------------------------------- | ----------------------- |
| `NEXT_PUBLIC_API_BASE_URL` | Backend origin fallback used by the server proxy; no `/api/v1` prefix | `http://127.0.0.1:8000` |
| `API_BASE_URL`             | Optional server-only backend origin override, useful in containers    | `http://django:8000`    |
| `NEXT_PUBLIC_APP_NAME`     | Application metadata name                                             | `CareSync`              |
| `NEXT_PUBLIC_APP_URL`      | Exact frontend origin trusted for session and proxy mutations         | `http://127.0.0.1:3000` |

Copy `.env.example` to `.env.local`. Production must use the real HTTPS application origin. Public variables are not secrets; never put Django, JWT signing, or Stripe secret keys in them. Stripe publishable key and PaymentIntent client secret are supplied by paid-booking responses, not environment constants.

For local development with Django on port 8000, set `API_BASE_URL=http://127.0.0.1:8000` (or `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000`). The frontend does not read `NEXT_PUBLIC_API_URL`; configure one of the variables above. Do not append `/api` or `/api/v1`; the backend proxy adds the documented API path. The browser talks only to the same-origin Next.js API, so browser CORS is not needed for these calls.

Clinic verification email links must use the frontend origin and route, for example `http://localhost:3000/clinic-requests/verify?token=<URL-encoded-token>`. The backend's `CLINIC_ADMIN_INVITATION_URL` should point to `http://localhost:3000/clinic-invitations/accept?token=<URL-encoded-token>`, and `CLINIC_STAFF_INVITATION_URL` should point to `http://localhost:3000/staff-invitations/accept?token=<URL-encoded-token>`. Use the deployed frontend origin in production. These variables belong in Django's environment, not Next.js. Keep Django's existing authorization controls enabled. Configure backend-generated activation, reset, staff invitation, clinic verification, and clinic-admin invitation email links for the frontend routes in ROUTES.md. Restart development after environment changes; rebuild when changing public values.
