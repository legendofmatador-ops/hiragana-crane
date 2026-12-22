/** 1台分の内部状態と、UI に見せる形への変換 */
import { CONFIG, type MachineTuning } from '../data/config';
import { NORMAL_KANA } from '../data/kana';
import { hasKana, isRowComplete } from './collection';
import { placePlushes } from './layout';
import type {
  ControlType,
  KanaCounts,
  KanaId,
  MachineId,
  MachineState,
  MachineTheme,
  PlayPhase,
  PlushState,
  RowDef,
} from './types';

export interface Plush {
  readonly id: number;
  readonly kanaId: KanaId;
  readonly x: number;
  readonly z: number;
}

/** 降下を始めた瞬間に決まる結果 */
export interface Outcome {
  readonly targetId: number | null;
  readonly success: boolean;
  /** 確定救済。アームをぬいぐるみへ吸い寄せる */
  readonly isRescue: boolean;
}

export interface Machine {
  readonly id: MachineId;
  readonly control: ControlType;
  readonly theme: MachineTheme;
  readonly tuning: MachineTuning;
  phase: PlayPhase;
  x: number;
  y: number;
  z: number;
  open: number;
  plushes: Plush[];
  nextPlushId: number;
  heldPlushId: number | null;
  outcome: Outcome | null;
  /** 揺れと輪っかの向きの基準になる時計 */
  clock: number;
  /** 今の phase に入ってからの時間 */
  elapsed: number;
  /** レバー・フックの今の傾き（y は奥が正） */
  input: { x: number; y: number };
  /** 降下や持ち上げを始めたときのアームの位置 */
  from: { x: number; z: number };
  /** 倒したままのレバーで次のプレイが始まらないようにする */
  needsNeutral: boolean;
}

export const idleZ = (control: ControlType): number => (control === 'hook' ? CONFIG.hook.z : 0);

const idleOpen = (control: ControlType): number => (control === 'hook' ? 0 : 1);

function baseMachine(
  id: MachineId,
  control: ControlType,
  theme: MachineTheme,
  tuning: MachineTuning,
): Machine {
  return {
    id,
    control,
    theme,
    tuning,
    phase: 'idle',
    x: 0,
    y: 1,
    z: idleZ(control),
    open: idleOpen(control),
    plushes: [],
    nextPlushId: 1,
    heldPlushId: null,
    outcome: null,
    clock: 0,
    elapsed: 0,
    input: { x: 0, y: 0 },
    from: { x: 0, z: 0 },
    needsNeutral: false,
  };
}

function fill(machine: Machine, kana: readonly KanaId[], random: () => number): void {
  const spots = placePlushes(kana.length, machine.tuning.hitRadius, machine.control, random);
  machine.plushes = kana.map((kanaId, i) => ({
    id: machine.nextPlushId++,
    kanaId,
    x: spots[i]!.x,
    z: spots[i]!.z,
  }));
}

/** そろった行は全文字（おかわり）、そうでなければ未獲得の文字だけを並べる */
export function fillRow(
  machine: Machine,
  row: RowDef,
  counts: KanaCounts,
  random: () => number,
): void {
  const kana = isRowComplete(counts, row.id)
    ? row.kana
    : row.kana.filter((k) => !hasKana(counts, k));
  fill(machine, kana, random);
}

export function createRowMachine(row: RowDef, counts: KanaCounts, random: () => number): Machine {
  const tuning = CONFIG.machines[row.theme];
  const machine = baseMachine(row.id, row.control, row.theme, tuning);
  fillRow(machine, row, counts, random);
  return machine;
}

/** 未獲得の文字ほど出やすい抽選（重複あり） */
export function drawFeverKana(counts: KanaCounts, random: () => number): KanaId {
  const weights = NORMAL_KANA.map((k) => (hasKana(counts, k.id) ? 1 : CONFIG.fever.newKanaWeight));
  let roll = random() * weights.reduce((sum, w) => sum + w, 0);
  const index = weights.findIndex((w) => (roll -= w) < 0);
  return NORMAL_KANA.at(index)!.id;
}

export function createFeverMachine(counts: KanaCounts, random: () => number): Machine {
  const machine = baseMachine('fever', CONFIG.fever.control, 'fever', CONFIG.machines.fever);
  const kana = Array.from({ length: CONFIG.fever.plushCount }, () => drawFeverKana(counts, random));
  fill(machine, kana, random);
  return machine;
}

/** 取ったぬいぐるみと同じ場所に、次の抽選分を置く */
export function replaceFeverPlush(
  machine: Machine,
  plushId: number,
  counts: KanaCounts,
  random: () => number,
): void {
  machine.plushes = machine.plushes.map((p) =>
    p.id === plushId
      ? { id: machine.nextPlushId++, kanaId: drawFeverKana(counts, random), x: p.x, z: p.z }
      : p,
  );
}

/** プレイを終えて待機位置に戻す */
export function resetArm(machine: Machine): void {
  machine.phase = 'idle';
  machine.x = 0;
  machine.y = 1;
  machine.z = idleZ(machine.control);
  machine.open = idleOpen(machine.control);
  machine.heldPlushId = null;
  machine.outcome = null;
  machine.elapsed = 0;
}

export function swayOf(machine: Machine, plushId: number): number {
  const { swayAmplitude, swayPeriodMs } = machine.tuning;
  if (swayAmplitude === 0) return 0;
  // ぬいぐるみごとに位相をずらし、そろって揺れないようにする
  const turn = machine.clock / swayPeriodMs + plushId / Math.max(machine.plushes.length, 1);
  return swayAmplitude * Math.sin(2 * Math.PI * turn);
}

/** -1 → 1 → -1 を一定の速さで往復する */
export function ringPhaseOf(machine: Machine): number | null {
  if (machine.control !== 'hook') return null;
  const t = (machine.clock / CONFIG.hook.ringPeriodMs) % 1;
  return t < 0.5 ? t * 4 - 1 : 3 - t * 4;
}

export function isRescue(machine: Machine, missStreak: number): boolean {
  const after = machine.tuning.rescueAfterMisses;
  return after !== null && missStreak >= after;
}

export function toMachineState(
  machine: Machine,
  counts: KanaCounts,
  missStreak: number,
): MachineState {
  const plushes: PlushState[] = machine.plushes.map((p) => ({
    id: p.id,
    kanaId: p.kanaId,
    x: p.x,
    z: p.z,
    sway: swayOf(machine, p.id),
    isNew: !hasKana(counts, p.kanaId),
  }));
  return {
    id: machine.id,
    control: machine.control,
    theme: machine.theme,
    phase: machine.phase,
    arm: { position: { x: machine.x, y: machine.y, z: machine.z }, open: machine.open },
    plushes,
    heldPlushId: machine.heldPlushId,
    ringPhase: ringPhaseOf(machine),
    missStreak,
    isRescue: isRescue(machine, missStreak),
  };
}
