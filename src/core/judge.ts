/** 成功の判定（SPEC 3章） */
import { CONFIG } from '../data/config';
import { ringPhaseOf, swayOf, type Machine, type Outcome, type Plush } from './machine';

function distanceTo(machine: Machine, plush: Plush): number {
  const dx = plush.x + swayOf(machine, plush.id) - machine.x;
  return machine.control === 'hook' ? Math.abs(dx) : Math.hypot(dx, plush.z - machine.z);
}

export function judge(machine: Machine, rescue: boolean, random: () => number): Outcome {
  const roll = random();
  let target: Plush | null = null;
  let distance = Infinity;
  for (const plush of machine.plushes) {
    const d = distanceTo(machine, plush);
    if (d < distance) [target, distance] = [plush, d];
  }
  if (!target) return { targetId: null, success: false, isRescue: false };
  if (rescue) return { targetId: target.id, success: true, isRescue: true };

  const { hitRadius, grazeRadius, hitRate, grazeRate } = machine.tuning;
  // 0: つかめない / 1: かすった / 2: 狙いが合った
  let grade = distance <= hitRadius ? 2 : distance <= grazeRadius ? 1 : 0;
  const ring = ringPhaseOf(machine);
  if (ring !== null && Math.abs(ring) > CONFIG.hook.ringWindow) grade -= 1;

  if (grade <= 0) return { targetId: null, success: false, isRescue: false };
  const rate = grade === 2 ? hitRate : grazeRate;
  return { targetId: target.id, success: roll < rate, isRescue: false };
}
