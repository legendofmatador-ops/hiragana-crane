import type { KanaId, VoiceRequest } from '../core/types';
import { KANA } from '../data/kana';

/** scripts/make-voice.mjs で作った声。ゲームに同梱し、外部へは取りに行かない */
const FILES = import.meta.glob<string>('./clips/*.m4a', { eager: true, import: 'default', query: '?url' });
const ROMAJI: ReadonlyMap<KanaId, string> = new Map(KANA.map((k) => [k.id, k.romaji]));

/** 展開した音は1つ約0.6MBになるので、最近使った分だけ持つ */
const MAX_DECODED = 12;
const PRELOAD_LANES = 4;
/** 音の終わりの通知が来なくても、ここまでで先へ進む */
const END_MARGIN_MS = 800;
const RESUME_LIMIT_MS = 500;
const FADE_SEC = 0.03;

const nameOf = (request: VoiceRequest): string =>
  request.kind === 'kana' ? (ROMAJI.get(request.id) ?? '') : `line-${request.id}`;

interface VoicePlayerDeps {
  readonly getContext: () => AudioContext | null;
  readonly getVoiceBus: () => GainNode | null;
  readonly onSpeakingChange: (speaking: boolean, isKana: boolean) => void;
}

/**
 * 文字とせりふの声。BGM と同じ Web Audio で鳴らすので、iPhone の消音モードでも聞こえ、BGM も止まらない。
 * 文字の声は、次の声が来ても止めない（止めるのは本人の操作・消音・ページが隠れたときだけ）。
 */
export class VoicePlayer {
  private readonly deps: VoicePlayerDeps;
  private readonly files = new Map<string, Promise<ArrayBuffer>>();
  private readonly decoded = new Map<string, AudioBuffer>();
  private muted = false;
  private suspended = false;
  /** 新しい声を始めるか止めるたびに増やす。古い声の続きを無効にする */
  private token = 0;
  private timer: number | null = null;
  private playing: { readonly source: AudioBufferSourceNode; readonly gain: GainNode } | null = null;
  private readingKana = false;
  /** 文字の声の途中に来た声。言い終わったら文字→せりふの順に話す（それぞれ最後の1つだけ） */
  private waitingKana: VoiceRequest | null = null;
  private waitingLine: VoiceRequest | null = null;

  constructor(deps: VoicePlayerDeps) {
    this.deps = deps;
  }

  /** 押したらすぐ鳴るよう、全部の声を先に読み込んでおく */
  preload(): void {
    const names = [...KANA.map((k) => k.romaji), ...Object.keys(FILES).map((path) => path.slice('./clips/'.length, -'.m4a'.length))];
    const queue = [...new Set(names)];
    const lane = async (): Promise<void> => {
      for (let name = queue.shift(); name; name = queue.shift()) await this.load(name).catch(() => {});
    };
    for (let i = 0; i < PRELOAD_LANES; i++) void lane();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stop();
  }

  setSuspended(suspended: boolean): void {
    this.suspended = suspended;
    if (suspended) this.stop();
  }

  isReadingKana(): boolean {
    return this.readingKana;
  }

  speak(request: VoiceRequest): void {
    if (this.muted || this.suspended || !this.deps.getContext()) return;
    const isKana = request.kind === 'kana';
    if (this.readingKana && !(isKana && request.interrupt)) {
      if (isKana) this.waitingKana = request;
      else this.waitingLine = request;
      return;
    }
    // ここで止まるのは、せりふと、interrupt で切り替えられた文字だけ
    this.silence();
    this.waitingKana = null;
    this.readingKana = isKana;
    const token = ++this.token;
    const buffer = this.decode(nameOf(request)).catch(() => null);
    const start = () => void this.play(buffer, isKana, token);
    const delayMs = request.delayMs ?? 0;
    if (delayMs > 0) this.timer = window.setTimeout(start, delayMs);
    else start();
  }

  stop(): void {
    this.token++;
    this.silence();
    this.waitingKana = null;
    this.waitingLine = null;
    this.readingKana = false;
    this.deps.onSpeakingChange(false, false);
  }

  private async play(loading: Promise<AudioBuffer | null>, isKana: boolean, token: number): Promise<void> {
    const buffer = await loading;
    if (token !== this.token) return;
    const ctx = this.deps.getContext();
    if (ctx && ctx.state !== 'running') {
      const limit = new Promise<void>((resolve) => window.setTimeout(resolve, RESUME_LIMIT_MS));
      await Promise.race([ctx.resume().catch(() => {}), limit]);
      if (token !== this.token) return;
    }
    const bus = this.deps.getVoiceBus();
    if (!buffer || !ctx || !bus || ctx.state !== 'running') {
      this.finish(token);
      return;
    }
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.connect(gain);
    gain.connect(bus);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      this.finish(token);
    };
    this.playing = { source, gain };
    this.deps.onSpeakingChange(true, isKana);
    this.timer = window.setTimeout(() => this.finish(token), buffer.duration * 1000 + END_MARGIN_MS);
    source.start();
  }

  /** 言い終わった後。待っていた声があれば続ける */
  private finish(token: number): void {
    if (token !== this.token) return;
    this.token++;
    this.silence();
    this.readingKana = false;
    const next = this.waitingKana ?? this.waitingLine;
    if (this.waitingKana) this.waitingKana = null;
    else this.waitingLine = null;
    this.deps.onSpeakingChange(false, false);
    if (next) this.speak(next);
  }

  /** 鳴っている声を、プツッと鳴らないように短く下げて止める */
  private silence(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    const { playing } = this;
    this.playing = null;
    if (!playing) return;
    try {
      const now = playing.gain.context.currentTime;
      playing.gain.gain.setValueAtTime(1, now);
      playing.gain.gain.linearRampToValueAtTime(0, now + FADE_SEC);
      playing.source.stop(now + FADE_SEC);
    } catch {
      // もう終わっている
    }
  }

  private load(name: string): Promise<ArrayBuffer> {
    const known = this.files.get(name);
    if (known) return known;
    const url = FILES[`./clips/${name}.m4a`];
    const file = url
      ? fetch(url).then((response) => {
          if (!response.ok) throw new Error(`声を読み込めません: ${name}`);
          return response.arrayBuffer();
        })
      : Promise.reject(new Error(`声がありません: ${name}`));
    this.files.set(name, file);
    // 通信の失敗は覚えておかず、次に使うときにもう一度取りに行く
    file.catch(() => this.files.delete(name));
    return file;
  }

  private async decode(name: string): Promise<AudioBuffer> {
    const known = this.decoded.get(name);
    if (known) {
      this.decoded.delete(name);
      this.decoded.set(name, known);
      return known;
    }
    const file = await this.load(name);
    const ctx = this.deps.getContext();
    if (!ctx) throw new Error('音の土台がありません');
    // decodeAudioData は渡したデータを空にするので、写しを渡す
    const buffer = await ctx.decodeAudioData(file.slice(0));
    this.decoded.set(name, buffer);
    for (const old of this.decoded.keys()) {
      if (this.decoded.size <= MAX_DECODED) break;
      this.decoded.delete(old);
    }
    return buffer;
  }
}
