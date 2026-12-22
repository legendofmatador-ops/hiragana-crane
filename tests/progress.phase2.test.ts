import { expect, it } from 'vitest';
import { CONFIG as C } from '../src/data/config';
import { ROWS, NORMAL_KANA } from '../src/data/kana';
import { except, game, memory } from './helpers/game';

it('初期状態から全台を回り、43文字で解放、46文字でクリア', () => {
  const store = memory();
  const g = game(store);
  g.send({ type: 'select_machine', row: 'wa' });
  expect(g.state().scene).toBe('select');
  let total = 0;
  for (const row of ROWS) {
    g.select(row.id);
    for (const _ of row.kana) {
      if (!g.state().money) g.send({ type: 'refill_money' });
      g.aim();
      g.settle();
      total++;
      expect(Object.keys(g.state().counts)).toHaveLength(total);
      expect(g.state().isBossUnlocked).toBe(total >= 43);
      expect(g.state().isCleared).toBe(total === 46);
      const order = g.scenes();
      if (total === 43) expect(order).toEqual(['row_complete','boss_unlock']);
      if (total === 46) expect(order).toEqual(['row_complete','ending']);
      if (g.state().fever) {
        g.advance(C.fever.durationMs);
        expect(g.scenes()).toEqual(['fever_result']);
      }
    }
    expect(g.state().scene).toBe(total === 46 ? 'clear' : 'select');
  }
  expect(g.events.filter(e => e.type === 'row_completed')).toHaveLength(10);
  const resumed = game(store);
  expect(resumed.state().scene).toBe('clear');
  resumed.send({ type: 'replay_ending' });
  expect(resumed.scenes()).toEqual(['ending']);
  expect(resumed.state().scene).toBe('clear');
});

it('連続獲得は台をまたぎ、演出中は時計と入力を止める', () => {
  const g = game();
  for (const row of ['a','ka','na'] as const) {
    g.select(row);
    g.aim();
    g.settle();
    if (row === 'na') break;
    expect(g.state().winStreak).toBe(row === 'a' ? 1 : 2);
    g.send({ type: 'back_to_select' });
  }
  expect(g.events.filter(e => e.type === 'fever_reach')).toHaveLength(1);
  expect(g.state().cutscene?.kind).toBe('fever_intro');
  const snapshot = structuredClone(g.state());
  g.send({ type: 'cutscene_done', id: snapshot.cutscene!.id + 1 });
  g.send({ type: 'back_to_select' });
  g.lever(1,1);
  g.advance(C.fever.durationMs);
  expect(g.state()).toEqual(snapshot);
  g.done();
  expect(g.state().fever?.remainingMs).toBe(60000);
});

it.each(['idle','aiming','descending'])('フィーバー時間切れ %s', phase => {
  let roll = 0;
  const g = game(memory({ winStreak: 2 }), () => roll);
  g.select('na');
  g.aim();
  // フィーバー台ではぬいぐるみを奥に置き、手前で降ろして空振りさせる
  roll = 1 - Number.EPSILON;
  g.settle();
  expect(g.scenes()).toEqual(['fever_intro']);
  expect(g.machine()).toMatchObject({ id:'fever', control:'lever' });
  g.send({ type:'back_to_select' });
  expect(g.machine().id).toBe('fever');
  g.send({ type:'set_paused', paused:true });
  g.advance(C.fever.durationMs);
  g.send({ type:'set_paused', paused:false });
  expect(g.state().fever?.remainingMs).toBe(60000);
  if (phase !== 'idle') {
    g.lever(1,0);
    g.tick(1);
    g.lever(0,0);
    expect(g.machine().phase).toBe('aiming');
  }
  g.advance(g.state().fever!.remainingMs - 1);
  if (phase === 'descending') g.send({ type:'catch_press' });
  g.tick(1);
  if (phase === 'descending') {
    expect(g.state().fever?.phase).toBe('finishing');
    expect(g.state().cutscene).toBeNull();
    g.settle();
    expect(g.events.filter(e => e.type === 'play_missed')).toHaveLength(1);
  }
  expect(g.state().cutscene?.kind).toBe('fever_result');
  expect(g.events).toContainEqual({ type:'fever_ended', reason:'time_up' });
  g.done();
  expect(g.state()).toMatchObject({ money:900, winStreak:0, fever:null, machine:{ id:'na' } });
});

it('フィーバー中に2行完成、即保存し43文字で結果→完成順のお祝い→解放', () => {
  // 公開された盤面に残り2文字があるケースを探す。抽選回数や文字の並びは仮定しない。
  for (let seed = 1; seed <= 256; seed++) {
    let n = seed;
    const store = memory({ counts: except('あ','か','な'), winStreak:2, missStreaks:{ na:3 } });
    const g = game(store, () => (n = (Math.imul(n,1664525) + 1013904223) >>> 0) / 2 ** 32);
    g.select('na');
    g.aim();
    g.settle();
    expect(g.scenes()).toEqual(['row_complete','fever_intro']);
    expect(g.machine().plushes).toHaveLength(C.fever.plushCount);
    expect(g.machine().plushes.every(p => NORMAL_KANA.some(k => k.id === p.kanaId))).toBe(true);
    const targets = ['か','あ'] as const;
    if (!targets.every(k => g.machine().plushes.some(p => p.kanaId === k))) continue;
    for (const k of targets) {
      const money = g.state().money;
      g.aim(g.machine().plushes.findIndex(p => p.kanaId === k));
      g.settle();
      expect(g.state().money).toBe(money + 300);
      expect(game(store).state()).toMatchObject({ counts:{ [k]:1 }, money:money+300, fever:null, cutscene:null });
      if (k === 'か') {
        expect(g.state().cutscene).toBeNull();
        expect(g.machine().plushes).toHaveLength(C.fever.plushCount);
      }
    }
    expect(g.events).toContainEqual({ type:'fever_ended', reason:'all_collected' });
    expect(g.state().cutscene).toMatchObject({ kind:'fever_result', caught:targets });
    g.done();
    for (const row of ['ka','a']) {
      expect(g.state().cutscene).toMatchObject({ kind:'row_complete', row });
      g.done();
    }
    expect(g.scenes()).toEqual(['boss_unlock']);
    expect(g.state().scene).toBe('select');
    return;
  }
  throw Error('残り2文字が同時に並ぶ盤面なし');
});

it('43文字と3連続の同時達成ではフィーバーなし、再挑戦にボーナスなし', () => {
  const g = game(memory({ counts: except('あ'), winStreak:2 }));
  g.select('a');
  g.aim();
  g.settle();
  expect(g.scenes()).toEqual(['row_complete','boss_unlock']);
  expect(g.state().money).toBe(1200);
  g.select('a');
  expect(g.machine().plushes).toHaveLength(5);
  for (let i = 0; i < 5; i++) {
    g.aim();
    g.settle();
    g.scenes();
    expect(g.state().winStreak).toBe(0);
  }
  expect(g.state().money).toBe(700);
});
