'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2 } from 'lucide-react';
import type { ChipTransactionView, RoomSessionSummary } from '@poker/shared';
import { apiGetLedger, apiGetSummary, formatChips } from '@/lib/api';

export default function SummaryPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const roomCode = code.toUpperCase();

  const [summary, setSummary] = useState<RoomSessionSummary | null>(null);
  const [ledger, setLedger] = useState<ChipTransactionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'summary' | 'hands' | 'ledger'>('summary');

  useEffect(() => {
    Promise.all([apiGetSummary(roomCode), apiGetLedger(roomCode)])
      .then(([s, l]) => {
        setSummary(s);
        setLedger(l.transactions.slice().reverse());
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load summary'))
      .finally(() => setLoading(false));
  }, [roomCode]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted">
        <Loader2 className="h-5 w-5 animate-spin text-gold" />
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4 text-center">
        <p className="text-sm text-muted">{error || 'Summary unavailable'}</p>
        <Link href="/" className="mt-4 rounded-xl bg-gold px-4 py-2 text-xs font-semibold text-bg">
          Home
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-screen max-w-5xl px-4 py-8">
      <div className="flex items-center justify-between">
        <Link
          href={`/room/${roomCode}`}
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to room {roomCode}
        </Link>
        <span className="font-mono text-xs text-gold">
          {summary.handsPlayed} hands · {formatChips(summary.totalChipsInPlay)} chips in play
        </span>
      </div>

      <h1 className="mt-6 text-2xl font-semibold text-ink">Session Summary</h1>
      <p className="mt-1 text-xs text-muted">
        Virtual chip standings, completed hands, and auditable transaction ledger for room{' '}
        <span className="font-mono text-ink">{roomCode}</span>.
      </p>

      <div className="mt-6 flex gap-2 border-b border-white/10 pb-3">
        {(['summary', 'hands', 'ledger'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium capitalize transition-colors ${
              tab === t
                ? 'bg-gold text-bg'
                : 'border border-white/10 bg-surface text-muted hover:text-ink'
            }`}
          >
            {t === 'summary' ? 'Player Standings' : t === 'hands' ? 'Hand History' : 'Chip Ledger'}
          </button>
        ))}
      </div>

      {tab === 'summary' && (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-white/10 bg-surface">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-[10px] uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3 text-right">Hands</th>
                <th className="px-4 py-3 text-right">Won</th>
                <th className="px-4 py-3 text-right">Buy-In</th>
                <th className="px-4 py-3 text-right">Current Stack</th>
                <th className="px-4 py-3 text-right">Net</th>
                <th className="px-4 py-3 text-right">Biggest Pot</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {summary.players
                .slice()
                .sort((a, b) => b.netProfit - a.netProfit)
                .map((p) => (
                  <tr key={p.playerId}>
                    <td className="px-4 py-3 font-medium text-ink">
                      {p.username}
                      {p.isHost && (
                        <span className="ml-1.5 rounded bg-gold/15 px-1.5 py-0.5 text-[9px] uppercase text-gold">
                          Host
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-muted">{p.handsPlayed}</td>
                    <td className="px-4 py-3 text-right font-mono text-muted">{p.handsWon}</td>
                    <td className="px-4 py-3 text-right font-mono text-muted">
                      {formatChips(p.totalBuyIn)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-ink">
                      {formatChips(p.currentChips)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold ${
                        p.netProfit > 0
                          ? 'text-emerald-400'
                          : p.netProfit < 0
                            ? 'text-red-400'
                            : 'text-muted'
                      }`}
                    >
                      {p.netProfit >= 0 ? `+${formatChips(p.netProfit)}` : formatChips(p.netProfit)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-gold">
                      {formatChips(p.biggestPotWon)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'hands' && (
        <div className="mt-4 space-y-3">
          {summary.recentHands.length === 0 && (
            <p className="text-xs text-muted">No completed hands yet.</p>
          )}
          {summary.recentHands.map((h) => (
            <div
              key={h.handNumber}
              className="rounded-2xl border border-white/10 bg-surface p-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ink">Hand #{h.handNumber}</span>
                <span className="font-mono text-gold">Pot: {formatChips(h.totalPot)}</span>
              </div>
              <div className="mt-2 space-y-1">
                {h.awards.map((a, i) => (
                  <div key={i} className="flex justify-between text-muted">
                    <span>
                      <strong className="text-ink">{a.username}</strong> —{' '}
                      {a.hand ? a.hand.description : 'Uncontested'}
                    </span>
                    <span className="font-mono text-emerald-400">+{formatChips(a.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'ledger' && (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-white/10 bg-surface">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-[10px] uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {ledger.map((tx) => (
                <tr key={tx.id}>
                  <td className="px-4 py-2.5 font-medium text-ink">{tx.username}</td>
                  <td className="px-4 py-2.5 font-mono text-[10px] text-muted">{tx.type}</td>
                  <td className="px-4 py-2.5 text-muted">{tx.description}</td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono font-semibold ${
                      tx.amount >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {tx.amount >= 0 ? `+${formatChips(tx.amount)}` : formatChips(tx.amount)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-ink">
                    {formatChips(tx.balanceAfter)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
