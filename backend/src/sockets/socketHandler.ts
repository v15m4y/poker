import type { Server, Socket } from 'socket.io';
import {
  chatMessageSchema,
  playerActionSchema,
  readySchema,
  rebuySchema,
  seatSelectSchema,
  socketAuthSchema,
  type PrivatePlayerPayload,
  type PublicRoomState,
  type SocketAck,
} from '@poker/shared';
import { RoomError, type RoomManager } from '../rooms/roomManager.js';

interface AuthenticatedSocketData {
  roomCode: string;
  playerId: string;
  username: string;
  isHost: boolean;
}

/** Simple per-socket sliding window rate limiter */
function createSocketRateLimiter(maxEvents = 25, windowMs = 5000) {
  const timestamps = new Map<string, number[]>();
  return (socketId: string): boolean => {
    const now = Date.now();
    const list = (timestamps.get(socketId) ?? []).filter((t) => now - t < windowMs);
    if (list.length >= maxEvents) {
      timestamps.set(socketId, list);
      return false;
    }
    list.push(now);
    timestamps.set(socketId, list);
    return true;
  };
}

function privateChannel(roomCode: string, playerId: string): string {
  return `room:${roomCode}:player:${playerId}`;
}

function roomChannel(roomCode: string): string {
  return `room:${roomCode}`;
}

function handleAckError(ack: ((res: SocketAck) => void) | undefined, err: unknown): void {
  if (!ack) return;
  if (err instanceof RoomError) {
    ack({ ok: false, error: { code: err.code, message: err.message } });
    return;
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  ack({ ok: false, error: { code: 'SERVER_ERROR', message } });
}

export function attachSocketHandlers(io: Server, roomManager: RoomManager): void {
  const allowEvent = createSocketRateLimiter(30, 5000);

  // Socket.IO authentication middleware: strictly verifies room code + session token
  io.use((socket, next) => {
    const parsed = socketAuthSchema.safeParse({
      roomCode: socket.handshake.auth?.roomCode,
      sessionToken: socket.handshake.auth?.sessionToken,
    });
    if (!parsed.success) {
      return next(new Error('AUTH_INVALID_PAYLOAD'));
    }
    try {
      const auth = roomManager.authenticateSession(parsed.data.roomCode, parsed.data.sessionToken);
      (socket.data as AuthenticatedSocketData) = {
        roomCode: auth.room.code,
        playerId: auth.playerId,
        username: auth.username,
        isHost: auth.isHost,
      };
      return next();
    } catch (err) {
      return next(new Error(err instanceof Error ? err.message : 'UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const data = socket.data as AuthenticatedSocketData;
    const { roomCode, playerId, username } = data;

    // Join public room channel and private player-specific channel
    // Private hole cards are ONLY ever emitted to privateChannel(roomCode, playerId)
    void socket.join(roomChannel(roomCode));
    void socket.join(privateChannel(roomCode, playerId));

    roomManager.setConnectionStatus(roomCode, playerId, true);

    // Send immediate authoritative sync upon connect / reconnect
    try {
      const publicState = roomManager.getPublicRoom(roomCode);
      const privateState = roomManager.getPrivatePayload(roomCode, playerId);
      socket.emit('room:state', publicState);
      socket.emit('player:private', privateState);
    } catch (err) {
      console.error('[socket] initial sync failed:', err);
    }

    const guardRate = (ack?: (res: SocketAck) => void): boolean => {
      if (!allowEvent(socket.id)) {
        ack?.({ ok: false, error: { code: 'RATE_LIMITED', message: 'Too many requests' } });
        return false;
      }
      return true;
    };

    socket.on('seat:select', (payload: unknown, ack?: (res: SocketAck) => void) => {
      if (!guardRate(ack)) return;
      const parsed = seatSelectSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: { code: 'INVALID_PAYLOAD', message: parsed.error.issues[0]?.message ?? 'Invalid seat' } });
        return;
      }
      try {
        const room = roomManager.selectSeat(roomCode, playerId, parsed.data.seatIndex, parsed.data.buyInAmount);
        ack?.({ ok: true, data: room });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('seat:leave', (_payload: unknown, ack?: (res: SocketAck) => void) => {
      if (!guardRate(ack)) return;
      try {
        const room = roomManager.leaveSeat(roomCode, playerId);
        ack?.({ ok: true, data: room });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('player:ready', (payload: unknown, ack?: (res: SocketAck) => void) => {
      if (!guardRate(ack)) return;
      const parsed = readySchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: { code: 'INVALID_PAYLOAD', message: 'Invalid ready payload' } });
        return;
      }
      try {
        const room = roomManager.setReady(roomCode, playerId, parsed.data.isReady);
        ack?.({ ok: true, data: room });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('player:rebuy', (payload: unknown, ack?: (res: SocketAck) => void) => {
      if (!guardRate(ack)) return;
      const parsed = rebuySchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: { code: 'INVALID_PAYLOAD', message: parsed.error.issues[0]?.message ?? 'Invalid rebuy' } });
        return;
      }
      try {
        const room = roomManager.rebuy(roomCode, playerId, parsed.data.amount, parsed.data.requestId);
        ack?.({ ok: true, data: room });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('game:start', (_payload: unknown, ack?: (res: SocketAck) => void) => {
      if (!guardRate(ack)) return;
      try {
        const room = roomManager.startGame(roomCode, playerId);
        ack?.({ ok: true, data: room });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('game:pause', (_payload: unknown, ack?: (res: SocketAck) => void) => {
      if (!guardRate(ack)) return;
      try {
        const room = roomManager.pauseGame(roomCode, playerId);
        ack?.({ ok: true, data: room });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('room:close', (_payload: unknown, ack?: (res: SocketAck) => void) => {
      if (!guardRate(ack)) return;
      try {
        const room = roomManager.closeRoom(roomCode, playerId);
        ack?.({ ok: true, data: room });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('game:action', (payload: unknown, ack?: (res: SocketAck) => void) => {
      if (!guardRate(ack)) return;
      const parsed = playerActionSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: { code: 'INVALID_PAYLOAD', message: parsed.error.issues[0]?.message ?? 'Invalid action' } });
        return;
      }
      try {
        const room = roomManager.performAction(
          roomCode,
          playerId,
          parsed.data.actionId,
          parsed.data.type,
          parsed.data.amount,
        );
        ack?.({ ok: true, data: room });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('room:chat', (payload: unknown, ack?: (res: SocketAck) => void) => {
      if (!guardRate(ack)) return;
      const parsed = chatMessageSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: { code: 'INVALID_PAYLOAD', message: 'Invalid message' } });
        return;
      }
      io.to(roomChannel(roomCode)).emit('room:chat', {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        playerId,
        username,
        message: parsed.data.message,
        timestamp: Date.now(),
      });
      ack?.({ ok: true });
    });

    socket.on('room:sync', (_payload: unknown, ack?: (res: SocketAck) => void) => {
      if (!guardRate(ack)) return;
      try {
        const publicState = roomManager.getPublicRoom(roomCode);
        const privateState = roomManager.getPrivatePayload(roomCode, playerId);
        socket.emit('room:state', publicState);
        socket.emit('player:private', privateState);
        ack?.({ ok: true, data: { room: publicState, private: privateState } });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('disconnect', () => {
      roomManager.setConnectionStatus(roomCode, playerId, false);
    });
  });
}

export function createRoomEventCallbacks(io: Server) {
  return {
    onStateChange: (roomCode: string, state: PublicRoomState) => {
      io.to(roomChannel(roomCode)).emit('room:state', state);
    },
    onPrivateUpdate: (roomCode: string, playerId: string, payload: PrivatePlayerPayload) => {
      io.to(privateChannel(roomCode, playerId)).emit('player:private', payload);
    },
    onHandResult: (roomCode: string, result: unknown) => {
      io.to(roomChannel(roomCode)).emit('hand:result', result);
    },
    onActionBroadcast: (roomCode: string, action: unknown) => {
      io.to(roomChannel(roomCode)).emit('hand:action', action);
    },
    onRoomClosed: (roomCode: string) => {
      io.to(roomChannel(roomCode)).emit('room:closed', { roomCode });
    },
  };
}
