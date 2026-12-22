import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  IndianRupee,
  Receipt,
  Shield,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { api, ApiError } from '@/api/client';
import type { GameStateSnapshot, MatchSummary, Outing, Payment } from '@/types/contract';

interface MatchResultViewProps {
  outing: Outing;
  snapshot: GameStateSnapshot | null;
  latestMatch: MatchSummary | null;
  confirmedPayment: Payment | null;
  currentUserId: string;
  onPaymentConfirmed: (payment: Payment) => void;
}

export function MatchResultView({
  outing,
  snapshot,
  latestMatch,
  confirmedPayment,
  currentUserId,
  onPaymentConfirmed,
}: MatchResultViewProps) {
  const payerId = outing.payer_id ?? snapshot?.payer_id ?? latestMatch?.payer_id ?? null;
  const payerUser =
    outing.participants.find((p) => p.user.id === payerId)?.user ??
    snapshot?.players.find((p) => p.user.id === payerId)?.user ??
    null;
  const isPayer = Boolean(payerId && currentUserId === payerId);

  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirmPayment(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter a valid positive bill amount in INR.');
      return;
    }
    if (note.trim().length > 240) {
      setError('Note must be 240 characters or less.');
      return;
    }

    setSubmitting(true);
    try {
      const payment = await api.confirmPayment(outing.id, {
        amount: num.toFixed(2),
        note: note.trim() || undefined,
      });
      onPaymentConfirmed(payment);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to record payment.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 space-y-6">
      <Link
        to={`/groups/${outing.group_id}`}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#7D5E47] hover:text-[#2B1D14]"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Group & History
      </Link>

      <section className="rounded-2xl border border-[#E5D3B8] bg-[#FFFDF9] p-6 sm:p-8 shadow-sm space-y-6">
        <div className="text-center space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3E9DA] px-3 py-1 text-xs font-bold uppercase text-[#5B4230]">
            <Sparkles className="h-3.5 w-3.5 text-[#D96B27]" />
            {outing.status === 'paid' ? 'Bill Settled' : 'Match Complete'}
          </span>
          <h1 className="text-3xl font-bold text-[#2B1D14]">
            {payerUser ? `${payerUser.display_name} buys the ${outing.treat}!` : 'Match Result'}
          </h1>
          <p className="text-sm text-[#7D5E47]">
            Mode: <span className="font-semibold">{outing.mode === 'mystery_hunt' ? 'Mystery Hunt' : 'Ingredient Hunt'}</span>
            {(snapshot?.challenge_source || latestMatch?.challenge_source) && (
              <> · Challenge: {(snapshot?.challenge_source ?? latestMatch?.challenge_source)?.toUpperCase()}</>
            )}
          </p>
        </div>

        {/* Participant Result Summary */}
        <div className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#7D5E47]">
            Final Standings
          </h2>
          <div className="divide-y divide-[#F2E7D6] rounded-xl border border-[#EFE3D0] bg-[#FAF5EC]">
            {outing.participants.map((p) => {
              const isRowPayer = p.user.id === payerId;
              return (
                <div key={p.user.id} className="px-4 py-3 flex items-center justify-between">
                  <span className="font-semibold text-sm text-[#2B1D14]">
                    {p.user.display_name}
                    {p.user.id === currentUserId && ' (You)'}
                  </span>
                  {isRowPayer ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#D96B27] px-3 py-1 text-xs font-bold text-white">
                      <Wallet className="h-3.5 w-3.5" /> PAYER
                    </span>
                  ) : p.exempt ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-900">
                      <Shield className="h-3.5 w-3.5" /> PROTECTED
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" /> SAFE
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Payment Confirmation Section */}
        {confirmedPayment || outing.status === 'paid' ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-emerald-950">
                <Receipt className="h-5 w-5 text-emerald-700" />
                Payment Recorded
              </div>
              {confirmedPayment && (
                <span className="inline-flex items-center font-mono-num text-lg font-bold text-emerald-900">
                  <IndianRupee className="h-4 w-4" />
                  {confirmedPayment.amount}
                </span>
              )}
            </div>
            {confirmedPayment?.note && (
              <p className="text-sm text-emerald-900">{confirmedPayment.note}</p>
            )}
            <p className="text-xs text-emerald-800">
              {confirmedPayment
                ? `Confirmed by ${confirmedPayment.payer.display_name} at ${new Date(confirmedPayment.confirmed_at).toLocaleString()}`
                : 'Confirmed and saved to group history.'}
            </p>
          </div>
        ) : isPayer ? (
          <form
            onSubmit={handleConfirmPayment}
            className="rounded-2xl border-2 border-[#D96B27] bg-[#FFF8EE] p-5 space-y-4"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-[#2B1D14]">
                Confirm Your Treat Payment (INR)
              </h2>
              <p className="text-xs text-[#6E503B]">
                Pay the shop directly, then record the amount here so the group history stays
                accurate.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
              >
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-semibold text-[#4A3222] mb-1">
                Amount Paid (₹ INR)
              </label>
              <div className="relative">
                <IndianRupee className="h-4 w-4 text-[#7D5E47] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="e.g. 180.00"
                  className="w-full rounded-xl border border-[#DEC9AC] bg-white pl-9 pr-3 py-2 text-sm font-mono-num focus:border-[#D96B27] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#4A3222] mb-1">
                Note (optional)
              </label>
              <input
                type="text"
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Cutting chai & samosas at Tapri"
                className="w-full rounded-xl border border-[#DEC9AC] bg-white px-3.5 py-2 text-sm focus:border-[#D96B27] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#D96B27] hover:bg-[#C15B1D] disabled:opacity-50 text-white font-semibold py-2.5 px-4 text-sm transition-colors cursor-pointer"
            >
              {submitting ? 'Recording Payment...' : 'Confirm Bill Payment'}
            </button>
          </form>
        ) : (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center space-y-1">
            <p className="font-semibold text-sm text-amber-950">
              Waiting for {payerUser?.display_name ?? 'the payer'} to confirm payment...
            </p>
            <p className="text-xs text-amber-800">
              Only the declared payer can submit the final INR bill record.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
