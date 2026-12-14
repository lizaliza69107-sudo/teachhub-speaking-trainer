# TeachHub AI Speaking Trainer

TeachHub is a speaking-practice app for English learners. It has two modes: Free Talk, and IELTS Speaking practice for Parts 1–3. A canvas mascot stays on screen during a session. Spoken practice uses a real-time voice connection when a server voice key is configured.

This repository is a portfolio snapshot of the hardened application. It is not a public deployment, and it is not an open-source release.

## Features

- Free Talk: open conversation, live transcript, and on-screen corrections.
- IELTS Speaking: Part 1, Part 2, and Part 3 setup, a preparation timer, and a speaking timer.
- Real-time voice, when the server has a voice API key. The browser never receives that key.
- Corrections and unofficial coaching notes. IELTS feedback is not an official band score.
- Mascot states for listening, thinking, speaking, and feedback. Mouth movement follows playback amplitude.

## Tech stack

- React 19 and TypeScript
- Vite
- Express
- PGlite for local development, Postgres when `DATABASE_URL` is set
- Server-side session cookies, password hashing, and a minutes ledger

## Architecture

The Vite dev server mounts the Express API in the same process. In production, `server/index.mjs` serves the built client and the same API.

The browser asks the server to start a voice session. The server checks the signed-in student, mints a short-lived voice credential, and records the session start. The browser then connects to the voice service with that short-lived credential.

Minute balance changes run on the server. The server records elapsed time from its own clock, bills whole seconds, and closes a session that stops reporting activity.

## Security design

- Voice is closed by default. A session requires a signed-in, verified student with enough balance.
- `ALLOW_OPEN_VOICE=true` is a local development switch only. It is ignored when `NODE_ENV=production`.
- Admin routes require `ADMIN_PASSWORD`. If that secret is unset, admin returns 503. The Welcome screen shows Admin only when the secret is configured.
- Verification tokens are not returned by the API unless `ALLOW_DEV_VERIFY_TOKEN=true` outside production.
- With no mail sender configured, a new account stays unverified. The token is not returned and is not written to the response.
- Auth endpoints are rate limited. API errors return JSON without stack traces.
- Payment collection stays off unless `PAYMENTS_LIVE=true` and payment secrets are configured. This snapshot leaves payments inactive.

## Development workflow

The author is self-taught. This project was built with Grok Build and AI-assisted pair programming. Product decisions, review, and testing stayed under human direction. The hardened application was linted, typechecked, built, and covered by ledger tests. Live voice against a funded voice account has not been completed.

## Current status

Works in this snapshot:

- Welcome, Free Talk, and IELTS screens
- Account registration and login
- Closed-by-default voice gate
- Server-side minute ledger and tests
- Inactive payment checkout that does not charge a card

Not finished:

- Live voice has not been verified with real voice-service credits.
- Outbound verification email is not implemented.
- Stripe checkout is scaffolded and inactive.
- The app is not publicly deployed.

## Setup

```bash
npm install
cp .env.example .env
# Put local values in .env. Do not commit .env.
npm run dev
```

Open the URL Vite prints, usually `http://localhost:5173`.

```bash
npm test
npm run lint
npm run build
```

A voice key is optional for viewing the interface. Without it, starting voice returns a clear error and the rest of the app still runs.

Admin stays unavailable until `ADMIN_PASSWORD` is set in the server environment.

## Screenshots

Welcome, desktop:

![Welcome screen on desktop](docs/screenshots/desktop-welcome-1280x800.png)

Welcome, mobile:

![Welcome screen on mobile](docs/screenshots/mobile-welcome-390x844.png)

Free Talk, desktop:

![Free Talk screen on desktop](docs/screenshots/desktop-freetalk-1280x800.png)

Free Talk, mobile:

![Free Talk screen on mobile](docs/screenshots/mobile-freetalk-390x844.png)

IELTS Part 2, desktop:

![IELTS Part 2 setup on desktop](docs/screenshots/desktop-ielts-part2-1280x800.png)

IELTS Part 2, mobile:

![IELTS Part 2 setup on mobile](docs/screenshots/mobile-ielts-part2-390x844.png)

## Assets and copyright

The mascot artwork is proprietary. See `ASSETS_NOTICE.md`.

No license is granted for the source code. See `NOTICE`.
