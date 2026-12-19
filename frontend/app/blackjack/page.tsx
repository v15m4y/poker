'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Crown, Loader2, Users } from 'lucide-react';
import { apiBjCreateRoom, apiBjJoinRoom, saveBjSession } from '@/lib/blackjackApi';

function BlackjackHub() {
  const router = useRouter();
  const params = useSearchParams();
  const prefillCode = (params.get('code') ?? '').toUpperCase().slice(0, 6);

  const [mode, setMode] = useState<'join' | 'house'>(prefillCode ? 'join' : 'house');
  const [username, setUsername] = useState('');
  const [roomCode, setRoomCode] = useState(prefillCode);
  const [startingChips, setStartingChips] = useState(5000);
  const [houseStartingChips, setHouseStartingChips] = useState(50000);
  const [minBet, setMinBet] = useState(100);
  const [maxBet, setMaxBet] = useState(5000);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await apiBjCreateRoom({
        username: username.trim(),
        startingChips: Number(startingChips),
        houseStartingChips: Number(houseStartingChips),
        minBet: Number(minBet),
        maxBet: Number(maxBet),
      });
      saveBjSession({
        roomCode: session.roomCode,
        playerId: session.playerId,
        username: session.username,
        isHouse: session.isHouse,
        sessionToken: session.sessionToken,
      });
      router.push(`/blackjack/${session.roomCode}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create Blackjack table');
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const code = roomCode.trim().toUpperCase();
      const session = await apiBjJoinRoom(code, username.trim());
      saveBjSession({
        roomCode: session.roomCode,
        playerId: session.playerId,
        username: session.username,
        isHouse: session.isHouse,
        sessionToken: session.sessionToken,
      });
      router.push(`/blackjack/${session.roomCode}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join Blackjack table');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-4 py-8">
      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Private Poker Club
      </Link>

      <div className="rounded-2xl border border-white/10 bg-surface p-6 shadow-2xl sm:p-8">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[11px] font-medium text-gold">
          ♠ 21 · House vs Friends
        </div>
        <h1 className="mt-3 text-2xl font-semibold text-ink">Blackjack Table</h1>
        <p className="mt-1 text-xs text-muted">
          One friend plays as the <strong className="text-ink">House (Dealer)</strong> and everyone
          else bets against them with virtual chips.
        </p>

        {/* Mode toggle */}
        <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl bg-bg p-1">
          <button
            type="button"
            onClick={() => {
              setMode('house');
              setError(null);
            }}
            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'house' ? 'bg-gold text-bg' : 'text-muted hover:text-ink'
            }`}
          >
            <Crown className="h-3.5 w-3.5" />
            Be the House
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('join');
              setError(null);
            }}
            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'join' ? 'bg-gold text-bg' : 'text-muted hover:text-ink'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Join as Player
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            {error}
          </div>
        )}

        {mode === 'house' ? (
          <form onSubmit={handleCreate} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-muted">Your Username (House)</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={20}
                autoCapitalize="words"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. Dealer Dan"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3.5 py-3 text-base sm:text-sm text-ink outline-none focus:border-gold"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-muted">Player Chips</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={startingChips}
                  onChange={(e) => setStartingChips(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3 py-2.5 font-mono text-base sm:text-sm text-gold outline-none focus:border-gold"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted">House Bankroll</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={houseStartingChips}
                  onChange={(e) => setHouseStartingChips(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3 py-2.5 font-mono text-base sm:text-sm text-gold outline-none focus:border-gold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-muted">Min Bet</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={minBet}
                  onChange={(e) => setMinBet(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3 py-2.5 font-mono text-base sm:text-sm text-ink outline-none focus:border-gold"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted">Max Bet</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={maxBet}
                  onChange={(e) => setMaxBet(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3 py-2.5 font-mono text-base sm:text-sm text-ink outline-none focus:border-gold"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gold py-3 text-sm font-semibold text-bg hover:bg-gold/90 disabled:opacity-50"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Blackjack Table
            </button>
          </form>
        ) : (
          <form onSubmit={handleJoin} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-muted">Your Username</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={20}
                autoCapitalize="words"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. Sam"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3.5 py-3 text-base sm:text-sm text-ink outline-none focus:border-gold"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted">Table Code</label>
              <input
                type="text"
                required
                minLength={6}
                maxLength={6}
                value={roomCode}
                onChange={(e) =>
                  setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                }
                placeholder="ABC234"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3.5 py-3 font-mono text-lg tracking-[0.22em] text-gold outline-none focus:border-gold"
              />
            </div>

            <button
              type="submit"
              disabled={loading || roomCode.length !== 6}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gold py-3 text-sm font-semibold text-bg hover:bg-gold/90 disabled:opacity-50"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Join Table
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function BlackjackPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center text-sm text-muted">
          Loading…
        </div>
      }
    >
      <BlackjackHub />
    </Suspense>
  );
}
