// 起動と配線だけを行う。Step 0 完了後は凍結（変更は統合フェーズのみ）。
import { createAudio } from './audio/audio';
import { createEngine } from './core/engine';
import type { StorageLike } from './core/types';
import { CONFIG } from './data/config';
import { createApp } from './ui/app';

/** 設定によっては localStorage に触るだけで例外になる */
function findStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('#app が見つかりません');

const engine = createEngine({ storage: findStorage(), random: Math.random });
const audio = createAudio();
audio.setMuted(engine.getState().isMuted);
const app = createApp({ root, engine, audio });

engine.subscribe((event) => {
  if (event.type === 'muted_changed') audio.setMuted(event.muted);
  app.onEvent(event);
});

// iOS は指を離した時点でユーザー操作と認める。電話などで音が止まった後の復帰も兼ねて毎回呼ぶ。
// capture にして、画面側のタップ処理より先に解除する。
for (const type of ['pointerup', 'click'] as const) {
  window.addEventListener(type, () => audio.unlock(), { capture: true });
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) audio.suspend();
  else audio.resume();
});

/** 読み上げの終わりが端末から届かなくても、ここで先へ進める */
const MAX_READING_MS = 9000;
let readingSince: number | null = null;
let previous = performance.now();
function frame(now: number): void {
  const deltaMs = Math.min(Math.max(now - previous, 0), CONFIG.loop.maxDeltaMs);
  previous = now;
  // 取れた文字を読み終わるまで進行を待たせる（フィーバーの残り時間も減らない）
  const isReading = engine.getState().machine?.phase === 'releasing' && audio.isReadingKana();
  if (!isReading) readingSince = null;
  else readingSince ??= now;
  const isStuck = readingSince !== null && now - readingSince > MAX_READING_MS;
  if (isStuck) audio.stopVoice();
  if (!isReading || isStuck) engine.tick(deltaMs);
  app.onFrame(engine.getState(), deltaMs);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
