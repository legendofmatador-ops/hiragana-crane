import type { SeId } from '../core/types';
import { midiToFreq, scheduleInstrumentNote, type SynthTracker } from './synth';

const EPS = 0.0001;
const MAX_ACTIVE_SE = 8;

/** 同じ SE の連打による音割れ・重なりを防ぐ最小間隔(ms) */
const MIN_RETRIGGER_MS: Readonly<Partial<Record<SeId, number>>> = {
  tap: 45,
  arm_move: 90,
  arm_stop: 70,
  confetti: 70,
  grab: 80,
};

/**
 * 全 SeId をオルゴール・マリンバ・トイピアノ・もこもこベル系の音色で鳴らす。
 * 同時発音数と連打間隔を制限して音割れを防ぐ。
 */
export class SePlayer {
  private readonly lastPlayed = new Map<SeId, number>();
  private readonly activeSources = new Set<AudioScheduledSourceNode>();

  private readonly tracker: SynthTracker = {
    track: (node) => {
      this.activeSources.add(node);
      node.onended = () => {
        this.activeSources.delete(node);
      };
    },
  };

  play(
    ctx: AudioContext,
    dest: AudioNode,
    noiseBuffer: AudioBuffer,
    id: SeId,
  ): void {
    if (ctx.state !== 'running') return;

    const nowMs = performance.now();
    const minGap = MIN_RETRIGGER_MS[id] ?? 35;
    const prev = this.lastPlayed.get(id) ?? -Infinity;
    if (nowMs - prev < minGap) return;
    this.lastPlayed.set(id, nowMs);

    // 同時発音数が多すぎる場合は古い SE を静かに抑える
    if (this.activeSources.size >= MAX_ACTIVE_SE * 3) {
      let trimmed = 0;
      for (const s of this.activeSources) {
        try {
          s.stop();
        } catch {
          // ignore
        }
        this.activeSources.delete(s);
        if (++trimmed >= 6) break;
      }
    }

    const t = ctx.currentTime + 0.004;

    switch (id) {
      case 'tap': {
        // ぽんっ（かわいいマリンバポップ）
        scheduleInstrumentNote(ctx, dest, 'marimba', 76, t, 0.09, 0.72, noiseBuffer, this.tracker);
        scheduleInstrumentNote(ctx, dest, 'musicBox', 83, t + 0.02, 0.1, 0.45, noiseBuffer, this.tracker);
        break;
      }

      case 'coin': {
        // きらりん♪（コイン投入の2音チャイム）
        scheduleInstrumentNote(ctx, dest, 'musicBox', 83, t, 0.16, 0.8, noiseBuffer, this.tracker);
        scheduleInstrumentNote(ctx, dest, 'mokoBell', 88, t + 0.075, 0.32, 0.85, noiseBuffer, this.tracker);
        break;
      }

      case 'refill': {
        // おかわり！わくわく上昇アルペジオ
        const notes = [72, 76, 79, 84, 88];
        notes.forEach((midi, i) => {
          scheduleInstrumentNote(
            ctx,
            dest,
            i < 3 ? 'toyPiano' : 'mokoBell',
            midi,
            t + i * 0.065,
            0.24,
            0.82,
            noiseBuffer,
            this.tracker,
          );
        });
        break;
      }

      case 'arm_move': {
        // やさしいクレーン移動のころころ音
        scheduleInstrumentNote(ctx, dest, 'marimba', 69, t, 0.08, 0.55, noiseBuffer, this.tracker);
        scheduleInstrumentNote(ctx, dest, 'marimba', 74, t + 0.045, 0.09, 0.52, noiseBuffer, this.tracker);
        break;
      }

      case 'arm_stop': {
        // ぴたっ（柔らかいクッションストップ音）
        scheduleInstrumentNote(ctx, dest, 'marimba', 67, t, 0.1, 0.65, noiseBuffer, this.tracker);
        scheduleInstrumentNote(ctx, dest, 'softBass', 55, t, 0.09, 0.55, noiseBuffer, this.tracker);
        break;
      }

      case 'arm_down': {
        // しゅーっ（やわらかいサイン波の降下グライド＋ベル）
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(midiToFreq(79), t);
        osc.frequency.exponentialRampToValueAtTime(midiToFreq(67), t + 0.28);
        env.gain.setValueAtTime(EPS, t);
        env.gain.linearRampToValueAtTime(0.16, t + 0.02);
        env.gain.exponentialRampToValueAtTime(EPS, t + 0.3);
        osc.connect(env);
        env.connect(dest);
        osc.start(t);
        osc.stop(t + 0.32);
        this.tracker.track(osc);
        scheduleInstrumentNote(ctx, dest, 'musicBox', 76, t, 0.14, 0.45, noiseBuffer, this.tracker);
        break;
      }

      case 'grab': {
        // ぎゅっ（もちもちつかむ音）
        scheduleInstrumentNote(ctx, dest, 'marimba', 72, t, 0.1, 0.72, noiseBuffer, this.tracker);
        scheduleInstrumentNote(ctx, dest, 'toyPiano', 79, t + 0.06, 0.15, 0.72, noiseBuffer, this.tracker);
        break;
      }

      case 'slip': {
        // ぽよん…（痛くないコミカルなすべり落ち）
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(midiToFreq(74), t);
        osc.frequency.exponentialRampToValueAtTime(midiToFreq(62), t + 0.22);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1400, t);
        env.gain.setValueAtTime(EPS, t);
        env.gain.linearRampToValueAtTime(0.18, t + 0.015);
        env.gain.exponentialRampToValueAtTime(EPS, t + 0.25);
        osc.connect(lp);
        lp.connect(env);
        env.connect(dest);
        osc.start(t);
        osc.stop(t + 0.27);
        this.tracker.track(osc);
        break;
      }

      case 'get': {
        // やったぁ！きらきら4音和音チャイム
        const notes = [72, 76, 79, 84];
        notes.forEach((midi, i) => {
          scheduleInstrumentNote(ctx, dest, 'toyPiano', midi, t + i * 0.06, 0.28, 0.85, noiseBuffer, this.tracker);
        });
        scheduleInstrumentNote(ctx, dest, 'mokoBell', 88, t + 0.22, 0.45, 0.78, noiseBuffer, this.tracker);
        scheduleInstrumentNote(ctx, dest, 'musicBox', 96, t + 0.26, 0.4, 0.55, noiseBuffer, this.tracker);
        break;
      }

      case 'miss': {
        // おしい！やさしく短い2音マリンバ（責めない音）
        scheduleInstrumentNote(ctx, dest, 'marimba', 71, t, 0.18, 0.65, noiseBuffer, this.tracker);
        scheduleInstrumentNote(ctx, dest, 'marimba', 67, t + 0.13, 0.24, 0.58, noiseBuffer, this.tracker);
        break;
      }

      case 'reach': {
        // あと1かい！わくわく上昇ベル
        const notes = [76, 79, 83, 88];
        notes.forEach((midi, i) => {
          scheduleInstrumentNote(ctx, dest, 'mokoBell', midi, t + i * 0.07, 0.3, 0.78, noiseBuffer, this.tracker);
        });
        break;
      }

      case 'fever_start': {
        // フィーバー突入！虹色グリッサンド＋キラキラ和音
        const scale = [72, 74, 76, 79, 81, 84, 86, 88, 91];
        scale.forEach((midi, i) => {
          scheduleInstrumentNote(
            ctx,
            dest,
            i % 2 === 0 ? 'musicBox' : 'mokoBell',
            midi,
            t + i * 0.042,
            0.35,
            0.72,
            noiseBuffer,
            this.tracker,
          );
        });
        for (const chordMidi of [72, 76, 79, 84]) {
          scheduleInstrumentNote(ctx, dest, 'toyPiano', chordMidi, t + 0.36, 0.55, 0.65, noiseBuffer, this.tracker);
        }
        break;
      }

      case 'fever_end': {
        // フィーバーおしまい！にこにこ終止チャイム
        const seq = [84, 83, 79, 84];
        seq.forEach((midi, i) => {
          scheduleInstrumentNote(
            ctx,
            dest,
            'mokoBell',
            midi,
            t + i * 0.095,
            i === 3 ? 0.55 : 0.22,
            0.8,
            noiseBuffer,
            this.tracker,
          );
        });
        break;
      }

      case 'row_complete': {
        // 1行そろった！67お祝いファンファーレ
        const fanfare: readonly [number, number, number][] = [
          [0, 72, 0.14],
          [0.09, 76, 0.14],
          [0.18, 79, 0.16],
          [0.3, 84, 0.26],
          [0.44, 83, 0.16],
          [0.56, 88, 0.55],
        ];
        for (const [off, midi, dur] of fanfare) {
          scheduleInstrumentNote(ctx, dest, 'toyPiano', midi, t + off, dur, 0.84, noiseBuffer, this.tracker);
          scheduleInstrumentNote(ctx, dest, 'mokoBell', midi + 12, t + off + 0.01, dur * 1.1, 0.45, noiseBuffer, this.tracker);
        }
        break;
      }

      case 'boss_unlock': {
        // わ行の封印解除！ふしぎなキラキラ → 明るい解放和音
        const sparkle = [74, 77, 81, 83, 86];
        sparkle.forEach((midi, i) => {
          scheduleInstrumentNote(ctx, dest, 'musicBox', midi, t + i * 0.085, 0.32, 0.78, noiseBuffer, this.tracker);
        });
        for (const chordMidi of [74, 78, 81, 86]) {
          scheduleInstrumentNote(ctx, dest, 'mokoBell', chordMidi, t + 0.46, 0.65, 0.72, noiseBuffer, this.tracker);
        }
        break;
      }

      case 'confetti': {
        // ぱちぱち紙吹雪のキラキラ粒
        const notes = [88, 91, 95, 96, 93];
        notes.forEach((midi, i) => {
          scheduleInstrumentNote(ctx, dest, 'musicBox', midi, t + i * 0.048, 0.22, 0.58, noiseBuffer, this.tracker);
        });
        break;
      }
    }
  }

  stopAll(): void {
    for (const s of this.activeSources) {
      try {
        s.stop();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
  }
}
