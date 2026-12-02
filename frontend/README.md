# CareSync frontend

Next.js App Router frontend for the existing Django clinic platform. Production components call the documented backend through a same-origin server proxy. Test fixtures live only under `tests/`.

## Run locally

Use Node.js 24 LTS and npm. From this directory:

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open http://127.0.0.1:3000. Run your existing Django application separately at http://127.0.0.1:8000 using its documented environment and startup procedure. This frontend does not migrate or modify the backend. Real login requires an activated backend account.

## Checks

```powershell
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
npm run format:check
```

Browser tests use installed Microsoft Edge and intercept API/Stripe requests with test-only fixtures. They verify frontend workflows, not real Stripe transactions or backend authorization enforcement. Unit tests cover permissions, payloads, refresh concurrency, cookie handling, forms and error states.

## Production

```powershell
npm run build
npm start
```

Deploy as a Node.js application behind HTTPS; static export cannot support the session/proxy route handlers. Configure the exact public origin and server-reachable Django URL. The start script binds loopback for a local reverse proxy; container deployments can use `npx next start --hostname 0.0.0.0`. Run checks in CI, redact authentication/payment URLs in access logs, and never cache `/api/*` responses.

See [environment setup](ENVIRONMENT.md), [route inventory](ROUTES.md), [API integration](API_INTEGRATION.md), [authentication](AUTHENTICATION.md), [Stripe setup](STRIPE_FRONTEND.md), and [backend gaps](FRONTEND_BACKEND_GAPS.md).

## Interface

Public landing/information pages, email account workflows, five role workspaces, clinic and staff management, weekly availability/closures/leave, paid and manual booking, appointment lifecycle, clinical records/prescriptions, profile/settings, platform users and operations. Reusable accessible forms, pickers, paginated tables, loading/error states, status badges and confirmation dialogs support the feature pages. Navy/teal styling is responsive and respects reduced motion.

Before public launch, connect and validate against your running Django and Stripe test environment, configure email links, and replace the operator-specific privacy/terms copy. No backend files were changed.

## Verification — 9 September 2026

- Dependency installation completed; npm reported zero known vulnerabilities.
- ESLint, TypeScript, production build and Prettier checks passed.
- Vitest: 38 tests passed across five suites.
- Playwright on Edge: 10 tests passed, including paid booking, backend payment confirmation, clinical authoring, cancellation and mobile focus handling.
- Desktop and mobile landing screenshots were visually inspected.
- Local Django `/health/` returned HTTP 200. Authenticated Django workflows and real Stripe payments have not been exercised with live test accounts.

Dependencies are pinned with a lockfile. ESLint 9 is retained because the installed Next.js React lint plugin fails with ESLint 10; revisit that compatibility when upgrading the lint stack.
