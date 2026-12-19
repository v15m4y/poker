import { create } from 'zustand';
import type {
  HandResult,
  PlayerActionType,
  PrivatePlayerPayload,
  PublicRoomState,
} from '@poker/shared';

export interface ChatItem {
  id: string;
  playerId: string;
  username: string;
  message: string;
  timestamp: number;
}

export interface ActionToast {
  id: string;
  text: string;
  timestamp: number;
}

interface PokerStore {
  room: PublicRoomState | null;
  privateState: PrivatePlayerPayload | null;
  lastHandResult: HandResult | null;
  showHandResult: boolean;
  connected: boolean;
  connectionError: string | null;
  toast: string | null;
  chat: ChatItem[];
  lastActionFeed: ActionToast[];
  roomClosed: boolean;

  setRoom: (room: PublicRoomState | null) => void;
  setPrivateState: (payload: PrivatePlayerPayload | null) => void;
  setLastHandResult: (result: HandResult | null, open?: boolean) => void;
  setShowHandResult: (open: boolean) => void;
  setConnected: (connected: boolean) => void;
  setConnectionError: (msg: string | null) => void;
  setToast: (msg: string | null) => void;
  addChat: (item: ChatItem) => void;
  addActionFeed: (playerId: string, username: string, type: PlayerActionType, amount: number) => void;
  setRoomClosed: (closed: boolean) => void;
  reset: () => void;
}

export const usePokerStore = create<PokerStore>((set) => ({
  room: null,
  privateState: null,
  lastHandResult: null,
  showHandResult: false,
  connected: false,
  connectionError: null,
  toast: null,
  chat: [],
  lastActionFeed: [],
  roomClosed: false,

  setRoom: (room) => set({ room }),
  setPrivateState: (privateState) => set({ privateState }),
  setLastHandResult: (lastHandResult, open = true) =>
    set({ lastHandResult, showHandResult: Boolean(lastHandResult) && open }),
  setShowHandResult: (showHandResult) => set({ showHandResult }),
  setConnected: (connected) => set({ connected, connectionError: connected ? null : undefined }),
  setConnectionError: (connectionError) => set({ connectionError }),
  setToast: (toast) => set({ toast }),
  addChat: (item) => set((s) => ({ chat: [...s.chat.slice(-49), item] })),
  addActionFeed: (_playerId, username, type, amount) =>
    set((s) => ({
      lastActionFeed: [
        ...s.lastActionFeed.slice(-7),
        {
          id: `${Date.now()}-${Math.random()}`,
          text:
            type === 'FOLD' || type === 'CHECK'
              ? `${username} ${type.toLowerCase()}`
              : `${username} ${type.toLowerCase().replace('_', '-')} ${amount.toLocaleString()}`,
          timestamp: Date.now(),
        },
      ],
    })),
  setRoomClosed: (roomClosed) => set({ roomClosed }),
  reset: () =>
    set({
      room: null,
      privateState: null,
      lastHandResult: null,
      showHandResult: false,
      connected: false,
      connectionError: null,
      toast: null,
      chat: [],
      lastActionFeed: [],
      roomClosed: false,
    }),
}));
