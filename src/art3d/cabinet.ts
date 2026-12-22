/** 筐体の中（壁・床・レール・取り出し口・カプセル玉）と、台ごとの色と光 */
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  type Texture,
} from 'three';
import type { MachineTheme } from '../core/types';
import type { FurLights } from './fur';

export interface ThemeLook {
  readonly wallTop: string;
  readonly wallMid: string;
  readonly wallBottom: string;
  readonly floor: string;
  readonly metal: string;
  readonly trim: string;
  readonly led: readonly string[];
  readonly balls: readonly string[];
  readonly lights: FurLights;
}

const c = (hex: string, k = 1) => new Color(hex).multiplyScalar(k);

export const LOOKS: Readonly<Record<MachineTheme, ThemeLook>> = {
  standard: {
    wallTop: '#a48be0',
    wallMid: '#f0a3cb',
    wallBottom: '#8fd0ea',
    floor: '#d9a9d6',
    metal: '#f0b8a4',
    trim: '#ffd9c7',
    led: ['#ffd9a0', '#ffe9c4'],
    balls: ['#ff9cc4', '#c3a4ff', '#8fe6c8', '#ffd98c', '#94c9ff'],
    lights: {
      sky: c('#fff2fb', 0.62),
      ground: c('#e7a9d4', 0.5),
      key: c('#fff1dc', 0.86),
      rimLeft: c('#ffc4e2', 0.75),
      rimRight: c('#c9dcff', 0.75),
    },
  },
  fever: {
    wallTop: '#1b0b46',
    wallMid: '#5b1d8f',
    wallBottom: '#12285e',
    floor: '#3b1a70',
    metal: '#dfe6f5',
    trim: '#ff7fd0',
    led: ['#ff3fae', '#38d6ff', '#a45cff'],
    balls: ['#ff5fb4', '#45d9ff', '#ffd84d', '#a96bff', '#59f0b0'],
    lights: {
      sky: c('#ffd9ff', 0.6),
      ground: c('#6b3bd6', 0.5),
      key: c('#fff0ff', 0.8),
      rimLeft: c('#ff4fb8', 1.5),
      rimRight: c('#3fd0ff', 1.5),
    },
  },
  boss: {
    wallTop: '#0f0826',
    wallMid: '#3a1266',
    wallBottom: '#1a0c3d',
    floor: '#27114a',
    metal: '#8f7bc4',
    trim: '#c35cff',
    led: ['#b13cff', '#ff3f9c'],
    balls: ['#51308f', '#7f3fbf', '#c04fa8', '#2f2560'],
    lights: {
      sky: c('#e3ccff', 0.6),
      ground: c('#5a1f96', 0.5),
      key: c('#ffe6ff', 0.85),
      rimLeft: c('#d24bff', 1.4),
      rimRight: c('#ff4fa0', 1.2),
    },
  },
};

export const ROOM = { width: 2.1, depth: 1.8, height: 3.2 } as const;

function paint(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** 毎回同じ並びになる簡易乱数 */
function sequence(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export const glowTexture = paint(64, 64, (ctx) => {
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
});

export class Cabinet {
  readonly group = new Group();
  private readonly bulbs: { sprite: Sprite; order: number }[] = [];
  private readonly disposables: { dispose(): void }[] = [];

  constructor(theme: MachineTheme) {
    const look = LOOKS[theme];
    const random = sequence(theme === 'standard' ? 11 : theme === 'fever' ? 23 : 37);
    const { width: W, depth: D, height: H } = ROOM;
    const keep = <T extends { dispose(): void }>(item: T): T => {
      this.disposables.push(item);
      return item;
    };

    const wall = keep(
      paint(512, 512, (ctx) => {
        const g = ctx.createLinearGradient(0, 0, 160, 512);
        g.addColorStop(0, look.wallTop);
        g.addColorStop(0.5, look.wallMid);
        g.addColorStop(1, look.wallBottom);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 170; i++) {
          const r = random() ** 3 * (theme === 'standard' ? 7 : 26) + 0.8;
          const x = random() * 512;
          const y = random() * 512;
          const spot = ctx.createRadialGradient(x, y, 0, x, y, r);
          const tone = theme === 'standard' ? '#ffffff' : look.led[i % look.led.length]!;
          spot.addColorStop(0, tone);
          spot.addColorStop(theme === 'standard' ? 0.3 : 0.75, tone + '66');
          spot.addColorStop(1, tone + '00');
          ctx.globalAlpha = 0.12 + random() * 0.5;
          ctx.fillStyle = spot;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
      }),
    );
    const wallMaterial = keep(new MeshBasicMaterial({ map: wall }));
    const plane = keep(new PlaneGeometry(1, 1));
    const back = new Mesh(plane, wallMaterial);
    back.scale.set(W, H, 1);
    back.position.set(0, H / 2, -D / 2);
    this.group.add(back);
    // 横の壁は少し暗く、鏡のように見せる
    const sideMaterial = keep(new MeshBasicMaterial({ map: wall, color: '#c9bfd6' }));
    for (const side of [-1, 1]) {
      const panel = new Mesh(plane, sideMaterial);
      panel.scale.set(D, H, 1);
      panel.position.set((side * W) / 2, H / 2, 0);
      panel.rotation.y = (-side * Math.PI) / 2;
      this.group.add(panel);
    }

    const glitter = keep(
      paint(512, 512, (ctx) => {
        ctx.fillStyle = look.floor;
        ctx.fillRect(0, 0, 512, 512);
        // 市松模様。奥ほど細かく見えて、床の奥行きがわかる
        ctx.fillStyle = look.wallTop;
        ctx.globalAlpha = theme === 'standard' ? 0.42 : 0.6;
        for (let i = 0; i < 64; i++) if ((i + (i >> 3)) % 2) ctx.fillRect((i % 8) * 64, (i >> 3) * 64, 64, 64);
        for (let i = 0; i < 2600; i++) {
          ctx.globalAlpha = random() * 0.75;
          ctx.fillStyle = i % 3 ? '#ffffff' : look.balls[i % look.balls.length]!;
          const s = 0.6 + random() * 1.8;
          ctx.fillRect(random() * 512, random() * 512, s, s);
        }
      }),
    );
    const floor = new Mesh(plane, keep(new MeshStandardMaterial({ map: glitter, roughness: 0.42, metalness: 0.15 })));
    floor.scale.set(W, D, 1);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    const metal = keep(new MeshStandardMaterial({ color: look.metal, roughness: 0.2, metalness: 1 }));
    const box = keep(new BoxGeometry(1, 1, 1));
    const bar = (x: number, y: number, z: number, sx: number, sy: number, sz: number, m: MeshStandardMaterial | MeshBasicMaterial = metal) => {
      const mesh = new Mesh(box, m);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      this.group.add(mesh);
    };
    // 天井と、奥行き方向のレール
    bar(0, H, 0, W, 0.05, D);
    for (const side of [-1, 1]) bar(side * (W / 2 - 0.09), H - 0.05, 0, 0.045, 0.05, D);

    // 奥の角の光る柱と、縁の電球
    for (const side of [-1, 1]) {
      const tone = look.led[side < 0 ? 0 : 1 % look.led.length]!;
      const tube = keep(new MeshBasicMaterial({ color: c(tone, 1.25) }));
      bar(side * (W / 2 - 0.035), H / 2, -D / 2 + 0.035, 0.035, H, 0.035, tube);
      const halo = new Sprite(
        keep(new SpriteMaterial({ map: glowTexture, color: tone, blending: AdditiveBlending, transparent: true, opacity: theme === 'standard' ? 0.16 : 0.4, depthWrite: false })),
      );
      halo.position.set(side * (W / 2 - 0.05), H / 2, -D / 2 + 0.08);
      halo.scale.set(0.5, H * 1.2, 1);
      this.group.add(halo);
    }
    const count = 13;
    for (let i = 0; i < count; i++) {
      const tone = look.led[i % look.led.length]!;
      const sprite = new Sprite(
        keep(new SpriteMaterial({ map: glowTexture, color: tone, blending: AdditiveBlending, transparent: true, depthWrite: false })),
      );
      const u = i / (count - 1);
      sprite.position.set((u - 0.5) * (W - 0.24), H - 0.2 - Math.sin(u * Math.PI) * 0.12, -D / 2 + 0.06);
      sprite.scale.setScalar(0.17);
      this.group.add(sprite);
      this.bulbs.push({ sprite, order: i });
    }

    this.addBalls(look, random, keep);
    this.addChute(look, keep, bar);
  }

  /** 床に敷きつめたカプセル玉 */
  private addBalls(
    look: ThemeLook,
    random: () => number,
    keep: <T extends { dispose(): void }>(item: T) => T,
  ): void {
    const total = 120;
    const balls = new InstancedMesh(
      keep(new SphereGeometry(0.062, 16, 12)),
      keep(new MeshPhysicalMaterial({ roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.2 })),
      total,
    );
    const m = new Matrix4();
    for (let i = 0; i < total; i++) {
      let x = 0;
      let z = 0;
      do {
        x = (random() - 0.5) * (ROOM.width - 0.16);
        z = (random() - 0.5) * (ROOM.depth - 0.16);
        // 真ん中は床を見せ、壁ぎわに寄せる
      } while ((x < -0.28 && z > 0.16) || (Math.abs(x) < 0.84 && z > -0.66));
      const s = 0.8 + random() * 0.45;
      m.makeScale(s, s, s).setPosition(x, 0.02 + random() * 0.035, z);
      balls.setMatrixAt(i, m);
      balls.setColorAt(i, new Color(look.balls[i % look.balls.length]!));
    }
    balls.receiveShadow = true;
    this.group.add(balls);
    keep(balls);
  }

  private addChute(
    look: ThemeLook,
    keep: <T extends { dispose(): void }>(item: T) => T,
    bar: (x: number, y: number, z: number, sx: number, sy: number, sz: number, m?: MeshStandardMaterial) => void,
  ): void {
    const w = 0.7;
    const d = 0.66;
    const x0 = -ROOM.width / 2 + w / 2 + 0.02;
    const z0 = ROOM.depth / 2 - d / 2 - 0.02;
    // 穴の中。奥の壁が明るく、手前ほど深く見えるように描く
    const inside = keep(
      paint(128, 128, (ctx) => {
        const g = ctx.createLinearGradient(0, 0, 0, 128);
        g.addColorStop(0, look.led[0]!);
        g.addColorStop(0.16, look.wallMid);
        g.addColorStop(0.62, '#3a1c55');
        g.addColorStop(1, '#1d0d30');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 128);
        for (const [x, turn] of [[0, 1], [128, -1]] as const) {
          const s = ctx.createLinearGradient(x, 0, x + turn * 26, 0);
          s.addColorStop(0, 'rgba(20,6,40,0.6)');
          s.addColorStop(1, 'rgba(20,6,40,0)');
          ctx.fillStyle = s;
          ctx.fillRect(0, 0, 128, 128);
        }
      }),
    );
    const lid = new Mesh(keep(new PlaneGeometry(w - 0.04, d - 0.04)), keep(new MeshBasicMaterial({ map: inside })));
    lid.rotation.x = -Math.PI / 2;
    lid.position.set(x0, 0.012, z0);
    this.group.add(lid);

    const acrylic = keep(
      new MeshPhysicalMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.17,
        roughness: 0.05,
        metalness: 0,
        side: DoubleSide,
        depthWrite: false,
      }),
    );
    const sheet = keep(new PlaneGeometry(1, 1));
    const tall = 0.36;
    const add = (x: number, z: number, width: number, turn: number) => {
      const mesh = new Mesh(sheet, acrylic);
      mesh.position.set(x, tall / 2, z);
      mesh.scale.set(width, tall, 1);
      mesh.rotation.y = turn;
      mesh.renderOrder = 3;
      this.group.add(mesh);
    };
    add(x0 + w / 2, z0, d, Math.PI / 2);
    add(x0, z0 - d / 2, w, 0);
    const edge = keep(new MeshStandardMaterial({ color: look.trim, roughness: 0.25, metalness: 0.7 }));
    bar(x0 + w / 2, tall, z0, 0.018, 0.018, d, edge);
    bar(x0, tall, z0 - d / 2, w, 0.018, 0.018, edge);
    const post = new Mesh(keep(new CylinderGeometry(0.013, 0.013, tall, 10)), edge);
    post.position.set(x0 + w / 2, tall / 2, z0 - d / 2);
    this.group.add(post);
  }

  /** 電球を流れるように光らせる。1秒3回を超える点滅はしない */
  update(time: number, excite: number, reduced: boolean): void {
    for (const { sprite, order } of this.bulbs) {
      const wave = reduced ? 0.6 : 0.5 + 0.5 * Math.sin(time * (2.6 + excite * 5) - order * 0.9);
      (sprite.material as SpriteMaterial).opacity = 0.35 + wave * (0.5 + excite * 0.15);
      sprite.scale.setScalar(0.12 + wave * (0.05 + excite * 0.07));
    }
  }

  dispose(): void {
    for (const item of this.disposables) item.dispose();
  }
}
