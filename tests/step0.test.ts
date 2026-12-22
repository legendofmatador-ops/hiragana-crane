import { describe, expect, it } from 'vitest';
import { createEngine } from '../src/core/engine';
import { CONFIG } from '../src/data/config';
import { KANA, NORMAL_KANA, ROWS } from '../src/data/kana';

describe('46音データ', () => {
  it('46文字・10台で、重複がない', () => {
    expect(ROWS).toHaveLength(10);
    expect(new Set(KANA.map((k) => k.id)).size).toBe(46);
    expect(new Set(KANA.map((k) => k.romaji)).size).toBe(46);
    expect(KANA).toHaveLength(46);
    expect(NORMAL_KANA).toHaveLength(43);
  });

  it('操作方式ごとの文字数が仕様どおり', () => {
    const count = (control: string, theme: string) =>
      ROWS.filter((r) => r.control === control && r.theme === theme).flatMap((r) => r.kana).length;
    expect(count('button', 'standard')).toBe(20);
    expect(count('lever', 'standard')).toBe(10);
    expect(count('hook', 'standard')).toBe(13);
    expect(count('button', 'boss')).toBe(3);
  });
});

describe('設定値', () => {
  it('確定仕様の範囲にある', () => {
    const { economy, fever, machines } = CONFIG;
    expect(CONFIG.storageKey).toBe('hiragana_crane_v1_state');
    expect(economy).toEqual({ initialMoney: 1000, playCost: 100, rowBonus: 300, refillAmount: 1000 });
    expect(machines.standard.hitRate).toBeGreaterThanOrEqual(0.75);
    expect(machines.standard.hitRate).toBeLessThanOrEqual(0.85);
    expect(machines.standard.rescueAfterMisses).toBe(3);
    expect(machines.boss.rescueAfterMisses).toBe(4);
    expect(fever.winsToTrigger).toBe(3);
    expect(fever.durationMs).toBe(60_000);
    expect(fever.newKanaWeight).toBeGreaterThanOrEqual(3);
    expect(fever.newKanaWeight).toBeLessThanOrEqual(4);
  });
});

describe('エンジンの初期状態', () => {
  it('保存なしでもタイトルから 1,000円で始まる', () => {
    const state = createEngine({ storage: null, random: () => 0 }).getState();
    expect(state).toMatchObject({ scene: 'title', money: 1000, counts: {}, isBossUnlocked: false });
  });
});
