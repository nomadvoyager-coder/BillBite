# BillBite backend

Django REST Framework + Channels service for the v1 BillBite contract. It loads
the map from the repository's `contracts/cafe.v1.json`; keep this package and
that manifest in the same checkout. The frontend and backend must use the same
repository commit and manifest version.

## Local startup

1. Create PostgreSQL database `billbite` and copy `.env.example` to `.env`.
2. Create and activate a virtual environment, then run
   `python -m pip install -r requirements.txt`.
3. Run `python manage.py migrate` to apply the included initial migration.
4. Start one ASGI process with `python manage.py runserver 0.0.0.0:8000`.

The in-memory Channels layer and match state require a single ASGI process.
Configure `REDIS_URL` only after moving match simulation ownership to shared
state; Redis channel delivery alone does not make the in-memory game state
multi-process safe. Set `DJANGO_DEBUG=false`, a strong `DJANGO_SECRET_KEY`,
production `ALLOWED_HOSTS`, and HTTPS frontend origins before deployment.

## API and gameplay

REST routes use `/api/v1/`; access tokens are JWT bearer tokens. WebSockets use
`/ws/outings/{outing_id}/` and the first frame authenticates with the access
token. AI generation is optional: a missing key, provider failure, timeout, or
invalid response selects the local challenge fallback. Neither path sends
placement IDs or clue answers in public game snapshots.

The current implementation includes account/friend/group/outings/payment
routes and the lobby, movement, search, claims, clue, hint, timeout and reconnect
flows. Review the contract against the frontend before integration. No
deployment URL or test accounts are configured in this package.
