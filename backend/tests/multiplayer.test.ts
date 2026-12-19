import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { io as ioClient, type Socket } from 'socket.io-client';
import type {
  AuthSessionResponse,
  PrivatePlayerPayload,
  PublicRoomState,
  SocketAck,
} from '@poker/shared';
import { createPokerServer } from '../src/index.js';

function emitAck<T = unknown>(socket: Socket, event: string, payload?: unknown): Promise<SocketAck<T>> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: SocketAck<T>) => resolve(res));
  });
}

function connectPlayer(url: string, roomCode: string, sessionToken: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = ioClient(url, {
      transports: ['websocket'],
      auth: { roomCode, sessionToken },
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Socket connect timeout'));
    }, 5000);
    socket.on('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function waitFor<T>(predicate: () => T | undefined | false, timeoutMs = 4000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = predicate();
    if (val) return val;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('Timed out waiting for condition');
}

describe('Real-time Multiplayer Socket.IO Integration', () => {
  const server = createPokerServer({ corsOrigin: '*', showdownDisplayMs: 10_000 });
  let baseUrl = '';

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server.httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    server.roomManager.shutdown();
    server.io.close();
    await new Promise<void>((resolve) => server.httpServer.close(() => resolve()));
  });

  async function createRoom(username: string): Promise<AuthSessionResponse> {
    const res = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username }),
    });
    expect(res.status).toBe(201);
    return (await res.json()) as AuthSessionResponse;
  }

  async function joinRoom(roomCode: string, username: string): Promise<AuthSessionResponse> {
    const res = await fetch(`${baseUrl}/api/rooms/${roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username }),
    });
    expect(res.status).toBe(200);
    return (await res.json()) as AuthSessionResponse;
  }

  it('rejects duplicate username (anti-impersonation) and invalid socket token', async () => {
    const host = await createRoom('Alice');
    const dupRes = await fetch(`${baseUrl}/api/rooms/${host.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'alice' }),
    });
    expect(dupRes.status).toBe(409);

    await expect(connectPlayer(baseUrl, host.roomCode, 'fake-invalid-token-123456')).rejects.toThrow();
  });

  it('isolates private hole cards (including from host), handles actions, duplicates, and reconnect', async () => {
    const host = await createRoom('HostAlice');
    const guest = await joinRoom(host.roomCode, 'GuestBob');
    const guest2 = await joinRoom(host.roomCode, 'GuestCarol');

    const sHost = await connectPlayer(baseUrl, host.roomCode, host.sessionToken);
    const sGuest = await connectPlayer(baseUrl, host.roomCode, guest.sessionToken);
    const sGuest2 = await connectPlayer(baseUrl, host.roomCode, guest2.sessionToken);

    let hostState: PublicRoomState | undefined;
    let hostPrivate: PrivatePlayerPayload | undefined;
    let guestPrivate: PrivatePlayerPayload | undefined;
    let guest2Private: PrivatePlayerPayload | undefined;

    sHost.on('room:state', (s: PublicRoomState) => (hostState = s));
    sHost.on('player:private', (p: PrivatePlayerPayload) => (hostPrivate = p));
    sGuest.on('player:private', (p: PrivatePlayerPayload) => (guestPrivate = p));
    sGuest2.on('player:private', (p: PrivatePlayerPayload) => (guest2Private = p));

    // Seat all 3 players
    expect((await emitAck(sHost, 'seat:select', { seatIndex: 0 })).ok).toBe(true);
    expect((await emitAck(sGuest, 'seat:select', { seatIndex: 1 })).ok).toBe(true);
    expect((await emitAck(sGuest2, 'seat:select', { seatIndex: 2 })).ok).toBe(true);

    // Non-host cannot start game
    const badStart = await emitAck(sGuest, 'game:start');
    expect(badStart.ok).toBe(false);
    expect(badStart.error?.code).toBe('FORBIDDEN');

    // Host starts game
    const startRes = await emitAck(sHost, 'game:start');
    expect(startRes.ok).toBe(true);

    await waitFor(
      () =>
        hostState?.hand &&
        hostPrivate?.holeCards.length === 2 &&
        guestPrivate?.holeCards.length === 2 &&
        guest2Private?.holeCards.length === 2,
    );

    // Verify public state NEVER contains any hole cards
    expect(JSON.stringify(hostState)).not.toContain('"holeCards"');
    for (const p of hostState!.players) {
      expect(p.revealedCards).toBeUndefined();
    }

    // Verify each player only has their OWN 2 hole cards (strict host separation)
    const hostCards = hostPrivate!.holeCards.map((c) => `${c.rank}${c.suit}`).sort().join(',');
    const guestCards = guestPrivate!.holeCards.map((c) => `${c.rank}${c.suit}`).sort().join(',');
    const guest2Cards = guest2Private!.holeCards.map((c) => `${c.rank}${c.suit}`).sort().join(',');
    expect(hostCards).not.toBe(guestCards);
    expect(hostCards).not.toBe(guest2Cards);
    expect(guestCards).not.toBe(guest2Cards);

    // Verify active player is UTG (seat 0 = host in 3-player game: BTN=0, SB=1, BB=2, UTG=0)
    expect(hostState!.hand!.activePlayerId).toBe(host.playerId);

    // Out-of-turn player rejected
    const outOfTurn = await emitAck(sGuest, 'game:action', { actionId: 'oot-1', type: 'CALL' });
    expect(outOfTurn.ok).toBe(false);

    // Host disconnects and reconnects with same session token — keeps seat and hole cards
    sHost.disconnect();
    await new Promise((r) => setTimeout(r, 80));
    const sHostReconnected = await connectPlayer(baseUrl, host.roomCode, host.sessionToken);
    let reconnectedPrivate: PrivatePlayerPayload | undefined;
    sHostReconnected.on('player:private', (p: PrivatePlayerPayload) => (reconnectedPrivate = p));
    await emitAck(sHostReconnected, 'room:sync');
    await waitFor(() => reconnectedPrivate?.holeCards.length === 2);
    const reconnectedCards = reconnectedPrivate!.holeCards
      .map((c) => `${c.rank}${c.suit}`)
      .sort()
      .join(',');
    expect(reconnectedCards).toBe(hostCards);

    // Play out hand by folding UTG and SB
    const fold1 = await emitAck(sHostReconnected, 'game:action', {
      actionId: 'host-fold-1',
      type: 'FOLD',
    });
    expect(fold1.ok).toBe(true);

    // Duplicate actionId rejected
    const dup = await emitAck(sGuest, 'game:action', {
      actionId: 'host-fold-1',
      type: 'FOLD',
    });
    expect(dup.ok).toBe(false);

    const fold2 = await emitAck(sGuest, 'game:action', {
      actionId: 'guest-fold-1',
      type: 'FOLD',
    });
    expect(fold2.ok).toBe(true);

    // Verify summary endpoint reflects completed reconciled hand
    const summaryRes = await fetch(`${baseUrl}/api/rooms/${host.roomCode}/summary`);
    expect(summaryRes.status).toBe(200);
    const summary = await summaryRes.json();
    expect(summary.handsPlayed).toBe(1);
    expect(summary.totalChipsInPlay).toBe(30000);

    sHostReconnected.disconnect();
    sGuest.disconnect();
    sGuest2.disconnect();
  });

  it('supports simultaneous independent rooms', async () => {
    const roomA = await createRoom('Alpha');
    const roomB = await createRoom('Beta');
    expect(roomA.roomCode).not.toBe(roomB.roomCode);

    const resA = await fetch(`${baseUrl}/api/rooms/${roomA.roomCode}`);
    const resB = await fetch(`${baseUrl}/api/rooms/${roomB.roomCode}`);
    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
  });
});
