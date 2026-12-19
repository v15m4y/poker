import { randomInt } from 'node:crypto';
import type { Card } from '@poker/shared';

/**
 * Cryptographically secure Fisher-Yates shuffle using Node's CSPRNG (randomInt).
 * Returns a new shuffled array without mutating the input.
 */
export function shuffleDeck(deck: readonly Card[]): Card[] {
  const result = deck.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}
