import type { BlackjackAuthResponse, BlackjackRoomState } from '@poker/shared';
import { getBackendUrl, isBackendUrlMissingInProd } from './api';

export interface StoredBjSession {
  roomCode: string;
  playerId: string;
  username: string;
  isHouse: boolean;
  sessionToken: string;
}

const bjKey = (code: string) => `ppc_bj_session_${code.toUpperCase()}`;

export function saveBjSession(s: StoredBjSession): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(bjKey(s.roomCode), JSON.stringify(s));
}

export function loadBjSession(code: string): StoredBjSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(bjKey(code));
    return raw ? (JSON.parse(raw) as StoredBjSession) : null;
  } catch {
    return null;
  }
}

export function clearBjSession(code: string): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(bjKey(code));
}

async function bjRequest<T>(path: string, init?: RequestInit): Promise<T> {
  if (isBackendUrlMissingInProd()) {
    throw new Error('Backend server URL is not configured (NEXT_PUBLIC_BACKEND_URL).');
  }
  const res = await fetch(`${getBackendUrl()}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export function apiBjCreateRoom(input: {
  username: string;
  startingChips: number;
  houseStartingChips: number;
  minBet: number;
  maxBet: number;
}): Promise<BlackjackAuthResponse> {
  return bjRequest('/api/blackjack/rooms', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function apiBjJoinRoom(roomCode: string, username: string): Promise<BlackjackAuthResponse> {
  return bjRequest(`/api/blackjack/rooms/${roomCode.toUpperCase()}/join`, {
    method: 'POST',
    body: JSON.stringify({ username }),
  });
}

export function apiBjVerifySession(
  roomCode: string,
  sessionToken: string,
): Promise<{ room: BlackjackRoomState; playerId: string; username: string; isHouse: boolean }> {
  return bjRequest(`/api/blackjack/rooms/${roomCode.toUpperCase()}/session`, {
    headers: { 'x-session-token': sessionToken },
  });
}
