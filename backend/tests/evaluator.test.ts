import { describe, expect, it } from 'vitest';
import { parseCards } from '../src/game/deck.js';
import {
  compareHandEvaluations,
  evaluateBestHand,
  evaluateFiveCards,
} from '../src/game/evaluator.js';

describe('Poker Hand Evaluator', () => {
  it('identifies all 10 hand rankings correctly', () => {
    const cases: Array<[string[], number, string]> = [
      [['As', 'Ks', 'Qs', 'Js', 'Ts'], 10, 'Royal Flush'],
      [['9h', '8h', '7h', '6h', '5h'], 9, 'Straight Flush'],
      [['Kd', 'Kc', 'Kh', 'Ks', '2d'], 8, 'Four of a Kind'],
      [['As', 'Ah', 'Ad', 'Kc', 'Kd'], 7, 'Full House'],
      [['Ah', 'Jh', '9h', '5h', '2h'], 6, 'Flush'],
      [['8c', '7d', '6s', '5h', '4c'], 5, 'Straight'],
      [['As', '2d', '3c', '4h', '5s'], 5, 'Straight'], // Ace-low wheel
      [['Qc', 'Qd', 'Qh', '9s', '3c'], 4, 'Three of a Kind'],
      [['Jc', 'Jd', '8s', '8h', 'Ac'], 3, 'Two Pair'],
      [['Tc', 'Td', 'As', 'Kh', '2c'], 2, 'One Pair'],
      [['As', 'Kd', '9c', '6h', '2s'], 1, 'High Card'],
    ];

    for (const [cardStrs, expectedCategory, expectedName] of cases) {
      const ev = evaluateFiveCards(parseCards(cardStrs));
      expect(ev.category).toBe(expectedCategory);
      expect(ev.name).toBe(expectedName);
    }
  });

  it('correctly ranks Ace-low straight below 6-high straight', () => {
    const wheel = evaluateFiveCards(parseCards(['As', '2d', '3c', '4h', '5s']));
    const sixHigh = evaluateFiveCards(parseCards(['6s', '2d', '3c', '4h', '5s']));
    expect(compareHandEvaluations(sixHigh, wheel)).toBe(1);
    expect(compareHandEvaluations(wheel, sixHigh)).toBe(-1);
    // Wheel straight flush
    const wheelSF = evaluateFiveCards(parseCards(['As', '2s', '3s', '4s', '5s']));
    expect(wheelSF.category).toBe(9);
    expect(wheelSF.values[1]).toBe(5);
  });

  it('compares Full House by trips first, then pair', () => {
    const acesFullOfTwos = evaluateFiveCards(parseCards(['As', 'Ah', 'Ad', '2c', '2d']));
    const kingsFullOfAces = evaluateFiveCards(parseCards(['Ks', 'Kh', 'Kd', 'Ac', 'Ad']));
    expect(compareHandEvaluations(acesFullOfTwos, kingsFullOfAces)).toBe(1);

    const kingsFullOfQueens = evaluateFiveCards(parseCards(['Ks', 'Kh', 'Kd', 'Qc', 'Qd']));
    expect(compareHandEvaluations(kingsFullOfAces, kingsFullOfQueens)).toBe(1);
  });

  it('compares kickers correctly for pairs, two pairs, and high cards', () => {
    const pairAcesK = evaluateFiveCards(parseCards(['As', 'Ah', 'Kd', '7c', '2s']));
    const pairAcesQ = evaluateFiveCards(parseCards(['Ad', 'Ac', 'Qd', '7h', '2c']));
    expect(compareHandEvaluations(pairAcesK, pairAcesQ)).toBe(1);

    const twoPairA = evaluateFiveCards(parseCards(['Ks', 'Kh', '9d', '9c', 'As']));
    const twoPairB = evaluateFiveCards(parseCards(['Kd', 'Kc', '9s', '9h', 'Qc']));
    expect(compareHandEvaluations(twoPairA, twoPairB)).toBe(1);

    const tieA = evaluateFiveCards(parseCards(['As', 'Kh', 'Qd', 'Jc', '9s']));
    const tieB = evaluateFiveCards(parseCards(['Ad', 'Kc', 'Qs', 'Jh', '9c']));
    expect(compareHandEvaluations(tieA, tieB)).toBe(0);
  });

  it('selects the best 5-card hand from 7 cards', () => {
    // 7 cards containing both a flush and two pair -> must pick flush
    const ev = evaluateBestHand(parseCards(['Ah', 'Kh', '9h', '4h', '2h', 'As', 'Kd']));
    expect(ev.category).toBe(6);
    expect(ev.name).toBe('Flush');

    // Full house from two trips
    const fh = evaluateBestHand(parseCards(['As', 'Ah', 'Ad', 'Ks', 'Kh', 'Kd', '2c']));
    expect(fh.category).toBe(7);
    expect(fh.values).toEqual([7, 14, 13]);

    // Straight flush hiding among 7 cards
    const sf = evaluateBestHand(parseCards(['7d', '8d', '9d', 'Td', 'Jd', 'Ac', 'Ad']));
    expect(sf.category).toBe(9);
    expect(sf.values).toEqual([9, 11]);
  });
});
