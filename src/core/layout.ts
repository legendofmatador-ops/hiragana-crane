/** ぬいぐるみの置き場所 */
import { CONFIG } from '../data/config';
import type { ControlType } from './types';

export interface Spot {
  readonly x: number;
  readonly z: number;
}

const { field } = CONFIG;

function scatter(
  count: number,
  minDistance: number,
  isLine: boolean,
  random: () => number,
): Spot[] | null {
  const spots: Spot[] = [];
  for (let attempt = 0; attempt < CONFIG.placement.attempts; attempt++) {
    const spot = {
      x: field.minX + random() * (field.maxX - field.minX),
      z: isLine ? CONFIG.hook.z : field.minZ + random() * (field.maxZ - field.minZ),
    };
    if (spots.every((s) => Math.hypot(s.x - spot.x, s.z - spot.z) >= minDistance)) {
      spots.push(spot);
      if (spots.length === count) return spots;
    }
  }
  return null;
}

/** i 番目（全 n 個）を min〜max に等間隔で置く。1個なら中央 */
const spread = (i: number, n: number, min: number, max: number): number =>
  n <= 1 ? (min + max) / 2 : min + ((max - min) * i) / (n - 1);

/** 隣どうしの間隔がいちばん広くなる行数で、格子状に並べる */
function grid(count: number, isLine: boolean): Spot[] {
  const gap = (size: number, n: number) => (n <= 1 ? Infinity : size / (n - 1));
  let best = { cols: count, rows: 1, gap: 0 };
  for (let rows = 1; rows <= (isLine ? 1 : count); rows++) {
    const cols = Math.ceil(count / rows);
    const narrowest = Math.min(
      gap(field.maxX - field.minX, cols),
      gap(field.maxZ - field.minZ, rows),
    );
    if (narrowest > best.gap) best = { cols, rows, gap: narrowest };
  }
  return Array.from({ length: count }, (_, i) => ({
    x: spread(i % best.cols, best.cols, field.minX, field.maxX),
    z: isLine
      ? CONFIG.hook.z
      : spread(Math.floor(i / best.cols), best.rows, field.minZ, field.maxZ),
  }));
}

export function placePlushes(
  count: number,
  hitRadius: number,
  control: ControlType,
  random: () => number,
): Spot[] {
  const isLine = control === 'hook';
  // 文字が重なって読めなくならないよう、広い間隔から順に試す
  for (const room of [1.7, 1.4, 1.2, 1]) {
    const spots = scatter(count, hitRadius * 2 * room, isLine, random);
    if (spots) return spots;
  }
  return grid(count, isLine);
}
