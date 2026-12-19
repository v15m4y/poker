import { randomUUID } from 'node:crypto';
import {
  DEFAULT_ROOM_SETTINGS,
  MIN_PLAYERS_TO_START,
  SHOWDOWN_DISPLAY_MS,
  type AuthSessionResponse,
  type ChipTransactionView,
  type HandResult,
  type PlayerActionType,
  type PrivatePlayerPayload,
  type PublicPlayer,
  type PublicRoomState,
  type RoomSessionSummary,
  type RoomSettings,
  type RoomStatus,
} from '@poker/shared';
import {
  applyPlayerAction,
  getLegalActionsForPlayer,
  startNewHand,
  toPublicHandState,
  toPublicPlayer,
  type EnginePlayerState,
  type HandLedgerEvent,
  type HandState,
} from '../game/gameEngine.js';
import type { GamePersistence } from '../database/persistence.js';
import {
  generateRoomCode,
  generateSessionToken,
  hashSessionToken,
  SESSION_TTL_MS,
  verifyTokenHash,
} from '../sessions/sessionService.js';

export class RoomError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
    this.name = 'RoomError';
  }
}

interface ManagedPlayer extends EnginePlayerState {
  tokenHash: string;
  sessionExpiresAt: number;
  totalBuyIn: number;
  handsPlayed: number;
  handsWon: number;
  biggestPotWon: number;
  joinedAt: number;
  lastSeenAt: number;
  /** Distinct seat index when seated, null when in lobby */
  seatIndex: number;
  isSeated: boolean;
}

interface ManagedRoom {
  code: string;
  status: RoomStatus;
  settings: RoomSettings;
  hostPlayerId: string;
  players: Map<string, ManagedPlayer>;
  hand: HandState | null;
  handCount: number;
  lastDealerSeatIndex: number | null;
  handHistory: HandResult[];
  ledger: ChipTransactionView[];
  processedRebuyIds: Set<string>;
  turnTimer: NodeJS.Timeout | null;
  nextHandTimer: NodeJS.Timeout | null;
  pauseAfterHand: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface RoomEventCallbacks {
  onStateChange: (roomCode: string, state: PublicRoomState) => void;
  onPrivateUpdate: (roomCode: string, playerId: string, payload: PrivatePlayerPayload) => void;
  onHandResult: (roomCode: string, result: HandResult) => void;
  onActionBroadcast: (
    roomCode: string,
    action: {
      playerId: string;
      username: string;
      type: PlayerActionType;
      amount: number;
      street: string;
    },
  ) => void;
  onRoomClosed: (roomCode: string) => void;
}

export class RoomManager {
  private readonly rooms = new Map<string, ManagedRoom>();
  private readonly showdownDisplayMs: number;

  constructor(
    private readonly persistence: GamePersistence,
    private readonly callbacks: RoomEventCallbacks,
    options?: { showdownDisplayMs?: number },
  ) {
    this.showdownDisplayMs = options?.showdownDisplayMs ?? SHOWDOWN_DISPLAY_MS;
  }

  private getRoomOrThrow(code: string): ManagedRoom {
    const normalized = code.trim().toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) {
      throw new RoomError('ROOM_NOT_FOUND', `Room ${normalized} not found`, 404);
    }
    return room;
  }

  private generateUniqueCode(): string {
    for (let i = 0; i < 20; i++) {
      const code = generateRoomCode();
      if (!this.rooms.has(code)) return code;
    }
    throw new RoomError('CODE_GENERATION_FAILED', 'Could not allocate unique room code', 500);
  }

  private toPublicRoomState(room: ManagedRoom): PublicRoomState {
    const publicPlayers: PublicPlayer[] = Array.from(room.players.values())
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => {
        const pub = toPublicPlayer(p, room.hand);
        pub.seatIndex = p.isSeated ? p.seatIndex : null;
        return pub;
      });

    return {
      code: room.code,
      status: room.status,
      settings: { ...room.settings },
      hostPlayerId: room.hostPlayerId,
      players: publicPlayers,
      hand: room.hand
        ? toPublicHandState(
            room.hand,
            Array.from(room.players.values()).filter((p) => p.isSeated),
          )
        : null,
      handCount: room.handCount,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    };
  }

  private buildPrivatePayload(room: ManagedRoom, player: ManagedPlayer): PrivatePlayerPayload {
    const holeCards =
      room.hand && player.inCurrentHand && !player.isFolded
        ? [...(room.hand.holeCards.get(player.id) ?? [])]
        : [];

    const seatedPlayers = Array.from(room.players.values()).filter((p) => p.isSeated);
    const legalActions =
      room.hand && !room.hand.isComplete
        ? getLegalActionsForPlayer(room.hand, seatedPlayers, player.id, room.settings)
        : null;

    const needsRebuy =
      player.isSeated &&
      player.chips === 0 &&
      (!room.hand || room.hand.isComplete || !player.inCurrentHand);

    const remainingRebuys = room.settings.rebuyEnabled
      ? Math.max(0, room.settings.maxRebuys - player.rebuyCount)
      : 0;

    return {
      playerId: player.id,
      holeCards,
      legalActions,
      needsRebuy,
      remainingRebuys,
    };
  }

  private emitRoomSync(room: ManagedRoom): void {
    room.updatedAt = Date.now();
    this.callbacks.onStateChange(room.code, this.toPublicRoomState(room));
    for (const player of room.players.values()) {
      this.callbacks.onPrivateUpdate(room.code, player.id, this.buildPrivatePayload(room, player));
    }
  }

  private appendLedger(
    room: ManagedRoom,
    player: ManagedPlayer,
    handNumber: number | null,
    type: ChipTransactionView['type'],
    amount: number,
    balanceBefore: number,
    balanceAfter: number,
    description: string,
    idempotencyKey?: string,
  ): void {
    const entry: ChipTransactionView = {
      id: randomUUID(),
      handNumber,
      playerId: player.id,
      username: player.username,
      type,
      amount,
      balanceBefore,
      balanceAfter,
      description,
      createdAt: Date.now(),
    };
    room.ledger.push(entry);
    void this.persistence
      .recordTransaction({
        roomCode: room.code,
        handNumber,
        playerId: player.id,
        type,
        amount,
        balanceBefore,
        balanceAfter,
        idempotencyKey,
        description,
      })
      .catch((err) => console.error('[persistence] recordTransaction error:', err));
  }

  private applyHandLedgerEvents(
    room: ManagedRoom,
    handNumber: number,
    events: readonly HandLedgerEvent[],
  ): void {
    for (const ev of events) {
      const player = room.players.get(ev.playerId);
      if (!player) continue;
      this.appendLedger(
        room,
        player,
        handNumber,
        ev.type,
        ev.amount,
        ev.balanceBefore,
        ev.balanceAfter,
        ev.description,
      );
    }
  }

  private clearTimers(room: ManagedRoom): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.nextHandTimer) {
      clearTimeout(room.nextHandTimer);
      room.nextHandTimer = null;
    }
  }

  private scheduleTurnTimer(room: ManagedRoom): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (!room.hand || room.hand.isComplete || !room.hand.activePlayerId || !room.hand.turnDeadline) {
      return;
    }
    const activePlayerId = room.hand.activePlayerId;
    const expectedHandNumber = room.hand.handNumber;
    const delay = Math.max(0, room.hand.turnDeadline - Date.now());

    room.turnTimer = setTimeout(() => {
      try {
        const current = this.rooms.get(room.code);
        if (
          !current ||
          !current.hand ||
          current.hand.isComplete ||
          current.hand.handNumber !== expectedHandNumber ||
          current.hand.activePlayerId !== activePlayerId
        ) {
          return;
        }
        const player = current.players.get(activePlayerId);
        if (!player) return;
        const canCheck = player.currentBet >= current.hand.currentBet;
        this.performAction(
          current.code,
          activePlayerId,
          `timeout-${expectedHandNumber}-${Date.now()}`,
          canCheck ? 'CHECK' : 'FOLD',
        );
      } catch (err) {
        console.error('[turnTimer] auto-action failed:', err);
      }
    }, delay);
  }

  private finalizeCompletedHand(room: ManagedRoom): void {
    const hand = room.hand;
    if (!hand || !hand.result) return;

    this.clearTimers(room);
    room.lastDealerSeatIndex = hand.dealerSeatIndex;
    room.handHistory.push(structuredClone(hand.result));

    // Update per-player summary stats
    const winners = new Set<string>();
    const wonAmounts = new Map<string, number>();
    for (const award of hand.result.awards) {
      winners.add(award.playerId);
      wonAmounts.set(award.playerId, (wonAmounts.get(award.playerId) ?? 0) + award.amount);
    }

    for (const p of room.players.values()) {
      if (p.inCurrentHand) {
        p.handsPlayed += 1;
      }
      if (winners.has(p.id)) {
        p.handsWon += 1;
        const won = wonAmounts.get(p.id) ?? 0;
        if (won > p.biggestPotWon) {
          p.biggestPotWon = won;
        }
      }
      void this.persistence
        .updatePlayerStats(room.code, p.id, {
          chips: p.chips,
          totalBuyIn: p.totalBuyIn,
          rebuyCount: p.rebuyCount,
          handsPlayed: p.handsPlayed,
          handsWon: p.handsWon,
          biggestPotWon: p.biggestPotWon,
        })
        .catch((err) => console.error('[persistence] updatePlayerStats error:', err));
    }

    void this.persistence
      .recordCompletedHand({
        roomCode: room.code,
        handNumber: hand.handNumber,
        dealerSeatIndex: hand.dealerSeatIndex,
        smallBlindSeatIndex: hand.smallBlindSeatIndex,
        bigBlindSeatIndex: hand.bigBlindSeatIndex,
        result: hand.result,
      })
      .catch((err) => console.error('[persistence] recordCompletedHand error:', err));

    this.callbacks.onHandResult(room.code, structuredClone(hand.result));

    // Pause if host requested pause between hands
    if (room.pauseAfterHand) {
      room.pauseAfterHand = false;
      room.status = 'PAUSED';
      void this.persistence
        .updateRoomStatus(room.code, 'PAUSED')
        .catch((err) => console.error('[persistence] updateRoomStatus error:', err));
      return;
    }

    // Schedule next hand automatically if enough eligible players
    if (room.status === 'PLAYING') {
      room.nextHandTimer = setTimeout(() => {
        const current = this.rooms.get(room.code);
        if (!current || current.status !== 'PLAYING') return;
        const eligible = Array.from(current.players.values()).filter(
          (p) => p.isSeated && p.chips > 0 && !p.isSittingOut,
        );
        if (eligible.length >= MIN_PLAYERS_TO_START) {
          try {
            this.dealNextHand(current);
          } catch (err) {
            console.error('[nextHand] failed to deal next hand:', err);
          }
        } else {
          current.status = 'PAUSED';
          void this.persistence
            .updateRoomStatus(current.code, 'PAUSED')
            .catch((e) => console.error('[persistence] updateRoomStatus error:', e));
          this.emitRoomSync(current);
        }
      }, this.showdownDisplayMs);
    }
  }

  private dealNextHand(room: ManagedRoom): void {
    const seatedPlayers = Array.from(room.players.values()).filter((p) => p.isSeated);
    const eligible = seatedPlayers.filter((p) => p.chips > 0 && !p.isSittingOut);
    if (eligible.length < MIN_PLAYERS_TO_START) {
      throw new RoomError(
        'NOT_ENOUGH_PLAYERS',
        `Need at least ${MIN_PLAYERS_TO_START} seated players with chips to deal`,
      );
    }

    room.handCount += 1;
    const { hand, ledgerEvents } = startNewHand(
      seatedPlayers,
      room.settings,
      room.handCount,
      room.lastDealerSeatIndex,
    );
    room.hand = hand;
    this.applyHandLedgerEvents(room, hand.handNumber, ledgerEvents);

    if (hand.isComplete) {
      this.finalizeCompletedHand(room);
    } else {
      this.scheduleTurnTimer(room);
    }

    this.emitRoomSync(room);
  }

  async createRoom(username: string, settingsInput?: Partial<RoomSettings>): Promise<AuthSessionResponse> {
    const code = this.generateUniqueCode();
    const settings: RoomSettings = {
      ...DEFAULT_ROOM_SETTINGS,
      ...settingsInput,
    };
    const hostPlayerId = randomUUID();
    const sessionToken = generateSessionToken();
    const tokenHash = hashSessionToken(sessionToken);
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    const host: ManagedPlayer = {
      id: hostPlayerId,
      username: username.trim(),
      isHost: true,
      isSeated: false,
      seatIndex: -1,
      chips: 0,
      currentBet: 0,
      totalBetInHand: 0,
      isReady: false,
      isConnected: true,
      isSittingOut: false,
      isFolded: false,
      isAllIn: false,
      inCurrentHand: false,
      hasActed: false,
      actedSinceLastFullRaise: false,
      rebuyCount: 0,
      lastAction: null,
      tokenHash,
      sessionExpiresAt: expiresAt,
      totalBuyIn: 0,
      handsPlayed: 0,
      handsWon: 0,
      biggestPotWon: 0,
      joinedAt: now,
      lastSeenAt: now,
    };

    const room: ManagedRoom = {
      code,
      status: 'LOBBY',
      settings,
      hostPlayerId,
      players: new Map([[hostPlayerId, host]]),
      hand: null,
      handCount: 0,
      lastDealerSeatIndex: null,
      handHistory: [],
      ledger: [],
      processedRebuyIds: new Set(),
      turnTimer: null,
      nextHandTimer: null,
      pauseAfterHand: false,
      createdAt: now,
      updatedAt: now,
    };

    this.rooms.set(code, room);

    await this.persistence.createRoom({
      code,
      settings,
      hostPlayerId,
      hostUsername: host.username,
      hostTokenHash: tokenHash,
      hostSessionExpiresAt: new Date(expiresAt),
    });

    return {
      roomCode: code,
      playerId: hostPlayerId,
      username: host.username,
      isHost: true,
      sessionToken,
      room: this.toPublicRoomState(room),
    };
  }

  async joinRoom(roomCode: string, username: string): Promise<AuthSessionResponse> {
    const room = this.getRoomOrThrow(roomCode);
    if (room.status === 'CLOSED') {
      throw new RoomError('ROOM_CLOSED', 'This room has been closed', 410);
    }

    const trimmed = username.trim();
    const lower = trimmed.toLowerCase();
    for (const existing of room.players.values()) {
      if (existing.username.toLowerCase() === lower) {
        throw new RoomError(
          'USERNAME_TAKEN',
          'That username is already taken in this room. If you are reconnecting, use your existing session.',
          409,
        );
      }
    }

    const playerId = randomUUID();
    const sessionToken = generateSessionToken();
    const tokenHash = hashSessionToken(sessionToken);
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    const player: ManagedPlayer = {
      id: playerId,
      username: trimmed,
      isHost: false,
      isSeated: false,
      seatIndex: -1,
      chips: 0,
      currentBet: 0,
      totalBetInHand: 0,
      isReady: false,
      isConnected: true,
      isSittingOut: false,
      isFolded: false,
      isAllIn: false,
      inCurrentHand: false,
      hasActed: false,
      actedSinceLastFullRaise: false,
      rebuyCount: 0,
      lastAction: null,
      tokenHash,
      sessionExpiresAt: expiresAt,
      totalBuyIn: 0,
      handsPlayed: 0,
      handsWon: 0,
      biggestPotWon: 0,
      joinedAt: now,
      lastSeenAt: now,
    };

    room.players.set(playerId, player);

    await this.persistence.addPlayer({
      roomCode: room.code,
      playerId,
      username: trimmed,
      isHost: false,
      tokenHash,
      expiresAt: new Date(expiresAt),
    });

    this.emitRoomSync(room);

    return {
      roomCode: room.code,
      playerId,
      username: trimmed,
      isHost: false,
      sessionToken,
      room: this.toPublicRoomState(room),
    };
  }

  authenticateSession(roomCode: string, sessionToken: string): { room: PublicRoomState; playerId: string; isHost: boolean; username: string } {
    const room = this.getRoomOrThrow(roomCode);
    const now = Date.now();
    for (const player of room.players.values()) {
      if (player.sessionExpiresAt > now && verifyTokenHash(sessionToken, player.tokenHash)) {
        player.lastSeenAt = now;
        return {
          room: this.toPublicRoomState(room),
          playerId: player.id,
          isHost: player.isHost,
          username: player.username,
        };
      }
    }
    throw new RoomError('INVALID_SESSION', 'Invalid or expired session token', 401);
  }

  setConnectionStatus(roomCode: string, playerId: string, connected: boolean): void {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return;
    const player = room.players.get(playerId);
    if (!player) return;
    player.isConnected = connected;
    player.lastSeenAt = Date.now();
    this.emitRoomSync(room);
  }

  getPublicRoom(roomCode: string): PublicRoomState {
    return this.toPublicRoomState(this.getRoomOrThrow(roomCode));
  }

  getPrivatePayload(roomCode: string, playerId: string): PrivatePlayerPayload {
    const room = this.getRoomOrThrow(roomCode);
    const player = room.players.get(playerId);
    if (!player) {
      throw new RoomError('PLAYER_NOT_FOUND', 'Player not in room', 404);
    }
    return this.buildPrivatePayload(room, player);
  }

  selectSeat(roomCode: string, playerId: string, seatIndex: number, buyInAmount?: number): PublicRoomState {
    const room = this.getRoomOrThrow(roomCode);
    if (room.status === 'CLOSED') {
      throw new RoomError('ROOM_CLOSED', 'Room is closed', 410);
    }
    if (seatIndex < 0 || seatIndex >= room.settings.maxPlayers) {
      throw new RoomError('INVALID_SEAT', `Seat must be between 0 and ${room.settings.maxPlayers - 1}`);
    }

    const player = room.players.get(playerId);
    if (!player) {
      throw new RoomError('PLAYER_NOT_FOUND', 'Player not in room', 404);
    }

    // Cannot change seat while actively involved in a hand
    if (room.hand && !room.hand.isComplete && player.inCurrentHand && !player.isFolded) {
      throw new RoomError('HAND_IN_PROGRESS', 'Cannot switch seats during an active hand');
    }

    // Ensure seat is not occupied by another player
    for (const other of room.players.values()) {
      if (other.id !== playerId && other.isSeated && other.seatIndex === seatIndex) {
        throw new RoomError('SEAT_OCCUPIED', `Seat ${seatIndex + 1} is already occupied`, 409);
      }
    }

    // Initial buy-in when sitting down with 0 chips and no prior buy-in
    const requestedBuyIn = buyInAmount ?? room.settings.startingChips;
    if (!player.isSeated && player.chips === 0 && player.totalBuyIn === 0) {
      if (requestedBuyIn < room.settings.minBuyIn || requestedBuyIn > room.settings.maxBuyIn) {
        throw new RoomError(
          'INVALID_BUY_IN',
          `Buy-in must be between ${room.settings.minBuyIn} and ${room.settings.maxBuyIn}`,
        );
      }
      const before = player.chips;
      player.chips = requestedBuyIn;
      player.totalBuyIn += requestedBuyIn;
      this.appendLedger(
        room,
        player,
        null,
        'BUY_IN',
        requestedBuyIn,
        before,
        player.chips,
        `Initial buy-in of ${requestedBuyIn}`,
      );
    }

    player.isSeated = true;
    player.seatIndex = seatIndex;
    player.isSittingOut = false;
    void this.persistence
      .updateSeat(room.code, player.id, seatIndex, player.chips)
      .catch((err) => console.error('[persistence] updateSeat error:', err));

    this.emitRoomSync(room);
    return this.toPublicRoomState(room);
  }

  leaveSeat(roomCode: string, playerId: string): PublicRoomState {
    const room = this.getRoomOrThrow(roomCode);
    const player = room.players.get(playerId);
    if (!player) {
      throw new RoomError('PLAYER_NOT_FOUND', 'Player not in room', 404);
    }
    if (room.hand && !room.hand.isComplete && player.inCurrentHand && !player.isFolded) {
      throw new RoomError('HAND_IN_PROGRESS', 'Fold or finish the current hand before standing up');
    }

    player.isSeated = false;
    player.seatIndex = -1;
    player.isReady = false;
    player.isSittingOut = true;

    void this.persistence
      .updateSeat(room.code, player.id, null, player.chips)
      .catch((err) => console.error('[persistence] updateSeat error:', err));

    this.emitRoomSync(room);
    return this.toPublicRoomState(room);
  }

  setReady(roomCode: string, playerId: string, isReady: boolean): PublicRoomState {
    const room = this.getRoomOrThrow(roomCode);
    const player = room.players.get(playerId);
    if (!player) {
      throw new RoomError('PLAYER_NOT_FOUND', 'Player not in room', 404);
    }
    if (!player.isSeated) {
      throw new RoomError('NOT_SEATED', 'Select a seat before marking ready');
    }
    player.isReady = isReady;
    this.emitRoomSync(room);
    return this.toPublicRoomState(room);
  }

  rebuy(roomCode: string, playerId: string, amount: number, requestId?: string): PublicRoomState {
    const room = this.getRoomOrThrow(roomCode);
    const player = room.players.get(playerId);
    if (!player) {
      throw new RoomError('PLAYER_NOT_FOUND', 'Player not in room', 404);
    }
    if (!room.settings.rebuyEnabled) {
      throw new RoomError('REBUY_DISABLED', 'Rebuys are disabled for this table');
    }
    if (!player.isSeated) {
      throw new RoomError('NOT_SEATED', 'You must be seated to rebuy');
    }
    if (player.rebuyCount >= room.settings.maxRebuys) {
      throw new RoomError('MAX_REBUYS_REACHED', `Maximum rebuys (${room.settings.maxRebuys}) reached`);
    }
    if (room.hand && !room.hand.isComplete && player.inCurrentHand) {
      throw new RoomError('REBUY_NOT_ALLOWED', 'Cannot rebuy during a hand you are participating in');
    }
    if (player.chips > 0) {
      throw new RoomError('STACK_NOT_EMPTY', 'Rebuys are only allowed when your chip stack is zero');
    }
    if (requestId && room.processedRebuyIds.has(requestId)) {
      throw new RoomError('DUPLICATE_REBUY', 'Duplicate rebuy request ignored', 409);
    }
    if (amount < room.settings.minBuyIn || amount > room.settings.maxBuyIn) {
      throw new RoomError(
        'INVALID_REBUY_AMOUNT',
        `Rebuy must be between ${room.settings.minBuyIn} and ${room.settings.maxBuyIn}`,
      );
    }

    if (requestId) {
      room.processedRebuyIds.add(requestId);
    }

    const before = player.chips;
    player.chips += amount;
    player.totalBuyIn += amount;
    player.rebuyCount += 1;
    player.isSittingOut = false;

    this.appendLedger(
      room,
      player,
      null,
      'REBUY',
      amount,
      before,
      player.chips,
      `Rebuy #${player.rebuyCount} for ${amount}`,
      requestId,
    );

    void this.persistence
      .updatePlayerStats(room.code, player.id, {
        chips: player.chips,
        totalBuyIn: player.totalBuyIn,
        rebuyCount: player.rebuyCount,
        handsPlayed: player.handsPlayed,
        handsWon: player.handsWon,
        biggestPotWon: player.biggestPotWon,
      })
      .catch((err) => console.error('[persistence] updatePlayerStats error:', err));

    this.emitRoomSync(room);
    return this.toPublicRoomState(room);
  }

  startGame(roomCode: string, requesterPlayerId: string): PublicRoomState {
    const room = this.getRoomOrThrow(roomCode);
    if (room.hostPlayerId !== requesterPlayerId) {
      throw new RoomError('FORBIDDEN', 'Only the host can start the game', 403);
    }
    if (room.status === 'CLOSED') {
      throw new RoomError('ROOM_CLOSED', 'Room is closed', 410);
    }
    if (room.status === 'PLAYING' && room.hand && !room.hand.isComplete) {
      throw new RoomError('ALREADY_PLAYING', 'A hand is already in progress');
    }

    const eligible = Array.from(room.players.values()).filter(
      (p) => p.isSeated && p.chips > 0 && !p.isSittingOut,
    );
    if (eligible.length < MIN_PLAYERS_TO_START) {
      throw new RoomError(
        'NOT_ENOUGH_PLAYERS',
        `At least ${MIN_PLAYERS_TO_START} seated players with chips are required to start`,
      );
    }

    room.status = 'PLAYING';
    room.pauseAfterHand = false;
    void this.persistence
      .updateRoomStatus(room.code, 'PLAYING')
      .catch((err) => console.error('[persistence] updateRoomStatus error:', err));

    this.dealNextHand(room);
    return this.toPublicRoomState(room);
  }

  pauseGame(roomCode: string, requesterPlayerId: string): PublicRoomState {
    const room = this.getRoomOrThrow(roomCode);
    if (room.hostPlayerId !== requesterPlayerId) {
      throw new RoomError('FORBIDDEN', 'Only the host can pause the game', 403);
    }
    if (room.status !== 'PLAYING') {
      return this.toPublicRoomState(room);
    }

    if (room.hand && !room.hand.isComplete) {
      // Gracefully pause after the current hand finishes
      room.pauseAfterHand = true;
    } else {
      this.clearTimers(room);
      room.status = 'PAUSED';
      void this.persistence
        .updateRoomStatus(room.code, 'PAUSED')
        .catch((err) => console.error('[persistence] updateRoomStatus error:', err));
    }

    this.emitRoomSync(room);
    return this.toPublicRoomState(room);
  }

  closeRoom(roomCode: string, requesterPlayerId: string): PublicRoomState {
    const room = this.getRoomOrThrow(roomCode);
    if (room.hostPlayerId !== requesterPlayerId) {
      throw new RoomError('FORBIDDEN', 'Only the host can close the room', 403);
    }
    this.clearTimers(room);
    room.status = 'CLOSED';
    void this.persistence
      .updateRoomStatus(room.code, 'CLOSED')
      .catch((err) => console.error('[persistence] updateRoomStatus error:', err));

    this.emitRoomSync(room);
    this.callbacks.onRoomClosed(room.code);
    return this.toPublicRoomState(room);
  }

  performAction(
    roomCode: string,
    playerId: string,
    actionId: string,
    type: PlayerActionType,
    amount?: number,
  ): PublicRoomState {
    const room = this.getRoomOrThrow(roomCode);
    if (room.status !== 'PLAYING' || !room.hand) {
      throw new RoomError('NO_ACTIVE_HAND', 'No active hand is in progress');
    }

    const seatedPlayers = Array.from(room.players.values()).filter((p) => p.isSeated);
    let result;
    try {
      result = applyPlayerAction(
        room.hand,
        seatedPlayers,
        room.settings,
        playerId,
        actionId,
        type,
        amount,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid action';
      throw new RoomError(msg === 'DUPLICATE_ACTION' ? 'DUPLICATE_ACTION' : 'INVALID_ACTION', msg, 400);
    }

    this.applyHandLedgerEvents(room, room.hand.handNumber, result.ledgerEvents);

    this.callbacks.onActionBroadcast(room.code, {
      playerId: result.actionLog.playerId,
      username: result.actionLog.username,
      type: result.actionLog.type as PlayerActionType,
      amount: result.actionLog.amount,
      street: result.actionLog.street,
    });

    if (result.handCompleted) {
      this.finalizeCompletedHand(room);
    } else {
      this.scheduleTurnTimer(room);
    }

    this.emitRoomSync(room);
    return this.toPublicRoomState(room);
  }

  getHandHistory(roomCode: string): HandResult[] {
    const room = this.getRoomOrThrow(roomCode);
    return structuredClone(room.handHistory);
  }

  getLedger(roomCode: string): ChipTransactionView[] {
    const room = this.getRoomOrThrow(roomCode);
    return structuredClone(room.ledger);
  }

  getSessionSummary(roomCode: string): RoomSessionSummary {
    const room = this.getRoomOrThrow(roomCode);
    const players = Array.from(room.players.values()).map((p) => ({
      playerId: p.id,
      username: p.username,
      isHost: p.isHost,
      handsPlayed: p.handsPlayed,
      handsWon: p.handsWon,
      totalBuyIn: p.totalBuyIn,
      currentChips: p.chips,
      netProfit: p.chips - p.totalBuyIn,
      biggestPotWon: p.biggestPotWon,
    }));

    return {
      code: room.code,
      status: room.status,
      handsPlayed: room.handCount,
      totalChipsInPlay: players.reduce((sum, p) => sum + p.currentChips, 0),
      players,
      recentHands: structuredClone(room.handHistory.slice(-20).reverse()),
    };
  }

  shutdown(): void {
    for (const room of this.rooms.values()) {
      this.clearTimers(room);
    }
  }
}
