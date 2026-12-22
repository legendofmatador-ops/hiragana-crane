/** 文字の形から、ふくらんだぬいぐるみの立体を作る */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { KanaId } from '../core/types';

const PX = 104;
const FONT = `600 82px "Hiragino Maru Gothic ProN", "Hiragino Maru Gothic Pro", "Zen Maru Gothic", "Yu Gothic UI", sans-serif`;
/** 綿の入った筒の半径（px）。文字の形がつぶれない範囲で、いちばん太いものを選ぶ */
const TUBE_MIN = 6.6;
const TUBE_MAX = 9.4;

export interface PlushShape {
  readonly geometry: BufferGeometry;
  /** 顔の中心（表面の高さを含む）と目の間隔 */
  readonly face: Vector3;
  readonly eyeGap: number;
  readonly width: number;
  readonly height: number;
  readonly thickness: number;
}

/** 1次元の距離変換（Felzenszwalb）。二乗距離を返す */
function edt1d(f: Float64Array, n: number): Float64Array {
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  let k = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = 0;
    do {
      const r = v[k]!;
      s = (f[q]! + q * q - (f[r]! + r * r)) / (2 * q - 2 * r);
    } while (s <= z[k]! && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    const r = v[k]!;
    d[q] = (q - r) * (q - r) + f[r]!;
  }
  return d;
}

function distanceTo(inside: (i: number) => boolean): Float64Array {
  const g = new Float64Array(PX * PX);
  for (let i = 0; i < g.length; i++) g[i] = inside(i) ? 0 : 1e6;
  for (let x = 0; x < PX; x++) {
    const col = new Float64Array(PX);
    for (let y = 0; y < PX; y++) col[y] = g[y * PX + x]!;
    edt1d(col, PX).forEach((v, y) => (g[y * PX + x] = v));
  }
  for (let y = 0; y < PX; y++) {
    g.set(edt1d(g.slice(y * PX, (y + 1) * PX), PX), y * PX);
  }
  return g.map(Math.sqrt);
}

/** つながった部分の数。小さすぎるかたまりは数えない */
function countParts(size: number, on: (i: number) => boolean, smallest: number): number {
  const seen = new Uint8Array(size * size);
  let parts = 0;
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !on(start)) continue;
    const stack = [start];
    seen[start] = 1;
    let area = 0;
    while (stack.length) {
      const i = stack.pop()!;
      area++;
      const x = i % size;
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < size - 1], [i - size, i >= size], [i + size, i < size * (size - 1)]] as const) {
        if (ok && !seen[j] && on(j)) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    if (area >= smallest) parts++;
  }
  return parts;
}

interface GlyphField {
  readonly at: (x: number, y: number) => number;
  readonly tube: number;
}

/** 文字の輪郭からの符号つき距離（内側が正）を、筒の太さに合わせて太らせたもの */
function glyphField(kana: KanaId): GlyphField {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PX;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText(kana);
  const cy = PX / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  const cx = PX / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2;
  ctx.fillText(kana, cx, cy);
  const alpha = ctx.getImageData(0, 0, PX, PX).data;
  const isInk = (i: number) => alpha[i * 4 + 3]! > 127;
  const outside = distanceTo(isInk);
  const inside = distanceTo((i) => !isInk(i));
  let d = inside.map((v, i) => (v > 0 ? v - 0.5 : 0.5 - outside[i]!));

  // 文字ごとの線の太さをそろえる（線の芯の太さを測って、足りない分を太らせる）
  let half = 0;
  for (const v of d) half = Math.max(half, v);
  const raw = d;
  const strokes = countParts(PX, isInk, 4);
  const holes = countParts(PX, (i) => !isInk(i), 4);
  // 毛の長さの分（約3px）も見込んで、輪がふさがらず、離れた画がくっつかない太さを探す
  let tube = TUBE_MAX;
  for (; tube > TUBE_MIN; tube -= 0.4) {
    const edge = half - tube - 3;
    if (countParts(PX, (i) => raw[i]! > edge + 1.6, 4) === strokes && countParts(PX, (i) => raw[i]! <= edge, 44) === holes) break;
  }
  tube = Math.max(tube, TUBE_MIN);
  const grow = Math.max(0, tube - half);
  for (let pass = 0; pass < 2; pass++) {
    d = d.map((v, i) => {
      const x = i % PX;
      const y = (i / PX) | 0;
      if (x === 0 || y === 0 || x === PX - 1 || y === PX - 1) return v;
      return (v * 4 + (d[i - 1]! + d[i + 1]! + d[i - PX]! + d[i + PX]!) * 1) / 8;
    });
  }
  const at = (x: number, y: number) => {
    const fx = Math.min(Math.max(x, 0), PX - 1.001);
    const fy = Math.min(Math.max(y, 0), PX - 1.001);
    const ix = fx | 0;
    const iy = fy | 0;
    const tx = fx - ix;
    const ty = fy - iy;
    const i = iy * PX + ix;
    const top = d[i]! * (1 - tx) + d[i + 1]! * tx;
    const bottom = d[i + PX]! * (1 - tx) + d[i + PX + 1]! * tx;
    return top * (1 - ty) + bottom * ty + grow;
  };
  return { at, tube };
}

/** 顔を置く場所：目が2つとも乗る、上寄りの広い所を探す */
function findFace(field: (x: number, y: number) => number, tube: number) {
  let best = { x: PX / 2, y: PX * 0.4, gap: 9, score: -Infinity };
  for (let gap = 6; gap <= 11; gap += 2) {
    for (let y = 14; y < PX * 0.72; y += 1.5) {
      for (let x = 24; x < PX - 24; x += 1.5) {
        const fit = Math.min(field(x - gap, y), field(x + gap, y), field(x, y + 3), tube);
        const score = fit * 2.2 + gap * 0.35 - Math.abs(x - PX / 2) * 0.07 - Math.abs(y - 34) * 0.16;
        if (score > best.score) best = { x, y, gap, score };
      }
    }
  }
  return best;
}

const cache = new Map<KanaId, PlushShape>();

export function plushShape(kana: KanaId): PlushShape {
  const cached = cache.get(kana);
  if (cached) return cached;

  const { at: field, tube } = glyphField(kana);
  const unit = 1 / 84; // 文字の大きさをおよそ 1 にそろえる
  const cell = 2.2;
  const n = Math.ceil(PX / cell);
  const nz = Math.ceil((tube * 2 + 6) / cell);
  const value = (i: number, j: number, k: number): number => {
    const d = field(i * cell, j * cell);
    const z = (k - (nz - 1) / 2) * cell;
    return tube - Math.hypot(Math.max(tube - d, 0), z * 0.94);
  };
  const grid = new Float32Array(n * n * nz);
  const at = (i: number, j: number, k: number) => k * n * n + j * n + i;
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) grid[at(i, j, k)] = value(i, j, k);

  // Surface Nets：表面をまたぐ升ごとに頂点を1つ置き、隣どうしを面でつなぐ
  const positions: number[] = [];
  const index: number[] = [];
  const vertexOf = new Int32Array(n * n * nz).fill(-1);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < n - 1; j++)
      for (let i = 0; i < n - 1; i++) {
        let sx = 0, sy = 0, sz = 0, count = 0;
        const edge = (a: number[], b: number[]) => {
          const va = grid[at(i + a[0]!, j + a[1]!, k + a[2]!)]!;
          const vb = grid[at(i + b[0]!, j + b[1]!, k + b[2]!)]!;
          if (va > 0 === vb > 0) return;
          const t = va / (va - vb);
          sx += a[0]! + (b[0]! - a[0]!) * t;
          sy += a[1]! + (b[1]! - a[1]!) * t;
          sz += a[2]! + (b[2]! - a[2]!) * t;
          count++;
        };
        for (let u = 0; u < 2; u++)
          for (let v = 0; v < 2; v++) {
            edge([0, u, v], [1, u, v]);
            edge([u, 0, v], [u, 1, v]);
            edge([u, v, 0], [u, v, 1]);
          }
        if (!count) continue;
        vertexOf[at(i, j, k)] = positions.length / 3;
        positions.push(
          ((i + sx / count) * cell - PX / 2) * unit,
          (PX / 2 - (j + sy / count) * cell) * unit,
          (k + sz / count - (nz - 1) / 2) * cell * unit,
        );
      }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < n - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        const here = grid[at(i, j, k)]! > 0;
        const V = (a: number, b: number, c: number) => vertexOf[at(i - a, j - b, k - c)]!;
        // y を上向きに反転しているので、面の向きも反転させる
        if (here !== grid[at(i + 1, j, k)]! > 0) quad(V(0, 1, 1), V(0, 0, 1), V(0, 0, 0), V(0, 1, 0), here);
        if (here !== grid[at(i, j + 1, k)]! > 0) quad(V(1, 0, 1), V(1, 0, 0), V(0, 0, 0), V(0, 0, 1), here);
        if (here !== grid[at(i, j, k + 1)]! > 0) quad(V(1, 1, 0), V(0, 1, 0), V(0, 0, 0), V(1, 0, 0), here);
      }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new Vector3());
  const f = findFace(field, tube);
  const shape: PlushShape = {
    geometry,
    face: new Vector3((f.x - PX / 2) * unit, (PX / 2 - f.y) * unit, tube * 1.04 * unit),
    eyeGap: f.gap * unit,
    width: size.x,
    height: size.y,
    thickness: size.z,
  };
  cache.set(kana, shape);
  return shape;
}
