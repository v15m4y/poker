import { describe, expect, it } from 'vitest';
import { parseCards } from '../src/game/deck.js';
import { calculateSidePots } from '../src/game/sidePots.js';
import { resolveShowdown } from '../src/game/showdown.js';

describe('Side Pots and Showdown', () => {
  it('calculates single pot with folded dead money', () => {
    const pots = calculateSidePots([
      { playerId: 'A', totalBet: 500, isFolded: false },
      { playerId: 'B', totalBet: 500, isFolded: false },
      { playerId: 'C', totalBet: 200, isFolded: true },
    ]);
    expect(pots).toEqual([
      { amount: 1200, eligiblePlayerIds: ['A', 'B'] },
    ]);
  });

  it('calculates multiple side pots for staggered all-ins', () => {
    const pots = calculateSidePots([
      { playerId: 'short', totalBet: 100, isFolded: false },
      { playerId: 'mid', totalBet: 300, isFolded: false },
      { playerId: 'deep1', totalBet: 700, isFolded: false },
      { playerId: 'deep2', totalBet: 700, isFolded: false },
      { playerId: 'folded', totalBet: 200, isFolded: true },
    ]);

    // Level 100: 5 * 100 = 500 (eligible: short, mid, deep1, deep2)
    // Level 200: 4 * 100 = 400 (eligible: mid, deep1, deep2) [folded contributed 100 here]
    // Level 300: 3 * 100 = 300 (eligible: mid, deep1, deep2) -> merges with level 200 => 700
    // Level 700: 2 * 400 = 800 (eligible: deep1, deep2)
    expect(pots).toHaveLength(3);
    expect(pots[0]).toEqual({ amount: 500, eligiblePlayerIds: ['short', 'mid', 'deep1', 'deep2'] });
    expect(pots[1]).toEqual({ amount: 700, eligiblePlayerIds: ['mid', 'deep1', 'deep2'] });
    expect(pots[2]).toEqual({ amount: 800, eligiblePlayerIds: ['deep1', 'deep2'] });
  });

  it('awards split pots and assigns odd chip clockwise from dealer button', () => {
    // Board is a straight A-K-Q-J-T so everyone plays the board and splits 101 chips
    const board = parseCards(['As', 'Kd', 'Qc', 'Jh', 'Ts']);
    const pots = [{ amount: 101, eligiblePlayerIds: ['p1', 'p2'] }];
    const candidates = [
      { playerId: 'p1', username: 'Alice', seatIndex: 0, holeCards: parseCards(['2c', '3d']) },
      { playerId: 'p2', username: 'Bob', seatIndex: 2, holeCards: parseCards(['4c', '5d']) },
    ];

    // Dealer at seat 0 -> seat 2 is first clockwise left of dealer -> Bob gets odd chip (51 vs 50)
    const res1 = resolveShowdown(pots, candidates, board, 0, 9);
    const alice1 = res1.awards.find((a) => a.playerId === 'p1')!;
    const bob1 = res1.awards.find((a) => a.playerId === 'p2')!;
    expect(bob1.amount).toBe(51);
    expect(bob1.isOddChip).toBe(true);
    expect(alice1.amount).toBe(50);
    expect(alice1.isOddChip).toBe(false);

    // Dealer at seat 1 -> seat 2 is still left of dealer -> Bob gets 51
    // Dealer at seat 2 -> seat 0 is clockwise left of dealer -> Alice gets 51
    const res2 = resolveShowdown(pots, candidates, board, 2, 9);
    const alice2 = res2.awards.find((a) => a.playerId === 'p1')!;
    const bob2 = res2.awards.find((a) => a.playerId === 'p2')!;
    expect(alice2.amount).toBe(51);
    expect(bob2.amount).toBe(50);
  });

  it('awards main pot to best short-stack hand and side pot to best eligible deep-stack hand', () => {
    const board = parseCards(['2s', '5d', '9c', 'Kh', '3s']);
    const pots = [
      { amount: 300, eligiblePlayerIds: ['short', 'mid', 'deep'] },
      { amount: 400, eligiblePlayerIds: ['mid', 'deep'] },
    ];
    const candidates = [
      { playerId: 'short', username: 'Short', seatIndex: 0, holeCards: parseCards(['Ks', 'Kd']) }, // trips K
      { playerId: 'mid', username: 'Mid', seatIndex: 1, holeCards: parseCards(['9s', '9d']) }, // trips 9
      { playerId: 'deep', username: 'Deep', seatIndex: 2, holeCards: parseCards(['As', 'Ad']) }, // pair A
    ];

    const res = resolveShowdown(pots, candidates, board, 0, 9);
    const mainAward = res.awards.find((a) => a.potIndex === 0)!;
    const sideAward = res.awards.find((a) => a.potIndex === 1)!;
    expect(mainAward.playerId).toBe('short');
    expect(mainAward.amount).toBe(300);
    expect(sideAward.playerId).toBe('mid');
    expect(sideAward.amount).toBe(400);
  });
});
