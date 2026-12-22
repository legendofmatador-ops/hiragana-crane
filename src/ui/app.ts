import './style.css';
import { cabinetHtml, endingPicture, plushImage } from '../art/pictures';
import { CraneCanvasRenderer } from '../art/craneCanvas';
import { getCraneStage, type CraneStage } from '../art3d/craneStage';
import type {
  BgmId,
  CreateApp,
  GameEvent,
  GameState,
  KanaId,
  SceneId,
} from '../core/types';
import { CONFIG } from '../data/config';
import { BOSS_ROW, KANA, NORMAL_KANA, ROWS } from '../data/kana';
import { KANA_WORDS, VOICE_CREDIT } from '../data/voice';
import { PlayControlsView } from './controls';
import { CutsceneOverlayView } from './cutscenes';
import { ConfirmDialogView, OrientationGuardView, PlayToastView } from './overlays';

function countCollected(counts: GameState['counts']): number {
  return Object.keys(counts).length;
}

function countNormalCollected(counts: GameState['counts']): number {
  let total = 0;
  for (const k of NORMAL_KANA) {
    if ((counts[k.id] ?? 0) > 0) total++;
  }
  return total;
}

function formatYen(amount: number): string {
  return `${amount.toLocaleString('ja-JP')}えん`;
}

const REACH_DELAY_MS = 1200;
const SKIP_GUARD_MS = 500;
/** 落ちてから大写しが消えるまで（声が無いとき） */
const REVEAL_MS = 2300;
/** 読み終わった後の余韻。次のプレイを始められる（releasing の 700ms）より短くする */
const TOAST_AFTER_VOICE_MS = 600;
const ROW_VOICE_DELAY_MS = 900;
/** お祝いの効果音の山が過ぎてから話す */
const FANFARE_MS = 700;

export const createApp: CreateApp = ({ root, engine, audio }) => {
  const shell = document.createElement('div');
  shell.className = 'app-shell';

  const sceneHost = document.createElement('div');
  sceneHost.className = 'scene-host';

  const pauseReasons = new Set<'orientation' | 'dialog'>();
  let lastDispatchedPaused = false;

  const syncPause = () => {
    const shouldPause = pauseReasons.size > 0;
    if (shouldPause !== lastDispatchedPaused) {
      lastDispatchedPaused = shouldPause;
      engine.dispatch({ type: 'set_paused', paused: shouldPause });
    }
    if (shouldPause) {
      playControls?.releaseAllDirectional();
    }
  };

  let playControls: PlayControlsView | null = null;
  let craneRenderer: CraneStage | CraneCanvasRenderer | null = null;
  const toast = new PlayToastView();

  const confirmDialog = new ConfirmDialogView({
    onOpenChange: (open) => {
      if (open) pauseReasons.add('dialog');
      else pauseReasons.delete('dialog');
      syncPause();
    },
    onTapSound: () => audio.playSe('tap'),
  });

  const orientationGuard = new OrientationGuardView((landscape) => {
    if (landscape) pauseReasons.add('orientation');
    else pauseReasons.delete('orientation');
    syncPause();
  });

  const cutsceneOverlay = new CutsceneOverlayView({
    onDone: (id) => {
      engine.dispatch({ type: 'cutscene_done', id });
    },
    onTapSound: () => audio.playSe('tap'),
  });

  const isInputBlocked = (): boolean =>
    confirmDialog.getOpen() ||
    orientationGuard.getLandscape() ||
    engine.getState().cutscene !== null;

  // 文字が取れたときの表示と読み上げは、画面を1回押すと終わる。取れた瞬間の連打では飛ばさない
  let isClickSwallowed = false;
  shell.addEventListener(
    'pointerdown',
    (e) => {
      isClickSwallowed = false;
      const shownMs = toast.caughtForMs();
      if (shownMs === null || shownMs < SKIP_GUARD_MS || engine.getState().scene !== 'play' || isInputBlocked()) return;
      if (e.target instanceof Element && e.target.closest('.hud-btn--mute')) return;
      // 飛ばすために押した指で、次のプレイの支払いや「もどる」が動かないようにする
      e.preventDefault();
      e.stopPropagation();
      isClickSwallowed = true;
      audio.stopVoice();
      toast.clear();
      if (craneRenderer && 'skipReveal' in craneRenderer) craneRenderer.skipReveal();
    },
    { capture: true },
  );
  shell.addEventListener(
    'click',
    (e) => {
      if (!isClickSwallowed) return;
      isClickSwallowed = false;
      e.preventDefault();
      e.stopPropagation();
    },
    { capture: true },
  );

  shell.append(sceneHost, cutsceneOverlay.element, confirmDialog.element, orientationGuard.element);
  root.replaceChildren(shell);

  let renderedScene: SceneId | null = null;
  let lastSelectKey = '';
  let lastZukanKey = '';
  let lastBgm: BgmId | null = null;
  let playHudRefs: {
    backBtn: HTMLButtonElement;
    muteBtn: HTMLButtonElement;
    moneyBadge: HTMLElement;
    streakWrap: HTMLElement;
    feverHud: HTMLElement;
    feverTime: HTMLElement;
    feverCaught: HTMLElement;
    rescueBadge: HTMLElement;
    refillBar: HTMLElement;
    machineTitle: HTMLElement;
  } | null = null;
  let muteButtons: HTMLButtonElement[] = [];
  let wasReading = false;

  /** 少し待ってから出す演出。直前の文字の読み上げにかぶせないために使う */
  let delayed: { waitMs: number; run: () => void }[] = [];
  const runLater = (waitMs: number, run: () => void) => {
    delayed.push({ waitMs, run });
  };
  const tickDelayed = (deltaMs: number) => {
    for (const item of delayed) item.waitMs -= deltaMs;
    const ready = delayed.filter((item) => item.waitMs <= 0);
    delayed = delayed.filter((item) => item.waitMs > 0);
    for (const item of ready) item.run();
  };

  const updateMuteButtons = (muted: boolean) => {
    for (const btn of muteButtons) {
      // 毎フレーム作り直すと、押している途中の要素が消えてタップが効かなくなる
      if (btn.getAttribute('aria-pressed') === String(muted)) continue;
      btn.setAttribute('aria-pressed', String(muted));
      btn.classList.toggle('is-muted', muted);
      btn.innerHTML = muted
        ? `<span class="icon-glyph">🔇</span><span class="icon-label">おとなし</span>`
        : `<span class="icon-glyph">♪</span><span class="icon-label">おとあり</span>`;
    }
  };

  const makeMuteButton = (muted: boolean): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hud-btn hud-btn--mute';
    btn.setAttribute('aria-label', 'おとのきりかえ');
    btn.addEventListener('click', () => {
      const next = !engine.getState().isMuted;
      engine.dispatch({ type: 'set_muted', muted: next });
      if (!next) audio.playSe('tap');
    });
    muteButtons.push(btn);
    updateMuteButtons(muted);
    return btn;
  };

  const syncBgm = (state: GameState) => {
    let target: BgmId = 'normal';
    if (state.cutscene?.kind === 'ending') {
      target = 'ending';
    } else if (state.fever !== null || state.cutscene?.kind === 'fever_intro') {
      target = 'fever';
    } else if (state.scene === 'play' && state.machine?.theme === 'boss') {
      target = 'boss';
    }
    if (target !== lastBgm) {
      lastBgm = target;
      audio.playBgm(target);
    }
  };

  // ───────── 各シーンの構築 ─────────

  const mountTitleScene = (state: GameState) => {
    muteButtons = [];
    const el = document.createElement('section');
    el.className = 'scene scene--title';

    const topBar = document.createElement('div');
    topBar.className = 'title-topbar';
    topBar.append(makeMuteButton(state.isMuted));

    const hero = document.createElement('div');
    hero.className = 'title-hero';
    const logo = (['も', 'こ', 'も', 'こ'] as const).map((k, i) => plushImage(k, `logo-plush logo-plush--${i}`)).join('');
    const pile = (['お', 'け', 'う', 'あ', 'り', 'ね', 'の', 'ふ', 'ゆ', 'き', 'む'] as const).map((k) => plushImage(k)).join('');
    hero.innerHTML = cabinetHtml(
      'standard',
      `
        <span class="title-bulbs" aria-hidden="true"></span>
        <span class="title-sub">46もじ あつめよう！</span>
        <h1 class="title-heading">
          <span class="title-word">ひらがな</span>
          <span class="title-logo" aria-label="もこもこ">${logo}</span>
          <span class="title-word">クレーン</span>
        </h1>
        <span class="title-pile" aria-hidden="true">${pile}</span>
      `,
      'title-cabinet',
    );

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'big-btn big-btn--start';
    startBtn.textContent = 'はじめる';
    startBtn.addEventListener('click', () => {
      if (isInputBlocked()) return;
      audio.playSe('tap');
      audio.speak({ kind: 'line', id: 'title' });
      engine.dispatch({ type: 'start' });
    });

    const footer = document.createElement('div');
    footer.className = 'title-actions';
    const credit = document.createElement('small');
    credit.className = 'voice-credit';
    credit.textContent = `こえ　${VOICE_CREDIT}`;
    footer.append(startBtn, credit);

    el.append(topBar, hero, footer);
    sceneHost.replaceChildren(el);
  };

  const renderSelectScene = (state: GameState) => {
    const collected = countCollected(state.counts);
    const normalCollected = countNormalCollected(state.counts);
    const remainingForBoss = Math.max(0, NORMAL_KANA.length - normalCollected);
    const canRefill = state.money < CONFIG.economy.playCost;
    const key = [
      state.money,
      collected,
      state.isBossUnlocked ? 1 : 0,
      state.isMuted ? 1 : 0,
      ...KANA.map((k) => (state.counts[k.id] ? 1 : 0)),
    ].join(',');
    if (key === lastSelectKey && renderedScene === 'select') return;
    lastSelectKey = key;
    muteButtons = [];

    const el = document.createElement('section');
    el.className = 'scene scene--select';

    const header = document.createElement('header');
    header.className = 'top-hud top-hud--select';

    const zukanBtn = document.createElement('button');
    zukanBtn.type = 'button';
    zukanBtn.className = 'hud-btn hud-btn--zukan';
    zukanBtn.innerHTML = `<span class="icon-glyph">📖</span><span class="icon-label">ずかん</span>`;
    zukanBtn.addEventListener('click', () => {
      if (isInputBlocked()) return;
      audio.playSe('tap');
      engine.dispatch({ type: 'open_zukan' });
    });

    const centerStats = document.createElement('div');
    centerStats.className = 'select-stats';
    centerStats.innerHTML = `
      <div class="stat-pill stat-pill--money"><span class="coin-dot" aria-hidden="true"></span>${formatYen(state.money)}</div>
      <div class="stat-pill stat-pill--progress">★ ${collected} / 46</div>
    `;

    header.append(zukanBtn, centerStats, makeMuteButton(state.isMuted));

    const body = document.createElement('div');
    body.className = 'select-scroll';

    if (canRefill) {
      const refillWrap = document.createElement('div');
      refillWrap.className = 'refill-banner';
      const refillBtn = document.createElement('button');
      refillBtn.type = 'button';
      refillBtn.className = 'big-btn big-btn--refill';
      refillBtn.textContent = `おかわり ${formatYen(CONFIG.economy.refillAmount)}`;
      refillBtn.addEventListener('click', () => {
        if (isInputBlocked()) return;
        engine.dispatch({ type: 'refill_money' });
      });
      refillWrap.append(refillBtn);
      body.append(refillWrap);
    }

    const heading = document.createElement('h2');
    heading.className = 'section-heading';
    heading.textContent = 'あそぶ だい を えらんでね';
    body.append(heading);

    const grid = document.createElement('div');
    grid.className = 'machine-grid';

    for (const row of ROWS) {
      const isBoss = row.id === BOSS_ROW;
      const locked = isBoss && !state.isBossUnlocked;
      const gotCount = row.kana.filter((k) => (state.counts[k] ?? 0) > 0).length;
      const complete = gotCount === row.kana.length;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = [
        'machine-card',
        isBoss ? 'machine-card--boss' : `machine-card--${row.control}`,
        locked ? 'is-locked' : '',
        complete ? 'is-complete' : '',
      ]
        .filter(Boolean)
        .join(' ');
      card.disabled = locked;

      // 台の中には、まだ取っていない子が並ぶ。そろった台は全員そろって出迎える
      const inside = row.kana
        .filter((k) => complete || !state.counts[k])
        .map((k) => plushImage(k))
        .join('');
      const stars = row.kana.map((k) => `<i class="${state.counts[k] ? 'is-got' : ''}">★</i>`).join('');
      const plate = `
        <span class="machine-card-label">${row.label}</span>
        <span class="machine-card-stars" aria-label="${gotCount} / ${row.kana.length}">${stars}</span>
      `;
      card.innerHTML = `
        ${cabinetHtml(isBoss ? 'boss' : 'standard', inside)}
        <span class="machine-card-plate">
          ${plate}
          ${isBoss ? `<span class="machine-boss-note">${locked ? `🔒 あと ${remainingForBoss}もじ で ひらくよ` : 'さいごの ぼすだい！'}</span>` : ''}
        </span>
        ${complete ? '<span class="machine-complete-note">かんせい！</span>' : ''}
      `;

      card.addEventListener('click', () => {
        if (isInputBlocked() || locked) return;
        audio.playSe('tap');
        engine.dispatch({ type: 'select_machine', row: row.id });
      });

      grid.append(card);
    }

    body.append(grid);

    // 誤タップしにくい一番下にひっそりリセット導線
    const bottomRow = document.createElement('div');
    bottomRow.className = 'select-footer';
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'subtle-reset-btn';
    resetBtn.textContent = 'はじめから あそぶ';
    resetBtn.addEventListener('click', () => {
      if (isInputBlocked()) return;
      audio.playSe('tap');
      confirmDialog.open(() => {
        engine.dispatch({ type: 'reset_all' });
      });
    });
    bottomRow.append(resetBtn);
    body.append(bottomRow);

    el.append(header, body);
    sceneHost.replaceChildren(el);
  };

  const mountPlayScene = (state: GameState) => {
    muteButtons = [];
    toast.clear();

    const el = document.createElement('section');
    el.className = 'scene scene--play';

    const header = document.createElement('header');
    header.className = 'top-hud top-hud--play';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'hud-btn hud-btn--back';
    backBtn.innerHTML = `<span class="icon-glyph">◀</span><span class="icon-label">もどる</span>`;
    backBtn.addEventListener('click', () => {
      if (isInputBlocked() || backBtn.disabled) return;
      playControls?.releaseAllDirectional();
      audio.playSe('tap');
      engine.dispatch({ type: 'back_to_select' });
    });

    const center = document.createElement('div');
    center.className = 'play-hud-center';

    const machineTitle = document.createElement('div');
    machineTitle.className = 'play-machine-title';

    const moneyBadge = document.createElement('div');
    moneyBadge.className = 'stat-pill stat-pill--money';

    const streakWrap = document.createElement('div');
    streakWrap.className = 'streak-lamps';
    streakWrap.innerHTML = `
      <span class="streak-lamp">★</span>
      <span class="streak-lamp">★</span>
      <span class="streak-lamp">★</span>
      <span class="streak-reach-tag">あと1かい！</span>
    `;

    const feverHud = document.createElement('div');
    feverHud.className = 'fever-hud is-hidden';
    const feverTime = document.createElement('span');
    feverTime.className = 'fever-time';
    const feverCaught = document.createElement('span');
    feverCaught.className = 'fever-caught';
    feverHud.append(feverTime, feverCaught);

    const rescueBadge = document.createElement('div');
    rescueBadge.className = 'rescue-badge is-hidden';
    rescueBadge.textContent = '★ おたすけぱわー！';

    center.append(machineTitle, moneyBadge, streakWrap, feverHud, rescueBadge);

    const muteBtn = makeMuteButton(state.isMuted);
    header.append(backBtn, center, muteBtn);

    // クレーン筐体ステージ
    const stageWrap = document.createElement('div');
    stageWrap.className = 'crane-stage-wrap';
    const stage3d = getCraneStage();
    if (stage3d) {
      craneRenderer = stage3d;
      stageWrap.append(stage3d.element, toast.element);
    } else {
      const canvas = document.createElement('canvas');
      canvas.className = 'crane-canvas';
      craneRenderer = new CraneCanvasRenderer(canvas);
      stageWrap.append(canvas, toast.element);
    }

    // 0円のときだけ出るおかわりオーバーレイバー
    const refillBar = document.createElement('div');
    refillBar.className = 'play-refill-bar is-hidden';
    const refillBtn = document.createElement('button');
    refillBtn.type = 'button';
    refillBtn.className = 'big-btn big-btn--refill';
    refillBtn.textContent = `おかわり ${formatYen(CONFIG.economy.refillAmount)}`;
    refillBtn.addEventListener('click', () => {
      if (isInputBlocked()) return;
      engine.dispatch({ type: 'refill_money' });
    });
    refillBar.append(refillBtn);

    // 操作デッキ
    playControls = new PlayControlsView({
      dispatch: (input) => engine.dispatch(input),
      onButtonTapSound: () => audio.playSe('tap'),
      isBlocked: isInputBlocked,
    });

    const bottomDeck = document.createElement('div');
    bottomDeck.className = 'play-bottom-deck';
    bottomDeck.append(refillBar, playControls.element);

    el.append(header, stageWrap, bottomDeck);
    sceneHost.replaceChildren(el);

    playHudRefs = {
      backBtn,
      muteBtn,
      moneyBadge,
      streakWrap,
      feverHud,
      feverTime,
      feverCaught,
      rescueBadge,
      refillBar,
      machineTitle,
    };
  };

  const updatePlayScene = (state: GameState, deltaMs: number) => {
    const machine = state.machine;
    if (!machine || !playHudRefs || !craneRenderer || !playControls) return;

    const inFever = state.fever !== null;
    const canBack = !isInputBlocked() && !inFever && machine.phase === 'idle';
    playHudRefs.backBtn.disabled = !canBack;
    playHudRefs.backBtn.classList.toggle('is-dim', !canBack);

    const rowDef = ROWS.find((r) => r.id === machine.id);
    playHudRefs.machineTitle.textContent = inFever
      ? '★ ふぃーばーだい ★'
      : rowDef
        ? `${rowDef.label}${machine.theme === 'boss' ? '（ぼす）' : ''}`
        : '';

    const sceneEl = sceneHost.firstElementChild;
    if (sceneEl) {
      sceneEl.classList.toggle('theme-boss', machine.theme === 'boss');
      sceneEl.classList.toggle('theme-fever', machine.theme === 'fever');
    }

    if (inFever && state.fever) {
      playHudRefs.moneyBadge.classList.add('is-hidden');
      playHudRefs.streakWrap.classList.add('is-hidden');
      playHudRefs.feverHud.classList.remove('is-hidden');
      const sec = Math.ceil(Math.max(0, state.fever.remainingMs) / 1000);
      playHudRefs.feverTime.textContent =
        state.fever.phase === 'finishing' ? 'さいごの1かい！' : `⏱ ${sec}びょう`;
      playHudRefs.feverCaught.textContent = `★ ${state.fever.caught.length}こ`;
    } else {
      playHudRefs.moneyBadge.classList.remove('is-hidden');
      const money = formatYen(state.money);
      if (playHudRefs.moneyBadge.textContent !== money) {
        playHudRefs.moneyBadge.innerHTML = `<span class="coin-dot" aria-hidden="true"></span>${money}`;
      }
      playHudRefs.feverHud.classList.add('is-hidden');

      // 43文字そろった後はフィーバーが起きないので連続ランプは非表示
      const showStreak = !state.isBossUnlocked;
      playHudRefs.streakWrap.classList.toggle('is-hidden', !showStreak);
      if (showStreak) {
        const lamps = playHudRefs.streakWrap.querySelectorAll('.streak-lamp');
        lamps.forEach((lamp, i) => {
          lamp.classList.toggle('is-lit', i < state.winStreak);
          lamp.classList.toggle('is-reach', state.winStreak === 2 && i === 2);
        });
        playHudRefs.streakWrap.classList.toggle('is-reach-state', state.winStreak === 2);
      }
    }

    playHudRefs.rescueBadge.classList.toggle('is-hidden', !machine.isRescue);

    // 仕様：refill_money が効くのは play の idle かつ所持金 100円未満のときだけ
    const needsRefill =
      !inFever && machine.phase === 'idle' && state.money < CONFIG.economy.playCost;
    playHudRefs.refillBar.classList.toggle('is-hidden', !needsRefill);
    playControls.element.classList.toggle('is-hidden', needsRefill);

    if (state.cutscene !== null) {
      playControls.releaseAllDirectional();
    }

    const canAfford = inFever || state.money >= CONFIG.economy.playCost;
    playControls.update(machine, canAfford);
    const isReading = audio.isReadingKana();
    if (wasReading && !isReading && toast.caughtForMs() !== null) toast.shortenTo(TOAST_AFTER_VOICE_MS);
    wasReading = isReading;
    if (!isReading) toast.tick(deltaMs);
    craneRenderer.render(machine, deltaMs, inFever);
  };

  const renderZukanScene = (state: GameState) => {
    const collected = countCollected(state.counts);
    const key = [
      collected,
      state.isMuted ? 1 : 0,
      ...KANA.map((k) => state.counts[k.id] ?? 0),
    ].join(',');
    if (key === lastZukanKey && renderedScene === 'zukan') return;
    lastZukanKey = key;
    muteButtons = [];

    const el = document.createElement('section');
    el.className = 'scene scene--zukan';

    const header = document.createElement('header');
    header.className = 'top-hud top-hud--zukan';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'hud-btn hud-btn--back';
    backBtn.innerHTML = `<span class="icon-glyph">◀</span><span class="icon-label">もどる</span>`;
    backBtn.addEventListener('click', () => {
      if (isInputBlocked()) return;
      audio.playSe('tap');
      engine.dispatch({ type: 'close_zukan' });
    });

    const titleWrap = document.createElement('div');
    titleWrap.className = 'zukan-header-title';
    titleWrap.innerHTML = `
      <span class="zukan-title-text">ひらがな ずかん</span>
      <span class="stat-pill stat-pill--progress">★ ${collected} / 46</span>
    `;

    header.append(backBtn, titleWrap, makeMuteButton(state.isMuted));

    const body = document.createElement('div');
    body.className = 'zukan-scroll';

    const hint = document.createElement('p');
    hint.className = 'zukan-hint';
    hint.textContent = 'とった もじ を おすと こえ が でるよ！';
    body.append(hint);

    for (const row of ROWS) {
      const group = document.createElement('div');
      group.className = 'zukan-row-group';

      const rowHead = document.createElement('div');
      rowHead.className = 'zukan-row-head';
      const rowGot = row.kana.filter((k) => (state.counts[k] ?? 0) > 0).length;
      rowHead.innerHTML = `<span>${row.label}</span><span>${rowGot} / ${row.kana.length}</span>`;

      const tiles = document.createElement('div');
      tiles.className = 'zukan-grid';

      for (const kanaId of row.kana) {
        const count = state.counts[kanaId] ?? 0;
        const caught = count > 0;
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = `zukan-tile ${caught ? 'is-caught' : 'is-empty'}`;
        tile.setAttribute('aria-label', caught ? `${kanaId} を よみあげる` : 'まだ とっていない もじ');
        tile.innerHTML = `
          ${plushImage(kanaId, 'zukan-plush')}
          <span class="zukan-word">${caught ? KANA_WORDS[kanaId] : '？'}</span>
          ${caught && count > 1 ? `<span class="zukan-count">×${count}</span>` : ''}
        `;
        tile.addEventListener('click', () => {
          if (isInputBlocked()) return;
          tile.classList.remove('is-pop');
          void tile.offsetWidth;
          tile.classList.add('is-pop');
          if (caught) {
            audio.playSe('tap');
            audio.speak({ kind: 'kana', id: kanaId as KanaId, interrupt: true });
          } else {
            audio.playSe('arm_stop');
          }
        });
        tiles.append(tile);
      }

      group.append(rowHead, tiles);
      body.append(group);
    }

    el.append(header, body);
    sceneHost.replaceChildren(el);
  };

  const mountClearScene = (state: GameState) => {
    muteButtons = [];
    const el = document.createElement('section');
    el.className = 'scene scene--clear';

    const topBar = document.createElement('div');
    topBar.className = 'title-topbar';
    topBar.append(makeMuteButton(state.isMuted));

    const content = document.createElement('div');
    content.className = 'clear-content';
    content.innerHTML = `
      <div class="clear-badge">46もじ かんせい！</div>
      <h1 class="clear-heading">おめでとう！</h1>
      <span class="cutscene-spacer"></span>
    `;

    const actions = document.createElement('div');
    actions.className = 'clear-actions';

    const replayBtn = document.createElement('button');
    replayBtn.type = 'button';
    replayBtn.className = 'big-btn big-btn--primary';
    replayBtn.textContent = 'もういちど みる';
    replayBtn.addEventListener('click', () => {
      if (isInputBlocked()) return;
      audio.playSe('tap');
      engine.dispatch({ type: 'replay_ending' });
    });

    const zukanBtn = document.createElement('button');
    zukanBtn.type = 'button';
    zukanBtn.className = 'big-btn big-btn--sky';
    zukanBtn.textContent = 'ずかん を みる';
    zukanBtn.addEventListener('click', () => {
      if (isInputBlocked()) return;
      audio.playSe('tap');
      engine.dispatch({ type: 'open_zukan' });
    });

    const selectBtn = document.createElement('button');
    selectBtn.type = 'button';
    selectBtn.className = 'big-btn big-btn--mint';
    selectBtn.textContent = 'だい を えらぶ';
    selectBtn.addEventListener('click', () => {
      if (isInputBlocked()) return;
      audio.playSe('tap');
      engine.dispatch({ type: 'back_to_select' });
    });

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'big-btn big-btn--soft';
    resetBtn.textContent = 'はじめから あそぶ';
    resetBtn.addEventListener('click', () => {
      if (isInputBlocked()) return;
      audio.playSe('tap');
      confirmDialog.open(() => {
        engine.dispatch({ type: 'reset_all' });
      });
    });

    actions.append(replayBtn, zukanBtn, selectBtn, resetBtn);
    content.append(actions);
    el.innerHTML = endingPicture;
    el.append(topBar, content);
    sceneHost.replaceChildren(el);
  };

  // ───────── 毎フレームの描画 ─────────

  const renderState = (state: GameState, deltaMs: number) => {
    syncBgm(state);

    if (state.scene !== renderedScene) {
      playControls?.dispose();
      playHudRefs = null;
      craneRenderer = null;
      playControls = null;
      lastSelectKey = '';
      lastZukanKey = '';
      renderedScene = state.scene;

      switch (state.scene) {
        case 'title':
          mountTitleScene(state);
          break;
        case 'select':
          renderSelectScene(state);
          break;
        case 'play':
          mountPlayScene(state);
          break;
        case 'zukan':
          renderZukanScene(state);
          break;
        case 'clear':
          mountClearScene(state);
          break;
      }
    } else {
      if (state.scene === 'select') renderSelectScene(state);
      else if (state.scene === 'zukan') renderZukanScene(state);
    }

    updateMuteButtons(state.isMuted);

    if (state.scene === 'play') {
      updatePlayScene(state, deltaMs);
    }

    cutsceneOverlay.update(state.cutscene, deltaMs, state.isPaused);
  };

  // ───────── イベント演出・音 ─────────

  const handleEvent = (event: GameEvent) => {
    const state = engine.getState();
    switch (event.type) {
      case 'coin_inserted':
        audio.playSe('coin');
        break;
      case 'money_short':
        audio.playSe('miss');
        break;
      case 'money_refilled':
        audio.playSe('refill');
        audio.speak({ kind: 'line', id: 'refill', delayMs: 500 });
        break;
      case 'arm_move_started':
        audio.playSe('arm_move');
        break;
      case 'arm_move_stopped':
        audio.playSe('arm_stop');
        break;
      case 'arm_descending':
        audio.playSe('arm_down');
        break;
      case 'arm_grabbed':
        audio.playSe('grab');
        if (event.kanaId && state.machine && craneRenderer) {
          const p = state.machine.arm.position;
          craneRenderer.emitSparkles(p.x, p.y, p.z, 10);
        }
        break;
      case 'plush_slipped':
        audio.playSe('slip');
        if (state.machine && craneRenderer) {
          const p = state.machine.arm.position;
          craneRenderer.emitSlip(event.kanaId, p.x, p.y, p.z);
        }
        break;
      case 'plush_caught':
        audio.playSe('get');
        audio.speak({ kind: 'kana', id: event.kanaId, delayMs: 250 });
        if (craneRenderer) {
          craneRenderer.emitSparkles(0.08, 0.2, 0.1, 16);
        }
        // 大写し（フィーバー中は無し）が出ている間ずっと残し、いつ押しても飛ばせるようにする
        toast.showCaught(event.kanaId, event.isNew, event.inFever ? TOAST_AFTER_VOICE_MS : REVEAL_MS);
        break;
      case 'play_missed':
        audio.playSe('miss');
        audio.speak({ kind: 'line', id: 'miss', delayMs: 250 });
        toast.showMiss(event.isRescueNext);
        break;
      case 'fever_reach':
        // 「とれたよ」の表示と文字の読み上げが終わってから知らせる
        const tellReach = () => {
          if (audio.isReadingKana()) return runLater(200, tellReach);
          if (engine.getState().scene !== 'play' || engine.getState().cutscene) return;
          audio.playSe('reach');
          audio.speak({ kind: 'line', id: 'reach', delayMs: 600 });
          toast.showReach();
        };
        runLater(REACH_DELAY_MS, tellReach);
        break;
      case 'fever_started':
        audio.playSe('fever_start');
        break;
      case 'fever_ended':
        audio.playSe('fever_end');
        break;
      case 'row_completed':
        if (event.inFever) {
          audio.playSe('confetti');
        }
        break;
      case 'cutscene_started':
        playControls?.releaseAllDirectional();
        switch (event.cutscene.kind) {
          case 'row_complete':
            audio.playSe('row_complete');
            audio.playSe('confetti');
            runLater(ROW_VOICE_DELAY_MS, () => {
              if (engine.getState().cutscene?.kind !== 'row_complete') return;
              audio.speak({ kind: 'line', id: 'row_complete' });
            });
            break;
          case 'fever_intro':
            audio.playSe('fever_start');
            audio.speak({ kind: 'line', id: 'fever_start', delayMs: FANFARE_MS });
            break;
          case 'fever_result':
            audio.playSe('confetti');
            audio.speak({ kind: 'line', id: 'fever_end', delayMs: FANFARE_MS });
            break;
          case 'boss_unlock':
            audio.playSe('boss_unlock');
            audio.speak({ kind: 'line', id: 'boss_unlock', delayMs: FANFARE_MS });
            break;
          case 'ending':
            audio.playSe('confetti');
            audio.speak({ kind: 'line', id: 'ending', delayMs: FANFARE_MS });
            break;
        }
        break;
      case 'game_reset':
        delayed = [];
        toast.clear();
        confirmDialog.close();
        break;
      case 'scene_changed':
      case 'boss_unlocked':
      case 'all_completed':
      case 'muted_changed':
        break;
    }
  };

  // 初回描画
  renderState(engine.getState(), 0);

  return {
    onFrame: (state, deltaMs) => {
      renderState(state, deltaMs);
      if (!state.isPaused) tickDelayed(deltaMs);
    },
    onEvent: handleEvent,
  };
};
