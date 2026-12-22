# BillBite — Shared agent instructions
This is a 3.5-hour Larpathon build by two developers. Developer execution begins when the respective developer submits their implementation prompt. This package contains specifications and map data, not application code.

## Read order / precedence
SRS.md (scope) → GAME_DESIGN.md (mechanics) → SYSTEM_ARCHITECTURE.md (boundaries) → API_CONTRACT.md (canonical wire schema) → role-specific guide. If conflict, flag it and jointly update shared docs before changing contract. User-approved requirements trump proposed defaults. No Practice Mode, guest access, bots, public matchmaking, additional maps or automatic payer rotation.

## Repository plan (proposed)
Fresh repository with frontend/, backend/, contracts/, docs/ (these seven files can live in docs except root AGENTS.md). User owns frontend; Majid owns backend; contracts shared. Use separate short-lived branches; commit early, merge contract/manifest first, integrate frequently. Do not overwrite other developer work. Use stable IDs and same manifest. No secrets committed. No application source code is included in this specification package.

## Engineering and design
Prefer simple tested implementation over clever abstractions. Server authoritative, all user input untrusted. Do not make up endpoints or payload fields. Keep errors explicit, avoid generic UI and unnecessary animation. Review relevant individual skill instructions from the supplied repositories if available; do not claim skills installed or executed without evidence. Resources: https://github.com/sickn33/agentic-awesome-skills ; https://github.com/emilkowalski/skills ; https://github.com/JuliusBrussee/caveman ; https://github.com/miqdadbadjuber/Anti-Slop . Reference original flow from Foody, not its code. No copying assets without permission.

## Definition of done
Two real authenticated devices can complete both game modes, with AI-generated valid challenge (fallback tested separately), shared claims, spectator state, timeout/reconnect handling, declared payer and confirmed payment in group history. Deploy reachable frontend and ASGI backend, verify WSS and database, document known limitations. If schedule slips, disclose missing features rather than fake completion. Reserve final 20 minutes for integration/deployment; test as early as possible. Do not claim tests passed unless executed.

## Open implementation dependencies
Repository: https://github.com/nomadvoyager-coder/BillBite. Avatar and café visual references supplied; production sprites and art still pending. Shared map geometry is now provided in contracts/cafe.v1.json. AI key/provider availability, database and hosting credentials, and deployment origin remain pending. Defaults: 2–6 total attendees, 90+30s timer, per-player Mystery unlock via object-choice clue, single ASGI worker, JWT, INR. These are explicit engineering assumptions, not additional user approvals. Review with both developers before implementation; do not silently change confirmed requirements.
