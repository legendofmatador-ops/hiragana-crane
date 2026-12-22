import { createRotatePhoneSvg } from '../art/characters';
import { plushImage } from '../art/pictures';
import { KANA_WORDS } from '../data/voice';
import type { KanaId } from '../core/types';

/** 自前の確認ダイアログ（window.confirm は使わない） */
export class ConfirmDialogView {
  readonly element: HTMLElement;
  private isOpen = false;
  private onConfirmCb: (() => void) | null = null;
  private readonly onOpenChange: (open: boolean) => void;
  private readonly onTapSound: () => void;

  constructor(deps: { onOpenChange: (open: boolean) => void; onTapSound: () => void }) {
    this.onOpenChange = deps.onOpenChange;
    this.onTapSound = deps.onTapSound;

    this.element = document.createElement('div');
    this.element.className = 'modal-scrim is-hidden';
    this.element.setAttribute('role', 'dialog');
    this.element.setAttribute('aria-modal', 'true');
    this.element.innerHTML = `
      <div class="modal-card">
        <h2 class="modal-title">はじめから あそぶ？</h2>
        <p class="modal-body">いままで あつめた ずかん が<br />さいしょ に もどるよ</p>
        <div class="modal-actions">
          <button type="button" class="big-btn big-btn--soft" data-action="cancel">いいえ</button>
          <button type="button" class="big-btn big-btn--danger" data-action="ok">はい</button>
        </div>
      </div>
    `;

    this.element.querySelector('[data-action="cancel"]')?.addEventListener('click', () => {
      this.onTapSound();
      this.close();
    });
    this.element.querySelector('[data-action="ok"]')?.addEventListener('click', () => {
      this.onTapSound();
      const cb = this.onConfirmCb;
      this.close();
      cb?.();
    });
  }

  open(onConfirm: () => void): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.onConfirmCb = onConfirm;
    this.element.classList.remove('is-hidden');
    this.onOpenChange(true);
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.onConfirmCb = null;
    this.element.classList.add('is-hidden');
    this.onOpenChange(false);
  }

  getOpen(): boolean {
    return this.isOpen;
  }
}

/** 横向き時の「たてにしてね」案内オーバーレイ */
export class OrientationGuardView {
  readonly element: HTMLElement;
  private isLandscape = false;
  private readonly onChange: (landscape: boolean) => void;

  constructor(onChange: (landscape: boolean) => void) {
    this.onChange = onChange;
    this.element = document.createElement('div');
    this.element.className = 'orientation-overlay is-hidden';
    this.element.setAttribute('role', 'alertdialog');
    this.element.setAttribute('aria-modal', 'true');
    this.element.innerHTML = `
      <div class="orientation-card">
        ${createRotatePhoneSvg()}
        <h2 class="orientation-title">たてにしてね</h2>
        <p class="orientation-desc">がめん を たて に すると あそべるよ！</p>
      </div>
    `;

    const check = () => this.evaluate();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    this.evaluate();
  }

  evaluate(): void {
    // 縦持ち専用：幅が高さより大きく、かつ極端に大きいデスクトップ開発表示でもないかチェック
    // モバイル・タブレットの横向きすべてで確実に発動させる（width > height）
    const landscape = window.innerWidth > window.innerHeight;
    if (landscape !== this.isLandscape) {
      this.isLandscape = landscape;
      this.element.classList.toggle('is-hidden', !landscape);
      this.onChange(landscape);
    }
  }

  getLandscape(): boolean {
    return this.isLandscape;
  }
}

/** プレイ中の獲得・おしいのやさしいポップアップ通知（操作を邪魔しない） */
export class PlayToastView {
  readonly element: HTMLElement;
  private timerMs = 0;
  private caughtAt: number | null = null;

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'play-toast is-hidden';
    this.element.setAttribute('aria-live', 'polite');
  }

  showCaught(kanaId: KanaId, isNew: boolean, holdMs: number): void {
    this.timerMs = holdMs;
    this.caughtAt = performance.now();
    this.element.className = 'play-toast play-toast--caught';
    this.element.innerHTML = `
      <div class="play-toast-plush">${plushImage(kanaId)}</div>
      <div class="play-toast-text">
        <span class="play-toast-main">「${kanaId}」 とれたよ！</span>
        <span class="play-toast-word">${KANA_WORDS[kanaId]}の ${kanaId}</span>
        ${isNew ? '<span class="play-toast-badge">あたらしい！</span>' : ''}
        <span class="play-toast-skip">がめんを おすと つぎへ</span>
      </div>
    `;
  }

  showMiss(isRescueNext: boolean): void {
    this.timerMs = 1500;
    this.caughtAt = null;
    this.element.className = 'play-toast play-toast--miss';
    this.element.innerHTML = `
      <div class="play-toast-text">
        <span class="play-toast-main">おしい！ もういっかい！</span>
        ${isRescueNext ? '<span class="play-toast-badge">つぎは とれるよ★</span>' : ''}
      </div>
    `;
  }

  showReach(): void {
    this.timerMs = 1600;
    this.caughtAt = null;
    this.element.className = 'play-toast play-toast--reach';
    this.element.innerHTML = `
      <div class="play-toast-text">
        <span class="play-toast-main">あと 1かい で ふぃーばー！</span>
      </div>
    `;
  }

  /** 残りの表示時間を縮める */
  shortenTo(ms: number): void {
    this.timerMs = Math.min(this.timerMs, ms);
  }

  /** 「とれたよ」を出してからの時間。出していなければ null */
  caughtForMs(): number | null {
    return this.caughtAt === null ? null : performance.now() - this.caughtAt;
  }

  clear(): void {
    this.timerMs = 0;
    this.caughtAt = null;
    this.element.className = 'play-toast is-hidden';
  }

  tick(deltaMs: number): void {
    if (this.timerMs <= 0) return;
    this.timerMs -= deltaMs;
    if (this.timerMs <= 0) {
      this.clear();
    }
  }
}
