/** 図鑑（獲得数）から決まる値 */
import { KANA, NORMAL_KANA, ROWS } from '../data/kana';
import type { KanaCounts, KanaId, RowDef, RowId } from './types';

export const hasKana = (counts: KanaCounts, id: KanaId): boolean => (counts[id] ?? 0) > 0;

export function rowDef(id: RowId): RowDef | undefined {
  return ROWS.find((r) => r.id === id);
}

export function isRowComplete(counts: KanaCounts, id: RowId): boolean {
  return rowDef(id)?.kana.every((k) => hasKana(counts, k)) ?? false;
}

/** わ行以外の43文字がそろったか */
export const isNormalComplete = (counts: KanaCounts): boolean =>
  NORMAL_KANA.every((k) => hasKana(counts, k.id));

export const isAllComplete = (counts: KanaCounts): boolean =>
  KANA.every((k) => hasKana(counts, k.id));
