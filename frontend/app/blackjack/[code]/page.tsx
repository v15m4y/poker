'use client';

import { use, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { io, type Socket } from 'socket.io-client';
import { ArrowLeft, Check, Copy, Crown, Loader2, PlusCircle, Share2 } from 'lucide-react';
import type { BlackjackHandStatus, BlackjackRoomState, SocketAck } from '@poker/shared';
import { formatChips, getBackendUrl } from '@/lib/api';
import {
  apiBjVerifySession,
  clearBjSession,
  loadBjSession,
  type StoredBjSession,
} from '@/lib/blackjackApi';
import { PlayingCard } from '@/components/poker/PlayingCard';

function statusBadge(status: BlackjackHandStatus) {
  switch (status) {
    case 'BLACKJACK':
      return { label: 'BLACKJACK!', cls: 'bg-gold text-bg' };
    case 'WIN':
      return { label: 'WIN', cls: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' };
    case 'PUSH':
      return { label: 'PUSH', cls: 'bg-white/10 text-ink' };
    case 'BUST':
      return { label: 'BUST', cls: 'bg-red-500/20 text-red-300 border border-red-500/40' };
    case 'LOSE':
      return { label: 'LOSE', cls: 'bg-red-500/15 text-red-300' };
    case 'STAND':
      return { label: 'STAND', cls: 'bg-white/10 text-muted' };
    case 'PLAYING':
      return { label: 'PLAYING', cls: 'bg-gold/20 text-gold border border-gold/40' };
    default:
      return null;
  }
}

export default function BlackjackTablePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const roomCode = code.toUpperCase();
  const router = useRouter();

  const [session, setSession] = useState<StoredBjSession | null>(null);
  const [room, setRoom] = useState<BlackjackRoomState | null>(null);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [betInput, setBetInput] = useState(250);
  const [copied, setCopied] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const stored = loadBjSession(roomCode);
    if (!stored) {
      setLoading(false);
      router.replace(`/blackjack?code=${roomCode}`);
      return;
    }

    apiBjVerifySession(roomCode, stored.sessionToken)
      .then((res) => {
        setSession(stored);
        setRoom(res.room);
        setBetInput(Math.min(Math.max(res.room.minBet, 250), res.room.maxBet));
      })
      .catch(() => {
        clearBjSession(roomCode);
        router.replace(`/blackjack?code=${roomCode}`);
      })
      .finally(() => setLoading(false));
  }, [roomCode, router]);

  useEffect(() => {
    if (!session) return;
    const socket = io(`${getBackendUrl()}/blackjack`, {
      transports: ['websocket', 'polling'],
      auth: { roomCode: session.roomCode, sessionToken: session.sessionToken },
      reconnectionAttempts: 12,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('bj:sync');
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('bj:state', (state: BlackjackRoomState) => setRoom(state));

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [session]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const emitAck = (event: string, payload?: unknown) => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      setToast('Reconnecting to table…');
      return;
    }
    socket.emit(event, payload, (res: SocketAck) => {
      if (!res?.ok && res?.error?.message) {
        setToast(res.error.message);
      }
    });
  };

  const shareInvite = async () => {
    const url = typeof window !== 'undefined' ? `${window.location.origin}/blackjack?code=${roomCode}` : '';
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Blackjack Table ${roomCode}`,
          text: `Join my Blackjack table! Code: ${roomCode}`,
          url,
        });
        return;
      } catch {
        // fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  if (loading || !session || !room) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 text-muted">
        <Loader2 className="h-6 w-6 animate-spin text-gold" />
        <p className="text-xs uppercase tracking-widest">Loading Blackjack {roomCode}…</p>
      </div>
    );
  }

  const isHouse = room.housePlayerId === session.playerId;
  const mePlayer = room.players.find((p) => p.id === session.playerId) ?? null;
  const isMyTurn = room.phase === 'PLAYER_TURNS' && room.activePlayerId === session.playerId;
  const isHouseTurn = room.phase === 'DEALER_TURN' && isHouse;
  const canDouble =
    isMyTurn &&
    mePlayer !== null &&
    mePlayer.cards.length === 2 &&
    mePlayer.chips >= mePlayer.bet;

  const myChips = isHouse ? room.dealer.chips : (mePlayer?.chips ?? 0);
  const betPresets = [
    room.minBet,
    Math.min(room.maxBet, room.minBet * 2),
    Math.min(room.maxBet, room.minBet * 5),
    Math.min(room.maxBet, room.minBet * 10),
  ].filter((v, i, arr) => arr.indexOf(v) === i);

  const dealerBadge = statusBadge(room.dealer.status);
  const bettorsCount = room.players.filter((p) => p.hasBet).length;

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-ink">
      {toast && (
        <div className="fixed top-14 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-amber-400/30 bg-surface px-4 py-2 text-xs text-amber-200 shadow-2xl">
          {toast}
        </div>
      )}

      {/* Top Bar */}
      <header className="safe-pt sticky top-0 z-30 flex items-center justify-between border-b border-white/10 bg-surface/95 px-3 py-2 backdrop-blur-md sm:px-5">
        <div className="flex items-center gap-2.5">
          <Link href="/" className="text-muted hover:text-ink">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <span className="text-xs font-semibold uppercase tracking-wider text-gold">21</span>
          <span className="rounded-lg border border-white/10 bg-bg px-2 py-0.5 font-mono text-xs text-ink">
            {room.code}
          </span>
          <span
            className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-amber-400'}`}
            title={connected ? 'Live' : 'Reconnecting'}
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-semibold text-gold">{formatChips(myChips)}</span>
          <button
            type="button"
            onClick={() => void shareInvite()}
            className="inline-flex items-center gap-1 rounded-lg border border-gold/30 bg-gold/10 px-2.5 py-1 text-xs font-medium text-gold hover:bg-gold/20"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{copied ? 'Copied' : 'Invite'}</span>
          </button>
        </div>
      </header>

      {/* Main Felt Area */}
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 px-3 py-4 sm:px-6">
        {/* House / Dealer Section */}
        <section
          className={`felt-surface flex flex-col items-center rounded-3xl border px-4 py-5 shadow-xl ${
            room.phase === 'DEALER_TURN' ? 'border-gold shadow-[0_0_24px_rgba(197,165,90,0.28)]' : 'border-gold/25'
          }`}
        >
          <div className="flex items-center gap-2">
            <Crown className="h-4 w-4 text-gold" />
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
              House · {room.dealer.username}
              {isHouse && ' (You)'}
            </span>
            <span className="font-mono text-xs text-ink/80">
              {formatChips(room.dealer.chips)}
            </span>
          </div>

          <div className="mt-3 flex min-h-[82px] items-center justify-center gap-2">
            {room.dealer.cards.length === 0 ? (
              <span className="text-xs text-ink/60">
                {room.phase === 'BETTING'
                  ? `Waiting for bets (${bettorsCount}/${room.players.length})…`
                  : 'No cards dealt yet'}
              </span>
            ) : (
              room.dealer.cards.map((card, i) =>
                card === null ? (
                  <PlayingCard key={i} faceDown size="lg" />
                ) : (
                  <PlayingCard key={i} card={card} size="lg" delay={i * 0.08} />
                ),
              )
            )}
          </div>

          <div className="mt-2.5 flex items-center gap-2">
            {room.dealer.value && room.dealer.cards.length > 0 && (
              <span className="rounded-full bg-bg/75 px-3 py-0.5 font-mono text-xs font-semibold text-ink">
                {room.dealer.holeCardHidden
                  ? `Showing ${room.dealer.value.total}`
                  : `${room.dealer.value.total}${room.dealer.value.isSoft ? ' (soft)' : ''}`}
              </span>
            )}
            {dealerBadge && (
              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${dealerBadge.cls}`}>
                {dealerBadge.label}
              </span>
            )}
          </div>

          <div className="mt-2 text-[10px] uppercase tracking-widest text-ink/50">
            Round #{room.roundNumber || 1} · {room.phase.replace('_', ' ')} · Shoe {room.shoeRemaining} cards
          </div>
        </section>

        {/* Settlement Banner */}
        {room.phase === 'SETTLEMENT' && room.lastRoundResult && (
          <div className="rounded-2xl border border-gold/30 bg-surface p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-gold">
                Round #{room.lastRoundResult.roundNumber} Results
              </span>
              <span
                className={`font-mono font-semibold ${
                  room.lastRoundResult.houseNetChange >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                House:{' '}
                {room.lastRoundResult.houseNetChange >= 0
                  ? `+${formatChips(room.lastRoundResult.houseNetChange)}`
                  : formatChips(room.lastRoundResult.houseNetChange)}
              </span>
            </div>
          </div>
        )}

        {/* Players Grid */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {room.players.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-white/15 bg-surface/50 p-6 text-center text-xs text-muted">
              No players yet. Tap <strong>Invite</strong> to send the table link to your friends!
            </div>
          )}

          {room.players.map((p) => {
            const isMe = p.id === session.playerId;
            const isActive = room.phase === 'PLAYER_TURNS' && room.activePlayerId === p.id;
            const badge = statusBadge(p.status);
            return (
              <div
                key={p.id}
                className={`flex flex-col rounded-2xl border p-3.5 transition-all ${
                  isActive
                    ? 'border-gold bg-[#1F2723] shadow-[0_0_20px_rgba(197,165,90,0.22)]'
                    : isMe
                      ? 'border-gold/35 bg-surface'
                      : 'border-white/10 bg-surface/80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        p.isConnected ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    <span className="truncate text-sm font-semibold text-ink">
                      {p.username}
                      {isMe && <span className="ml-1 text-[10px] text-gold">(You)</span>}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-gold">
                    {formatChips(p.chips)}
                  </span>
                </div>

                <div className="mt-2.5 flex min-h-[68px] items-center gap-1.5">
                  {p.cards.length === 0 ? (
                    <span className="text-[11px] text-muted">
                      {p.hasBet ? `Bet placed: ${formatChips(p.bet)}` : 'Waiting to bet…'}
                    </span>
                  ) : (
                    p.cards.map((c, i) => <PlayingCard key={i} card={c} size="md" delay={i * 0.06} />)
                  )}
                </div>

                <div className="mt-2.5 flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-muted">
                      Bet: <strong className="text-gold">{formatChips(p.bet)}</strong>
                    </span>
                    {p.cards.length > 0 && (
                      <span className="rounded bg-bg px-1.5 py-0.5 font-mono font-semibold text-ink">
                        {p.value.total}
                        {p.value.isSoft ? 's' : ''}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {badge && (
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    )}
                    {isHouse &&
                      (room.phase === 'BETTING' || room.phase === 'SETTLEMENT') && (
                        <button
                          type="button"
                          onClick={() => emitAck('bj:transferHouse', { targetPlayerId: p.id })}
                          className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] text-muted hover:border-gold/40 hover:text-gold"
                          title="Pass House role to this player"
                        >
                          Make House
                        </button>
                      )}
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      </main>

      {/* Sticky Mobile-Friendly Action Dock */}
      <footer className="safe-pb sticky bottom-0 z-20 mx-auto w-full max-w-4xl border-t border-white/10 bg-surface/95 px-3 pt-3 backdrop-blur-md">
        {/* BETTING PHASE */}
        {room.phase === 'BETTING' && !isHouse && mePlayer && (
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {betPresets.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setBetInput(amt)}
                  className={`min-h-[40px] rounded-lg border px-3 font-mono text-xs font-semibold ${
                    betInput === amt
                      ? 'border-gold bg-gold/20 text-gold'
                      : 'border-white/10 bg-bg text-muted hover:text-ink'
                  }`}
                >
                  {formatChips(amt)}
                </button>
              ))}
              <input
                type="number"
                inputMode="numeric"
                min={room.minBet}
                max={room.maxBet}
                value={betInput}
                onChange={(e) => setBetInput(Number(e.target.value))}
                className="w-24 rounded-lg border border-white/15 bg-bg px-2.5 py-2 text-right font-mono text-base sm:text-sm text-gold outline-none focus:border-gold"
              />
            </div>
            <div className="flex gap-2">
              {mePlayer.chips < room.minBet && (
                <button
                  type="button"
                  onClick={() => emitAck('bj:rebuy', { amount: room.startingChips })}
                  className="inline-flex min-h-[48px] items-center gap-1 rounded-xl border border-gold/40 bg-gold/10 px-4 text-xs font-semibold text-gold"
                >
                  <PlusCircle className="h-4 w-4" />
                  Rebuy
                </button>
              )}
              <button
                type="button"
                onClick={() => emitAck('bj:bet', { amount: Number(betInput) })}
                className="min-h-[48px] flex-1 sm:flex-none rounded-xl bg-gold px-6 text-sm font-semibold text-bg hover:bg-gold/90"
              >
                {mePlayer.hasBet ? `Update Bet (${formatChips(betInput)})` : `Place Bet (${formatChips(betInput)})`}
              </button>
            </div>
          </div>
        )}

        {room.phase === 'BETTING' && isHouse && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted">
              {bettorsCount === 0
                ? 'Waiting for players to place bets…'
                : `${bettorsCount} bet(s) in. Ready to deal!`}
            </span>
            <button
              type="button"
              disabled={bettorsCount === 0}
              onClick={() => emitAck('bj:deal')}
              className="min-h-[48px] rounded-xl bg-gold px-7 text-sm font-semibold text-bg hover:bg-gold/90 disabled:opacity-40"
            >
              Deal Cards
            </button>
          </div>
        )}

        {/* PLAYER TURN */}
        {room.phase === 'PLAYER_TURNS' && isMyTurn && (
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => emitAck('bj:action', { action: 'HIT' })}
              className="min-h-[50px] rounded-xl bg-gold text-sm font-semibold text-bg hover:bg-gold/90"
            >
              Hit
            </button>
            <button
              type="button"
              onClick={() => emitAck('bj:action', { action: 'STAND' })}
              className="min-h-[50px] rounded-xl border border-white/15 bg-surface-elevated text-sm font-semibold text-ink hover:bg-white/10"
            >
              Stand
            </button>
            <button
              type="button"
              disabled={!canDouble}
              onClick={() => emitAck('bj:action', { action: 'DOUBLE' })}
              className="min-h-[50px] rounded-xl border border-gold/40 bg-gold/15 text-sm font-semibold text-gold hover:bg-gold/25 disabled:opacity-35"
            >
              Double
            </button>
          </div>
        )}

        {room.phase === 'PLAYER_TURNS' && !isMyTurn && (
          <div className="flex h-12 items-center justify-center text-xs uppercase tracking-widest text-muted">
            Waiting for active player…
          </div>
        )}

        {/* HOUSE / DEALER TURN */}
        {room.phase === 'DEALER_TURN' && isHouseTurn && (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => emitAck('bj:dealerAction', { action: 'HIT' })}
              className="min-h-[50px] rounded-xl bg-gold text-sm font-semibold text-bg hover:bg-gold/90"
            >
              House Hit
            </button>
            <button
              type="button"
              onClick={() => emitAck('bj:dealerAction', { action: 'STAND' })}
              className="min-h-[50px] rounded-xl border border-white/15 bg-surface-elevated text-sm font-semibold text-ink hover:bg-white/10"
            >
              House Stand
            </button>
          </div>
        )}

        {room.phase === 'DEALER_TURN' && !isHouseTurn && (
          <div className="flex h-12 items-center justify-center text-xs uppercase tracking-widest text-gold">
            House ({room.dealer.username}) is playing…
          </div>
        )}

        {/* SETTLEMENT */}
        {room.phase === 'SETTLEMENT' && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted">
              {isHouse ? 'Round settled. Start the next round when ready.' : 'Waiting for House to start next round…'}
            </span>
            {isHouse && (
              <button
                type="button"
                onClick={() => emitAck('bj:nextRound')}
                className="min-h-[48px] rounded-xl bg-gold px-7 text-sm font-semibold text-bg hover:bg-gold/90"
              >
                Next Round
              </button>
            )}
          </div>
        )}
      </footer>
    </div>
  );
}
