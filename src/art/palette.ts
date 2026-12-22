import type { KanaId, MachineTheme, RowId } from '../core/types';
import { KANA } from '../data/kana';

export interface PlushPalette {
  readonly base: string;
  readonly light: string;
  readonly shade: string;
  readonly stroke: string;
  readonly badge: string;
  readonly ink: string;
  readonly ribbon: string;
}

export const ROW_PALETTES: Readonly<Record<RowId, PlushPalette>> = {
  a: {
    base: '#ffb8d2',
    light: '#ffe6f0',
    shade: '#e882a8',
    stroke: '#c95c86',
    badge: '#fffafc',
    ink: '#542038',
    ribbon: '#ff6ea1',
  },
  ka: {
    base: '#ffc8a2',
    light: '#ffeedf',
    shade: '#ec9662',
    stroke: '#c96f3a',
    badge: '#fffcf9',
    ink: '#542c16',
    ribbon: '#ff8a4c',
  },
  sa: {
    base: '#ffe58f',
    light: '#fff8db',
    shade: '#e6ba44',
    stroke: '#b98d1f',
    badge: '#fffef8',
    ink: '#4f3a0e',
    ribbon: '#f5a623',
  },
  ta: {
    base: '#a8ebd0',
    light: '#e2fbf0',
    shade: '#67c8a2',
    stroke: '#3c9874',
    badge: '#f9fffd',
    ink: '#174837',
    ribbon: '#3dc493',
  },
  na: {
    base: '#a9dcff',
    light: '#e3f4ff',
    shade: '#68b2ea',
    stroke: '#3c80b8',
    badge: '#f9fdff',
    ink: '#183c5c',
    ribbon: '#4aa3f0',
  },
  ha: {
    base: '#d3beff',
    light: '#f1eaff',
    shade: '#9f82e6',
    stroke: '#7153ba',
    badge: '#fcfaff',
    ink: '#331f60',
    ribbon: '#9b6dff',
  },
  ma: {
    base: '#ffbad0',
    light: '#ffeaf1',
    shade: '#e97ca0',
    stroke: '#be4e74',
    badge: '#fffafd',
    ink: '#531b32',
    ribbon: '#ff5d95',
  },
  ya: {
    base: '#ffdc99',
    light: '#fff4de',
    shade: '#e6b152',
    stroke: '#b68023',
    badge: '#fffdf7',
    ink: '#4d320e',
    ribbon: '#f79c34',
  },
  ra: {
    base: '#9deae8',
    light: '#e0fbfa',
    shade: '#59c2bf',
    stroke: '#2f9290',
    badge: '#f8ffff',
    ink: '#144647',
    ribbon: '#32bdb8',
  },
  wa: {
    base: '#b99cff',
    light: '#ece2ff',
    shade: '#7c5cd6',
    stroke: '#5134a3',
    badge: '#fcfaff',
    ink: '#2d1760',
    ribbon: '#d46bff',
  },
};

const KANA_ROW_MAP: ReadonlyMap<KanaId, RowId> = new Map(KANA.map((k) => [k.id, k.row]));

export function getPlushPalette(kanaId: KanaId): PlushPalette {
  const row = KANA_ROW_MAP.get(kanaId) ?? 'a';
  return ROW_PALETTES[row];
}

export interface CabinetPalette {
  readonly frameTop: string;
  readonly frameMid: string;
  readonly frameDark: string;
  readonly trimAccent: string;
  readonly marqueeBg: string;
  readonly marqueeGlow: string;
  readonly backTop: string;
  readonly backBottom: string;
  readonly floorTop: string;
  readonly floorBottom: string;
  readonly gridLine: string;
  readonly railLight: string;
  readonly railDark: string;
  readonly chuteFill: string;
  readonly chuteRim: string;
  readonly bulbColors: readonly string[];
}

export const CABINET_PALETTES: Readonly<Record<MachineTheme, CabinetPalette>> = {
  standard: {
    frameTop: '#f5f8fc',
    frameMid: '#d5dfec',
    frameDark: '#95a5bd',
    trimAccent: '#ff8fb8',
    marqueeBg: '#ffe0ee',
    marqueeGlow: '#fff7fb',
    backTop: '#fff3f8',
    backBottom: '#e5f2ff',
    floorTop: '#fce8f2',
    floorBottom: '#f2d3e4',
    gridLine: 'rgba(182, 130, 162, 0.24)',
    railLight: '#f8fbff',
    railDark: '#8b9cb5',
    chuteFill: '#d8e3f2',
    chuteRim: '#ff82b2',
    bulbColors: ['#ffd56b', '#ff8fb8', '#8ce3ff', '#b9f5c8'],
  },
  boss: {
    frameTop: '#564778',
    frameMid: '#372c54',
    frameDark: '#201833',
    trimAccent: '#c48bff',
    marqueeBg: '#412c68',
    marqueeGlow: '#d7a8ff',
    backTop: '#31234d',
    backBottom: '#4b3473',
    floorTop: '#453166',
    floorBottom: '#2d1f47',
    gridLine: 'rgba(208, 168, 255, 0.22)',
    railLight: '#b9a6e0',
    railDark: '#433466',
    chuteFill: '#291c42',
    chuteRim: '#d991ff',
    bulbColors: ['#d78aff', '#ffe17d', '#92d8ff', '#ff94c9'],
  },
  fever: {
    frameTop: '#fff5cc',
    frameMid: '#ffd670',
    frameDark: '#d99a26',
    trimAccent: '#ff6ba9',
    marqueeBg: '#ffebf5',
    marqueeGlow: '#fff7b8',
    backTop: '#fff7d6',
    backBottom: '#ffe0f2',
    floorTop: '#fff0c2',
    floorBottom: '#ffd6eb',
    gridLine: 'rgba(230, 145, 70, 0.22)',
    railLight: '#fffbe6',
    railDark: '#c99330',
    chuteFill: '#ffe39e',
    chuteRim: '#ff5d9e',
    bulbColors: ['#ff6ba9', '#ffd84d', '#6be0ff', '#95f0a2', '#c894ff'],
  },
};
