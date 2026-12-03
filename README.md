# BusBD Intelligence V3.2

BusBD Intelligence is a Spring Boot and React platform for searching, booking and tracking intercity bus journeys across Bangladesh.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/AzizulHakim00/BusBD-Intelligence)

## Current platform capabilities

- PostgreSQL persistence with Flyway migrations and H2 development fallback
- Redis-compatible seat locking, idempotent booking and advanced seat layouts
- Passenger registration, profiles, boarding/dropping points and passenger details
- Mock payment, signed QR ticket verification, cancellations and refunds
- Live GPS tracking, operational dashboards, support classification and production smoke tests
- Smart journey planner with fare, time, distance and carbon estimates
- Saved routes, recent plans and device-local journey watches
- Journey Guard with emergency contact storage, location capture, itinerary sharing, safety check-ins, SMS handoff and direct 999 calling
- Installable PWA shell with offline-safe startup while live booking and tracking APIs remain network-only
- Protected guest ticket lookup using booking reference plus booking email
- Redacted guest ticket responses that do not expose phone numbers, email addresses, passenger records, payment references or signed ticket tokens

## Render deployment

The root `render.yaml` is self-contained. A single Blueprint deployment creates:

- the Docker web service in the Singapore region
- a free Render PostgreSQL database
- a free Redis-compatible Key Value service
- generated JWT and ticket-signing secrets
- deployment from `main` only after GitHub checks pass
- readiness health checks and an H2 fallback if PostgreSQL is temporarily unavailable
- private production health details with Swagger, API docs and the H2 console disabled

Use the **Deploy to Render** button above and approve the Blueprint in the Render account that should own the service. No database URL or application secret needs to be entered manually.

## Run locally

```bash
docker compose up --build
```

## Sign in and demo access

Open `/login` for the animated bus sign-in page or `/register` to create a passenger account. Demo Passenger and Demo Admin buttons appear below Sign in when demo mode is enabled. See [authentication pages](documentation/authentication-pages.md) for behaviour, environment controls and validation.
