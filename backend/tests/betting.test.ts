import { describe, expect, it } from 'vitest';
import { computeLegalActions, validateAction } from '../src/game/betting.js';

describe('Betting Validation', () => {
  const basePlayer = {
    id: 'p1',
    chips: 1000,
    currentBet: 100,
    isFolded: false,
    isAllIn: false,
    inCurrentHand: true,
    hasActed: false,
  };

  it('computes legal actions when facing a bet', () => {
    const legal = computeLegalActions(basePlayer, {
      currentBet: 300,
      bigBlind: 100,
      lastFullRaiseSize: 200,
      canReopenRaise: true,
    });
    expect(legal.canFold).toBe(true);
    expect(legal.canCheck).toBe(false);
    expect(legal.canCall).toBe(true);
    expect(legal.callAmount).toBe(200);
    expect(legal.canRaise).toBe(true);
    expect(legal.minRaiseTo).toBe(500); // 300 + 200
    expect(legal.maxRaiseTo).toBe(1100);
  });

  it('rejects check when facing a bet', () => {
    expect(() =>
      validateAction(
        basePlayer,
        { currentBet: 300, bigBlind: 100, lastFullRaiseSize: 200, canReopenRaise: true },
        'CHECK',
      ),
    ).toThrow(/Cannot check/);
  });

  it('rejects raises below minimum raise size unless all-in', () => {
    expect(() =>
      validateAction(
        basePlayer,
        { currentBet: 300, bigBlind: 100, lastFullRaiseSize: 200, canReopenRaise: true },
        'RAISE',
        450,
      ),
    ).toThrow(/Minimum raise is to 500/);

    const valid = validateAction(
      basePlayer,
      { currentBet: 300, bigBlind: 100, lastFullRaiseSize: 200, canReopenRaise: true },
      'RAISE',
      500,
    );
    expect(valid.type).toBe('RAISE');
    expect(valid.putInAmount).toBe(400);
    expect(valid.isFullRaise).toBe(true);
  });

  it('prevents raising when betting is not reopened after short all-in', () => {
    const legal = computeLegalActions(basePlayer, {
      currentBet: 350,
      bigBlind: 100,
      lastFullRaiseSize: 200,
      canReopenRaise: false,
    });
    expect(legal.canRaise).toBe(false);
    expect(legal.canCall).toBe(true);
    expect(() =>
      validateAction(
        basePlayer,
        { currentBet: 350, bigBlind: 100, lastFullRaiseSize: 200, canReopenRaise: false },
        'RAISE',
        600,
      ),
    ).toThrow(/Raising is closed/);
  });
});
