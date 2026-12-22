/**
 * やわらかい音色（オルゴール・マリンバ・トイピアノ・もこもこベル・ソフトリズム）の合成ユーティリティ。
 * むき出しの矩形波・ノコギリ波は使わず、サイン波・三角波・倍音・ローパス・なめらかなエンベロープで構成する。
 */

export type InstrumentName =
  | 'musicBox'
  | 'marimba'
  | 'toyPiano'
  | 'mokoBell'
  | 'softBass'
  | 'softPad';

export type DrumName = 'puffKick' | 'woodTick' | 'shaker' | 'chime';

const A4 = 440;

/** MIDI ノート番号を周波数(Hz)へ変換する */
export function midiToFreq(midi: number): number {
  return A4 * 2 ** ((midi - 69) / 12);
}

/** 短いホワイトノイズバッファを生成（マレット打音・シェイカー用） */
export function createNoiseBuffer(ctx: AudioContext, durationSec = 0.25): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // 擬似乱数で再現性のあるやさしいノイズを生成
  let seed = 0x13579bdf;
  for (let i = 0; i < length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

export interface SynthTracker {
  track(node: AudioScheduledSourceNode): void;
}

/** クリックノイズが出ない最小ゲイン */
const EPS = 0.0001;

/** 楽器音を予約再生する */
export function scheduleInstrumentNote(
  ctx: AudioContext,
  dest: AudioNode,
  instrument: InstrumentName,
  midi: number,
  startTime: number,
  durationSec: number,
  velocity: number,
  noiseBuffer: AudioBuffer,
  tracker?: SynthTracker,
): void {
  const freq = midiToFreq(midi);
  const vel = Math.max(0.02, Math.min(1, velocity));

  switch (instrument) {
    case 'musicBox': {
      // 透明感のあるオルゴール：基音サイン＋2倍音＋微かな3倍音・きらめき倍音
      const end = startTime + Math.max(0.35, durationSec * 1.4);
      const env = ctx.createGain();
      env.gain.setValueAtTime(EPS, startTime);
      env.gain.linearRampToValueAtTime(0.24 * vel, startTime + 0.005);
      env.gain.exponentialRampToValueAtTime(0.06 * vel, startTime + 0.16);
      env.gain.exponentialRampToValueAtTime(EPS, end);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(6200, freq * 5.2), startTime);
      filter.Q.setValueAtTime(0.7, startTime);

      env.connect(filter);
      filter.connect(dest);

      const partials: readonly [number, number, OscillatorType][] = [
        [1, 1.0, 'sine'],
        [2, 0.28, 'sine'],
        [3.003, 0.1, 'sine'],
      ];
      for (const [ratio, gainMul, type] of partials) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq * ratio, startTime);
        g.gain.setValueAtTime(gainMul, startTime);
        osc.connect(g);
        g.connect(env);
        osc.start(startTime);
        osc.stop(end + 0.02);
        tracker?.track(osc);
      }
      break;
    }

    case 'marimba': {
      // あたたかいマリンバ：サイン基音＋4倍音（すぐ減衰）＋やわらかいマレット打音
      const end = startTime + Math.max(0.22, durationSec * 1.05);
      const env = ctx.createGain();
      env.gain.setValueAtTime(EPS, startTime);
      env.gain.linearRampToValueAtTime(0.28 * vel, startTime + 0.006);
      env.gain.exponentialRampToValueAtTime(0.04 * vel, startTime + Math.min(0.18, durationSec * 0.7));
      env.gain.exponentialRampToValueAtTime(EPS, end);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(Math.min(3600, freq * 4.5), startTime);
      env.connect(lp);
      lp.connect(dest);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, startTime);
      osc1.connect(env);
      osc1.start(startTime);
      osc1.stop(end + 0.02);
      tracker?.track(osc1);

      const osc4 = ctx.createOscillator();
      const g4 = ctx.createGain();
      osc4.type = 'sine';
      osc4.frequency.setValueAtTime(freq * 4, startTime);
      g4.gain.setValueAtTime(0.18 * vel, startTime);
      g4.gain.exponentialRampToValueAtTime(EPS, startTime + 0.055);
      osc4.connect(g4);
      g4.connect(lp);
      osc4.start(startTime);
      osc4.stop(startTime + 0.07);
      tracker?.track(osc4);

      // 短い木質マレットのアタック
      const mallet = ctx.createBufferSource();
      mallet.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(Math.min(2800, freq * 2.8), startTime);
      bp.Q.setValueAtTime(2.5, startTime);
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(EPS, startTime);
      mg.gain.linearRampToValueAtTime(0.08 * vel, startTime + 0.003);
      mg.gain.exponentialRampToValueAtTime(EPS, startTime + 0.022);
      mallet.connect(bp);
      bp.connect(mg);
      mg.connect(dest);
      mallet.start(startTime);
      mallet.stop(startTime + 0.03);
      tracker?.track(mallet);
      break;
    }

    case 'toyPiano': {
      // ころころ可愛いトイピアノ：三角波＋サイン＋軽いベル倍音
      const end = startTime + Math.max(0.28, durationSec * 1.25);
      const env = ctx.createGain();
      env.gain.setValueAtTime(EPS, startTime);
      env.gain.linearRampToValueAtTime(0.23 * vel, startTime + 0.005);
      env.gain.exponentialRampToValueAtTime(0.08 * vel, startTime + 0.14);
      env.gain.exponentialRampToValueAtTime(EPS, end);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(Math.min(5000, freq * 4.8), startTime);
      lp.frequency.exponentialRampToValueAtTime(Math.max(900, freq * 2.2), end);
      env.connect(lp);
      lp.connect(dest);

      const main = ctx.createOscillator();
      main.type = 'triangle';
      main.frequency.setValueAtTime(freq, startTime);
      main.connect(env);
      main.start(startTime);
      main.stop(end + 0.02);
      tracker?.track(main);

      const shimmer = ctx.createOscillator();
      const sg = ctx.createGain();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(freq * 2.756, startTime);
      sg.gain.setValueAtTime(0.11 * vel, startTime);
      sg.gain.exponentialRampToValueAtTime(EPS, startTime + 0.12);
      shimmer.connect(sg);
      sg.connect(lp);
      shimmer.start(startTime);
      shimmer.stop(startTime + 0.14);
      tracker?.track(shimmer);
      break;
    }

    case 'mokoBell': {
      // もこもこベル：丸みのあるサイン双子（わずかなデチューンでふわふわ感）＋2倍音
      const end = startTime + Math.max(0.42, durationSec * 1.5);
      const env = ctx.createGain();
      env.gain.setValueAtTime(EPS, startTime);
      env.gain.linearRampToValueAtTime(0.22 * vel, startTime + 0.014);
      env.gain.exponentialRampToValueAtTime(0.09 * vel, startTime + 0.22);
      env.gain.exponentialRampToValueAtTime(EPS, end);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(4200, startTime);
      env.connect(lp);
      lp.connect(dest);

      for (const detuneCents of [-4, 4]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);
        osc.detune.setValueAtTime(detuneCents, startTime);
        g.gain.setValueAtTime(0.55, startTime);
        osc.connect(g);
        g.connect(env);
        osc.start(startTime);
        osc.stop(end + 0.02);
        tracker?.track(osc);
      }

      const over = ctx.createOscillator();
      const og = ctx.createGain();
      over.type = 'sine';
      over.frequency.setValueAtTime(freq * 2, startTime);
      og.gain.setValueAtTime(0.22, startTime);
      over.connect(og);
      og.connect(env);
      over.start(startTime);
      over.stop(end + 0.02);
      tracker?.track(over);
      break;
    }

    case 'softBass': {
      // ふんわり低音：サイン＋ソフト三角波をローパスで丸めたポコポコベース
      const end = startTime + Math.max(0.18, durationSec * 0.95);
      const env = ctx.createGain();
      env.gain.setValueAtTime(EPS, startTime);
      env.gain.linearRampToValueAtTime(0.32 * vel, startTime + 0.012);
      env.gain.exponentialRampToValueAtTime(0.14 * vel, startTime + Math.max(0.08, durationSec * 0.55));
      env.gain.exponentialRampToValueAtTime(EPS, end);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, startTime);
      env.connect(lp);
      lp.connect(dest);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, startTime);
      osc1.connect(env);
      osc1.start(startTime);
      osc1.stop(end + 0.02);
      tracker?.track(osc1);

      const osc2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq, startTime);
      g2.gain.setValueAtTime(0.35, startTime);
      osc2.connect(g2);
      g2.connect(env);
      osc2.start(startTime);
      osc2.stop(end + 0.02);
      tracker?.track(osc2);
      break;
    }

    case 'softPad': {
      // わたあめパッド：ゆっくり立ち上がるサイン和音
      const attack = Math.min(0.16, durationSec * 0.35);
      const end = startTime + Math.max(0.3, durationSec * 1.1);
      const env = ctx.createGain();
      env.gain.setValueAtTime(EPS, startTime);
      env.gain.linearRampToValueAtTime(0.13 * vel, startTime + attack);
      env.gain.linearRampToValueAtTime(0.1 * vel, startTime + durationSec * 0.8);
      env.gain.exponentialRampToValueAtTime(EPS, end);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, startTime);
      env.connect(lp);
      lp.connect(dest);

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);
      osc.connect(env);
      osc.start(startTime);
      osc.stop(end + 0.02);
      tracker?.track(osc);
      break;
    }
  }
}

/** 軽いパーカッションを予約再生する */
export function scheduleDrumHit(
  ctx: AudioContext,
  dest: AudioNode,
  drum: DrumName,
  startTime: number,
  velocity: number,
  noiseBuffer: AudioBuffer,
  tracker?: SynthTracker,
): void {
  const vel = Math.max(0.02, Math.min(1, velocity));

  switch (drum) {
    case 'puffKick': {
      // ふわふわクッションキック
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, startTime);
      osc.frequency.exponentialRampToValueAtTime(58, startTime + 0.085);
      env.gain.setValueAtTime(EPS, startTime);
      env.gain.linearRampToValueAtTime(0.28 * vel, startTime + 0.006);
      env.gain.exponentialRampToValueAtTime(EPS, startTime + 0.13);
      osc.connect(env);
      env.connect(dest);
      osc.start(startTime);
      osc.stop(startTime + 0.15);
      tracker?.track(osc);
      break;
    }

    case 'woodTick': {
      // やわらかいウッドブロック
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(840, startTime);
      osc.frequency.exponentialRampToValueAtTime(590, startTime + 0.035);
      env.gain.setValueAtTime(EPS, startTime);
      env.gain.linearRampToValueAtTime(0.14 * vel, startTime + 0.004);
      env.gain.exponentialRampToValueAtTime(EPS, startTime + 0.055);
      osc.connect(env);
      env.connect(dest);
      osc.start(startTime);
      osc.stop(startTime + 0.07);
      tracker?.track(osc);
      break;
    }

    case 'shaker': {
      // さらさらシェイカー
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(5200, startTime);
      hp.Q.setValueAtTime(1.6, startTime);
      const env = ctx.createGain();
      env.gain.setValueAtTime(EPS, startTime);
      env.gain.linearRampToValueAtTime(0.065 * vel, startTime + 0.006);
      env.gain.exponentialRampToValueAtTime(EPS, startTime + 0.045);
      src.connect(hp);
      hp.connect(env);
      env.connect(dest);
      src.start(startTime);
      src.stop(startTime + 0.055);
      tracker?.track(src);
      break;
    }

    case 'chime': {
      // きらりんトライアングル風チャイム
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2637, startTime); // E7
      env.gain.setValueAtTime(EPS, startTime);
      env.gain.linearRampToValueAtTime(0.075 * vel, startTime + 0.005);
      env.gain.exponentialRampToValueAtTime(EPS, startTime + 0.24);
      osc.connect(env);
      env.connect(dest);
      osc.start(startTime);
      osc.stop(startTime + 0.26);
      tracker?.track(osc);
      break;
    }
  }
}
