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

## Tracking and assistant recovery

Tracking uses accessible bus-shaped pins on OpenStreetMap roads, with follow, recenter and fleet controls. The Google traffic button uses the documented Maps URL action with `layer=traffic` and the selected coordinates. This opens actual Google Maps in another tab without an API key; it does not embed Google traffic or label simulated GPS as real traffic. Embedded Google Maps requires a separately configured billing-enabled Maps JavaScript API key.

Saved journey data is checked before rendering. Panel-level recovery boundaries isolate map, assistant and travel-tool failures; a root recovery page prevents an empty screen. Recovery can update the app shell and its service worker while preserving login and ticket records. Chunk-load failures get one automatic refresh before offering manual recovery. Cached fingerprinted assets are reused, while application metadata and API data stay on the network.

The assistant validates reply metadata, keeps failed questions for retry, supports stopping a request and discards responses after sign-out or identity changes. Cancellation responses include current server policy facts: 90% at least 24 hours before departure, 70% from 6 to under 24 hours, and online cancellation closed under 6 hours. These are demo refund estimates; no money moves.

Modern browsers can return a Promise from `scrollIntoView()`. Assistant scroll effects explicitly discard that return value rather than returning it to React as an effect cleanup function. The browser regression exercises Promise-returning scrolling in addition to the native installed browser behavior.

Search preserves exact configured city names and also recognizes Bangla names and common aliases (for example ঢাকা/Dacca and চট্টগ্রাম/Chittagong). The assistant accepts Bangla digits in ISO dates and can inspect the actual route catalog before searching. Live Bangla validation compares the returned journeys with the same English public search; invoking a tool alone is not treated as a successful lookup.

Assistant journey context converts every departure/arrival to `Asia/Dhaka` before calling the model and supplies explicit local date/time fields. This avoids displaying the UTC clock value as a Bangladesh departure. Personal booking context uses the same conversion while retaining its existing privacy redaction.
