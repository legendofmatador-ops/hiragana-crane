import { expect, it } from 'vitest';
import { game, memory } from './helpers/game';

it('支払い・ミス・おかわり・消音を保存し、リセットは他のキーを保持', () => {
  const s = memory({ money:100, counts:{ あ:1 }, winStreak:1 });
  // ぬいぐるみを奥に置き、手前で降ろして空振りさせる
  const g = game(s, () => 1 - Number.EPSILON);
  g.select('na');
  g.send({ type:'refill_money' });
  expect(g.state().money).toBe(100);
  g.lever(1,0);
  expect(game(s).state().money).toBe(0);
  g.send({ type:'catch_press' });
  g.settle();
  expect(game(s).state().winStreak).toBe(0);
  // 倒したままのレバーでは次のプレイを始めない。一度戻してから倒し直す
  g.lever(1,0);
  expect(g.events.some(e => e.type === 'money_short')).toBe(false);
  g.lever(0,0);
  g.lever(1,0);
  expect(g.events).toContainEqual({ type:'money_short' });
  expect(g.machine().phase).toBe('idle');
  g.send({ type:'refill_money' });
  expect(game(s).state()).toMatchObject({ money:1000, counts:{ あ:1 } });
  g.send({ type:'set_muted', muted:true });
  expect(game(s).state().isMuted).toBe(true);
  g.send({ type:'reset_all' });
  expect(g.state()).toMatchObject({ scene:'title', counts:{}, money:1000, isMuted:true });
  const r = game(s);
  expect(r.state()).toMatchObject({ isMuted:true, counts:{}, money:1000 });
  r.select('na');
  expect(r.machine().missStreak).toBe(0);
  expect([...s.data.keys()].sort()).toEqual(['hiragana_crane_v1_state','other']);
  expect(s.getItem('other')).toBe('keep');
});

it.each(['{','null','{}', ...[
  { version:2 }, { money:-1 }, { money:1.5 }, { counts:{ あ:0 } }, { counts:{ invalid:1 } },
  { counts:{ い:1.2 } }, { winStreak:-1 }, { missStreaks:{ a:-1 } }, { isMuted:1 },
].map(p => JSON.stringify({ version:1, money:500, counts:{ あ:1 }, winStreak:1, missStreaks:{}, isMuted:true, ...p }))])
('壊れた保存 %s', raw => {
  expect(game(memory(raw)).state()).toMatchObject({ money:1000, counts:{}, winStreak:0, isMuted:false });
});

it.each(['read','write'])('保存例外 %s でも遊べる', mode => {
  const fail = () => { throw Error('storage unavailable'); };
  const g = game({ getItem:mode === 'read' ? fail : () => null, setItem:fail, removeItem:fail });
  g.select('na');
  g.aim();
  g.settle();
  expect(Object.keys(g.state().counts)).toHaveLength(1);
  g.send({ type:'reset_all' });
  expect(g.state().scene).toBe('title');
});
