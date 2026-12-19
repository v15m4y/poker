import { RANKS, SUITS, type Card, type Rank, type Suit } from '@poker/shared';

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ rank, suit });
    }
  }
  return deck;
}

export function cardToString(card: Card): string {
  return `${card.rank}${card.suit}`;
}

export function parseCard(str: string): Card {
  if (str.length !== 2) {
    throw new Error(`Invalid card string: "${str}"`);
  }
  const rank = str[0].toUpperCase() as Rank;
  const suit = str[1].toLowerCase() as Suit;
  if (!RANKS.includes(rank) || !SUITS.includes(suit)) {
    throw new Error(`Invalid card string: "${str}"`);
  }
  return { rank, suit };
}

export function parseCards(strs: string[]): Card[] {
  return strs.map(parseCard);
}

export function cardsEqual(a: Card, b: Card): boolean {
  return a.rank === b.rank && a.suit === b.suit;
}
