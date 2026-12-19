import {
  HAND_RANK_NAMES,
  RANK_VALUES,
  type Card,
  type HandEvaluation,
  type HandRankCategory,
} from '@poker/shared';

const RANK_LABELS: Record<number, string> = {
  2: 'Two',
  3: 'Three',
  4: 'Four',
  5: 'Five',
  6: 'Six',
  7: 'Seven',
  8: 'Eight',
  9: 'Nine',
  10: 'Ten',
  11: 'Jack',
  12: 'Queen',
  13: 'King',
  14: 'Ace',
};

const RANK_PLURAL: Record<number, string> = {
  2: 'Twos',
  3: 'Threes',
  4: 'Fours',
  5: 'Fives',
  6: 'Sixes',
  7: 'Sevens',
  8: 'Eights',
  9: 'Nines',
  10: 'Tens',
  11: 'Jacks',
  12: 'Queens',
  13: 'Kings',
  14: 'Aces',
};

function rankVal(card: Card): number {
  return RANK_VALUES[card.rank];
}

function compareTuples(a: number[], b: number[]): number {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    if (va !== vb) {
      return va > vb ? 1 : -1;
    }
  }
  return 0;
}

/**
 * Returns the highest card of a straight if 5 cards form a straight, else null.
 * Properly detects Ace-low wheel straight (A-2-3-4-5) with high card = 5.
 */
function detectStraightHigh(sortedDescValues: number[]): number | null {
  const unique = Array.from(new Set(sortedDescValues));
  if (unique.length !== 5) return null;

  // Normal straight check
  if (unique[0] - unique[4] === 4) {
    return unique[0];
  }

  // Wheel straight: A, 5, 4, 3, 2
  if (
    unique[0] === 14 &&
    unique[1] === 5 &&
    unique[2] === 4 &&
    unique[3] === 3 &&
    unique[4] === 2
  ) {
    return 5;
  }

  return null;
}

/**
 * Evaluates exactly 5 cards.
 */
export function evaluateFiveCards(cards: readonly Card[]): HandEvaluation {
  if (cards.length !== 5) {
    throw new Error(`Expected exactly 5 cards, got ${cards.length}`);
  }

  const sorted = [...cards].sort((a, b) => rankVal(b) - rankVal(a));
  const valuesDesc = sorted.map(rankVal);
  const isFlush = sorted.every((c) => c.suit === sorted[0].suit);
  const straightHigh = detectStraightHigh(valuesDesc);

  // Count frequencies by rank value
  const countsMap = new Map<number, number>();
  for (const v of valuesDesc) {
    countsMap.set(v, (countsMap.get(v) ?? 0) + 1);
  }

  // Sort groups by count descending, then rank value descending
  const groups = Array.from(countsMap.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return b[0] - a[0];
  });

  // Order bestCards nicely for display (groups first, wheel puts Ace last)
  let bestCards = sorted;
  if (straightHigh === 5) {
    bestCards = [...sorted.slice(1), sorted[0]];
  }

  const makeEval = (
    category: HandRankCategory,
    values: number[],
    description: string,
    orderedCards: Card[] = bestCards,
  ): HandEvaluation => ({
    category,
    name: HAND_RANK_NAMES[category],
    values: [category, ...values],
    bestCards: orderedCards,
    description,
  });

  // Royal Flush / Straight Flush
  if (isFlush && straightHigh !== null) {
    if (straightHigh === 14) {
      return makeEval(10, [14], 'Royal Flush');
    }
    return makeEval(9, [straightHigh], `Straight Flush, ${RANK_LABELS[straightHigh]} high`);
  }

  // Four of a Kind
  if (groups[0][1] === 4) {
    const quad = groups[0][0];
    const kicker = groups[1][0];
    const ordered = [
      ...sorted.filter((c) => rankVal(c) === quad),
      ...sorted.filter((c) => rankVal(c) === kicker),
    ];
    return makeEval(8, [quad, kicker], `Four of a Kind, ${RANK_PLURAL[quad]}`, ordered);
  }

  // Full House
  if (groups[0][1] === 3 && groups[1][1] === 2) {
    const trips = groups[0][0];
    const pair = groups[1][0];
    const ordered = [
      ...sorted.filter((c) => rankVal(c) === trips),
      ...sorted.filter((c) => rankVal(c) === pair),
    ];
    return makeEval(
      7,
      [trips, pair],
      `Full House, ${RANK_PLURAL[trips]} full of ${RANK_PLURAL[pair]}`,
      ordered,
    );
  }

  // Flush
  if (isFlush) {
    return makeEval(6, valuesDesc, `Flush, ${RANK_LABELS[valuesDesc[0]]} high`);
  }

  // Straight
  if (straightHigh !== null) {
    return makeEval(5, [straightHigh], `Straight, ${RANK_LABELS[straightHigh]} high`);
  }

  // Three of a Kind
  if (groups[0][1] === 3) {
    const trips = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    const ordered = [
      ...sorted.filter((c) => rankVal(c) === trips),
      ...sorted.filter((c) => rankVal(c) !== trips),
    ];
    return makeEval(4, [trips, ...kickers], `Three of a Kind, ${RANK_PLURAL[trips]}`, ordered);
  }

  // Two Pair
  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const highPair = groups[0][0];
    const lowPair = groups[1][0];
    const kicker = groups[2][0];
    const ordered = [
      ...sorted.filter((c) => rankVal(c) === highPair),
      ...sorted.filter((c) => rankVal(c) === lowPair),
      ...sorted.filter((c) => rankVal(c) === kicker),
    ];
    return makeEval(
      3,
      [highPair, lowPair, kicker],
      `Two Pair, ${RANK_PLURAL[highPair]} and ${RANK_PLURAL[lowPair]}`,
      ordered,
    );
  }

  // One Pair
  if (groups[0][1] === 2) {
    const pair = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    const ordered = [
      ...sorted.filter((c) => rankVal(c) === pair),
      ...sorted.filter((c) => rankVal(c) !== pair),
    ];
    return makeEval(2, [pair, ...kickers], `One Pair, ${RANK_PLURAL[pair]}`, ordered);
  }

  // High Card
  return makeEval(1, valuesDesc, `High Card, ${RANK_LABELS[valuesDesc[0]]}`);
}

/**
 * Evaluates the best 5-card Texas Hold'em hand from 5 to 7 cards.
 */
export function evaluateBestHand(cards: readonly Card[]): HandEvaluation {
  if (cards.length < 5 || cards.length > 7) {
    throw new Error(`Expected 5 to 7 cards, got ${cards.length}`);
  }
  if (cards.length === 5) {
    return evaluateFiveCards(cards);
  }

  let best: HandEvaluation | null = null;
  const n = cards.length;
  const combo: Card[] = new Array(5);

  for (let a = 0; a < n - 4; a++) {
    combo[0] = cards[a];
    for (let b = a + 1; b < n - 3; b++) {
      combo[1] = cards[b];
      for (let c = b + 1; c < n - 2; c++) {
        combo[2] = cards[c];
        for (let d = c + 1; d < n - 1; d++) {
          combo[3] = cards[d];
          for (let e = d + 1; e < n; e++) {
            combo[4] = cards[e];
            const current = evaluateFiveCards(combo);
            if (!best || compareHandEvaluations(current, best) > 0) {
              best = current;
            }
          }
        }
      }
    }
  }

  return best!;
}

/**
 * Compares two hand evaluations.
 * Returns 1 if a > b, -1 if a < b, 0 if tie.
 */
export function compareHandEvaluations(a: HandEvaluation, b: HandEvaluation): number {
  return compareTuples(a.values, b.values);
}
