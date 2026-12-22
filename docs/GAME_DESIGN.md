# BillBite — Game design v1.0

## Loop
Choose treat → approve participants/exemptions → ready → AI prepares hidden challenge → countdown → search/solve → claim one ingredient → spectate → last active player pays → confirm real bill. Canceled matches never assign a payer; retry with new challenge in same outing. A new real outing is required for another bill-deciding result.

## Café and controls
One fixed top-down café, world 960×640 pixels, player radius 12, speed 160 px/s, search distance 48 px from object's interaction anchor. WASD/arrows and touch joystick, interact button (E on desktop). Normalize diagonals. No player-player collision, attacks or sabotage. Shared versioned manifest defines walls, spawn points, NPC and search anchors; frontend supplies art separately. At least 12 reachable search points, preferably 20; kitchen, counter, shelves, tables, crates. Six equally accessible spawn points; randomize assignment. Art/avatars pending; use placeholders if necessary. Search takes 750 ms, movement cancels pending search. Empty points return private feedback. One ingredient per point and per player; claimed ingredient disappears globally. Do not show hidden points or ingredients in public payloads.

## Ingredient Hunt
All search points interactable. Search valid point, if contains unclaimed ingredient atomic claim and player becomes SAFE. Empty feedback. Treat-specific list visible; locations secret. NPC gives shared contextual hint on request; automatic hint every 25 seconds, targeting unclaimed ingredient.

## Mystery Hunt
Same world, but each ingredient starts locked for each player. AI provides a short clue and three distinct object choices with exactly one correct object. Public clue cards identify ingredient and choice labels/IDs, not answer. Player approaches NPC to request next unresolved clue (or receives automatic shared clue); chooses answer via UI. Correct choice unlocks that ingredient for that player only; then they must physically reach/search its hiding point. Wrong answer gives private feedback and 2s cooldown; no elimination. Clues are part of exploration, not standalone quiz. Claimed items remove corresponding clue for everyone. Sudden death progressively makes clues direct and unlocks remaining ingredients for all at final stage if needed. Server owns answers and unlock sets. NPC is non-chat interaction, hints not free text.

## AI director
Input: treat (max 60 chars), eligible count, mode, manifest point IDs/labels/tags, optional prior challenge fingerprints. Generate N−1 distinct named ingredients, distinct valid point IDs, clue text and hints ordered from vague to direct; Mystery answer is the actual hiding point, distractors are valid points. Use structured JSON, timeout 8s, validate and fallback to local templates/preset recipes (custom treat fallback uses relevant known recipe if possible, otherwise clearly labeled generic supplies). No LLM authority over results, positions or money. Precompute all hints; NPC selects based on unclaimed items. Log AI vs fallback source; never expose raw prompt or answers. Avoid identical layouts if history available, not required for MVP. Treat text untrusted, cannot override rules.

## State and timing
LOBBY → PREPARING → COUNTDOWN (3s) → RUNNING (90s) → SUDDEN_DEATH (30s) → FINISHED or CANCELED. FINISHED can occur immediately after N−1 claims; no need to wait for timer. During sudden death broadcast increasingly explicit hints at 0/10/20s; at 20s unlock remaining Mystery ingredients for all eligible active players. At 30s if still unresolved cancel without payer. Pause countdown/round timers and movement on active player disconnect, allow 15s real time per absent player; restore when all active players reconnect; cancel if any grace expires. Lobby disconnect clears ready, no game cancellation needed. Safe/protected disconnect does not pause. Finished result unaffected. Server shutdown during unresolved match cancels on recovery; no recovery of active simulation required for MVP.

## UI signals
Show active/remaining counts, timer, ingredient list with claimed status, shared announcements, private search result, hint cards, reconnect overlay, clear safe/payer/result states. Spectators see only public data, cannot relay secret answers through app. All live players receive same shared hints; private unlocks do not leak. No practice mode.

## Example
Four friends, chai, no exemptions: milk, tea leaves, sugar. First collects sugar and spectates; others cannot collect sugar. Second collects milk; third collects tea; fourth is payer. If one is manually exempted, three eligible and two ingredients instead. Payer confirms ₹90; transaction history updates. No automatic exclusion next outing.
