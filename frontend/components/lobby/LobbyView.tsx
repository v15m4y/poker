'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Crown, Play, Users, BarChart3, ArrowLeft } from 'lucide-react';
import type { PublicRoomState } from '@poker/shared';
import { formatChips } from '@/lib/api';

interface LobbyViewProps {
  room: PublicRoomState;
  myPlayerId: string;
  isHost: boolean;
  connected: boolean;
  onSelectSeat: (seatIndex: number) => void;
  onLeaveSeat: () => void;
  onToggleReady: (isReady: boolean) => void;
  onStartGame: () => void;
  onCloseRoom: () => void;
}

export function LobbyView({
  room,
  myPlayerId,
  isHost,
  connected,
  onSelectSeat,
  onLeaveSeat,
  onToggleReady,
  onStartGame,
  onCloseRoom,
}: LobbyViewProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const me = room.players.find((p) => p.id === myPlayerId);
  const seatedPlayers = room.players.filter((p) => p.seatIndex !== null);
  const canStart = seatedPlayers.filter((p) => p.chips > 0).length >= 2;

  const inviteLink =
    typeof window !== 'undefined' ? `${window.location.origin}/join?code=${room.code}` : '';

  const shareOrCopyInvite = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Private Poker Club — Room ${room.code}`,
          text: `Join my poker table with code ${room.code}`,
          url: inviteLink,
        });
        return;
      } catch {
        // User cancelled or share failed; fall back to copy
      }
    }
    await copyText(inviteLink, 'link');
  };

  const copyText = async (text: string, which: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-8">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Private Poker Club
        </Link>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-muted">
            <span
              className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-amber-400'}`}
            />
            {connected ? 'Live' : 'Connecting…'}
          </span>
          <Link
            href={`/room/${room.code}/summary`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-surface px-3 py-1.5 text-xs text-muted hover:text-ink"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Summary
          </Link>
        </div>
      </div>

      {/* Header card */}
      <div className="mt-6 flex flex-col gap-4 rounded-2xl border border-white/10 bg-surface p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-gold/80">Waiting Lobby</p>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="font-mono text-3xl font-semibold tracking-[0.18em] text-ink">
              {room.code}
            </h1>
            <button
              type="button"
              onClick={() => void copyText(room.code, 'code')}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-surface-elevated px-2.5 py-1 text-xs text-muted hover:text-ink"
            >
              {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedCode ? 'Copied' : 'Code'}
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">
            Blinds {formatChips(room.settings.smallBlind)} / {formatChips(room.settings.bigBlind)} ·
            Buy-in {formatChips(room.settings.startingChips)} · Timer {room.settings.turnTimerSeconds}s ·
            Virtual chips only
          </p>
        </div>

        <button
          type="button"
          onClick={() => void shareOrCopyInvite()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-gold/40 bg-gold/10 px-4 py-2.5 text-xs font-semibold text-gold transition-colors hover:bg-gold/20"
        >
          {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copiedLink ? 'Invite Link Copied' : 'Share Invite Link'}
        </button>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {/* Seat Selection Grid */}
        <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-surface p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">Select a Seat</h2>
            {me?.seatIndex !== null && (
              <button
                type="button"
                onClick={onLeaveSeat}
                className="text-xs text-muted underline-offset-2 hover:text-ink hover:underline"
              >
                Stand up
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Array.from({ length: room.settings.maxPlayers }, (_, seatIndex) => {
              const occupant = room.players.find((p) => p.seatIndex === seatIndex) ?? null;
              const isMine = occupant?.id === myPlayerId;
              return (
                <button
                  key={seatIndex}
                  type="button"
                  disabled={Boolean(occupant && !isMine)}
                  onClick={() => !occupant && onSelectSeat(seatIndex)}
                  className={[
                    'flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors',
                    isMine
                      ? 'border-gold bg-gold/10'
                      : occupant
                        ? 'border-white/10 bg-surface-elevated cursor-default'
                        : 'border-dashed border-white/15 bg-bg/50 hover:border-gold/50 hover:bg-surface-elevated',
                  ].join(' ')}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted">
                      Seat {seatIndex + 1}
                    </span>
                    {occupant?.isHost && <Crown className="h-3.5 w-3.5 text-gold" />}
                  </div>
                  {occupant ? (
                    <>
                      <div className="mt-1.5 w-full truncate text-sm font-semibold text-ink">
                        {occupant.username}
                        {isMine && <span className="ml-1 text-[10px] text-gold">(You)</span>}
                      </div>
                      <div className="mt-1 flex w-full items-center justify-between text-[11px]">
                        <span className="font-mono text-gold">{formatChips(occupant.chips)}</span>
                        <span className={occupant.isReady ? 'text-emerald-400' : 'text-muted'}>
                          {occupant.isReady ? 'Ready' : 'Not ready'}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="mt-2 text-xs text-muted">Open — Click to sit</div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Connected Players & Controls */}
        <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-surface p-6">
          <div className="flex items-center justify-between">
            <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
              <Users className="h-4 w-4 text-gold" />
              Players ({room.players.length})
            </h2>
            <span className="text-xs text-muted">{seatedPlayers.length} seated</span>
          </div>

          <ul className="flex-1 space-y-2">
            {room.players.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-xl bg-bg/60 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      p.isConnected ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  <span className="truncate font-medium text-ink">{p.username}</span>
                  {p.isHost && (
                    <span className="rounded bg-gold/15 px-1.5 py-0.5 text-[9px] uppercase text-gold">
                      Host
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-muted">
                  {p.seatIndex !== null ? `Seat ${p.seatIndex + 1}` : 'Standing'}
                </span>
              </li>
            ))}
          </ul>

          <div className="space-y-2 pt-2 border-t border-white/10">
            {me && me.seatIndex !== null && (
              <button
                type="button"
                onClick={() => onToggleReady(!me.isReady)}
                className={`w-full rounded-xl border py-2.5 text-xs font-semibold transition-colors ${
                  me.isReady
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-white/15 bg-surface-elevated text-ink hover:bg-white/10'
                }`}
              >
                {me.isReady ? 'Ready ✓ (Click to unready)' : 'Mark Ready'}
              </button>
            )}

            {isHost ? (
              <>
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={onStartGame}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gold py-2.5 text-sm font-semibold text-bg transition-colors hover:bg-gold/90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Play className="h-4 w-4" />
                  {room.status === 'PAUSED' ? 'Resume Game' : 'Start Game'}
                </button>
                {!canStart && (
                  <p className="text-center text-[11px] text-muted">
                    At least 2 seated players with chips required.
                  </p>
                )}
                <button
                  type="button"
                  onClick={onCloseRoom}
                  className="w-full rounded-xl border border-red-500/20 py-2 text-xs text-red-300/80 hover:bg-red-500/10 hover:text-red-200"
                >
                  Close Room
                </button>
              </>
            ) : (
              <p className="text-center text-xs text-muted">Waiting for the host to start the table.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
