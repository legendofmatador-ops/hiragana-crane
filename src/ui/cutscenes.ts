import { cabinetHtml, endingPicture, partyPicture, plushImage } from '../art/pictures';
import type { Cutscene, RowId } from '../core/types';
import { KANA, ROWS } from '../data/kana';

const ROW_BY_ID = new Map(ROWS.map((r) => [r.id, r]));

interface CutsceneTimings {
  readonly buttonAppearMs: number;
  readonly autoFinishMs: number;
}

const TIMINGS: Readonly<Record<Cutscene['kind'], CutsceneTimings>> = {
  fever_intro: { buttonAppearMs: 900, autoFinishMs: 2400 },
  row_complete: { buttonAppearMs: 1200, autoFinishMs: 6500 },
  fever_result: { buttonAppearMs: 900, autoFinishMs: 7500 },
  boss_unlock: { buttonAppearMs: 1400, autoFinishMs: 6500 },
  ending: { buttonAppearMs: 3200, autoFinishMs: 14000 },
};

/** エンディングで行進する46体。切れ目なく流すため2組並べて使う */
const PARADE = KANA.map((k) => plushImage(k.id)).join('');

/**
 * 全5種類の演出（67お祝い・フィーバー開始・フィーバー結果・わ行封印解除・エンディング）を表示する。
 * 各演出は必ず最後に1回だけ onDone(cutscene.id) を送り、途中で止まらないことを保証する。
 */
export class CutsceneOverlayView {
  readonly element: HTMLElement;
  private activeId: number | null = null;
  private activeKind: Cutscene['kind'] | null = null;
  private elapsedMs = 0;
  private doneSentId: number | null = null;
  private nextBtn: HTMLButtonElement | null = null;
  private readonly onDone: (id: number) => void;
  private readonly onTapSound: () => void;

  constructor(deps: { onDone: (id: number) => void; onTapSound: () => void }) {
    this.onDone = deps.onDone;
    this.onTapSound = deps.onTapSound;

    this.element = document.createElement('div');
    this.element.className = 'cutscene-overlay is-hidden';
    this.element.setAttribute('role', 'dialog');
    this.element.setAttribute('aria-modal', 'true');
  }

  update(cutscene: Cutscene | null, deltaMs: number, isPaused: boolean): void {
    if (!cutscene) {
      if (this.activeId !== null) {
        this.activeId = null;
        this.activeKind = null;
        this.elapsedMs = 0;
        this.nextBtn = null;
        this.element.replaceChildren();
        this.element.className = 'cutscene-overlay is-hidden';
      }
      return;
    }

    if (this.activeId !== cutscene.id) {
      this.activeId = cutscene.id;
      this.activeKind = cutscene.kind;
      this.elapsedMs = 0;
      this.renderCutscene(cutscene);
    }

    if (isPaused || this.doneSentId === cutscene.id) return;

    this.elapsedMs += deltaMs;
    const timing = TIMINGS[cutscene.kind];

    if (this.nextBtn && this.elapsedMs >= timing.buttonAppearMs) {
      this.nextBtn.classList.add('is-ready');
      this.nextBtn.disabled = false;
    }

    if (this.elapsedMs >= timing.autoFinishMs) {
      this.finishCurrent();
    }
  }

  private finishCurrent(): void {
    if (this.activeId === null) return;
    if (this.doneSentId === this.activeId) return;
    const id = this.activeId;
    this.doneSentId = id;
    this.onDone(id);
  }

  private renderCutscene(cutscene: Cutscene): void {
    this.element.className = `cutscene-overlay cutscene-overlay--${cutscene.kind}`;
    this.element.replaceChildren();

    const card = document.createElement('div');
    card.className = 'cutscene-card';

    const confetti = document.createElement('div');
    confetti.className = 'cutscene-confetti';
    confetti.setAttribute('aria-hidden', 'true');
    const shapes = ['★', '♥', '●', '◆'];
    for (let i = 0; i < 14; i++) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.textContent = shapes[i % shapes.length] ?? '★';
      piece.style.left = `${(i * 7 + 4) % 94}%`;
      piece.style.animationDelay = `${((i % 5) * 0.35).toFixed(2)}s`;
      piece.dataset.color = String(i % 5);
      confetti.append(piece);
    }

    switch (cutscene.kind) {
      case 'row_complete': {
        const rowDef = ROW_BY_ID.get(cutscene.row as RowId);
        const label = rowDef?.label ?? '';
        const kanaIcons = (rowDef?.kana ?? [])
          .map((k) => `<span class="cutscene-mini-plush">${plushImage(k)}</span>`)
          .join('');
        card.innerHTML = `
          <div class="cutscene-badge">67 おいわい！</div>
          <h2 class="cutscene-title">${label}<br />ぜんぶ そろったよ！</h2>
          <span class="cutscene-spacer"></span>
          <div class="cutscene-plush-strip">${kanaIcons}</div>
          <div class="cutscene-bonus">+${cutscene.bonus}えん もらったよ！</div>
        `;
        break;
      }

      case 'fever_intro': {
        card.innerHTML = `
          <div class="cutscene-badge cutscene-badge--fever">3かい れんぞく！</div>
          <h2 class="cutscene-title cutscene-title--fever">ふぃーばー！</h2>
          <p class="cutscene-desc">60びょう 0えん で とりほうだい！</p>
          ${cabinetHtml('fever', (['ゆ', 'め', 'に', 'き', 'ら'] as const).map((k) => plushImage(k)).join(''), 'cutscene-cabinet')}
        `;
        break;
      }

      case 'fever_result': {
        const count = cutscene.caught.length;
        const plushItems =
          count > 0
            ? cutscene.caught
                .map((k) => `<span class="cutscene-result-plush">${plushImage(k)}</span>`)
                .join('')
            : `<p class="cutscene-desc">たのしかったね！</p>`;
        card.innerHTML = `
          <div class="cutscene-badge cutscene-badge--fever">ふぃーばー おしまい！</div>
          <h2 class="cutscene-title">${count}こ とれたよ！</h2>
          <div class="cutscene-result-grid">${plushItems}</div>
        `;
        break;
      }

      case 'boss_unlock': {
        card.innerHTML = `
          <div class="cutscene-badge cutscene-badge--boss">43もじ そろったよ！</div>
          <h2 class="cutscene-title">わぎょうの ふういん が とけたよ！</h2>
          ${cabinetHtml('boss', (['わ', 'を', 'ん'] as const).map((k) => plushImage(k)).join(''), 'cutscene-cabinet')}
          <p class="cutscene-desc">さいごの ぼすだい に ちょうせん しよう！</p>
        `;
        break;
      }

      case 'ending': {
        card.innerHTML = `
          <div class="cutscene-badge cutscene-badge--ending">46もじ かんせい！</div>
          <h2 class="cutscene-title">ひらがな ぜんぶ そろったよ！<br />おめでとう！</h2>
          <span class="cutscene-spacer"></span>
          <div class="plush-parade" aria-hidden="true"><div class="plush-parade-track">${PARADE}${PARADE}</div></div>
        `;
        break;
      }
    }

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'big-btn big-btn--primary cutscene-next-btn';
    nextBtn.disabled = true;
    nextBtn.textContent =
      cutscene.kind === 'fever_intro'
        ? 'すたーと！'
        : cutscene.kind === 'ending'
          ? 'つぎへ すすむ'
          : 'つぎへ';
    nextBtn.addEventListener('click', () => {
      if (nextBtn.disabled) return;
      this.onTapSound();
      this.finishCurrent();
    });

    card.append(nextBtn);
    if (cutscene.kind === 'ending') this.element.innerHTML = endingPicture;
    if (cutscene.kind === 'row_complete') this.element.innerHTML = partyPicture;
    this.element.append(confetti, card);
    this.nextBtn = nextBtn;
  }

  getActiveKind(): Cutscene['kind'] | null {
    return this.activeKind;
  }
}
