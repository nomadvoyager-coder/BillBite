import { useEffect, useMemo, useRef, useState } from 'react';
import Phaser from 'phaser';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Hand,
  ListChecks,
  Lock,
  Map as MapIcon,
  Maximize2,
  MessageSquare,
  Minimize2,
  RotateCw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Unlock,
  Users,
  Wifi,
  WifiOff,
  X,
  ZoomIn,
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

type DrawerTab = 'clues' | 'items' | 'hints' | null;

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
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageAreaRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<CafeScene | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);

  const [proximityTarget, setProximityTarget] = useState<
    { kind: 'point'; point: SearchPoint } | { kind: 'npc' } | null
  >(null);

  const isTouchDevice = useMemo(
    () => (typeof window !== 'undefined' ? window.matchMedia('(pointer: coarse)').matches : false),
    []
  );
  const [showTouchControls, setShowTouchControls] = useState(isTouchDevice);
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );
  const [allowPortraitFallback, setAllowPortraitFallback] = useState(false);
  const [cameraMode, setCameraMode] = useState<'auto' | 'follow' | 'overview'>('auto');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [openDrawer, setOpenDrawer] = useState<DrawerTab>(null);
  const [showDevMenu, setShowDevMenu] = useState(false);
  const [seenHintsCount, setSeenHintsCount] = useState(0);
  const [newHintBanner, setNewHintBanner] = useState<HintPayload | null>(null);

  const matchIdRef = useRef(snapshot.match_id);
  matchIdRef.current = snapshot.match_id;
  const callbacksRef = useRef({ onMove, onSearch, onNpcInteract });
  callbacksRef.current = { onMove, onSearch, onNpcInteract };

  // Attempt native landscape lock on mobile browsers that support it (Android/PWA)
  useEffect(() => {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (mode: string) => Promise<void>;
    };
    if (isTouchDevice && orientation?.lock) {
      orientation.lock('landscape').catch(() => {});
    }
  }, [isTouchDevice]);

  // Track orientation & fullscreen state
  useEffect(() => {
    function updateLayout() {
      setIsPortrait(window.innerHeight > window.innerWidth);
      setIsFullscreen(Boolean(document.fullscreenElement));
    }

    updateLayout();
    window.addEventListener('resize', updateLayout);
    window.addEventListener('orientationchange', updateLayout);
    document.addEventListener('fullscreenchange', updateLayout);
    return () => {
      window.removeEventListener('resize', updateLayout);
      window.removeEventListener('orientationchange', updateLayout);
      document.removeEventListener('fullscreenchange', updateLayout);
    };
  }, []);

  // Boot Phaser once with full-viewport RESIZE scaling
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
      width: containerRef.current.clientWidth || 960,
      height: containerRef.current.clientHeight || 640,
      pixelArt: true,
      backgroundColor: '#1A100A',
      scale: {
        mode: Phaser.Scale.RESIZE,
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

  useEffect(() => {
    sceneRef.current?.applySnapshot(snapshot, currentUserId);
  }, [snapshot, currentUserId]);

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

  // Show a brief subtle bar whenever a new hint arrives
  useEffect(() => {
    if (hints.length === 0) return;
    if (openDrawer === 'hints' || (openDrawer === 'clues' && snapshot.mode === 'mystery_hunt')) {
      setSeenHintsCount(hints.length);
      return;
    }
    if (hints.length > seenHintsCount) {
      setNewHintBanner(hints[0]);
      const timer = window.setTimeout(() => setNewHintBanner(null), 4000);
      return () => window.clearTimeout(timer);
    }
  }, [hints, openDrawer, seenHintsCount, snapshot.mode]);

  const me = snapshot.players.find((p) => p.user.id === currentUserId);
  const isSpectator = me?.status === 'SAFE' || me?.status === 'PROTECTED';
  const activePlayers = snapshot.players.filter((p) => p.status === 'ACTIVE');
  const claimedCount = snapshot.ingredients.filter((i) => Boolean(i.claimed_by)).length;
  const totalIngredients = snapshot.ingredients.length;
  const unclaimedCount = totalIngredients - claimedCount;

  const unlockedSet = useMemo(
    () => new Set(privateState?.unlocked_ingredient_ids ?? []),
    [privateState]
  );
  const activeClues = privateState?.active_clues ?? [];
  const unsolvedCluesCount = activeClues.filter((c) => !unlockedSet.has(c.ingredient_id)).length;
  const unreadHintsCount = Math.max(0, hints.length - seenHintsCount);
  const isSuddenDeath = snapshot.status === 'SUDDEN_DEATH';

  function openTab(tab: Exclude<DrawerTab, null>) {
    setOpenDrawer((curr) => (curr === tab ? null : tab));
    setShowDevMenu(false);
    if (tab === 'hints') {
      setSeenHintsCount(hints.length);
      setNewHintBanner(null);
    }
    if (tab === 'clues' && snapshot.mode === 'mystery_hunt') {
      setSeenHintsCount(hints.length);
      setNewHintBanner(null);
    }
  }

  async function handleMockClaim() {
    if (!IS_MOCK_MODE) return;
    setShowDevMenu(false);
    const { mockDevControls } = await import('@/mocks/mockBackend');
    mockDevControls.simulateTeammateClaim(outingId);
  }

  async function handleMockDisconnect() {
    if (!IS_MOCK_MODE) return;
    setShowDevMenu(false);
    const { mockDevControls } = await import('@/mocks/mockBackend');
    mockDevControls.toggleTeammateDisconnect(outingId);
  }

  function toggleCameraMode() {
    const next = cameraMode === 'overview' ? 'follow' : 'overview';
    setCameraMode(next);
    sceneRef.current?.setCameraMode(next);
  }

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await (rootRef.current ?? document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore on browsers that block fullscreen (e.g. iOS Safari)
    }
  }

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 bg-[#1A100A] text-[#FFFDF9] flex flex-col overflow-hidden select-none"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        paddingLeft: 'env(safe-area-inset-left)',
        paddingRight: 'env(safe-area-inset-right)',
      }}
    >
      {/* Compact Top HUD (single row in landscape/desktop, wraps cleanly on narrow portrait) */}
      <header className="shrink-0 border-b border-[#4A3222] bg-[#1E130D] px-2.5 sm:px-4 min-h-11 py-1 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 z-30">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <span className="hidden min-[440px]:inline font-display font-bold text-sm sm:text-base text-[#FCECD2] capitalize truncate max-w-[90px] sm:max-w-none">
            {snapshot.treat}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase shrink-0 ${
              isSuddenDeath
                ? 'bg-red-600 text-white animate-pulse'
                : snapshot.status === 'COUNTDOWN'
                  ? 'bg-amber-500 text-[#1E130D]'
                  : 'bg-emerald-700 text-white'
            }`}
          >
            {snapshot.status === 'SUDDEN_DEATH' ? 'SUDDEN DEATH' : snapshot.status}
          </span>
          <div className="flex items-center gap-1 rounded bg-[#352318] px-2 py-0.5 text-xs font-semibold shrink-0">
            <Clock className="h-3 w-3 text-amber-400" />
            <span className="font-mono-num">
              {formatMs(
                snapshot.status === 'COUNTDOWN' && snapshot.remaining_ms > 5000
                  ? snapshot.remaining_ms - 90000
                  : snapshot.remaining_ms
              )}
            </span>
          </div>
          <span className="hidden md:inline text-xs text-[#E8D5BE] shrink-0">
            <strong>{activePlayers.length}</strong> active ·{' '}
            <strong className="text-amber-300">{unclaimedCount}</strong> left
          </span>
          {isSpectator && (
            <span
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase shrink-0 ${
                me?.status === 'SAFE' ? 'bg-emerald-800 text-emerald-100' : 'bg-sky-800 text-sky-100'
              }`}
            >
              <Eye className="h-3 w-3" />
              {me?.status}
            </span>
          )}
        </div>

        {/* Drawer Buttons (All Devices) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {snapshot.mode === 'mystery_hunt' && (
            <button
              type="button"
              onClick={() => openTab('clues')}
              className={`relative inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                openDrawer === 'clues'
                  ? 'border-amber-400 bg-[#D96B27] text-white'
                  : 'border-[#5B3D29] bg-[#322116] text-[#FCECD2] hover:bg-[#422B1D]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>Clues</span>
              {(unsolvedCluesCount > 0 || unreadHintsCount > 0) && (
                <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-[#1E130D]">
                  {unsolvedCluesCount || unreadHintsCount}
                </span>
              )}
            </button>
          )}

            <button
              type="button"
              onClick={() => openTab('items')}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 sm:px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                openDrawer === 'items'
                  ? 'border-amber-400 bg-[#D96B27] text-white'
                  : 'border-[#5B3D29] bg-[#322116] text-[#FCECD2] hover:bg-[#422B1D]'
              }`}
            >
              <ListChecks className="h-3.5 w-3.5 text-emerald-300" />
              <span className="hidden sm:inline">Items</span>
              <span className="font-mono-num text-[11px] text-[#E8D5BE]">
                {claimedCount}/{totalIngredients}
              </span>
            </button>

          <button
            type="button"
            onClick={() => openTab('hints')}
            className={`relative inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              openDrawer === 'hints'
                ? 'border-amber-400 bg-[#D96B27] text-white'
                : 'border-[#5B3D29] bg-[#322116] text-[#FCECD2] hover:bg-[#422B1D]'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5 text-amber-300" />
            <span className="hidden sm:inline">Hints</span>
            {unreadHintsCount > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-[#1E130D]">
                {unreadHintsCount}
              </span>
            )}
          </button>

          {!isSpectator && (
            <button
              type="button"
              onClick={toggleCameraMode}
              title={cameraMode === 'overview' ? 'Zoom in on player' : 'View full café map'}
              className="inline-flex items-center gap-1 rounded-lg border border-[#4A3222] bg-[#2B1D14] px-2 py-1 text-[11px] text-[#E8D5BE] hover:bg-[#3B281C] cursor-pointer"
            >
              {cameraMode === 'overview' ? (
                <ZoomIn className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <MapIcon className="h-3.5 w-3.5 text-amber-300" />
              )}
              <span className="hidden md:inline">
                {cameraMode === 'overview' ? 'Zoom' : 'Map'}
              </span>
            </button>
          )}

          {typeof document !== 'undefined' && document.fullscreenEnabled && (
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              className="inline-flex items-center rounded-lg border border-[#4A3222] bg-[#2B1D14] p-1 text-[#E8D5BE] hover:bg-[#3B281C] cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          {!isTouchDevice && (
            <button
              type="button"
              onClick={() => setShowTouchControls((v) => !v)}
              className="hidden sm:inline-flex rounded-lg border border-[#4A3222] bg-[#2B1D14] px-2 py-1 text-[11px] text-[#E8D5BE] hover:bg-[#3B281C] cursor-pointer"
            >
              {showTouchControls ? 'Hide Pad' : 'Pad'}
            </button>
          )}

          {IS_MOCK_MODE && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowDevMenu((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-900/60 px-2 py-1 text-[11px] font-bold text-amber-200 cursor-pointer"
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span>Sim</span>
              </button>
              {showDevMenu && (
                <div className="absolute right-0 top-9 z-50 w-52 rounded-xl border border-[#5B3D29] bg-[#24170F] p-1.5 shadow-xl space-y-1">
                  <button
                    type="button"
                    onClick={() => void handleMockClaim()}
                    className="w-full text-left rounded-lg px-2.5 py-1.5 text-xs font-semibold text-amber-100 hover:bg-[#D96B27] cursor-pointer"
                  >
                    Simulate Ally Claim
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMockDisconnect()}
                    className="w-full text-left rounded-lg px-2.5 py-1.5 text-xs font-semibold text-stone-200 hover:bg-[#3B271B] cursor-pointer"
                  >
                    Toggle Ally Disconnect (15s)
                  </button>
                </div>
              )}
            </div>
          )}

          <span title={`Socket: ${wsStatus}`} className="pl-0.5">
            {wsStatus === 'connected' ? (
              <Wifi className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-400" />
            )}
          </span>
        </div>
      </header>

      {/* Main Centered Café Stage (Zero Page Scroll) */}
      <div
        ref={stageAreaRef}
        className="flex-1 min-h-0 relative flex items-center justify-center bg-[#1A100A] overflow-hidden"
      >
        {/* Subtle New Hint / Private Feedback Top Pill */}
        {(newHintBanner || feedbackToast) && (
          <button
            type="button"
            onClick={() => {
              if (newHintBanner) {
                openTab(snapshot.mode === 'mystery_hunt' ? 'clues' : 'hints');
              }
            }}
            className={`absolute top-2 left-1/2 -translate-x-1/2 z-20 max-w-[92%] sm:max-w-lg truncate rounded-full px-3.5 py-1 text-[11px] font-semibold shadow-md border transition-all ${
              feedbackToast?.tone === 'success'
                ? 'bg-emerald-900/90 border-emerald-400 text-emerald-50 pointer-events-none'
                : feedbackToast?.tone === 'warn'
                  ? 'bg-amber-900/90 border-amber-400 text-amber-50 pointer-events-none'
                  : 'bg-[#2B1D14]/90 border-amber-400/70 text-[#FCECD2] cursor-pointer hover:bg-[#3D291C]'
            }`}
          >
            {feedbackToast
              ? feedbackToast.text
              : `New hint arrived: ${newHintBanner?.text} (Tap to view)`}
          </button>
        )}

        {/* Full-Viewport Edge-to-Edge Café Canvas */}
        <div className="relative w-full h-full overflow-hidden">
          <div
            ref={containerRef}
            className="w-full h-full [&>canvas]:block"
          />

          {/* Countdown Overlay */}
          {snapshot.status === 'COUNTDOWN' && (
            <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center text-center p-4 pointer-events-none">
              <p className="text-xs sm:text-sm uppercase tracking-widest text-amber-200 font-semibold">
                Get Ready — Find 1 Ingredient
              </p>
              <div className="mt-1 font-display text-6xl sm:text-7xl font-bold text-white drop-shadow-lg">
                {snapshot.remaining_ms > 5000
                  ? Math.max(1, Math.ceil((snapshot.remaining_ms - 90000) / 1000))
                  : Math.max(1, Math.ceil(snapshot.remaining_ms / 1000))}
              </div>
            </div>
          )}

          {/* Paused / Disconnect Grace Overlay */}
          {(snapshot.paused || snapshot.reconnect_deadlines.length > 0) && (
            <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4 z-30">
              <div className="max-w-sm w-full rounded-2xl border border-amber-400/50 bg-[#2B1D14] p-5 text-center space-y-3 shadow-xl">
                <AlertTriangle className="h-8 w-8 mx-auto text-amber-400" />
                <h3 className="font-display text-lg font-bold text-white">Match Paused</h3>
                <p className="text-xs text-[#E8D5BE]">
                  Waiting for disconnected active player(s) to reconnect:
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
        </div>

        {/* Own WebSocket Reconnecting Pill */}
        {wsStatus === 'reconnecting' && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 rounded-full bg-amber-600 px-3.5 py-1 text-xs font-bold text-white shadow-lg">
            Reconnecting...
          </div>
        )}

        {/* Low-Opacity Touch Joystick & Interact Button placed at outer stage corners */}
        {showTouchControls && !isSpectator && (
          <>
            <div className="absolute left-2.5 bottom-2.5 z-20">
              <TouchJoystick
                disabled={snapshot.paused || snapshot.status === 'COUNTDOWN'}
                onVectorChange={(dx, dy) => sceneRef.current?.setJoystickVector(dx, dy)}
              />
            </div>

            <button
              type="button"
              disabled={!proximityTarget || snapshot.paused}
              onClick={() => sceneRef.current?.triggerInteract()}
              className={`absolute right-2.5 bottom-2.5 z-20 h-16 w-16 rounded-full border text-white font-bold text-[11px] flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer active:scale-95 ${
                proximityTarget && !snapshot.paused
                  ? 'bg-[#D96B27]/85 border-[#FFFDF9] opacity-85 shadow-lg'
                  : 'bg-[#2B1D14]/35 border-[#FCECD2]/40 opacity-35'
              }`}
            >
              <Hand className="h-4 w-4" />
              <span>{proximityTarget?.kind === 'npc' ? 'Ask' : 'Search'}</span>
            </button>
          </>
        )}

        {/* Mobile Portrait Orientation Prompt (dismissible fallback for locked iPhones) */}
        {isTouchDevice && isPortrait && !allowPortraitFallback && (
          <div className="absolute inset-0 z-40 bg-[#1A100A]/95 backdrop-blur-xs flex flex-col items-center justify-center text-center p-6 space-y-4">
            <RotateCw
              className="h-12 w-12 text-amber-400 animate-spin"
              style={{ animationDuration: '4s' }}
            />
            <div className="space-y-1.5 max-w-xs">
              <h2 className="font-display text-xl font-bold text-[#FCECD2]">
                Rotate to Landscape
              </h2>
              <p className="text-xs text-[#C8AE92]">
                Turn your phone sideways for the full café view with controls tucked neatly on the
                sides.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAllowPortraitFallback(true)}
              className="rounded-xl border border-[#5B3D29] bg-[#2B1D14] px-4 py-2 text-xs font-semibold text-[#FCECD2] hover:bg-[#3B271B] cursor-pointer"
            >
              Continue in Portrait anyway
            </button>
          </div>
        )}
      </div>

      {/* Button-Triggered Floating Drawer Modal (All Devices) */}
      {openDrawer && (
        <div
          onClick={() => setOpenDrawer(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[84dvh] flex flex-col rounded-2xl border border-[#5B3D29] bg-[#1E130D] text-[#FFFDF9] shadow-2xl overflow-hidden"
          >
            {/* Modal Header + Tabs */}
            <div className="flex items-center justify-between gap-2 border-b border-[#4A3222] px-3.5 py-2.5 bg-[#261810]">
              <div className="flex items-center gap-1.5">
                {snapshot.mode === 'mystery_hunt' && (
                  <button
                    type="button"
                    onClick={() => openTab('clues')}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                      openDrawer === 'clues'
                        ? 'bg-[#D96B27] text-white'
                        : 'text-[#DFC8AD] hover:bg-[#3B271B]'
                    }`}
                  >
                    Clues
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openTab('items')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    openDrawer === 'items'
                      ? 'bg-[#D96B27] text-white'
                      : 'text-[#DFC8AD] hover:bg-[#3B271B]'
                  }`}
                >
                  Items ({claimedCount}/{totalIngredients})
                </button>
                <button
                  type="button"
                  onClick={() => openTab('hints')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    openDrawer === 'hints'
                      ? 'bg-[#D96B27] text-white'
                      : 'text-[#DFC8AD] hover:bg-[#3B271B]'
                  }`}
                >
                  Hints & Players
                </button>
              </div>

              <button
                type="button"
                onClick={() => setOpenDrawer(null)}
                aria-label="Close panel"
                className="rounded-lg p-1 text-[#C8AE92] hover:bg-[#3B271B] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-4 overflow-y-auto space-y-3">
              {openDrawer === 'clues' && snapshot.mode === 'mystery_hunt' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <ChaiwalaPortrait className="w-10 h-10 shrink-0" />
                    <p className="text-xs text-[#C8AE92]">
                      Solve a clue to unlock that ingredient for yourself, then go search!
                    </p>
                  </div>

                  {activeClues.length === 0 ? (
                    <p className="text-xs text-[#B69B7E] bg-[#2B1D14] rounded-xl p-3">
                      Walk up to Chaiwala at the top-right counter and press{' '}
                      <strong>{isTouchDevice ? 'Ask' : 'E'}</strong> to request a clue.
                    </p>
                  ) : (
                    activeClues.map((clue) => {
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
                                  className="text-left rounded-lg border border-[#5E402B] bg-[#3B271B] hover:bg-[#D96B27] hover:border-[#D96B27] disabled:opacity-50 px-3 py-2 text-xs font-medium text-white transition-colors cursor-pointer"
                                >
                                  {choice.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {openDrawer === 'items' && (
                <div className="space-y-2">
                  {snapshot.ingredients.map((ing) => {
                    const claimer = snapshot.players.find((p) => p.user.id === ing.claimed_by);
                    const isUnlocked =
                      snapshot.mode === 'ingredient_hunt' || unlockedSet.has(ing.id);
                    return (
                      <div
                        key={ing.id}
                        className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs ${
                          ing.claimed_by
                            ? 'bg-emerald-950/60 border border-emerald-800/60 text-emerald-200'
                            : 'bg-[#2B1D14] text-[#F5E7CE]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {ing.claimed_by ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                          ) : isUnlocked ? (
                            <Unlock className="h-4 w-4 text-amber-400 shrink-0" />
                          ) : (
                            <Lock className="h-4 w-4 text-stone-400 shrink-0" />
                          )}
                          <span
                            className={`truncate font-semibold ${
                              ing.claimed_by ? 'line-through opacity-75' : ''
                            }`}
                          >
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
              )}

              {openDrawer === 'hints' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#C8AE92] flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
                      Shared Hints
                    </h3>
                    {hints.length === 0 ? (
                      <p className="text-xs text-[#9E8267] bg-[#2B1D14] rounded-xl p-3">
                        No hints broadcast yet. Automatic hints arrive every 25s or ask Chaiwala!
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {hints.slice(0, 6).map((h, i) => (
                          <div
                            key={`${h.ingredient_id}-${h.level}-${i}`}
                            className="rounded-xl bg-[#2B1D14] px-3 py-2 text-xs text-[#FCECD2]"
                          >
                            <span className="font-bold text-amber-400 mr-1">Tip:</span>
                            {h.text}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#C8AE92] flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-amber-400" />
                      Players ({activePlayers.length} active)
                    </h3>
                    <div className="space-y-1">
                      {snapshot.players.map((p) => (
                        <div
                          key={p.user.id}
                          className="flex items-center justify-between text-xs py-2 px-3 rounded-xl bg-[#2B1D14]"
                        >
                          <span className="font-medium text-[#FCECD2] truncate">
                            {p.user.display_name}
                            {p.user.id === currentUserId ? ' (You)' : ''}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                              p.status === 'SAFE'
                                ? 'bg-emerald-800 text-emerald-100'
                                : p.status === 'PROTECTED'
                                  ? 'bg-sky-800 text-sky-100'
                                  : 'bg-amber-700 text-amber-50'
                            }`}
                          >
                            {p.status === 'PROTECTED' && <Shield className="h-3 w-3" />}
                            {p.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {!isSpectator && (
            <button
              type="button"
              onClick={toggleCameraMode}
              title={cameraMode === 'overview' ? 'Zoom in on player' : 'View full café map'}
              className="inline-flex items-center gap-1 rounded-lg border border-[#4A3222] bg-[#2B1D14] px-2 py-1 text-[11px] text-[#E8D5BE] hover:bg-[#3B281C] cursor-pointer"
            >
              {cameraMode === 'overview' ? (
                <ZoomIn className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <MapIcon className="h-3.5 w-3.5 text-amber-300" />
              )}
              <span className="hidden md:inline">
                {cameraMode === 'overview' ? 'Zoom' : 'Map'}
              </span>
            </button>
          )}

          {typeof document !== 'undefined' && document.fullscreenEnabled && (
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              className="inline-flex items-center rounded-lg border border-[#4A3222] bg-[#2B1D14] p-1 text-[#E8D5BE] hover:bg-[#3B281C] cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          {!isTouchDevice && (
                    <p className="text-[11px] text-[#9E8267] pt-1 border-t border-[#3B271B]">
                      Desktop controls: <strong>WASD</strong> / <strong>Arrow keys</strong> to move ·{' '}
                      <strong>E</strong> to search or talk to Chaiwala.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
