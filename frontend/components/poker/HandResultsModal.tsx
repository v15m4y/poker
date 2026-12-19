'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { Award, CheckCircle2, X } from 'lucide-react';
import type { HandResult } from '@poker/shared';
import { formatChips } from '@/lib/api';
import { PlayingCard } from './PlayingCard';

interface HandResultsModalProps {
  result: HandResult | null;
  open: boolean;
  onClose: () => void;
}

export function HandResultsModal({ result, open, onClose }: HandResultsModalProps) {
  return (
    <AnimatePresence>
      {open && result && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.2 }}
            className="w-full max-w-lg rounded-2xl border border-gold/30 bg-surface p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-gold" />
                <div>
                  <h3 className="text-base font-semibold text-ink">
                    Hand #{result.handNumber} Complete
                  </h3>
                  <p className="text-xs text-muted">
                    Total pot:{' '}
                    <span className="font-mono text-gold">{formatChips(result.totalPot)}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-muted hover:bg-white/10 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {result.communityCards.length > 0 && (
              <div className="mt-4 flex justify-center gap-1.5 rounded-xl bg-felt-dark/60 py-3">
                {result.communityCards.map((c, i) => (
                  <PlayingCard key={i} card={c} size="sm" />
                ))}
              </div>
            )}

            <div className="mt-4 space-y-2">
              {result.awards.map((award, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-xl border border-gold/20 bg-surface-elevated px-3.5 py-2.5"
                >
                  <div>
                    <div className="text-sm font-semibold text-ink">
                      {award.username}
                      {result.awards.length > 1 && (
                        <span className="ml-2 text-[10px] uppercase tracking-wider text-muted">
                          Pot #{award.potIndex + 1}
                        </span>
                      )}
                      {award.isOddChip && (
                        <span className="ml-1.5 rounded bg-gold/20 px-1.5 py-0.5 text-[9px] text-gold">
                          +1 odd chip
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted">
                      {award.hand ? award.hand.description : 'Won uncontested'}
                    </div>
                  </div>
                  <div className="font-mono text-sm font-semibold text-gold">
                    +{formatChips(award.amount)}
                  </div>
                </div>
              ))}
            </div>

            {result.showdownPlayers.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-white/10 pt-3">
                <div className="text-[11px] font-medium uppercase tracking-wider text-muted">
                  Showdown Hands
                </div>
                {result.showdownPlayers.map((sp) => (
                  <div
                    key={sp.playerId}
                    className="flex items-center justify-between rounded-lg bg-bg/60 px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex gap-1">
                        {sp.cards.map((c, i) => (
                          <PlayingCard key={i} card={c} size="sm" />
                        ))}
                      </div>
                      <div>
                        <div className="text-xs font-medium text-ink">{sp.username}</div>
                        <div className="text-[11px] text-muted">{sp.evaluation.description}</div>
                      </div>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        sp.netChange > 0
                          ? 'text-emerald-400'
                          : sp.netChange < 0
                            ? 'text-red-400'
                            : 'text-muted'
                      }`}
                    >
                      {sp.netChange >= 0 ? `+${formatChips(sp.netChange)}` : formatChips(sp.netChange)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 flex items-center justify-between text-[11px] text-muted">
              <span className="flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                {result.reconciled
                  ? `Reconciled (${formatChips(result.totalChipsAfter)} chips)`
                  : 'Reconciliation warning'}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-ink hover:bg-white/15"
              >
                Continue
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
