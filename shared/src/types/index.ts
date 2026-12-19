import type { RANKS, SUITS } from '../constants/index.js';

export type Suit = (typeof SUITS)[number];
export type Rank = (typeof RANKS)[number];

export interface Card {
  rank: Rank;
  suit: Suit;
}

export type HandRankCategory = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export interface HandEvaluation {
  category: HandRankCategory;
  name: string;
  /** Lexicographically comparable tie-breaker tuple */
  values: number[];
  /** Best 5 cards making up the hand */
  bestCards: Card[];
  /** Human-readable description e.g. "Full House, Aces full of Kings" */
  description: string;
}

export type Street = 'PREFLOP' | 'FLOP' | 'TURN' | 'RIVER' | 'SHOWDOWN';

export type RoomStatus = 'LOBBY' | 'PLAYING' | 'PAUSED' | 'CLOSED';

export type PlayerActionType = 'FOLD' | 'CHECK' | 'CALL' | 'BET' | 'RAISE' | 'ALL_IN';

export type LedgerEntryType =
  | 'BUY_IN'
  | 'REBUY'
  | 'BLIND_SMALL'
  | 'BLIND_BIG'
  | 'BET'
  | 'CALL'
  | 'RAISE'
  | 'ALL_IN'
  | 'POT_WIN'
  | 'REFUND'
  | 'LEAVE_CASHOUT';

export interface RoomSettings {
  startingChips: number;
  smallBlind: number;
  bigBlind: number;
  minBuyIn: number;
  maxBuyIn: number;
  turnTimerSeconds: number;
  maxPlayers: number;
  rebuyEnabled: boolean;
  maxRebuys: number;
}

export interface LegalActions {
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  callAmount: number;
  canBet: boolean;
  canRaise: boolean;
  minRaiseTo: number;
  maxRaiseTo: number;
  canAllIn: boolean;
  allInAmount: number;
}

export interface PublicPlayer {
  id: string;
  username: string;
  isHost: boolean;
  seatIndex: number | null;
  chips: number;
  currentBet: number;
  totalBetInHand: number;
  isReady: boolean;
  isConnected: boolean;
  isSittingOut: boolean;
  isFolded: boolean;
  isAllIn: boolean;
  inCurrentHand: boolean;
  hasActed: boolean;
  rebuyCount: number;
  lastAction: {
    type: PlayerActionType;
    amount: number;
    timestamp: number;
  } | null;
  /** Only populated at showdown for eligible revealed hands */
  revealedCards?: Card[];
  /** Number of hidden hole cards (0 or 2) */
  holeCardCount: number;
}

export interface SidePot {
  amount: number;
  eligiblePlayerIds: string[];
}

export interface PotAward {
  potIndex: number;
  potAmount: number;
  playerId: string;
  username: string;
  amount: number;
  isOddChip: boolean;
  hand?: HandEvaluation;
}

export interface HandResult {
  handNumber: number;
  completedAt: number;
  communityCards: Card[];
  totalPot: number;
  awards: PotAward[];
  showdownPlayers: {
    playerId: string;
    username: string;
    cards: Card[];
    evaluation: HandEvaluation;
    netChange: number;
  }[];
  uncontestedWinnerId?: string;
  reconciled: boolean;
  totalChipsBefore: number;
  totalChipsAfter: number;
}

export interface HandActionLog {
  id: string;
  handNumber: number;
  street: Street;
  playerId: string;
  username: string;
  type: PlayerActionType | 'POST_SB' | 'POST_BB';
  amount: number;
  timestamp: number;
}

export interface PublicHandState {
  handNumber: number;
  street: Street;
  dealerSeatIndex: number;
  smallBlindSeatIndex: number;
  bigBlindSeatIndex: number;
  activeSeatIndex: number | null;
  activePlayerId: string | null;
  turnDeadline: number | null;
  communityCards: Card[];
  pot: number;
  sidePots: SidePot[];
  currentBet: number;
  minRaiseIncrement: number;
  lastFullRaiseSize: number;
  actions: HandActionLog[];
  isComplete: boolean;
  result: HandResult | null;
}

export interface PublicRoomState {
  code: string;
  status: RoomStatus;
  settings: RoomSettings;
  hostPlayerId: string;
  players: PublicPlayer[];
  hand: PublicHandState | null;
  handCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface PrivatePlayerPayload {
  playerId: string;
  holeCards: Card[];
  legalActions: LegalActions | null;
  needsRebuy: boolean;
  remainingRebuys: number;
}

export interface ChipTransactionView {
  id: string;
  handNumber: number | null;
  playerId: string;
  username: string;
  type: LedgerEntryType;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  description: string;
  createdAt: number;
}

export interface PlayerSessionSummary {
  playerId: string;
  username: string;
  isHost: boolean;
  handsPlayed: number;
  handsWon: number;
  totalBuyIn: number;
  currentChips: number;
  netProfit: number;
  biggestPotWon: number;
}

export interface RoomSessionSummary {
  code: string;
  status: RoomStatus;
  handsPlayed: number;
  totalChipsInPlay: number;
  players: PlayerSessionSummary[];
  recentHands: HandResult[];
}

export interface AuthSessionResponse {
  roomCode: string;
  playerId: string;
  username: string;
  isHost: boolean;
  sessionToken: string;
  room: PublicRoomState;
}

export interface SocketAck<T = unknown> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}
