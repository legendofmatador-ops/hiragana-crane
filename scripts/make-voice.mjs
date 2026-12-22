/**
 * 文字とせりふの声を VOICEVOX で作り、src/audio/clips/ に書き出す（Mac 専用。ゲームの実行時には使わない）。
 *   1. VOICEVOX を起動しておく（/Applications/VOICEVOX.app）
 *   2. node scripts/make-voice.mjs [話者の番号]   例: 3=ずんだもん ノーマル、1=ずんだもん あまあま
 * 話者を変えたら src/data/voice.ts の VOICE_CREDIT も直す。
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KANA } from '../src/data/kana.ts';
import { KANA_WORDS, VOICE_LINES } from '../src/data/voice.ts';

const ENGINE = 'http://127.0.0.1:50021';
const RATE = 24000;
const speaker = Number(process.argv[2] ?? 3);
const outDir = fileURLToPath(new URL('../src/audio/clips/', import.meta.url));

async function say(text, speed) {
  const query = await fetch(`${ENGINE}/audio_query?text=${encodeURIComponent(text)}&speaker=${speaker}`, { method: 'POST' });
  const q = await query.json();
  Object.assign(q, { speedScale: speed, prePhonemeLength: 0.02, postPhonemeLength: 0.08, outputSamplingRate: RATE, outputStereo: false });
  const response = await fetch(`${ENGINE}/synthesis?speaker=${speaker}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(q),
  });
  if (!response.ok) throw new Error(`${text}: ${await response.text()}`);
  const wav = Buffer.from(await response.arrayBuffer());
  const at = wav.indexOf('data') + 8;
  const pcm = Float32Array.from({ length: (wav.length - at) >> 1 }, (_, i) => wav.readInt16LE(at + i * 2) / 32768);
  return { pcm: level(pcm), reading: q.kana.replace(/['/_、]/g, '') };
}

/** 声のある部分の大きさを -17dB にそろえる。割れるときは頭打ちにする */
function level(pcm) {
  const voiced = pcm.filter((v) => Math.abs(v) > 0.01);
  const rms = Math.sqrt(voiced.reduce((sum, v) => sum + v * v, 0) / Math.max(voiced.length, 1)) || 1;
  const peak = pcm.reduce((max, v) => Math.max(max, Math.abs(v)), 0) || 1;
  const gain = Math.min(10 ** (-17 / 20) / rms, 0.95 / peak);
  return pcm.map((v) => v * gain);
}

const gap = (seconds) => new Float32Array(Math.round(seconds * RATE));

function save(name, parts) {
  const samples = parts.flatMap((p) => Array.from(p));
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples.length * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => wav.writeInt16LE(Math.round(v * 32767), 44 + i * 2));
  const temp = join(tmpdir(), `voice-${name}.wav`);
  writeFileSync(temp, wav);
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '48000', temp, join(outDir, `${name}.m4a`)]);
  rmSync(temp);
  return samples.length / RATE;
}

mkdirSync(outDir, { recursive: true });
for (const { id, romaji, speech } of KANA) {
  // 「は」「へ」を わ・え と読ませないため、カタカナで渡す
  const slow = await say(speech, 0.6);
  const again = await say(speech, 0.72);
  const word = await say(`${KANA_WORDS[id]}の、${speech}`, 0.9);
  const expected = speech === 'ヲ' ? 'オ' : speech;
  const isRight = slow.reading === expected && word.reading.endsWith(expected);
  const seconds = save(romaji, [slow.pcm, gap(0.22), again.pcm, gap(0.22), word.pcm]);
  console.log(isRight ? 'OK' : '★読み違い', id, slow.reading, word.reading, `${seconds.toFixed(1)}秒`);
}
for (const [id, text] of Object.entries(VOICE_LINES)) {
  const line = await say(text, 1);
  console.log('せりふ', id, line.reading, `${save(`line-${id}`, [line.pcm]).toFixed(1)}秒`);
}
