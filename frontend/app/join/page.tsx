'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { apiJoinRoom, saveSession } from '@/lib/api';

function JoinRoomForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [roomCode, setRoomCode] = useState((params.get('code') ?? '').toUpperCase().slice(0, 6));
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const code = roomCode.trim().toUpperCase();
      const session = await apiJoinRoom(code, username.trim());
      saveSession({
        roomCode: session.roomCode,
        playerId: session.playerId,
        username: session.username,
        isHost: session.isHost,
        sessionToken: session.sessionToken,
      });
      router.push(`/room/${session.roomCode}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join room');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to home
      </Link>

      <div className="rounded-2xl border border-white/10 bg-surface p-6 sm:p-8 shadow-2xl">
        <h1 className="text-2xl font-semibold text-ink">Join a Room</h1>
        <p className="mt-1 text-xs text-muted">
          Enter your display name and the 6-character code shared by your host.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-muted">Username</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={20}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. Sam"
              autoCapitalize="words"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3.5 py-3 text-base sm:text-sm text-ink outline-none focus:border-gold"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-muted">Room Code</label>
            <input
              type="text"
              required
              minLength={6}
              maxLength={6}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
              placeholder="ABC234"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-bg px-3.5 py-2.5 font-mono text-lg tracking-[0.22em] text-gold outline-none focus:border-gold"
            />
          </div>

          <button
            type="submit"
            disabled={loading || roomCode.length !== 6}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gold py-3 text-sm font-semibold text-bg transition-colors hover:bg-gold/90 disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Join Table
          </button>
        </form>
      </div>
    </div>
  );
}

export default function JoinRoomPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-muted">
          Loading…
        </div>
      }
    >
      <JoinRoomForm />
    </Suspense>
  );
}
