# BillBite — Antigravity frontend brief
Owner: user. Read AGENTS, SRS, GAME_DESIGN, SYSTEM_ARCHITECTURE and API_CONTRACT before implementation. Do not implement backend or modify contract independently.

## Deliverables
React/Vite/TypeScript + Phaser + Tailwind (proposed defaults). Auth screens, dashboard with friend/group/history access, group create/open, outing setup with preset/custom treat and two modes, approval/ready lobby, café game, NPC/clue UI, safe/protected spectator view, result and payer-only payment form. Login mandatory. No practice route. Use original Foody flow as product reference only; fresh repository.

## Game integration
Use contracts/cafe.v1.json; commit and share with Majid before parallel development. Render 960×640 world, scale to viewport, mobile landscape game with touch joystick and interact; keyboard arrows/WASD/E. Use server snapshots and input sequence; interpolate remote players; send normalized movement at <=20 Hz and zero when released/blurred. No local claims, secret placement or winner logic. Show proximity prompt, search progress from server, private feedback, shared hints, clue choices, timer and reconnect overlay. Spectators cannot send gameplay actions. Reconnect on socket loss with fresh token when necessary; restore state from snapshot. Do not assume a new result on reload.

## Design and assets
User supplied chibi walking sprite, Indian chaiwala and pixel-art café references. Follow MAP_ART_GUIDE.md; use placeholders until production art is ready. Distinct BillBite identity, café-inspired warm palette suggested only, readable HUD, clear active/safe/protected statuses, minimal animation and accessible controls. No generic dashboard clutter. Avoid unlicensed assets; document sources. Emil/Anti-Slop guidance as reference, not a requirement to install every skill. Prioritize working UI over elaborate art.

## Timeline (210 min)
0–15 agree manifest/contracts, boot project and deploy skeleton. 15–55 auth/groups/lobby with mock data matching contract. 55–115 Phaser map, controls and WS adapter; integrate movement early. 115–155 search, modes, hints, spectator/result/payment. 155–190 real-device integration and bug fixes. 190–210 final smoke test/demo. If behind, simplify styling/history filters, not core game or second mode. Mock layer isolated and disabled in deployed build.

## Acceptance
Two authenticated browsers join same group, approve, ready and play. On mobile joystick releases stop movement; object claim reflected on both clients; safe player spectates; Mystery answer unlocks only own item; timer and disconnect state match across clients; only payer sees confirm form; canceled round offers retry; no guest or practice access. Check small screens, loading/error/empty states, refresh midgame, no secret locations in browser payload. Provide README run instructions and env example.
