# Authentication pages

BusBD now has dedicated `/login` and `/register` routes. The existing homepage remains the public entry point; its Sign in button opens the full page. Passenger-account shortcuts also lead to the page instead of opening another login form.

The login scene uses an original illustrated smart-transit scene with a teal-and-ivory coach, route nodes and a connected city, exported as an optimized WebP. CSS provides a gentle illustration drift and a moving light accent; this is an animated image scene, not an MP4. There are no external video or image requests. Animation can be paused and respects reduced-motion preferences. The layout changes to a compact image header on phones.

## Sign-in behaviour

- Normal email/password login and registration use the existing authentication APIs.
- Demo Passenger and Demo Admin buttons appear immediately below Sign in when `/api/auth/options` returns `demoEnabled: true`.
- Buttons call `/api/auth/demo/passenger` and `/api/auth/demo/admin`. These endpoints authenticate the existing seeded accounts through AuthService and return normal signed JWTs; the UI does not grant roles itself.
- Demo endpoints return 404 when demo mode is disabled or an unsupported role is requested.
- Newly seeded demo users and demo enhancements run only with `busbd.demo-mode=true`. Existing demo identities are not deleted by this change. Disabling demo mode does not remove previously seeded accounts; remove or disable those accounts before putting real data in an environment.
- Passengers land at `/account`, with profile editing, ticket history and cancellation. Operations roles land at `/operations`. Main-app and passenger-wallet actions share `busbd_token`.
- Server mappings and security rules permit the HTML page routes. API authorization is still enforced independently.
- Direct page refresh, browser Back, visible error states and submission disabling are supported. Registration is passenger-only.

## Validation

```sh
cd frontend
npm ci
npm run build
npx playwright install --with-deps chromium
npm run test:auth
```

The browser regression starts its own preview server and uses a fixture API. It checks full-page login, demo-button placement and role routing, session refresh, registration, logout, login errors, browser Back, a 390px viewport, animation pause and demo-disabled visibility. To use a preinstalled Chromium executable, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

```sh
mvn -f backend/pom.xml test
```

Authentication tests cover, among other cases, real seeded demo logins, valid JWT profile access, actual passenger registration, denied passenger access to operations, public page forwarding, request validation, unsupported demo roles and disabled demo access. Tests use subclass-based Mockito mocks to avoid dynamic agent attachment requirements.

The frontend CI job runs the browser regression; Docker and CI use the committed npm lockfile. The platform now includes transaction-safe booking improvements and the conversational tool-based assistant. Payments remain simulations, and predictive ETA training is outside the validated capabilities.
