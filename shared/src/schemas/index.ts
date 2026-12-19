import { z } from 'zod';
import {
  DEFAULT_ROOM_SETTINGS,
  MAX_PLAYERS_CAP,
  MIN_PLAYERS_TO_START,
  ROOM_CODE_LENGTH,
} from '../constants/index.js';

export const usernameSchema = z
  .string()
  .trim()
  .min(2, 'Username must be at least 2 characters')
  .max(20, 'Username must be at most 20 characters')
  .regex(/^[a-zA-Z0-9 _-]+$/, 'Username can only contain letters, numbers, spaces, _ and -');

export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .length(ROOM_CODE_LENGTH, `Room code must be ${ROOM_CODE_LENGTH} characters`)
  .regex(/^[A-Z0-9]+$/, 'Room code must be alphanumeric');

export const roomSettingsSchema = z
  .object({
    startingChips: z.number().int().min(100).max(1_000_000).default(DEFAULT_ROOM_SETTINGS.startingChips),
    smallBlind: z.number().int().min(1).max(100_000).default(DEFAULT_ROOM_SETTINGS.smallBlind),
    bigBlind: z.number().int().min(2).max(200_000).default(DEFAULT_ROOM_SETTINGS.bigBlind),
    minBuyIn: z.number().int().min(100).max(1_000_000).default(DEFAULT_ROOM_SETTINGS.minBuyIn),
    maxBuyIn: z.number().int().min(100).max(2_000_000).default(DEFAULT_ROOM_SETTINGS.maxBuyIn),
    turnTimerSeconds: z.number().int().min(10).max(120).default(DEFAULT_ROOM_SETTINGS.turnTimerSeconds),
    maxPlayers: z.number().int().min(MIN_PLAYERS_TO_START).max(MAX_PLAYERS_CAP).default(DEFAULT_ROOM_SETTINGS.maxPlayers),
    rebuyEnabled: z.boolean().default(DEFAULT_ROOM_SETTINGS.rebuyEnabled),
    maxRebuys: z.number().int().min(0).max(50).default(DEFAULT_ROOM_SETTINGS.maxRebuys),
  })
  .refine((data) => data.bigBlind >= data.smallBlind * 2, {
    message: 'Big blind must be at least 2x small blind',
    path: ['bigBlind'],
  })
  .refine((data) => data.maxBuyIn >= data.minBuyIn, {
    message: 'Max buy-in must be greater than or equal to min buy-in',
    path: ['maxBuyIn'],
  })
  .refine((data) => data.startingChips >= data.minBuyIn && data.startingChips <= data.maxBuyIn, {
    message: 'Starting chips must be between min and max buy-in',
    path: ['startingChips'],
  })
  .refine((data) => data.minBuyIn >= data.bigBlind * 2, {
    message: 'Minimum buy-in must be at least 2 big blinds',
    path: ['minBuyIn'],
  });

export const createRoomRequestSchema = z.object({
  username: usernameSchema,
  settings: roomSettingsSchema.optional(),
});

export const joinRoomRequestSchema = z.object({
  username: usernameSchema,
  roomCode: roomCodeSchema.optional(),
});

export const seatSelectSchema = z.object({
  seatIndex: z.number().int().min(0).max(MAX_PLAYERS_CAP - 1),
  buyInAmount: z.number().int().min(1).optional(),
});

export const readySchema = z.object({
  isReady: z.boolean(),
});

export const rebuySchema = z.object({
  amount: z.number().int().min(1),
  requestId: z.string().min(4).max(64).optional(),
});

export const playerActionSchema = z.object({
  actionId: z.string().min(4).max(64),
  type: z.enum(['FOLD', 'CHECK', 'CALL', 'BET', 'RAISE', 'ALL_IN']),
  amount: z.number().int().min(0).optional(),
});

export const socketAuthSchema = z.object({
  roomCode: roomCodeSchema,
  sessionToken: z.string().min(16).max(256),
});

export const chatMessageSchema = z.object({
  message: z.string().trim().min(1).max(200),
});

export type CreateRoomRequest = z.infer<typeof createRoomRequestSchema>;
export type JoinRoomRequest = z.infer<typeof joinRoomRequestSchema>;
export type SeatSelectPayload = z.infer<typeof seatSelectSchema>;
export type ReadyPayload = z.infer<typeof readySchema>;
export type RebuyPayload = z.infer<typeof rebuySchema>;
export type PlayerActionPayload = z.infer<typeof playerActionSchema>;
export type SocketAuthPayload = z.infer<typeof socketAuthSchema>;
export type RoomSettingsInput = z.infer<typeof roomSettingsSchema>;
