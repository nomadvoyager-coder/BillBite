# BillBite — Software Requirements Specification v1.0
Status: frozen user decisions; implementation defaults identified below. Two developers, 210 minutes. Fresh repository. No application code in this package.

## Purpose
Friends face the everyday awkwardness of deciding who buys a treat. BillBite turns that decision into a real-time browser race through a café. AI generates food-specific challenges and clues; the last eligible player pays the shop directly. The app records the payment, not processes money.

## Confirmed scope
- Mandatory login for all gameplay; signup, friends, persistent groups, history.
- Two modes only: Ingredient Hunt and Mystery Hunt (clue-based unlocking). No practice, bots, guest play or public matchmaking.
- 2–6 eligible players on individual phones/laptops; 2D top-down café, furniture interactions, one ingredient per successful player; N−1 unique ingredients for N eligible players.
- Manual exemptions only, unanimous approval by all outing participants including exempt members. Protected members spectate only. Previous payer is not automatically exempt.
- Preset or custom treat; AI game director and NPC with interactive and automatic hints. Last remaining eligible player is payer. Successful players spectate.
- Timeout enters sudden death with progressively easier shared clues. Disconnect: 15 seconds to reconnect; cancel unresolved match if grace expires.
- Only declared payer confirms payment. Django, Channels, PostgreSQL; frontend owner Ali (user/Antigravity), backend owner Majid (Codex). Name BillBite.

## Functional requirements / acceptance
| ID | Requirement | Acceptance |
|---|---|---|
| F01 | Signup, login, logout, current profile | Anonymous REST/WS requests denied; registered user can enter dashboard |
| F02 | Friend search, request, accept/decline, remove | Only intended recipient can accept; duplicate requests prevented |
| F03 | Create/open group | Creator included; same unordered member set returns same group; only accepted friends selectable at creation |
| F04 | Create outing | Group member selects treat, mode, attendees; preset/custom supported; exact group remains persistent |
| F05 | Lobby & exemptions | All attendees approve current configuration and ready; edits invalidate approvals; 2–6 eligible; exempt members never claim |
| F06 | AI preparation | Valid N−1 ingredients and unique reachable points, clues and Mystery locks; invalid AI output falls back; no secret coordinates leaked |
| F07 | Live game | Movement on desktop/mobile; collision with furniture; server validates proximity and claim; two simultaneous claims yield exactly one winner |
| F08 | Modes | Ingredient Hunt allows direct search; Mystery requires solving object-linked clue first |
| F09 | Spectators | Safe/protected members cannot move or interact as active players; watch public state |
| F10 | Timer & reconnect | Sudden death hints shared; unresolved match canceled after grace or hard limit; no payer on cancellation |
| F11 | Result | Exactly one payer once N−1 claims succeed; immutable result |
| F12 | Payment | Only payer records positive amount and optional note; duplicate retries do not duplicate record; history visible to group |
| F13 | Dashboard/history | Show groups, previous payer, pending bills, match and payment history; no circular next-payer prediction |

## Nonfunctional requirements
Mobile landscape gameplay with responsive lobby/portrait UI; keyboard alternative; clear non-color-only statuses; target 90-second rounds; target low latency on ordinary Wi-Fi; server authoritative; no client secrets or AI keys; HTTPS/WSS in deployment; no payment gateway. Test actual two-device gameplay. All API identifiers and state names follow API_CONTRACT.md.

## Defaults chosen for implementation (not separately user-approved)
Group/outing max six total attendees for MVP, including spectators (at least two eligible). Groups use exact membership matching inspired by original Foody flow; outing attendance is subset of group; history stays with group. Host must attend; one unresolved outing per group; one match per outing except canceled retry. All attendees approve configuration even when no exemptions, then ready separately. 3s countdown, 90s normal, 30s sudden death hard cap then cancel; timer paused during any active-player disconnect; safe/protected disconnect does not block. No automatic forfeits. Exemption approval is per outing. INR only, amount stored decimal two places, positive; no money transfers. Profile minimum display name; remove profile photo/password-change polish if needed. No sabotage, powerups, character customization UI, rankings or second map. Visual assets pending from user. No trademark check performed.

## Source and precedence
User's final decisions supersede earlier proposals and Foody circular rotation. Source: supplied Foody-User-Flow.md (friends, exact group matching, direct payment, history); Larpathon resources (suggested tools); conversation decisions. SRS governs scope; API_CONTRACT governs wire format; GAME_DESIGN governs mechanics. No practice mode even as fallback.
