import { CONFIG } from '../data/config';
import type { CreateEngine, GameEventListener, GameState } from './types';

/** Step 0 のスタブ。初期状態を返すだけで、入力と時間経過には反応しない */
export const createEngine: CreateEngine = () => {
  const listeners = new Set<GameEventListener>();
  const state: GameState = {
    scene: 'title',
    money: CONFIG.economy.initialMoney,
    counts: {},
    winStreak: 0,
    machine: null,
    fever: null,
    cutscene: null,
    isBossUnlocked: false,
    isCleared: false,
    isMuted: false,
    isPaused: false,
  };

  return {
    getState: () => state,
    dispatch: () => {},
    tick: () => {},
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};
