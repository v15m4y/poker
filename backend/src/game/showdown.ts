import type { Card, HandEvaluation, PotAward, SidePot } from '@poker/shared';
import { compareHandEvaluations, evaluateBestHand } from './evaluator.js';

export interface ShowdownCandidate {
  playerId: string;
  username: string;
  seatIndex: number;
  holeCards: Card[];
}

export interface ShowdownResolution {
  awards: PotAward[];
  evaluations: Map<string, HandEvaluation>;
}

/**
 * Resolves showdown for one or more side pots.
 * Odd chips from uneven split pots are awarded one-by-one clockwise
 * starting from the first seat to the left of the dealer button.
 */
export function resolveShowdown(
  pots: readonly SidePot[],
  candidates: readonly ShowdownCandidate[],
  communityCards: readonly Card[],
  dealerSeatIndex: number,
  maxSeats = 9,
): ShowdownResolution {
  const candidateMap = new Map<string, ShowdownCandidate>();
  const evaluations = new Map<string, HandEvaluation>();

  for (const c of candidates) {
    candidateMap.set(c.playerId, c);
    evaluations.set(c.playerId, evaluateBestHand([...c.holeCards, ...communityCards]));
  }

  const awards: PotAward[] = [];

  for (let potIndex = 0; potIndex < pots.length; potIndex++) {
    const pot = pots[potIndex];
    const eligible = pot.eligiblePlayerIds
      .map((id) => candidateMap.get(id))
      .filter((c): c is ShowdownCandidate => Boolean(c));

    if (eligible.length === 0) continue;

    if (eligible.length === 1) {
      const winner = eligible[0];
      awards.push({
        potIndex,
        potAmount: pot.amount,
        playerId: winner.playerId,
        username: winner.username,
        amount: pot.amount,
        isOddChip: false,
        hand: evaluations.get(winner.playerId),
      });
      continue;
    }

    // Find best hand among eligible players
    let bestEval = evaluations.get(eligible[0].playerId)!;
    let winners: ShowdownCandidate[] = [eligible[0]];

    for (let i = 1; i < eligible.length; i++) {
      const current = eligible[i];
      const currentEval = evaluations.get(current.playerId)!;
      const cmp = compareHandEvaluations(currentEval, bestEval);
      if (cmp > 0) {
        bestEval = currentEval;
        winners = [current];
      } else if (cmp === 0) {
        winners.push(current);
      }
    }

    const baseShare = Math.floor(pot.amount / winners.length);
    const remainder = pot.amount - baseShare * winners.length;

    // Sort winners clockwise starting from seat left of dealer
    const orderedWinners = [...winners].sort((a, b) => {
      const distA = (a.seatIndex - dealerSeatIndex - 1 + maxSeats * 2) % maxSeats;
      const distB = (b.seatIndex - dealerSeatIndex - 1 + maxSeats * 2) % maxSeats;
      return distA - distB;
    });

    for (let w = 0; w < orderedWinners.length; w++) {
      const winner = orderedWinners[w];
      const extra = w < remainder ? 1 : 0;
      awards.push({
        potIndex,
        potAmount: pot.amount,
        playerId: winner.playerId,
        username: winner.username,
        amount: baseShare + extra,
        isOddChip: extra > 0,
        hand: evaluations.get(winner.playerId),
      });
    }
  }

  return { awards, evaluations };
}
