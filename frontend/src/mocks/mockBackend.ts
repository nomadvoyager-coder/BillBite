import { ApiError, tokenStorage } from '@/api/client';
import {
  CAFE_MANIFEST,
  PLAYER_SPEED,
  SEARCH_DISTANCE,
  SEARCH_DURATION_MS,
} from '@/contracts/cafe';
import type {
  AuthResponse,
  ClientWsMessage,
  Clue,
  FriendRequest,
  GameMode,
  GameStateSnapshot,
  Group,
  MatchSummary,
  Outing,
  Payment,
  PlayerSnapshot,
  RefreshResponse,
  ServerWsMessage,
  User,
} from '@/types/contract';
import { distanceBetween, moveWithWallSlide } from '@/utils/collision';

// Isolated development-only mock adapter matching API_CONTRACT.md.
// Never imported in production builds (gated behind IS_MOCK_MODE / import.meta.env.DEV).

interface MockUserRecord extends User {
  password: string;
}

interface SecretIngredient {
  id: string;
  name: string;
  pointId: string;
  clue: Clue;
  hints: [string, string, string];
  claimedBy: string | null;
}

interface MockMatchRuntime {
  matchId: string;
  outingId: string;
  status: GameStateSnapshot['status'];
  mode: GameMode;
  treat: string;
  challengeSource: 'ai' | 'fallback';
  startedAt: string | null;
  finishedAt: string | null;
  phaseRemainingMs: number;
  paused: boolean;
  lastTickMs: number;
  lastBroadcastMs: number;
  lastAutoHintElapsedMs: number;
  suddenDeathStage: number;
  reconnectDeadlines: Map<string, number>;
  players: Map<
    string,
    {
      user: User;
      x: number | null;
      y: number | null;
      status: PlayerSnapshot['status'];
      connected: boolean;
      dx: number;
      dy: number;
      lastInputSeq: number;
      lastInputAtMs: number;
      searchingPointId: string | null;
      searchEndsAtMs: number;
      unlockedIngredientIds: Set<string>;
      clueCooldownUntilMs: number;
      npcCooldownUntilMs: number;
    }
  >;
  ingredients: SecretIngredient[];
  issuedClueIds: Set<string>;
  payerId: string | null;
}

const USERS: MockUserRecord[] = [
  { id: 'u-ali', username: 'ali', display_name: 'Ali', password: 'password123' },
  { id: 'u-majid', username: 'majid', display_name: 'Majid', password: 'password123' },
  { id: 'u-sara', username: 'sara', display_name: 'Sara', password: 'password123' },
  { id: 'u-rohan', username: 'rohan', display_name: 'Rohan', password: 'password123' },
  { id: 'u-priya', username: 'priya', display_name: 'Priya', password: 'password123' },
  { id: 'u-zara', username: 'zara', display_name: 'Zara', password: 'password123' },
];

const friendships = new Set<string>([
  'u-ali::u-majid',
  'u-ali::u-sara',
  'u-ali::u-rohan',
  'u-majid::u-sara',
]);

function pairKey(a: string, b: string): string {
  return [a, b].sort().join('::');
}

function toPublicUser(u: MockUserRecord): User {
  return { id: u.id, username: u.username, display_name: u.display_name };
}

const friendRequests: FriendRequest[] = [
  {
    id: 'fr-1',
    sender: toPublicUser(USERS[4]), // Priya
    recipient: toPublicUser(USERS[0]), // Ali
    status: 'pending',
  },
];

const groups: Group[] = [
  {
    id: 'grp-chai-crew',
    name: 'Chai Crew',
    members: [
      toPublicUser(USERS[0]),
      toPublicUser(USERS[1]),
      toPublicUser(USERS[2]),
      toPublicUser(USERS[3]),
    ],
    previous_payer: toPublicUser(USERS[1]),
  },
];

const outings: Outing[] = [
  {
    id: 'out-past-1',
    group_id: 'grp-chai-crew',
    host_id: 'u-ali',
    treat: 'chai',
    mode: 'ingredient_hunt',
    status: 'paid',
    config_version: 1,
    participants: [
      { user: toPublicUser(USERS[0]), exempt: false, approved: true, ready: true },
      { user: toPublicUser(USERS[1]), exempt: false, approved: true, ready: true },
      { user: toPublicUser(USERS[2]), exempt: false, approved: true, ready: true },
    ],
    match_id: 'match-past-1',
    payer_id: 'u-majid',
  },
];

const matchSummaries: MatchSummary[] = [
  {
    id: 'match-past-1',
    outing_id: 'out-past-1',
    status: 'FINISHED',
    payer_id: 'u-majid',
    challenge_source: 'ai',
    started_at: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(),
    finished_at: new Date(Date.now() - 1000 * 60 * 60 * 2.95).toISOString(),
  },
];

const payments: Payment[] = [
  {
    id: 'pay-past-1',
    outing_id: 'out-past-1',
    match_id: 'match-past-1',
    payer: toPublicUser(USERS[1]),
    amount: '120.00',
    currency: 'INR',
    note: 'Masala chai & bun maska at Tapri',
    confirmed_at: new Date(Date.now() - 1000 * 60 * 60 * 2.9).toISOString(),
  },
];

const matchRuntimes = new Map<string, MockMatchRuntime>();

interface ActiveSocket {
  outingId: string;
  userId: string;
  send: (msg: ServerWsMessage) => void;
}
const activeSockets = new Set<ActiveSocket>();

function getCurrentUserFromToken(): MockUserRecord {
  const token = tokenStorage.getAccess();
  if (!token || !token.startsWith('mock-access-')) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication required');
  }
  const userId = token.replace('mock-access-', '');
  const found = USERS.find((u) => u.id === userId);
  if (!found) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Session user not found');
  }
  return found;
}

function broadcastToOuting(outingId: string, msg: ServerWsMessage, onlyUserId?: string): void {
  for (const sock of activeSockets) {
    if (sock.outingId !== outingId) continue;
    if (onlyUserId && sock.userId !== onlyUserId) continue;
    sock.send(msg);
  }
}

function getOnlineUserIds(outingId: string, outing: Outing): string[] {
  const ids = new Set<string>();
  for (const sock of activeSockets) {
    if (sock.outingId === outingId) ids.add(sock.userId);
  }
  // In mock mode, non-human teammates appear online in lobby by default unless simulated offline
  for (const p of outing.participants) {
    if (p.user.id !== 'u-ali') {
      ids.add(p.user.id);
    }
  }
  return Array.from(ids);
}

function broadcastLobbyState(outing: Outing): void {
  const summary = matchSummaries.find((m) => m.id === outing.match_id);
  broadcastToOuting(outing.id, {
    type: 'lobby_state',
    data: {
      outing: structuredClone(outing),
      online_user_ids: getOnlineUserIds(outing.id, outing),
      match_status: summary?.status ?? 'LOBBY',
    },
  });
}

const RECIPE_INGREDIENTS: Record<string, string[]> = {
  chai: ['Cardamom Pods', 'Assam Tea Leaves', 'Ginger Root', 'Whole Milk', 'Jaggery'],
  coffee: ['Roasted Beans', 'Steamed Milk', 'Cocoa Dust', 'Vanilla Pod', 'Raw Sugar'],
  pizza: ['San Marzano Sauce', 'Fresh Mozzarella', 'Basil Leaves', 'Dough Ball', 'Olive Oil'],
  burger: ['Brioche Bun', 'Smoked Patty', 'Cheddar Slice', 'Pickled Gherkin', 'House Sauce'],
  biryani: ['Basmati Rice', 'Saffron Strands', 'Fried Onions', 'Mint Leaves', 'Garam Masala'],
  dosa: ['Fermented Batter', 'Potato Masala', 'Mustard Seeds', 'Curry Leaves', 'Coconut Chutney'],
};

function generateIngredientsForMatch(
  treat: string,
  eligibleCount: number
): SecretIngredient[] {
  const needed = Math.max(1, eligibleCount - 1);
  const key = treat.trim().toLowerCase();
  const baseNames = RECIPE_INGREDIENTS[key] ?? [
    `${treat} Base`,
    `${treat} Spice`,
    `${treat} Garnish`,
    `${treat} Sauce`,
    `${treat} Special`,
  ];

  const shuffledPoints = [...CAFE_MANIFEST.search_points].sort(() => Math.random() - 0.5);
  const chosenPoints = shuffledPoints.slice(0, needed);

  return chosenPoints.map((pt, idx) => {
    const ingId = `ing-${idx + 1}`;
    const name = baseNames[idx] ?? `Ingredient ${idx + 1}`;
    const distractors = shuffledPoints
      .filter((other) => other.id !== pt.id)
      .slice(0, 2);
    const choices = [pt, ...distractors]
      .sort(() => Math.random() - 0.5)
      .map((choicePt) => ({ id: choicePt.id, label: choicePt.label }));

    const tags = pt.tags.join(', ');
    return {
      id: ingId,
      name,
      pointId: pt.id,
      claimedBy: null,
      clue: {
        id: `clue-${idx + 1}`,
        ingredient_id: ingId,
        text: `Chaiwala whispers: "${name} is tucked away near ${tags} items."`,
        choices,
      },
      hints: [
        `Think about where ${tags} supplies belong in the café.`,
        `Check near the ${pt.tags[0] ?? 'café'} zone for ${name}.`,
        `Direct tip: ${name} is inside ${pt.label}!`,
      ],
    };
  });
}

function buildSnapshot(runtime: MockMatchRuntime): GameStateSnapshot {
  return {
    match_id: runtime.matchId,
    status: runtime.status,
    map_version: CAFE_MANIFEST.version,
    mode: runtime.mode,
    treat: runtime.treat,
    server_time_ms: Date.now(),
    remaining_ms: Math.max(0, Math.round(runtime.phaseRemainingMs)),
    paused: runtime.paused,
    reconnect_deadlines: Array.from(runtime.reconnectDeadlines.entries()).map(
      ([user_id, remaining_ms]) => ({ user_id, remaining_ms: Math.max(0, Math.round(remaining_ms)) })
    ),
    players: Array.from(runtime.players.values()).map((p) => ({
      user: p.user,
      x: p.status === 'SAFE' || p.status === 'PROTECTED' ? null : p.x,
      y: p.status === 'SAFE' || p.status === 'PROTECTED' ? null : p.y,
      status: p.status,
      connected: p.connected,
      last_input_seq: p.lastInputSeq,
      searching_point_id: p.searchingPointId,
    })),
    ingredients: runtime.ingredients.map((ing) => ({
      id: ing.id,
      name: ing.name,
      claimed_by: ing.claimedBy,
    })),
    payer_id: runtime.payerId,
    challenge_source: runtime.challengeSource,
  };
}

function sendPrivateState(runtime: MockMatchRuntime, userId: string): void {
  const player = runtime.players.get(userId);
  if (!player) return;
  const activeClues = runtime.ingredients
    .filter((ing) => !ing.claimedBy && runtime.issuedClueIds.has(ing.clue.id))
    .map((ing) => ing.clue);

  broadcastToOuting(
    runtime.outingId,
    {
      type: 'private_state',
      data: {
        match_id: runtime.matchId,
        unlocked_ingredient_ids: Array.from(player.unlockedIngredientIds),
        active_clues: activeClues,
      },
    },
    userId
  );
}

function finishMatch(runtime: MockMatchRuntime, outing: Outing, payerId: string): void {
  runtime.status = 'FINISHED';
  runtime.payerId = payerId;
  runtime.finishedAt = new Date().toISOString();
  const payerPlayer = runtime.players.get(payerId);
  if (payerPlayer) {
    payerPlayer.status = 'PAYER';
    payerPlayer.searchingPointId = null;
  }

  outing.status = 'awaiting_payment';
  outing.payer_id = payerId;

  const summary = matchSummaries.find((m) => m.id === runtime.matchId);
  if (summary) {
    summary.status = 'FINISHED';
    summary.payer_id = payerId;
    summary.finished_at = runtime.finishedAt;
  }

  broadcastToOuting(runtime.outingId, {
    type: 'match_finished',
    data: { match_id: runtime.matchId, payer_id: payerId },
  });
  broadcastToOuting(runtime.outingId, {
    type: 'game_state',
    data: buildSnapshot(runtime),
  });
}

function cancelMatch(runtime: MockMatchRuntime, outing: Outing, reason: string): void {
  runtime.status = 'CANCELED';
  runtime.finishedAt = new Date().toISOString();
  const summary = matchSummaries.find((m) => m.id === runtime.matchId);
  if (summary) {
    summary.status = 'CANCELED';
    summary.finished_at = runtime.finishedAt;
  }
  outing.status = 'lobby';
  broadcastToOuting(runtime.outingId, {
    type: 'match_canceled',
    data: { match_id: runtime.matchId, reason },
  });
  broadcastLobbyState(outing);
}

function claimIngredientForPlayer(
  runtime: MockMatchRuntime,
  outing: Outing,
  userId: string,
  ing: SecretIngredient
): void {
  const player = runtime.players.get(userId);
  if (!player || player.status !== 'ACTIVE' || ing.claimedBy) return;

  ing.claimedBy = userId;
  player.status = 'SAFE';
  player.searchingPointId = null;
  player.dx = 0;
  player.dy = 0;

  broadcastToOuting(runtime.outingId, {
    type: 'ingredient_claimed',
    data: {
      match_id: runtime.matchId,
      ingredient_id: ing.id,
      user_id: userId,
    },
  });

  // Update active clues for everyone since claimed item removes its clue
  for (const uid of runtime.players.keys()) {
    sendPrivateState(runtime, uid);
  }

  const remainingActive = Array.from(runtime.players.values()).filter(
    (p) => p.status === 'ACTIVE'
  );
  if (remainingActive.length === 1) {
    finishMatch(runtime, outing, remainingActive[0].user.id);
  } else {
    broadcastToOuting(runtime.outingId, {
      type: 'game_state',
      data: buildSnapshot(runtime),
    });
  }
}

// Global 20Hz simulation loop for active mock matches
let simIntervalStarted = false;
function ensureSimLoop(): void {
  if (simIntervalStarted) return;
  simIntervalStarted = true;
  window.setInterval(() => {
    const now = Date.now();
    for (const runtime of matchRuntimes.values()) {
      if (
        runtime.status !== 'COUNTDOWN' &&
        runtime.status !== 'RUNNING' &&
        runtime.status !== 'SUDDEN_DEATH'
      ) {
        continue;
      }
      const outing = outings.find((o) => o.id === runtime.outingId);
      if (!outing) continue;

      const dtMs = Math.min(100, now - runtime.lastTickMs);
      runtime.lastTickMs = now;
      const dtSec = dtMs / 1000;

      // Handle reconnect grace deadlines
      if (runtime.reconnectDeadlines.size > 0) {
        runtime.paused = true;
        let canceledByGrace = false;
        for (const [uid, rem] of runtime.reconnectDeadlines.entries()) {
          const next = rem - dtMs;
          if (next <= 0) {
            runtime.reconnectDeadlines.clear();
            cancelMatch(runtime, outing, 'reconnect_timeout');
            canceledByGrace = true;
            break;
          }
          runtime.reconnectDeadlines.set(uid, next);
        }
        if (canceledByGrace) continue;
      } else {
        runtime.paused = false;
      }

      if (!runtime.paused) {
        runtime.phaseRemainingMs -= dtMs;

        if (runtime.status === 'COUNTDOWN' && runtime.phaseRemainingMs <= 0) {
          runtime.status = 'RUNNING';
          runtime.phaseRemainingMs = 90000;
          runtime.lastAutoHintElapsedMs = 0;
          const summary = matchSummaries.find((m) => m.id === runtime.matchId);
          if (summary) summary.status = 'RUNNING';
          // In Mystery Hunt, issue first clue right away so players have a clear goal
          if (runtime.mode === 'mystery_hunt' && runtime.ingredients[0]) {
            const first = runtime.ingredients[0];
            runtime.issuedClueIds.add(first.clue.id);
            broadcastToOuting(runtime.outingId, {
              type: 'hint',
              data: {
                match_id: runtime.matchId,
                ingredient_id: first.id,
                text: first.hints[0],
                level: 1,
                clue: first.clue,
              },
            });
            for (const uid of runtime.players.keys()) {
              sendPrivateState(runtime, uid);
            }
          }
        } else if (runtime.status === 'RUNNING') {
          runtime.lastAutoHintElapsedMs += dtMs;
          if (runtime.lastAutoHintElapsedMs >= 25000) {
            runtime.lastAutoHintElapsedMs = 0;
            const unclaimed = runtime.ingredients.find((i) => !i.claimedBy);
            if (unclaimed) {
              if (runtime.mode === 'mystery_hunt') {
                runtime.issuedClueIds.add(unclaimed.clue.id);
                for (const uid of runtime.players.keys()) sendPrivateState(runtime, uid);
              }
              broadcastToOuting(runtime.outingId, {
                type: 'hint',
                data: {
                  match_id: runtime.matchId,
                  ingredient_id: unclaimed.id,
                  text: unclaimed.hints[0],
                  level: 1,
                  clue: runtime.mode === 'mystery_hunt' ? unclaimed.clue : null,
                },
              });
            }
          }

          if (runtime.phaseRemainingMs <= 0) {
            runtime.status = 'SUDDEN_DEATH';
            runtime.phaseRemainingMs = 30000;
            runtime.suddenDeathStage = 0;
            const summary = matchSummaries.find((m) => m.id === runtime.matchId);
            if (summary) summary.status = 'SUDDEN_DEATH';
          }
        } else if (runtime.status === 'SUDDEN_DEATH') {
          const elapsed = 30000 - runtime.phaseRemainingMs;
          const stage = elapsed >= 20000 ? 3 : elapsed >= 10000 ? 2 : 1;
          if (stage > runtime.suddenDeathStage) {
            runtime.suddenDeathStage = stage;
            const unclaimed = runtime.ingredients.filter((i) => !i.claimedBy);
            if (stage === 3 && runtime.mode === 'mystery_hunt') {
              for (const p of runtime.players.values()) {
                for (const ing of unclaimed) p.unlockedIngredientIds.add(ing.id);
              }
              for (const uid of runtime.players.keys()) sendPrivateState(runtime, uid);
            }
            const target = unclaimed[0];
            if (target) {
              const hintIndex = Math.min(2, stage - 1);
              if (runtime.mode === 'mystery_hunt') {
                runtime.issuedClueIds.add(target.clue.id);
                for (const uid of runtime.players.keys()) sendPrivateState(runtime, uid);
              }
              broadcastToOuting(runtime.outingId, {
                type: 'hint',
                data: {
                  match_id: runtime.matchId,
                  ingredient_id: target.id,
                  text: target.hints[hintIndex],
                  level: stage,
                  clue: runtime.mode === 'mystery_hunt' ? target.clue : null,
                },
              });
            }
          }

          if (runtime.phaseRemainingMs <= 0) {
            cancelMatch(runtime, outing, 'sudden_death_timeout');
            continue;
          }
        }

        // Simulate player movement & search completions during RUNNING / SUDDEN_DEATH
        if (runtime.status === 'RUNNING' || runtime.status === 'SUDDEN_DEATH') {
          for (const player of runtime.players.values()) {
            if (player.status !== 'ACTIVE' || player.x === null || player.y === null) continue;

            if (now - player.lastInputAtMs > 250) {
              player.dx = 0;
              player.dy = 0;
            }

            if (player.dx !== 0 || player.dy !== 0) {
              const next = moveWithWallSlide(
                player.x,
                player.y,
                player.dx * PLAYER_SPEED * dtSec,
                player.dy * PLAYER_SPEED * dtSec
              );
              player.x = next.x;
              player.y = next.y;
            }

            if (player.searchingPointId && now >= player.searchEndsAtMs) {
              const ptId = player.searchingPointId;
              player.searchingPointId = null;
              const pt = CAFE_MANIFEST.search_points.find((sp) => sp.id === ptId);
              if (!pt || distanceBetween(player.x, player.y, pt.x, pt.y) > SEARCH_DISTANCE) {
                broadcastToOuting(
                  runtime.outingId,
                  {
                    type: 'search_result',
                    data: { match_id: runtime.matchId, point_id: ptId, result: 'interrupted' },
                  },
                  player.user.id
                );
                continue;
              }

              const secret = runtime.ingredients.find((i) => i.pointId === ptId);
              if (!secret) {
                broadcastToOuting(
                  runtime.outingId,
                  {
                    type: 'search_result',
                    data: { match_id: runtime.matchId, point_id: ptId, result: 'empty' },
                  },
                  player.user.id
                );
              } else if (secret.claimedBy) {
                broadcastToOuting(
                  runtime.outingId,
                  {
                    type: 'search_result',
                    data: {
                      match_id: runtime.matchId,
                      point_id: ptId,
                      result: 'already_claimed',
                    },
                  },
                  player.user.id
                );
              } else if (
                runtime.mode === 'mystery_hunt' &&
                !player.unlockedIngredientIds.has(secret.id)
              ) {
                broadcastToOuting(
                  runtime.outingId,
                  {
                    type: 'search_result',
                    data: { match_id: runtime.matchId, point_id: ptId, result: 'locked' },
                  },
                  player.user.id
                );
              } else {
                broadcastToOuting(
                  runtime.outingId,
                  {
                    type: 'search_result',
                    data: {
                      match_id: runtime.matchId,
                      point_id: ptId,
                      result: 'claimed',
                      ingredient_id: secret.id,
                    },
                  },
                  player.user.id
                );
                claimIngredientForPlayer(runtime, outing, player.user.id, secret);
              }
            }
          }
        }
      }

      if (now - runtime.lastBroadcastMs >= 100) {
        runtime.lastBroadcastMs = now;
        broadcastToOuting(runtime.outingId, {
          type: 'game_state',
          data: buildSnapshot(runtime),
        });
      }
    }
  }, 50);
}

export const mockApi = {
  async refresh(refresh: string): Promise<RefreshResponse> {
    if (!refresh.startsWith('mock-refresh-')) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Invalid refresh token');
    }
    const uid = refresh.replace('mock-refresh-', '');
    return { access: `mock-access-${uid}`, refresh };
  },
};

export async function mockRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; auth?: boolean }
): Promise<T> {
  await new Promise((r) => setTimeout(r, 80));
  const method = options.method ?? 'GET';
  const body = (options.body ?? {}) as Record<string, unknown>;

  if (path === '/auth/signup/' && method === 'POST') {
    const username = String(body.username ?? '').trim().toLowerCase();
    const displayName = String(body.display_name ?? '').trim();
    const password = String(body.password ?? '');
    if (!username || !displayName || password.length < 4) {
      throw new ApiError(400, 'INVALID_INPUT', 'Username, display name, and password (4+ chars) required.');
    }
    if (USERS.some((u) => u.username.toLowerCase() === username)) {
      throw new ApiError(409, 'INVALID_INPUT', 'Username already exists.');
    }
    const created: MockUserRecord = {
      id: `u-${Date.now()}`,
      username,
      display_name: displayName,
      password,
    };
    USERS.push(created);
    const res: AuthResponse = {
      user: toPublicUser(created),
      access: `mock-access-${created.id}`,
      refresh: `mock-refresh-${created.id}`,
    };
    return res as T;
  }

  if (path === '/auth/login/' && method === 'POST') {
    const username = String(body.username ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const found = USERS.find(
      (u) => u.username.toLowerCase() === username && u.password === password
    );
    if (!found) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Invalid username or password.');
    }
    const res: AuthResponse = {
      user: toPublicUser(found),
      access: `mock-access-${found.id}`,
      refresh: `mock-refresh-${found.id}`,
    };
    return res as T;
  }

  if (path === '/auth/logout/' && method === 'POST') {
    return { ok: true } as T;
  }

  const me = getCurrentUserFromToken();

  if (path === '/me/' && method === 'GET') {
    return toPublicUser(me) as T;
  }

  if (path.startsWith('/users/?') && method === 'GET') {
    const q = new URLSearchParams(path.split('?')[1] ?? '').get('q')?.trim().toLowerCase() ?? '';
    return USERS.filter(
      (u) =>
        u.id !== me.id &&
        (q === '' ||
          u.username.toLowerCase().includes(q) ||
          u.display_name.toLowerCase().includes(q))
    ).map(toPublicUser) as T;
  }

  if (path === '/friends/' && method === 'GET') {
    return USERS.filter((u) => u.id !== me.id && friendships.has(pairKey(me.id, u.id))).map(
      toPublicUser
    ) as T;
  }

  if (path === '/friend-requests/' && method === 'GET') {
    return friendRequests.filter(
      (fr) => fr.status === 'pending' && (fr.recipient.id === me.id || fr.sender.id === me.id)
    ) as T;
  }

  if (path === '/friend-requests/' && method === 'POST') {
    const recipientId = String(body.recipient_id ?? '');
    const target = USERS.find((u) => u.id === recipientId);
    if (!target || target.id === me.id) {
      throw new ApiError(404, 'NOT_FOUND', 'User not found.');
    }
    if (friendships.has(pairKey(me.id, target.id))) {
      throw new ApiError(409, 'INVALID_STATE', 'Already friends.');
    }
    const existing = friendRequests.find(
      (fr) =>
        fr.status === 'pending' &&
        ((fr.sender.id === me.id && fr.recipient.id === target.id) ||
          (fr.sender.id === target.id && fr.recipient.id === me.id))
    );
    if (existing) {
      throw new ApiError(409, 'INVALID_STATE', 'Friend request already pending.');
    }
    const created: FriendRequest = {
      id: `fr-${Date.now()}`,
      sender: toPublicUser(me),
      recipient: toPublicUser(target),
      status: 'pending',
    };
    friendRequests.push(created);
    return created as T;
  }

  const respondMatch = path.match(/^\/friend-requests\/([^/]+)\/respond\/$/);
  if (respondMatch && method === 'POST') {
    const fr = friendRequests.find((r) => r.id === respondMatch[1]);
    if (!fr) throw new ApiError(404, 'NOT_FOUND', 'Friend request not found.');
    if (fr.recipient.id !== me.id) throw new ApiError(403, 'FORBIDDEN', 'Only recipient can respond.');
    if (fr.status !== 'pending') throw new ApiError(409, 'INVALID_STATE', 'Already handled.');
    const action = body.action === 'accept' ? 'accepted' : 'declined';
    fr.status = action;
    if (action === 'accepted') {
      friendships.add(pairKey(fr.sender.id, fr.recipient.id));
    }
    return fr as T;
  }

  const delFriendMatch = path.match(/^\/friends\/([^/]+)\/$/);
  if (delFriendMatch && method === 'DELETE') {
    friendships.delete(pairKey(me.id, delFriendMatch[1]));
    return { ok: true } as T;
  }

  if (path === '/groups/' && method === 'GET') {
    return groups.filter((g) => g.members.some((m) => m.id === me.id)) as T;
  }

  if (path === '/groups/' && method === 'POST') {
    const memberIdsRaw = Array.isArray(body.member_ids) ? (body.member_ids as string[]) : [];
    const setIds = Array.from(new Set([me.id, ...memberIdsRaw])).sort();
    if (setIds.length < 2 || setIds.length > 6) {
      throw new ApiError(400, 'INVALID_INPUT', 'Groups must have 2 to 6 members.');
    }
    const existing = groups.find(
      (g) =>
        g.members.length === setIds.length &&
        g.members
          .map((m) => m.id)
          .sort()
          .every((id, idx) => id === setIds[idx])
    );
    if (existing) return existing as T;

    const members = setIds
      .map((id) => USERS.find((u) => u.id === id))
      .filter((u): u is MockUserRecord => Boolean(u))
      .map(toPublicUser);
    const created: Group = {
      id: `grp-${Date.now()}`,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : null,
      members,
      previous_payer: null,
    };
    groups.push(created);
    return created as T;
  }

  const grpMatch = path.match(/^\/groups\/([^/]+)\/$/);
  if (grpMatch && method === 'GET') {
    const grp = groups.find((g) => g.id === grpMatch[1]);
    if (!grp || !grp.members.some((m) => m.id === me.id)) {
      throw new ApiError(404, 'NOT_FOUND', 'Group not found.');
    }
    return grp as T;
  }

  const grpOutingsMatch = path.match(/^\/groups\/([^/]+)\/outings\/$/);
  if (grpOutingsMatch && method === 'GET') {
    const grp = groups.find((g) => g.id === grpOutingsMatch[1]);
    if (!grp || !grp.members.some((m) => m.id === me.id)) {
      throw new ApiError(404, 'NOT_FOUND', 'Group not found.');
    }
    return outings.filter((o) => o.group_id === grp.id).slice().reverse() as T;
  }

  if (grpOutingsMatch && method === 'POST') {
    const grp = groups.find((g) => g.id === grpOutingsMatch[1]);
    if (!grp || !grp.members.some((m) => m.id === me.id)) {
      throw new ApiError(404, 'NOT_FOUND', 'Group not found.');
    }
    if (
      outings.some(
        (o) =>
          o.group_id === grp.id &&
          (o.status === 'lobby' || o.status === 'playing' || o.status === 'awaiting_payment')
      )
    ) {
      throw new ApiError(409, 'INVALID_STATE', 'Group already has an unresolved outing.');
    }
    const treat = String(body.treat ?? '').trim();
    const mode = body.mode as GameMode;
    const participantIds = Array.from(new Set(body.participant_ids as string[]));
    const exemptSet = new Set(body.exempt_ids as string[]);

    if (!treat || treat.length > 60) {
      throw new ApiError(400, 'INVALID_INPUT', 'Treat must be 1–60 characters.');
    }
    if (!participantIds.includes(me.id)) {
      throw new ApiError(400, 'INVALID_INPUT', 'Host must attend the outing.');
    }
    const eligibleCount = participantIds.filter((id) => !exemptSet.has(id)).length;
    if (participantIds.length > 6 || eligibleCount < 2) {
      throw new ApiError(
        400,
        'INVALID_INPUT',
        'Outing requires 2–6 participants and at least 2 non-exempt players.'
      );
    }

    const matchId = `match-${Date.now()}`;
    const outingId = `out-${Date.now()}`;
    const participants = participantIds.map((id) => {
      const user = grp.members.find((m) => m.id === id);
      if (!user) throw new ApiError(400, 'INVALID_INPUT', 'All attendees must belong to group.');
      return {
        user,
        exempt: exemptSet.has(id),
        approved: false,
        ready: false,
      };
    });

    const createdOuting: Outing = {
      id: outingId,
      group_id: grp.id,
      host_id: me.id,
      treat,
      mode,
      status: 'lobby',
      config_version: 1,
      participants,
      match_id: matchId,
      payer_id: null,
    };
    outings.push(createdOuting);
    matchSummaries.push({
      id: matchId,
      outing_id: outingId,
      status: 'LOBBY',
      payer_id: null,
      challenge_source: 'ai',
      started_at: null,
      finished_at: null,
    });
    return createdOuting as T;
  }

  const grpPaymentsMatch = path.match(/^\/groups\/([^/]+)\/payments\/$/);
  if (grpPaymentsMatch && method === 'GET') {
    const grp = groups.find((g) => g.id === grpPaymentsMatch[1]);
    if (!grp || !grp.members.some((m) => m.id === me.id)) {
      throw new ApiError(404, 'NOT_FOUND', 'Group not found.');
    }
    const groupOutingIds = new Set(
      outings.filter((o) => o.group_id === grp.id).map((o) => o.id)
    );
    return payments.filter((p) => groupOutingIds.has(p.outing_id)).slice().reverse() as T;
  }

  const outingMatch = path.match(/^\/outings\/([^/]+)\/$/);
  if (outingMatch && method === 'GET') {
    const outing = outings.find((o) => o.id === outingMatch[1]);
    if (!outing) throw new ApiError(404, 'NOT_FOUND', 'Outing not found.');
    return structuredClone(outing) as T;
  }

  if (outingMatch && method === 'PATCH') {
    const outing = outings.find((o) => o.id === outingMatch[1]);
    if (!outing) throw new ApiError(404, 'NOT_FOUND', 'Outing not found.');
    if (outing.host_id !== me.id) throw new ApiError(403, 'FORBIDDEN', 'Only host can edit.');
    if (outing.status !== 'lobby') {
      throw new ApiError(409, 'INVALID_STATE', 'Outing can only be edited in lobby.');
    }
    const grp = groups.find((g) => g.id === outing.group_id)!;
    const treat = String(body.treat ?? '').trim();
    const mode = body.mode as GameMode;
    const participantIds = Array.from(new Set(body.participant_ids as string[]));
    const exemptSet = new Set(body.exempt_ids as string[]);

    if (!treat || treat.length > 60) {
      throw new ApiError(400, 'INVALID_INPUT', 'Treat must be 1–60 characters.');
    }
    const eligibleCount = participantIds.filter((id) => !exemptSet.has(id)).length;
    if (!participantIds.includes(outing.host_id) || participantIds.length > 6 || eligibleCount < 2) {
      throw new ApiError(400, 'INVALID_INPUT', 'Must include host and at least 2 eligible players.');
    }

    outing.treat = treat;
    outing.mode = mode;
    outing.config_version += 1;
    outing.participants = participantIds.map((id) => {
      const user = grp.members.find((m) => m.id === id);
      if (!user) throw new ApiError(400, 'INVALID_INPUT', 'Invalid participant.');
      return { user, exempt: exemptSet.has(id), approved: false, ready: false };
    });

    broadcastLobbyState(outing);
    return structuredClone(outing) as T;
  }

  const outingMatchesPath = path.match(/^\/outings\/([^/]+)\/matches\/$/);
  if (outingMatchesPath && method === 'GET') {
    return matchSummaries.filter((m) => m.outing_id === outingMatchesPath[1]) as T;
  }

  const paymentPath = path.match(/^\/outings\/([^/]+)\/payment\/$/);
  if (paymentPath && method === 'POST') {
    const outing = outings.find((o) => o.id === paymentPath[1]);
    if (!outing) throw new ApiError(404, 'NOT_FOUND', 'Outing not found.');
    if (outing.payer_id !== me.id) {
      throw new ApiError(403, 'FORBIDDEN', 'Only the declared payer can confirm payment.');
    }
    const parsedNum = Number(body.amount);
    if (!Number.isFinite(parsedNum) || parsedNum <= 0) {
      throw new ApiError(400, 'INVALID_INPUT', 'Amount must be a positive number.');
    }
    const formattedAmount = parsedNum.toFixed(2);
    const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 240) : null;

    const existing = payments.find((p) => p.outing_id === outing.id);
    if (existing) {
      if (existing.amount === formattedAmount && existing.note === note) {
        return existing as T;
      }
      throw new ApiError(409, 'ALREADY_PAID', 'Payment already confirmed with different details.');
    }

    const payment: Payment = {
      id: `pay-${Date.now()}`,
      outing_id: outing.id,
      match_id: outing.match_id,
      payer: toPublicUser(me),
      amount: formattedAmount,
      currency: 'INR',
      note,
      confirmed_at: new Date().toISOString(),
    };
    payments.push(payment);
    outing.status = 'paid';
    const grp = groups.find((g) => g.id === outing.group_id);
    if (grp) grp.previous_payer = toPublicUser(me);

    broadcastToOuting(outing.id, { type: 'payment_confirmed', data: payment });
    return payment as T;
  }

  throw new ApiError(404, 'NOT_FOUND', `Mock route not implemented: ${method} ${path}`);
}

export function createMockOutingSocket(
  outingId: string,
  handlers: {
    onOpen: () => void;
    onMessage: (msg: ServerWsMessage) => void;
    onClose: (code: number, reason: string) => void;
  }
): { send: (msg: ClientWsMessage) => void; close: () => void } {
  ensureSimLoop();
  let currentUser: MockUserRecord;
  try {
    currentUser = getCurrentUserFromToken();
  } catch {
    setTimeout(() => handlers.onClose(4401, 'Unauthorized'), 10);
    return { send: () => {}, close: () => {} };
  }

  const outing = outings.find((o) => o.id === outingId);
  if (!outing || !outing.participants.some((p) => p.user.id === currentUser.id)) {
    setTimeout(() => handlers.onClose(4403, 'Forbidden'), 10);
    return { send: () => {}, close: () => {} };
  }

  const sock: ActiveSocket = {
    outingId,
    userId: currentUser.id,
    send: handlers.onMessage,
  };
  activeSockets.add(sock);

  setTimeout(() => {
    handlers.onOpen();
    const runtime = matchRuntimes.get(outing.match_id);
    if (
      runtime &&
      (runtime.status === 'COUNTDOWN' ||
        runtime.status === 'RUNNING' ||
        runtime.status === 'SUDDEN_DEATH' ||
        runtime.status === 'FINISHED')
    ) {
      const p = runtime.players.get(currentUser.id);
      if (p) {
        p.connected = true;
        runtime.reconnectDeadlines.delete(currentUser.id);
      }
      handlers.onMessage({ type: 'game_state', data: buildSnapshot(runtime) });
      sendPrivateState(runtime, currentUser.id);
    } else {
      broadcastLobbyState(outing);
    }
  }, 40);

  return {
    send: (msg: ClientWsMessage) => {
      const liveOuting = outings.find((o) => o.id === outingId);
      if (!liveOuting) return;

      if (msg.type === 'ping') {
        handlers.onMessage({ type: 'pong', data: {} });
        return;
      }

      if (msg.type === 'approve') {
        if (msg.data.config_version !== liveOuting.config_version) {
          handlers.onMessage({
            type: 'error',
            data: { code: 'STALE_CONFIG', message: 'Config changed; review updated settings.' },
          });
          return;
        }
        const participant = liveOuting.participants.find((p) => p.user.id === currentUser.id);
        if (!participant) return;
        participant.approved = msg.data.approved;
        if (!msg.data.approved) participant.ready = false;
        broadcastLobbyState(liveOuting);
        return;
      }

      if (msg.type === 'ready') {
        if (msg.data.config_version !== liveOuting.config_version) {
          handlers.onMessage({
            type: 'error',
            data: { code: 'STALE_CONFIG', message: 'Config changed.' },
          });
          return;
        }
        const participant = liveOuting.participants.find((p) => p.user.id === currentUser.id);
        if (!participant || !participant.approved) {
          handlers.onMessage({
            type: 'error',
            data: { code: 'NOT_READY', message: 'Approve current configuration first.' },
          });
          return;
        }
        participant.ready = msg.data.ready;
        broadcastLobbyState(liveOuting);
        return;
      }

      if (msg.type === 'start') {
        if (liveOuting.host_id !== currentUser.id) {
          handlers.onMessage({
            type: 'error',
            data: { code: 'FORBIDDEN', message: 'Only host can start.' },
          });
          return;
        }
        if (msg.data.config_version !== liveOuting.config_version) {
          handlers.onMessage({
            type: 'error',
            data: { code: 'STALE_CONFIG', message: 'Stale config version.' },
          });
          return;
        }
        const allReady = liveOuting.participants.every((p) => p.approved && p.ready);
        if (!allReady) {
          handlers.onMessage({
            type: 'error',
            data: { code: 'NOT_READY', message: 'All participants must approve and ready up.' },
          });
          return;
        }

        const summary = matchSummaries.find((m) => m.id === liveOuting.match_id);
        if (summary) {
          summary.status = 'PREPARING';
          summary.started_at = new Date().toISOString();
        }
        liveOuting.status = 'playing';
        broadcastLobbyState(liveOuting);

        window.setTimeout(() => {
          const spawns = [...CAFE_MANIFEST.spawns].sort(() => Math.random() - 0.5);
          const eligibleParticipants = liveOuting.participants.filter((p) => !p.exempt);
          const ingredients = generateIngredientsForMatch(
            liveOuting.treat,
            eligibleParticipants.length
          );

          const playersMap = new Map<string, MockMatchRuntime['players'] extends Map<string, infer V> ? V : never>();
          liveOuting.participants.forEach((p, idx) => {
            const sp = spawns[idx % spawns.length];
            playersMap.set(p.user.id, {
              user: p.user,
              x: p.exempt ? null : sp.x,
              y: p.exempt ? null : sp.y,
              status: p.exempt ? 'PROTECTED' : 'ACTIVE',
              connected: true,
              dx: 0,
              dy: 0,
              lastInputSeq: 0,
              lastInputAtMs: Date.now(),
              searchingPointId: null,
              searchEndsAtMs: 0,
              unlockedIngredientIds: new Set<string>(),
              clueCooldownUntilMs: 0,
              npcCooldownUntilMs: 0,
            });
          });

          const runtime: MockMatchRuntime = {
            matchId: liveOuting.match_id,
            outingId: liveOuting.id,
            status: 'COUNTDOWN',
            mode: liveOuting.mode,
            treat: liveOuting.treat,
            challengeSource: 'ai',
            startedAt: new Date().toISOString(),
            finishedAt: null,
            phaseRemainingMs: 3000,
            paused: false,
            lastTickMs: Date.now(),
            lastBroadcastMs: 0,
            lastAutoHintElapsedMs: 0,
            suddenDeathStage: 0,
            reconnectDeadlines: new Map(),
            players: playersMap,
            ingredients,
            issuedClueIds: new Set(),
            payerId: null,
          };
          matchRuntimes.set(runtime.matchId, runtime);
          if (summary) summary.status = 'COUNTDOWN';
          broadcastToOuting(liveOuting.id, {
            type: 'game_state',
            data: buildSnapshot(runtime),
          });
          for (const uid of playersMap.keys()) {
            sendPrivateState(runtime, uid);
          }
        }, 700);
        return;
      }

      if (msg.type === 'retry') {
        if (liveOuting.host_id !== currentUser.id) {
          handlers.onMessage({
            type: 'error',
            data: { code: 'FORBIDDEN', message: 'Only host can retry.' },
          });
          return;
        }
        const newMatchId = `match-${Date.now()}`;
        liveOuting.match_id = newMatchId;
        liveOuting.status = 'lobby';
        for (const p of liveOuting.participants) {
          p.approved = false;
          p.ready = false;
        }
        matchSummaries.push({
          id: newMatchId,
          outing_id: liveOuting.id,
          status: 'LOBBY',
          payer_id: null,
          challenge_source: 'ai',
          started_at: null,
          finished_at: null,
        });
        broadcastLobbyState(liveOuting);
        return;
      }

      if (msg.type === 'cancel') {
        if (liveOuting.host_id !== currentUser.id) {
          handlers.onMessage({
            type: 'error',
            data: { code: 'FORBIDDEN', message: 'Only host can cancel.' },
          });
          return;
        }
        liveOuting.status = 'canceled';
        const summary = matchSummaries.find((m) => m.id === liveOuting.match_id);
        if (summary) summary.status = 'CANCELED';
        broadcastToOuting(liveOuting.id, {
          type: 'match_canceled',
          data: { match_id: liveOuting.match_id, reason: 'host_abandoned' },
        });
        broadcastLobbyState(liveOuting);
        return;
      }

      if (msg.type === 'auth') return;

      const runtime = matchRuntimes.get(liveOuting.match_id);
      if (!runtime || msg.data.match_id !== runtime.matchId) {
        handlers.onMessage({
          type: 'error',
          data: { code: 'STALE_MATCH', message: 'Match is not active.' },
        });
        return;
      }

      const player = runtime.players.get(currentUser.id);
      if (!player || player.status !== 'ACTIVE') {
        handlers.onMessage({
          type: 'error',
          data: { code: 'FORBIDDEN', message: 'Spectators cannot perform gameplay actions.' },
        });
        return;
      }

      if (runtime.status !== 'RUNNING' && runtime.status !== 'SUDDEN_DEATH') {
        return;
      }

      if (msg.type === 'move') {
        if (msg.data.seq <= player.lastInputSeq) return;
        const mag = Math.hypot(msg.data.dx, msg.data.dy);
        const dx = mag > 1 ? msg.data.dx / mag : msg.data.dx;
        const dy = mag > 1 ? msg.data.dy / mag : msg.data.dy;
        player.lastInputSeq = msg.data.seq;
        player.lastInputAtMs = Date.now();
        player.dx = dx;
        player.dy = dy;
        if ((dx !== 0 || dy !== 0) && player.searchingPointId) {
          const canceledPt = player.searchingPointId;
          player.searchingPointId = null;
          handlers.onMessage({
            type: 'search_result',
            data: { match_id: runtime.matchId, point_id: canceledPt, result: 'interrupted' },
          });
        }
        return;
      }

      if (msg.type === 'search') {
        if (player.x === null || player.y === null) return;
        const pt = CAFE_MANIFEST.search_points.find((sp) => sp.id === msg.data.point_id);
        if (!pt || distanceBetween(player.x, player.y, pt.x, pt.y) > SEARCH_DISTANCE) {
          handlers.onMessage({
            type: 'error',
            data: { code: 'OUT_OF_RANGE', message: 'Move closer to search that spot.' },
          });
          return;
        }
        player.searchingPointId = pt.id;
        player.searchEndsAtMs = Date.now() + SEARCH_DURATION_MS;
        return;
      }

      if (msg.type === 'npc_interact') {
        if (player.x === null || player.y === null) return;
        if (
          distanceBetween(player.x, player.y, CAFE_MANIFEST.npc.x, CAFE_MANIFEST.npc.y) >
          CAFE_MANIFEST.npc.interaction_radius
        ) {
          handlers.onMessage({
            type: 'error',
            data: { code: 'OUT_OF_RANGE', message: 'Walk closer to Chaiwala to ask for a clue.' },
          });
          return;
        }
        const now = Date.now();
        if (now < player.npcCooldownUntilMs) {
          handlers.onMessage({
            type: 'error',
            data: { code: 'RATE_LIMITED', message: 'Chaiwala is brewing — wait a second.' },
          });
          return;
        }
        player.npcCooldownUntilMs = now + 2000;

        const target =
          runtime.ingredients.find(
            (i) => !i.claimedBy && !runtime.issuedClueIds.has(i.clue.id)
          ) ?? runtime.ingredients.find((i) => !i.claimedBy);

        if (!target) return;

        if (runtime.mode === 'mystery_hunt') {
          runtime.issuedClueIds.add(target.clue.id);
          for (const uid of runtime.players.keys()) sendPrivateState(runtime, uid);
        }

        broadcastToOuting(runtime.outingId, {
          type: 'hint',
          data: {
            match_id: runtime.matchId,
            ingredient_id: target.id,
            text: target.hints[1],
            level: 2,
            clue: runtime.mode === 'mystery_hunt' ? target.clue : null,
          },
        });
        return;
      }

      if (msg.type === 'clue_answer') {
        if (runtime.mode !== 'mystery_hunt') return;
        const now = Date.now();
        if (now < player.clueCooldownUntilMs) {
          handlers.onMessage({
            type: 'error',
            data: { code: 'RATE_LIMITED', message: 'Wait 2 seconds before trying another answer.' },
          });
          return;
        }
        const secret = runtime.ingredients.find((i) => i.clue.id === msg.data.clue_id);
        if (!secret || secret.claimedBy) return;

        const correct = secret.pointId === msg.data.choice_id;
        if (correct) {
          player.unlockedIngredientIds.add(secret.id);
          handlers.onMessage({
            type: 'clue_result',
            data: {
              match_id: runtime.matchId,
              clue_id: secret.clue.id,
              correct: true,
              ingredient_id: secret.id,
            },
          });
          sendPrivateState(runtime, currentUser.id);
        } else {
          player.clueCooldownUntilMs = now + 2000;
          handlers.onMessage({
            type: 'clue_result',
            data: {
              match_id: runtime.matchId,
              clue_id: secret.clue.id,
              correct: false,
              ingredient_id: null,
            },
          });
        }
      }
    },
    close: () => {
      activeSockets.delete(sock);
    },
  };
}

// Dev-only simulation triggers for testing multiplayer states on one browser
export const mockDevControls = {
  approveAndReadyAllTeammates(outingId: string): void {
    const outing = outings.find((o) => o.id === outingId);
    if (!outing) return;
    for (const p of outing.participants) {
      if (p.user.id !== 'u-ali') {
        p.approved = true;
        p.ready = true;
      }
    }
    broadcastLobbyState(outing);
  },

  simulateTeammateClaim(outingId: string): void {
    const outing = outings.find((o) => o.id === outingId);
    if (!outing) return;
    const runtime = matchRuntimes.get(outing.match_id);
    if (!runtime || (runtime.status !== 'RUNNING' && runtime.status !== 'SUDDEN_DEATH')) return;

    const teammate = Array.from(runtime.players.values()).find(
      (p) => p.user.id !== 'u-ali' && p.status === 'ACTIVE'
    );
    const unclaimed = runtime.ingredients.find((i) => !i.claimedBy);
    if (teammate && unclaimed) {
      claimIngredientForPlayer(runtime, outing, teammate.user.id, unclaimed);
    }
  },

  toggleTeammateDisconnect(outingId: string): void {
    const outing = outings.find((o) => o.id === outingId);
    if (!outing) return;
    const runtime = matchRuntimes.get(outing.match_id);
    if (!runtime) return;

    const teammate = Array.from(runtime.players.values()).find(
      (p) => p.user.id !== 'u-ali' && p.status === 'ACTIVE'
    );
    if (!teammate) return;

    if (teammate.connected) {
      teammate.connected = false;
      runtime.reconnectDeadlines.set(teammate.user.id, 15000);
    } else {
      teammate.connected = true;
      runtime.reconnectDeadlines.delete(teammate.user.id);
    }
    broadcastToOuting(runtime.outingId, {
      type: 'game_state',
      data: buildSnapshot(runtime),
    });
  },
};
