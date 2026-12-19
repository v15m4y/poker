'use client';

import { useState } from 'react';
import type { RoomSettings } from '@poker/shared';
import { formatChips } from '@/lib/api';

interface RebuyModalProps {
  open: boolean;
  settings: RoomSettings;
  remainingRebuys: number;
  onRebuy: (amount: number) => void;
  onClose: () => void;
}

export function RebuyModal({
  open,
  settings,
  remainingRebuys,
  onRebuy,
  onClose,
}: RebuyModalProps) {
  const [amount, setAmount] = useState(settings.startingChips);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl border border-gold/30 bg-surface p-5 shadow-2xl">
        <h3 className="text-base font-semibold text-ink">Virtual Chip Rebuy</h3>
        <p className="mt-1 text-xs text-muted">
          Your stack is zero. Add virtual chips to join the next hand. Remaining rebuys:{' '}
          <span className="font-mono text-gold">{remainingRebuys}</span>
        </p>

        {!settings.rebuyEnabled || remainingRebuys <= 0 ? (
          <div className="mt-4 rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-200">
            Rebuys are unavailable for this table or you have reached the rebuy limit.
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-muted">
                Amount ({formatChips(settings.minBuyIn)} – {formatChips(settings.maxBuyIn)})
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={settings.minBuyIn}
                max={settings.maxBuyIn}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-white/15 bg-bg px-3 py-2.5 font-mono text-base sm:text-sm text-gold outline-none focus:border-gold"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-white/10 py-2 text-xs font-medium text-muted hover:text-ink"
              >
                Later
              </button>
              <button
                type="button"
                onClick={() => {
                  onRebuy(amount);
                  onClose();
                }}
                className="flex-1 rounded-xl bg-gold py-2 text-xs font-semibold text-bg hover:bg-gold/90"
              >
                Rebuy {formatChips(amount)}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
