import type { VoiceLineId } from '../core/types';

/** 音声ファイルが無いときに読み上げる文。kana は speech を使う（kana.ts） */
export const VOICE_LINES: Readonly<Record<VoiceLineId, string>> = {
  title: 'ひらがな もこもこ クレーン！',
  get: 'やったあ！',
  miss: 'おしい！ もういっかい！',
  reach: 'あと いっかい！',
  fever_start: 'フィーバー！',
  fever_end: 'いっぱい とれたね！',
  row_complete: 'ぜんぶ そろったよ！ おめでとう！',
  boss_unlock: 'わぎょうの ふういんが とけたよ！',
  refill: 'おかわり どうぞ！',
  ending: 'ひらがな ぜんぶ そろったね！ おめでとう！',
};
