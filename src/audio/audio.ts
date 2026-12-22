import type { BgmId, CreateAudio, SeId, VoiceRequest } from '../core/types';
import { BgmPlayer } from './bgmPlayer';
import { SePlayer } from './sePlayer';
import { createNoiseBuffer } from './synth';
import { VoicePlayer } from './voicePlayer';

const BGM_BASE_GAIN = 0.52;
const BGM_DUCK_GAIN = 0.2;
const SE_BASE_GAIN = 0.85;
const EPS = 0.0001;

type AudioContextCtor = typeof AudioContext;

function resolveAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/**
 * iPhone の消音モードでも鳴らす。Web Audio だけだと消音スイッチで無音になるため、
 * 「再生」用の音だと伝える。伝える手段がない古い iOS では、無音の <audio> を流して同じ扱いにする。
 */
function createSilentModeBypass(): () => void {
  if (typeof navigator === 'undefined') return () => {};
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) {
    return () => {
      if (session.type !== 'playback') session.type = 'playback';
    };
  }
  if (!/iP(hone|ad|od)/.test(navigator.userAgent)) return () => {};
  let element: HTMLAudioElement | null = null;
  return () => {
    if (!element) {
      // 0.5秒の無音（8bit・8kHz の WAV）をその場で作る
      const samples = 4000;
      const bytes = new Uint8Array(44 + samples).fill(128, 44);
      const view = new DataView(bytes.buffer);
      const text = (at: number, value: string) => [...value].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
      text(0, 'RIFF');
      view.setUint32(4, 36 + samples, true);
      text(8, 'WAVEfmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, 8000, true);
      view.setUint32(28, 8000, true);
      view.setUint16(32, 1, true);
      view.setUint16(34, 8, true);
      text(36, 'data');
      view.setUint32(40, samples, true);
      element = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })));
      element.loop = true;
    }
    if (element.paused) void element.play().catch(() => {});
  };
}

/**
 * Web Audio API + Web Speech API による本番オーディオ実装。
 * 音声ファイルは一切使わず、すべてのメソッドは例外を外に出さない。
 */
export const createAudio: CreateAudio = () => {
  let ctx: AudioContext | null = null;
  const bypassSilentMode = createSilentModeBypass();
  let masterGain: GainNode | null = null;
  let bgmDuckGain: GainNode | null = null;
  let seGain: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;

  let isMuted = false;
  let isSuspended = false;
  let isVoiceDucking = false;

  const ensureGraph = (): AudioContext | null => {
    if (ctx) return ctx;
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) return null;
    try {
      const audioCtx = new Ctor();
      const compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, audioCtx.currentTime);
      compressor.knee.setValueAtTime(20, audioCtx.currentTime);
      compressor.ratio.setValueAtTime(6, audioCtx.currentTime);
      compressor.attack.setValueAtTime(0.005, audioCtx.currentTime);
      compressor.release.setValueAtTime(0.14, audioCtx.currentTime);

      const master = audioCtx.createGain();
      master.gain.setValueAtTime(isMuted ? EPS : 1.0, audioCtx.currentTime);

      const bgmBus = audioCtx.createGain();
      bgmBus.gain.setValueAtTime(
        isVoiceDucking ? BGM_DUCK_GAIN : BGM_BASE_GAIN,
        audioCtx.currentTime,
      );

      const seBus = audioCtx.createGain();
      seBus.gain.setValueAtTime(SE_BASE_GAIN, audioCtx.currentTime);

      bgmBus.connect(master);
      seBus.connect(master);
      master.connect(compressor);
      compressor.connect(audioCtx.destination);

      ctx = audioCtx;
      masterGain = master;
      bgmDuckGain = bgmBus;
      seGain = seBus;
      noiseBuffer = createNoiseBuffer(audioCtx, 0.25);
      return audioCtx;
    } catch {
      return null;
    }
  };

  const applyDucking = (duck: boolean): void => {
    isVoiceDucking = duck;
    if (!ctx || !bgmDuckGain) return;
    try {
      const now = ctx.currentTime;
      const target = duck ? BGM_DUCK_GAIN : BGM_BASE_GAIN;
      bgmDuckGain.gain.cancelScheduledValues(now);
      bgmDuckGain.gain.setValueAtTime(Math.max(EPS, bgmDuckGain.gain.value), now);
      bgmDuckGain.gain.linearRampToValueAtTime(target, now + (duck ? 0.12 : 0.32));
    } catch {
      // ignore
    }
  };

  const bgmPlayer = new BgmPlayer({
    getContext: () => ctx,
    getBgmBus: () => bgmDuckGain,
    getNoiseBuffer: () => noiseBuffer,
  });

  const sePlayer = new SePlayer();
  const voicePlayer = new VoicePlayer((speaking) => applyDucking(speaking));

  const applyMasterMute = (muted: boolean): void => {
    if (!ctx || !masterGain) return;
    try {
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(EPS, masterGain.gain.value), now);
      masterGain.gain.linearRampToValueAtTime(muted ? EPS : 1.0, now + 0.04);
    } catch {
      // ignore
    }
  };

  return {
    unlock(): void {
      try {
        bypassSilentMode();
        voicePlayer.unlock();
        const audioCtx = ensureGraph();
        if (!audioCtx) return;
        if (audioCtx.state === 'running') {
          if (!isSuspended) bgmPlayer.onUnlocked();
        } else {
          // suspended のほか、電話などで止まった iOS の interrupted からも復帰させる
          void audioCtx.resume().then(() => {
            if (!isSuspended) bgmPlayer.onUnlocked();
          }).catch(() => {});
        }
      } catch {
        // 音が出せない環境では黙って何もしない
      }
    },

    playBgm(id: BgmId): void {
      try {
        ensureGraph();
        bgmPlayer.play(id);
      } catch {
        // ignore
      }
    },

    stopBgm(): void {
      try {
        bgmPlayer.stop();
      } catch {
        // ignore
      }
    },

    playSe(id: SeId): void {
      try {
        if (isMuted || isSuspended) return;
        const audioCtx = ensureGraph();
        if (!audioCtx || !seGain || !noiseBuffer) return;
        if (audioCtx.state !== 'running') return;
        sePlayer.play(audioCtx, seGain, noiseBuffer, id);
      } catch {
        // ignore
      }
    },

    speak(request: VoiceRequest): void {
      try {
        voicePlayer.speak(request);
      } catch {
        // ignore
      }
    },

    stopVoice(): void {
      try {
        voicePlayer.stop();
      } catch {
        // ignore
      }
    },

    setMuted(muted: boolean): void {
      try {
        isMuted = muted;
        applyMasterMute(muted);
        voicePlayer.setMuted(muted);
      } catch {
        // ignore
      }
    },

    suspend(): void {
      try {
        isSuspended = true;
        bgmPlayer.onSuspend();
        sePlayer.stopAll();
        voicePlayer.setSuspended(true);
        if (ctx && ctx.state === 'running') {
          void ctx.suspend().catch(() => {});
        }
      } catch {
        // ignore
      }
    },

    resume(): void {
      try {
        isSuspended = false;
        voicePlayer.setSuspended(false);
        if (!ctx) return;
        if (ctx.state === 'running') {
          bgmPlayer.onResume();
          return;
        }
        // 自動で戻れない端末でも、次のタップの unlock() から再開できるようにしておく
        bgmPlayer.onResume();
        void ctx.resume().then(() => {
          if (!isSuspended) bgmPlayer.onUnlocked();
        }).catch(() => {});
      } catch {
        // ignore
      }
    },
  };
};
