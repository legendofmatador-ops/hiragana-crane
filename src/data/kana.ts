import type { ControlType, KanaDef, KanaId, RowDef, RowId } from '../core/types';

type Entry = readonly [id: KanaId, romaji: string, speech: string];

const row = (
  id: RowId,
  label: string,
  control: ControlType,
  entries: readonly Entry[],
  theme: RowDef['theme'] = 'standard',
): { def: RowDef; kana: KanaDef[] } => ({
  def: { id, label, control, theme, kana: entries.map(([kana]) => kana) },
  kana: entries.map(([kana, romaji, speech]) => ({ id: kana, row: id, romaji, speech })),
});

const table = [
  row('a', 'あぎょう', 'button', [['あ', 'a', 'ア'], ['い', 'i', 'イ'], ['う', 'u', 'ウ'], ['え', 'e', 'エ'], ['お', 'o', 'オ']]),
  row('ka', 'かぎょう', 'button', [['か', 'ka', 'カ'], ['き', 'ki', 'キ'], ['く', 'ku', 'ク'], ['け', 'ke', 'ケ'], ['こ', 'ko', 'コ']]),
  row('sa', 'さぎょう', 'button', [['さ', 'sa', 'サ'], ['し', 'shi', 'シ'], ['す', 'su', 'ス'], ['せ', 'se', 'セ'], ['そ', 'so', 'ソ']]),
  row('ta', 'たぎょう', 'button', [['た', 'ta', 'タ'], ['ち', 'chi', 'チ'], ['つ', 'tsu', 'ツ'], ['て', 'te', 'テ'], ['と', 'to', 'ト']]),
  row('na', 'なぎょう', 'lever', [['な', 'na', 'ナ'], ['に', 'ni', 'ニ'], ['ぬ', 'nu', 'ヌ'], ['ね', 'ne', 'ネ'], ['の', 'no', 'ノ']]),
  row('ha', 'はぎょう', 'lever', [['は', 'ha', 'ハ'], ['ひ', 'hi', 'ヒ'], ['ふ', 'fu', 'フ'], ['へ', 'he', 'ヘ'], ['ほ', 'ho', 'ホ']]),
  row('ma', 'まぎょう', 'lever', [['ま', 'ma', 'マ'], ['み', 'mi', 'ミ'], ['む', 'mu', 'ム'], ['め', 'me', 'メ'], ['も', 'mo', 'モ']]),
  row('ya', 'やぎょう', 'lever', [['や', 'ya', 'ヤ'], ['ゆ', 'yu', 'ユ'], ['よ', 'yo', 'ヨ']]),
  row('ra', 'らぎょう', 'lever', [['ら', 'ra', 'ラ'], ['り', 'ri', 'リ'], ['る', 'ru', 'ル'], ['れ', 're', 'レ'], ['ろ', 'ro', 'ロ']]),
  row('wa', 'わぎょう', 'button', [['わ', 'wa', 'ワ'], ['を', 'wo', 'ヲ'], ['ん', 'n', 'ン']], 'boss'),
];

/** 台の並び順（あ行 → わ行） */
export const ROWS: readonly RowDef[] = table.map((r) => r.def);

/** 46音（五十音順） */
export const KANA: readonly KanaDef[] = table.flatMap((r) => r.kana);

export const BOSS_ROW: RowId = 'wa';

/** わ行を除く43文字。ボス解除の条件とフィーバー台の抽選対象 */
export const NORMAL_KANA: readonly KanaDef[] = KANA.filter((k) => k.row !== BOSS_ROW);
