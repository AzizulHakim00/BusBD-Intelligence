# BusBD Intelligence

A full-stack intercity bus platform for Bangladesh, built with Spring Boot 3, Java 21, React, TypeScript, PostgreSQL and Redis. It combines passenger booking, operator administration, driver tracking and a Groq-powered assistant grounded in application data.

## Android and iOS applications

The separate `mobile-apps` branch includes native Capacitor projects with bundled UI, secure session storage, phone navigation, foreground GPS and automated Android/iOS builds. See [mobile setup, downloads and iPhone signing](documentation/MOBILE_APPS.md). Website deployment continues to use `main`.

## Passenger experience

- Dedicated illustrated `/login` and `/register` pages, with Demo Passenger and Demo Admin buttons beneath Sign in.
- Search by route, Bangladesh-local travel date and passenger count; sort by departure, fare or duration.
- Coach-specific seat layouts, eligibility checks, boarding/dropping points, per-seat passenger details and discounts.
- Two-step seat hold and explicitly simulated payment, with a visible hold-expiry countdown.
- Signed QR tickets, print view, account wallet, cancellation and simulated refunds.
- Guest lookup requires booking reference and email and excludes QR/signing tokens and sensitive contact fields.
- GPS reports labelled with freshness and simulation state; installable PWA shell and device-local journey tools.

## Operations and drivers

The Operations workspace provides fleet creation/editing, routes, departures, booking management, support queues, pagination and administrator activity history. Operator roles are scoped to their assigned transport company. Driver accounts use `/driver` to view assignments, start/end trips, send GPS and report incidents.

## AI assistant

Ask BusBD uses Groq's `openai/gpt-oss-120b` with a bounded function-calling loop. Tools search actual departures, check fresh seats, retrieve trip GPS, read only the current user's bookings and explain configured cancellation rules. The assistant handles English, Bangla and Romanized Bangla. Support-case preparation creates a proposal; only the authenticated user's confirmation submits it.

Credentials remain server-side. Provider failure is shown explicitly; no keyword fallback is presented as model output. The optional secondary credential is used for authentication failure, not to bypass rate limits. ETA displays are schedule estimates; this repository does not claim a trained or validated predictive ETA model.

## Run locally

```sh
cp .env.example .env
# Set GROQ_API_KEY in .env to enable AI; the rest of the app works without it.
docker compose up --build
```

Open `http://localhost:8080/login`. Docker Compose provisions PostgreSQL and Redis. Use sample information in shared demo accounts. Real payment processing is intentionally disabled; no money is charged or transferred.

For production, disable demo accounts and simulation, set strong JWT/ticket secrets, configure the persistent database and Redis, and use `DATABASE_FALLBACK_ENABLED=false`. Existing `@busbd.local` accounts cannot authenticate when demo mode is disabled. Changing demo mode is not a substitute for reviewing permissions and retaining only appropriate data.

## Reliability and performance

- Redis TTL seat holds with conditional release; bounded seat-key reads instead of global Redis `KEYS`.
- Database seat uniqueness, transaction-level inventory locks, idempotent confirmation and cancellation, and post-commit hold cleanup.
- Caffeine read caches: search 10 seconds, public summary 30 seconds and catalogue 5 minutes, evicted after relevant commits.
- Fresh seat/payment/confirmation checks; per-user request deduplication and invalidation in the frontend.
- Joined, date-filtered trip search; paginated operational lists; lazy-loaded map and workspaces.
- Persistent logout revocation, active-account checks, request throttling, scoped permissions, validation and CSP.
- Flyway relational constraints; database startup failure does not silently accept ephemeral bookings.

## Verification

```sh
cd frontend
npm ci
npm run build
npx playwright install --with-deps chromium
npm run test:auth
```

```sh
mvn -f backend/pom.xml test
# Additional tests against an isolated Redis instance:
BUSBD_REDIS_TESTS=true BUSBD_TEST_REDIS_URL=redis://127.0.0.1:6379 mvn -f backend/pom.xml test
```

With a seeded local app running, `npm run test:live --prefix frontend` exercises real search, holds, QR booking, cancellation and admin creation workflows. Set `BUSBD_TEST_LIVE_AI=true` to include live English/Bangla Groq tool checks. This script creates sample records; use an isolated demo database.

GitHub CI checks frontend builds, browser auth regressions, backend tests with Redis, image startup and full API smoke tests. See [release guide](documentation/release-guide.md) and [authentication details](documentation/authentication-pages.md).

## Hosting

The existing application is deployed to Render. `render.yaml` also describes a fresh web/PostgreSQL/Redis deployment with generated signing secrets and deployment after checks pass. Supply AI keys through service environment variables; never commit them. The Blueprint matches the existing Oregon resources; review the plan before adopting resources or changing regions. The free PostgreSQL instance expires on 2 January 2027 and must be upgraded or migrated before then for a lasting public demo.

### Route tracking and location

The map displays bundled OSRM/OpenStreetMap road snapshots for Dhaka–Chattogram, Dhaka–Cox's Bazar and Dhaka–Sylhet, with reverse directions supported. Each JSON in `backend/src/main/resources/tracking-routes/` records its source URL and retrieval date. Road data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the ODbL. These snapshots are route guides, not current road-closure or traffic feeds. Other configured stops use an explicitly labelled approximate guide; unknown places never receive an invented route.

“My location” requests browser permission and displays an accuracy circle. Passenger coordinates remain on the device and are removed with “Hide location.” GPS reports arrive every few seconds; the lightweight CSS 3D bus model moves smoothly between reported points and follows the known road geometry when appropriate. It stops extrapolating when updates stop, and respects reduced-motion settings. Google traffic opens separately through a Maps URL.

The demo simulator advances gradually along the road at its reported speed. Driver reports are stored with their actual source, and fresh driver GPS takes precedence over simulation.

### Interface regression checks

`npm --prefix frontend run test:tracking` covers road routes, location permission/refusal, moving bus models, GPS failures, cached-session recovery, assistant Stop/retry/timeout and composer alignment at 340, 390, 768 and 1440 pixels. `npm --prefix frontend run test:auth` covers the dedicated login/register pages and demo roles.

Run `BUSBD_BASE_URL=http://localhost:8080 npm --prefix frontend run test:live` against an isolated seeded demo. This test creates and cancels bookings, verifies QR tickets, saves a profile, submits/resolves support, creates admin records, and exercises driver start/end, GPS, offline synchronization and incident reporting. CI runs it with real Redis and the packaged application.
