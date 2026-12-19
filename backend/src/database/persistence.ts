import type { ChipTransactionView, HandResult, RoomSettings, RoomStatus } from '@poker/shared';
import { getPrismaClient, isDatabaseConfigured } from './prisma.js';

export interface PersistRoomCreate {
  code: string;
  settings: RoomSettings;
  hostPlayerId: string;
  hostUsername: string;
  hostTokenHash: string;
  hostSessionExpiresAt: Date;
}

export interface PersistPlayerJoin {
  roomCode: string;
  playerId: string;
  username: string;
  isHost: boolean;
  tokenHash: string;
  expiresAt: Date;
}

export interface PersistChipTransaction {
  roomCode: string;
  handNumber: number | null;
  playerId: string;
  type: ChipTransactionView['type'];
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  idempotencyKey?: string;
  description: string;
}

export interface PersistCompletedHand {
  roomCode: string;
  handNumber: number;
  dealerSeatIndex: number;
  smallBlindSeatIndex: number;
  bigBlindSeatIndex: number;
  result: HandResult;
}

export interface GamePersistence {
  readonly enabled: boolean;
  createRoom(input: PersistRoomCreate): Promise<void>;
  updateRoomStatus(roomCode: string, status: RoomStatus): Promise<void>;
  addPlayer(input: PersistPlayerJoin): Promise<void>;
  updateSeat(roomCode: string, playerId: string, seatIndex: number | null, chips?: number): Promise<void>;
  recordTransaction(tx: PersistChipTransaction): Promise<void>;
  recordCompletedHand(input: PersistCompletedHand): Promise<void>;
  updatePlayerStats(
    roomCode: string,
    playerId: string,
    stats: {
      chips: number;
      totalBuyIn: number;
      rebuyCount: number;
      handsPlayed: number;
      handsWon: number;
      biggestPotWon: number;
    },
  ): Promise<void>;
}

/**
 * No-op adapter used when DATABASE_URL is not configured in local dev / unit tests.
 * Server startup logs a clear warning; production requires DATABASE_URL.
 */
class NoopPersistence implements GamePersistence {
  readonly enabled = false;
  async createRoom() {}
  async updateRoomStatus() {}
  async addPlayer() {}
  async updateSeat() {}
  async recordTransaction() {}
  async recordCompletedHand() {}
  async updatePlayerStats() {}
}

/**
 * Real PostgreSQL + Prisma persistence layer.
 * Uses database transactions for critical room/chip/hand records.
 * Note: NEVER stores unrevealed private hole cards.
 */
class PrismaPersistence implements GamePersistence {
  readonly enabled = true;

  async createRoom(input: PersistRoomCreate): Promise<void> {
    const prisma = getPrismaClient();
    await prisma.$transaction(async (tx) => {
      const room = await tx.room.create({
        data: {
          code: input.code,
          status: 'LOBBY',
          hostPlayerId: input.hostPlayerId,
          settings: {
            create: {
              startingChips: input.settings.startingChips,
              smallBlind: input.settings.smallBlind,
              bigBlind: input.settings.bigBlind,
              minBuyIn: input.settings.minBuyIn,
              maxBuyIn: input.settings.maxBuyIn,
              turnTimerSeconds: input.settings.turnTimerSeconds,
              maxPlayers: input.settings.maxPlayers,
              rebuyEnabled: input.settings.rebuyEnabled,
              maxRebuys: input.settings.maxRebuys,
            },
          },
          seats: {
            createMany: {
              data: Array.from({ length: input.settings.maxPlayers }, (_, i) => ({
                seatIndex: i,
              })),
            },
          },
        },
      });

      await tx.player.create({
        data: {
          id: input.hostPlayerId,
          roomId: room.id,
          username: input.hostUsername,
          isHost: true,
          session: {
            create: {
              tokenHash: input.hostTokenHash,
              expiresAt: input.hostSessionExpiresAt,
            },
          },
          summary: {
            create: {
              roomId: room.id,
            },
          },
        },
      });
    });
  }

  async updateRoomStatus(roomCode: string, status: RoomStatus): Promise<void> {
    const prisma = getPrismaClient();
    await prisma.room.update({
      where: { code: roomCode },
      data: {
        status,
        closedAt: status === 'CLOSED' ? new Date() : undefined,
      },
    });
  }

  async addPlayer(input: PersistPlayerJoin): Promise<void> {
    const prisma = getPrismaClient();
    await prisma.$transaction(async (tx) => {
      const room = await tx.room.findUniqueOrThrow({ where: { code: input.roomCode } });
      await tx.player.create({
        data: {
          id: input.playerId,
          roomId: room.id,
          username: input.username,
          isHost: input.isHost,
          session: {
            create: {
              tokenHash: input.tokenHash,
              expiresAt: input.expiresAt,
            },
          },
          summary: {
            create: {
              roomId: room.id,
            },
          },
        },
      });
    });
  }

  async updateSeat(
    roomCode: string,
    playerId: string,
    seatIndex: number | null,
    chips?: number,
  ): Promise<void> {
    const prisma = getPrismaClient();
    await prisma.$transaction(async (tx) => {
      const room = await tx.room.findUniqueOrThrow({ where: { code: roomCode } });
      await tx.seat.updateMany({
        where: { roomId: room.id, playerId },
        data: { playerId: null },
      });
      if (seatIndex !== null) {
        await tx.seat.update({
          where: { roomId_seatIndex: { roomId: room.id, seatIndex } },
          data: { playerId },
        });
      }
      if (chips !== undefined) {
        await tx.player.update({
          where: { id: playerId },
          data: { chips },
        });
      }
    });
  }

  async recordTransaction(input: PersistChipTransaction): Promise<void> {
    const prisma = getPrismaClient();
    await prisma.$transaction(async (tx) => {
      const room = await tx.room.findUniqueOrThrow({ where: { code: input.roomCode } });
      let handId: string | null = null;
      if (input.handNumber !== null) {
        const hand = await tx.pokerHand.findUnique({
          where: { roomId_handNumber: { roomId: room.id, handNumber: input.handNumber } },
          select: { id: true },
        });
        handId = hand?.id ?? null;
      }

      await tx.chipTransaction.create({
        data: {
          roomId: room.id,
          handId,
          playerId: input.playerId,
          type: input.type,
          amount: input.amount,
          balanceBefore: input.balanceBefore,
          balanceAfter: input.balanceAfter,
          idempotencyKey: input.idempotencyKey,
          description: input.description,
        },
      });
    });
  }

  async recordCompletedHand(input: PersistCompletedHand): Promise<void> {
    const prisma = getPrismaClient();
    await prisma.$transaction(async (tx) => {
      const room = await tx.room.findUniqueOrThrow({ where: { code: input.roomCode } });
      await tx.pokerHand.upsert({
        where: {
          roomId_handNumber: { roomId: room.id, handNumber: input.handNumber },
        },
        create: {
          roomId: room.id,
          handNumber: input.handNumber,
          dealerSeatIndex: input.dealerSeatIndex,
          smallBlindSeatIndex: input.smallBlindSeatIndex,
          bigBlindSeatIndex: input.bigBlindSeatIndex,
          street: 'SHOWDOWN',
          communityCardsJson: input.result.communityCards as unknown as object,
          totalPot: input.result.totalPot,
          resultJson: input.result as unknown as object,
          totalChipsBefore: input.result.totalChipsBefore,
          totalChipsAfter: input.result.totalChipsAfter,
          reconciled: input.result.reconciled,
          completedAt: new Date(input.result.completedAt),
        },
        update: {
          street: 'SHOWDOWN',
          communityCardsJson: input.result.communityCards as unknown as object,
          totalPot: input.result.totalPot,
          resultJson: input.result as unknown as object,
          totalChipsBefore: input.result.totalChipsBefore,
          totalChipsAfter: input.result.totalChipsAfter,
          reconciled: input.result.reconciled,
          completedAt: new Date(input.result.completedAt),
        },
      });

      await tx.room.update({
        where: { id: room.id },
        data: { handCount: input.handNumber },
      });
    });
  }

  async updatePlayerStats(
    roomCode: string,
    playerId: string,
    stats: {
      chips: number;
      totalBuyIn: number;
      rebuyCount: number;
      handsPlayed: number;
      handsWon: number;
      biggestPotWon: number;
    },
  ): Promise<void> {
    const prisma = getPrismaClient();
    const room = await prisma.room.findUniqueOrThrow({ where: { code: roomCode } });
    await prisma.$transaction([
      prisma.player.update({
        where: { id: playerId },
        data: {
          chips: stats.chips,
          totalBuyIn: stats.totalBuyIn,
          rebuyCount: stats.rebuyCount,
          handsPlayed: stats.handsPlayed,
          handsWon: stats.handsWon,
          biggestPotWon: stats.biggestPotWon,
          lastSeenAt: new Date(),
        },
      }),
      prisma.sessionSummary.upsert({
        where: { playerId },
        create: {
          roomId: room.id,
          playerId,
          handsPlayed: stats.handsPlayed,
          handsWon: stats.handsWon,
          totalBuyIn: stats.totalBuyIn,
          finalChips: stats.chips,
          netProfit: stats.chips - stats.totalBuyIn,
          biggestPotWon: stats.biggestPotWon,
        },
        update: {
          handsPlayed: stats.handsPlayed,
          handsWon: stats.handsWon,
          totalBuyIn: stats.totalBuyIn,
          finalChips: stats.chips,
          netProfit: stats.chips - stats.totalBuyIn,
          biggestPotWon: stats.biggestPotWon,
        },
      }),
    ]);
  }
}

export function createGamePersistence(): GamePersistence {
  if (isDatabaseConfigured()) {
    return new PrismaPersistence();
  }
  return new NoopPersistence();
}
