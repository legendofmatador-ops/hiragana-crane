import { expect, it } from 'vitest';
import { CONFIG as C } from '../src/data/config';
import { except, game, memory } from './helpers/game';

it.each(['a', 'na', 'ma', 'wa'] as const)('%s の支払いから獲得まで', row => {
  const g = game(memory({ counts: row === 'wa' ? except() : {} }));
  g.select(row);
  const count = g.machine().plushes.length;
  g.send({ type: 'catch_press' });
  expect(g.machine().phase).toBe('idle');
  g.aim();
  expect(g.state().money).toBe(900);
  for (const phase of ['descending', 'grabbing', 'lifting', 'returning']) {
    expect(g.machine().phase).toBe(phase);
    g.send({ type: 'back_to_select' });
    g.press('right');
    g.send({ type: 'catch_press' });
    expect(g.machine().phase).toBe(phase);
    expect(g.events.some(e => e.type === 'plush_caught')).toBe(false);
    g.until(() => g.machine().phase !== phase);
  }
  expect(g.machine().phase).toBe('releasing');
  expect(g.events.filter(e => e.type === 'plush_caught')).toHaveLength(1);
  g.settle();
  expect(g.machine().plushes).toHaveLength(count - 1);
  expect(g.events.filter(e => e.type === 'coin_inserted')).toHaveLength(1);
});

it('連打を無視し右端と奥で自動停止', () => {
  const g = game();
  g.select('a');
  for (const button of ['right', 'up'] as const) {
    g.press(button);
    g.press(button);
    expect(g.machine().phase).toBe('moving_' + button);
    g.until(() => g.machine().phase !== 'moving_' + button);
    expect(g.machine().phase).toBe(button === 'right' ? 'wait_up' : 'descending');
    expect(g.machine().arm.position[button === 'right' ? 'x' : 'z']).toBeCloseTo(1);
  }
});

it('押している間だけ動き、離した所で止まる（実機と同じ）', () => {
  const g = game();
  g.select('a');
  g.press('right');
  g.advance(400);
  g.release('up');
  expect(g.machine().phase).toBe('moving_right');
  g.release('right');
  expect(g.machine().phase).toBe('wait_up');
  const { x } = g.machine().arm.position;
  expect(x).toBeCloseTo(C.machines.standard.moveSpeed * 0.4);
  // 離した後は動かず、[→] ではやり直せない
  g.press('right');
  g.advance(400);
  expect(g.machine().phase).toBe('wait_up');
  expect(g.machine().arm.position.x).toBe(x);
  g.press('up');
  g.advance(300);
  g.release('up');
  expect(g.machine().phase).toBe('descending');
  expect(g.state().money).toBe(900);
});

it('斜め移動と一時停止、tick(0)、大きな経過時間', () => {
  const g = game(null);
  g.select('na');
  g.lever(1, 1);
  expect(g.machine().phase).toBe('aiming');
  g.tick(C.loop.maxDeltaMs);
  const { x, z } = g.machine().arm.position;
  expect(Math.hypot(x,z)).toBeCloseTo(C.machines.standard.moveSpeed * C.loop.maxDeltaMs / 1000, 6);
  g.send({ type: 'set_paused', paused: true });
  const frozen = structuredClone(g.state());
  g.tick(C.fever.durationMs);
  expect(g.state()).toEqual(frozen);
  g.send({ type: 'set_paused', paused: false });
  g.lever(0,0);
  g.send({ type: 'catch_press' });
  const before = structuredClone(g.state());
  g.tick(0);
  expect(g.state()).toEqual(before);
  g.tick(Object.values(C.cycleMs).reduce<number>((a,b) => a+b, 0) + 1);
  expect(g.machine().phase).toBe('idle');
  expect(g.events.map(e => e.type).filter(t => ['arm_descending','arm_grabbed','play_missed'].includes(t)))
    .toEqual(['arm_descending','arm_grabbed','play_missed']);
});

it.each([['a',3], ['wa',4]] as const)('%s の連続ミスと確定救済', (row, misses) => {
  const store = memory({ counts: row === 'wa' ? except() : {} });
  const g = game(store, () => 1 - Number.EPSILON);
  g.select(row);
  for (let i = 1; i <= misses; i++) {
    g.aim();
    g.settle();
    expect(g.machine()).toMatchObject({ missStreak: i, isRescue: i === misses });
    expect(g.events.filter(e => e.type === 'plush_slipped')).toHaveLength(i);
  }
  const restored = game(store, () => 1 - Number.EPSILON);
  restored.select(row);
  expect(restored.machine().isRescue).toBe(true);
  restored.press('right');
  restored.until(() => restored.machine().phase === 'wait_up');
  restored.press('up');
  restored.until(() => restored.machine().phase === 'descending');
  restored.settle();
  expect(restored.machine().missStreak).toBe(0);
  expect(restored.events).toContainEqual(expect.objectContaining({ type: 'plush_caught' }));
});

it('通知中の入力は全員への通知後に順番に処理', () => {
  const g = game();
  const seen: boolean[] = [];
  const off = g.engine.subscribe(e => {
    if (e.type === 'scene_changed') {
      expect(g.state().scene).toBe('play');
      for (const muted of [true,false]) g.send({ type: 'set_muted', muted });
    }
  });
  g.engine.subscribe(e => {
    if (e.type === 'scene_changed' || e.type === 'muted_changed') seen.push(g.state().isMuted);
  });
  g.select('a');
  off();
  g.send({ type: 'back_to_select' });
  expect(seen).toEqual([false,true,false,false]);
});

it.each([true,false])('フックの正面判定 %s', front => {
  const tuning = C.machines.standard;
  const g = game(null, () => (tuning.grazeRate + tuning.hitRate) / 2);
  g.select('ma');
  const x = g.machine().plushes[0]!.x;
  const z = g.machine().arm.position.z;
  g.send({ type:'hook_move', direction:1 });
  expect(g.machine().phase).toBe('aiming');
  g.advance(1000 * x / tuning.moveSpeed);
  g.send({ type:'hook_move', direction:0 });
  expect(g.machine().arm.position.z).toBe(z);
  g.until(() => (Math.abs(g.machine().ringPhase!) <= C.hook.ringWindow) === front);
  g.send({ type:'hook_tap' });
  g.settle();
  expect(Object.keys(g.state().counts)).toHaveLength(front ? 1 : 0);
});
