'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { DEFAULT_ROOM_SETTINGS } from '@poker/shared';
import { apiCreateRoom, saveSession } from '@/lib/api';

export default function CreateRoomPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [startingChips, setStartingChips] = useState<number>(DEFAULT_ROOM_SETTINGS.startingChips);
  const [smallBlind, setSmallBlind] = useState<number>(DEFAULT_ROOM_SETTINGS.smallBlind);
  const [bigBlind, setBigBlind] = useState<number>(DEFAULT_ROOM_SETTINGS.bigBlind);
  const [minBuyIn, setMinBuyIn] = useState<number>(DEFAULT_ROOM_SETTINGS.minBuyIn);
  const [maxBuyIn, setMaxBuyIn] = useState<number>(DEFAULT_ROOM_SETTINGS.maxBuyIn);
  const [turnTimerSeconds, setTurnTimerSeconds] = useState<number>(DEFAULT_ROOM_SETTINGS.turnTimerSeconds);
  const [maxPlayers, setMaxPlayers] = useState<number>(DEFAULT_ROOM_SETTINGS.maxPlayers);
  const [rebuyEnabled, setRebuyEnabled] = useState<boolean>(DEFAULT_ROOM_SETTINGS.rebuyEnabled);
  const [maxRebuys, setMaxRebuys] = useState<number>(DEFAULT_ROOM_SETTINGS.maxRebuys);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await apiCreateRoom(username.trim(), {
        startingChips: Number(startingChips),
        smallBlind: Number(smallBlind),
        bigBlind: Number(bigBlind),
        minBuyIn: Number(minBuyIn),
        maxBuyIn: Number(maxBuyIn),
        turnTimerSeconds: Number(turnTimerSeconds),
        maxPlayers: Number(maxPlayers),
        rebuyEnabled,
        maxRebuys: Number(maxRebuys),
      });
      saveSession({
        roomCode: session.roomCode,
        playerId: session.playerId,
        username: session.username,
        isHost: session.isHost,
        sessionToken: session.sessionToken,
      });
      router.push(`/room/${session.roomCode}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create room');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-4 py-10">
      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to home
      </Link>

      <div className="rounded-2xl border border-white/10 bg-surface p-6 sm:p-8 shadow-2xl">
        <h1 className="text-2xl font-semibold text-ink">Create a Private Room</h1>
        <p className="mt-1 text-xs text-muted">
          Configure table stakes and rules. You will join as both the host and a regular player.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label className="block text-xs font-medium text-muted">Your Username</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={20}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. Alex"
              autoCapitalize="words"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3.5 py-3 text-base sm:text-sm text-ink outline-none focus:border-gold"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-muted">Starting Chips</label>
              <input
                type="number"
                value={startingChips}
                onChange={(e) => setStartingChips(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3.5 py-2.5 font-mono text-sm text-gold outline-none focus:border-gold"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted">Max Players (2–9)</label>
              <input
                type="number"
                min={2}
                max={9}
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3.5 py-2.5 font-mono text-sm text-ink outline-none focus:border-gold"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-muted">Small Blind</label>
              <input
                type="number"
                value={smallBlind}
                onChange={(e) => setSmallBlind(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3.5 py-2.5 font-mono text-sm text-ink outline-none focus:border-gold"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted">Big Blind</label>
              <input
                type="number"
                value={bigBlind}
                onChange={(e) => setBigBlind(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3.5 py-2.5 font-mono text-sm text-ink outline-none focus:border-gold"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-muted">Min Buy-In</label>
              <input
                type="number"
                value={minBuyIn}
                onChange={(e) => setMinBuyIn(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3 py-2.5 font-mono text-sm text-ink outline-none focus:border-gold"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted">Max Buy-In</label>
              <input
                type="number"
                value={maxBuyIn}
                onChange={(e) => setMaxBuyIn(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3 py-2.5 font-mono text-sm text-ink outline-none focus:border-gold"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted">Turn Timer (sec)</label>
              <input
                type="number"
                min={10}
                max={120}
                value={turnTimerSeconds}
                onChange={(e) => setTurnTimerSeconds(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3 py-2.5 font-mono text-sm text-ink outline-none focus:border-gold"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-bg/50 px-4 py-3">
            <label className="flex items-center gap-2.5 text-xs font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={rebuyEnabled}
                onChange={(e) => setRebuyEnabled(e.target.checked)}
                className="h-4 w-4 rounded accent-[#C5A55A]"
              />
              Allow rebuys between hands
            </label>
            {rebuyEnabled && (
              <div className="flex items-center gap-2 text-xs text-muted">
                <span>Max rebuys:</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={maxRebuys}
                  onChange={(e) => setMaxRebuys(Number(e.target.value))}
                  className="w-16 rounded-lg border border-white/15 bg-surface px-2 py-1 text-center font-mono text-ink outline-none focus:border-gold"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gold py-3 text-sm font-semibold text-bg transition-colors hover:bg-gold/90 disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Private Table
          </button>
        </form>
      </div>
    </div>
  );
}
