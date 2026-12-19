import type {
  AuthSessionResponse,
  ChipTransactionView,
  HandResult,
  PublicRoomState,
  RoomSessionSummary,
  RoomSettings,
} from '@poker/shared';

export function getBackendUrl(): string {
  const configured = process.env.NEXT_PUBLIC_BACKEND_URL?.trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (typeof window !== 'undefined') {
    const { protocol, hostname } = window.location;
    // In local / LAN dev (http://localhost:3000 or http://192.168.x.x:3000), talk to port 4000 on the same host
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.endsWith('.local') ||
      /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(hostname)
    ) {
      return `${protocol}//${hostname}:4000`;
    }
    // Production deployment without NEXT_PUBLIC_BACKEND_URL configured
    return `${protocol}//${hostname}`;
  }
  return 'http://localhost:4000';
}

export function isBackendUrlMissingInProd(): boolean {
  if (process.env.NEXT_PUBLIC_BACKEND_URL?.trim()) return false;
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return !(
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h.endsWith('.local') ||
    /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(h)
  );
}

export const BACKEND_URL = getBackendUrl();

export interface StoredSession {
  roomCode: string;
  playerId: string;
  username: string;
  isHost: boolean;
  sessionToken: string;
}

const storageKey = (code: string) => `ppc_session_${code.toUpperCase()}`;

export function saveSession(session: StoredSession): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(storageKey(session.roomCode), JSON.stringify(session));
}

export function loadSession(code: string): StoredSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(storageKey(code));
    if (!raw) return null;
    return JSON.parse(raw) as StoredSession;
  } catch {
    return null;
  }
}

export function clearSession(code: string): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(storageKey(code));
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (isBackendUrlMissingInProd()) {
    throw new Error(
      'Backend server URL is not configured. Set NEXT_PUBLIC_BACKEND_URL in Vercel Environment Variables to your Render/Railway backend URL and redeploy.',
    );
  }
  const res = await fetch(`${getBackendUrl()}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function apiCreateRoom(
  username: string,
  settings: RoomSettings,
): Promise<AuthSessionResponse> {
  return request<AuthSessionResponse>('/api/rooms', {
    method: 'POST',
    body: JSON.stringify({ username, settings }),
  });
}

export async function apiJoinRoom(roomCode: string, username: string): Promise<AuthSessionResponse> {
  return request<AuthSessionResponse>(`/api/rooms/${roomCode.toUpperCase()}/join`, {
    method: 'POST',
    body: JSON.stringify({ username }),
  });
}

export async function apiGetRoom(roomCode: string): Promise<PublicRoomState> {
  return request<PublicRoomState>(`/api/rooms/${roomCode.toUpperCase()}`);
}

export async function apiVerifySession(
  roomCode: string,
  sessionToken: string,
): Promise<{ room: PublicRoomState; playerId: string; isHost: boolean; username: string }> {
  return request(`/api/rooms/${roomCode.toUpperCase()}/session`, {
    headers: { 'x-session-token': sessionToken },
  });
}

export async function apiGetSummary(roomCode: string): Promise<RoomSessionSummary> {
  return request<RoomSessionSummary>(`/api/rooms/${roomCode.toUpperCase()}/summary`);
}

export async function apiGetLedger(
  roomCode: string,
): Promise<{ transactions: ChipTransactionView[] }> {
  return request(`/api/rooms/${roomCode.toUpperCase()}/ledger`);
}

export async function apiGetHistory(roomCode: string): Promise<{ hands: HandResult[] }> {
  return request(`/api/rooms/${roomCode.toUpperCase()}/history`);
}

export function formatChips(amount: number): string {
  return amount.toLocaleString('en-US');
}
