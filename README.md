# ☕ BillBite — *Find It. Don't Fund It.*

> **A real-time 2D multiplayer café treasure hunt that decides who pays the bill when friends go out for a treat.**

[![Watch BillBite Demo on YouTube](https://img.youtube.com/vi/WtVVetRIUw0/maxresdefault.jpg)](https://youtu.be/WtVVetRIUw0)

- **🎬 Watch the 90s Larpathon Demo:** https://youtu.be/WtVVetRIUw0
- **🌐 Play Live:** https://billbite.codenomads.app/ *(Vercel fallback: https://billbite-six.vercel.app/)*
- **⚡ Live Backend API / WebSockets:** `https://billbite-backend-production.up.railway.app`

---

## What Is BillBite?

Going out for chai, coffee, or snacks with friends is easy—until it's time to cover the check. **BillBite** replaces bill-splitting debates with a fast, live 2D multiplayer round set inside a bustling café.

For every round of `N` active players, the server spawns **`N − 1` hidden ingredients** across interactive café stations. Players race simultaneously across the café floor, interrogate **Chaiwala** (the café NPC) for contextual hints, search objects to claim an ingredient, and immediately switch into **SAFE / Spectator mode**. The last player remaining without an ingredient becomes the **Designated Payer** and settles the treat in the group's payment history.

---

## ✨ Key Features

- **Real-Time 20 Hz WebSocket Gameplay:** Server-authoritative movement, collision bounds, station searching, disconnect grace timers, and live lobby synchronization built with Django Channels & Daphne ASGI.
- **Two Distinct Game Modes:**
  - **Ingredient Hunt:** Direct race across café furniture and kitchen stations to claim 1 of `N − 1` ingredients.
  - **Mystery Hunt:** Solve **Chaiwala's** AI-generated 3-choice contextual clues to unlock ingredient locations before rivals reach them.
- **AI-Powered Clues & Sudden-Death Hints:** Optional Gemini 2.0 Flash challenge generation (`challenge.py`) with strict JSON schema validation and a deterministic café recipe fallback, plus escalating periodic Chaiwala hints as the clock runs down.
- **Trusted Social Flow & Ledger:**
  - Friend discovery & request/accept workflow
  - Deduplicated friend groups (up to 6 members)
  - Unanimous approval & ready-check WebSocket lobby with manual exemptions
  - Persistent group **Payment History** & **Previous Payer** tracking in INR
- **Mobile-First Responsive 2D Café:** Edge-to-edge `Phaser.Scale.RESIZE` viewport with camera follow on mobile, low-opacity touch joystick/search controls, and button-triggered `Clues`, `Items`, and `Hints & Players` drawers.

---

## 🎬 Demo Walkthrough (`1:30`)

| Timestamp | Segment | What Happens |
|---|---|---|
| `0:00 – 0:08` | **The Hook** | *"Who pays when friends go out for a treat?"* — BillBite & *"Find It. Don't Fund It."* |
| `0:08 – 0:18` | **Enter the Game** | Selecting a treat in the group, unanimous ready check, and launching the match |
| `0:18 – 0:48` | **Multiplayer Gameplay** | 3 players moving live, searching café stations, claiming an item, and becoming `SAFE` spectators |
| `0:48 – 1:05` | **AI Mystery Hunt** | `Ingredient Hunt` vs `Mystery Hunt`, interacting with Chaiwala, and unlocking locations via AI clues |
| `1:05 – 1:20` | **Final Showdown** | Sudden-death hints for the remaining players, final **`PAYER`** reveal, and settled bill record |
| `1:20 – 1:30` | **Tech & Closing** | WebSocket multiplayer, AI clues, two modes, mobile-ready 2D — *BillBite — Find It. Don't Fund It.* |

---

## 🛠️ Tech Stack & Architecture

| Layer | Technologies | Hosting |
|---|---|---|
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS 4, React Router 7, Phaser 3 (`Phaser.Scale.RESIZE`) | Vercel (`billbite.codenomads.app`) |
| **Backend & Realtime** | Python 3.12, Django 5.2, Django REST Framework, SimpleJWT, Django Channels, Daphne (single persistent ASGI worker) | Railway (`Dockerfile.backend`) |
| **Database** | PostgreSQL | Railway Postgres |
| **AI Challenges** | Google GenAI SDK (`gemini-2.0-flash`) with validated schema & deterministic fallback | Optional (`GEMINI_API_KEY`) |

---

## 📁 Repository Structure

```text
BillBite/
├── frontend/                   # React + Vite + Phaser 3 SPA & WebSocket client
│   ├── src/
│   │   ├── api/                # Typed REST client & JWT token handling
│   │   ├── components/         # OutingLobbyView, GamePlayView, MatchResultView, TouchJoystick
│   │   ├── game/               # Phaser 3 CaféScene, tile rendering, NPC & player sprites
│   │   ├── pages/              # AuthPage, DashboardPage, GroupPage, OutingPage
│   │   └── ws/                 # Outing WebSocket manager & reconnect sync
│   └── vite.config.ts
├── backend/
│   └── billbite_server/        # Django 5.2 + Channels ASGI server
│       ├── config/             # Settings, URLs, ASGI OriginValidator & routing
│       └── game/               # Models, REST views, 20 Hz OutingConsumer, challenge.py, manifest.py
├── contracts/
│   └── cafe.v1.json            # Shared authoritative café map, collision boxes & interactive stations
├── docs/                       # API contract, architecture, and game design docs
├── Dockerfile.backend          # Single-worker Daphne ASGI container with contracts/ included
└── .env.example                # Backend environment variable template
```

---

## 🚀 Running Locally

### Prerequisites
- **Node.js 20+** and **npm**
- **Python 3.12+**
- **PostgreSQL 16+** (or set `DATABASE_URL` in `.env`)

### 1. Backend (`backend/billbite_server`)

```bash
cp .env.example .env
# Edit .env with your local DATABASE_URL and DJANGO_SECRET_KEY (DJANGO_DEBUG=true for local dev)

cd backend/billbite_server
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

python manage.py migrate
python manage.py runserver 0.0.0.0:8000 --noreload
```

> **Note:** Live match state runs in-memory inside the ASGI process, so always run a **single worker process** (`--noreload` locally, or single `daphne` instance in production).

### 2. Frontend (`frontend`)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` and `/ws` directly to `http://127.0.0.1:8000` in local development.

---

## ☁️ Production Deployment

- **Frontend (Vercel):** Built from `frontend/` with `VITE_API_BASE_URL`, `VITE_WS_BASE_URL`, and `VITE_USE_MOCK=false`, served at https://billbite.codenomads.app/.
- **Backend & PostgreSQL (Railway):** Built from repo root using [Dockerfile.backend](Dockerfile.backend) (which packages `contracts/cafe.v1.json` alongside `backend/billbite_server/`), runs `python manage.py migrate --noinput` on startup, and serves HTTP + WebSockets via `daphne`.

---

<p align="center">
  <strong>BillBite — Find It. Don't Fund It.</strong><br/>
  <a href="https://billbite.codenomads.app/">Play Live</a> · <a href="https://youtu.be/WtVVetRIUw0">Watch Demo Video</a>
</p>
