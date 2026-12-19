import { describe, expect, it } from 'vitest';
import { parseCards } from '../src/game/deck.js';
import { calculateHandValue, settleHand } from '../src/blackjack/blackjackEngine.js';

describe('Blackjack Engine', () => {
  it('calculates hard, soft, blackjack, and bust values correctly', () => {
    expect(calculateHandValue(parseCards(['As', 'Kd']))).toEqual({
      total: 21,
      isSoft: true,
      isBlackjack: true,
      isBust: false,
    });

    expect(calculateHandValue(parseCards(['As', '6d']))).toEqual({
      total: 17,
      isSoft: true,
      isBlackjack: false,
      isBust: false,
    });

    // Soft Ace converts to 1 to avoid busting
    expect(calculateHandValue(parseCards(['As', '6d', '9c']))).toEqual({
      total: 16,
      isSoft: false,
      isBlackjack: false,
      isBust: false,
    });

    expect(calculateHandValue(parseCards(['Ks', 'Qd', '2c']))).toEqual({
      total: 22,
      isSoft: false,
      isBlackjack: false,
      isBust: true,
    });

    // 3-card 21 is NOT a natural blackjack
    const threeCard21 = calculateHandValue(parseCards(['7s', '7d', '7c']));
    expect(threeCard21.total).toBe(21);
    expect(threeCard21.isBlackjack).toBe(false);
  });

  it('settles all Blackjack outcomes accurately', () => {
    const bj = calculateHandValue(parseCards(['As', 'Qs']));
    const twenty = calculateHandValue(parseCards(['Ks', 'Qd']));
    const eighteen = calculateHandValue(parseCards(['9s', '9d']));
    const bust = calculateHandValue(parseCards(['Ks', 'Qd', '5c']));

    // Natural BJ pays 3:2
    expect(settleHand({ bet: 200, playerValue: bj }, twenty)).toEqual({
      status: 'BLACKJACK',
      payout: 500,
      netChange: 300,
    });

    // BJ vs BJ pushes
    expect(settleHand({ bet: 200, playerValue: bj }, bj)).toEqual({
      status: 'PUSH',
      payout: 200,
      netChange: 0,
    });

    // Player bust loses even if dealer busts
    expect(settleHand({ bet: 200, playerValue: bust }, bust)).toEqual({
      status: 'BUST',
      payout: 0,
      netChange: -200,
    });

    // Dealer bust pays non-busted player 1:1
    expect(settleHand({ bet: 200, playerValue: eighteen }, bust)).toEqual({
      status: 'WIN',
      payout: 400,
      netChange: 200,
    });

    // Normal compare
    expect(settleHand({ bet: 200, playerValue: twenty }, eighteen).status).toBe('WIN');
    expect(settleHand({ bet: 200, playerValue: eighteen }, twenty).status).toBe('LOSE');
    expect(settleHand({ bet: 200, playerValue: twenty }, twenty).status).toBe('PUSH');
  });
});
