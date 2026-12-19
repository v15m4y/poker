'use client';

import { useEffect, useState } from 'react';
import type { Card, PublicPlayer } from '@poker/shared';
import { formatChips } from '@/lib/api';
import { PlayingCard } from './PlayingCard';

interface PlayerSeatProps {
  player: PublicPlayer | null;
  seatIndex: number;
  isMe: boolean;
  isDealer: boolean;
  isSmallBlind: boolean;
  isBigBlind: boolean;
  isActive: boolean;
  turnDeadline: number | null;
  turnTimerSeconds: number;
  myHoleCards: Card[];
  canClaimSeat: boolean;
  onClaimSeat: (seatIndex: number) => void;
}

export function PlayerSeat({
  player,
  seatIndex,
  isMe,
  isDealer,
  isSmallBlind,
  isBigBlind,
  isActive,
  turnDeadline,
  turnTimerSeconds,
  myHoleCards,
  canClaimSeat,
  onClaimSeat,
}: PlayerSeatProps) {
  const [timeLeft, setTimeLeft] = useState<number>(0);

  useEffect(() => {
    if (!isActive || !turnDeadline) {
      setTimeLeft(0);
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, (turnDeadline - Date.now()) / 1000);
      setTimeLeft(remaining);
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [isActive, turnDeadline]);

  if (!player) {
    return (
      <button
        type="button"
        disabled={!canClaimSeat}
        onClick={() => onClaimSeat(seatIndex)}
        className={`flex h-[74px] w-[116px] sm:w-[132px] flex-col items-center justify-center rounded-xl border border-dashed transition-colors ${
          canClaimSeat
            ? 'border-gold/35 bg-surface/60 text-gold/80 hover:border-gold hover:bg-surface/90 cursor-pointer'
            : 'border-white/10 bg-surface/30 text-muted/40 cursor-default'
        }`}
      >
        <span className="text-[11px] font-medium uppercase tracking-wider">Seat {seatIndex + 1}</span>
        {canClaimSeat && <span className="mt-0.5 text-[10px] text-muted">Sit here</span>}
      </button>
    );
  }

  const initials = player.username
    .split(/\s+/)
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const progress = turnTimerSeconds > 0 ? Math.min(1, timeLeft / turnTimerSeconds) : 0;
  const isLowTime = isActive && timeLeft > 0 && timeLeft <= 7;

  const cardsToShow: { card?: Card; faceDown?: boolean }[] = [];
  if (isMe && myHoleCards.length > 0 && !player.isFolded) {
    for (const c of myHoleCards) cardsToShow.push({ card: c });
  } else if (player.revealedCards && player.revealedCards.length > 0) {
    for (const c of player.revealedCards) cardsToShow.push({ card: c });
  } else if (player.holeCardCount > 0 && !player.isFolded) {
    for (let i = 0; i < player.holeCardCount; i++) cardsToShow.push({ faceDown: true });
  }

  return (
    <div className="relative flex flex-col items-center select-none">
      {/* Hole cards above seat */}
      {cardsToShow.length > 0 && (
        <div className="flex -space-x-2 mb-[-10px] z-10">
          {cardsToShow.map((item, idx) => (
            <PlayingCard
              key={idx}
              card={item.card}
              faceDown={item.faceDown}
              size={isMe ? 'md' : 'sm'}
              delay={idx * 0.06}
            />
          ))}
        </div>
      )}

      {/* Main seat card */}
      <div
        className={[
          'relative z-20 flex w-[124px] sm:w-[144px] flex-col rounded-xl border px-2.5 py-2 backdrop-blur-sm transition-all',
          isActive
            ? 'border-gold bg-[#1F2723]/95 shadow-[0_0_24px_rgba(197,165,90,0.28)]'
            : 'border-white/10 bg-surface/95 shadow-lg',
          player.isFolded ? 'opacity-50' : '',
          !player.isConnected ? 'border-dashed border-amber-500/50' : '',
        ].join(' ')}
      >
        <div className="flex items-center gap-2">
          <div
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
              isMe ? 'bg-gold/20 text-gold border border-gold/40' : 'bg-white/10 text-ink'
            }`}
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <span className="truncate text-xs font-medium text-ink">{player.username}</span>
              {player.isHost && (
                <span className="text-[9px] uppercase tracking-wide text-gold/80">H</span>
              )}
            </div>
            <div className="font-mono text-[11px] font-semibold text-gold">
              {formatChips(player.chips)}
            </div>
          </div>
        </div>

        {/* Status / last action row */}
        <div className="mt-1 flex items-center justify-between text-[10px]">
          <span className="truncate uppercase tracking-wider text-muted">
            {!player.isConnected
              ? 'Reconnecting'
              : player.isFolded
                ? 'Folded'
                : player.isAllIn
                  ? 'All-In'
                  : player.lastAction
                    ? player.lastAction.type === 'CHECK' || player.lastAction.type === 'FOLD'
                      ? player.lastAction.type
                      : `${player.lastAction.type} ${formatChips(player.lastAction.amount)}`
                    : player.chips === 0
                      ? 'Needs Rebuy'
                      : 'Waiting'}
          </span>
          {isActive && (
            <span className={`font-mono font-semibold ${isLowTime ? 'text-red-400' : 'text-gold'}`}>
              {Math.ceil(timeLeft)}s
            </span>
          )}
        </div>

        {/* Countdown bar */}
        {isActive && (
          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full transition-all duration-100 ${isLowTime ? 'bg-red-400' : 'bg-gold'}`}
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        )}

        {/* Dealer / SB / BB badges */}
        <div className="absolute -top-2 -right-2 flex gap-1">
          {isDealer && (
            <span
              title="Dealer Button"
              className="flex h-5 w-5 items-center justify-center rounded-full border border-gold bg-ink text-[10px] font-bold text-bg shadow"
            >
              D
            </span>
          )}
          {isSmallBlind && (
            <span
              title="Small Blind"
              className="flex h-5 min-w-5 items-center justify-center rounded-full bg-surface-elevated border border-white/20 px-1 text-[9px] font-bold text-ink shadow"
            >
              SB
            </span>
          )}
          {isBigBlind && (
            <span
              title="Big Blind"
              className="flex h-5 min-w-5 items-center justify-center rounded-full bg-gold/90 px-1 text-[9px] font-bold text-bg shadow"
            >
              BB
            </span>
          )}
        </div>
      </div>

      {/* Current street bet pill */}
      {player.currentBet > 0 && (
        <div className="mt-1.5 rounded-full border border-gold/30 bg-bg/90 px-2.5 py-0.5 font-mono text-[11px] font-medium text-gold shadow">
          {formatChips(player.currentBet)}
        </div>
      )}
    </div>
  );
}
