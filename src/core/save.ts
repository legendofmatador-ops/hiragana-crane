/** 保存と読み込み。壊れた内容や例外を投げる storage でも落ちない */
import { CONFIG } from '../data/config';
import { KANA, ROWS } from '../data/kana';
import type { KanaCounts, RowId, SaveDataV1, StorageLike } from './types';

export function initialSaveData(isMuted = false): SaveDataV1 {
  return {
    version: 1,
    money: CONFIG.economy.initialMoney,
    counts: {},
    winStreak: 0,
    missStreaks: {},
    isMuted,
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isWholeNumber = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

/** 全項目が正しいときだけ値を返す */
function validate(data: unknown): SaveDataV1 | null {
  if (!isRecord(data) || data.version !== 1) return null;
  const { money, counts, winStreak, missStreaks, isMuted } = data;
  if (!isWholeNumber(money) || typeof isMuted !== 'boolean') return null;
  if (!isWholeNumber(winStreak) || winStreak >= CONFIG.fever.winsToTrigger) return null;
  if (!isRecord(counts) || !isRecord(missStreaks)) return null;

  const kanaIds = new Set<string>(KANA.map((k) => k.id));
  for (const [key, value] of Object.entries(counts)) {
    if (!kanaIds.has(key) || !isWholeNumber(value) || value < 1) return null;
  }
  const rowIds = new Set<string>(ROWS.map((r) => r.id));
  for (const [key, value] of Object.entries(missStreaks)) {
    if (!rowIds.has(key) || !isWholeNumber(value)) return null;
  }

  return {
    version: 1,
    money,
    counts: { ...(counts as KanaCounts) },
    winStreak,
    missStreaks: { ...(missStreaks as Partial<Record<RowId, number>>) },
    isMuted,
  };
}

export function loadSaveData(storage: StorageLike | null): SaveDataV1 {
  try {
    const text = storage?.getItem(CONFIG.storageKey);
    if (typeof text === 'string') return validate(JSON.parse(text)) ?? initialSaveData();
  } catch {
    // 読めない・JSON が壊れている場合は初期状態で始める
  }
  return initialSaveData();
}

export function writeSaveData(storage: StorageLike | null, data: SaveDataV1): void {
  try {
    storage?.setItem(CONFIG.storageKey, JSON.stringify(data));
  } catch {
    // プライベートブラウズや容量超過では保存せずに遊ぶ
  }
}
