import type { BlackjackHandStatus, BlackjackHandValue, Card } from '@poker/shared';
import { createDeck } from '../game/deck.js';
import { shuffleDeck } from '../game/shuffle.js';

export const SHOE_DECK_COUNT = 6;
export const SHOE_RESHUFFLE_THRESHOLD = 0.25;

/**
 * Builds and CSPRNG-shuffles a 6-deck Blackjack shoe (312 cards).
 */
export function createShoe(decks = SHOE_DECK_COUNT): Card[] {
  const cards: Card[] = [];
  for (let i = 0; i < decks; i++) {
    cards.push(...createDeck());
  }
  return shuffleDeck(cards);
}

function cardPipValue(card: Card): number {
  if (card.rank === 'A') return 11;
  if (card.rank === 'K' || card.rank === 'Q' || card.rank === 'J' || card.rank === 'T') {
    return 10;
  }
  return Number(card.rank);
}

/**
 * Calculates Blackjack hand total, soft status, natural blackjack, and bust.
 */
export function calculateHandValue(cards: readonly Card[]): BlackjackHandValue {
  let total = 0;
  let aces = 0;

  for (const card of cards) {
    total += cardPipValue(card);
    if (card.rank === 'A') aces += 1;
  }

  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }

  const isSoft = aces > 0 && total <= 21;
  const isBlackjack = cards.length === 2 && total === 21;
  const isBust = total > 21;

  return { total, isSoft, isBlackjack, isBust };
}

export interface SettlementInput {
  bet: number;
  playerValue: BlackjackHandValue;
}

export interface SettlementOutcome {
  status: BlackjackHandStatus;
  /** Total chips returned to player (including original bet). 0 on loss. */
  payout: number;
  /** Net change to player's chips relative to before betting (e.g. +1.5x, +1x, 0, -1x). */
  netChange: number;
}

/**
 * Resolves a single player's hand against the House/Dealer's final hand.
 * Standard rules:
 * - Player bust -> LOSE (even if dealer later busts)
 * - Natural Blackjack vs non-Blackjack -> WIN 3:2
 * - Natural Blackjack vs Blackjack -> PUSH
 * - Dealer bust (non-busted player) -> WIN 1:1
 * - Higher total -> WIN 1:1, tie -> PUSH, lower -> LOSE
 */
export function settleHand(
  input: SettlementInput,
  dealerValue: BlackjackHandValue,
): SettlementOutcome {
  const { bet, playerValue } = input;

  if (playerValue.isBust) {
    return { status: 'BUST', payout: 0, netChange: -bet };
  }

  if (playerValue.isBlackjack && dealerValue.isBlackjack) {
    return { status: 'PUSH', payout: bet, netChange: 0 };
  }

  if (playerValue.isBlackjack) {
    const profit = Math.floor(bet * 1.5);
    return { status: 'BLACKJACK', payout: bet + profit, netChange: profit };
  }

  if (dealerValue.isBlackjack) {
    return { status: 'LOSE', payout: 0, netChange: -bet };
  }

  if (dealerValue.isBust) {
    return { status: 'WIN', payout: bet * 2, netChange: bet };
  }

  if (playerValue.total > dealerValue.total) {
    return { status: 'WIN', payout: bet * 2, netChange: bet };
  }

  if (playerValue.total < dealerValue.total) {
    return { status: 'LOSE', payout: 0, netChange: -bet };
  }

  return { status: 'PUSH', payout: bet, netChange: 0 };
}
