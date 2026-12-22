# BillBite Frontend

React + Vite + TypeScript + Tailwind + Phaser frontend for BillBite.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables:
   - Copy `.env.example` to `.env.local` for connecting to the real Django + Channels backend:
     ```env
     VITE_API_BASE_URL=http://localhost:8000
     VITE_WS_BASE_URL=ws://localhost:8000
     VITE_USE_MOCK=false
     ```
   - During local UI development without a running backend, `.env.development` enables the isolated contract-shaped mock adapter (`VITE_USE_MOCK=true`). Production builds (`npm run build`) permanently disable the mock adapter (`import.meta.env.DEV` is false).

## Scripts

- `npm run dev` — Start Vite dev server
- `npm run build` — Type-check (`tsc -b`) and build production bundle (`dist/`)
- `npm run preview` — Preview production bundle locally

## Shared Contracts

- Reads `../contracts/cafe.v1.json` directly via Vite `@contracts` alias (no duplicated map geometry).
- Follows `../docs/API_CONTRACT.md` for all REST (`/api/v1/.../`) and WebSocket (`/ws/outings/{id}/`) payloads.

## Deployment

Includes `vercel.json` and `public/_redirects` for standalone SPA routing on Vercel, Cloudflare Pages, or Netlify. Set `VITE_API_BASE_URL` and `VITE_WS_BASE_URL` in your hosting environment variables.

## Art & Asset Attribution

All player chibi sprites, Chaiwala NPC sprite/portrait, and café environment tiles/furniture are original procedural pixel-art and vector graphics generated at runtime in `src/game/cafeTextures.ts` and `src/components/ChaiwalaPortrait.tsx`, styled after the project's visual references and `docs/MAP_ART_GUIDE.md`.
