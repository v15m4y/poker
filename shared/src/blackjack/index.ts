import { z } from 'zod';
import type { Card } from '../types/index.js';
import { roomCodeSchema, usernameSchema } from '../schemas/index.js';

export type BlackjackPhase =
  | 'LOBBY'
  | 'BETTING'
  | 'PLAYER_TURNS'
  | 'DEALER_TURN'
  | 'SETTLEMENT';

export type BlackjackHandStatus =
  | 'WAITING'
  | 'PLAYING'
  | 'STAND'
  | 'BUST'
  | 'BLACKJACK'
  | 'WIN'
  | 'LOSE'
  | 'PUSH';

export type BlackjackPlayerAction = 'HIT' | 'STAND' | 'DOUBLE';
export type BlackjackDealerAction = 'HIT' | 'STAND';

export interface BlackjackHandValue {
  total: number;
  isSoft: boolean;
  isBlackjack: boolean;
  isBust: boolean;
}

export interface BlackjackPlayerState {
  id: string;
  username: string;
  isHouse: boolean;
  chips: number;
  bet: number;
  cards: Card[];
  value: BlackjackHandValue;
  status: BlackjackHandStatus;
  lastPayout: number;
  roundsPlayed: number;
  roundsWon: number;
  totalBuyIn: number;
  isConnected: boolean;
  hasBet: boolean;
}

export interface BlackjackDealerView {
  playerId: string;
  username: string;
  chips: number;
  /** Hole card is null for non-house players until DEALER_TURN / SETTLEMENT */
  cards: Array<Card | null>;
  value: BlackjackHandValue | null;
  status: BlackjackHandStatus;
  holeCardHidden: boolean;
}

export interface BlackjackRoundResult {
  roundNumber: number;
  dealerTotal: number;
  dealerBust: boolean;
  dealerBlackjack: boolean;
  outcomes: Array<{
    playerId: string;
    username: string;
    bet: number;
    status: BlackjackHandStatus;
    payout: number;
    netChange: number;
  }>;
  houseNetChange: number;
  completedAt: number;
}

export interface BlackjackRoomState {
  code: string;
  phase: BlackjackPhase;
  housePlayerId: string;
  roundNumber: number;
  minBet: number;
  maxBet: number;
  startingChips: number;
  houseStartingChips: number;
  shoeRemaining: number;
  players: BlackjackPlayerState[];
  dealer: BlackjackDealerView;
  activePlayerId: string | null;
  lastRoundResult: BlackjackRoundResult | null;
  updatedAt: number;
}

export interface BlackjackAuthResponse {
  roomCode: string;
  playerId: string;
  username: string;
  isHouse: boolean;
  sessionToken: string;
  room: BlackjackRoomState;
}

export const bjCreateRoomSchema = z.object({
  username: usernameSchema,
  startingChips: z.number().int().min(100).max(1_000_000).default(5000),
  houseStartingChips: z.number().int().min(500).max(10_000_000).default(50000),
  minBet: z.number().int().min(10).max(100_000).default(100),
  maxBet: z.number().int().min(10).max(500_000).default(5000),
}).refine((d) => d.maxBet >= d.minBet, {
  message: 'Max bet must be greater than or equal to min bet',
  path: ['maxBet'],
});

export const bjJoinRoomSchema = z.object({
  username: usernameSchema,
  roomCode: roomCodeSchema,
});

export const bjBetSchema = z.object({
  amount: z.number().int().min(1),
});

export const bjPlayerActionSchema = z.object({
  action: z.enum(['HIT', 'STAND', 'DOUBLE']),
});

export const bjDealerActionSchema = z.object({
  action: z.enum(['HIT', 'STAND']),
});

export const bjRebuySchema = z.object({
  amount: z.number().int().min(100).max(1_000_000),
});

export const bjTransferHouseSchema = z.object({
  targetPlayerId: z.string().min(1),
});
