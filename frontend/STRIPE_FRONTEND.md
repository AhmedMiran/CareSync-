# Stripe frontend

Configure Stripe test secrets and webhook delivery in the existing backend following its own documentation. Never add a secret API key to this frontend.

1. Sign in as a patient with an activated account.
2. Choose an active clinic, discover a doctor, and select a returned available slot.
3. `/appointments/create-payment/` supplies appointment/payment IDs, amount, currency, publishable key and client secret.
4. Stripe Elements collects payment details directly. The client calls `confirmPayment` with a return URL at `/payments/{payment_id}`.
5. The UI polls backend payment state and related appointment state. A successful browser confirmation alone never marks the appointment confirmed.

Client secrets remain in component memory. Session storage holds only a user-scoped appointment-to-payment ID mapping and is cleared at logout. Losing that mapping exposes a backend limitation: appointment detail has no payment ID/recovery endpoint. Refreshing checkout cannot reconstruct its client secret; users can check the saved payment status instead.

Pending and refund-pending states poll while visible. Failed/cancelled/refunded/refund-failed states show distinct messages. Backend cancellation responses decide refund eligibility. Browser tests use a Stripe stub solely in tests; real Elements, webhook timing, declined cards and redirects still require a connected Stripe test environment before release.
