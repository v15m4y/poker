'use client';

import { useEffect, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  HandResult,
  PlayerActionType,
  PrivatePlayerPayload,
  PublicRoomState,
  SocketAck,
} from '@poker/shared';
import { getBackendUrl } from '@/lib/api';
import { usePokerStore, type ChatItem } from '@/stores/usePokerStore';

export function usePokerSocket(roomCode: string, sessionToken: string | null) {
  const socketRef = useRef<Socket | null>(null);
  const {
    setRoom,
    setPrivateState,
    setLastHandResult,
    setConnected,
    setConnectionError,
    setToast,
    addChat,
    addActionFeed,
    setRoomClosed,
  } = usePokerStore();

  useEffect(() => {
    if (!sessionToken || !roomCode) return;

    const socket = io(getBackendUrl(), {
      transports: ['websocket', 'polling'],
      auth: { roomCode: roomCode.toUpperCase(), sessionToken },
      reconnectionAttempts: 12,
      reconnectionDelay: 1000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('room:sync');
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('connect_error', (err) => {
      setConnected(false);
      setConnectionError(err.message || 'Connection failed');
    });

    socket.on('room:state', (state: PublicRoomState) => {
      setRoom(state);
    });

    socket.on('player:private', (payload: PrivatePlayerPayload) => {
      setPrivateState(payload);
    });

    socket.on('hand:result', (result: HandResult) => {
      setLastHandResult(result, true);
    });

    socket.on(
      'hand:action',
      (action: { playerId: string; username: string; type: PlayerActionType; amount: number }) => {
        addActionFeed(action.playerId, action.username, action.type, action.amount);
      },
    );

    socket.on('room:chat', (msg: ChatItem) => {
      addChat(msg);
    });

    socket.on('room:closed', () => {
      setRoomClosed(true);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [
    roomCode,
    sessionToken,
    setRoom,
    setPrivateState,
    setLastHandResult,
    setConnected,
    setConnectionError,
    addChat,
    addActionFeed,
    setRoomClosed,
  ]);

  const emitAck = <T = unknown>(event: string, payload?: unknown): Promise<SocketAck<T>> => {
    return new Promise((resolve) => {
      const socket = socketRef.current;
      if (!socket || !socket.connected) {
        const msg = 'Not connected to the table server';
        setToast(msg);
        resolve({ ok: false, error: { code: 'DISCONNECTED', message: msg } });
        return;
      }
      socket.emit(event, payload, (res: SocketAck<T>) => {
        if (!res.ok && res.error?.message) {
          setToast(res.error.message);
        }
        resolve(res);
      });
    });
  };

  return {
    selectSeat: (seatIndex: number, buyInAmount?: number) =>
      emitAck('seat:select', { seatIndex, buyInAmount }),
    leaveSeat: () => emitAck('seat:leave'),
    setReady: (isReady: boolean) => emitAck('player:ready', { isReady }),
    rebuy: (amount: number) =>
      emitAck('player:rebuy', { amount, requestId: `rebuy-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }),
    startGame: () => emitAck('game:start'),
    pauseGame: () => emitAck('game:pause'),
    closeRoom: () => emitAck('room:close'),
    sendAction: (type: PlayerActionType, amount?: number) =>
      emitAck('game:action', {
        actionId: `act-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        type,
        amount,
      }),
    sendChat: (message: string) => emitAck('room:chat', { message }),
    syncRoom: () => emitAck('room:sync'),
  };
}
