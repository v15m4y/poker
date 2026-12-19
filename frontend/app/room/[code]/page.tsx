'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, AlertCircle } from 'lucide-react';
import { apiVerifySession, clearSession, loadSession, type StoredSession } from '@/lib/api';
import { usePokerSocket } from '@/hooks/usePokerSocket';
import { usePokerStore } from '@/stores/usePokerStore';
import { LobbyView } from '@/components/lobby/LobbyView';
import { PokerTable } from '@/components/poker/PokerTable';

export default function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const roomCode = code.toUpperCase();
  const router = useRouter();

  const [session, setSession] = useState<StoredSession | null>(null);
  const [checking, setChecking] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const {
    room,
    privateState,
    lastHandResult,
    showHandResult,
    connected,
    connectionError,
    toast,
    roomClosed,
    setRoom,
    setShowHandResult,
    setToast,
  } = usePokerStore();

  useEffect(() => {
    let active = true;
    const stored = loadSession(roomCode);
    if (!stored) {
      setChecking(false);
      router.replace(`/join?code=${roomCode}`);
      return;
    }

    apiVerifySession(roomCode, stored.sessionToken)
      .then((res) => {
        if (!active) return;
        setSession(stored);
        setRoom(res.room);
      })
      .catch((err) => {
        if (!active) return;
        clearSession(roomCode);
        setAuthError(err instanceof Error ? err.message : 'Session expired or room not found');
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, [roomCode, router, setRoom]);

  // Auto-dismiss toast notifications
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast, setToast]);

  const actions = usePokerSocket(roomCode, session?.sessionToken ?? null);

  if (checking) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-muted">
        <Loader2 className="h-6 w-6 animate-spin text-gold" />
        <p className="text-xs uppercase tracking-widest">Connecting to room {roomCode}…</p>
      </div>
    );
  }

  if (authError || !session) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4 text-center">
        <AlertCircle className="h-8 w-8 text-amber-400" />
        <h1 className="mt-4 text-lg font-semibold text-ink">Unable to Enter Room</h1>
        <p className="mt-2 text-xs text-muted">{authError || 'Please join this room first.'}</p>
        <div className="mt-6 flex gap-3">
          <Link
            href={`/join?code=${roomCode}`}
            className="rounded-xl bg-gold px-5 py-2.5 text-xs font-semibold text-bg"
          >
            Join Room
          </Link>
          <Link
            href="/"
            className="rounded-xl border border-white/15 px-5 py-2.5 text-xs font-medium text-ink"
          >
            Home
          </Link>
        </div>
      </div>
    );
  }

  if (roomClosed || room?.status === 'CLOSED') {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4 text-center">
        <h1 className="text-2xl font-semibold text-ink">Room Closed</h1>
        <p className="mt-2 text-xs text-muted">
          The host has closed room <span className="font-mono text-gold">{roomCode}</span>.
        </p>
        <div className="mt-6 flex gap-3">
          <Link
            href={`/room/${roomCode}/summary`}
            className="rounded-xl bg-gold px-5 py-2.5 text-xs font-semibold text-bg"
          >
            View Session Summary
          </Link>
          <Link
            href="/"
            className="rounded-xl border border-white/15 px-5 py-2.5 text-xs font-medium text-ink"
          >
            Home
          </Link>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="flex min-h-screen items-center justify-center text-xs text-muted">
        Loading table state…
      </div>
    );
  }

  return (
    <>
      {toast && (
        <div className="fixed top-4 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-amber-400/30 bg-surface px-4 py-2 text-xs text-amber-200 shadow-2xl">
          {toast}
        </div>
      )}

      {connectionError && !connected && (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-red-400/30 bg-surface px-4 py-2 text-xs text-red-200 shadow-2xl">
          Connection issue: {connectionError}
        </div>
      )}

      {room.status === 'LOBBY' ? (
        <LobbyView
          room={room}
          myPlayerId={session.playerId}
          isHost={session.isHost}
          connected={connected}
          onSelectSeat={(seatIndex) => void actions.selectSeat(seatIndex)}
          onLeaveSeat={() => void actions.leaveSeat()}
          onToggleReady={(ready) => void actions.setReady(ready)}
          onStartGame={() => void actions.startGame()}
          onCloseRoom={() => void actions.closeRoom()}
        />
      ) : (
        <PokerTable
          room={room}
          myPlayerId={session.playerId}
          isHost={session.isHost}
          privateState={privateState}
          connected={connected}
          lastHandResult={lastHandResult}
          showHandResult={showHandResult}
          onCloseHandResult={() => setShowHandResult(false)}
          onSelectSeat={(seatIndex) => void actions.selectSeat(seatIndex)}
          onAction={(type, amount) => void actions.sendAction(type, amount)}
          onRebuy={(amount) => void actions.rebuy(amount)}
          onStartGame={() => void actions.startGame()}
          onPauseGame={() => void actions.pauseGame()}
          onCloseRoom={() => void actions.closeRoom()}
          onSendChat={(msg) => void actions.sendChat(msg)}
        />
      )}
    </>
  );
}
