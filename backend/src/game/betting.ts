import type { LegalActions, PlayerActionType } from '@poker/shared';

export interface BettingPlayerView {
  id: string;
  chips: number;
  currentBet: number;
  isFolded: boolean;
  isAllIn: boolean;
  inCurrentHand: boolean;
  hasActed: boolean;
}

export interface BettingContext {
  currentBet: number;
  bigBlind: number;
  lastFullRaiseSize: number;
  /** Whether raising is reopened for this player */
  canReopenRaise: boolean;
}

/**
 * Computes exact legal actions for a given active player.
 */
export function computeLegalActions(
  player: BettingPlayerView,
  ctx: BettingContext,
): LegalActions {
  const toCall = Math.max(0, ctx.currentBet - player.currentBet);
  const maxTotalBet = player.currentBet + player.chips;

  const canCheck = toCall === 0;
  const canCall = toCall > 0 && player.chips > toCall;
  const callAmount = Math.min(toCall, player.chips);
  const canFold = true;

  // Can bet only if no bet has been made on this street
  const canBet = ctx.currentBet === 0 && player.chips >= ctx.bigBlind;

  // Minimum raise total = currentBet + lastFullRaiseSize (at least bigBlind)
  const minRaiseIncrement = Math.max(ctx.lastFullRaiseSize, ctx.bigBlind);
  const minRaiseTo = ctx.currentBet === 0 ? ctx.bigBlind : ctx.currentBet + minRaiseIncrement;

  // Can raise only if facing a bet, raising is allowed (not blocked by a short all-in),
  // and player has more chips than just calling and can meet minRaiseTo (otherwise all-in).
  const canRaise =
    ctx.currentBet > 0 &&
    ctx.canReopenRaise &&
    player.chips > toCall &&
    maxTotalBet >= minRaiseTo;

  const canAllIn = player.chips > 0;

  return {
    canFold,
    canCheck,
    canCall,
    callAmount,
    canBet,
    canRaise,
    minRaiseTo: Math.min(minRaiseTo, maxTotalBet),
    maxRaiseTo: maxTotalBet,
    canAllIn,
    allInAmount: maxTotalBet,
  };
}

export interface ValidatedBettingAction {
  type: PlayerActionType;
  /** Amount added from player's stack on this action */
  putInAmount: number;
  /** New player currentBet for this street */
  newCurrentBet: number;
  /** True if this action counts as a full bet/raise that reopens betting */
  isFullRaise: boolean;
  /** New lastFullRaiseSize if isFullRaise */
  newLastFullRaiseSize: number;
}

export function validateAction(
  player: BettingPlayerView,
  ctx: BettingContext,
  type: PlayerActionType,
  requestedAmount?: number,
): ValidatedBettingAction {
  const legal = computeLegalActions(player, ctx);
  const toCall = Math.max(0, ctx.currentBet - player.currentBet);
  const maxTotalBet = player.currentBet + player.chips;
  const minRaiseIncrement = Math.max(ctx.lastFullRaiseSize, ctx.bigBlind);

  switch (type) {
    case 'FOLD':
      return {
        type: 'FOLD',
        putInAmount: 0,
        newCurrentBet: player.currentBet,
        isFullRaise: false,
        newLastFullRaiseSize: ctx.lastFullRaiseSize,
      };

    case 'CHECK':
      if (!legal.canCheck) {
        throw new Error(`Cannot check when facing a bet of ${ctx.currentBet} (to call: ${toCall})`);
      }
      return {
        type: 'CHECK',
        putInAmount: 0,
        newCurrentBet: player.currentBet,
        isFullRaise: false,
        newLastFullRaiseSize: ctx.lastFullRaiseSize,
      };

    case 'CALL': {
      if (toCall <= 0) {
        throw new Error('Nothing to call; use CHECK instead');
      }
      const putIn = Math.min(toCall, player.chips);
      const isAllInCall = putIn === player.chips;
      return {
        type: isAllInCall ? 'ALL_IN' : 'CALL',
        putInAmount: putIn,
        newCurrentBet: player.currentBet + putIn,
        isFullRaise: false,
        newLastFullRaiseSize: ctx.lastFullRaiseSize,
      };
    }

    case 'BET': {
      if (ctx.currentBet > 0) {
        throw new Error('Cannot bet when a bet already exists; use RAISE or CALL');
      }
      if (requestedAmount === undefined || !Number.isInteger(requestedAmount)) {
        throw new Error('Bet amount must be an integer');
      }
      if (requestedAmount < ctx.bigBlind && requestedAmount < maxTotalBet) {
        throw new Error(`Minimum bet is ${ctx.bigBlind}`);
      }
      if (requestedAmount > maxTotalBet) {
        throw new Error(`Cannot bet more than available stack (${maxTotalBet})`);
      }
      const putIn = requestedAmount - player.currentBet;
      const isAllIn = putIn === player.chips;
      return {
        type: isAllIn ? 'ALL_IN' : 'BET',
        putInAmount: putIn,
        newCurrentBet: requestedAmount,
        isFullRaise: requestedAmount >= ctx.bigBlind,
        newLastFullRaiseSize: requestedAmount >= ctx.bigBlind ? requestedAmount : ctx.lastFullRaiseSize,
      };
    }

    case 'RAISE': {
      if (ctx.currentBet === 0) {
        throw new Error('Cannot raise when no bet exists; use BET instead');
      }
      if (!ctx.canReopenRaise) {
        throw new Error('Raising is closed because the previous all-in was less than a minimum raise');
      }
      if (requestedAmount === undefined || !Number.isInteger(requestedAmount)) {
        throw new Error('Raise amount must be an integer representing the total street bet');
      }
      if (requestedAmount > maxTotalBet) {
        throw new Error(`Cannot raise above available stack (${maxTotalBet})`);
      }
      const minRaiseTo = ctx.currentBet + minRaiseIncrement;
      if (requestedAmount < minRaiseTo && requestedAmount < maxTotalBet) {
        throw new Error(`Minimum raise is to ${minRaiseTo}`);
      }
      const putIn = requestedAmount - player.currentBet;
      const raiseIncrement = requestedAmount - ctx.currentBet;
      const isFullRaise = raiseIncrement >= minRaiseIncrement;
      const isAllIn = putIn === player.chips;
      return {
        type: isAllIn ? 'ALL_IN' : 'RAISE',
        putInAmount: putIn,
        newCurrentBet: requestedAmount,
        isFullRaise,
        newLastFullRaiseSize: isFullRaise ? raiseIncrement : ctx.lastFullRaiseSize,
      };
    }

    case 'ALL_IN': {
      if (player.chips <= 0) {
        throw new Error('Player has no chips to go all-in');
      }
      const newTotal = maxTotalBet;
      const raiseIncrement = newTotal - ctx.currentBet;
      const isFullRaise =
        ctx.currentBet === 0
          ? newTotal >= ctx.bigBlind
          : raiseIncrement >= minRaiseIncrement;
      return {
        type: 'ALL_IN',
        putInAmount: player.chips,
        newCurrentBet: newTotal,
        isFullRaise,
        newLastFullRaiseSize: isFullRaise
          ? ctx.currentBet === 0
            ? newTotal
            : raiseIncrement
          : ctx.lastFullRaiseSize,
      };
    }

    default:
      throw new Error(`Unsupported action type: ${String(type)}`);
  }
}
