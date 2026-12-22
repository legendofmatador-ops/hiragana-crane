/**
 * アームの時間経過。次の区切りまでの時間を返し、その時間以内だけ進める。
 * 区切りごとに処理するので、大きな deltaMs でも段階やイベントが抜けない。
 */
import { CONFIG } from '../data/config';
import { idleZ, swayOf, type Machine } from './machine';
import type { PlayPhase } from './types';

export const EPSILON = 1e-6;

type TimedPhase = keyof typeof CONFIG.cycleMs | 'returning';

const isTimed = (phase: PlayPhase): phase is TimedPhase =>
  phase === 'returning' || Object.hasOwn(CONFIG.cycleMs, phase);

const clamp01 = (v: number): number => Math.min(Math.max(v, 0), 1);

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 戻りは、操作中と同じ速さで動かす（遠いほど時間がかかる） */
const duration = (machine: Machine, phase: TimedPhase): number =>
  phase === 'returning'
    ? Math.max((Math.hypot(machine.from.x, machine.from.z - idleZ(machine.control)) / machine.tuning.moveSpeed) * 1000, 1)
    : CONFIG.cycleMs[phase] * machine.tuning.cycleScale;

/** 持ち上げの途中で落とすぬいぐるみを、まだ持っているか */
const isSlipPending = (machine: Machine): boolean =>
  machine.phase === 'lifting' && machine.heldPlushId !== null && !machine.outcome?.success;

export function timeToBoundary(machine: Machine): number {
  const { phase } = machine;
  if (phase === 'moving_right') return ((1 - machine.x) / machine.tuning.moveSpeed) * 1000;
  if (phase === 'moving_up') return ((1 - machine.z) / machine.tuning.moveSpeed) * 1000;
  if (!isTimed(phase)) return Infinity;
  const ratio = isSlipPending(machine) ? CONFIG.arm.slipAt : 1;
  return Math.max(duration(machine, phase) * ratio - machine.elapsed, 0);
}

export function advance(machine: Machine, ms: number): void {
  machine.clock += ms;
  machine.elapsed += ms;
  const move = (machine.tuning.moveSpeed * ms) / 1000;
  const { phase } = machine;

  if (phase === 'moving_right') machine.x = clamp01(machine.x + move);
  else if (phase === 'moving_up') machine.z = clamp01(machine.z + move);
  else if (phase === 'aiming') {
    // 傾きの大きさに関わらず同じ速さにする。向きだけを使い、端で進めない向きは除く
    const isStopped = (at: number, push: number) => (push < 0 && at <= 0) || (push > 0 && at >= 1);
    const x = isStopped(machine.x, machine.input.x) ? 0 : machine.input.x;
    const z = machine.control === 'hook' || isStopped(machine.z, machine.input.y) ? 0 : machine.input.y;
    const length = Math.hypot(x, z) || 1;
    machine.x = clamp01(machine.x + (x / length) * move);
    machine.z = clamp01(machine.z + (z / length) * move);
  } else if (isTimed(phase)) {
    const t = clamp01(machine.elapsed / duration(machine, phase));
    const hasClaw = machine.control !== 'hook';
    if (phase === 'descending') {
      machine.y = 1 - t;
      const { outcome } = machine;
      const target = outcome?.isRescue && machine.plushes.find((p) => p.id === outcome.targetId);
      if (target) {
        machine.x = lerp(machine.from.x, clamp01(target.x + swayOf(machine, target.id)), t);
        machine.z = lerp(machine.from.z, target.z, t);
      }
    } else if (phase === 'grabbing') {
      if (hasClaw) machine.open = 1 - t;
    } else if (phase === 'lifting') {
      machine.y = t;
    } else if (phase === 'returning') {
      machine.x = lerp(machine.from.x, 0, t);
      machine.z = lerp(machine.from.z, idleZ(machine.control), t);
    } else if (hasClaw) {
      machine.open = t;
    }
  }
}

export function enterPhase(machine: Machine, phase: PlayPhase): void {
  machine.phase = phase;
  machine.elapsed = 0;
  machine.from = { x: machine.x, z: machine.z };
}
