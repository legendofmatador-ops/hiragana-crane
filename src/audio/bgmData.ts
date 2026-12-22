import type { BgmId } from '../core/types';
import type { DrumName, InstrumentName } from './synth';

/**
 * 4曲のオリジナル BGM スコアデータ（すべて8分音符＝1ステップ基準）。
 * - normal: BPM 110（仕様 105〜115）パステル・もこもこ系
 * - fever:  BPM 140（仕様 135〜145）キラキラ弾むアップテンポ
 * - boss:   BPM 120（仕様 115〜125）怖すぎないコミカル悪役マーチ
 * - ending: BPM 124 最初のファンファーレ1回 → ハッピーパレードをシームレスループ
 */

export interface NoteEvent {
  readonly step: number;
  readonly midi: number;
  readonly durSteps: number;
  readonly velocity?: number;
  readonly instrument: InstrumentName;
}

export interface DrumEvent {
  readonly step: number;
  readonly drum: DrumName;
  readonly velocity?: number;
}

export interface BgmSection {
  readonly totalSteps: number;
  readonly notes: readonly NoteEvent[];
  readonly drums: readonly DrumEvent[];
}

export interface BgmScore {
  readonly id: BgmId;
  readonly bpm: number;
  /** 1拍あたりのステップ数（2 = 8分音符、4 = 16分音符） */
  readonly stepsPerBeat: number;
  /** 最初に1回だけ鳴るイントロ（ending のファンファーレなど） */
  readonly intro?: BgmSection;
  /** シームレスにループする本体 */
  readonly loop: BgmSection;
}

/** 音名文字列を MIDI 番号へ変換（例: 'C5' -> 72, 'Bb4' -> 70） */
function n(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`Invalid note: ${name}`);
  const baseMap: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const letter = m[1]!;
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  const oct = Number(m[3]);
  return (oct + 1) * 12 + (baseMap[letter] ?? 0) + acc;
}

/** [step, noteName, durSteps, velocity?] を NoteEvent に展開するヘルパー */
function line(
  instrument: InstrumentName,
  items: readonly (readonly [number, string, number, number?])[],
  defaultVel = 0.8,
): NoteEvent[] {
  return items.map(([step, pitch, durSteps, vel]) => ({
    step,
    midi: n(pitch),
    durSteps,
    velocity: vel ?? defaultVel,
    instrument,
  }));
}

/** 小節ごとのコードアルペジオを生成 */
function arpeggioBars(
  instrument: InstrumentName,
  chords: readonly (readonly string[])[],
  stepsPerBar: number,
  pattern: readonly number[],
  velocity: number,
  durSteps = 1.6,
): NoteEvent[] {
  const out: NoteEvent[] = [];
  chords.forEach((chord, bar) => {
    const base = bar * stepsPerBar;
    pattern.forEach((idx, i) => {
      if (idx < 0) return;
      const pitch = chord[idx % chord.length];
      if (!pitch) return;
      out.push({
        step: base + i,
        midi: n(pitch),
        durSteps,
        velocity,
        instrument,
      });
    });
  });
  return out;
}

// ───────────────────────────────────────────────────────────────────────────
// 1. normal: ゆったり可愛いパステル・もこもこ系（F major, BPM 110, 16小節=128 steps）
// ───────────────────────────────────────────────────────────────────────────
function buildNormal(): BgmScore {
  const totalSteps = 128; // 16 bars × 8 eighth-notes

  // メロディ（オルゴール＋ところどころトイピアノ）
  const melody = line(
    'musicBox',
    [
      // Bar 1-4 (A1): F - C/E - Dm - Bb/C
      [0, 'A5', 2, 0.9], [2, 'C6', 2, 0.85], [4, 'A5', 1, 0.8], [5, 'G5', 1, 0.78], [6, 'F5', 2, 0.85],
      [8, 'G5', 2, 0.85], [10, 'A5', 2, 0.88], [12, 'G5', 3, 0.82], [15, 'E5', 1, 0.72],
      [16, 'F5', 2, 0.88], [18, 'A5', 2, 0.85], [20, 'D6', 2, 0.9], [22, 'C6', 2, 0.82],
      [24, 'Bb5', 2, 0.85], [26, 'A5', 2, 0.8], [28, 'G5', 4, 0.82],
      // Bar 5-8 (A2): F - Am - Bb - C7 - F
      [32, 'A5', 2, 0.9], [34, 'C6', 2, 0.88], [36, 'D6', 2, 0.92], [38, 'C6', 2, 0.84],
      [40, 'E6', 2, 0.88], [42, 'C6', 2, 0.82], [44, 'A5', 3, 0.85], [47, 'A5', 1, 0.75],
      [48, 'Bb5', 2, 0.88], [50, 'D6', 2, 0.9], [52, 'C6', 2, 0.86], [54, 'G5', 2, 0.8],
      [56, 'A5', 2, 0.88], [58, 'G5', 2, 0.82], [60, 'F5', 4, 0.88],
      // Bar 9-12 (B1): Bb - F - Gm - C7（もこもこ弾むBメロ）
      [64, 'D6', 2, 0.9], [66, 'D6', 1, 0.78], [67, 'E6', 1, 0.82], [68, 'F6', 2, 0.92], [70, 'D6', 2, 0.84],
      [72, 'C6', 2, 0.88], [74, 'A5', 2, 0.82], [76, 'F5', 3, 0.84], [79, 'A5', 1, 0.76],
      [80, 'Bb5', 2, 0.86], [82, 'A5', 1, 0.78], [83, 'Bb5', 1, 0.8], [84, 'C6', 2, 0.88], [86, 'Bb5', 2, 0.82],
      [88, 'A5', 2, 0.85], [90, 'G5', 2, 0.8], [92, 'C6', 4, 0.88],
      // Bar 13-16 (B2): Bb - Am - Gm - C7 - F
      [96, 'D6', 2, 0.9], [98, 'F6', 2, 0.92], [100, 'E6', 2, 0.88], [102, 'D6', 2, 0.84],
      [104, 'C6', 2, 0.88], [106, 'A5', 2, 0.84], [108, 'G5', 2, 0.8], [110, 'F5', 2, 0.82],
      [112, 'G5', 2, 0.86], [114, 'A5', 2, 0.88], [116, 'Bb5', 2, 0.9], [118, 'G5', 2, 0.84],
      [120, 'A5', 2, 0.88], [122, 'C6', 2, 0.86], [124, 'F5', 4, 0.9],
    ],
    0.85,
  );

  // やわらかいマリンバ伴奏（8分音符のふわふわアルペジオ）
  const chords: readonly (readonly string[])[] = [
    ['F4', 'A4', 'C5'], ['E4', 'G4', 'C5'], ['D4', 'F4', 'A4'], ['G4', 'Bb4', 'C5'],
    ['F4', 'A4', 'C5'], ['E4', 'A4', 'C5'], ['F4', 'Bb4', 'D5'], ['E4', 'G4', 'C5'],
    ['F4', 'Bb4', 'D5'], ['F4', 'A4', 'C5'], ['G4', 'Bb4', 'D5'], ['E4', 'G4', 'C5'],
    ['F4', 'Bb4', 'D5'], ['E4', 'A4', 'C5'], ['G4', 'Bb4', 'D5'], ['F4', 'A4', 'C5'],
  ];
  const accompaniment = arpeggioBars('marimba', chords, 8, [0, 1, 2, 1, 0, 2, 1, 2], 0.48, 1.5);

  // ところどころキラキラのベル合いの手
  const bellSparkles = line(
    'mokoBell',
    [
      [14, 'C6', 2, 0.45],
      [30, 'E6', 2, 0.45],
      [46, 'C6', 2, 0.45],
      [62, 'C6', 2, 0.5],
      [78, 'C6', 2, 0.45],
      [94, 'E6', 2, 0.48],
      [110, 'C6', 2, 0.45],
      [126, 'C6', 2, 0.5],
    ],
    0.46,
  );

  // 低音（ほっこり2分音符＋弾む5度）
  const bassRoots = [
    ['F3', 'C3'], ['E3', 'C3'], ['D3', 'A2'], ['G3', 'C3'],
    ['F3', 'C3'], ['A3', 'E3'], ['Bb2', 'F3'], ['C3', 'G3'],
    ['Bb2', 'F3'], ['F3', 'C3'], ['G2', 'D3'], ['C3', 'G3'],
    ['Bb2', 'F3'], ['A2', 'E3'], ['G2', 'C3'], ['F2', 'C3'],
  ] as const;
  const bass: NoteEvent[] = [];
  bassRoots.forEach(([r1, r2], bar) => {
    const s = bar * 8;
    bass.push({ step: s, midi: n(r1), durSteps: 3.5, velocity: 0.72, instrument: 'softBass' });
    bass.push({ step: s + 4, midi: n(r2), durSteps: 3.2, velocity: 0.62, instrument: 'softBass' });
  });

  // 軽いリズム（ふわふわキック＋さらさらシェイカー＋ウッドブロック）
  const drums: DrumEvent[] = [];
  for (let bar = 0; bar < 16; bar++) {
    const s = bar * 8;
    drums.push({ step: s, drum: 'puffKick', velocity: 0.52 });
    drums.push({ step: s + 2, drum: 'shaker', velocity: 0.45 });
    drums.push({ step: s + 4, drum: 'woodTick', velocity: 0.48 });
    drums.push({ step: s + 6, drum: 'shaker', velocity: 0.5 });
    if (bar % 4 === 3) {
      drums.push({ step: s + 7, drum: 'chime', velocity: 0.45 });
    }
  }

  return {
    id: 'normal',
    bpm: 110,
    stepsPerBeat: 2,
    loop: {
      totalSteps,
      notes: [...melody, ...accompaniment, ...bellSparkles, ...bass],
      drums,
    },
  };
}

// ───────────────────────────────────────────────────────────────────────────
// 2. fever: キラキラ弾むアップテンポ（C major, BPM 140, 16小節=128 steps）
// ───────────────────────────────────────────────────────────────────────────
function buildFever(): BgmScore {
  const totalSteps = 128;

  const melody = line(
    'toyPiano',
    [
      // Bar 1-4: C - G - Am - F G
      [0, 'G5', 1, 0.92], [1, 'A5', 1, 0.85], [2, 'C6', 2, 0.95], [4, 'E6', 2, 0.95], [6, 'D6', 2, 0.88],
      [8, 'B5', 1, 0.85], [9, 'C6', 1, 0.88], [10, 'D6', 2, 0.92], [12, 'G6', 2, 0.95], [14, 'E6', 2, 0.88],
      [16, 'E6', 1, 0.9], [17, 'D6', 1, 0.84], [18, 'C6', 2, 0.92], [20, 'A5', 2, 0.88], [22, 'C6', 2, 0.9],
      [24, 'D6', 2, 0.92], [26, 'E6', 1, 0.86], [27, 'D6', 1, 0.84], [28, 'C6', 2, 0.9], [30, 'G5', 2, 0.86],
      // Bar 5-8: C - Em - F - G7
      [32, 'G5', 1, 0.9], [33, 'A5', 1, 0.88], [34, 'C6', 2, 0.95], [36, 'G6', 2, 0.96], [38, 'E6', 2, 0.9],
      [40, 'D6', 2, 0.88], [42, 'E6', 2, 0.92], [44, 'B5', 2, 0.86], [46, 'G5', 2, 0.84],
      [48, 'A5', 1, 0.9], [49, 'C6', 1, 0.9], [50, 'F6', 2, 0.95], [52, 'E6', 2, 0.92], [54, 'D6', 2, 0.88],
      [56, 'C6', 2, 0.94], [58, 'D6', 2, 0.92], [60, 'E6', 4, 0.95],
      // Bar 9-12: F - G - Em - Am (キラキラ転調感のサビ)
      [64, 'F6', 2, 0.95], [66, 'E6', 1, 0.88], [67, 'F6', 1, 0.9], [68, 'A6', 2, 0.96], [70, 'F6', 2, 0.9],
      [72, 'G6', 2, 0.95], [74, 'F6', 1, 0.88], [75, 'E6', 1, 0.88], [76, 'D6', 2, 0.92], [78, 'B5', 2, 0.86],
      [80, 'E6', 2, 0.92], [82, 'D6', 1, 0.86], [83, 'E6', 1, 0.88], [84, 'G6', 2, 0.95], [86, 'E6', 2, 0.9],
      [88, 'C6', 2, 0.92], [90, 'E6', 2, 0.92], [92, 'A5', 4, 0.9],
      // Bar 13-16: Dm - G - C - G7 (大盛り上がり)
      [96, 'D6', 1, 0.9], [97, 'E6', 1, 0.9], [98, 'F6', 2, 0.95], [100, 'A6', 2, 0.96], [102, 'F6', 2, 0.9],
      [104, 'G6', 1, 0.94], [105, 'F6', 1, 0.9], [106, 'E6', 1, 0.9], [107, 'D6', 1, 0.88], [108, 'G6', 2, 0.96], [110, 'B5', 2, 0.88],
      [112, 'C6', 2, 0.95], [114, 'E6', 2, 0.94], [116, 'G6', 2, 0.98], [118, 'E6', 2, 0.9],
      [120, 'F6', 2, 0.92], [122, 'D6', 2, 0.9], [124, 'C6', 4, 0.95],
    ],
    0.9,
  );

  // もこもこベルで1オクターブ上のキラキラ装飾
  const bells = line(
    'mokoBell',
    [
      [2, 'C6', 2, 0.55], [12, 'G6', 2, 0.58], [20, 'E6', 2, 0.52], [28, 'C6', 2, 0.55],
      [36, 'G6', 2, 0.6], [50, 'F6', 2, 0.58], [60, 'G6', 3, 0.62],
      [68, 'A6', 2, 0.6], [76, 'G6', 2, 0.56], [84, 'G6', 2, 0.6], [92, 'C6', 2, 0.55],
      [100, 'A6', 2, 0.6], [108, 'G6', 2, 0.62], [116, 'C7', 2, 0.6], [124, 'C6', 4, 0.65],
    ],
    0.58,
  );

  const chords: readonly (readonly string[])[] = [
    ['C4', 'E4', 'G4', 'C5'], ['B3', 'D4', 'G4', 'B4'], ['C4', 'E4', 'A4', 'C5'], ['F4', 'A4', 'G4', 'B4'],
    ['C4', 'E4', 'G4', 'C5'], ['B3', 'E4', 'G4', 'B4'], ['C4', 'F4', 'A4', 'C5'], ['D4', 'G4', 'B4', 'D5'],
    ['C4', 'F4', 'A4', 'C5'], ['D4', 'G4', 'B4', 'D5'], ['B3', 'E4', 'G4', 'B4'], ['C4', 'E4', 'A4', 'C5'],
    ['D4', 'F4', 'A4', 'D5'], ['D4', 'G4', 'B4', 'D5'], ['C4', 'E4', 'G4', 'C5'], ['D4', 'G4', 'B4', 'G4'],
  ];
  const accompaniment = arpeggioBars('marimba', chords, 8, [0, 2, 1, 3, 0, 2, 3, 1], 0.52, 1.15);

  const bassPairs = [
    ['C3', 'G3'], ['G2', 'D3'], ['A2', 'E3'], ['F2', 'G2'],
    ['C3', 'G3'], ['E2', 'B2'], ['F2', 'C3'], ['G2', 'D3'],
    ['F2', 'C3'], ['G2', 'D3'], ['E2', 'B2'], ['A2', 'E3'],
    ['D2', 'A2'], ['G2', 'D3'], ['C3', 'G3'], ['G2', 'G3'],
  ] as const;
  const bass: NoteEvent[] = [];
  bassPairs.forEach(([r1, r2], bar) => {
    const s = bar * 8;
    bass.push({ step: s, midi: n(r1), durSteps: 1.8, velocity: 0.8, instrument: 'softBass' });
    bass.push({ step: s + 2, midi: n(r2), durSteps: 1.6, velocity: 0.68, instrument: 'softBass' });
    bass.push({ step: s + 4, midi: n(r1), durSteps: 1.8, velocity: 0.78, instrument: 'softBass' });
    bass.push({ step: s + 6, midi: n(r2), durSteps: 1.6, velocity: 0.7, instrument: 'softBass' });
  });

  const drums: DrumEvent[] = [];
  for (let bar = 0; bar < 16; bar++) {
    const s = bar * 8;
    drums.push({ step: s, drum: 'puffKick', velocity: 0.78 });
    drums.push({ step: s + 1, drum: 'shaker', velocity: 0.42 });
    drums.push({ step: s + 2, drum: 'woodTick', velocity: 0.68 });
    drums.push({ step: s + 3, drum: 'shaker', velocity: 0.52 });
    drums.push({ step: s + 4, drum: 'puffKick', velocity: 0.72 });
    drums.push({ step: s + 5, drum: 'shaker', velocity: 0.46 });
    drums.push({ step: s + 6, drum: 'woodTick', velocity: 0.7 });
    drums.push({ step: s + 7, drum: bar % 2 === 1 ? 'chime' : 'shaker', velocity: 0.58 });
  }

  return {
    id: 'fever',
    bpm: 140,
    stepsPerBeat: 2,
    loop: {
      totalSteps,
      notes: [...melody, ...bells, ...accompaniment, ...bass],
      drums,
    },
  };
}

// ───────────────────────────────────────────────────────────────────────────
// 3. boss: 怖すぎないコミカル悪役マーチ（D minor, BPM 120, 16小節=128 steps）
// ───────────────────────────────────────────────────────────────────────────
function buildBoss(): BgmScore {
  const totalSteps = 128;

  // しのび足＆にやり顔のコミカルメロディ（マリンバ＋トイピアノ重ね）
  const melodyRaw: readonly (readonly [number, string, number, number?])[] = [
    // Bar 1-4: そろりそろり悪役行進
    [0, 'D5', 1.5, 0.9], [2, 'F5', 1.5, 0.88], [4, 'A5', 1.5, 0.92], [6, 'G#5', 1, 0.82], [7, 'A5', 1, 0.86],
    [8, 'Bb5', 1.5, 0.92], [10, 'A5', 1.5, 0.86], [12, 'G5', 1.5, 0.88], [14, 'F5', 1.5, 0.85],
    [16, 'E5', 1.5, 0.88], [18, 'G5', 1.5, 0.88], [20, 'Bb5', 1.5, 0.92], [22, 'A5', 1.5, 0.88],
    [24, 'G5', 1, 0.85], [25, 'F5', 1, 0.82], [26, 'E5', 2, 0.88], [28, 'A4', 2, 0.86], [30, 'C#5', 1.5, 0.84],
    // Bar 5-8: いたずらっこステップ
    [32, 'D5', 1.5, 0.92], [34, 'F5', 1.5, 0.9], [36, 'A5', 1.5, 0.94], [38, 'D6', 1.5, 0.95],
    [40, 'C6', 1, 0.88], [41, 'Bb5', 1, 0.85], [42, 'A5', 2, 0.9], [44, 'G5', 1.5, 0.86], [46, 'F5', 1.5, 0.86],
    [48, 'G5', 1.5, 0.9], [50, 'A5', 1.5, 0.9], [52, 'Bb5', 1.5, 0.92], [54, 'G5', 1.5, 0.86],
    [56, 'A5', 2, 0.92], [58, 'E5', 2, 0.86], [60, 'D5', 3, 0.92],
    // Bar 9-12: ちょっと明るいコミカル中間部（F major → A7）
    [64, 'F5', 2, 0.9], [66, 'A5', 1, 0.84], [67, 'Bb5', 1, 0.86], [68, 'C6', 2, 0.92], [70, 'A5', 2, 0.88],
    [72, 'Bb5', 2, 0.9], [74, 'G5', 2, 0.86], [76, 'C6', 2, 0.9], [78, 'G5', 1.5, 0.84],
    [80, 'A5', 1.5, 0.9], [82, 'G5', 1.5, 0.86], [84, 'F5', 1.5, 0.88], [86, 'E5', 1.5, 0.85],
    [88, 'D5', 1.5, 0.88], [90, 'E5', 1.5, 0.88], [92, 'A5', 3, 0.92],
    // Bar 13-16: 決めポーズの行進フィナーレ
    [96, 'Bb5', 1.5, 0.92], [98, 'A5', 1.5, 0.88], [100, 'G5', 1.5, 0.88], [102, 'F5', 1.5, 0.86],
    [104, 'E5', 1.5, 0.9], [106, 'F5', 1.5, 0.88], [108, 'G5', 1.5, 0.9], [110, 'E5', 1.5, 0.86],
    [112, 'F5', 1.5, 0.9], [114, 'A5', 1.5, 0.92], [116, 'C#6', 1.5, 0.94], [118, 'A5', 1.5, 0.88],
    [120, 'D6', 1.5, 0.95], [122, 'A5', 1.5, 0.88], [124, 'D5', 3, 0.94],
  ];

  const leadMarimba = line('marimba', melodyRaw, 0.88);
  const leadToy = line(
    'toyPiano',
    melodyRaw.filter((_, i) => i % 2 === 0),
    0.45,
  );

  // ウンパッパ和音刻み（2拍目・4拍目のコミカルなスタッカート）
  const chordStabs: readonly (readonly string[])[] = [
    ['F4', 'A4'], ['G4', 'Bb4'], ['E4', 'G4'], ['E4', 'A4'],
    ['F4', 'A4'], ['F4', 'Bb4'], ['G4', 'Bb4'], ['F4', 'A4'],
    ['F4', 'A4'], ['E4', 'Bb4'], ['F4', 'A4'], ['E4', 'G4'],
    ['G4', 'Bb4'], ['E4', 'G4'], ['E4', 'A4'], ['F4', 'A4'],
  ];
  const stabs: NoteEvent[] = [];
  chordStabs.forEach((notes, bar) => {
    const s = bar * 8;
    for (const off of [2, 6]) {
      for (const pitch of notes) {
        stabs.push({ step: s + off, midi: n(pitch), durSteps: 1.0, velocity: 0.46, instrument: 'marimba' });
      }
    }
  });

  // マーチ低音（ずん・ちゃ・ずん・ちゃ）
  const bassWalk = [
    ['D3', 'A2'], ['G2', 'D3'], ['A2', 'E3'], ['A2', 'E2'],
    ['D3', 'A2'], ['Bb2', 'F3'], ['G2', 'D3'], ['A2', 'D3'],
    ['F2', 'C3'], ['C3', 'G2'], ['D3', 'A2'], ['A2', 'E3'],
    ['G2', 'D3'], ['A2', 'E3'], ['A2', 'A3'], ['D3', 'A2'],
  ] as const;
  const bass: NoteEvent[] = [];
  bassWalk.forEach(([r1, r2], bar) => {
    const s = bar * 8;
    bass.push({ step: s, midi: n(r1), durSteps: 1.8, velocity: 0.85, instrument: 'softBass' });
    bass.push({ step: s + 4, midi: n(r2), durSteps: 1.8, velocity: 0.78, instrument: 'softBass' });
  });

  // コミカル行進リズム
  const drums: DrumEvent[] = [];
  for (let bar = 0; bar < 16; bar++) {
    const s = bar * 8;
    drums.push({ step: s, drum: 'puffKick', velocity: 0.75 });
    drums.push({ step: s + 2, drum: 'woodTick', velocity: 0.72 });
    drums.push({ step: s + 4, drum: 'puffKick', velocity: 0.68 });
    drums.push({ step: s + 6, drum: 'woodTick', velocity: 0.72 });
    if (bar % 2 === 1) {
      drums.push({ step: s + 7, drum: 'woodTick', velocity: 0.5 });
    }
    if (bar % 4 === 3) {
      drums.push({ step: s + 3, drum: 'shaker', velocity: 0.5 });
    }
  }

  return {
    id: 'boss',
    bpm: 120,
    stepsPerBeat: 2,
    loop: {
      totalSteps,
      notes: [...leadMarimba, ...leadToy, ...stabs, ...bass],
      drums,
    },
  };
}

// ───────────────────────────────────────────────────────────────────────────
// 4. ending: ファンファーレ（1回）→ ハッピーパレード（G major, BPM 124）
// ───────────────────────────────────────────────────────────────────────────
function buildEnding(): BgmScore {
  // ファンファーレ（4小節 = 32 steps）
  const introNotes: NoteEvent[] = [
    ...line(
      'mokoBell',
      [
        [0, 'G5', 1, 0.92], [1, 'B5', 1, 0.92], [2, 'D6', 2, 0.95], [4, 'G6', 3, 0.98],
        [8, 'F#6', 1, 0.92], [9, 'G6', 1, 0.94], [10, 'A6', 2, 0.96], [12, 'G6', 4, 0.98],
        [16, 'E6', 2, 0.92], [18, 'G6', 2, 0.94], [20, 'F#6', 2, 0.94], [22, 'A6', 2, 0.96],
        [24, 'G6', 6, 1.0],
      ],
      0.92,
    ),
    ...line(
      'toyPiano',
      [
        [0, 'D5', 2, 0.7], [2, 'G5', 2, 0.74], [4, 'B5', 4, 0.78],
        [8, 'C6', 2, 0.74], [10, 'D6', 2, 0.76], [12, 'B5', 4, 0.78],
        [16, 'C6', 2, 0.74], [18, 'E6', 2, 0.76], [20, 'D6', 4, 0.78],
        [24, 'B5', 2, 0.76], [26, 'D6', 2, 0.8], [28, 'G6', 4, 0.85],
      ],
      0.75,
    ),
    ...line(
      'softBass',
      [
        [0, 'G3', 4, 0.82], [4, 'G3', 4, 0.8],
        [8, 'D3', 4, 0.82], [12, 'G3', 4, 0.82],
        [16, 'C3', 4, 0.82], [20, 'D3', 4, 0.84],
        [24, 'G2', 4, 0.88], [28, 'D3', 4, 0.82],
      ],
      0.82,
    ),
  ];

  const introDrums: DrumEvent[] = [
    { step: 0, drum: 'puffKick', velocity: 0.78 },
    { step: 2, drum: 'chime', velocity: 0.65 },
    { step: 4, drum: 'puffKick', velocity: 0.82 },
    { step: 8, drum: 'puffKick', velocity: 0.78 },
    { step: 10, drum: 'chime', velocity: 0.7 },
    { step: 12, drum: 'puffKick', velocity: 0.82 },
    { step: 16, drum: 'puffKick', velocity: 0.78 },
    { step: 18, drum: 'woodTick', velocity: 0.7 },
    { step: 20, drum: 'puffKick', velocity: 0.82 },
    { step: 22, drum: 'woodTick', velocity: 0.74 },
    { step: 24, drum: 'puffKick', velocity: 0.88 },
    { step: 24, drum: 'chime', velocity: 0.85 },
    { step: 28, drum: 'woodTick', velocity: 0.72 },
    { step: 30, drum: 'woodTick', velocity: 0.76 },
  ];

  // パレードループ（16小節 = 128 steps）
  const totalSteps = 128;
  const paradeLead = line(
    'toyPiano',
    [
      // Bar 1-4: G - D - Em - C D
      [0, 'B5', 2, 0.92], [2, 'D6', 2, 0.92], [4, 'G6', 2, 0.96], [6, 'E6', 2, 0.9],
      [8, 'D6', 2, 0.9], [10, 'B5', 1, 0.84], [11, 'C6', 1, 0.86], [12, 'D6', 3, 0.92], [15, 'B5', 1, 0.82],
      [16, 'E6', 2, 0.92], [18, 'G6', 2, 0.95], [20, 'F#6', 2, 0.92], [22, 'E6', 2, 0.9],
      [24, 'D6', 2, 0.9], [26, 'C6', 2, 0.88], [28, 'D6', 4, 0.92],
      // Bar 5-8: G - Bm - C - D7 - G
      [32, 'B5', 2, 0.92], [34, 'D6', 2, 0.92], [36, 'G6', 2, 0.96], [38, 'A6', 2, 0.98],
      [40, 'F#6', 2, 0.94], [42, 'D6', 2, 0.9], [44, 'B5', 3, 0.88], [47, 'D6', 1, 0.84],
      [48, 'E6', 2, 0.94], [50, 'G6', 2, 0.96], [52, 'F#6', 2, 0.92], [54, 'A6', 2, 0.96],
      [56, 'G6', 4, 0.98], [60, 'D6', 4, 0.88],
      // Bar 9-12: C - G - Am - D7（みんなで踊るサビ）
      [64, 'E6', 1, 0.9], [65, 'F#6', 1, 0.9], [66, 'G6', 2, 0.96], [68, 'E6', 2, 0.92], [70, 'C6', 2, 0.88],
      [72, 'D6', 1, 0.9], [73, 'E6', 1, 0.9], [74, 'G6', 2, 0.95], [76, 'D6', 2, 0.9], [78, 'B5', 2, 0.86],
      [80, 'C6', 2, 0.92], [82, 'E6', 2, 0.92], [84, 'A6', 2, 0.96], [86, 'G6', 2, 0.92],
      [88, 'F#6', 2, 0.92], [90, 'E6', 2, 0.9], [92, 'D6', 4, 0.94],
      // Bar 13-16: C - Bm - Am D7 - G
      [96, 'E6', 2, 0.94], [98, 'G6', 2, 0.96], [100, 'A6', 2, 0.98], [102, 'G6', 2, 0.92],
      [104, 'F#6', 2, 0.94], [106, 'D6', 2, 0.9], [108, 'B5', 2, 0.88], [110, 'D6', 2, 0.9],
      [112, 'E6', 2, 0.94], [114, 'C6', 2, 0.9], [116, 'D6', 2, 0.94], [118, 'F#6', 2, 0.96],
      [120, 'G6', 2, 0.98], [122, 'B6', 2, 0.96], [124, 'G6', 4, 0.98],
    ],
    0.9,
  );

  // パレードのもこもこベル対旋律
  const paradeBells = line(
    'mokoBell',
    [
      [4, 'G6', 2, 0.55], [12, 'F#6', 2, 0.5], [20, 'B5', 2, 0.5], [28, 'A6', 2, 0.55],
      [36, 'B6', 2, 0.58], [44, 'F#6', 2, 0.52], [56, 'B6', 3, 0.62],
      [66, 'G6', 2, 0.58], [74, 'B6', 2, 0.58], [84, 'A6', 2, 0.6], [92, 'A6', 2, 0.58],
      [100, 'C7', 2, 0.6], [108, 'F#6', 2, 0.55], [118, 'A6', 2, 0.6], [124, 'G6', 4, 0.65],
    ],
    0.58,
  );

  const paradeChords: readonly (readonly string[])[] = [
    ['G4', 'B4', 'D5'], ['F#4', 'A4', 'D5'], ['G4', 'B4', 'E5'], ['G4', 'C5', 'D5'],
    ['G4', 'B4', 'D5'], ['F#4', 'B4', 'D5'], ['G4', 'C5', 'E5'], ['G4', 'B4', 'D5'],
    ['G4', 'C5', 'E5'], ['G4', 'B4', 'D5'], ['A4', 'C5', 'E5'], ['F#4', 'A4', 'D5'],
    ['G4', 'C5', 'E5'], ['F#4', 'B4', 'D5'], ['A4', 'C5', 'D5'], ['G4', 'B4', 'D5'],
  ];
  const paradeAccomp = arpeggioBars('marimba', paradeChords, 8, [0, 1, 2, 1, 0, 2, 1, 2], 0.52, 1.35);

  const paradeBassPairs = [
    ['G2', 'D3'], ['D3', 'A2'], ['E2', 'B2'], ['C3', 'D3'],
    ['G2', 'D3'], ['B2', 'F#3'], ['C3', 'D3'], ['G2', 'D3'],
    ['C3', 'G2'], ['G2', 'D3'], ['A2', 'E3'], ['D3', 'A2'],
    ['C3', 'G2'], ['B2', 'F#2'], ['A2', 'D3'], ['G2', 'D3'],
  ] as const;
  const paradeBass: NoteEvent[] = [];
  paradeBassPairs.forEach(([r1, r2], bar) => {
    const s = bar * 8;
    paradeBass.push({ step: s, midi: n(r1), durSteps: 2.2, velocity: 0.82, instrument: 'softBass' });
    paradeBass.push({ step: s + 4, midi: n(r2), durSteps: 2.2, velocity: 0.76, instrument: 'softBass' });
  });

  const paradeDrums: DrumEvent[] = [];
  for (let bar = 0; bar < 16; bar++) {
    const s = bar * 8;
    paradeDrums.push({ step: s, drum: 'puffKick', velocity: 0.76 });
    paradeDrums.push({ step: s + 2, drum: 'woodTick', velocity: 0.65 });
    paradeDrums.push({ step: s + 3, drum: 'shaker', velocity: 0.48 });
    paradeDrums.push({ step: s + 4, drum: 'puffKick', velocity: 0.72 });
    paradeDrums.push({ step: s + 6, drum: 'woodTick', velocity: 0.68 });
    paradeDrums.push({ step: s + 7, drum: bar % 2 === 1 ? 'chime' : 'shaker', velocity: 0.6 });
  }

  return {
    id: 'ending',
    bpm: 124,
    stepsPerBeat: 2,
    intro: {
      totalSteps: 32,
      notes: introNotes,
      drums: introDrums,
    },
    loop: {
      totalSteps,
      notes: [...paradeLead, ...paradeBells, ...paradeAccomp, ...paradeBass],
      drums: paradeDrums,
    },
  };
}

export const BGM_SCORES: Readonly<Record<BgmId, BgmScore>> = {
  normal: buildNormal(),
  fever: buildFever(),
  boss: buildBoss(),
  ending: buildEnding(),
};
