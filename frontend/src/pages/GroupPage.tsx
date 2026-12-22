import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  IndianRupee,
  Play,
  Receipt,
  Shield,
  Sparkles,
} from 'lucide-react';
import { api, ApiError } from '@/api/client';
import { AppHeader } from '@/components/AppHeader';
import { useAuth } from '@/state/AuthContext';
import {
  TREAT_PRESETS,
  type GameMode,
  type Group,
  type Outing,
  type Payment,
} from '@/types/contract';

export function GroupPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [group, setGroup] = useState<Group | null>(null);
  const [outings, setOutings] = useState<Outing[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Outing builder state
  const [treat, setTreat] = useState<string>('chai');
  const [customTreat, setCustomTreat] = useState('');
  const [useCustomTreat, setUseCustomTreat] = useState(false);
  const [mode, setMode] = useState<GameMode>('ingredient_hunt');
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [exemptIds, setExemptIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadGroupData = useCallback(async () => {
    if (!groupId) return;
    setError(null);
    try {
      const [grp, outs, pays] = await Promise.all([
        api.getGroup(groupId),
        api.getGroupOutings(groupId),
        api.getGroupPayments(groupId),
      ]);
      setGroup(grp);
      setOutings(outs);
      setPayments(pays);
      setParticipantIds((prev) =>
        prev.length > 0 ? prev : grp.members.slice(0, 6).map((m) => m.id)
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load group.');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    void loadGroupData();
  }, [loadGroupData]);

  const unresolvedOuting = outings.find(
    (o) =>
      o.status === 'lobby' ||
      o.status === 'playing' ||
      o.status === 'awaiting_payment'
  );

  function toggleParticipant(memberId: string) {
    if (memberId === user?.id) return; // Host must attend
    setParticipantIds((prev) => {
      if (prev.includes(memberId)) {
        setExemptIds((ex) => ex.filter((id) => id !== memberId));
        return prev.filter((id) => id !== memberId);
      }
      if (prev.length >= 6) return prev;
      return [...prev, memberId];
    });
  }

  function toggleExempt(memberId: string) {
    if (!participantIds.includes(memberId)) return;
    setExemptIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  }

  const eligibleCount = participantIds.filter((id) => !exemptIds.includes(id)).length;
  const resolvedTreat = useCustomTreat ? customTreat.trim() : treat;

  async function handleCreateOuting(e: FormEvent) {
    e.preventDefault();
    if (!groupId) return;
    setFormError(null);

    if (!resolvedTreat || resolvedTreat.length > 60) {
      setFormError('Treat must be 1–60 characters.');
      return;
    }
    if (participantIds.length < 2 || participantIds.length > 6) {
      setFormError('Select 2 to 6 attendees.');
      return;
    }
    if (eligibleCount < 2) {
      setFormError('At least 2 non-exempt eligible players are required.');
      return;
    }

    setSubmitting(true);
    try {
      const outing = await api.createOuting(groupId, {
        treat: resolvedTreat,
        mode,
        participant_ids: participantIds,
        exempt_ids: exemptIds,
      });
      navigate(`/outings/${outing.id}`);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not create outing.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader />

      <main className="mx-auto w-full max-w-6xl px-4 py-6 space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#7D5E47] hover:text-[#2B1D14]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </Link>

        {loading ? (
          <div className="rounded-2xl border border-[#E5D3B8] bg-white p-8 text-center text-sm text-[#7D5E47]">
            Loading group...
          </div>
        ) : error || !group ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
            {error ?? 'Group not found.'}
          </div>
        ) : (
          <>
            <section className="rounded-2xl border border-[#E5D3B8] bg-[#FFFDF9] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-[#2B1D14]">
                  {group.name || group.members.map((m) => m.display_name).join(' · ')}
                </h1>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {group.members.map((m) => (
                    <span
                      key={m.id}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#F3E9DA] px-3 py-1 text-xs font-semibold text-[#4A3222]"
                    >
                      {m.display_name}
                      <span className="text-[#8A6D57]">@{m.username}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#E5D3B8] bg-[#FAF5EC] px-4 py-3 text-sm shrink-0">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#7D5E47]">
                  Previous Payer
                </div>
                <div className="mt-0.5 font-semibold text-[#2B1D14]">
                  {group.previous_payer ? group.previous_payer.display_name : 'No payments yet'}
                </div>
                <div className="text-[11px] text-[#7D5E47]">
                  Not auto-exempt; use manual exemptions below if needed.
                </div>
              </div>
            </section>

            <div className="grid gap-6 lg:grid-cols-12 items-start">
              {/* Left: Create or Resume Outing */}
              <section className="lg:col-span-7 space-y-4">
                {unresolvedOuting ? (
                  <div className="rounded-2xl border-2 border-[#D96B27] bg-[#FFF8EE] p-6 space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="rounded-full bg-[#D96B27] px-3 py-1 text-xs font-bold uppercase text-white">
                        Active Outing · {unresolvedOuting.status.replace('_', ' ')}
                      </span>
                      <span className="text-xs font-medium text-[#7D5E47]">
                        Config v{unresolvedOuting.config_version}
                      </span>
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-[#2B1D14] capitalize">
                        {unresolvedOuting.treat}
                      </h2>
                      <p className="text-sm text-[#6E503B]">
                        Mode:{' '}
                        <strong>
                          {unresolvedOuting.mode === 'mystery_hunt'
                            ? 'Mystery Hunt (Chaiwala Clues)'
                            : 'Ingredient Hunt'}
                        </strong>{' '}
                        · {unresolvedOuting.participants.length} attendees
                      </p>
                    </div>
                    <p className="text-xs text-[#7D5E47]">
                      One unresolved outing is allowed per group at a time. Open it to continue or
                      settle the bill.
                    </p>
                    <Link
                      to={`/outings/${unresolvedOuting.id}`}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#D96B27] hover:bg-[#C15B1D] text-white font-semibold px-5 py-2.5 text-sm transition-colors"
                    >
                      Open Outing <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                ) : (
                  <form
                    onSubmit={handleCreateOuting}
                    className="rounded-2xl border border-[#E5D3B8] bg-[#FFFDF9] p-5 sm:p-6 space-y-5"
                  >
                    <div>
                      <h2 className="text-xl font-bold text-[#2B1D14]">Start New Outing</h2>
                      <p className="text-sm text-[#7D5E47]">
                        Pick a treat, choose the hunt mode, and confirm who is playing.
                      </p>
                    </div>

                    {formError && (
                      <div
                        role="alert"
                        className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
                      >
                        {formError}
                      </div>
                    )}

                    {/* Treat presets + custom */}
                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-[#4A3222]">Treat</label>
                      <div className="flex flex-wrap gap-2">
                        {TREAT_PRESETS.map((preset) => {
                          const selected = !useCustomTreat && treat === preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => {
                                setUseCustomTreat(false);
                                setTreat(preset);
                              }}
                              className={`rounded-xl px-3.5 py-1.5 text-sm font-semibold capitalize border transition-colors cursor-pointer ${
                                selected
                                  ? 'border-[#D96B27] bg-[#D96B27] text-white'
                                  : 'border-[#DEC9AC] bg-white text-[#4A3222] hover:bg-[#FAF1E4]'
                              }`}
                            >
                              {preset}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => setUseCustomTreat(true)}
                          className={`rounded-xl px-3.5 py-1.5 text-sm font-semibold border transition-colors cursor-pointer ${
                            useCustomTreat
                              ? 'border-[#D96B27] bg-[#D96B27] text-white'
                              : 'border-[#DEC9AC] bg-white text-[#4A3222] hover:bg-[#FAF1E4]'
                          }`}
                        >
                          Custom...
                        </button>
                      </div>
                      {useCustomTreat && (
                        <input
                          type="text"
                          value={customTreat}
                          onChange={(e) => setCustomTreat(e.target.value)}
                          maxLength={60}
                          placeholder="e.g. Cold Coffee & Brownie (max 60 chars)"
                          className="mt-2 w-full rounded-xl border border-[#DEC9AC] bg-white px-3.5 py-2 text-sm focus:border-[#D96B27] focus:outline-none"
                        />
                      )}
                    </div>

                    {/* Game Mode */}
                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-[#4A3222]">
                        Game Mode
                      </label>
                      <div className="grid sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setMode('ingredient_hunt')}
                          className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                            mode === 'ingredient_hunt'
                              ? 'border-[#D96B27] bg-[#FFF5E8] ring-2 ring-[#D96B27]/20'
                              : 'border-[#DEC9AC] bg-white hover:bg-[#FAF5EC]'
                          }`}
                        >
                          <div className="flex items-center gap-2 font-semibold text-sm text-[#2B1D14]">
                            <Compass className="h-4 w-4 text-[#D96B27]" />
                            Ingredient Hunt
                          </div>
                          <p className="mt-1 text-xs text-[#7D5E47]">
                            Search café furniture directly. Claim 1 ingredient to become Safe.
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => setMode('mystery_hunt')}
                          className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                            mode === 'mystery_hunt'
                              ? 'border-[#D96B27] bg-[#FFF5E8] ring-2 ring-[#D96B27]/20'
                              : 'border-[#DEC9AC] bg-white hover:bg-[#FAF5EC]'
                          }`}
                        >
                          <div className="flex items-center gap-2 font-semibold text-sm text-[#2B1D14]">
                            <Sparkles className="h-4 w-4 text-[#D96B27]" />
                            Mystery Hunt
                          </div>
                          <p className="mt-1 text-xs text-[#7D5E47]">
                            Solve Chaiwala&apos;s object clues to unlock ingredients for yourself,
                            then race to claim them.
                          </p>
                        </button>
                      </div>
                    </div>

                    {/* Attendees & Exemptions */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-sm font-semibold text-[#4A3222]">
                          Attendees & Manual Exemptions
                        </label>
                        <span className="text-xs font-medium text-[#7D5E47]">
                          {eligibleCount} eligible · {exemptIds.length} exempt
                        </span>
                      </div>
                      <div className="space-y-2">
                        {group.members.map((member) => {
                          const isHost = member.id === user?.id;
                          const attending = participantIds.includes(member.id);
                          const isExempt = exemptIds.includes(member.id);
                          return (
                            <div
                              key={member.id}
                              className="flex items-center justify-between gap-3 rounded-xl border border-[#EFE3D0] bg-[#FAF5EC] px-3.5 py-2.5"
                            >
                              <label className="flex items-center gap-2.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={attending}
                                  disabled={isHost}
                                  onChange={() => toggleParticipant(member.id)}
                                  className="h-4 w-4 accent-[#D96B27]"
                                />
                                <div>
                                  <span className="text-sm font-semibold text-[#2B1D14]">
                                    {member.display_name}
                                  </span>
                                  {isHost && (
                                    <span className="ml-2 rounded bg-[#2B1D14] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                      HOST
                                    </span>
                                  )}
                                  <div className="text-xs text-[#7D5E47]">@{member.username}</div>
                                </div>
                              </label>

                              {attending && (
                                <button
                                  type="button"
                                  onClick={() => toggleExempt(member.id)}
                                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold border transition-colors cursor-pointer ${
                                    isExempt
                                      ? 'border-sky-300 bg-sky-100 text-sky-900'
                                      : 'border-[#DEC9AC] bg-white text-[#6E503B] hover:bg-[#FAF1E4]'
                                  }`}
                                >
                                  <Shield className="h-3.5 w-3.5" />
                                  {isExempt ? 'Exempt (Spectator)' : 'Eligible'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <p className="text-xs text-[#7D5E47]">
                        All attendees (including exempt members) must approve the configuration in the
                        lobby before starting.
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || eligibleCount < 2}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D96B27] hover:bg-[#C15B1D] disabled:opacity-50 text-white font-semibold py-2.5 px-5 text-sm transition-colors cursor-pointer"
                    >
                      <Play className="h-4 w-4" />
                      {submitting ? 'Creating Outing Lobby...' : 'Create Outing Lobby'}
                    </button>
                  </form>
                )}
              </section>

              {/* Right: Payment & Outing History */}
              <section className="lg:col-span-5 space-y-4">
                <div className="rounded-2xl border border-[#E5D3B8] bg-[#FFFDF9] p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <Receipt className="h-5 w-5 text-[#D96B27]" />
                    <h2 className="text-lg font-bold text-[#2B1D14]">Payment History</h2>
                  </div>
                  {payments.length === 0 ? (
                    <p className="text-sm text-[#7D5E47]">No confirmed payments recorded yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {payments.map((pay) => (
                        <div
                          key={pay.id}
                          className="rounded-xl border border-[#EFE3D0] bg-[#FAF5EC] p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-sm text-[#2B1D14]">
                              {pay.payer.display_name} paid
                            </span>
                            <span className="inline-flex items-center font-mono-num font-bold text-sm text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                              <IndianRupee className="h-3.5 w-3.5" />
                              {pay.amount}
                            </span>
                          </div>
                          {pay.note && <p className="text-xs text-[#5B4230]">{pay.note}</p>}
                          <div className="text-[11px] text-[#8A6D57]">
                            {new Date(pay.confirmed_at).toLocaleString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-[#E5D3B8] bg-[#FFFDF9] p-5 space-y-3">
                  <h2 className="text-lg font-bold text-[#2B1D14]">Past Outings</h2>
                  {outings.length === 0 ? (
                    <p className="text-sm text-[#7D5E47]">No outings yet for this group.</p>
                  ) : (
                    <div className="space-y-2">
                      {outings.map((out) => {
                        const payer = out.participants.find(
                          (p) => p.user.id === out.payer_id
                        )?.user;
                        return (
                          <Link
                            key={out.id}
                            to={`/outings/${out.id}`}
                            className="flex items-center justify-between rounded-xl border border-[#EFE3D0] hover:border-[#D96B27] bg-white px-3.5 py-2.5 text-sm transition-colors"
                          >
                            <div>
                              <span className="font-semibold capitalize text-[#2B1D14]">
                                {out.treat}
                              </span>
                              <span className="ml-2 text-xs text-[#7D5E47]">
                                ({out.mode === 'mystery_hunt' ? 'Mystery' : 'Ingredient'})
                              </span>
                              {payer && (
                                <div className="text-xs text-[#7D5E47]">
                                  Payer: {payer.display_name}
                                </div>
                              )}
                            </div>
                            <span className="rounded-full bg-[#F3E9DA] px-2.5 py-0.5 text-[11px] font-semibold uppercase text-[#4A3222]">
                              {out.status.replace('_', ' ')}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
