import { Router, type NextFunction, type Request, type Response } from 'express';
import { createRoomRequestSchema, joinRoomRequestSchema, roomCodeSchema } from '@poker/shared';
import { RoomError, type RoomManager } from '../rooms/roomManager.js';

export function createApiRouter(roomManager: RoomManager, persistenceEnabled: boolean): Router {
  const router = Router();

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: persistenceEnabled ? 'connected-prisma' : 'in-memory-dev',
    });
  });

  router.post('/rooms', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createRoomRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Invalid room configuration',
            issues: parsed.error.issues,
          },
        });
        return;
      }
      const session = await roomManager.createRoom(parsed.data.username, parsed.data.settings);
      res.status(201).json(session);
    } catch (err) {
      next(err);
    }
  });

  router.get('/rooms/:code', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsedCode = roomCodeSchema.safeParse(req.params.code);
      if (!parsedCode.success) {
        res.status(400).json({ error: { code: 'INVALID_CODE', message: 'Invalid room code' } });
        return;
      }
      const room = roomManager.getPublicRoom(parsedCode.data);
      res.json(room);
    } catch (err) {
      next(err);
    }
  });

  router.post('/rooms/:code/join', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsedCode = roomCodeSchema.safeParse(req.params.code);
      if (!parsedCode.success) {
        res.status(400).json({ error: { code: 'INVALID_CODE', message: 'Invalid room code' } });
        return;
      }
      const parsedBody = joinRoomRequestSchema.safeParse(req.body);
      if (!parsedBody.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsedBody.error.issues[0]?.message ?? 'Invalid join request',
          },
        });
        return;
      }
      const session = await roomManager.joinRoom(parsedCode.data, parsedBody.data.username);
      res.status(200).json(session);
    } catch (err) {
      next(err);
    }
  });

  router.get('/rooms/:code/session', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsedCode = roomCodeSchema.safeParse(req.params.code);
      if (!parsedCode.success) {
        res.status(400).json({ error: { code: 'INVALID_CODE', message: 'Invalid room code' } });
        return;
      }
      const token = req.header('x-session-token') ?? '';
      if (!token) {
        res.status(401).json({ error: { code: 'MISSING_TOKEN', message: 'Session token required' } });
        return;
      }
      const auth = roomManager.authenticateSession(parsedCode.data, token);
      res.json(auth);
    } catch (err) {
      next(err);
    }
  });

  router.get('/rooms/:code/history', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsedCode = roomCodeSchema.safeParse(req.params.code);
      if (!parsedCode.success) {
        res.status(400).json({ error: { code: 'INVALID_CODE', message: 'Invalid room code' } });
        return;
      }
      const history = roomManager.getHandHistory(parsedCode.data);
      res.json({ hands: history });
    } catch (err) {
      next(err);
    }
  });

  router.get('/rooms/:code/ledger', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsedCode = roomCodeSchema.safeParse(req.params.code);
      if (!parsedCode.success) {
        res.status(400).json({ error: { code: 'INVALID_CODE', message: 'Invalid room code' } });
        return;
      }
      const ledger = roomManager.getLedger(parsedCode.data);
      res.json({ transactions: ledger });
    } catch (err) {
      next(err);
    }
  });

  router.get('/rooms/:code/summary', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsedCode = roomCodeSchema.safeParse(req.params.code);
      if (!parsedCode.success) {
        res.status(400).json({ error: { code: 'INVALID_CODE', message: 'Invalid room code' } });
        return;
      }
      const summary = roomManager.getSessionSummary(parsedCode.data);
      res.json(summary);
    } catch (err) {
      next(err);
    }
  });

  // Error handler for API routes
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof RoomError) {
      res.status(err.statusCode).json({ error: { code: err.code, message: err.message } });
      return;
    }
    console.error('[api] unhandled error:', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Internal server error' } });
  });

  return router;
}
