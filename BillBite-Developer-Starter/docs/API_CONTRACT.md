# BillBite — Shared API contract v1.0
Canonical wire contract for both agents. JSON, snake_case, UUID strings for domain IDs, user IDs strings, UTC ISO timestamps, amounts decimal strings. All REST paths below prefix /api/v1; trailing slash required. Bearer access JWT except signup/login/refresh. HTTP success 200 or 201; errors {"error":{"code":"INVALID_STATE","message":"Human readable"}}; 400 invalid, 401 unauthenticated, 403 unauthorized, 404 absent/inaccessible, 409 conflict, 429 rate limited. Lists are arrays (no pagination MVP). Optional fields nullable unless stated.

## Shared records
User: {id,username,display_name}. Group: {id,name,members:User[],previous_payer:User|null}. Outing: {id,group_id,host_id,treat,mode,status,config_version,participants:[{user:User,exempt,approved,ready}],match_id,payer_id}. Mode enum ingredient_hunt|mystery_hunt. Outing status lobby|playing|awaiting_payment|paid. Match status LOBBY|PREPARING|COUNTDOWN|RUNNING|SUDDEN_DEATH|FINISHED|CANCELED. Payment: {id,outing_id,match_id,payer:User,amount,currency:"INR",note,confirmed_at}. Match summary: {id,outing_id,status,payer_id,challenge_source,started_at,finished_at}. Previous payer means last confirmed payer by payment timestamp.

## REST endpoints
| Method/path | Body or query | Response |
|---|---|---|
| POST /auth/signup/ | username,display_name,password | {user,access,refresh} |
| POST /auth/login/ | username,password | same |
| POST /auth/refresh/ | refresh | {access,refresh} (refresh may be unchanged) |
| POST /auth/logout/ | refresh | {ok:true} (client clears tokens; blacklist refresh) |
| GET /me/ | — | User |
| GET /users/?q= | username search | User[] |
| GET /friends/ | — | User[] |
| GET /friend-requests/ | — | [{id,sender:User,recipient:User,status}] |
| POST /friend-requests/ | recipient_id | request record |
| POST /friend-requests/{id}/respond/ | action:accept\|decline | request record |
| DELETE /friends/{user_id}/ | — | {ok:true} |
| GET /groups/ | — | Group[] |
| POST /groups/ | name optional,member_ids (creator included by server) | Group (existing exact set returned) |
| GET /groups/{id}/ | — | Group |
| GET /groups/{id}/outings/ | — | Outing[] |
| GET /groups/{id}/payments/ | — | Payment[] |
| POST /groups/{id}/outings/ | treat,mode,participant_ids,exempt_ids | Outing |
| GET /outings/{id}/ | — | Outing |
| PATCH /outings/{id}/ | treat,mode,participant_ids,exempt_ids (full config) | Outing; host only, lobby only, clears approvals/ready and increments version |
| GET /outings/{id}/matches/ | — | Match summary[] |
| POST /outings/{id}/payment/ | amount,note optional | Payment; only payer, same payload retry returns existing, conflicting payload 409 |

Creation creates a LOBBY match and returns match_id; canceled retry creates new LOBBY match via WS retry, preserving config but clearing approvals/ready. All group members can read history; only current outing participants can join its socket. Host only edits config, starts/retries. No pending outing deletion in MVP; host can abandon via WS cancel before result (see below), which closes outing as canceled; add canceled to Outing status enum. New outing permitted after paid/canceled; pending bill does not silently disappear. Presets: chai, coffee, pizza, burger, biryani, dosa; custom text accepted 1–60 chars.

## WebSocket
URL /ws/outings/{outing_id}/. First client frame {"type":"auth","data":{"access":"JWT"}}. Server envelope {type,data}; client actions same shape. On auth success server sends lobby_state or game_state plus private_state. Unauthorized close 4401; forbidden 4403. Actions require authenticated participant and current match_id where indicated; stale match ID rejected. No query token. Client refreshes over REST and reconnects if auth expires. Server closes expired token sockets; grace applies during active match. Heartbeat ping/pong every 5s; server considers connection lost after 10s without heartbeat or transport close.

| Client type | data |
|---|---|
| ping | {} |
| approve | {config_version,approved:boolean} |
| ready | {config_version,ready:boolean} |
| start | {config_version} |
| retry | {match_id} (canceled match only, outing still lobby) |
| cancel | {match_id} (host, LOBBY or canceled only; abandon outing) |
| move | {match_id,seq:int,dx:number,dy:number} each [-1,1], normalize vector |
| search | {match_id,point_id} |
| npc_interact | {match_id} |
| clue_answer | {match_id,clue_id,choice_id} |

Approval false clears ready. Ready requires approval current version. Start requires all attendees online, approved and ready; all eligible 2–6. Server rejects invalid actions with error; no state changes. REST edits broadcast lobby_state. No client event claiming ingredient or payer.

| Server type | data |
|---|---|
| pong | {} |
| lobby_state | {outing:Outing,online_user_ids:string[],match_status} |
| game_state | snapshot below |
| private_state | {match_id,unlocked_ingredient_ids:string[],active_clues:Clue[]} |
| search_result | {match_id,point_id,result:empty\|locked\|claimed\|already_claimed\|interrupted} (private; claimed includes ingredient_id) |
| ingredient_claimed | {match_id,ingredient_id,user_id} |
| hint | {match_id,ingredient_id,text,level:int,clue:Clue|null} (shared) |
| clue_result | {match_id,clue_id,correct:boolean,ingredient_id:null|string} (private) |
| match_finished | {match_id,payer_id} |
| match_canceled | {match_id,reason} |
| payment_confirmed | Payment |
| error | {code,message} |

Snapshot: {match_id,status,map_version,mode,treat,server_time_ms,remaining_ms,paused:boolean,reconnect_deadlines:[{user_id,remaining_ms}],players:[{user:User,x,y,status:"ACTIVE"|"SAFE"|"PROTECTED"|"PAYER",connected:boolean,last_input_seq:int,searching_point_id:null|string}],ingredients:[{id,name,claimed_by:null|string}],payer_id:null|string,challenge_source:"ai"|"fallback"}. Spectators have x/y null; payer may retain last position. server_time_ms Unix epoch, remaining_ms current phase; paused freezes phase clock. Countdown snapshots contain no hidden placement. PREPARING represented by lobby_state until snapshot ready. Clue: {id,ingredient_id,text,choices:[{id,label}]}; choice IDs are point IDs, answer never included. Game state broadcast ~10Hz; clients replace snapshot, interpolate positions, ignore old match or older server_time_ms. On reconnect private_state restores unlocked IDs and currently issued clues. Server broadcasts current snapshot immediately after transitions. Payment updates via REST response and WS broadcast.

## Shared map manifest contract (specification, not implementation)
Path contracts/cafe.v1.json. Fields: version:"cafe.v1", width:960,height:640, walls:[{x,y,width,height}], spawns:[{id,x,y}], npc:{x,y,interaction_radius:64}, search_points:[{id,label,x,y,tags:string[]}]. Coordinates in world pixels, origin top left, y down. Walls axis-aligned rectangles; player circle radius 12; anchors outside collisions, reachable from spawns. Frontend and backend must use same file/version. Minimum six spawns, twelve search points. No secret placements in manifest. IDs stable e.g. fridge_01. Both agents agree exact geometry before implementation.

## Error codes
INVALID_INPUT, UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, INVALID_STATE, STALE_CONFIG, STALE_MATCH, NOT_READY, OUT_OF_RANGE, RATE_LIMITED, ALREADY_PAID, AI_UNAVAILABLE (fallback normally prevents this), SERVER_ERROR. Cancellation reasons: reconnect_timeout, sudden_death_timeout, server_restart, preparation_failed, host_abandoned. Never choose payer by timeout or disconnect.
