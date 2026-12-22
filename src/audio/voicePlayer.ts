import type { KanaId, VoiceRequest } from '../core/types';
import { KANA } from '../data/kana';
import { KANA_WORDS, VOICE_LINES } from '../data/voice';

const KANA_SPEECH_MAP: ReadonlyMap<KanaId, string> = new Map(
  KANA.map((k) => [k.id, k.speech]),
);

/** 部分と部分の間。続けて言うと1文字の音が埋もれる */
const PART_GAP_MS = 320;
/** この時間たっても話し始めなければ、声の出ない環境とみなす */
const START_LIMIT_MS = 2500;
/** cancel() の直後に話すと、iPhone では無視されることがあるので間を置く */
const AFTER_CANCEL_MS = 260;

/** 「アー」…「ア」…「あひるの、ア」。間をあけて1つずつ言う */
function kanaParts(id: KanaId): string[] {
  const sound = KANA_SPEECH_MAP.get(id);
  const word = KANA_WORDS[id];
  if (!sound) return [];
  return [`${sound}ー`, sound, ...(word ? [`${word}の、${sound}`] : [])];
}

/**
 * Web Speech API によるひらがな・せりふの読み上げ。
 * - 高めピッチの ja-JP 音声を選択
 * - 文字の声は、次の声が来ても止めない（止めるのは本人の操作・消音・ページが隠れたときだけ）
 * - cancel() 直後の詰まりや onend 未発火に備えたトークン＋ウォッチドッグガード付き
 */
export class VoicePlayer {
  private muted = false;
  private suspended = false;
  private unlocked = false;
  private speechToken = 0;
  private isSpeaking = false;
  private pendingTimer: number | null = null;
  private watchdogTimer: number | null = null;
  /** 文字の声の途中に来た声。言い終わったら文字→せりふの順に話す（それぞれ最後の1つだけ） */
  private waitingKana: VoiceRequest | null = null;
  private waitingLine: VoiceRequest | null = null;
  private readingKana = false;
  /** 話している間は参照を持ち続ける。手放すと、終わりの通知が来なくなるブラウザがある */
  private current: SpeechSynthesisUtterance | null = null;
  private jaVoices: SpeechSynthesisVoice[] = [];
  private hasVoiceList = false;
  /** 鳴り終わっていない無音の発話 */
  private dummy: SpeechSynthesisUtterance | null = null;
  private readonly onSpeakingChange: (speaking: boolean, isKana: boolean) => void;

  /** 話し始める前に、ほかの音が止まるのを待つ時間 */
  private readonly quietMs: number;

  constructor(onSpeakingChange: (speaking: boolean, isKana: boolean) => void, quietMs = 0) {
    this.onSpeakingChange = onSpeakingChange;
    this.quietMs = quietMs;
    this.initVoiceList();
  }

  private getSynth(): SpeechSynthesis | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    try {
      return window.speechSynthesis;
    } catch {
      return null;
    }
  }

  private initVoiceList(): void {
    this.refreshVoices();
    try {
      this.getSynth()?.addEventListener?.('voiceschanged', () => this.refreshVoices());
    } catch {
      // Safari の一部環境向けフォールバック
    }
  }

  /** 端末の中だけで動く日本語の声を、自然なものから順に並べる。文を外部へ送る声は使わない */
  private refreshVoices(): void {
    try {
      const voices = this.getSynth()?.getVoices() ?? [];
      this.hasVoiceList = voices.length > 0;
      const isNatural = (v: SpeechSynthesisVoice) => /kyoko|haruka|nanami|o-ren/i.test(v.name);
      this.jaVoices = voices
        .filter((v) => v.localService && v.lang.toLowerCase().startsWith('ja'))
        .sort((x, y) => Number(isNatural(y)) - Number(isNatural(x)));
    } catch {
      this.jaVoices = [];
    }
  }

  /**
   * 使う声。undefined なら話さない。
   * null は「端末の標準の声に任せる」。一覧が空のことがある Safari だけに許す（標準の声は端末内で動く）。
   */
  private chooseVoice(isRetry: boolean): SpeechSynthesisVoice | null | undefined {
    if (!this.jaVoices.length) this.refreshVoices();
    const voice = (isRetry ? this.jaVoices[1] : undefined) ?? this.jaVoices[0];
    if (voice) return voice;
    const agent = navigator.userAgent;
    const isSafari = /iP(hone|ad|od)|Macintosh/.test(agent) && !/Chrome|Firefox/.test(agent);
    return isSafari && !this.hasVoiceList ? null : undefined;
  }

  /** タップ処理内で同期呼び出しする（iOS Safari 向けの無音発話アンロック）。声が出たと分かるまで、タップのたびに試す */
  unlock(): void {
    if (this.unlocked || this.muted || this.suspended || this.isSpeaking || this.readingKana) return;
    const synth = this.getSynth();
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
    try {
      if (synth.speaking || synth.pending) return;
      const voice = this.chooseVoice(false);
      if (voice === undefined) return;
      const dummy = new SpeechSynthesisUtterance(' ');
      dummy.lang = 'ja-JP';
      dummy.volume = 0;
      dummy.rate = 2;
      if (voice) dummy.voice = voice;
      dummy.onstart = () => {
        this.unlocked = true;
      };
      dummy.onend = dummy.onerror = () => {
        if (this.dummy === dummy) this.dummy = null;
      };
      this.dummy = dummy;
      synth.speak(dummy);
    } catch {
      this.dummy = null;
    }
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
    if (this.muted || this.suspended) return;
    const synth = this.getSynth();
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;

    if (this.readingKana && !(request.kind === 'kana' && request.interrupt)) {
      if (request.kind === 'kana') this.waitingKana = request;
      else this.waitingLine = request;
      return;
    }

    const isKana = request.kind === 'kana';
    const parts = isKana ? kanaParts(request.id) : [VOICE_LINES[request.id]].filter(Boolean);
    if (!parts.length) return;

    // ここで止まるのは、せりふと、interrupt で切り替えられた文字だけ
    this.waitingKana = null;
    const token = ++this.speechToken;
    this.clearTimers();
    // 無音の発話だけなら止めず、タップの中でそのまま続けて話す。
    // ただし iPhone では、無音の発話も Web Audio と重なって固まるので止める
    const wasBusy = this.isSpeaking || ((!this.dummy || this.quietMs > 0) && (synth.speaking || synth.pending));
    try {
      if (synth.paused) synth.resume();
      if (wasBusy) synth.cancel();
    } catch {
      // cancel 失敗でも次へ進む
    }
    if (wasBusy) this.dummy = null;
    // ほかの音を止める端末では、続けて話すときに一瞬だけ再開させない
    if (!this.quietMs) this.setSpeakingState(false, false);
    this.readingKana = isKana;

    const wait = Math.max(request.delayMs ?? 0, wasBusy && !this.quietMs ? AFTER_CANCEL_MS : 0);
    const say = () => this.sayPart(synth, parts, 0, isKana, token);
    const start = () => {
      if (!this.quietMs) return say();
      // 先にほかの音を止めてもらい、静かになってから話す
      this.setSpeakingState(true, isKana);
      this.pendingTimer = window.setTimeout(say, this.quietMs);
    };
    if (wait > 0) this.pendingTimer = window.setTimeout(start, wait);
    else start();
  }

  private sayPart(synth: SpeechSynthesis, parts: readonly string[], index: number, isKana: boolean, token: number, isRetry = false): void {
    this.pendingTimer = null;
    if (token !== this.speechToken) return;
    const text = parts[index];
    if (text === undefined) {
      this.finishSpeech();
      return;
    }
    const voice = this.chooseVoice(isRetry);
    if (voice === undefined) {
      this.finishSpeech();
      return;
    }
    let isDone = false;
    let hasStarted = false;
    /** 話し始められなかった。1度だけ言い直し、それでもだめなら声の出ない環境としてあきらめる */
    const retry = () => {
      if (isDone || token !== this.speechToken) return;
      isDone = true;
      this.clearWatchdog();
      this.dummy = null;
      try {
        synth.cancel();
      } catch {
        // ignore
      }
      if (isRetry) this.finishSpeech();
      else {
        this.pendingTimer = window.setTimeout(
          () => this.sayPart(synth, parts, index, isKana, token, true),
          AFTER_CANCEL_MS,
        );
      }
    };
    const next = () => {
      if (isDone || token !== this.speechToken) return;
      isDone = true;
      this.clearWatchdog();
      if (index + 1 >= parts.length) this.finishSpeech();
      else {
        this.pendingTimer = window.setTimeout(
          () => this.sayPart(synth, parts, index + 1, isKana, token),
          PART_GAP_MS,
        );
      }
    };
    try {
      if (synth.paused) synth.resume();
      const utt = new SpeechSynthesisUtterance(text);
      this.current = utt;
      utt.lang = 'ja-JP';
      if (voice) utt.voice = voice;
      // 文字は、高すぎると子音が聞き取りにくいので、自然な高さでゆっくり
      utt.pitch = isKana ? 1.12 : 1.25;
      utt.rate = isKana ? 0.75 : 0.95;
      utt.volume = 1;
      utt.onstart = () => {
        if (this.current !== utt || isDone || token !== this.speechToken) return;
        hasStarted = true;
        this.unlocked = true;
        // 話し始めたら十分に待つ。onend が来ない端末でだけ、この時間で次へ進む
        this.clearWatchdog();
        this.watchdogTimer = window.setTimeout(next, 2500 + text.length * 500);
      };
      utt.onend = next;
      utt.onerror = () => (hasStarted ? next() : retry());
      this.setSpeakingState(true, isKana);
      this.watchdogTimer = window.setTimeout(retry, START_LIMIT_MS);
      synth.speak(utt);
    } catch {
      this.finishSpeech();
    }
  }

  /** 言い終わった後。待っていた声があれば続ける */
  private finishSpeech(): void {
    this.speechToken++;
    this.clearTimers();
    this.current = null;
    this.readingKana = false;
    const next = this.waitingKana ?? this.waitingLine;
    if (!next || !this.quietMs) this.setSpeakingState(false, false);
    if (this.waitingKana) this.waitingKana = null;
    else this.waitingLine = null;
    if (next) this.speak(next);
  }

  stop(): void {
    this.waitingKana = null;
    this.waitingLine = null;
    this.readingKana = false;
    this.speechToken++;
    this.clearTimers();
    this.setSpeakingState(false, false);
    this.current = null;
    const synth = this.getSynth();
    if (!synth) return;
    try {
      synth.cancel();
    } catch {
      // ignore
    }
  }

  private setSpeakingState(speaking: boolean, isKana: boolean): void {
    if (this.isSpeaking === speaking) return;
    this.isSpeaking = speaking;
    this.onSpeakingChange(speaking, isKana);
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer !== null) {
      window.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  private clearTimers(): void {
    if (this.pendingTimer !== null) {
      window.clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    this.clearWatchdog();
  }
}
