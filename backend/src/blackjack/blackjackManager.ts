import { randomUUID } from 'node:crypto';
import type {
  BlackjackAuthResponse,
  BlackjackDealerAction,
  BlackjackHandStatus,
  BlackjackPhase,
  BlackjackPlayerAction,
  BlackjackRoomState,
  BlackjackRoundResult,
  Card,
} from '@poker/shared';
import { RoomError } from '../rooms/roomManager.js';
import {
  generateRoomCode,
  generateSessionToken,
  hashSessionToken,
  SESSION_TTL_MS,
  verifyTokenHash,
} from '../sessions/sessionService.js';
import {
  calculateHandValue,
  createShoe,
  settleHand,
  SHOE_DECK_COUNT,
  SHOE_RESHUFFLE_THRESHOLD,
} from './blackjackEngine.js';

interface ManagedBjPlayer {
  id: string;
  username: string;
  isHouse: boolean;
  chips: number;
  bet: number;
  cards: Card[];
  status: BlackjackHandStatus;
  lastPayout: number;
  roundsPlayed: number;
  roundsWon: number;
  totalBuyIn: number;
  isConnected: boolean;
  hasBet: boolean;
  tokenHash: string;
  sessionExpiresAt: number;
  joinedAt: number;
}

interface ManagedBjRoom {
  code: string;
  phase: BlackjackPhase;
  housePlayerId: string;
  roundNumber: number;
  minBet: number;
  maxBet: number;
  startingChips: number;
  houseStartingChips: number;
  shoe: Card[];
  players: Map<string, ManagedBjPlayer>;
  activePlayerId: string | null;
  lastRoundResult: BlackjackRoundResult | null;
  updatedAt: number;
}

export interface BlackjackCallbacks {
  onStateChange: (roomCode: string, viewerPlayerId: string, state: BlackjackRoomState) => void;
  getRoomPlayerIds: (roomCode: string) => string[];
}

export class BlackjackManager {
  private readonly rooms = new Map<string, ManagedBjRoom>();

  constructor(private readonly callbacks: BlackjackCallbacks) {}

  private getRoomOrThrow(code: string): ManagedBjRoom {
    const normalized = code.trim().toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) {
      throw new RoomError('ROOM_NOT_FOUND', `Blackjack table ${normalized} not found`, 404);
    }
    return room;
  }

  private uniqueCode(): string {
    for (let i = 0; i < 20; i++) {
      const code = generateRoomCode();
      if (!this.rooms.has(code)) return code;
    }
    throw new RoomError('CODE_GENERATION_FAILED', 'Could not allocate room code', 500);
  }

  private drawCard(room: ManagedBjRoom): Card {
    if (room.shoe.length < 15) {
      room.shoe = createShoe(SHOE_DECK_COUNT);
    }
    return room.shoe.pop()!;
  }

  private getNonHousePlayers(room: ManagedBjRoom): ManagedBjPlayer[] {
    return Array.from(room.players.values())
      .filter((p) => !p.isHouse)
      .sort((a, b) => a.joinedAt - b.joinedAt);
  }

  private getBettingPlayers(room: ManagedBjRoom): ManagedBjPlayer[] {
    return this.getNonHousePlayers(room).filter((p) => p.hasBet && p.bet > 0);
  }

  private toViewForViewer(room: ManagedBjRoom, viewerPlayerId: string): BlackjackRoomState {
    const house = room.players.get(room.housePlayerId)!;
    const isViewerHouse = viewerPlayerId === room.housePlayerId;
    const revealDealerHole =
      isViewerHouse ||
      room.phase === 'DEALER_TURN' ||
      room.phase === 'SETTLEMENT' ||
      house.cards.length < 2;

    const dealerCards: Array<Card | null> = revealDealerHole
      ? [...house.cards]
      : [house.cards[0] ?? null, ...house.cards.slice(1).map(() => null)];

    const dealerValue = revealDealerHole
      ? calculateHandValue(house.cards)
      : house.cards.length > 0
        ? calculateHandValue([house.cards[0]])
        : null;

    const players = Array.from(room.players.values())
      .filter((p) => !p.isHouse)
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => ({
        id: p.id,
        username: p.username,
        isHouse: p.isHouse,
        chips: p.chips,
        bet: p.bet,
        cards: [...p.cards],
        value: calculateHandValue(p.cards),
        status: p.status,
        lastPayout: p.lastPayout,
        roundsPlayed: p.roundsPlayed,
        roundsWon: p.roundsWon,
        totalBuyIn: p.totalBuyIn,
        isConnected: p.isConnected,
        hasBet: p.hasBet,
      }));

    return {
      code: room.code,
      phase: room.phase,
      housePlayerId: room.housePlayerId,
      roundNumber: room.roundNumber,
      minBet: room.minBet,
      maxBet: room.maxBet,
      startingChips: room.startingChips,
      houseStartingChips: room.houseStartingChips,
      shoeRemaining: room.shoe.length,
      players,
      dealer: {
        playerId: house.id,
        username: house.username,
        chips: house.chips,
        cards: dealerCards,
        value: dealerValue,
        status: house.status,
        holeCardHidden: !revealDealerHole && house.cards.length >= 2,
      },
      activePlayerId: room.activePlayerId,
      lastRoundResult: room.lastRoundResult ? structuredClone(room.lastRoundResult) : null,
      updatedAt: room.updatedAt,
    };
  }

  private emitSync(room: ManagedBjRoom): void {
    room.updatedAt = Date.now();
    for (const p of room.players.values()) {
      this.callbacks.onStateChange(room.code, p.id, this.toViewForViewer(room, p.id));
    }
  }

  createRoom(input: {
    username: string;
    startingChips: number;
    houseStartingChips: number;
    minBet: number;
    maxBet: number;
  }): BlackjackAuthResponse {
    const code = this.uniqueCode();
    const houseId = randomUUID();
    const sessionToken = generateSessionToken();
    const now = Date.now();

    const house: ManagedBjPlayer = {
      id: houseId,
      username: input.username.trim(),
      isHouse: true,
      chips: input.houseStartingChips,
      bet: 0,
      cards: [],
      status: 'WAITING',
      lastPayout: 0,
      roundsPlayed: 0,
      roundsWon: 0,
      totalBuyIn: input.houseStartingChips,
      isConnected: true,
      hasBet: false,
      tokenHash: hashSessionToken(sessionToken),
      sessionExpiresAt: now + SESSION_TTL_MS,
      joinedAt: now,
    };

    const room: ManagedBjRoom = {
      code,
      phase: 'BETTING',
      housePlayerId: houseId,
      roundNumber: 0,
      minBet: input.minBet,
      maxBet: input.maxBet,
      startingChips: input.startingChips,
      houseStartingChips: input.houseStartingChips,
      shoe: createShoe(SHOE_DECK_COUNT),
      players: new Map([[houseId, house]]),
      activePlayerId: null,
      lastRoundResult: null,
      updatedAt: now,
    };

    this.rooms.set(code, room);

    return {
      roomCode: code,
      playerId: houseId,
      username: house.username,
      isHouse: true,
      sessionToken,
      room: this.toViewForViewer(room, houseId),
    };
  }

  joinRoom(roomCode: string, username: string): BlackjackAuthResponse {
    const room = this.getRoomOrThrow(roomCode);
    const trimmed = username.trim();
    const lower = trimmed.toLowerCase();

    for (const existing of room.players.values()) {
      if (existing.username.toLowerCase() === lower) {
        throw new RoomError('USERNAME_TAKEN', 'That username is already in use at this table', 409);
      }
    }

    if (room.players.size >= 8) {
      throw new RoomError('TABLE_FULL', 'Blackjack table is full (max 7 players + House)', 409);
    }

    const playerId = randomUUID();
    const sessionToken = generateSessionToken();
    const now = Date.now();

    const player: ManagedBjPlayer = {
      id: playerId,
      username: trimmed,
      isHouse: false,
      chips: room.startingChips,
      bet: 0,
      cards: [],
      status: 'WAITING',
      lastPayout: 0,
      roundsPlayed: 0,
      roundsWon: 0,
      totalBuyIn: room.startingChips,
      isConnected: true,
      hasBet: false,
      tokenHash: hashSessionToken(sessionToken),
      sessionExpiresAt: now + SESSION_TTL_MS,
      joinedAt: now,
    };

    room.players.set(playerId, player);
    this.emitSync(room);

    return {
      roomCode: room.code,
      playerId,
      username: trimmed,
      isHouse: false,
      sessionToken,
      room: this.toViewForViewer(room, playerId),
    };
  }

  authenticateSession(roomCode: string, sessionToken: string) {
    const room = this.getRoomOrThrow(roomCode);
    const now = Date.now();
    for (const p of room.players.values()) {
      if (p.sessionExpiresAt > now && verifyTokenHash(sessionToken, p.tokenHash)) {
        return {
          room: this.toViewForViewer(room, p.id),
          playerId: p.id,
          username: p.username,
          isHouse: p.isHouse,
        };
      }
    }
    throw new RoomError('INVALID_SESSION', 'Invalid or expired session token', 401);
  }

  getRoomState(roomCode: string, viewerPlayerId: string): BlackjackRoomState {
    const room = this.getRoomOrThrow(roomCode);
    return this.toViewForViewer(room, viewerPlayerId);
  }

  setConnectionStatus(roomCode: string, playerId: string, connected: boolean): void {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return;
    const p = room.players.get(playerId);
    if (!p) return;
    p.isConnected = connected;
    this.emitSync(room);
  }

  placeBet(roomCode: string, playerId: string, amount: number): BlackjackRoomState {
    const room = this.getRoomOrThrow(roomCode);
    if (room.phase !== 'BETTING') {
      throw new RoomError('NOT_BETTING_PHASE', 'Bets can only be placed between rounds');
    }
    const player = room.players.get(playerId);
    if (!player || player.isHouse) {
      throw new RoomError('FORBIDDEN', 'Only players (not the House) can place bets', 403);
    }
    if (amount < room.minBet || amount > room.maxBet) {
      throw new RoomError('INVALID_BET', `Bet must be between ${room.minBet} and ${room.maxBet}`);
    }
    // Refund previous bet if changing bet before deal
    const available = player.chips + player.bet;
    if (amount > available) {
      throw new RoomError('INSUFFICIENT_CHIPS', 'Not enough chips for that bet');
    }

    player.chips = available - amount;
    player.bet = amount;
    player.hasBet = true;
    player.status = 'WAITING';
    player.cards = [];
    player.lastPayout = 0;

    this.emitSync(room);
    return this.toViewForViewer(room, playerId);
  }

  dealRound(roomCode: string, requesterId: string): BlackjackRoomState {
    const room = this.getRoomOrThrow(roomCode);
    if (requesterId !== room.housePlayerId) {
      throw new RoomError('FORBIDDEN', 'Only the House can deal cards', 403);
    }
    if (room.phase !== 'BETTING') {
      throw new RoomError('INVALID_PHASE', 'Round is already in progress');
    }

    const bettors = this.getBettingPlayers(room);
    if (bettors.length === 0) {
      throw new RoomError('NO_BETS', 'At least one player must place a bet before dealing');
    }

    // Reshuffle shoe if below threshold
    if (room.shoe.length < SHOE_DECK_COUNT * 52 * SHOE_RESHUFFLE_THRESHOLD) {
      room.shoe = createShoe(SHOE_DECK_COUNT);
    }

    const house = room.players.get(room.housePlayerId)!;
    room.roundNumber += 1;
    room.lastRoundResult = null;
    house.cards = [];
    house.status = 'PLAYING';

    for (const p of this.getNonHousePlayers(room)) {
      p.cards = [];
      p.lastPayout = 0;
      p.status = p.hasBet && p.bet > 0 ? 'PLAYING' : 'WAITING';
    }

    // Deal 2 cards each (player -> house -> player -> house)
    for (let r = 0; r < 2; r++) {
      for (const p of bettors) {
        p.cards.push(this.drawCard(room));
      }
      house.cards.push(this.drawCard(room));
    }

    const dealerVal = calculateHandValue(house.cards);
    if (dealerVal.isBlackjack) {
      house.status = 'BLACKJACK';
      this.settleRound(room);
      this.emitSync(room);
      return this.toViewForViewer(room, requesterId);
    }

    // Mark player natural blackjacks
    for (const p of bettors) {
      if (calculateHandValue(p.cards).isBlackjack) {
        p.status = 'BLACKJACK';
      }
    }

    const nextPlayer = bettors.find((p) => p.status === 'PLAYING');
    if (nextPlayer) {
      room.phase = 'PLAYER_TURNS';
      room.activePlayerId = nextPlayer.id;
    } else {
      // Everyone had natural blackjack — go straight to House turn / settle
      room.phase = 'DEALER_TURN';
      room.activePlayerId = house.id;
    }

    this.emitSync(room);
    return this.toViewForViewer(room, requesterId);
  }

  private advanceAfterPlayerAction(room: ManagedBjRoom): void {
    const bettors = this.getBettingPlayers(room);
    const next = bettors.find((p) => p.status === 'PLAYING');
    if (next) {
      room.activePlayerId = next.id;
      return;
    }

    // If every player busted or got natural BJ, House can still reveal or settle right away
    const anyStandingNonBust = bettors.some((p) => p.status === 'STAND');
    if (!anyStandingNonBust) {
      this.settleRound(room);
      return;
    }

    room.phase = 'DEALER_TURN';
    room.activePlayerId = room.housePlayerId;
  }

  playerAction(
    roomCode: string,
    playerId: string,
    action: BlackjackPlayerAction,
  ): BlackjackRoomState {
    const room = this.getRoomOrThrow(roomCode);
    if (room.phase !== 'PLAYER_TURNS') {
      throw new RoomError('INVALID_PHASE', 'Not in player turns phase');
    }
    if (room.activePlayerId !== playerId) {
      throw new RoomError('NOT_YOUR_TURN', 'It is not your turn');
    }
    const player = room.players.get(playerId);
    if (!player || player.status !== 'PLAYING') {
      throw new RoomError('CANNOT_ACT', 'Player cannot act');
    }

    if (action === 'HIT') {
      player.cards.push(this.drawCard(room));
      const val = calculateHandValue(player.cards);
      if (val.isBust) {
        player.status = 'BUST';
        this.advanceAfterPlayerAction(room);
      } else if (val.total === 21) {
        player.status = 'STAND';
        this.advanceAfterPlayerAction(room);
      }
    } else if (action === 'STAND') {
      player.status = 'STAND';
      this.advanceAfterPlayerAction(room);
    } else if (action === 'DOUBLE') {
      if (player.cards.length !== 2) {
        throw new RoomError('INVALID_DOUBLE', 'Can only double down on your initial two cards');
      }
      if (player.chips < player.bet) {
        throw new RoomError('INSUFFICIENT_CHIPS', 'Not enough chips to double down');
      }
      player.chips -= player.bet;
      player.bet *= 2;
      player.cards.push(this.drawCard(room));
      const val = calculateHandValue(player.cards);
      player.status = val.isBust ? 'BUST' : 'STAND';
      this.advanceAfterPlayerAction(room);
    }

    this.emitSync(room);
    return this.toViewForViewer(room, playerId);
  }

  dealerAction(
    roomCode: string,
    requesterId: string,
    action: BlackjackDealerAction,
  ): BlackjackRoomState {
    const room = this.getRoomOrThrow(roomCode);
    if (requesterId !== room.housePlayerId) {
      throw new RoomError('FORBIDDEN', 'Only the House can play the dealer hand', 403);
    }
    if (room.phase !== 'DEALER_TURN') {
      throw new RoomError('INVALID_PHASE', 'It is not the House turn');
    }

    const house = room.players.get(room.housePlayerId)!;

    if (action === 'HIT') {
      house.cards.push(this.drawCard(room));
      const val = calculateHandValue(house.cards);
      if (val.isBust) {
        house.status = 'BUST';
        this.settleRound(room);
      } else if (val.total === 21) {
        house.status = 'STAND';
        this.settleRound(room);
      }
    } else if (action === 'STAND') {
      house.status = 'STAND';
      this.settleRound(room);
    }

    this.emitSync(room);
    return this.toViewForViewer(room, requesterId);
  }

  private settleRound(room: ManagedBjRoom): void {
    const house = room.players.get(room.housePlayerId)!;
    const dealerVal = calculateHandValue(house.cards);
    const bettors = this.getBettingPlayers(room);
    let houseNetChange = 0;

    const outcomes: BlackjackRoundResult['outcomes'] = [];

    for (const p of bettors) {
      const pVal = calculateHandValue(p.cards);
      const outcome = settleHand({ bet: p.bet, playerValue: pVal }, dealerVal);

      p.status = outcome.status;
      p.lastPayout = outcome.payout;
      p.chips += outcome.payout;
      p.roundsPlayed += 1;
      if (outcome.netChange > 0) p.roundsWon += 1;

      // Opposite of player's net change goes to/from the House bankroll
      houseNetChange -= outcome.netChange;

      outcomes.push({
        playerId: p.id,
        username: p.username,
        bet: p.bet,
        status: outcome.status,
        payout: outcome.payout,
        netChange: outcome.netChange,
      });
    }

    house.chips += houseNetChange;
    house.roundsPlayed += 1;
    if (houseNetChange > 0) house.roundsWon += 1;

    room.phase = 'SETTLEMENT';
    room.activePlayerId = null;
    room.lastRoundResult = {
      roundNumber: room.roundNumber,
      dealerTotal: dealerVal.total,
      dealerBust: dealerVal.isBust,
      dealerBlackjack: dealerVal.isBlackjack,
      outcomes,
      houseNetChange,
      completedAt: Date.now(),
    };
  }

  nextRound(roomCode: string, requesterId: string): BlackjackRoomState {
    const room = this.getRoomOrThrow(roomCode);
    if (requesterId !== room.housePlayerId) {
      throw new RoomError('FORBIDDEN', 'Only the House can start the next round', 403);
    }
    if (room.phase !== 'SETTLEMENT') {
      throw new RoomError('INVALID_PHASE', 'Finish the current round first');
    }

    const house = room.players.get(room.housePlayerId)!;
    house.cards = [];
    house.status = 'WAITING';

    for (const p of this.getNonHousePlayers(room)) {
      p.cards = [];
      p.bet = 0;
      p.hasBet = false;
      p.lastPayout = 0;
      p.status = 'WAITING';
    }

    room.phase = 'BETTING';
    room.activePlayerId = null;
    this.emitSync(room);
    return this.toViewForViewer(room, requesterId);
  }

  rebuy(roomCode: string, playerId: string, amount: number): BlackjackRoomState {
    const room = this.getRoomOrThrow(roomCode);
    if (room.phase !== 'BETTING' && room.phase !== 'SETTLEMENT') {
      throw new RoomError('INVALID_PHASE', 'Can only add chips between rounds');
    }
    const p = room.players.get(playerId);
    if (!p) throw new RoomError('PLAYER_NOT_FOUND', 'Player not found', 404);
    p.chips += amount;
    p.totalBuyIn += amount;
    this.emitSync(room);
    return this.toViewForViewer(room, playerId);
  }

  transferHouse(roomCode: string, requesterId: string, targetPlayerId: string): BlackjackRoomState {
    const room = this.getRoomOrThrow(roomCode);
    if (requesterId !== room.housePlayerId) {
      throw new RoomError('FORBIDDEN', 'Only the current House can pass the House role', 403);
    }
    if (room.phase !== 'BETTING' && room.phase !== 'SETTLEMENT') {
      throw new RoomError('INVALID_PHASE', 'Can only switch House between rounds');
    }
    const oldHouse = room.players.get(room.housePlayerId)!;
    const newHouse = room.players.get(targetPlayerId);
    if (!newHouse || newHouse.id === oldHouse.id) {
      throw new RoomError('INVALID_TARGET', 'Select another player to become the House');
    }

    // Refund any pending bet on the incoming House player
    if (newHouse.bet > 0) {
      newHouse.chips += newHouse.bet;
      newHouse.bet = 0;
      newHouse.hasBet = false;
    }

    oldHouse.isHouse = false;
    oldHouse.cards = [];
    oldHouse.bet = 0;
    oldHouse.hasBet = false;
    oldHouse.status = 'WAITING';

    newHouse.isHouse = true;
    newHouse.cards = [];
    newHouse.status = 'WAITING';

    room.housePlayerId = newHouse.id;
    this.emitSync(room);
    return this.toViewForViewer(room, requesterId);
  }
}
