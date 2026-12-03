# Release guide and portfolio walkthrough

## Architecture

```mermaid
flowchart TD
  Browser[React passenger and staff UI] --> API[Spring Boot API]
  API --> Auth[JWT and scoped authorization]
  API --> Booking[Booking transactions]
  Booking --> DB[(PostgreSQL)]
  Booking --> Redis[(Redis holds)]
  API --> Cache[Caffeine read caches]
  API --> Agent[Assistant tool loop]
  Agent --> Groq[Groq model API]
  Agent --> Tools[Authorized application tools]
  Tools --> Booking
  Tools --> DB
```

A model cannot grant itself access or perform a payment. Tool execution runs inside the application, and the current authenticated identity controls personal-data access. Support actions require a server-bound confirmation token. Raw ticket signing tokens and QR data are excluded from assistant booking context.

## Demo walkthrough

1. Open `/login` and choose Demo Passenger. Inspect the account wallet and profile.
2. Search Dhaka → Chattogram for tomorrow. Compare fares and choose a departure.
3. Select a regular seat or provide the required eligibility for a reserved seat. Enter passenger details and hold the seat.
4. Observe the hold countdown; confirm the explicitly simulated payment. Inspect and print the signed ticket.
5. Open My Trips and cancel the booking. The simulated refund is recorded once and inventory returns.
6. Sign out and choose Demo Admin. Add/edit fleet records, create a route/departure, inspect booking records and move a support case through its statuses.
7. Open Ask BusBD. Ask for the cancellation policy, actual departures in English/Bangla and your own bookings. Expand the data-source trace.
8. Ask it to prepare a support case. Review and explicitly confirm the proposed submission.
9. Use the driver sign-in to inspect assignments and GPS/incident workflows. Browser geolocation requires permission and a secure context.

## Deployment checks

Before publishing, use the current passing commit and verify migrations, Redis availability, secrets and service health. Preserve existing environment variables when adding AI configuration. Do not replace a valid external database connection merely because it is not listed as a Render-hosted database.

For an existing database, take a backup before applying the new foreign-key/check constraints and inspect any orphaned legacy records. A migration failure must be repaired rather than enabling an in-memory booking fallback.

After deploy, verify `/login`, `/register`, health/readiness, a date-filtered public search, demo role routing and assistant status. A real booking smoke test should use disposable sample data. Never describe a queued deploy as live.

## Validation evidence

Local validation included backend tests for seat conflicts, concurrent distinct-seat confirmation, repeat cancellation, idempotent replay, blocked/reserved seats, trip-state revalidation, guest QR redaction, date filtering, cache invalidation, operator isolation and assistant tool/confirmation boundaries. Real Chromium tests exercised a packaged application with Redis and the actual Groq provider in English and Bangla.

The final CI run is the authoritative record for the published commit. The live test uses an isolated H2 database plus real Redis; CI runs the production Docker build and API smoke test. PostgreSQL is used in Docker Compose/hosting and Flyway migrations target both databases. Tests do not establish trained ETA accuracy or unrestricted production scalability.

## CV wording

“Built BusBD Intelligence using Spring Boot, React/TypeScript, PostgreSQL and Redis, implementing transaction-safe seat booking, signed QR tickets, scoped operator administration and a Groq-powered assistant with authorized tools and user-confirmed support actions.”

Only add measured latency or scale figures after running and recording a reproducible load test. Payments/refunds remain simulations until a merchant integration is configured and verified.

The current Render deployment uses the existing Oregon web and Redis resources with `busbd-postgres`. The free database expires on 2 January 2027; upgrade or migrate it before expiry to preserve a usable CV demo. Payments remain simulated.

Demo mode maintains seven future days for the two seeded regular coaches, using Bangladesh dates. It preserves existing departures, cancellations, bookings and inventory, skips bus/driver overlaps and locks each coach while replenishing its timetable. It runs after startup and hourly. Disable `DEMO_MODE` for real operations; staff then manage the actual departure schedule.
