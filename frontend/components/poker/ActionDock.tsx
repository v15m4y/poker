'use client';

import { useEffect, useState } from 'react';
import type { LegalActions, PlayerActionType } from '@poker/shared';
import { formatChips } from '@/lib/api';

interface ActionDockProps {
  legalActions: LegalActions | null;
  pot: number;
  bigBlind: number;
  isMyTurn: boolean;
  onAction: (type: PlayerActionType, amount?: number) => void;
  disabled?: boolean;
}

export function ActionDock({
  legalActions,
  pot,
  bigBlind,
  isMyTurn,
  onAction,
  disabled = false,
}: ActionDockProps) {
  const canBetOrRaise = Boolean(legalActions && (legalActions.canBet || legalActions.canRaise));
  const minAmount = legalActions?.minRaiseTo ?? bigBlind;
  const maxAmount = legalActions?.maxRaiseTo ?? bigBlind;
  const [betAmount, setBetAmount] = useState<number>(minAmount);

  useEffect(() => {
    if (legalActions) {
      setBetAmount(legalActions.minRaiseTo);
    }
  }, [legalActions?.minRaiseTo, legalActions?.maxRaiseTo, isMyTurn]);

  if (!isMyTurn || !legalActions) {
    return (
      <div className="flex h-14 sm:h-16 items-center justify-center rounded-2xl border border-white/10 bg-surface/85 px-4 text-[11px] sm:text-xs uppercase tracking-widest text-muted backdrop-blur-md">
        Waiting for other players…
      </div>
    );
  }

  const clampBet = (val: number) => Math.max(minAmount, Math.min(maxAmount, Math.round(val)));

  const quickAmounts = [
    { label: 'Min', value: minAmount },
    { label: '½ Pot', value: clampBet(Math.max(pot * 0.5, minAmount)) },
    { label: 'Pot', value: clampBet(Math.max(pot, minAmount)) },
    { label: 'All-In', value: maxAmount },
  ];

  const handleBetRaise = () => {
    if (legalActions.canBet) {
      onAction('BET', clampBet(betAmount));
    } else if (legalActions.canRaise) {
      onAction('RAISE', clampBet(betAmount));
    }
  };

  return (
    <div className="flex flex-col gap-2.5 sm:gap-3 rounded-2xl border border-gold/25 bg-surface/95 p-3 shadow-2xl backdrop-blur-md sm:p-4">
      {canBetOrRaise && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <div className="flex flex-1 items-center gap-3">
            <input
              type="range"
              className="poker-slider flex-1"
              min={minAmount}
              max={maxAmount}
              step={Math.max(1, Math.min(bigBlind, Math.floor((maxAmount - minAmount) / 20) || 1))}
              value={clampBet(betAmount)}
              onChange={(e) => setBetAmount(Number(e.target.value))}
            />
            <input
              type="number"
              inputMode="numeric"
              className="w-24 rounded-lg border border-white/15 bg-bg px-2.5 py-2 sm:py-1.5 text-right font-mono text-base sm:text-sm font-semibold text-gold outline-none focus:border-gold"
              min={minAmount}
              max={maxAmount}
              value={betAmount}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v)) setBetAmount(v);
              }}
              onBlur={() => setBetAmount((v) => clampBet(v))}
            />
          </div>
          <div className="flex gap-1.5">
            {quickAmounts.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => setBetAmount(q.value)}
                className="flex-1 sm:flex-none rounded-lg border border-white/10 bg-surface-elevated px-2.5 py-2 sm:py-1 text-xs sm:text-[11px] font-medium text-muted transition-colors active:bg-white/10 hover:border-gold/40 hover:text-ink"
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-end">
        <button
          type="button"
          disabled={disabled || !legalActions.canFold}
          onClick={() => onAction('FOLD')}
          className="min-h-[48px] sm:min-h-0 rounded-xl border border-white/10 bg-[#2A1D1D] px-5 py-2.5 text-sm font-semibold text-[#E8B4B4] transition-colors active:bg-[#3A2424] hover:bg-[#3A2424] disabled:opacity-40"
        >
          Fold
        </button>

        {legalActions.canCheck ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction('CHECK')}
            className="min-h-[48px] sm:min-h-0 rounded-xl border border-white/15 bg-surface-elevated px-5 py-2.5 text-sm font-semibold text-ink transition-colors active:bg-white/15 hover:bg-white/10 disabled:opacity-40"
          >
            Check
          </button>
        ) : (
          <button
            type="button"
            disabled={disabled || !legalActions.canCall}
            onClick={() => onAction('CALL')}
            className="min-h-[48px] sm:min-h-0 rounded-xl border border-white/15 bg-surface-elevated px-5 py-2.5 text-sm font-semibold text-ink transition-colors active:bg-white/15 hover:bg-white/10 disabled:opacity-40"
          >
            Call <span className="font-mono text-gold">{formatChips(legalActions.callAmount)}</span>
          </button>
        )}

        {canBetOrRaise && (
          <button
            type="button"
            disabled={disabled}
            onClick={handleBetRaise}
            className="min-h-[48px] sm:min-h-0 rounded-xl bg-gold px-5 py-2.5 text-sm font-semibold text-bg transition-colors active:bg-gold/80 hover:bg-gold/90 disabled:opacity-40"
          >
            {legalActions.canBet ? 'Bet' : 'Raise'}{' '}
            <span className="font-mono">{formatChips(clampBet(betAmount))}</span>
          </button>
        )}

        {legalActions.canAllIn && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction('ALL_IN')}
            className="min-h-[48px] sm:min-h-0 rounded-xl border border-gold/50 bg-gold/15 px-5 py-2.5 text-sm font-semibold text-gold transition-colors active:bg-gold/30 hover:bg-gold/25 disabled:opacity-40"
          >
            All-In <span className="font-mono">{formatChips(legalActions.allInAmount)}</span>
          </button>
        )}
      </div>
    </div>
  );
}
