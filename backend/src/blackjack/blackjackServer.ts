import { Router, type NextFunction, type Request, type Response } from 'express';
import type { Server, Socket } from 'socket.io';
import {
  bjBetSchema,
  bjCreateRoomSchema,
  bjDealerActionSchema,
  bjJoinRoomSchema,
  bjPlayerActionSchema,
  bjRebuySchema,
  bjTransferHouseSchema,
  roomCodeSchema,
  socketAuthSchema,
  type BlackjackRoomState,
  type SocketAck,
} from '@poker/shared';
import { RoomError } from '../rooms/roomManager.js';
import { BlackjackManager } from './blackjackManager.js';

function bjChannel(roomCode: string, playerId: string): string {
  return `bj:${roomCode}:player:${playerId}`;
}

function handleAckError(ack: ((res: SocketAck) => void) | undefined, err: unknown): void {
  if (!ack) return;
  if (err instanceof RoomError) {
    ack({ ok: false, error: { code: err.code, message: err.message } });
    return;
  }
  ack({
    ok: false,
    error: { code: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Server error' },
  });
}

export function createBlackjackSystem(io: Server) {
  const nsp = io.of('/blackjack');

  const manager = new BlackjackManager({
    onStateChange: (roomCode: string, viewerPlayerId: string, state: BlackjackRoomState) => {
      nsp.to(bjChannel(roomCode, viewerPlayerId)).emit('bj:state', state);
    },
    getRoomPlayerIds: () => [],
  });

  // Socket.IO auth middleware on /blackjack namespace
  nsp.use((socket, next) => {
    const parsed = socketAuthSchema.safeParse({
      roomCode: socket.handshake.auth?.roomCode,
      sessionToken: socket.handshake.auth?.sessionToken,
    });
    if (!parsed.success) {
      return next(new Error('AUTH_INVALID_PAYLOAD'));
    }
    try {
      const auth = manager.authenticateSession(parsed.data.roomCode, parsed.data.sessionToken);
      socket.data = {
        roomCode: auth.room.code,
        playerId: auth.playerId,
        username: auth.username,
        isHouse: auth.isHouse,
      };
      return next();
    } catch (err) {
      return next(new Error(err instanceof Error ? err.message : 'UNAUTHORIZED'));
    }
  });

  nsp.on('connection', (socket: Socket) => {
    const { roomCode, playerId } = socket.data as {
      roomCode: string;
      playerId: string;
    };

    void socket.join(bjChannel(roomCode, playerId));
    manager.setConnectionStatus(roomCode, playerId, true);

    try {
      socket.emit('bj:state', manager.getRoomState(roomCode, playerId));
    } catch {
      // ignore
    }

    socket.on('bj:sync', (_payload: unknown, ack?: (res: SocketAck) => void) => {
      try {
        const state = manager.getRoomState(roomCode, playerId);
        socket.emit('bj:state', state);
        ack?.({ ok: true, data: state });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('bj:bet', (payload: unknown, ack?: (res: SocketAck) => void) => {
      const parsed = bjBetSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: { code: 'INVALID_PAYLOAD', message: 'Invalid bet amount' } });
        return;
      }
      try {
        const state = manager.placeBet(roomCode, playerId, parsed.data.amount);
        ack?.({ ok: true, data: state });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('bj:deal', (_payload: unknown, ack?: (res: SocketAck) => void) => {
      try {
        const state = manager.dealRound(roomCode, playerId);
        ack?.({ ok: true, data: state });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('bj:action', (payload: unknown, ack?: (res: SocketAck) => void) => {
      const parsed = bjPlayerActionSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: { code: 'INVALID_PAYLOAD', message: 'Invalid action' } });
        return;
      }
      try {
        const state = manager.playerAction(roomCode, playerId, parsed.data.action);
        ack?.({ ok: true, data: state });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('bj:dealerAction', (payload: unknown, ack?: (res: SocketAck) => void) => {
      const parsed = bjDealerActionSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: { code: 'INVALID_PAYLOAD', message: 'Invalid dealer action' } });
        return;
      }
      try {
        const state = manager.dealerAction(roomCode, playerId, parsed.data.action);
        ack?.({ ok: true, data: state });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('bj:nextRound', (_payload: unknown, ack?: (res: SocketAck) => void) => {
      try {
        const state = manager.nextRound(roomCode, playerId);
        ack?.({ ok: true, data: state });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('bj:rebuy', (payload: unknown, ack?: (res: SocketAck) => void) => {
      const parsed = bjRebuySchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: { code: 'INVALID_PAYLOAD', message: 'Invalid rebuy amount' } });
        return;
      }
      try {
        const state = manager.rebuy(roomCode, playerId, parsed.data.amount);
        ack?.({ ok: true, data: state });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('bj:transferHouse', (payload: unknown, ack?: (res: SocketAck) => void) => {
      const parsed = bjTransferHouseSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({ ok: false, error: { code: 'INVALID_PAYLOAD', message: 'Invalid target player' } });
        return;
      }
      try {
        const state = manager.transferHouse(roomCode, playerId, parsed.data.targetPlayerId);
        ack?.({ ok: true, data: state });
      } catch (err) {
        handleAckError(ack, err);
      }
    });

    socket.on('disconnect', () => {
      manager.setConnectionStatus(roomCode, playerId, false);
    });
  });

  // REST router mounted at /api/blackjack
  const router = Router();

  router.post('/rooms', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = bjCreateRoomSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid Blackjack table settings',
          },
        });
        return;
      }
      const session = manager.createRoom(parsed.data);
      res.status(201).json(session);
    } catch (err) {
      next(err);
    }
  });

  router.post('/rooms/:code/join', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = bjJoinRoomSchema.safeParse({
        roomCode: req.params.code,
        username: req.body?.username,
      });
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid join request',
          },
        });
        return;
      }
      const session = manager.joinRoom(parsed.data.roomCode, parsed.data.username);
      res.status(200).json(session);
    } catch (err) {
      next(err);
    }
  });

  router.get('/rooms/:code/session', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsedCode = roomCodeSchema.safeParse(req.params.code);
      if (!parsedCode.success) {
        res.status(400).json({ error: { code: 'INVALID_CODE', message: 'Invalid table code' } });
        return;
      }
      const token = req.header('x-session-token') ?? '';
      if (!token) {
        res.status(401).json({ error: { code: 'MISSING_TOKEN', message: 'Session token required' } });
        return;
      }
      const auth = manager.authenticateSession(parsedCode.data, token);
      res.json(auth);
    } catch (err) {
      next(err);
    }
  });

  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof RoomError) {
      res.status(err.statusCode).json({ error: { code: err.code, message: err.message } });
      return;
    }
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Internal server error' } });
  });

  return { router, manager };
}
