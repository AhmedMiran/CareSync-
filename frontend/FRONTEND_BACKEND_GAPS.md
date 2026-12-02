# Frontend/backend gaps

No backend files were changed.

| Gap                                                                   | Current frontend behavior                                                               | Backend/configuration work                                                  |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Clinic admins cannot browse the global user directory                 | Email invitation flow is available; direct assignment is platform-only                  | Optional clinic-scoped existing-user lookup if direct assignment is desired |
| Appointment detail omits payment UUID and no recovery endpoint exists | Remember payment links in user-scoped session storage; show recovery limitation if lost | Return payment reference or add authorized recovery                         |
| Email link domain/templates require deployment configuration          | Activation/reset/email/invitation routes exist                                          | Point backend-generated links to frontend origin and test delivery          |
| No rescheduling contract                                              | No misleading reschedule action                                                         | Define atomic rescheduling endpoint/policy                                  |
| No contact-message endpoint                                           | Contact form is disabled with explanation                                               | Provide an approved contact destination or messaging contract               |
| No backend token revocation/logout endpoint documented                | Local cookie logout                                                                     | Optional server-side refresh-token revocation                               |

Doctor and patient discovery endpoints exist and are implemented. Reminder/SMS/chat/video/upload features and aggregate analytics are not invented. Legal/privacy copy identifies itself as requiring the operating clinic's final policy. Availability lists currently paginate backend-permitted entries and filter the selected clinic per page.

Release verification still requires a running Django environment with role-specific accounts and Stripe test webhooks. Mocked browser tests validate frontend behavior and payloads, not backend integration, clinical authorization enforcement, or successful real payments.
