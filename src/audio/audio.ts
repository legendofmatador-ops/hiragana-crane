import type { CreateAudio } from '../core/types';

/** Step 0 のスタブ。音は出さない */
export const createAudio: CreateAudio = () => ({
  unlock: () => {},
  playBgm: () => {},
  stopBgm: () => {},
  playSe: () => {},
  speak: () => {},
  stopVoice: () => {},
  setMuted: () => {},
  suspend: () => {},
  resume: () => {},
});
