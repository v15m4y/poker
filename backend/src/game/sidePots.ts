import type { SidePot } from '@poker/shared';

export interface PotContribution {
  playerId: string;
  totalBet: number;
  isFolded: boolean;
}

/**
 * Calculates main pot and side pots from each player's total contribution in the hand.
 * - Folded players' chips are included in the pot amounts (dead money),
 *   but folded players are NEVER eligible to win any pot.
 * - Each distinct positive contribution level creates a pot slice.
 * - Consecutive pots with identical eligible player sets are merged cleanly.
 */
export function calculateSidePots(contributions: readonly PotContribution[]): SidePot[] {
  const activeContributions = contributions.filter((c) => c.totalBet > 0);
  if (activeContributions.length === 0) return [];

  // Sorted distinct contribution levels ascending
  const levels = Array.from(new Set(activeContributions.map((c) => c.totalBet))).sort(
    (a, b) => a - b,
  );

  const rawPots: SidePot[] = [];
  let previousLevel = 0;

  for (const level of levels) {
    const slice = level - previousLevel;
    if (slice <= 0) continue;

    let amount = 0;
    const eligiblePlayerIds: string[] = [];

    for (const c of activeContributions) {
      if (c.totalBet >= level) {
        amount += slice;
        if (!c.isFolded) {
          eligiblePlayerIds.push(c.playerId);
        }
      }
    }

    if (amount > 0) {
      rawPots.push({ amount, eligiblePlayerIds });
    }
    previousLevel = level;
  }

  // Merge adjacent pots that share the exact same eligible players
  const merged: SidePot[] = [];
  for (const pot of rawPots) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.eligiblePlayerIds.length === pot.eligiblePlayerIds.length &&
      prev.eligiblePlayerIds.every((id) => pot.eligiblePlayerIds.includes(id))
    ) {
      prev.amount += pot.amount;
    } else if (pot.eligiblePlayerIds.length === 0 && prev) {
      // Uncalled dead money edge case: roll into previous eligible pot
      prev.amount += pot.amount;
    } else {
      merged.push({ amount: pot.amount, eligiblePlayerIds: [...pot.eligiblePlayerIds] });
    }
  }

  return merged;
}
