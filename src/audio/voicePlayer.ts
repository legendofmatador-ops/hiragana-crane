import type { KanaId, VoiceRequest } from '../core/types';
import { KANA } from '../data/kana';
import { KANA_WORDS, VOICE_LINES } from '../data/voice';

const KANA_SPEECH_MAP: ReadonlyMap<KanaId, string> = new Map(
  KANA.map((k) => [k.id, k.speech]),
);

/** 部分と部分の間。続けて言うと1文字の音が埋もれる */
const PART_GAP_MS = 320;
/** この時間たっても話し始めなければ、声の出ない環境とみなす */
const START_LIMIT_MS = 2000;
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
  private jaVoice: SpeechSynthesisVoice | null = null;
  private readonly onSpeakingChange: (speaking: boolean, isKana: boolean) => void;

  constructor(onSpeakingChange: (speaking: boolean, isKana: boolean) => void) {
    this.onSpeakingChange = onSpeakingChange;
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
    const synth = this.getSynth();
    if (!synth) return;
    const pickVoice = () => {
      try {
        const voices = synth.getVoices();
        if (!voices.length) return;
        const jaVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('ja'));
        // Kyoko / O-Ren / Google 日本語 など自然な日本語音声を優先
        this.jaVoice =
          jaVoices.find((v) => /kyoko|haruka|nanami|o-ren|google/i.test(v.name)) ??
          jaVoices[0] ??
          null;
      } catch {
        this.jaVoice = null;
      }
    };
    pickVoice();
    try {
      synth.addEventListener?.('voiceschanged', pickVoice);
    } catch {
      // Safari の一部環境向けフォールバック
    }
  }

  /** タップ処理内で同期呼び出しする（iOS Safari 向けの無音発話アンロック） */
  unlock(): void {
    if (this.unlocked) return;
    const synth = this.getSynth();
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
    this.unlocked = true;
    try {
      const dummy = new SpeechSynthesisUtterance(' ');
      dummy.lang = 'ja-JP';
      dummy.volume = 0;
      dummy.rate = 2;
      if (this.jaVoice) dummy.voice = this.jaVoice;
      synth.speak(dummy);
    } catch {
      // 環境が非対応なら黙って継続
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
    const wasBusy = this.isSpeaking || synth.speaking || synth.pending;
    try {
      if (synth.paused) synth.resume();
      if (wasBusy) synth.cancel();
    } catch {
      // cancel 失敗でも次へ進む
    }
    this.setSpeakingState(false, false);
    this.readingKana = isKana;

    const wait = Math.max(isKana ? (request.delayMs ?? 0) : 0, wasBusy ? AFTER_CANCEL_MS : 0);
    const start = () => this.sayPart(synth, parts, 0, isKana, token);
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
    let isDone = false;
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
      if (this.jaVoice) utt.voice = this.jaVoice;
      // 文字は、高すぎると子音が聞き取りにくいので、自然な高さでゆっくり
      utt.pitch = isKana ? 1.12 : 1.25;
      utt.rate = isKana ? 0.75 : 0.95;
      utt.volume = 1;
      utt.onstart = () => {
        if (this.current !== utt || isDone || token !== this.speechToken) return;
        // 話し始めたら十分に待つ。onend が来ない端末でだけ、この時間で次へ進む
        this.clearWatchdog();
        this.watchdogTimer = window.setTimeout(next, 2500 + text.length * 500);
      };
      utt.onend = next;
      utt.onerror = next;
      this.setSpeakingState(true, isKana);
      this.watchdogTimer = window.setTimeout(() => {
        if (isDone || token !== this.speechToken) return;
        isDone = true;
        try {
          synth.cancel();
        } catch {
          // ignore
        }
        // 1度だけ言い直す。それでも始まらなければ、声の出ない環境としてあきらめる
        if (isRetry) this.finishSpeech();
        else {
          this.pendingTimer = window.setTimeout(
            () => this.sayPart(synth, parts, index, isKana, token, true),
            AFTER_CANCEL_MS,
          );
        }
      }, START_LIMIT_MS);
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
    this.setSpeakingState(false, false);
    const next = this.waitingKana ?? this.waitingLine;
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
