import { useEffect, useMemo, useRef, useState } from 'react';
import Phaser from 'phaser';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Hand,
  Lock,
  MessageSquare,
  Shield,
  Sparkles,
  Unlock,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ChaiwalaPortrait } from '@/components/ChaiwalaPortrait';
import { TouchJoystick } from '@/components/TouchJoystick';
import { IS_MOCK_MODE } from '@/config/env';
import { CafeScene } from '@/game/CafeScene';
import type {
  GameStateSnapshot,
  HintPayload,
  PrivateState,
  SearchPoint,
} from '@/types/contract';
import type { WsConnectionStatus } from '@/ws/socket';

interface GamePlayViewProps {
  outingId: string;
  currentUserId: string;
  snapshot: GameStateSnapshot;
  privateState: PrivateState | null;
  hints: HintPayload[];
  feedbackToast: { id: number; tone: 'info' | 'success' | 'warn'; text: string } | null;
  wsStatus: WsConnectionStatus;
  clueCooldownActive: boolean;
  onMove: (matchId: string, dx: number, dy: number) => void;
  onSearch: (matchId: string, pointId: string) => void;
  onNpcInteract: (matchId: string) => void;
  onClueAnswer: (matchId: string, clueId: string, choiceId: string) => void;
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function GamePlayView({
  outingId,
  currentUserId,
  snapshot,
  privateState,
  hints,
  feedbackToast,
  wsStatus,
  clueCooldownActive,
  onMove,
  onSearch,
  onNpcInteract,
  onClueAnswer,
}: GamePlayViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<CafeScene | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);

  const [proximityTarget, setProximityTarget] = useState<
    { kind: 'point'; point: SearchPoint } | { kind: 'npc' } | null
  >(null);
  const [showPortraitNudge, setShowPortraitNudge] = useState(true);
  const [showTouchControls, setShowTouchControls] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(pointer: coarse)').matches : false
  );

  // Latest callbacks refs for Phaser scene
  const matchIdRef = useRef(snapshot.match_id);
  matchIdRef.current = snapshot.match_id;
  const callbacksRef = useRef({ onMove, onSearch, onNpcInteract });
  callbacksRef.current = { onMove, onSearch, onNpcInteract };

  useEffect(() => {
    if (!containerRef.current || gameRef.current) return;

    const scene = new CafeScene({
      onMoveInput: (dx, dy) => callbacksRef.current.onMove(matchIdRef.current, dx, dy),
      onSearchPoint: (pointId) => callbacksRef.current.onSearch(matchIdRef.current, pointId),
      onNpcInteract: () => callbacksRef.current.onNpcInteract(matchIdRef.current),
      onProximityChange: (target) => setProximityTarget(target),
    });
    sceneRef.current = scene;

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: containerRef.current,
      width: 960,
      height: 640,
      pixelArt: true,
      backgroundColor: '#5B3922',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.NO_CENTER,
      },
      scene: [scene],
    });
    gameRef.current = game;

    return () => {
      sceneRef.current = null;
      gameRef.current?.destroy(true);
      gameRef.current = null;
    };
  }, []);

  // Push authoritative snapshots into Phaser scene
  useEffect(() => {
    sceneRef.current?.applySnapshot(snapshot, currentUserId);
  }, [snapshot, currentUserId]);

  // Stop movement immediately when tab blurs or hides
  useEffect(() => {
    const stopMovement = () => {
      sceneRef.current?.setJoystickVector(0, 0);
      onMove(matchIdRef.current, 0, 0);
    };
    const handleVisibility = () => {
      if (document.hidden) stopMovement();
    };
    window.addEventListener('blur', stopMovement);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', stopMovement);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [onMove]);

  const me = snapshot.players.find((p) => p.user.id === currentUserId);
  const isSpectator = me?.status === 'SAFE' || me?.status === 'PROTECTED';
  const activePlayers = snapshot.players.filter((p) => p.status === 'ACTIVE');
  const unclaimedCount = snapshot.ingredients.filter((i) => !i.claimed_by).length;
  const unlockedSet = useMemo(
    () => new Set(privateState?.unlocked_ingredient_ids ?? []),
    [privateState]
  );
  const activeClues = privateState?.active_clues ?? [];
  const isSuddenDeath = snapshot.status === 'SUDDEN_DEATH';

  async function handleMockClaim() {
    if (!IS_MOCK_MODE) return;
    const { mockDevControls } = await import('@/mocks/mockBackend');
    mockDevControls.simulateTeammateClaim(outingId);
  }

  async function handleMockDisconnect() {
    if (!IS_MOCK_MODE) return;
    const { mockDevControls } = await import('@/mocks/mockBackend');
    mockDevControls.toggleTeammateDisconnect(outingId);
  }

  return (
    <div className="min-h-screen bg-[#261911] text-[#FFFDF9] flex flex-col">
      {/* Top Compact Game HUD */}
      <header className="border-b border-[#4A3222] bg-[#1E130D] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-display font-bold text-base sm:text-lg text-[#FCECD2] capitalize">
            {snapshot.treat}
          </span>
          <span className="rounded-md bg-[#3D291C] px-2 py-0.5 text-[11px] font-semibold text-[#F5C58A]">
            {snapshot.mode === 'mystery_hunt' ? 'Mystery Hunt' : 'Ingredient Hunt'}
          </span>
          <span
            className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${
              isSuddenDeath
                ? 'bg-red-600 text-white animate-pulse'
                : snapshot.status === 'COUNTDOWN'
                  ? 'bg-amber-500 text-[#1E130D]'
                  : 'bg-emerald-700 text-white'
            }`}
          >
            {snapshot.status.replace('_', ' ')}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 rounded-lg bg-[#352318] px-2.5 py-1 text-xs font-semibold">
            <Clock className="h-3.5 w-3.5 text-amber-400" />
            <span className="font-mono-num text-sm">{formatMs(snapshot.remaining_ms)}</span>
          </div>

          <div className="text-xs text-[#E8D5BE] font-medium">
            <span className="font-bold text-white">{activePlayers.length}</span> active ·{' '}
            <span className="font-bold text-amber-300">{unclaimedCount}</span> left
          </div>

          <button
            type="button"
            onClick={() => setShowTouchControls((v) => !v)}
            className="hidden sm:inline-flex rounded-lg border border-[#4A3222] bg-[#352318] px-2 py-1 text-[11px] text-[#E8D5BE] hover:bg-[#4A3222] cursor-pointer"
          >
            {showTouchControls ? 'Hide Touch' : 'Touch Pad'}
          </button>

          <span
            className="inline-flex items-center gap-1 text-xs"
            title={`Socket: ${wsStatus}`}
          >
            {wsStatus === 'connected' ? (
              <Wifi className="h-4 w-4 text-emerald-400" />
            ) : (
              <WifiOff className="h-4 w-4 text-amber-400" />
            )}
          </span>
        </div>
      </header>

      {/* Portrait nudge for mobile phones */}
      {showPortraitNudge && (
        <div className="sm:hidden bg-amber-900/80 text-amber-100 px-3 py-1.5 text-xs flex items-center justify-between gap-2">
          <span>Tip: Rotate your phone to landscape for the best café view.</span>
          <button
            type="button"
            onClick={() => setShowPortraitNudge(false)}
            className="underline font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Spectator Banner */}
      {isSpectator && (
        <div
          className={`px-4 py-2 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 ${
            me?.status === 'SAFE'
              ? 'bg-emerald-800/90 text-emerald-50'
              : 'bg-sky-900/90 text-sky-50'
          }`}
        >
          {me?.status === 'SAFE' ? <CheckCircle2 className="h-4 w-4" /> : <Shield className="h-4 w-4" />}
          <span>
            {me?.status === 'SAFE'
              ? 'SAFE — You claimed your ingredient! Spectating remaining players.'
              : 'PROTECTED — Exempt from this round. Spectating live play.'}
          </span>
          <Eye className="h-4 w-4 opacity-80" />
        </div>
      )}

      {/* Dev Simulation Bar */}
      {IS_MOCK_MODE && (
        <div className="bg-[#332117] border-b border-[#4A3222] px-3 py-1.5 flex items-center gap-2 flex-wrap text-[11px]">
          <span className="font-bold text-amber-300">DEV SIM:</span>
          <button
            type="button"
            onClick={() => void handleMockClaim()}
            className="rounded bg-amber-700 hover:bg-amber-600 px-2 py-0.5 text-white font-semibold cursor-pointer"
          >
            Simulate Ally Claim
          </button>
          <button
            type="button"
            onClick={() => void handleMockDisconnect()}
            className="rounded bg-stone-700 hover:bg-stone-600 px-2 py-0.5 text-white font-semibold cursor-pointer"
          >
            Toggle Ally Disconnect (15s pause)
          </button>
        </div>
      )}

      {/* Main Split: Phaser Café Stage + Right/Bottom Info Panel */}
      <div className="flex-1 grid lg:grid-cols-12 gap-3 p-2 sm:p-3 max-w-[1440px] w-full mx-auto items-start">
        {/* Café Canvas Stage */}
        <div className="lg:col-span-8 xl:col-span-9 min-w-0 relative rounded-2xl overflow-hidden border-2 border-[#4A3222] bg-[#3B2518] shadow-2xl">
          <div
            ref={containerRef}
            className="w-full aspect-[3/2] [&>canvas]:block [&>canvas]:w-full [&>canvas]:h-full"
          />

          {/* Countdown Overlay */}
          {snapshot.status === 'COUNTDOWN' && (
            <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center text-center p-4 pointer-events-none">
              <p className="text-sm uppercase tracking-widest text-amber-200 font-semibold">
                Get Ready — Find 1 Ingredient
              </p>
              <div className="mt-2 font-display text-7xl font-bold text-white drop-shadow-lg">
                {Math.max(1, Math.ceil(snapshot.remaining_ms / 1000))}
              </div>
            </div>
          )}

          {/* Paused / Disconnect Grace Overlay */}
          {(snapshot.paused || snapshot.reconnect_deadlines.length > 0) && (
            <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4">
              <div className="max-w-sm w-full rounded-2xl border border-amber-400/50 bg-[#2B1D14] p-5 text-center space-y-3 shadow-xl">
                <AlertTriangle className="h-9 w-9 mx-auto text-amber-400" />
                <h3 className="font-display text-xl font-bold text-white">Match Paused</h3>
                <p className="text-xs text-[#E8D5BE]">
                  Waiting for disconnected active player(s) to reconnect before grace expires:
                </p>
                <div className="space-y-1.5">
                  {snapshot.reconnect_deadlines.map((dl) => {
                    const p = snapshot.players.find((pl) => pl.user.id === dl.user_id);
                    return (
                      <div
                        key={dl.user_id}
                        className="flex items-center justify-between rounded-lg bg-[#3D291C] px-3 py-2 text-xs font-semibold"
                      >
                        <span>{p?.user.display_name ?? 'Player'}</span>
                        <span className="font-mono-num text-amber-300">
                          {Math.ceil(dl.remaining_ms / 1000)}s
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Own WebSocket Reconnecting Overlay */}
          {wsStatus === 'reconnecting' && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-amber-600 px-4 py-1.5 text-xs font-bold text-white shadow-lg">
              Connection lost — reconnecting...
            </div>
          )}

          {/* Private Feedback Toast */}
          {feedbackToast && (
            <div
              className={`absolute top-3 left-3 right-3 sm:left-auto sm:right-3 sm:max-w-sm rounded-xl px-3.5 py-2.5 text-xs font-semibold shadow-lg border ${
                feedbackToast.tone === 'success'
                  ? 'bg-emerald-900/95 border-emerald-400 text-emerald-50'
                  : feedbackToast.tone === 'warn'
                    ? 'bg-amber-900/95 border-amber-400 text-amber-50'
                    : 'bg-[#2B1D14]/95 border-[#C8A377] text-[#FFFDF9]'
              }`}
            >
              {feedbackToast.text}
            </div>
          )}

          {/* Touch Joystick + Interact Button Overlay */}
          {showTouchControls && !isSpectator && (
            <div className="absolute inset-x-3 bottom-3 flex items-end justify-between pointer-events-none">
              <div className="pointer-events-auto">
                <TouchJoystick
                  disabled={snapshot.paused || snapshot.status === 'COUNTDOWN'}
                  onVectorChange={(dx, dy) => sceneRef.current?.setJoystickVector(dx, dy)}
                />
              </div>
              <button
                type="button"
                disabled={!proximityTarget || snapshot.paused}
                onClick={() => sceneRef.current?.triggerInteract()}
                className="pointer-events-auto h-20 w-20 rounded-full bg-[#D96B27] active:scale-95 disabled:opacity-40 border-2 border-[#FFFDF9] text-white font-bold text-xs shadow-lg flex flex-col items-center justify-center gap-1 cursor-pointer"
              >
                <Hand className="h-5 w-5" />
                <span>{proximityTarget?.kind === 'npc' ? 'Ask' : 'Search'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Right HUD Column: Ingredients, Mystery Clues, Hints, Players */}
        <aside className="lg:col-span-4 xl:col-span-3 min-w-0 space-y-3">
          {/* Desktop Controls Quick Tip */}
          {!isSpectator && (
            <div className="rounded-xl border border-[#4A3222] bg-[#1E130D] px-3.5 py-2.5 text-xs text-[#DFC8AD] flex items-center justify-between gap-2">
              <span>Move: WASD / Arrows · Act: E</span>
              {proximityTarget && (
                <button
                  type="button"
                  onClick={() => sceneRef.current?.triggerInteract()}
                  className="rounded-lg bg-[#D96B27] hover:bg-[#C15B1D] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                >
                  {proximityTarget.kind === 'npc' ? 'Ask Chaiwala' : 'Search'}
                </button>
              )}
            </div>
          )}

          {/* Mystery Hunt Active Clues Panel */}
          {snapshot.mode === 'mystery_hunt' && (
            <section className="rounded-2xl border border-[#5B3D29] bg-[#1E130D] p-3.5 space-y-3">
              <div className="flex items-center gap-2.5">
                <ChaiwalaPortrait className="w-11 h-11 shrink-0" />
                <div>
                  <h2 className="font-display text-sm font-bold text-[#FCECD2] flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                    Chaiwala&apos;s Clues
                  </h2>
                  <p className="text-[11px] text-[#C8AE92]">
                    Solve a clue to unlock that ingredient for yourself, then go search!
                  </p>
                </div>
              </div>

              {activeClues.length === 0 ? (
                <p className="text-xs text-[#B69B7E] bg-[#2B1D14] rounded-xl p-3">
                  Walk up to Chaiwala at the top-right counter and press <strong>E</strong> to
                  request the next clue.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {activeClues.map((clue) => {
                    const ing = snapshot.ingredients.find((i) => i.id === clue.ingredient_id);
                    const unlocked = unlockedSet.has(clue.ingredient_id);
                    return (
                      <div
                        key={clue.id}
                        className="rounded-xl border border-[#4A3222] bg-[#2B1D14] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-amber-300">
                            {ing?.name ?? 'Mystery Ingredient'}
                          </span>
                          {unlocked ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-800 px-1.5 py-0.5 text-[10px] font-bold text-emerald-100">
                              <Unlock className="h-3 w-3" /> UNLOCKED
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-stone-700 px-1.5 py-0.5 text-[10px] font-bold text-stone-200">
                              <Lock className="h-3 w-3" /> LOCKED
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#F5E7CE] leading-relaxed">{clue.text}</p>
                        {!unlocked && !isSpectator && (
                          <div className="grid gap-1.5 pt-1">
                            {clue.choices.map((choice) => (
                              <button
                                key={choice.id}
                                type="button"
                                disabled={clueCooldownActive || snapshot.paused}
                                onClick={() =>
                                  onClueAnswer(snapshot.match_id, clue.id, choice.id)
                                }
                                className="text-left rounded-lg border border-[#5E402B] bg-[#3B271B] hover:bg-[#D96B27] hover:border-[#D96B27] disabled:opacity-50 px-2.5 py-1.5 text-xs font-medium text-white transition-colors cursor-pointer"
                              >
                                {choice.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Ingredients Checklist */}
          <section className="rounded-2xl border border-[#4A3222] bg-[#1E130D] p-3.5 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#C8AE92]">
              Ingredients ({snapshot.ingredients.length})
            </h2>
            <div className="space-y-1.5">
              {snapshot.ingredients.map((ing) => {
                const claimer = snapshot.players.find((p) => p.user.id === ing.claimed_by);
                const isUnlocked =
                  snapshot.mode === 'ingredient_hunt' || unlockedSet.has(ing.id);
                return (
                  <div
                    key={ing.id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs ${
                      ing.claimed_by
                        ? 'bg-emerald-950/60 border border-emerald-800/60 text-emerald-200'
                        : 'bg-[#2B1D14] text-[#F5E7CE]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {ing.claimed_by ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      ) : isUnlocked ? (
                        <Unlock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      ) : (
                        <Lock className="h-3.5 w-3.5 text-stone-400 shrink-0" />
                      )}
                      <span className={`truncate font-semibold ${ing.claimed_by ? 'line-through opacity-75' : ''}`}>
                        {ing.name}
                      </span>
                    </div>
                    <span className="text-[11px] shrink-0 text-[#C8AE92]">
                      {claimer
                        ? claimer.user.display_name
                        : isUnlocked
                          ? 'Hidden'
                          : 'Solve clue'}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Shared Hints */}
          <section className="rounded-2xl border border-[#4A3222] bg-[#1E130D] p-3.5 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#C8AE92] flex items-center gap-1.5">
              <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
              Shared Hints
            </h2>
            {hints.length === 0 ? (
              <p className="text-xs text-[#9E8267]">
                No hints broadcast yet. Automatic hints arrive every 25s or ask Chaiwala!
              </p>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {hints.slice(0, 4).map((h, i) => (
                  <div
                    key={`${h.ingredient_id}-${h.level}-${i}`}
                    className="rounded-lg bg-[#2B1D14] px-2.5 py-2 text-xs text-[#FCECD2]"
                  >
                    <span className="font-bold text-amber-400 mr-1">Tip:</span>
                    {h.text}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Players Status */}
          <section className="rounded-2xl border border-[#4A3222] bg-[#1E130D] p-3.5 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#C8AE92]">
              Players
            </h2>
            <div className="space-y-1">
              {snapshot.players.map((p) => (
                <div
                  key={p.user.id}
                  className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-[#2B1D14]/70"
                >
                  <span className="font-medium text-[#FCECD2] truncate">
                    {p.user.display_name}
                    {p.user.id === currentUserId ? ' (You)' : ''}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      p.status === 'SAFE'
                        ? 'bg-emerald-800 text-emerald-100'
                        : p.status === 'PROTECTED'
                          ? 'bg-sky-800 text-sky-100'
                          : 'bg-amber-700 text-amber-50'
                    }`}
                  >
                    {p.status}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
