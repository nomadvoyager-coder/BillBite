export type GameMode = 'ingredient_hunt' | 'mystery_hunt';

export type OutingStatus =
  | 'lobby'
  | 'playing'
  | 'awaiting_payment'
  | 'paid'
  | 'canceled';

export type MatchStatus =
  | 'LOBBY'
  | 'PREPARING'
  | 'COUNTDOWN'
  | 'RUNNING'
  | 'SUDDEN_DEATH'
  | 'FINISHED'
  | 'CANCELED';

export type PlayerStatus = 'ACTIVE' | 'SAFE' | 'PROTECTED' | 'PAYER';

export type SearchResultCode =
  | 'empty'
  | 'locked'
  | 'claimed'
  | 'already_claimed'
  | 'interrupted';

export type CancellationReason =
  | 'reconnect_timeout'
  | 'sudden_death_timeout'
  | 'server_restart'
  | 'preparation_failed'
  | 'host_abandoned';

export type ErrorCode =
  | 'INVALID_INPUT'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'INVALID_STATE'
  | 'STALE_CONFIG'
  | 'STALE_MATCH'
  | 'NOT_READY'
  | 'OUT_OF_RANGE'
  | 'RATE_LIMITED'
  | 'ALREADY_PAID'
  | 'AI_UNAVAILABLE'
  | 'SERVER_ERROR';

export interface ApiErrorBody {
  error: {
    code: ErrorCode | string;
    message: string;
  };
}

export interface User {
  id: string;
  username: string;
  display_name: string;
}

export interface AuthResponse {
  user: User;
  access: string;
  refresh: string;
}

export interface RefreshResponse {
  access: string;
  refresh?: string;
}

export interface FriendRequest {
  id: string;
  sender: User;
  recipient: User;
  status: string;
}

export interface Group {
  id: string;
  name: string | null;
  members: User[];
  previous_payer: User | null;
}

export interface OutingParticipant {
  user: User;
  exempt: boolean;
  approved: boolean;
  ready: boolean;
}

export interface Outing {
  id: string;
  group_id: string;
  host_id: string;
  treat: string;
  mode: GameMode;
  status: OutingStatus;
  config_version: number;
  participants: OutingParticipant[];
  match_id: string;
  payer_id: string | null;
}

export interface Payment {
  id: string;
  outing_id: string;
  match_id: string;
  payer: User;
  amount: string;
  currency: 'INR';
  note: string | null;
  confirmed_at: string;
}

export interface MatchSummary {
  id: string;
  outing_id: string;
  status: MatchStatus;
  payer_id: string | null;
  challenge_source: 'ai' | 'fallback';
  started_at: string | null;
  finished_at: string | null;
}

export interface ClueChoice {
  id: string;
  label: string;
}

export interface Clue {
  id: string;
  ingredient_id: string;
  text: string;
  choices: ClueChoice[];
}

export interface ReconnectDeadline {
  user_id: string;
  remaining_ms: number;
}

export interface PlayerSnapshot {
  user: User;
  x: number | null;
  y: number | null;
  status: PlayerStatus;
  connected: boolean;
  last_input_seq: number;
  searching_point_id: string | null;
}

export interface IngredientSnapshot {
  id: string;
  name: string;
  claimed_by: string | null;
}

export interface GameStateSnapshot {
  match_id: string;
  status: MatchStatus;
  map_version: string;
  mode: GameMode;
  treat: string;
  server_time_ms: number;
  remaining_ms: number;
  paused: boolean;
  reconnect_deadlines: ReconnectDeadline[];
  players: PlayerSnapshot[];
  ingredients: IngredientSnapshot[];
  payer_id: string | null;
  challenge_source: 'ai' | 'fallback';
}

export interface PrivateState {
  match_id: string;
  unlocked_ingredient_ids: string[];
  active_clues: Clue[];
}

export interface LobbyStatePayload {
  outing: Outing;
  online_user_ids: string[];
  match_status: MatchStatus;
}

export interface SearchResultPayload {
  match_id: string;
  point_id: string;
  result: SearchResultCode;
  ingredient_id?: string | null;
}

export interface IngredientClaimedPayload {
  match_id: string;
  ingredient_id: string;
  user_id: string;
}

export interface HintPayload {
  match_id: string;
  ingredient_id: string;
  text: string;
  level: number;
  clue: Clue | null;
}

export interface ClueResultPayload {
  match_id: string;
  clue_id: string;
  correct: boolean;
  ingredient_id: string | null;
}

export interface MatchFinishedPayload {
  match_id: string;
  payer_id: string;
}

export interface MatchCanceledPayload {
  match_id: string;
  reason: CancellationReason | string;
}

export type ServerWsMessage =
  | { type: 'pong'; data: Record<string, never> }
  | { type: 'lobby_state'; data: LobbyStatePayload }
  | { type: 'game_state'; data: GameStateSnapshot }
  | { type: 'private_state'; data: PrivateState }
  | { type: 'search_result'; data: SearchResultPayload }
  | { type: 'ingredient_claimed'; data: IngredientClaimedPayload }
  | { type: 'hint'; data: HintPayload }
  | { type: 'clue_result'; data: ClueResultPayload }
  | { type: 'match_finished'; data: MatchFinishedPayload }
  | { type: 'match_canceled'; data: MatchCanceledPayload }
  | { type: 'payment_confirmed'; data: Payment }
  | { type: 'error'; data: { code: string; message: string } };

export type ClientWsMessage =
  | { type: 'auth'; data: { access: string } }
  | { type: 'ping'; data: Record<string, never> }
  | { type: 'approve'; data: { config_version: number; approved: boolean } }
  | { type: 'ready'; data: { config_version: number; ready: boolean } }
  | { type: 'start'; data: { config_version: number } }
  | { type: 'retry'; data: { match_id: string } }
  | { type: 'cancel'; data: { match_id: string } }
  | { type: 'move'; data: { match_id: string; seq: number; dx: number; dy: number } }
  | { type: 'search'; data: { match_id: string; point_id: string } }
  | { type: 'npc_interact'; data: { match_id: string } }
  | { type: 'clue_answer'; data: { match_id: string; clue_id: string; choice_id: string } };

export const TREAT_PRESETS = [
  'chai',
  'coffee',
  'pizza',
  'burger',
  'biryani',
  'dosa',
] as const;

export interface WallRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpawnPoint {
  id: string;
  x: number;
  y: number;
}

export interface NpcSpec {
  x: number;
  y: number;
  interaction_radius: number;
}

export interface SearchPoint {
  id: string;
  label: string;
  x: number;
  y: number;
  tags: string[];
}

export interface CafeManifest {
  version: string;
  width: number;
  height: number;
  walls: WallRect[];
  spawns: SpawnPoint[];
  npc: NpcSpec;
  search_points: SearchPoint[];
}
