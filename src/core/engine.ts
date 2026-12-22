import { createGame } from './game';
import type { CreateEngine, GameEventListener, GameInput } from './types';

/**
 * 公開 API。状態を更新し終えてからイベントを通知し、
 * リスナーの中から呼ばれた dispatch / tick は順番待ちにする。
 */
export const createEngine: CreateEngine = (deps) => {
  const game = createGame(deps);
  const listeners = new Set<GameEventListener>();
  const queue: Array<() => void> = [];
  let isBusy = false;

  function notify(): void {
    for (const event of game.takeEvents()) {
      for (const listener of [...listeners]) {
        try {
          listener(event);
        } catch (error) {
          // 画面側の不具合でゲームの進行が止まらないようにする
          console.error(error);
        }
      }
    }
  }

  function run(operation: () => void): void {
    queue.push(operation);
    if (isBusy) return;
    isBusy = true;
    try {
      for (let next = queue.shift(); next; next = queue.shift()) {
        next();
        notify();
      }
    } finally {
      isBusy = false;
    }
  }

  return {
    getState: game.getState,
    dispatch: (input: GameInput) => run(() => game.dispatch(input)),
    tick: (deltaMs) => run(() => game.tick(deltaMs)),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};
