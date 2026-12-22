/** 画面で使う画像。台の中の3Dと同じぬいぐるみを書き出したものと、お祝いの絵 */
import type { KanaId, MachineTheme } from '../core/types';
import { KANA } from '../data/kana';
import { FRAMES } from '../art3d/frames';
import ending from './scenes/ending.webp';
import party from './scenes/party.webp';

const files = import.meta.glob<string>('./plush/*.webp', { eager: true, import: 'default', query: '?url' });

const PLUSH = new Map<KanaId, string>(KANA.map((k) => [k.id, files[`./plush/${k.romaji}.webp`] ?? '']));

export function plushImage(id: KanaId, className = ''): string {
  return `<img class="plush-img ${className}" src="${PLUSH.get(id)}" alt="${id}" draggable="false" />`;
}

/** 窓の中に中身を入れた、小さな筐体 */
export function cabinetHtml(theme: MachineTheme, inside: string, className = ''): string {
  const { src, left, right, top, bottom } = FRAMES[theme];
  return `
    <span class="cabinet cabinet--${theme} ${className}">
      <span class="cabinet-room" style="left:${left - 1}%;right:${right - 1}%;top:${top - 1}%;bottom:${bottom - 1}%">${inside}</span>
      <img class="cabinet-frame" src="${src}" alt="" draggable="false" />
    </span>`;
}

/** 画面いっぱいのお祝いの絵。下の帯（--band）はボタンと行進のために空ける */
export const endingPicture = `<img class="full-picture" src="${ending}" alt="ひこうきわに と なかまたち" draggable="false" />`;
export const partyPicture = `<img class="full-picture" src="${party}" alt="6 と 7" draggable="false" />`;
