import type { ControlType, GameInput, MachineState } from '../core/types';
import { CONFIG } from '../data/config';

export interface PlayControlsDeps {
  readonly dispatch: (input: GameInput) => void;
  readonly onButtonTapSound: () => void;
  readonly isBlocked: () => boolean;
}

/**
 * 3種類の操作デッキ（button / lever / hook）を管理する。
 * - 今押せるボタンだけを明るく光らせる
 * - どの操作も Pointer Events + setPointerCapture を使い、
 *   pointerup / pointercancel / lostpointercapture / blur / 降下開始時に必ず 0 を送る
 */
export class PlayControlsView {
  readonly element: HTMLElement;
  private readonly deps: PlayControlsDeps;

  private currentType: ControlType | null = null;
  private lastPhase: MachineState['phase'] | null = null;

  // button 式要素
  private btnRight: HTMLButtonElement | null = null;
  private btnUp: HTMLButtonElement | null = null;
  private heldButton: {
    readonly button: 'right' | 'up';
    readonly pointerId: number;
    readonly element: HTMLButtonElement;
  } | null = null;
  private stepDots: HTMLElement | null = null;

  // lever 式要素
  private leverPad: HTMLElement | null = null;
  private leverKnob: HTMLElement | null = null;
  private btnCatch: HTMLButtonElement | null = null;
  private activeLeverPointer: number | null = null;
  private leverIsNonZero = false;

  // hook 式要素
  private btnHookLeft: HTMLButtonElement | null = null;
  private btnHookRight: HTMLButtonElement | null = null;
  private btnHookTap: HTMLButtonElement | null = null;
  private activeHookPointer: number | null = null;
  private activeHookDir: -1 | 0 | 1 = 0;

  private readonly handleWindowBlur = () => {
    this.releaseAllDirectional();
  };

  constructor(deps: PlayControlsDeps) {
    this.deps = deps;
    this.element = document.createElement('div');
    this.element.className = 'control-deck';
    window.addEventListener('blur', this.handleWindowBlur);
  }

  /** 画面を離れるとき。window に残った参照を外す */
  dispose(): void {
    this.releaseAllDirectional();
    window.removeEventListener('blur', this.handleWindowBlur);
  }

  /** レバー・フックの押しっぱなしを強制解除し、必ず 0 を送る */
  releaseAllDirectional(): void {
    this.releaseHeldButton();
    if (this.activeLeverPointer !== null || this.leverIsNonZero) {
      this.activeLeverPointer = null;
      this.leverIsNonZero = false;
      this.updateLeverKnobVisual(0, 0);
      this.deps.dispatch({ type: 'lever_move', x: 0, y: 0 });
    }
    if (this.activeHookPointer !== null || this.activeHookDir !== 0) {
      this.activeHookPointer = null;
      this.activeHookDir = 0;
      this.btnHookLeft?.classList.remove('is-pressed');
      this.btnHookRight?.classList.remove('is-pressed');
      this.deps.dispatch({ type: 'hook_move', direction: 0 });
    }
  }

  update(machine: MachineState, canAfford: boolean): void {
    if (this.currentType !== machine.control) {
      this.releaseAllDirectional();
      this.buildDeck(machine.control);
      this.currentType = machine.control;
    }

    // 降下フェーズに入った瞬間に押しっぱなしをリセット（次のプレイが開始不能になるのを防ぐ）
    if (
      machine.phase === 'descending' &&
      this.lastPhase !== 'descending' &&
      (this.leverIsNonZero || this.activeHookDir !== 0)
    ) {
      this.releaseAllDirectional();
    }
    this.lastPhase = machine.phase;

    const blocked = this.deps.isBlocked();
    const { phase } = machine;

    if (machine.control === 'button') {
      // 端に着いて自動で止まったら、指が残っていても押し終わりにする
      const holding = this.heldButton?.button === 'right' ? 'moving_right' : 'moving_up';
      if (this.heldButton && phase !== holding) this.releaseHeldButton();
      const rightLit = !blocked && ((phase === 'idle' && canAfford) || phase === 'moving_right');
      const upLit = !blocked && (phase === 'wait_up' || phase === 'moving_up');

      if (this.btnRight) {
        this.btnRight.classList.toggle('is-lit', rightLit);
        this.btnRight.disabled = !rightLit;
        const label = this.btnRight.querySelector('.ctrl-sub');
        if (label) label.textContent = phase === 'moving_right' ? 'はなす' : 'みぎへ';
      }
      if (this.btnUp) {
        this.btnUp.classList.toggle('is-lit', upLit);
        this.btnUp.disabled = !upLit;
        const label = this.btnUp.querySelector('.ctrl-sub');
        if (label) label.textContent = phase === 'moving_up' ? 'はなす' : 'おくへ';
      }
      if (this.stepDots) {
        const s1 = this.stepDots.children[0];
        const s2 = this.stepDots.children[1];
        const s3 = this.stepDots.children[2];
        s1?.classList.toggle('is-active', phase === 'idle' || phase === 'moving_right');
        s2?.classList.toggle('is-active', phase === 'wait_up' || phase === 'moving_up');
        s3?.classList.toggle(
          'is-active',
          phase === 'descending' ||
            phase === 'grabbing' ||
            phase === 'lifting' ||
            phase === 'returning' ||
            phase === 'releasing',
        );
      }
    } else if (machine.control === 'lever') {
      const leverLit = !blocked && ((phase === 'idle' && canAfford) || phase === 'aiming');
      const catchLit = !blocked && phase === 'aiming';

      this.leverPad?.classList.toggle('is-lit', leverLit);
      this.leverPad?.classList.toggle('is-dim', !leverLit);
      if (this.btnCatch) {
        this.btnCatch.classList.toggle('is-lit', catchLit);
        this.btnCatch.disabled = !catchLit;
      }
    } else if (machine.control === 'hook') {
      const moveLit = !blocked && ((phase === 'idle' && canAfford) || phase === 'aiming');
      const tapLit = !blocked && phase === 'aiming';
      const ringReady =
        tapLit &&
        machine.ringPhase !== null &&
        Math.abs(machine.ringPhase) <= CONFIG.hook.ringWindow;

      if (this.btnHookLeft) {
        this.btnHookLeft.classList.toggle('is-lit', moveLit);
        this.btnHookLeft.disabled = !moveLit;
      }
      if (this.btnHookRight) {
        this.btnHookRight.classList.toggle('is-lit', moveLit);
        this.btnHookRight.disabled = !moveLit;
      }
      if (this.btnHookTap) {
        this.btnHookTap.classList.toggle('is-lit', tapLit);
        this.btnHookTap.classList.toggle('is-timing-good', ringReady);
        this.btnHookTap.disabled = !tapLit;
        const sub = this.btnHookTap.querySelector('.ctrl-sub');
        if (sub) sub.textContent = ringReady ? 'いま！' : 'ひっかける';
      }
    }
  }

  /** 押している間だけアームが動くボタン（実機と同じ） */
  private makeHoldBtn(
    button: 'right' | 'up',
    colorClass: string,
    arrow: string,
    label: string,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `arcade-btn ${colorClass}`;
    btn.innerHTML = `<span class="ctrl-arrow">${arrow}</span><span class="ctrl-sub">${label}</span>`;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.deps.isBlocked() || btn.disabled || this.heldButton) return;
      this.heldButton = { button, pointerId: e.pointerId, element: btn };
      btn.classList.add('is-pressed');
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.deps.onButtonTapSound();
      this.deps.dispatch({ type: 'button_press', button });
    });
    const release = (e: PointerEvent) => {
      if (this.heldButton?.button === button && this.heldButton.pointerId === e.pointerId) {
        this.releaseHeldButton();
      }
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    return btn;
  }

  private releaseHeldButton(): void {
    const held = this.heldButton;
    if (!held) return;
    this.heldButton = null;
    held.element.classList.remove('is-pressed');
    this.deps.dispatch({ type: 'button_release', button: held.button });
  }

  private buildDeck(control: ControlType): void {
    this.element.replaceChildren();
    this.btnRight = null;
    this.btnUp = null;
    this.stepDots = null;
    this.leverPad = null;
    this.leverKnob = null;
    this.btnCatch = null;
    this.btnHookLeft = null;
    this.btnHookRight = null;
    this.btnHookTap = null;

    if (control === 'button') {
      const dots = document.createElement('div');
      dots.className = 'step-dots';
      dots.innerHTML = `
        <span class="step-dot">1 →</span>
        <span class="step-dot">2 ↑</span>
        <span class="step-dot">3 ぎゅっ</span>
      `;
      this.stepDots = dots;

      const row = document.createElement('div');
      row.className = 'ctrl-row ctrl-row--button';

      const rightBtn = this.makeHoldBtn('right', 'arcade-btn--pink', '→', 'みぎへ');
      const upBtn = this.makeHoldBtn('up', 'arcade-btn--sky', '↑', 'おくへ');

      row.append(rightBtn, upBtn);
      this.element.append(dots, row);
      this.btnRight = rightBtn;
      this.btnUp = upBtn;
      return;
    }

    if (control === 'lever') {
      const row = document.createElement('div');
      row.className = 'ctrl-row ctrl-row--lever';

      const pad = document.createElement('div');
      pad.className = 'lever-pad';
      pad.setAttribute('role', 'slider');
      pad.setAttribute('aria-label', 'うごかすればー');
      pad.innerHTML = `
        <span class="lever-hint lever-hint--up">▲</span>
        <span class="lever-hint lever-hint--down">▼</span>
        <span class="lever-hint lever-hint--left">◀</span>
        <span class="lever-hint lever-hint--right">▶</span>
        <div class="lever-knob"></div>
      `;
      const knob = pad.querySelector<HTMLElement>('.lever-knob')!;

      const applyPointer = (e: PointerEvent) => {
        const rect = pad.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const maxR = Math.max(24, rect.width * 0.36);
        let dx = (e.clientX - cx) / maxR;
        let dy = -(e.clientY - cy) / maxR; // 奥が正
        const len = Math.hypot(dx, dy);
        if (len > 1) {
          dx /= len;
          dy /= len;
        }
        // 小さなデッドゾーンで誤反応を抑える
        if (len < 0.14) {
          dx = 0;
          dy = 0;
        }
        this.updateLeverKnobVisual(dx, dy);
        this.leverIsNonZero = dx !== 0 || dy !== 0;
        this.deps.dispatch({ type: 'lever_move', x: dx, y: dy });
      };

      const endLever = (e: PointerEvent) => {
        if (this.activeLeverPointer !== e.pointerId) return;
        this.activeLeverPointer = null;
        this.leverIsNonZero = false;
        this.updateLeverKnobVisual(0, 0);
        this.deps.dispatch({ type: 'lever_move', x: 0, y: 0 });
      };

      pad.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (this.deps.isBlocked() || pad.classList.contains('is-dim')) return;
        if (this.activeLeverPointer !== null) return;
        this.activeLeverPointer = e.pointerId;
        try {
          pad.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        applyPointer(e);
      });

      pad.addEventListener('pointermove', (e) => {
        if (this.activeLeverPointer !== e.pointerId) return;
        if (this.deps.isBlocked()) {
          this.releaseAllDirectional();
          return;
        }
        applyPointer(e);
      });

      pad.addEventListener('pointerup', endLever);
      pad.addEventListener('pointercancel', endLever);
      pad.addEventListener('lostpointercapture', endLever);

      const catchBtn = document.createElement('button');
      catchBtn.type = 'button';
      catchBtn.className = 'arcade-btn arcade-btn--gold arcade-btn--catch';
      catchBtn.innerHTML = `<span class="ctrl-icon">★</span><span class="ctrl-sub">きゃっち！</span>`;
      catchBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (this.deps.isBlocked() || catchBtn.disabled) return;
        // 倒したまま押された場合でも必ず一度 (0,0) を送ってから降下させる
        this.releaseAllDirectional();
        this.deps.onButtonTapSound();
        this.deps.dispatch({ type: 'catch_press' });
      });

      row.append(pad, catchBtn);
      this.element.append(row);
      this.leverPad = pad;
      this.leverKnob = knob;
      this.btnCatch = catchBtn;
      return;
    }

    // hook 式
    const row = document.createElement('div');
    row.className = 'ctrl-row ctrl-row--hook';

    const makeDirBtn = (dir: -1 | 1, arrow: string, label: string): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'arcade-btn arcade-btn--sky arcade-btn--dir';
      btn.innerHTML = `<span class="ctrl-arrow">${arrow}</span><span class="ctrl-sub">${label}</span>`;

      const stopDir = (e: PointerEvent) => {
        if (this.activeHookPointer !== e.pointerId) return;
        this.activeHookPointer = null;
        this.activeHookDir = 0;
        this.btnHookLeft?.classList.remove('is-pressed');
        this.btnHookRight?.classList.remove('is-pressed');
        this.deps.dispatch({ type: 'hook_move', direction: 0 });
      };

      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (this.deps.isBlocked() || btn.disabled) return;
        if (this.activeHookPointer !== null) return;
        this.activeHookPointer = e.pointerId;
        this.activeHookDir = dir;
        btn.classList.add('is-pressed');
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        this.deps.dispatch({ type: 'hook_move', direction: dir });
      });
      btn.addEventListener('pointerup', stopDir);
      btn.addEventListener('pointercancel', stopDir);
      btn.addEventListener('lostpointercapture', stopDir);
      return btn;
    };

    const leftBtn = makeDirBtn(-1, '◀', 'ひだり');
    const rightBtn = makeDirBtn(1, '▶', 'みぎ');

    const tapBtn = document.createElement('button');
    tapBtn.type = 'button';
    tapBtn.className = 'arcade-btn arcade-btn--pink arcade-btn--hooktap';
    tapBtn.innerHTML = `<span class="ctrl-icon">🎀</span><span class="ctrl-sub">ひっかける</span>`;
    tapBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.deps.isBlocked() || tapBtn.disabled) return;
      this.releaseAllDirectional();
      this.deps.onButtonTapSound();
      this.deps.dispatch({ type: 'hook_tap' });
    });

    row.append(leftBtn, rightBtn, tapBtn);
    this.element.append(row);
    this.btnHookLeft = leftBtn;
    this.btnHookRight = rightBtn;
    this.btnHookTap = tapBtn;
  }

  private updateLeverKnobVisual(nx: number, ny: number): void {
    if (!this.leverKnob) return;
    const tx = (nx * 26).toFixed(1);
    const ty = (-ny * 26).toFixed(1);
    this.leverKnob.style.transform = `translate(${tx}px, ${ty}px)`;
  }
}
