import { createAudio } from '../../audio/audio';
import type { BgmId, KanaId, SeId, VoiceLineId } from '../../core/types';
import { CONFIG } from '../../data/config';
import { createApp } from '../app';
import { createFakeEngine } from './fakeEngine';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('#app not found');

const engine = createFakeEngine();
const audio = createAudio();
const app = createApp({ root, engine, audio });

engine.subscribe((event) => {
  if (event.type === 'muted_changed') audio.setMuted(event.muted);
  app.onEvent(event);
});

for (const type of ['pointerup', 'click'] as const) {
  window.addEventListener(type, () => audio.unlock(), { capture: true });
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) audio.suspend();
  else audio.resume();
});

let previous = performance.now();
function frame(now: number): void {
  const deltaMs = Math.min(Math.max(now - previous, 0), CONFIG.loop.maxDeltaMs);
  previous = now;
  engine.tick(deltaMs);
  app.onFrame(engine.getState(), deltaMs);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ───────── Dev 操作・音試聴ドロワー ─────────

const style = document.createElement('style');
style.textContent = `
  .dev-fab {
    position: fixed;
    left: 8px;
    bottom: 8px;
    z-index: 200;
    padding: 6px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 800;
    background: rgba(34, 24, 48, 0.82);
    color: #fff;
    border: 1.5px solid #ffd466;
    cursor: pointer;
  }
  .dev-drawer {
    position: fixed;
    inset: 12px;
    z-index: 210;
    background: rgba(25, 19, 36, 0.96);
    color: #f7eefc;
    border: 2px solid #d49eff;
    border-radius: 18px;
    padding: 12px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
    font-family: system-ui, sans-serif;
    font-size: 12px;
  }
  .dev-drawer.is-closed { display: none; }
  .dev-head { display: flex; justify-content: space-between; align-items: center; }
  .dev-sec h3 { margin: 0 0 6px; font-size: 12px; color: #ffd466; }
  .dev-btns { display: flex; flex-wrap: wrap; gap: 6px; }
  .dev-btns button {
    padding: 5px 9px;
    border-radius: 8px;
    background: #3f2f5c;
    color: #fff;
    border: 1px solid #7d62ad;
    font-size: 11px;
    cursor: pointer;
  }
  .dev-btns button:hover { background: #5a4482; }
`;
document.head.append(style);

const fab = document.createElement('button');
fab.type = 'button';
fab.className = 'dev-fab';
fab.textContent = 'DEV';

const drawer = document.createElement('div');
drawer.className = 'dev-drawer is-closed';

const mkSection = (title: string, buttons: readonly [string, () => void][]) => {
  const sec = document.createElement('div');
  sec.className = 'dev-sec';
  const h = document.createElement('h3');
  h.textContent = title;
  const wrap = document.createElement('div');
  wrap.className = 'dev-btns';
  for (const [label, fn] of buttons) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', () => {
      audio.unlock();
      fn();
    });
    wrap.append(b);
  }
  sec.append(h, wrap);
  return sec;
};

const head = document.createElement('div');
head.className = 'dev-head';
head.innerHTML = `<strong>Antigravity Dev Sandbox</strong>`;
const closeBtn = document.createElement('button');
closeBtn.type = 'button';
closeBtn.textContent = 'とじる';
closeBtn.style.cssText = 'padding:5px 12px;border-radius:8px;background:#ff7fb2;color:#fff;font-weight:700;';
closeBtn.addEventListener('click', () => drawer.classList.add('is-closed'));
head.append(closeBtn);

const closeAnd = (fn: () => void) => () => {
  fn();
  drawer.classList.add('is-closed');
};

const BGMS: readonly BgmId[] = ['normal', 'fever', 'boss', 'ending'];
const SES: readonly SeId[] = [
  'tap', 'coin', 'refill', 'arm_move', 'arm_stop', 'arm_down',
  'grab', 'slip', 'get', 'miss', 'reach', 'fever_start',
  'fever_end', 'row_complete', 'boss_unlock', 'confetti',
];
const LINES: readonly VoiceLineId[] = [
  'title', 'get', 'miss', 'reach', 'fever_start', 'fever_end',
  'row_complete', 'boss_unlock', 'refill', 'ending',
];
const SAMPLE_KANA: readonly KanaId[] = ['あ', 'は', 'へ', 'ぬ', 'ね', 'れ', 'る', 'ろ', 'わ', 'を', 'ん'];

drawer.append(
  head,
  mkSection('画面ジャンプ', [
    ['タイトル', closeAnd(() => engine.devJumpScene('title'))],
    ['台選び', closeAnd(() => engine.devJumpScene('select'))],
    ['ボタン台 (あ行)', closeAnd(() => engine.devJumpScene('play', 'a'))],
    ['レバー台 (な行)', closeAnd(() => engine.devJumpScene('play', 'na'))],
    ['フック台 (ま行)', closeAnd(() => engine.devJumpScene('play', 'ma'))],
    ['ボス台 (わ行)', closeAnd(() => { engine.devPresetProgress('almost_clear'); engine.devJumpScene('play', 'wa'); })],
    ['フィーバー台', closeAnd(() => engine.devStartFever())],
    ['ずかん', closeAnd(() => engine.devJumpScene('zukan'))],
    ['クリア後メニュー', closeAnd(() => { engine.devPresetProgress('all_clear'); engine.devJumpScene('clear'); })],
  ]),
  mkSection('演出テスト（全5種）', [
    ['67お祝い (あ行)', closeAnd(() => engine.devTriggerCutscene({ kind: 'row_complete', row: 'a', bonus: 300 }))],
    ['フィーバー開始', closeAnd(() => engine.devTriggerCutscene({ kind: 'fever_intro' }))],
    ['フィーバー結果', closeAnd(() => engine.devTriggerCutscene({ kind: 'fever_result', caught: ['あ', 'い', 'か', 'さ', 'た', 'な', 'は', 'ま'] }))],
    ['わ行 封印解除', closeAnd(() => engine.devTriggerCutscene({ kind: 'boss_unlock' }))],
    ['エンディング', closeAnd(() => engine.devTriggerCutscene({ kind: 'ending' }))],
  ]),
  mkSection('状態セット', [
    ['所持金 0えん (おかわり表示)', closeAnd(() => engine.devSetMoney(0))],
    ['所持金 1000えん', closeAnd(() => engine.devSetMoney(1000))],
    ['連続 2 (あと1かい!)', closeAnd(() => engine.devSetWinStreak(2))],
    ['救済 ON', closeAnd(() => engine.devSetRescue(true))],
    ['進捗 14/46', closeAnd(() => engine.devPresetProgress('mid'))],
    ['進捗 42/46', closeAnd(() => engine.devPresetProgress('almost_boss'))],
    ['進捗 46/46', closeAnd(() => engine.devPresetProgress('all_clear'))],
    ['全リセット', closeAnd(() => engine.dispatch({ type: 'reset_all' }))],
  ]),
  mkSection('BGM 試聴（フェード・多重防止確認）', [
    ...BGMS.map((id): [string, () => void] => [`BGM: ${id}`, () => audio.playBgm(id)]),
    ['BGM 停止', () => audio.stopBgm()],
    ['高速切替テスト', () => {
      audio.playBgm('normal');
      audio.playBgm('boss');
      audio.playBgm('fever');
      audio.playBgm('ending');
    }],
    ['Suspend', () => audio.suspend()],
    ['Resume', () => audio.resume()],
  ]),
  mkSection('SE 試聴（全16種）', SES.map((id): [string, () => void] => [id, () => audio.playSe(id)])),
  mkSection('読み上げ 試聴（文字＆せりふ）', [
    ...SAMPLE_KANA.map((id): [string, () => void] => [`文字: ${id}`, () => audio.speak({ kind: 'kana', id })]),
    ...LINES.map((id): [string, () => void] => [`台詞: ${id}`, () => audio.speak({ kind: 'line', id })]),
    ['cancel 連打テスト', () => {
      audio.speak({ kind: 'line', id: 'ending' });
      window.setTimeout(() => audio.speak({ kind: 'kana', id: 'は' }), 80);
      window.setTimeout(() => audio.speak({ kind: 'kana', id: 'へ' }), 160);
      window.setTimeout(() => audio.speak({ kind: 'line', id: 'get' }), 240);
    }],
    ['読み上げ停止', () => audio.stopVoice()],
  ]),
);

fab.addEventListener('click', () => {
  drawer.classList.toggle('is-closed');
});

document.body.append(fab, drawer);

// テスト・自動化確認用に window へ公開（dev ページ限定）
(window as unknown as { __devEngine: typeof engine; __devAudio: typeof audio }).__devEngine = engine;
(window as unknown as { __devEngine: typeof engine; __devAudio: typeof audio }).__devAudio = audio;
