import { expect } from 'vitest';
import { createEngine } from '../../src/core/engine';
import type { GameEvent, KanaId, RowId, SaveDataV1, StorageLike } from '../../src/core/types';
import { CONFIG as C } from '../../src/data/config';
import { NORMAL_KANA } from '../../src/data/kana';

export function memory(seed?: Partial<SaveDataV1> | string) {
  const data = new Map([['other', 'keep']]);
  if (seed !== undefined) data.set(C.storageKey, typeof seed === 'string' ? seed : JSON.stringify({
    version: 1, money: 1000, counts: {}, winStreak: 0, missStreaks: {}, isMuted: false, ...seed,
  }));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}

export const except = (...missing: KanaId[]) => Object.fromEntries(
  NORMAL_KANA.filter(k => !missing.includes(k.id)).map(k => [k.id, 1]),
);

export function game(storage: StorageLike | null = memory(), random = () => 0) {
  const engine = createEngine({ storage, random });
  const { dispatch: send, tick, getState: state } = engine;
  const events: GameEvent[] = [];
  engine.subscribe(e => events.push(structuredClone(e)));
  expect(state().scene).toBe('title');
  send({ type: 'start' });
  expect(state().scene).toBe(state().isCleared ? 'clear' : 'select');
  const machine = () => state().machine!;
  function select(row: RowId) {
    send({ type: 'select_machine', row });
    expect(machine()).toMatchObject({ id: row, phase: 'idle' });
  }
  function advance(ms: number) {
    for (; ms > 0; ms -= C.loop.maxDeltaMs) tick(Math.min(ms, C.loop.maxDeltaMs));
  }
  function until(condition: () => boolean) {
    for (let i = 0; i < 10000 && !condition(); i++) tick(10);
    expect(condition(), JSON.stringify(state())).toBe(true);
  }
  const press = (button: 'right' | 'up') => send({ type: 'button_press', button });
  const release = (button: 'right' | 'up') => send({ type: 'button_release', button });
  const lever = (x: number, y: number) => send({ type: 'lever_move', x, y });
  function aim(index = 0) {
    const { plushes, control, theme } = machine();
    const { x, z } = plushes[index]!;
    const ms = 1000 / C.machines[theme].moveSpeed;
    if (control === 'button') {
      press('right');
      advance(x * ms);
      release('right');
      expect(machine().phase).toBe('wait_up');
      press('up');
      advance(z * ms);
      release('up');
    } else if (control === 'hook') {
      send({ type: 'hook_move', direction: 1 });
      advance(x * ms);
      send({ type: 'hook_move', direction: 0 });
      until(() => Math.abs(machine().ringPhase!) <= C.hook.ringWindow);
      send({ type: 'hook_tap' });
    } else {
      const d = Math.hypot(x, z);
      lever(x / d, z / d);
      advance(d * ms);
      lever(0, 0);
      send({ type: 'catch_press' });
    }
    expect(machine().phase).toBe('descending');
  }
  const settle = () => until(() => !!state().cutscene || state().scene !== 'play' || machine().phase === 'idle');
  function done() {
    const id = state().cutscene!.id;
    send({ type: 'cutscene_done', id });
    expect(state().cutscene?.id).not.toBe(id);
  }
  function scenes() {
    const kinds = [];
    while (state().cutscene && kinds.length < 20) {
      kinds.push(state().cutscene!.kind);
      done();
    }
    settle();
    return kinds;
  }
  return { engine, send, tick, state, events, machine, select, advance, until, press, release, lever, aim, settle, done, scenes };
}
