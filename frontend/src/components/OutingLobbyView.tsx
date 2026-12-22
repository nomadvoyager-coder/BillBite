import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Circle,
  Loader2,
  Pencil,
  Play,
  RotateCcw,
  Shield,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { api, ApiError } from '@/api/client';
import { IS_MOCK_MODE } from '@/config/env';
import {
  TREAT_PRESETS,
  type GameMode,
  type Group,
  type MatchStatus,
  type Outing,
} from '@/types/contract';
import type { WsConnectionStatus } from '@/ws/socket';

interface OutingLobbyViewProps {
  outing: Outing;
  group: Group | null;
  currentUserId: string;
  onlineUserIds: string[];
  matchStatus: MatchStatus;
  wsStatus: WsConnectionStatus;
  cancelReason: string | null;
  onApprove: (approved: boolean) => void;
  onReady: (ready: boolean) => void;
  onStart: () => void;
  onRetry: () => void;
  onCancelOuting: () => void;
  onOutingUpdated: (outing: Outing) => void;
}

const CANCELLATION_LABELS: Record<string, string> = {
  reconnect_timeout: 'Match canceled because a disconnected player did not return within 15s.',
  sudden_death_timeout: 'Sudden death time ran out before N−1 ingredients were claimed.',
  server_restart: 'Match canceled due to a server restart.',
  preparation_failed: 'Could not prepare the challenge.',
  host_abandoned: 'Host canceled the outing.',
};

export function OutingLobbyView({
  outing,
  group,
  currentUserId,
  onlineUserIds,
  matchStatus,
  wsStatus,
  cancelReason,
  onApprove,
  onReady,
  onStart,
  onRetry,
  onCancelOuting,
  onOutingUpdated,
}: OutingLobbyViewProps) {
  const isHost = outing.host_id === currentUserId;
  const meParticipant = outing.participants.find((p) => p.user.id === currentUserId);
  const onlineSet = new Set(onlineUserIds);
  const eligibleCount = outing.participants.filter((p) => !p.exempt).length;
  const allOnline = outing.participants.every((p) => onlineSet.has(p.user.id));
  const allApprovedAndReady = outing.participants.every((p) => p.approved && p.ready);
  const canStart =
    isHost &&
    outing.status === 'lobby' &&
    matchStatus === 'LOBBY' &&
    eligibleCount >= 2 &&
    outing.participants.length <= 6 &&
    allOnline &&
    allApprovedAndReady;

  // Edit config modal
  const [editing, setEditing] = useState(false);
  const [editTreat, setEditTreat] = useState(outing.treat);
  const [editMode, setEditMode] = useState<GameMode>(outing.mode);
  const [editParticipants, setEditParticipants] = useState<string[]>(
    outing.participants.map((p) => p.user.id)
  );
  const [editExempt, setEditExempt] = useState<string[]>(
    outing.participants.filter((p) => p.exempt).map((p) => p.user.id)
  );
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  function openEditModal() {
    setEditTreat(outing.treat);
    setEditMode(outing.mode);
    setEditParticipants(outing.participants.map((p) => p.user.id));
    setEditExempt(outing.participants.filter((p) => p.exempt).map((p) => p.user.id));
    setEditError(null);
    setEditing(true);
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    setEditError(null);
    const trimmed = editTreat.trim();
    if (!trimmed || trimmed.length > 60) {
      setEditError('Treat must be 1–60 characters.');
      return;
    }
    const eligible = editParticipants.filter((id) => !editExempt.includes(id)).length;
    if (eligible < 2 || editParticipants.length > 6) {
      setEditError('Need 2–6 attendees and at least 2 non-exempt players.');
      return;
    }
    setSavingEdit(true);
    try {
      const updated = await api.updateOuting(outing.id, {
        treat: trimmed,
        mode: editMode,
        participant_ids: editParticipants,
        exempt_ids: editExempt,
      });
      onOutingUpdated(updated);
      setEditing(false);
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Failed to update configuration.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleMockTeammatesReady() {
    if (!IS_MOCK_MODE) return;
    const { mockDevControls } = await import('@/mocks/mockBackend');
    mockDevControls.approveAndReadyAllTeammates(outing.id);
  }

  if (matchStatus === 'PREPARING') {
    return (
      <div className="mx-auto max-w-xl my-12 rounded-2xl border border-[#E5D3B8] bg-[#FFFDF9] p-8 text-center space-y-4 shadow-sm">
        <Loader2 className="h-10 w-10 mx-auto text-[#D96B27] animate-spin" />
        <h2 className="text-2xl font-bold text-[#2B1D14]">Preparing Café Challenge...</h2>
        <p className="text-sm text-[#7D5E47]">
          Chaiwala is hiding {eligibleCount - 1} ingredients for{' '}
          <span className="font-semibold capitalize">{outing.treat}</span>. Get ready to sprint!
        </p>
      </div>
    );
  }

  if (outing.status === 'canceled') {
    return (
      <div className="mx-auto max-w-xl my-10 rounded-2xl border border-[#E5D3B8] bg-[#FFFDF9] p-7 text-center space-y-4">
        <AlertTriangle className="h-10 w-10 mx-auto text-amber-600" />
        <h2 className="text-2xl font-bold text-[#2B1D14]">Outing Canceled</h2>
        <p className="text-sm text-[#7D5E47]">
          {cancelReason ? CANCELLATION_LABELS[cancelReason] ?? cancelReason : 'This outing was closed with no payer assigned.'}
        </p>
        <Link
          to={`/groups/${outing.group_id}`}
          className="inline-flex items-center gap-2 rounded-xl bg-[#D96B27] hover:bg-[#C15B1D] text-white font-semibold px-5 py-2.5 text-sm"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Group
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link
          to={`/groups/${outing.group_id}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#7D5E47] hover:text-[#2B1D14]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Group
        </Link>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-[#DEC9AC] bg-white px-3 py-1 text-xs font-semibold">
          {wsStatus === 'connected' ? (
            <>
              <Wifi className="h-3.5 w-3.5 text-emerald-600" />
              <span className="text-emerald-800">Live Lobby Connected</span>
            </>
          ) : (
            <>
              <WifiOff className="h-3.5 w-3.5 text-amber-600" />
              <span className="text-amber-800 capitalize">{wsStatus}</span>
            </>
          )}
        </div>
      </div>

      {matchStatus === 'CANCELED' && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-semibold text-sm text-amber-950">Previous Round Canceled</h3>
              <p className="text-xs text-amber-900">
                {cancelReason
                  ? CANCELLATION_LABELS[cancelReason] ?? cancelReason
                  : 'No payer was assigned. Host can retry with a fresh challenge.'}
              </p>
            </div>
          </div>
          {isHost && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold px-4 py-2 shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry Round
            </button>
          )}
        </div>
      )}

      {/* Outing Summary Card */}
      <section className="rounded-2xl border border-[#E5D3B8] bg-[#FFFDF9] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="rounded-full bg-[#2B1D14] px-2.5 py-0.5 text-[11px] font-bold uppercase text-white">
                Config v{outing.config_version}
              </span>
              <span className="rounded-full bg-[#F3E9DA] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B4230]">
                {outing.mode === 'mystery_hunt' ? 'Mystery Hunt' : 'Ingredient Hunt'}
              </span>
            </div>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-[#2B1D14] capitalize">
              Treat: {outing.treat}
            </h1>
            <p className="text-sm text-[#7D5E47]">
              {eligibleCount} eligible players · {eligibleCount - 1} ingredients to claim · 1 payer
            </p>
          </div>

          {isHost && outing.status === 'lobby' && matchStatus === 'LOBBY' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openEditModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DEC9AC] bg-white hover:bg-[#FAF1E4] px-3.5 py-2 text-xs font-semibold text-[#4A3222] cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Setup
              </button>
              <button
                type="button"
                onClick={onCancelOuting}
                className="rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 px-3.5 py-2 text-xs font-semibold text-red-800 cursor-pointer"
              >
                Abandon
              </button>
            </div>
          )}
        </div>

        {/* Participant checklist */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#7D5E47]">
              Unanimous Approval & Ready Check
            </h2>
            {IS_MOCK_MODE && (
              <button
                type="button"
                onClick={() => void handleMockTeammatesReady()}
                className="rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900 cursor-pointer"
              >
                [Dev] Simulate Allies Approve & Ready
              </button>
            )}
          </div>

          <div className="divide-y divide-[#F2E7D6] rounded-xl border border-[#EFE3D0] bg-[#FAF5EC]">
            {outing.participants.map((p) => {
              const online = onlineSet.has(p.user.id);
              return (
                <div
                  key={p.user.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        online ? 'bg-emerald-500' : 'bg-stone-300'
                      }`}
                      title={online ? 'Online' : 'Offline'}
                    />
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-[#2B1D14]">
                          {p.user.display_name}
                        </span>
                        {p.user.id === outing.host_id && (
                          <span className="rounded bg-[#2B1D14] px-1.5 py-0.5 text-[10px] font-bold text-white">
                            HOST
                          </span>
                        )}
                        {p.exempt && (
                          <span className="inline-flex items-center gap-1 rounded bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                            <Shield className="h-3 w-3" /> EXEMPT (SPECTATOR)
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#7D5E47]">
                        @{p.user.username} · {online ? 'Connected' : 'Waiting to join'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                        p.approved
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-white border border-[#DEC9AC] text-[#7D5E47]'
                      }`}
                    >
                      {p.approved ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <Circle className="h-3.5 w-3.5" />
                      )}
                      {p.approved ? 'Approved' : 'Needs Approval'}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                        p.ready
                          ? 'bg-[#D96B27] text-white'
                          : 'bg-white border border-[#DEC9AC] text-[#7D5E47]'
                      }`}
                    >
                      {p.ready ? 'READY' : 'Not Ready'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Current User Actions */}
        {meParticipant && matchStatus === 'LOBBY' && (
          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t border-[#EFE3D0]">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onApprove(!meParticipant.approved)}
                className={`rounded-xl px-4 py-2.5 text-sm font-semibold border transition-colors cursor-pointer ${
                  meParticipant.approved
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                    : 'border-[#D96B27] bg-white text-[#B8541A] hover:bg-[#FFF5E8]'
                }`}
              >
                {meParticipant.approved ? 'Approved Setup ✓' : 'Approve Setup & Exemptions'}
              </button>

              <button
                type="button"
                disabled={!meParticipant.approved}
                onClick={() => onReady(!meParticipant.ready)}
                className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  meParticipant.ready
                    ? 'bg-[#2B1D14] text-white hover:bg-[#432F22]'
                    : 'bg-[#F3E9DA] text-[#4A3222] hover:bg-[#EADBC5]'
                }`}
              >
                {meParticipant.ready ? 'Ready ✓' : 'Mark Ready'}
              </button>
            </div>

            {isHost && (
              <button
                type="button"
                disabled={!canStart}
                onClick={onStart}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D96B27] hover:bg-[#C15B1D] disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold px-6 py-2.5 text-sm shadow-xs transition-colors cursor-pointer"
              >
                <Play className="h-4 w-4" />
                Start Café Match
              </button>
            )}
          </div>
        )}
      </section>

      {/* Host Edit Config Modal */}
      {editing && group && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#E5D3B8] bg-[#FFFDF9] p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-[#2B1D14]">
                Edit Outing Setup
              </h3>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-lg p-1 text-[#7D5E47] hover:bg-[#FAF1E4] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-[#7D5E47]">
              Saving edits resets everyone&apos;s approval and ready status and increments the
              configuration version.
            </p>

            {editError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#4A3222] mb-1">Treat</label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {TREAT_PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setEditTreat(p)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize border cursor-pointer ${
                        editTreat === p
                          ? 'bg-[#D96B27] border-[#D96B27] text-white'
                          : 'bg-white border-[#DEC9AC] text-[#4A3222]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={editTreat}
                  onChange={(e) => setEditTreat(e.target.value)}
                  maxLength={60}
                  className="w-full rounded-xl border border-[#DEC9AC] bg-white px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#4A3222] mb-1">Mode</label>
                <select
                  value={editMode}
                  onChange={(e) => setEditMode(e.target.value as GameMode)}
                  className="w-full rounded-xl border border-[#DEC9AC] bg-white px-3 py-2 text-sm"
                >
                  <option value="ingredient_hunt">Ingredient Hunt</option>
                  <option value="mystery_hunt">Mystery Hunt</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-[#4A3222]">
                  Attendees & Exemptions
                </label>
                {group.members.map((m) => {
                  const isHostMember = m.id === outing.host_id;
                  const attending = editParticipants.includes(m.id);
                  const exempt = editExempt.includes(m.id);
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-lg bg-[#FAF5EC] px-3 py-2"
                    >
                      <label className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={attending}
                          disabled={isHostMember}
                          onChange={() => {
                            if (attending) {
                              setEditParticipants((prev) => prev.filter((id) => id !== m.id));
                              setEditExempt((prev) => prev.filter((id) => id !== m.id));
                            } else if (editParticipants.length < 6) {
                              setEditParticipants((prev) => [...prev, m.id]);
                            }
                          }}
                        />
                        <span>{m.display_name}</span>
                      </label>
                      {attending && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditExempt((prev) =>
                              prev.includes(m.id)
                                ? prev.filter((id) => id !== m.id)
                                : [...prev, m.id]
                            )
                          }
                          className={`rounded-md px-2 py-1 text-xs font-semibold cursor-pointer ${
                            exempt
                              ? 'bg-sky-100 text-sky-900'
                              : 'bg-white border border-[#DEC9AC] text-[#5B4230]'
                          }`}
                        >
                          {exempt ? 'Exempt' : 'Eligible'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="rounded-xl border border-[#DEC9AC] px-4 py-2 text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-xl bg-[#D96B27] hover:bg-[#C15B1D] text-white px-4 py-2 text-sm font-semibold cursor-pointer"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
