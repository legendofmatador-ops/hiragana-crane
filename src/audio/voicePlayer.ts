import type { KanaId, VoiceRequest } from '../core/types';
import { KANA } from '../data/kana';
import { KANA_WORDS, VOICE_LINES } from '../data/voice';

const KANA_SPEECH_MAP: ReadonlyMap<KanaId, string> = new Map(
  KANA.map((k) => [k.id, k.speech]),
);

/** 1文字だけだと一瞬で聞き取れないので、くり返してから、ことばの例を付ける */
function kanaSpeech(id: KanaId, brief: boolean): string {
  const sound = KANA_SPEECH_MAP.get(id) ?? '';
  const word = KANA_WORDS[id];
  if (!sound) return '';
  return brief || !word ? `${sound}、${sound}！` : `${sound}、${sound}。　${word}の、${sound}！`;
}

/**
 * Web Speech API によるひらがな・せりふの読み上げ。
 * - 高めピッチの ja-JP 音声を選択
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
  /** 文字の声の途中に来たせりふ。言い終わったら話す（最後の1つだけ） */
  private waitingLine: VoiceRequest | null = null;
  private speakingKana = false;
  private jaVoice: SpeechSynthesisVoice | null = null;
  private readonly onSpeakingChange: (speaking: boolean) => void;

  constructor(onSpeakingChange: (speaking: boolean) => void) {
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

  speak(request: VoiceRequest): void {
    if (this.muted || this.suspended) return;
    const synth = this.getSynth();
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;

    const text =
      request.kind === 'kana'
        ? kanaSpeech(request.id, request.brief ?? false)
        : VOICE_LINES[request.id] ?? '';
    if (!text) return;

    if (request.kind === 'line' && this.speakingKana && this.isSpeaking) {
      this.waitingLine = request;
      return;
    }
    this.waitingLine = null;
    this.speakingKana = request.kind === 'kana';

    // 進行中の発話・タイマーを無効化（古い通知で新しい発話状態を壊さない）
    const token = ++this.speechToken;
    this.clearTimers();

    const wasBusy = this.isSpeaking || synth.speaking || synth.pending;
    try {
      if (synth.paused) synth.resume();
      if (wasBusy) synth.cancel();
    } catch {
      // cancel 失敗でも次へ進む
    }

    const startUtterance = () => {
      if (token !== this.speechToken || this.muted || this.suspended) return;
      try {
        if (synth.paused) synth.resume();
        const utt = new SpeechSynthesisUtterance(text);
        utt.lang = 'ja-JP';
        if (this.jaVoice) utt.voice = this.jaVoice;
        // 4〜6歳向けの明るく聞き取りやすい高めの声
        utt.pitch = request.kind === 'kana' ? 1.38 : 1.34;
        utt.rate = request.kind === 'kana' ? 0.82 : 1.0;
        utt.volume = 1.0;

        const finish = () => {
          if (token !== this.speechToken) return;
          this.clearWatchdog();
          this.setSpeakingState(false);
          this.speakWaitingLine();
        };

        utt.onstart = () => {
          if (token !== this.speechToken) return;
          this.setSpeakingState(true);
        };
        utt.onend = finish;
        utt.onerror = finish;

        this.setSpeakingState(true);
        // Safari/Chrome で onend が来ない詰まりを防ぐ安全タイマー
        const watchdogMs = Math.max(2400, text.length * 320 + 1200);
        this.watchdogTimer = window.setTimeout(() => {
          if (token !== this.speechToken) return;
          try {
            synth.cancel();
          } catch {
            // ignore
          }
          this.setSpeakingState(false);
          this.speakWaitingLine();
        }, watchdogMs);

        synth.speak(utt);
      } catch {
        if (token === this.speechToken) {
          this.setSpeakingState(false);
        }
      }
    };

    if (wasBusy) {
      // cancel() 直後の発話が無視されるブラウザ挙動を避けるためごく短く間を置く
      this.pendingTimer = window.setTimeout(() => {
        this.pendingTimer = null;
        startUtterance();
      }, 35);
    } else {
      startUtterance();
    }
  }

  private speakWaitingLine(): void {
    const line = this.waitingLine;
    this.speakingKana = false;
    this.waitingLine = null;
    if (line) this.speak(line);
  }

  stop(): void {
    this.waitingLine = null;
    this.speakingKana = false;
    this.speechToken++;
    this.clearTimers();
    this.setSpeakingState(false);
    const synth = this.getSynth();
    if (!synth) return;
    try {
      synth.cancel();
    } catch {
      // ignore
    }
  }

  private setSpeakingState(speaking: boolean): void {
    if (this.isSpeaking === speaking) return;
    this.isSpeaking = speaking;
    this.onSpeakingChange(speaking);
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
