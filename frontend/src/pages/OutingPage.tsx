import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '@/api/client';
import { AppHeader } from '@/components/AppHeader';
import { GamePlayView } from '@/components/GamePlayView';
import { MatchResultView } from '@/components/MatchResultView';
import { OutingLobbyView } from '@/components/OutingLobbyView';
import { useAuth } from '@/state/AuthContext';
import type {
  GameStateSnapshot,
  Group,
  HintPayload,
  MatchStatus,
  MatchSummary,
  Outing,
  Payment,
  PrivateState,
  ServerWsMessage,
} from '@/types/contract';
import { OutingSocketClient, type WsConnectionStatus } from '@/ws/socket';

export function OutingPage() {
  const { outingId } = useParams<{ outingId: string }>();
  const { user } = useAuth();

  const [outing, setOuting] = useState<Outing | null>(null);
  const [group, setGroup] = useState<Group | null>(null);
  const [latestMatch, setLatestMatch] = useState<MatchSummary | null>(null);
  const [confirmedPayment, setConfirmedPayment] = useState<Payment | null>(null);

  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [matchStatus, setMatchStatus] = useState<MatchStatus>('LOBBY');
  const [snapshot, setSnapshot] = useState<GameStateSnapshot | null>(null);
  const [privateState, setPrivateState] = useState<PrivateState | null>(null);
  const [hints, setHints] = useState<HintPayload[]>([]);
  const [cancelReason, setCancelReason] = useState<string | null>(null);
  const [clueCooldownActive, setClueCooldownActive] = useState(false);

  const [feedbackToast, setFeedbackToast] = useState<{
    id: number;
    tone: 'info' | 'success' | 'warn';
    text: string;
  } | null>(null);

  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('idle');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const socketRef = useRef<OutingSocketClient | null>(null);
  const inputSeqRef = useRef(0);
  const lastServerTimeRef = useRef(0);
  const lastMatchIdRef = useRef<string | null>(null);
  const outingRef = useRef<Outing | null>(null);
  outingRef.current = outing;

  const pushToast = useCallback((tone: 'info' | 'success' | 'warn', text: string) => {
    const id = Date.now();
    setFeedbackToast({ id, tone, text });
    window.setTimeout(() => {
      setFeedbackToast((curr) => (curr?.id === id ? null : curr));
    }, 3500);
  }, []);

  const loadInitialData = useCallback(async () => {
    if (!outingId) return;
    setError(null);
    try {
      const out = await api.getOuting(outingId);
      setOuting(out);
      const [grp, matches, groupPayments] = await Promise.all([
        api.getGroup(out.group_id).catch(() => null),
        api.getOutingMatches(outingId).catch(() => []),
        api.getGroupPayments(out.group_id).catch(() => []),
      ]);
      setGroup(grp);
      if (matches.length > 0) {
        const latest = matches[matches.length - 1];
        setLatestMatch(latest);
        setMatchStatus(latest.status);
      }
      const existingPay = groupPayments.find((p) => p.outing_id === outingId) ?? null;
      setConfirmedPayment(existingPay);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load outing.');
    } finally {
      setLoading(false);
    }
  }, [outingId]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    if (!outingId || !user) return;
    // Wait until initial REST load confirms outing exists & status before opening WS if still loading
    if (loading) return;
    if (error) return;

    const client = new OutingSocketClient(outingId, {
      onStatusChange: (status, reason) => {
        setWsStatus(status);
        if (status === 'forbidden' && reason) {
          setError(reason);
        }
      },
      onMessage: (msg: ServerWsMessage) => {
        switch (msg.type) {
          case 'lobby_state': {
            setOuting(msg.data.outing);
            setOnlineUserIds(msg.data.online_user_ids);
            setMatchStatus(msg.data.match_status);
            if (msg.data.match_status === 'LOBBY') {
              setSnapshot(null);
              setHints([]);
              setPrivateState(null);
            }
            break;
          }
          case 'game_state': {
            const snap = msg.data;
            const currentMatchId = outingRef.current?.match_id;
            if (currentMatchId && snap.match_id !== currentMatchId) {
              break;
            }
            if (
              lastMatchIdRef.current === snap.match_id &&
              snap.server_time_ms < lastServerTimeRef.current
            ) {
              break;
            }
            lastMatchIdRef.current = snap.match_id;
            lastServerTimeRef.current = snap.server_time_ms;
            setSnapshot(snap);
            setMatchStatus(snap.status);
            if (snap.status === 'FINISHED' && snap.payer_id) {
              setOuting((prev) =>
                prev
                  ? {
                      ...prev,
                      status: prev.status === 'paid' ? 'paid' : 'awaiting_payment',
                      payer_id: snap.payer_id,
                    }
                  : prev
              );
            }
            break;
          }
          case 'private_state': {
            setPrivateState(msg.data);
            break;
          }
          case 'search_result': {
            const res = msg.data.result;
            if (res === 'claimed') {
              pushToast('success', 'Ingredient claimed! You are SAFE and spectating.');
            } else if (res === 'empty') {
              pushToast('info', 'Nothing hidden here — keep searching!');
            } else if (res === 'locked') {
              pushToast('warn', 'Locked! Solve Chaiwala’s clue first to unlock this item.');
            } else if (res === 'already_claimed') {
              pushToast('warn', 'Someone already grabbed that ingredient!');
            } else if (res === 'interrupted') {
              pushToast('info', 'Search interrupted by movement.');
            }
            break;
          }
          case 'ingredient_claimed': {
            const playerName =
              outingRef.current?.participants.find((p) => p.user.id === msg.data.user_id)?.user
                .display_name ?? 'A player';
            if (msg.data.user_id !== user.id) {
              pushToast('info', `${playerName} claimed an ingredient and is SAFE!`);
            }
            break;
          }
          case 'hint': {
            if (msg.data.level > 0) {
              setHints((prev) => [msg.data, ...prev]);
              pushToast('info', `Chaiwala tip: ${msg.data.text}`);
            }
            break;
          }
          case 'clue_result': {
            if (msg.data.correct) {
              pushToast('success', 'Clue solved! Go search that spot to claim your ingredient.');
            } else {
              pushToast('warn', 'Not that spot! Wait 2s before trying again.');
              setClueCooldownActive(true);
              window.setTimeout(() => setClueCooldownActive(false), 2000);
            }
            break;
          }
          case 'match_finished': {
            setMatchStatus('FINISHED');
            setOuting((prev) =>
              prev
                ? {
                    ...prev,
                    status: prev.status === 'paid' ? 'paid' : 'awaiting_payment',
                    payer_id: msg.data.payer_id,
                  }
                : prev
            );
            break;
          }
          case 'match_canceled': {
            setMatchStatus('CANCELED');
            setCancelReason(msg.data.reason);
            setSnapshot(null);
            break;
          }
          case 'payment_confirmed': {
            setConfirmedPayment(msg.data);
            setOuting((prev) => (prev ? { ...prev, status: 'paid' } : prev));
            break;
          }
          case 'error': {
            pushToast('warn', `${msg.data.message} (${msg.data.code})`);
            break;
          }
        }
      },
    });

    socketRef.current = client;
    client.connect();

    return () => {
      client.disconnect();
      socketRef.current = null;
    };
  }, [outingId, user, loading, error, pushToast]);

  const handleMove = useCallback((matchId: string, dx: number, dy: number) => {
    inputSeqRef.current += 1;
    socketRef.current?.send({
      type: 'move',
      data: { match_id: matchId, seq: inputSeqRef.current, dx, dy },
    });
  }, []);

  const handleSearch = useCallback((matchId: string, pointId: string) => {
    socketRef.current?.send({
      type: 'search',
      data: { match_id: matchId, point_id: pointId },
    });
  }, []);

  const handleNpcInteract = useCallback((matchId: string) => {
    socketRef.current?.send({
      type: 'npc_interact',
      data: { match_id: matchId },
    });
  }, []);

  const handleClueAnswer = useCallback(
    (matchId: string, clueId: string, choiceId: string) => {
      socketRef.current?.send({
        type: 'clue_answer',
        data: { match_id: matchId, clue_id: clueId, choice_id: choiceId },
      });
    },
    []
  );

  if (!user) return null;

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col">
        <AppHeader />
        <div className="flex-1 flex items-center justify-center text-sm text-[#7D5E47]">
          Connecting to outing...
        </div>
      </div>
    );
  }

  if (error || !outing) {
    return (
      <div className="min-h-screen flex flex-col">
        <AppHeader />
        <div className="mx-auto max-w-lg mt-12 rounded-2xl border border-red-200 bg-red-50 p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-red-900">{error ?? 'Outing not found.'}</p>
          <Link to="/" className="inline-block text-sm font-semibold text-[#C15B1D] underline">
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  // Live Gameplay Screen (COUNTDOWN / RUNNING / SUDDEN_DEATH)
  if (
    snapshot &&
    (snapshot.status === 'COUNTDOWN' ||
      snapshot.status === 'RUNNING' ||
      snapshot.status === 'SUDDEN_DEATH')
  ) {
    return (
      <GamePlayView
        outingId={outing.id}
        currentUserId={user.id}
        snapshot={snapshot}
        privateState={privateState}
        hints={hints}
        feedbackToast={feedbackToast}
        wsStatus={wsStatus}
        clueCooldownActive={clueCooldownActive}
        onMove={handleMove}
        onSearch={handleSearch}
        onNpcInteract={handleNpcInteract}
        onClueAnswer={handleClueAnswer}
      />
    );
  }

  // Result & Payment Screen
  if (
    outing.status === 'awaiting_payment' ||
    outing.status === 'paid' ||
    matchStatus === 'FINISHED'
  ) {
    return (
      <div className="min-h-screen flex flex-col">
        <AppHeader />
        <MatchResultView
          outing={outing}
          snapshot={snapshot}
          latestMatch={latestMatch}
          confirmedPayment={confirmedPayment}
          currentUserId={user.id}
          onPaymentConfirmed={(pay) => {
            setConfirmedPayment(pay);
            setOuting((prev) => (prev ? { ...prev, status: 'paid' } : prev));
          }}
        />
      </div>
    );
  }

  // Lobby / Preparing / Canceled Retry Screen
  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader />
      {feedbackToast && (
        <div className="mx-auto max-w-4xl w-full px-4 pt-3">
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-950">
            {feedbackToast.text}
          </div>
        </div>
      )}
      <OutingLobbyView
        outing={outing}
        group={group}
        currentUserId={user.id}
        onlineUserIds={onlineUserIds}
        matchStatus={matchStatus}
        wsStatus={wsStatus}
        cancelReason={cancelReason}
        onApprove={(approved) =>
          socketRef.current?.send({
            type: 'approve',
            data: { config_version: outing.config_version, approved },
          })
        }
        onReady={(ready) =>
          socketRef.current?.send({
            type: 'ready',
            data: { config_version: outing.config_version, ready },
          })
        }
        onStart={() =>
          socketRef.current?.send({
            type: 'start',
            data: { config_version: outing.config_version },
          })
        }
        onRetry={() =>
          socketRef.current?.send({
            type: 'retry',
            data: { match_id: outing.match_id },
          })
        }
        onCancelOuting={() =>
          socketRef.current?.send({
            type: 'cancel',
            data: { match_id: outing.match_id },
          })
        }
        onOutingUpdated={(updated) => setOuting(updated)}
      />
    </div>
  );
}
