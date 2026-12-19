import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { Server } from 'socket.io';
import { createGamePersistence } from './database/persistence.js';
import { disconnectPrisma } from './database/prisma.js';
import { RoomManager } from './rooms/roomManager.js';
import { createApiRouter } from './routes/api.js';
import { attachSocketHandlers, createRoomEventCallbacks } from './sockets/socketHandler.js';
import { createBlackjackSystem } from './blackjack/blackjackServer.js';

export interface PokerServerOptions {
  corsOrigin?: string | string[] | ((origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => void);
  showdownDisplayMs?: number;
}

const LAN_ORIGIN_REGEX =
  /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}|[a-zA-Z0-9-]+\.local)(:\d+)?$/;

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

function buildCorsOrigin(
  explicit?: PokerServerOptions['corsOrigin'],
): NonNullable<PokerServerOptions['corsOrigin']> {
  if (explicit) return explicit;

  const envOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map(normalizeOrigin).filter(Boolean)
    : [];
  const allowVercelPreviews = process.env.ALLOW_VERCEL_PREVIEWS === 'true';

  if (envOrigins.length > 0 || allowVercelPreviews) {
    return (origin, callback) => {
      if (!origin) return callback(null, true);
      const clean = normalizeOrigin(origin);
      if (
        envOrigins.includes('*') ||
        envOrigins.includes(clean) ||
        LAN_ORIGIN_REGEX.test(clean) ||
        (allowVercelPreviews && /^https:\/\/[a-zA-Z0-9-]+\.vercel\.app$/.test(clean))
      ) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    };
  }

  return (origin, callback) => {
    if (!origin || LAN_ORIGIN_REGEX.test(normalizeOrigin(origin))) {
      callback(null, true);
    } else {
      callback(new Error(`Origin ${origin} not allowed by CORS`));
    }
  };
}

export function createPokerServer(options?: PokerServerOptions) {
  const app = express();
  // Required behind Render/Railway/Fly reverse proxies for rate limiting & HTTPS detection
  app.set('trust proxy', 1);
  const httpServer = http.createServer(app);
  const corsOrigin = buildCorsOrigin(options?.corsOrigin);

  const io = new Server(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  const persistence = createGamePersistence();
  const callbacks = createRoomEventCallbacks(io);
  const roomManager = new RoomManager(persistence, callbacks, {
    showdownDisplayMs: options?.showdownDisplayMs,
  });

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: corsOrigin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      max: 240,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  app.use('/api', createApiRouter(roomManager, persistence.enabled));
  attachSocketHandlers(io, roomManager);

  const blackjack = createBlackjackSystem(io);
  app.use('/api/blackjack', blackjack.router);

  return { app, httpServer, io, roomManager, persistence, blackjackManager: blackjack.manager };
}

const isDirectRun =
  process.argv[1] && (process.argv[1].endsWith('/index.ts') || process.argv[1].endsWith('/index.js'));

if (isDirectRun) {
  const port = Number(process.env.PORT ?? 4000);
  const { httpServer, io, roomManager, persistence } = createPokerServer();

  if (!persistence.enabled) {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_IN_MEMORY_PROD !== 'true') {
      console.error(
        'FATAL: DATABASE_URL is required in production mode. Set DATABASE_URL (recommended) or explicitly set ALLOW_IN_MEMORY_PROD=true for ephemeral single-instance testing.',
      );
      process.exit(1);
    }
    console.warn(
      '[startup] DATABASE_URL not set — running with in-memory store. Set DATABASE_URL for PostgreSQL/Prisma persistence.',
    );
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`[startup] Private Poker Club backend listening on http://0.0.0.0:${port}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[shutdown] Received ${signal}, shutting down gracefully...`);
    roomManager.shutdown();
    io.close();
    httpServer.close(async () => {
      await disconnectPrisma();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}
