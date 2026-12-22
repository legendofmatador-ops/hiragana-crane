import type { BgmId } from '../core/types';
import { BGM_SCORES, type BgmScore, type BgmSection, type DrumEvent, type NoteEvent } from './bgmData';
import { scheduleDrumHit, scheduleInstrumentNote, type SynthTracker } from './synth';

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.14;
const CROSSFADE_SEC = 0.65;
const START_FADE_SEC = 0.09;
const EPS = 0.0001;

interface IndexedSection {
  readonly totalSteps: number;
  readonly notesByStep: ReadonlyMap<number, readonly NoteEvent[]>;
  readonly drumsByStep: ReadonlyMap<number, readonly DrumEvent[]>;
}

function indexSection(section: BgmSection): IndexedSection {
  const notesByStep = new Map<number, NoteEvent[]>();
  for (const ev of section.notes) {
    const list = notesByStep.get(ev.step);
    if (list) list.push(ev);
    else notesByStep.set(ev.step, [ev]);
  }
  const drumsByStep = new Map<number, DrumEvent[]>();
  for (const ev of section.drums) {
    const list = drumsByStep.get(ev.step);
    if (list) list.push(ev);
    else drumsByStep.set(ev.step, [ev]);
  }
  return { totalSteps: section.totalSteps, notesByStep, drumsByStep };
}

const INDEXED_SCORES = new Map<BgmId, {
  readonly score: BgmScore;
  readonly intro: IndexedSection | null;
  readonly loop: IndexedSection;
}>();

function getIndexedScore(id: BgmId) {
  let cached = INDEXED_SCORES.get(id);
  if (!cached) {
    const score = BGM_SCORES[id];
    cached = {
      score,
      intro: score.intro ? indexSection(score.intro) : null,
      loop: indexSection(score.loop),
    };
    INDEXED_SCORES.set(id, cached);
  }
  return cached;
}

class TrackInstance implements SynthTracker {
  readonly id: BgmId;
  readonly gainNode: GainNode;
  readonly score: BgmScore;
  readonly intro: IndexedSection | null;
  readonly loop: IndexedSection;
  readonly stepDurationSec: number;

  inIntro: boolean;
  currentStep = 0;
  nextStepTime = 0;
  fadingOut = false;
  disposed = false;

  private readonly activeSources = new Set<AudioScheduledSourceNode>();
  private cleanupTimer: number | null = null;

  constructor(ctx: AudioContext, dest: AudioNode, id: BgmId) {
    this.id = id;
    const indexed = getIndexedScore(id);
    this.score = indexed.score;
    this.intro = indexed.intro;
    this.loop = indexed.loop;
    this.inIntro = indexed.intro !== null;
    this.stepDurationSec = 60 / (indexed.score.bpm * indexed.score.stepsPerBeat);

    this.gainNode = ctx.createGain();
    this.gainNode.gain.setValueAtTime(EPS, ctx.currentTime);
    this.gainNode.connect(dest);
  }

  track(node: AudioScheduledSourceNode): void {
    if (this.disposed) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // already stopped
      }
      return;
    }
    this.activeSources.add(node);
    node.onended = () => {
      this.activeSources.delete(node);
    };
  }

  startFadeIn(ctx: AudioContext, fadeSec: number): void {
    const now = ctx.currentTime;
    this.nextStepTime = now + 0.03;
    this.gainNode.gain.cancelScheduledValues(now);
    this.gainNode.gain.setValueAtTime(EPS, now);
    this.gainNode.gain.linearRampToValueAtTime(1.0, now + fadeSec);
  }

  scheduleAhead(ctx: AudioContext, noiseBuffer: AudioBuffer): void {
    if (this.fadingOut || this.disposed) return;
    const horizon = ctx.currentTime + SCHEDULE_AHEAD_SEC;

    // 時間が大きく飛んだ場合（バックグラウンド復帰など）はまとめて鳴らさず現在時刻へ合わせる
    if (this.nextStepTime < ctx.currentTime - 0.25) {
      this.nextStepTime = ctx.currentTime + 0.04;
    }

    // 時計が巻き戻った場合（出力先の切り替えなど）、追いつくまで無音になるのを防ぐ
    if (this.nextStepTime > horizon + 1) this.nextStepTime = ctx.currentTime + 0.04;

    let safety = 0;
    while (this.nextStepTime < horizon && safety < 32) {
      safety++;
      const section = this.inIntro && this.intro ? this.intro : this.loop;
      const notes = section.notesByStep.get(this.currentStep);
      if (notes) {
        for (const ev of notes) {
          scheduleInstrumentNote(
            ctx,
            this.gainNode,
            ev.instrument,
            ev.midi,
            this.nextStepTime,
            ev.durSteps * this.stepDurationSec,
            ev.velocity ?? 0.8,
            noiseBuffer,
            this,
          );
        }
      }

      const drums = section.drumsByStep.get(this.currentStep);
      if (drums) {
        for (const ev of drums) {
          scheduleDrumHit(
            ctx,
            this.gainNode,
            ev.drum,
            this.nextStepTime,
            ev.velocity ?? 0.6,
            noiseBuffer,
            this,
          );
        }
      }

      this.nextStepTime += this.stepDurationSec;
      this.currentStep += 1;
      if (this.currentStep >= section.totalSteps) {
        this.currentStep = 0;
        if (this.inIntro) this.inIntro = false;
      }
    }
  }

  /** フェードアウトしながら終了し、完了後に全発振器を確実に停止する */
  fadeOutAndDispose(ctx: AudioContext, fadeSec: number, onDisposed: () => void): void {
    if (this.disposed) return;
    this.fadingOut = true;

    const now = ctx.currentTime;
    const currentVal = Math.max(EPS, this.gainNode.gain.value);
    this.gainNode.gain.cancelScheduledValues(now);
    this.gainNode.gain.setValueAtTime(currentVal, now);
    this.gainNode.gain.linearRampToValueAtTime(EPS, now + fadeSec);

    if (this.cleanupTimer !== null) {
      window.clearTimeout(this.cleanupTimer);
    }
    this.cleanupTimer = window.setTimeout(() => {
      this.cleanupTimer = null;
      this.disposeNow();
      onDisposed();
    }, Math.ceil(fadeSec * 1000) + 60);
  }

  /** 即座に全発振器とノードを止めて解放する */
  disposeNow(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.fadingOut = true;
    if (this.cleanupTimer !== null) {
      window.clearTimeout(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    for (const node of this.activeSources) {
      try {
        node.stop();
      } catch {
        // ignore
      }
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    try {
      this.gainNode.disconnect();
    } catch {
      // ignore
    }
  }
}

/**
 * BGM のシームレスループ・クロスフェード・多重再生防止・中断復帰を管理するクラス。
 */
export class BgmPlayer {
  private current: TrackInstance | null = null;
  private readonly dying = new Set<TrackInstance>();
  private desiredId: BgmId | null = null;
  private timerId: number | null = null;
  private isSuspended = false;

  private readonly getContext: () => AudioContext | null;
  private readonly getBgmBus: () => AudioNode | null;
  private readonly getNoiseBuffer: () => AudioBuffer | null;

  constructor(deps: {
    getContext: () => AudioContext | null;
    getBgmBus: () => AudioNode | null;
    getNoiseBuffer: () => AudioBuffer | null;
  }) {
    this.getContext = deps.getContext;
    this.getBgmBus = deps.getBgmBus;
    this.getNoiseBuffer = deps.getNoiseBuffer;
  }

  play(id: BgmId): void {
    // すでに同じ曲がアクティブ（またはアンロック待ち）ならそのまま続行
    if (this.desiredId === id && (this.current?.id === id || this.current === null)) {
      if (this.current && !this.isSuspended) {
        this.ensureScheduler();
        return;
      }
      if (!this.current) {
        this.tryStartDesired();
      }
      return;
    }

    this.desiredId = id;
    this.tryStartDesired();
  }

  stop(fadeSec = 0.35): void {
    this.desiredId = null;
    this.stopScheduler();
    const ctx = this.getContext();
    if (this.current) {
      const old = this.current;
      this.current = null;
      if (ctx && ctx.state === 'running' && fadeSec > 0) {
        this.dying.add(old);
        old.fadeOutAndDispose(ctx, fadeSec, () => this.dying.delete(old));
      } else {
        old.disposeNow();
      }
    }
  }

  /** アンロック直後に待機中の BGM を鳴らし始める */
  onUnlocked(): void {
    if (this.isSuspended) return;
    if (this.desiredId && (!this.current || this.current.id !== this.desiredId)) {
      this.tryStartDesired();
    } else if (this.current) {
      // タップのたびに呼ばれる。予約時刻に触ると拍がずれるので、時計の停止だけを防ぐ
      this.ensureScheduler();
    }
  }

  onSuspend(): void {
    this.isSuspended = true;
    this.stopScheduler();
    // 止まっていた間の音が復帰時にまとめて鳴らないよう、現在鳴っているノードを確実に止める
    for (const track of this.dying) {
      track.disposeNow();
    }
    this.dying.clear();
    if (this.current) {
      this.current.disposeNow();
      this.current = null;
    }
  }

  onResume(): void {
    this.isSuspended = false;
    if (this.desiredId) {
      this.tryStartDesired();
    }
  }

  private tryStartDesired(): void {
    if (this.isSuspended || !this.desiredId) return;
    const ctx = this.getContext();
    const bus = this.getBgmBus();
    if (!ctx || !bus || ctx.state !== 'running') return;

    // すでに同じ曲が鳴っていれば続行
    if (this.current && this.current.id === this.desiredId && !this.current.disposed) {
      this.ensureScheduler();
      return;
    }

    // 素早く何度も切り替えられたときに古いフェードアウト中の曲を残さない
    if (this.dying.size > 0) {
      for (const oldDying of this.dying) {
        oldDying.disposeNow();
      }
      this.dying.clear();
    }

    const hadPrevious = this.current !== null && !this.current.disposed;
    if (this.current) {
      const prev = this.current;
      this.current = null;
      this.dying.add(prev);
      prev.fadeOutAndDispose(ctx, CROSSFADE_SEC, () => {
        this.dying.delete(prev);
      });
    }

    const next = new TrackInstance(ctx, bus, this.desiredId);
    next.startFadeIn(ctx, hadPrevious ? CROSSFADE_SEC : START_FADE_SEC);
    this.current = next;
    this.tickSchedule();
    this.ensureScheduler();
  }

  private ensureScheduler(): void {
    if (this.timerId !== null) return;
    this.timerId = window.setInterval(() => this.tickSchedule(), LOOKAHEAD_MS);
  }

  private stopScheduler(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private tickSchedule(): void {
    if (this.isSuspended || !this.current) return;
    const ctx = this.getContext();
    const noise = this.getNoiseBuffer();
    if (!ctx || !noise || ctx.state !== 'running') return;
    this.current.scheduleAhead(ctx, noise);
  }
}
