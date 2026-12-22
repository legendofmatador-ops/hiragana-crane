/** 色は段（母音）で分ける。あ段はピンク、い段はラベンダー… と、全部の台で同じ */
import type { KanaId } from '../core/types';
import { BOSS_ROW, KANA } from '../data/kana';

export interface FurColor {
  readonly root: string;
  readonly base: string;
  readonly tip: string;
}

const BY_VOWEL: Readonly<Record<string, FurColor>> = {
  a: { root: '#c9447f', base: '#ff8dbb', tip: '#ffe0ee' },
  i: { root: '#7e55c4', base: '#bd9bf5', tip: '#efe4ff' },
  u: { root: '#2f9c7b', base: '#7fe0bd', tip: '#e0fff3' },
  e: { root: '#d18a3c', base: '#ffd58a', tip: '#fff6de' },
  o: { root: '#3f83cf', base: '#8cc8ff', tip: '#e4f4ff' },
};

const BOSS: Readonly<Record<string, FurColor>> = {
  wa: { root: '#3a1470', base: '#8b4be0', tip: '#e3c4ff' },
  wo: { root: '#7a0f5c', base: '#e0459f', tip: '#ffc6e8' },
  n: { root: '#191433', base: '#4b3f86', tip: '#c3b6ff' },
};

export function furColor(id: KanaId): FurColor {
  const kana = KANA.find((k) => k.id === id)!;
  const color = kana.row === BOSS_ROW ? BOSS[kana.romaji] : BY_VOWEL[kana.romaji.at(-1)!];
  return color ?? BY_VOWEL.a!;
}
