'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  Copy,
  Check,
  MessageSquare,
  Pause,
  Play,
  PlusCircle,
  XCircle,
  X,
  Send,
} from 'lucide-react';
import type {
  HandResult,
  PlayerActionType,
  PrivatePlayerPayload,
  PublicRoomState,
} from '@poker/shared';
import { formatChips } from '@/lib/api';
import { usePokerStore } from '@/stores/usePokerStore';
import { ActionDock } from './ActionDock';
import { HandResultsModal } from './HandResultsModal';
import { PlayerSeat } from './PlayerSeat';
import { PlayingCard } from './PlayingCard';
import { RebuyModal } from './RebuyModal';

interface PokerTableProps {
  room: PublicRoomState;
  myPlayerId: string;
  isHost: boolean;
  privateState: PrivatePlayerPayload | null;
  connected: boolean;
  lastHandResult: HandResult | null;
  showHandResult: boolean;
  onCloseHandResult: () => void;
  onSelectSeat: (seatIndex: number) => void;
  onAction: (type: PlayerActionType, amount?: number) => void;
  onRebuy: (amount: number) => void;
  onStartGame: () => void;
  onPauseGame: () => void;
  onCloseRoom: () => void;
  onSendChat: (msg: string) => void;
}

// Oval table positions around a 100x100 container (percentages)
const DESKTOP_SEAT_POSITIONS: Array<{ left: string; top: string }> = [
  { left: '50%', top: '87%' }, // Seat 0 (bottom center)
  { left: '22%', top: '80%' }, // Seat 1
  { left: '9%', top: '53%' },  // Seat 2
  { left: '20%', top: '20%' }, // Seat 3
  { left: '40%', top: '9%' },  // Seat 4
  { left: '60%', top: '9%' },  // Seat 5
  { left: '80%', top: '20%' }, // Seat 6
  { left: '91%', top: '53%' }, // Seat 7
  { left: '78%', top: '80%' }, // Seat 8
];

export function PokerTable({
  room,
  myPlayerId,
  isHost,
  privateState,
  connected,
  lastHandResult,
  showHandResult,
  onCloseHandResult,
  onSelectSeat,
  onAction,
  onRebuy,
  onStartGame,
  onPauseGame,
  onCloseRoom,
  onSendChat,
}: PokerTableProps) {
  const { chat, lastActionFeed } = usePokerStore();
  const [copied, setCopied] = useState(false);
  const [showRebuy, setShowRebuy] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [chatInput, setChatInput] = useState('');

  const hand = room.hand;
  const me = room.players.find((p) => p.id === myPlayerId) ?? null;
  const isMyTurn = Boolean(hand && !hand.isComplete && hand.activePlayerId === myPlayerId);
  const mySeatIndex = me?.seatIndex ?? 0;

  // Rotate seat positions visually so "me" always sits at bottom center (index 0)
  const totalSeats = room.settings.maxPlayers;
  const getVisualSlot = (seatIndex: number) => {
    const relative = (seatIndex - mySeatIndex + totalSeats) % totalSeats;
    const mapped = Math.round((relative / totalSeats) * 9) % 9;
    return DESKTOP_SEAT_POSITIONS[mapped];
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setChatInput('');
  };

  const canClaimSeat = me?.seatIndex === null;
  const opponents = Array.from({ length: room.settings.maxPlayers }, (_, seatIndex) => ({
    seatIndex,
    occupant: room.players.find((p) => p.seatIndex === seatIndex) ?? null,
  })).filter((s) => s.occupant?.id !== myPlayerId && (s.occupant !== null || canClaimSeat));

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-ink">
      {/* Top utility bar */}
      <header className="safe-pt sticky top-0 z-30 flex items-center justify-between border-b border-white/10 bg-surface/95 px-3 py-2 backdrop-blur-md sm:px-5 sm:py-2.5">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-xs font-semibold tracking-wider text-gold uppercase">
            PPC
          </Link>
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-bg px-2.5 py-1 font-mono text-xs text-ink hover:border-gold/40"
          >
            {room.code}
            {copied ? (
              <Check className="h-3 w-3 text-emerald-400" />
            ) : (
              <Copy className="h-3 w-3 text-muted" />
            )}
          </button>
          <span className="hidden text-xs text-muted sm:inline">
            Blinds {formatChips(room.settings.smallBlind)} / {formatChips(room.settings.bigBlind)}
          </span>
          <span
            className={`inline-flex items-center gap-1 text-[11px] ${
              connected ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {connected ? 'Live' : 'Reconnecting'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {privateState?.needsRebuy && (
            <button
              type="button"
              onClick={() => setShowRebuy(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-gold px-2.5 py-1 text-xs font-semibold text-bg hover:bg-gold/90"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Rebuy
            </button>
          )}

          {isHost && room.status === 'PLAYING' && (
            <button
              type="button"
              onClick={onPauseGame}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-surface-elevated px-2.5 py-1 text-xs text-muted hover:text-ink"
              title="Pause after current hand"
            >
              <Pause className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Pause</span>
            </button>
          )}

          {isHost && room.status === 'PAUSED' && (
            <button
              type="button"
              onClick={onStartGame}
              className="inline-flex items-center gap-1 rounded-lg bg-gold px-2.5 py-1 text-xs font-semibold text-bg hover:bg-gold/90"
            >
              <Play className="h-3.5 w-3.5" />
              Resume
            </button>
          )}

          {isHost && (
            <button
              type="button"
              onClick={onCloseRoom}
              className="inline-flex items-center gap-1 rounded-lg border border-red-500/20 px-2.5 py-1 text-xs text-red-300/80 hover:bg-red-500/10"
              title="Close Room"
            >
              <XCircle className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowChat((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-surface-elevated px-2.5 py-1 text-xs text-muted hover:text-ink"
            title="Table Chat"
          >
            <MessageSquare className="h-3.5 w-3.5" />
          </button>

          <Link
            href={`/room/${room.code}/summary`}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-surface-elevated px-2.5 py-1 text-xs text-muted hover:text-ink"
            title="Session Summary"
          >
            <BarChart3 className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      {/* Main table area */}
      <main className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-3 py-4 sm:px-6">
        {/* Desktop Oval Table */}
        <div className="hidden lg:flex relative h-[540px] w-full max-w-[1040px] items-center justify-center">
          {/* Outer rail */}
          <div className="felt-rail relative flex h-[400px] w-[820px] items-center justify-center rounded-[220px] p-4">
            {/* Inner green felt */}
            <div className="felt-surface flex h-full w-full flex-col items-center justify-center rounded-[205px] px-8">
              {/* Street + Hand info */}
              <div className="text-[10px] font-medium uppercase tracking-[0.24em] text-gold/75">
                {room.status === 'PAUSED'
                  ? 'Game Paused'
                  : hand
                    ? `Hand #${hand.handNumber} · ${hand.street}`
                    : 'Waiting for next hand'}
              </div>

              {/* Main Pot */}
              {hand && (
                <div className="mt-2 flex flex-col items-center gap-1">
                  <div className="rounded-full border border-gold/30 bg-bg/70 px-4 py-1 font-mono text-sm font-semibold text-gold shadow">
                    Pot: {formatChips(hand.pot)}
                  </div>
                  {hand.sidePots.length > 1 && (
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {hand.sidePots.map((sp, i) => (
                        <span
                          key={i}
                          className="rounded-full bg-bg/50 px-2 py-0.5 font-mono text-[10px] text-muted"
                        >
                          {i === 0 ? 'Main' : `Side ${i}`}: {formatChips(sp.amount)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Community Cards */}
              <div className="mt-4 flex h-[96px] items-center justify-center gap-2">
                {Array.from({ length: 5 }, (_, idx) => {
                  const card = hand?.communityCards[idx];
                  return card ? (
                    <PlayingCard key={`${hand?.handNumber}-${idx}`} card={card} size="lg" delay={idx * 0.05} />
                  ) : (
                    <div
                      key={idx}
                      className="h-[96px] w-[68px] rounded-lg border border-dashed border-white/15 bg-black/10"
                    />
                  );
                })}
              </div>

              {/* Subtle latest action ticker */}
              {lastActionFeed.length > 0 && (
                <div className="mt-3 text-[11px] text-ink/70">
                  {lastActionFeed[lastActionFeed.length - 1].text}
                </div>
              )}
            </div>
          </div>

          {/* Positioned seats around oval */}
          {Array.from({ length: room.settings.maxPlayers }, (_, seatIndex) => {
            const occupant = room.players.find((p) => p.seatIndex === seatIndex) ?? null;
            const pos = getVisualSlot(seatIndex);
            return (
              <div
                key={seatIndex}
                className="absolute -translate-x-1/2 -translate-y-1/2"
                style={{ left: pos.left, top: pos.top }}
              >
                <PlayerSeat
                  player={occupant}
                  seatIndex={seatIndex}
                  isMe={occupant?.id === myPlayerId}
                  isDealer={hand?.dealerSeatIndex === seatIndex}
                  isSmallBlind={hand?.smallBlindSeatIndex === seatIndex}
                  isBigBlind={hand?.bigBlindSeatIndex === seatIndex}
                  isActive={Boolean(hand && !hand.isComplete && hand.activeSeatIndex === seatIndex)}
                  turnDeadline={hand?.turnDeadline ?? null}
                  turnTimerSeconds={room.settings.turnTimerSeconds}
                  myHoleCards={privateState?.holeCards ?? []}
                  canClaimSeat={canClaimSeat}
                  onClaimSeat={onSelectSeat}
                />
              </div>
            );
          })}
        </div>

        {/* Mobile / Tablet Intentional Layout */}
        <div className="flex w-full max-w-xl flex-1 flex-col justify-between gap-3 lg:hidden">
          {/* Opponents strip at top */}
          {opponents.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2">
              {opponents.map(({ seatIndex, occupant }) => (
                <PlayerSeat
                  key={seatIndex}
                  player={occupant}
                  seatIndex={seatIndex}
                  isMe={false}
                  isDealer={hand?.dealerSeatIndex === seatIndex}
                  isSmallBlind={hand?.smallBlindSeatIndex === seatIndex}
                  isBigBlind={hand?.bigBlindSeatIndex === seatIndex}
                  isActive={Boolean(hand && !hand.isComplete && hand.activeSeatIndex === seatIndex)}
                  turnDeadline={hand?.turnDeadline ?? null}
                  turnTimerSeconds={room.settings.turnTimerSeconds}
                  myHoleCards={[]}
                  canClaimSeat={canClaimSeat}
                  onClaimSeat={onSelectSeat}
                />
              ))}
            </div>
          )}

          {/* Community cards felt */}
          <div className="felt-surface flex flex-col items-center justify-center rounded-3xl border border-gold/25 px-3 py-4 shadow-xl">
            <div className="text-[10px] font-medium uppercase tracking-[0.2em] text-gold/80">
              {room.status === 'PAUSED'
                ? 'Paused'
                : hand
                  ? `Hand #${hand.handNumber} · ${hand.street}`
                  : 'Waiting'}
            </div>
            {hand && (
              <div className="mt-1.5 flex flex-col items-center gap-1">
                <div className="rounded-full border border-gold/30 bg-bg/75 px-3.5 py-0.5 font-mono text-sm font-semibold text-gold">
                  Pot: {formatChips(hand.pot)}
                </div>
                {hand.sidePots.length > 1 && (
                  <div className="flex flex-wrap justify-center gap-1">
                    {hand.sidePots.map((sp, i) => (
                      <span
                        key={i}
                        className="rounded-full bg-bg/55 px-2 py-0.5 font-mono text-[10px] text-muted"
                      >
                        {i === 0 ? 'Main' : `S${i}`}: {formatChips(sp.amount)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="mt-3 flex items-center justify-center gap-1.5">
              {Array.from({ length: 5 }, (_, idx) => {
                const card = hand?.communityCards[idx];
                return card ? (
                  <PlayingCard key={`${hand?.handNumber}-${idx}`} card={card} size="md" delay={idx * 0.05} />
                ) : (
                  <div
                    key={idx}
                    className="h-[68px] w-12 rounded-lg border border-dashed border-white/15 bg-black/15"
                  />
                );
              })}
            </div>
            {lastActionFeed.length > 0 && (
              <div className="mt-2.5 text-[11px] text-ink/75">
                {lastActionFeed[lastActionFeed.length - 1].text}
              </div>
            )}
          </div>

          {/* Dedicated Hero (Your Seat) right above thumb dock */}
          {me && me.seatIndex !== null && (
            <div className="flex flex-col items-center pt-1">
              <PlayerSeat
                player={me}
                seatIndex={me.seatIndex}
                isMe={true}
                isDealer={hand?.dealerSeatIndex === me.seatIndex}
                isSmallBlind={hand?.smallBlindSeatIndex === me.seatIndex}
                isBigBlind={hand?.bigBlindSeatIndex === me.seatIndex}
                isActive={Boolean(hand && !hand.isComplete && hand.activeSeatIndex === me.seatIndex)}
                turnDeadline={hand?.turnDeadline ?? null}
                turnTimerSeconds={room.settings.turnTimerSeconds}
                myHoleCards={privateState?.holeCards ?? []}
                canClaimSeat={false}
                onClaimSeat={onSelectSeat}
              />
            </div>
          )}
        </div>

        {/* Slide-over chat drawer (bottom sheet on mobile, side panel on desktop) */}
        {showChat && (
          <div className="fixed inset-x-2 bottom-2 z-50 flex h-[50dvh] max-h-[380px] flex-col rounded-2xl border border-white/15 bg-surface/98 shadow-2xl backdrop-blur-md sm:inset-x-auto sm:bottom-auto sm:right-3 sm:top-16 sm:h-[360px] sm:w-72">
            <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2.5">
              <span className="text-xs font-semibold text-ink">Table Chat</span>
              <button
                type="button"
                onClick={() => setShowChat(false)}
                className="rounded-lg p-1 text-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-3 text-xs">
              {chat.length === 0 && (
                <p className="text-center text-muted/70">No messages yet.</p>
              )}
              {chat.map((c) => (
                <div key={c.id}>
                  <span className="font-semibold text-gold">{c.username}: </span>
                  <span className="text-ink/90">{c.message}</span>
                </div>
              ))}
            </div>
            <form onSubmit={handleChatSubmit} className="safe-pb flex gap-1.5 border-t border-white/10 p-2 sm:pb-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Say something…"
                className="flex-1 rounded-lg border border-white/10 bg-bg px-3 py-2 text-base sm:text-xs text-ink outline-none focus:border-gold"
              />
              <button
                type="submit"
                className="rounded-lg bg-gold px-3 text-bg hover:bg-gold/90"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}
      </main>

      {/* Bottom Action Dock */}
      <footer className="safe-pb sticky bottom-0 z-20 mx-auto w-full max-w-3xl bg-bg/85 px-2.5 pt-2 backdrop-blur-sm sm:bg-transparent sm:px-3 sm:pb-4 sm:pt-0 sm:backdrop-blur-none">
        <ActionDock
          legalActions={privateState?.legalActions ?? null}
          pot={hand?.pot ?? 0}
          bigBlind={room.settings.bigBlind}
          isMyTurn={isMyTurn}
          onAction={onAction}
        />
      </footer>

      <HandResultsModal
        result={lastHandResult}
        open={showHandResult}
        onClose={onCloseHandResult}
      />

      <RebuyModal
        open={showRebuy}
        settings={room.settings}
        remainingRebuys={privateState?.remainingRebuys ?? 0}
        onRebuy={onRebuy}
        onClose={() => setShowRebuy(false)}
      />
    </div>
  );
}
