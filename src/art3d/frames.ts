/** 筐体の正面枠の画像。窓の位置は、枠の幅・高さに対する割合（%） */
import jewel from './frames/jewel.webp';
import boss from './frames/boss.webp';
import neon from './frames/neon.webp';
import type { MachineTheme } from '../core/types';

export interface FrameArt {
  readonly src: string;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

const JEWEL: FrameArt = { src: jewel, left: 7.4, right: 7.53, top: 8.84, bottom: 5.86 };

const NEON: FrameArt = { src: neon, left: 9.13, right: 9.25, top: 9.94, bottom: 9.86 };
const BOSS: FrameArt = { src: boss, left: 9.13, right: 9.25, top: 9.94, bottom: 9.86 };

export const FRAMES: Readonly<Record<MachineTheme, FrameArt>> = {
  standard: JEWEL,
  fever: NEON,
  boss: BOSS,
};
