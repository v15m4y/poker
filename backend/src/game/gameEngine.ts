import { randomUUID } from 'node:crypto';
import type {
  Card,
  HandActionLog,
  HandResult,
  LegalActions,
  PlayerActionType,
  PotAward,
  PublicHandState,
  PublicPlayer,
  RoomSettings,
  Street,
} from '@poker/shared';
import { computeLegalActions, validateAction } from './betting.js';
import { createDeck } from './deck.js';
import { shuffleDeck } from './shuffle.js';
import { calculateSidePots } from './sidePots.js';
import { resolveShowdown } from './showdown.js';

export interface EnginePlayerState {
  id: string;
  username: string;
  isHost: boolean;
  seatIndex: number;
  chips: number;
  currentBet: number;
  totalBetInHand: number;
  isReady: boolean;
  isConnected: boolean;
  isSittingOut: boolean;
  isFolded: boolean;
  isAllIn: boolean;
  inCurrentHand: boolean;
  hasActed: boolean;
  actedSinceLastFullRaise: boolean;
  rebuyCount: number;
  lastAction: {
    type: PlayerActionType;
    amount: number;
    timestamp: number;
  } | null;
}

export interface HandLedgerEvent {
  playerId: string;
  type: 'BLIND_SMALL' | 'BLIND_BIG' | 'BET' | 'CALL' | 'RAISE' | 'ALL_IN' | 'POT_WIN' | 'REFUND';
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  description: string;
}

export interface HandState {
  handNumber: number;
  street: Street;
  dealerSeatIndex: number;
  smallBlindSeatIndex: number;
  bigBlindSeatIndex: number;
  activeSeatIndex: number | null;
  activePlayerId: string | null;
  turnDeadline: number | null;
  deck: Card[];
  /** STRICTLY SERVER-PRIVATE: never included in public room broadcasts */
  holeCards: Map<string, Card[]>;
  communityCards: Card[];
  currentBet: number;
  lastFullRaiseSize: number;
  actions: HandActionLog[];
  isComplete: boolean;
  result: HandResult | null;
  totalChipsBefore: number;
  /** Tracks which playerIds had full betting rights when the last full raise happened */
  lastFullRaiseId: number;
  playerRaiseVersionSeen: Map<string, number>;
  /** Tracks processed actionIds for duplicate prevention */
  processedActionIds: Set<string>;
}

export interface StartHandResult {
  hand: HandState;
  ledgerEvents: HandLedgerEvent[];
}

export interface ApplyActionResult {
  hand: HandState;
  ledgerEvents: HandLedgerEvent[];
  streetChanged: boolean;
  handCompleted: boolean;
  actionLog: HandActionLog;
}

/**
 * Returns seated players ordered clockwise by seatIndex starting from 0.
 */
function getSortedSeatedPlayers(players: readonly EnginePlayerState[]): EnginePlayerState[] {
  return [...players].sort((a, b) => a.seatIndex - b.seatIndex);
}

/**
 * Finds the next player clockwise after `fromSeat` matching `predicate`.
 */
function findNextSeat(
  players: readonly EnginePlayerState[],
  fromSeat: number,
  predicate: (p: EnginePlayerState) => boolean,
): EnginePlayerState | null {
  const sorted = getSortedSeatedPlayers(players);
  if (sorted.length === 0) return null;

  const after = sorted.filter((p) => p.seatIndex > fromSeat && predicate(p));
  if (after.length > 0) return after[0];

  const wrapped = sorted.filter((p) => p.seatIndex <= fromSeat && predicate(p));
  if (wrapped.length > 0) return wrapped[0];

  return null;
}

function getPlayersEligibleForHand(players: readonly EnginePlayerState[]): EnginePlayerState[] {
  return getSortedSeatedPlayers(players).filter((p) => p.chips > 0 && !p.isSittingOut);
}

function getPlayersInHandNotFolded(players: readonly EnginePlayerState[]): EnginePlayerState[] {
  return getSortedSeatedPlayers(players).filter((p) => p.inCurrentHand && !p.isFolded);
}

function getPlayersAbleToAct(players: readonly EnginePlayerState[]): EnginePlayerState[] {
  return getSortedSeatedPlayers(players).filter(
    (p) => p.inCurrentHand && !p.isFolded && !p.isAllIn && p.chips > 0,
  );
}

/**
 * Starts a brand-new Texas Hold'em hand.
 * Throws if fewer than 2 eligible players (chips > 0 and not sitting out).
 */
export function startNewHand(
  players: EnginePlayerState[],
  settings: RoomSettings,
  handNumber: number,
  previousDealerSeatIndex: number | null,
  now = Date.now(),
  customDeck?: Card[],
): StartHandResult {
  const eligible = getPlayersEligibleForHand(players);
  if (eligible.length < 2) {
    throw new Error('At least 2 players with chips are required to start a hand');
  }

  // Record total chips across all seated players BEFORE posting blinds
  const totalChipsBefore = players.reduce((sum, p) => sum + p.chips, 0);

  // Reset per-hand player fields
  for (const p of players) {
    p.currentBet = 0;
    p.totalBetInHand = 0;
    p.isFolded = false;
    p.isAllIn = false;
    p.hasActed = false;
    p.actedSinceLastFullRaise = false;
    p.lastAction = null;
    p.inCurrentHand = p.chips > 0 && !p.isSittingOut;
  }

  // Rotate dealer button to next eligible player
  const dealerPlayer =
    previousDealerSeatIndex === null
      ? eligible[0]
      : findNextSeat(eligible, previousDealerSeatIndex, () => true)!;

  const isHeadsUp = eligible.length === 2;
  const sbPlayer = isHeadsUp
    ? dealerPlayer
    : findNextSeat(eligible, dealerPlayer.seatIndex, () => true)!;
  const bbPlayer = findNextSeat(eligible, sbPlayer.seatIndex, () => true)!;

  // Shuffle deck using CSPRNG (unless test injects deterministic deck)
  const deck = customDeck ? customDeck.slice() : shuffleDeck(createDeck());
  const holeCards = new Map<string, Card[]>();

  // Deal 2 hole cards clockwise starting from SB (standard casino procedure)
  for (const p of eligible) {
    holeCards.set(p.id, []);
  }
  for (let round = 0; round < 2; round++) {
    let cursor = sbPlayer.seatIndex - 1;
    for (let i = 0; i < eligible.length; i++) {
      const next = findNextSeat(eligible, cursor, () => true)!;
      cursor = next.seatIndex;
      const card = deck.pop();
      if (!card) throw new Error('Deck ran out of cards during deal');
      holeCards.get(next.id)!.push(card);
    }
  }

  const ledgerEvents: HandLedgerEvent[] = [];
  const actions: HandActionLog[] = [];

  // Post Small Blind
  const sbBefore = sbPlayer.chips;
  const sbAmount = Math.min(settings.smallBlind, sbPlayer.chips);
  sbPlayer.chips -= sbAmount;
  sbPlayer.currentBet = sbAmount;
  sbPlayer.totalBetInHand = sbAmount;
  if (sbPlayer.chips === 0) sbPlayer.isAllIn = true;
  ledgerEvents.push({
    playerId: sbPlayer.id,
    type: 'BLIND_SMALL',
    amount: -sbAmount,
    balanceBefore: sbBefore,
    balanceAfter: sbPlayer.chips,
    description: `Small blind posted (${sbAmount})`,
  });
  actions.push({
    id: randomUUID(),
    handNumber,
    street: 'PREFLOP',
    playerId: sbPlayer.id,
    username: sbPlayer.username,
    type: 'POST_SB',
    amount: sbAmount,
    timestamp: now,
  });

  // Post Big Blind
  const bbBefore = bbPlayer.chips;
  const bbAmount = Math.min(settings.bigBlind, bbPlayer.chips);
  bbPlayer.chips -= bbAmount;
  bbPlayer.currentBet = bbAmount;
  bbPlayer.totalBetInHand = bbAmount;
  if (bbPlayer.chips === 0) bbPlayer.isAllIn = true;
  ledgerEvents.push({
    playerId: bbPlayer.id,
    type: 'BLIND_BIG',
    amount: -bbAmount,
    balanceBefore: bbBefore,
    balanceAfter: bbPlayer.chips,
    description: `Big blind posted (${bbAmount})`,
  });
  actions.push({
    id: randomUUID(),
    handNumber,
    street: 'PREFLOP',
    playerId: bbPlayer.id,
    username: bbPlayer.username,
    type: 'POST_BB',
    amount: bbAmount,
    timestamp: now,
  });

  const currentBet = Math.max(sbAmount, bbAmount);
  const hand: HandState = {
    handNumber,
    street: 'PREFLOP',
    dealerSeatIndex: dealerPlayer.seatIndex,
    smallBlindSeatIndex: sbPlayer.seatIndex,
    bigBlindSeatIndex: bbPlayer.seatIndex,
    activeSeatIndex: null,
    activePlayerId: null,
    turnDeadline: null,
    deck,
    holeCards,
    communityCards: [],
    currentBet,
    lastFullRaiseSize: settings.bigBlind,
    actions,
    isComplete: false,
    result: null,
    totalChipsBefore,
    lastFullRaiseId: 1,
    playerRaiseVersionSeen: new Map(),
    processedActionIds: new Set(),
  };

  // Preflop first to act:
  // - Heads-up: SB (button) acts first
  // - 3+ players: first player left of BB (UTG)
  const firstToAct = isHeadsUp
    ? findNextSeat(players, bbPlayer.seatIndex, (p) => p.inCurrentHand && !p.isFolded && !p.isAllIn)
    : findNextSeat(players, bbPlayer.seatIndex, (p) => p.inCurrentHand && !p.isFolded && !p.isAllIn);

  const ableToAct = getPlayersAbleToAct(players);
  if (ableToAct.length <= 1) {
    // Edge case: everyone all-in from blinds (or only one player with chips left)
    if (ableToAct.length === 1 && ableToAct[0].currentBet < currentBet) {
      // That single player still has to decide to call or fold
      hand.activeSeatIndex = ableToAct[0].seatIndex;
      hand.activePlayerId = ableToAct[0].id;
      hand.turnDeadline = now + settings.turnTimerSeconds * 1000;
    } else {
      // Run out the board straight to showdown
      runOutBoardAndShowdown(hand, players, settings, ledgerEvents, now);
    }
  } else if (firstToAct) {
    hand.activeSeatIndex = firstToAct.seatIndex;
    hand.activePlayerId = firstToAct.id;
    hand.turnDeadline = now + settings.turnTimerSeconds * 1000;
  }

  return { hand, ledgerEvents };
}

export function getLegalActionsForPlayer(
  hand: HandState,
  players: readonly EnginePlayerState[],
  playerId: string,
  settings: RoomSettings,
): LegalActions | null {
  if (hand.isComplete || hand.activePlayerId !== playerId) return null;
  const player = players.find((p) => p.id === playerId);
  if (!player || !player.inCurrentHand || player.isFolded || player.isAllIn) return null;

  const seenVersion = hand.playerRaiseVersionSeen.get(playerId) ?? 0;
  const canReopenRaise = seenVersion < hand.lastFullRaiseId;

  return computeLegalActions(player, {
    currentBet: hand.currentBet,
    bigBlind: settings.bigBlind,
    lastFullRaiseSize: hand.lastFullRaiseSize,
    canReopenRaise,
  });
}

function dealCommunityCards(hand: HandState, count: number): void {
  // Burn 1 card before dealing community cards (standard Texas Hold'em)
  hand.deck.pop();
  for (let i = 0; i < count; i++) {
    const card = hand.deck.pop();
    if (!card) throw new Error('Deck ran out of cards');
    hand.communityCards.push(card);
  }
}

function isBettingRoundComplete(hand: HandState, players: readonly EnginePlayerState[]): boolean {
  const remaining = getPlayersInHandNotFolded(players);
  if (remaining.length <= 1) return true;

  const ableToAct = getPlayersAbleToAct(players);
  if (ableToAct.length === 0) return true;

  // Every player able to act must have acted AND matched the currentBet
  for (const p of ableToAct) {
    if (!p.hasActed) return false;
    if (p.currentBet < hand.currentBet) return false;
  }

  return true;
}

function finishUncontestedHand(
  hand: HandState,
  players: EnginePlayerState[],
  winner: EnginePlayerState,
  ledgerEvents: HandLedgerEvent[],
  now: number,
): void {
  const totalPot = players.reduce((sum, p) => sum + p.totalBetInHand, 0);
  const balanceBefore = winner.chips;
  winner.chips += totalPot;

  ledgerEvents.push({
    playerId: winner.id,
    type: 'POT_WIN',
    amount: totalPot,
    balanceBefore,
    balanceAfter: winner.chips,
    description: `Won uncontested pot of ${totalPot}`,
  });

  const totalChipsAfter = players.reduce((sum, p) => sum + p.chips, 0);
  const award: PotAward = {
    potIndex: 0,
    potAmount: totalPot,
    playerId: winner.id,
    username: winner.username,
    amount: totalPot,
    isOddChip: false,
  };

  hand.street = 'SHOWDOWN';
  hand.isComplete = true;
  hand.activeSeatIndex = null;
  hand.activePlayerId = null;
  hand.turnDeadline = null;
  hand.result = {
    handNumber: hand.handNumber,
    completedAt: now,
    communityCards: [...hand.communityCards],
    totalPot,
    awards: [award],
    showdownPlayers: [],
    uncontestedWinnerId: winner.id,
    reconciled: totalChipsAfter === hand.totalChipsBefore && players.every((p) => p.chips >= 0),
    totalChipsBefore: hand.totalChipsBefore,
    totalChipsAfter,
  };
}

function runOutBoardAndShowdown(
  hand: HandState,
  players: EnginePlayerState[],
  settings: RoomSettings,
  ledgerEvents: HandLedgerEvent[],
  now: number,
): void {
  // Refund any uncalled excess bet if a player bet more than anyone else could match
  const nonFolded = getPlayersInHandNotFolded(players);
  if (nonFolded.length === 1) {
    finishUncontestedHand(hand, players, nonFolded[0], ledgerEvents, now);
    return;
  }

  // Deal remaining community cards to reach 5 cards
  while (hand.communityCards.length < 5) {
    if (hand.communityCards.length === 0) {
      dealCommunityCards(hand, 3);
      hand.street = 'FLOP';
    } else if (hand.communityCards.length === 3) {
      dealCommunityCards(hand, 1);
      hand.street = 'TURN';
    } else if (hand.communityCards.length === 4) {
      dealCommunityCards(hand, 1);
      hand.street = 'RIVER';
    }
  }

  // Check if there is an uncalled bet above the second-highest total contribution
  const sortedByContrib = [...players]
    .filter((p) => p.totalBetInHand > 0)
    .sort((a, b) => b.totalBetInHand - a.totalBetInHand);

  if (
    sortedByContrib.length >= 2 &&
    sortedByContrib[0].totalBetInHand > sortedByContrib[1].totalBetInHand
  ) {
    const overBetPlayer = sortedByContrib[0];
    const refundAmount = overBetPlayer.totalBetInHand - sortedByContrib[1].totalBetInHand;
    const balanceBefore = overBetPlayer.chips;
    overBetPlayer.chips += refundAmount;
    overBetPlayer.totalBetInHand -= refundAmount;
    overBetPlayer.currentBet = Math.max(0, overBetPlayer.currentBet - refundAmount);

    ledgerEvents.push({
      playerId: overBetPlayer.id,
      type: 'REFUND',
      amount: refundAmount,
      balanceBefore,
      balanceAfter: overBetPlayer.chips,
      description: `Uncalled bet refunded (${refundAmount})`,
    });
  }

  const pots = calculateSidePots(
    players.map((p) => ({
      playerId: p.id,
      totalBet: p.totalBetInHand,
      isFolded: p.isFolded,
    })),
  );

  const candidates = nonFolded.map((p) => ({
    playerId: p.id,
    username: p.username,
    seatIndex: p.seatIndex,
    holeCards: hand.holeCards.get(p.id) ?? [],
  }));

  const { awards, evaluations } = resolveShowdown(
    pots,
    candidates,
    hand.communityCards,
    hand.dealerSeatIndex,
    settings.maxPlayers,
  );

  const totalPot = pots.reduce((sum, pot) => sum + pot.amount, 0);
  const wonByPlayer = new Map<string, number>();

  for (const award of awards) {
    const winner = players.find((p) => p.id === award.playerId);
    if (!winner) continue;
    const balanceBefore = winner.chips;
    winner.chips += award.amount;
    wonByPlayer.set(winner.id, (wonByPlayer.get(winner.id) ?? 0) + award.amount);

    ledgerEvents.push({
      playerId: winner.id,
      type: 'POT_WIN',
      amount: award.amount,
      balanceBefore,
      balanceAfter: winner.chips,
      description: award.hand
        ? `Won ${award.amount} from pot #${award.potIndex + 1} (${award.hand.description})`
        : `Won ${award.amount} from pot #${award.potIndex + 1}`,
    });
  }

  const showdownPlayers = nonFolded.map((p) => ({
    playerId: p.id,
    username: p.username,
    cards: [...(hand.holeCards.get(p.id) ?? [])],
    evaluation: evaluations.get(p.id)!,
    netChange: (wonByPlayer.get(p.id) ?? 0) - p.totalBetInHand,
  }));

  const totalChipsAfter = players.reduce((sum, p) => sum + p.chips, 0);

  hand.street = 'SHOWDOWN';
  hand.isComplete = true;
  hand.activeSeatIndex = null;
  hand.activePlayerId = null;
  hand.turnDeadline = null;
  hand.result = {
    handNumber: hand.handNumber,
    completedAt: now,
    communityCards: [...hand.communityCards],
    totalPot,
    awards,
    showdownPlayers,
    reconciled: totalChipsAfter === hand.totalChipsBefore && players.every((p) => p.chips >= 0),
    totalChipsBefore: hand.totalChipsBefore,
    totalChipsAfter,
  };
}

function advanceStreet(
  hand: HandState,
  players: EnginePlayerState[],
  settings: RoomSettings,
  ledgerEvents: HandLedgerEvent[],
  now: number,
): boolean {
  const nonFolded = getPlayersInHandNotFolded(players);
  if (nonFolded.length === 1) {
    finishUncontestedHand(hand, players, nonFolded[0], ledgerEvents, now);
    return true;
  }

  if (hand.street === 'RIVER') {
    runOutBoardAndShowdown(hand, players, settings, ledgerEvents, now);
    return true;
  }

  // If fewer than 2 players can still make decisions (all-in scenario), run out board
  const ableToAct = getPlayersAbleToAct(players);
  if (ableToAct.length <= 1) {
    runOutBoardAndShowdown(hand, players, settings, ledgerEvents, now);
    return true;
  }

  // Reset per-street betting state
  for (const p of players) {
    p.currentBet = 0;
    p.hasActed = false;
    p.actedSinceLastFullRaise = false;
  }
  hand.currentBet = 0;
  hand.lastFullRaiseSize = settings.bigBlind;
  hand.lastFullRaiseId = 1;
  hand.playerRaiseVersionSeen.clear();

  if (hand.street === 'PREFLOP') {
    dealCommunityCards(hand, 3);
    hand.street = 'FLOP';
  } else if (hand.street === 'FLOP') {
    dealCommunityCards(hand, 1);
    hand.street = 'TURN';
  } else if (hand.street === 'TURN') {
    dealCommunityCards(hand, 1);
    hand.street = 'RIVER';
  }

  // Postflop first to act: first active player clockwise left of dealer button
  const firstPostflop = findNextSeat(
    players,
    hand.dealerSeatIndex,
    (p) => p.inCurrentHand && !p.isFolded && !p.isAllIn && p.chips > 0,
  );
  if (!firstPostflop) {
    runOutBoardAndShowdown(hand, players, settings, ledgerEvents, now);
    return true;
  }

  hand.activeSeatIndex = firstPostflop.seatIndex;
  hand.activePlayerId = firstPostflop.id;
  hand.turnDeadline = now + settings.turnTimerSeconds * 1000;
  return false;
}

/**
 * Applies a player action atomically to the current hand state.
 * Validates turn ownership, duplicate actionId, bet legality, and chip balances.
 */
export function applyPlayerAction(
  hand: HandState,
  players: EnginePlayerState[],
  settings: RoomSettings,
  playerId: string,
  actionId: string,
  type: PlayerActionType,
  amount?: number,
  now = Date.now(),
): ApplyActionResult {
  if (hand.isComplete) {
    throw new Error('Hand is already complete');
  }
  if (hand.processedActionIds.has(actionId)) {
    throw new Error('DUPLICATE_ACTION');
  }
  if (hand.activePlayerId !== playerId) {
    throw new Error('It is not your turn');
  }

  const player = players.find((p) => p.id === playerId);
  if (!player || !player.inCurrentHand || player.isFolded || player.isAllIn) {
    throw new Error('Player cannot act');
  }

  const seenVersion = hand.playerRaiseVersionSeen.get(playerId) ?? 0;
  const canReopenRaise = seenVersion < hand.lastFullRaiseId;

  const validated = validateAction(
    player,
    {
      currentBet: hand.currentBet,
      bigBlind: settings.bigBlind,
      lastFullRaiseSize: hand.lastFullRaiseSize,
      canReopenRaise,
    },
    type,
    amount,
  );

  // Commit action atomically
  hand.processedActionIds.add(actionId);

  const ledgerEvents: HandLedgerEvent[] = [];
  const balanceBefore = player.chips;

  if (validated.type === 'FOLD') {
    player.isFolded = true;
    player.hasActed = true;
  } else {
    player.chips -= validated.putInAmount;
    player.currentBet = validated.newCurrentBet;
    player.totalBetInHand += validated.putInAmount;
    player.hasActed = true;
    if (player.chips === 0) {
      player.isAllIn = true;
    }

    if (validated.newCurrentBet > hand.currentBet) {
      hand.currentBet = validated.newCurrentBet;
    }

    if (validated.isFullRaise) {
      hand.lastFullRaiseSize = validated.newLastFullRaiseSize;
      hand.lastFullRaiseId += 1;
      // Only the raiser has acted on the new full raise version
      hand.playerRaiseVersionSeen.set(playerId, hand.lastFullRaiseId);
    } else {
      hand.playerRaiseVersionSeen.set(playerId, hand.lastFullRaiseId);
    }

    if (validated.putInAmount > 0) {
      ledgerEvents.push({
        playerId: player.id,
        type:
          validated.type === 'ALL_IN'
            ? 'ALL_IN'
            : validated.type === 'CALL'
              ? 'CALL'
              : validated.type === 'RAISE'
                ? 'RAISE'
                : 'BET',
        amount: -validated.putInAmount,
        balanceBefore,
        balanceAfter: player.chips,
        description: `${validated.type} ${validated.putInAmount} (total street bet: ${player.currentBet})`,
      });
    }
  }

  player.lastAction = {
    type: validated.type,
    amount: validated.type === 'FOLD' || validated.type === 'CHECK' ? 0 : validated.newCurrentBet,
    timestamp: now,
  };

  const actionLog: HandActionLog = {
    id: actionId,
    handNumber: hand.handNumber,
    street: hand.street,
    playerId: player.id,
    username: player.username,
    type: validated.type,
    amount: validated.type === 'FOLD' || validated.type === 'CHECK' ? 0 : validated.putInAmount,
    timestamp: now,
  };
  hand.actions.push(actionLog);

  // Check if only one player remains
  const nonFolded = getPlayersInHandNotFolded(players);
  if (nonFolded.length === 1) {
    finishUncontestedHand(hand, players, nonFolded[0], ledgerEvents, now);
    return {
      hand,
      ledgerEvents,
      streetChanged: true,
      handCompleted: true,
      actionLog,
    };
  }

  // Check if street betting round is complete
  if (isBettingRoundComplete(hand, players)) {
    const completed = advanceStreet(hand, players, settings, ledgerEvents, now);
    return {
      hand,
      ledgerEvents,
      streetChanged: true,
      handCompleted: completed,
      actionLog,
    };
  }

  // Move to next player clockwise who can act
  const nextPlayer = findNextSeat(
    players,
    player.seatIndex,
    (p) => p.inCurrentHand && !p.isFolded && !p.isAllIn && p.chips > 0,
  );
  if (!nextPlayer) {
    const completed = advanceStreet(hand, players, settings, ledgerEvents, now);
    return {
      hand,
      ledgerEvents,
      streetChanged: true,
      handCompleted: completed,
      actionLog,
    };
  }

  hand.activeSeatIndex = nextPlayer.seatIndex;
  hand.activePlayerId = nextPlayer.id;
  hand.turnDeadline = now + settings.turnTimerSeconds * 1000;

  return {
    hand,
    ledgerEvents,
    streetChanged: false,
    handCompleted: false,
    actionLog,
  };
}

/**
 * Produces the public, sanitized hand state for broadcasting to all room participants.
 * NEVER includes private hole cards or deck state.
 */
export function toPublicHandState(
  hand: HandState,
  players: readonly EnginePlayerState[],
): PublicHandState {
  const sidePots = calculateSidePots(
    players.map((p) => ({
      playerId: p.id,
      totalBet: p.totalBetInHand,
      isFolded: p.isFolded,
    })),
  );
  const pot = sidePots.reduce((sum, s) => sum + s.amount, 0);

  return {
    handNumber: hand.handNumber,
    street: hand.street,
    dealerSeatIndex: hand.dealerSeatIndex,
    smallBlindSeatIndex: hand.smallBlindSeatIndex,
    bigBlindSeatIndex: hand.bigBlindSeatIndex,
    activeSeatIndex: hand.activeSeatIndex,
    activePlayerId: hand.activePlayerId,
    turnDeadline: hand.turnDeadline,
    communityCards: [...hand.communityCards],
    pot,
    sidePots,
    currentBet: hand.currentBet,
    minRaiseIncrement: hand.lastFullRaiseSize,
    lastFullRaiseSize: hand.lastFullRaiseSize,
    actions: [...hand.actions],
    isComplete: hand.isComplete,
    result: hand.result ? structuredClone(hand.result) : null,
  };
}

/**
 * Produces a public player view. Revealed cards are ONLY included after showdown
 * for non-folded eligible players.
 */
export function toPublicPlayer(
  p: EnginePlayerState,
  hand: HandState | null,
): PublicPlayer {
  let revealedCards: Card[] | undefined;
  if (hand?.isComplete && hand.result?.showdownPlayers.length) {
    const sp = hand.result.showdownPlayers.find((x) => x.playerId === p.id);
    if (sp) revealedCards = [...sp.cards];
  }

  return {
    id: p.id,
    username: p.username,
    isHost: p.isHost,
    seatIndex: p.seatIndex,
    chips: p.chips,
    currentBet: p.currentBet,
    totalBetInHand: p.totalBetInHand,
    isReady: p.isReady,
    isConnected: p.isConnected,
    isSittingOut: p.isSittingOut,
    isFolded: p.isFolded,
    isAllIn: p.isAllIn,
    inCurrentHand: p.inCurrentHand,
    hasActed: p.hasActed,
    rebuyCount: p.rebuyCount,
    lastAction: p.lastAction ? { ...p.lastAction } : null,
    revealedCards,
    holeCardCount: hand && p.inCurrentHand && !p.isFolded ? (hand.holeCards.get(p.id)?.length ?? 0) : 0,
  };
}
