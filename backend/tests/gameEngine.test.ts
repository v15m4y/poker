import { describe, expect, it } from 'vitest';
import { DEFAULT_ROOM_SETTINGS } from '@poker/shared';
import {
  applyPlayerAction,
  startNewHand,
  toPublicHandState,
  toPublicPlayer,
  type EnginePlayerState,
} from '../src/game/gameEngine.js';

function makePlayer(id: string, username: string, seatIndex: number, chips = 10000): EnginePlayerState {
  return {
    id,
    username,
    isHost: seatIndex === 0,
    seatIndex,
    chips,
    currentBet: 0,
    totalBetInHand: 0,
    isReady: true,
    isConnected: true,
    isSittingOut: false,
    isFolded: false,
    isAllIn: false,
    inCurrentHand: false,
    hasActed: false,
    actedSinceLastFullRaise: false,
    rebuyCount: 0,
    lastAction: null,
  };
}

describe('Texas Holdem Game Engine', () => {
  const settings = { ...DEFAULT_ROOM_SETTINGS };

  it('runs a full heads-up hand with correct blind order and chip reconciliation', () => {
    const players = [makePlayer('p1', 'Alice', 0), makePlayer('p2', 'Bob', 1)];
    const { hand } = startNewHand(players, settings, 1, null, 1000);

    // Heads-up: dealer = SB (p1), BB = p2, first to act preflop = p1 (SB/BTN)
    expect(hand.dealerSeatIndex).toBe(0);
    expect(hand.smallBlindSeatIndex).toBe(0);
    expect(hand.bigBlindSeatIndex).toBe(1);
    expect(hand.activePlayerId).toBe('p1');
    expect(players[0].chips).toBe(9950);
    expect(players[1].chips).toBe(9900);

    // Verify public state does NOT expose hole cards
    const pubHand = toPublicHandState(hand, players);
    expect('holeCards' in pubHand).toBe(false);
    expect('deck' in pubHand).toBe(false);
    const pubAlice = toPublicPlayer(players[0], hand);
    expect(pubAlice.revealedCards).toBeUndefined();
    expect(pubAlice.holeCardCount).toBe(2);

    // p1 calls, p2 checks -> flop
    applyPlayerAction(hand, players, settings, 'p1', 'a1', 'CALL', undefined, 1100);
    const r2 = applyPlayerAction(hand, players, settings, 'p2', 'a2', 'CHECK', undefined, 1200);
    expect(r2.streetChanged).toBe(true);
    expect(hand.street).toBe('FLOP');
    expect(hand.communityCards).toHaveLength(3);
    // Postflop HU: BB (p2) acts first
    expect(hand.activePlayerId).toBe('p2');

    // Check down flop, turn, river to showdown
    applyPlayerAction(hand, players, settings, 'p2', 'a3', 'CHECK', undefined, 1300);
    applyPlayerAction(hand, players, settings, 'p1', 'a4', 'CHECK', undefined, 1400);
    expect(hand.street).toBe('TURN');
    expect(hand.communityCards).toHaveLength(4);

    applyPlayerAction(hand, players, settings, 'p2', 'a5', 'CHECK', undefined, 1500);
    applyPlayerAction(hand, players, settings, 'p1', 'a6', 'CHECK', undefined, 1600);
    expect(hand.street).toBe('RIVER');
    expect(hand.communityCards).toHaveLength(5);

    applyPlayerAction(hand, players, settings, 'p2', 'a7', 'CHECK', undefined, 1700);
    const end = applyPlayerAction(hand, players, settings, 'p1', 'a8', 'CHECK', undefined, 1800);
    expect(end.handCompleted).toBe(true);
    expect(hand.isComplete).toBe(true);
    expect(hand.result?.reconciled).toBe(true);
    expect(hand.result?.totalPot).toBe(200);
    expect(players[0].chips + players[1].chips).toBe(20000);
  });

  it('prevents duplicate actionIds and out-of-turn actions', () => {
    const players = [makePlayer('p1', 'Alice', 0), makePlayer('p2', 'Bob', 1)];
    const { hand } = startNewHand(players, settings, 1, null, 1000);

    // Out of turn
    expect(() =>
      applyPlayerAction(hand, players, settings, 'p2', 'dup1', 'CALL', undefined, 1100),
    ).toThrow(/not your turn/);

    applyPlayerAction(hand, players, settings, 'p1', 'dup1', 'CALL', undefined, 1100);
    // Duplicate actionId
    expect(() =>
      applyPlayerAction(hand, players, settings, 'p2', 'dup1', 'CHECK', undefined, 1200),
    ).toThrow(/DUPLICATE_ACTION/);
  });

  it('handles 9-player game with staggered all-in and full chip reconciliation', () => {
    const stacks = [500, 1200, 3000, 10000, 10000, 10000, 10000, 10000, 10000];
    const players = stacks.map((s, i) => makePlayer(`p${i}`, `Player${i}`, i, s));
    const initialTotal = stacks.reduce((a, b) => a + b, 0);

    const { hand } = startNewHand(players, settings, 1, null, 1000);
    // 9 players: BTN=0, SB=1, BB=2, UTG=3
    expect(hand.dealerSeatIndex).toBe(0);
    expect(hand.smallBlindSeatIndex).toBe(1);
    expect(hand.bigBlindSeatIndex).toBe(2);
    expect(hand.activePlayerId).toBe('p3');

    let seq = 0;
    while (!hand.isComplete && seq < 50) {
      const actor = hand.activePlayerId!;
      const p = players.find((x) => x.id === actor)!;
      if (seq < 3) {
        applyPlayerAction(hand, players, settings, actor, `act-${seq}`, 'ALL_IN', undefined, 2000 + seq);
      } else if (p.seatIndex === 0 || p.seatIndex === 1 || p.seatIndex === 2) {
        applyPlayerAction(hand, players, settings, actor, `act-${seq}`, 'CALL', undefined, 2000 + seq);
      } else {
        applyPlayerAction(hand, players, settings, actor, `act-${seq}`, 'FOLD', undefined, 2000 + seq);
      }
      seq++;
    }

    expect(hand.isComplete).toBe(true);
    expect(hand.result?.reconciled).toBe(true);
    const finalTotal = players.reduce((a, b) => a + b.chips, 0);
    expect(finalTotal).toBe(initialTotal);
    expect(players.every((p) => p.chips >= 0)).toBe(true);
  });

  it('awards uncontested pot when everyone else folds', () => {
    const players = [
      makePlayer('p1', 'Alice', 0),
      makePlayer('p2', 'Bob', 1),
      makePlayer('p3', 'Charlie', 2),
    ];
    const { hand } = startNewHand(players, settings, 1, null, 1000);
    // BTN=p1, SB=p2(50), BB=p3(100), UTG=p1
    applyPlayerAction(hand, players, settings, 'p1', 'f1', 'FOLD', undefined, 1100);
    const res = applyPlayerAction(hand, players, settings, 'p2', 'f2', 'FOLD', undefined, 1200);
    expect(res.handCompleted).toBe(true);
    expect(hand.result?.uncontestedWinnerId).toBe('p3');
    expect(players[2].chips).toBe(10050);
    expect(hand.result?.reconciled).toBe(true);
  });
});
