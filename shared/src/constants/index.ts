export const SUITS = ['s', 'h', 'd', 'c'] as const;
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'] as const;

export const RANK_VALUES: Record<(typeof RANKS)[number], number> = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  T: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

export const SUIT_SYMBOLS: Record<(typeof SUITS)[number], string> = {
  s: '♠',
  h: '♥',
  d: '♦',
  c: '♣',
};

export const SUIT_NAMES: Record<(typeof SUITS)[number], string> = {
  s: 'Spades',
  h: 'Hearts',
  d: 'Diamonds',
  c: 'Clubs',
};

export const HAND_RANK_NAMES: Record<number, string> = {
  1: 'High Card',
  2: 'One Pair',
  3: 'Two Pair',
  4: 'Three of a Kind',
  5: 'Straight',
  6: 'Flush',
  7: 'Full House',
  8: 'Four of a Kind',
  9: 'Straight Flush',
  10: 'Royal Flush',
};

export const DEFAULT_ROOM_SETTINGS = {
  startingChips: 10000,
  smallBlind: 50,
  bigBlind: 100,
  minBuyIn: 2000,
  maxBuyIn: 20000,
  turnTimerSeconds: 30,
  maxPlayers: 9,
  rebuyEnabled: true,
  maxRebuys: 5,
} as const;

// Unambiguous alphanumeric characters (no 0/O, 1/I/L)
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

export const MIN_PLAYERS_TO_START = 2;
export const MAX_PLAYERS_CAP = 9;
export const DISCONNECT_GRACE_SECONDS = 60;
export const SHOWDOWN_DISPLAY_MS = 6000;
