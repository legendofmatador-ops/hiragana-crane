import type { KanaId, MachineState, PlushState } from '../core/types';
import { CABINET_PALETTES, type CabinetPalette } from './palette';
import { drawPlushCanvas, drawTinyStar } from './plush';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'star' | 'heart' | 'dot';
}

interface SlipVisual {
  kanaId: KanaId;
  x: number;
  y: number;
  vy: number;
  life: number;
}

interface ProjectedPoint {
  readonly sx: number;
  readonly sy: number;
  readonly scale: number;
}

/**
 * 金属筐体クレーン機 × もこもこぬいぐるみを描く 2.5D Canvas レンダラー。
 * devicePixelRatio は仕様どおり最大2倍まで。
 */
export class CraneCanvasRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private width = 320;
  private height = 360;
  private timeSec = 0;
  private particles: Particle[] = [];
  private slips: SlipVisual[] = [];
  private reducedMotion = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2D context unavailable');
    this.ctx = context;

    if (typeof window !== 'undefined' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = mq.matches;
      mq.addEventListener?.('change', (e) => {
        this.reducedMotion = e.matches;
      });
    }
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    this.width = rect.width;
    this.height = rect.height;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  emitSparkles(normX: number, normY: number, normZ: number, count = 12): void {
    const p = this.project(normX, normY, normZ);
    const n = this.reducedMotion ? Math.min(4, count) : count;
    const colors = ['#ffd54f', '#ff7fb0', '#7ce0ff', '#a8f0b8', '#d4a6ff'];
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * Math.PI * 2 + (i % 3) * 0.2;
      const speed = 35 + (i % 5) * 18;
      this.particles.push({
        x: p.sx,
        y: p.sy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        size: 5 + (i % 4) * 2,
        life: 0,
        maxLife: 0.75 + (i % 3) * 0.18,
        color: colors[i % colors.length] ?? '#ffd54f',
        kind: i % 3 === 0 ? 'heart' : i % 2 === 0 ? 'star' : 'dot',
      });
    }
  }

  emitSlip(kanaId: KanaId, normX: number, normY: number, normZ: number): void {
    const p = this.project(normX, normY, normZ);
    this.slips.push({ kanaId, x: p.sx, y: p.sy, vy: -20, life: 0 });
    this.emitSparkles(normX, normY, normZ, 5);
  }

  render(machine: MachineState, deltaMs: number, inFever: boolean): void {
    this.resize();
    const dt = Math.min(deltaMs / 1000, 0.1);
    this.timeSec += dt;
    this.updateEffects(dt);

    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const pal = CABINET_PALETTES[machine.theme];

    ctx.clearRect(0, 0, w, h);

    // 1) 金属筐体の外枠とマーキー（上部ライト＋ボス台のかわいい悪役顔）
    this.drawCabinetShell(ctx, w, h, pal, machine.theme, inFever);

    // 2) 筐体内部の奥行き（背面・床・取り出し口）
    this.drawCabinetInterior(ctx, w, h, pal, machine.theme);

    // 3) 取り出し口（左手前 x=0, z=0）
    this.drawPrizeChute(ctx, pal);

    // 4) 天井レールとガントリーキャリッジ
    this.drawTopRails(ctx, pal, machine.arm.position.x, machine.arm.position.z);

    // 5) 床上の狙いシャドウ（子どもが位置を把握しやすいガイド）
    this.drawAimShadow(ctx, machine);

    // 6) ぬいぐるみを奥(z=1)から手前(z=0)へ描画（つかみ中の個体はアーム側で描く）
    const floorPlushes = machine.plushes
      .filter((p) => p.id !== machine.heldPlushId)
      .slice()
      .sort((a, b) => b.z - a.z);

    const heldPlush: PlushState | null =
      machine.heldPlushId !== null
        ? (machine.plushes.find((p) => p.id === machine.heldPlushId) ?? null)
        : null;

    const armZ = machine.arm.position.z;
    let armDrawn = false;

    for (const plush of floorPlushes) {
      if (!armDrawn && plush.z < armZ) {
        this.drawArmAndHeld(ctx, machine, heldPlush);
        armDrawn = true;
      }
      this.drawFloorPlush(ctx, plush, machine);
    }
    if (!armDrawn) {
      this.drawArmAndHeld(ctx, machine, heldPlush);
    }

    // 7) すべり落ち演出＆パーティクル
    this.drawEffects(ctx);

    // 8) ガラス表面のツヤ反射
    this.drawGlassSheen(ctx, w, h);
  }

  /** 正規化座標 (x:0..1, y:0..1, z:0..1) を画面座標へ投影 */
  private project(x: number, y: number, z: number): ProjectedPoint {
    const w = this.width;
    const h = this.height;
    const padX = Math.max(14, w * 0.045);
    const headerH = Math.max(40, h * 0.12);
    const bottomPad = Math.max(12, h * 0.035);

    const innerLeft = padX;
    const innerRight = w - padX;
    const innerW = innerRight - innerLeft;

    const floorFrontY = h - bottomPad - 10;
    const floorBackY = h * 0.56;
    const ceilingY = headerH + 22;

    // 奥に行くほど少し狭くなる遠近感（左右に余白を取り x=0 / x=1 でも爪が枠からはみ出さない）
    const depthShrink = 0.14 * z;
    const rowLeft = innerLeft + innerW * (depthShrink * 0.5) + innerW * 0.085;
    const rowWidth = innerW * (1 - depthShrink) * 0.83;

    const floorY = floorFrontY + (floorBackY - floorFrontY) * z;
    const ceilingAtZ = ceilingY + (14 * z);
    const sx = rowLeft + x * rowWidth;
    const sy = floorY - y * (floorY - ceilingAtZ);
    const scale = 1.0 - 0.16 * z;

    return { sx, sy, scale };
  }

  private drawCabinetShell(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    pal: CabinetPalette,
    theme: MachineState['theme'],
    inFever: boolean,
  ): void {
    const r = 20;
    // 外枠メタルグラデーション
    const metalGrad = ctx.createLinearGradient(0, 0, w, h);
    metalGrad.addColorStop(0, pal.frameTop);
    metalGrad.addColorStop(0.45, pal.frameMid);
    metalGrad.addColorStop(1, pal.frameDark);

    roundRect(ctx, 2, 2, w - 4, h - 4, r);
    ctx.fillStyle = metalGrad;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = pal.frameDark;
    ctx.stroke();

    // 内側ハイライトベゼル
    roundRect(ctx, 6, 6, w - 12, h - 12, r - 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 上部マーキーバー
    const headerH = Math.max(40, h * 0.12);
    const mqGrad = ctx.createLinearGradient(0, 8, 0, headerH);
    mqGrad.addColorStop(0, pal.marqueeGlow);
    mqGrad.addColorStop(1, pal.marqueeBg);
    roundRect(ctx, 12, 8, w - 24, headerH - 10, 12);
    ctx.fillStyle = mqGrad;
    ctx.fill();
    ctx.strokeStyle = pal.trimAccent;
    ctx.lineWidth = 2;
    ctx.stroke();

    // LED 電球（ゆったり点滅：3Hz 未満のやさしいリズム）
    const bulbCount = 9;
    const phase = this.reducedMotion ? 0 : Math.floor(this.timeSec * (inFever ? 2.4 : 1.4));
    for (let i = 0; i < bulbCount; i++) {
      const bx = 26 + ((w - 52) * i) / (bulbCount - 1);
      const by = 8 + (headerH - 10) * 0.5;
      // ボス台の中央にはにやり顔を描くので中央3灯は避ける
      if (theme === 'boss' && i >= 3 && i <= 5) continue;
      const lit = (i + phase) % 2 === 0;
      const col = pal.bulbColors[i % pal.bulbColors.length] ?? '#ffd56b';
      ctx.save();
      ctx.beginPath();
      ctx.arc(bx, by, lit ? 5.2 : 4.2, 0, Math.PI * 2);
      ctx.fillStyle = lit ? col : 'rgba(255,255,255,0.45)';
      ctx.fill();
      if (lit) {
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.arc(bx - 1.4, by - 1.4, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // ボス台の「怖すぎないイタズラ悪役」にやり顔＆小さな角
    if (theme === 'boss') {
      const cx = w / 2;
      const cy = 8 + (headerH - 10) * 0.52;
      ctx.save();
      // 小さな可愛い紫の角
      for (const dir of [-1, 1]) {
        ctx.fillStyle = '#d49eff';
        ctx.strokeStyle = '#5c3b8a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx + dir * 24, cy - 8);
        ctx.quadraticCurveTo(cx + dir * 32, cy - 22, cx + dir * 38, cy - 12);
        ctx.lineTo(cx + dir * 31, cy - 3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // いたずら目
      ctx.fillStyle = '#ffe580';
      ctx.beginPath();
      ctx.ellipse(cx - 12, cy - 3, 4.2, 3.6, -0.15, 0, Math.PI * 2);
      ctx.ellipse(cx + 12, cy - 3, 4.2, 3.6, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2d194d';
      ctx.beginPath();
      ctx.arc(cx - 11.5, cy - 3, 2, 0, Math.PI * 2);
      ctx.arc(cx + 11.5, cy - 3, 2, 0, Math.PI * 2);
      ctx.fill();
      // にやり笑顔（牙なし、やさしい悪役スマイル）
      ctx.strokeStyle = '#ffd5f2';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy + 1, 11, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawCabinetInterior(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    pal: CabinetPalette,
    theme: MachineState['theme'],
  ): void {
    const padX = Math.max(14, w * 0.045);
    const headerH = Math.max(40, h * 0.12);
    const bottomPad = Math.max(12, h * 0.035);
    const ix = padX;
    const iy = headerH + 4;
    const iw = w - padX * 2;
    const ih = h - headerH - bottomPad - 4;

    ctx.save();
    roundRect(ctx, ix, iy, iw, ih, 14);
    ctx.clip();

    // 背面パネル
    const backGrad = ctx.createLinearGradient(0, iy, 0, iy + ih * 0.6);
    backGrad.addColorStop(0, pal.backTop);
    backGrad.addColorStop(1, pal.backBottom);
    ctx.fillStyle = backGrad;
    ctx.fillRect(ix, iy, iw, ih);

    // 背景のやさしい星／水玉もよう
    ctx.fillStyle = theme === 'boss' ? 'rgba(220, 185, 255, 0.15)' : 'rgba(255, 165, 200, 0.16)';
    const cols = 6;
    const rows = 4;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = ix + ((c + (r % 2) * 0.5 + 0.3) * iw) / cols;
        const py = iy + 26 + r * ((ih * 0.48) / rows);
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 床面台形（z=1 が奥、z=0 が手前）
    const pFL = this.project(0, 0, 0);
    const pFR = this.project(1, 0, 0);
    const pBL = this.project(0, 0, 1);
    const pBR = this.project(1, 0, 1);

    const floorGrad = ctx.createLinearGradient(0, pBL.sy, 0, pFL.sy + 24);
    floorGrad.addColorStop(0, pal.floorTop);
    floorGrad.addColorStop(1, pal.floorBottom);

    ctx.beginPath();
    ctx.moveTo(ix, pBL.sy);
    ctx.lineTo(ix + iw, pBR.sy);
    ctx.lineTo(ix + iw, iy + ih);
    ctx.lineTo(ix, iy + ih);
    ctx.closePath();
    ctx.fillStyle = floorGrad;
    ctx.fill();

    // 奥行きガイドグリッド（位置合わせを直感的にする）
    ctx.strokeStyle = pal.gridLine;
    ctx.lineWidth = 1.2;
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const a = this.project(t, 0, 0);
      const b = this.project(t, 0, 1);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy + 14);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();

      const l = this.project(0, 0, t);
      const r2 = this.project(1, 0, t);
      ctx.beginPath();
      ctx.moveTo(l.sx - 12, l.sy);
      ctx.lineTo(r2.sx + 12, r2.sy);
      ctx.stroke();
    }

    // 奥壁の左右コーナー支柱（金属の奥行き感）
    ctx.strokeStyle = 'rgba(130, 145, 170, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pBL.sx - 10, iy);
    ctx.lineTo(pBL.sx - 10, pBL.sy);
    ctx.moveTo(pBR.sx + 10, iy);
    ctx.lineTo(pBR.sx + 10, pBR.sy);
    ctx.stroke();

    // プレイエリア枠の淡いハイライト
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.moveTo(pFL.sx, pFL.sy);
    ctx.lineTo(pFR.sx, pFR.sy);
    ctx.stroke();

    ctx.restore();

    // 内枠ライン
    roundRect(ctx, ix, iy, iw, ih, 14);
    ctx.strokeStyle = pal.frameDark;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  private drawPrizeChute(ctx: CanvasRenderingContext2D, pal: CabinetPalette): void {
    const p00 = this.project(0, 0, 0);
    const p10 = this.project(0.2, 0, 0);
    const p01 = this.project(0, 0, 0.24);
    const p11 = this.project(0.2, 0, 0.24);

    ctx.save();
    // とりだしぐちの落とし穴ボックス
    ctx.beginPath();
    ctx.moveTo(p01.sx - 6, p01.sy);
    ctx.lineTo(p11.sx, p11.sy);
    ctx.lineTo(p10.sx, p10.sy + 8);
    ctx.lineTo(p00.sx - 8, p00.sy + 8);
    ctx.closePath();
    ctx.fillStyle = pal.chuteFill;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = pal.chuteRim;
    ctx.stroke();

    // 穴の奥の影
    ctx.beginPath();
    ctx.moveTo(p01.sx - 1, p01.sy + 5);
    ctx.lineTo(p11.sx - 5, p11.sy + 5);
    ctx.lineTo(p10.sx - 6, p10.sy + 4);
    ctx.lineTo(p00.sx - 2, p00.sy + 4);
    ctx.closePath();
    ctx.fillStyle = 'rgba(42, 32, 60, 0.28)';
    ctx.fill();

    // 透明ガードパネルの前面ふち
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(p00.sx - 8, p00.sy - 14, p10.sx - p00.sx + 8, 5);
    ctx.restore();
  }

  private drawTopRails(
    ctx: CanvasRenderingContext2D,
    pal: CabinetPalette,
    armX: number,
    armZ: number,
  ): void {
    const leftRail = this.project(0, 1, armZ);
    const rightRail = this.project(1, 1, armZ);
    const railY = leftRail.sy;

    ctx.save();
    // 金属横レール
    const railGrad = ctx.createLinearGradient(0, railY - 6, 0, railY + 6);
    railGrad.addColorStop(0, pal.railLight);
    railGrad.addColorStop(0.5, '#ffffff');
    railGrad.addColorStop(1, pal.railDark);
    ctx.fillStyle = railGrad;
    ctx.fillRect(leftRail.sx - 10, railY - 5, rightRail.sx - leftRail.sx + 20, 10);
    ctx.strokeStyle = pal.railDark;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(leftRail.sx - 10, railY - 5, rightRail.sx - leftRail.sx + 20, 10);

    // 動くキャリッジ（金属ブロック）
    const topPos = this.project(armX, 1, armZ);
    const cw = 30 * topPos.scale;
    const ch = 16 * topPos.scale;
    roundRect(ctx, topPos.sx - cw / 2, topPos.sy - ch / 2, cw, ch, 6);
    ctx.fillStyle = pal.railLight;
    ctx.fill();
    ctx.strokeStyle = pal.railDark;
    ctx.lineWidth = 2;
    ctx.stroke();

    // キャリッジのアクセントランプ
    ctx.fillStyle = pal.trimAccent;
    ctx.beginPath();
    ctx.arc(topPos.sx, topPos.sy, 3.5 * topPos.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawAimShadow(ctx: CanvasRenderingContext2D, machine: MachineState): void {
    const { x, y, z } = machine.arm.position;
    const ground = this.project(x, 0, z);
    const r = Math.max(15, this.width * 0.068) * ground.scale;

    ctx.save();
    // 狙い位置のターゲットリング
    ctx.fillStyle = machine.isRescue
      ? 'rgba(255, 214, 70, 0.34)'
      : 'rgba(110, 68, 120, 0.22)';
    ctx.beginPath();
    ctx.ellipse(ground.sx, ground.sy + 4, r * (0.72 + 0.28 * (1 - y)), r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    // 移動中・狙い中は点線ガイドリングを表示
    if (
      machine.phase === 'aiming' ||
      machine.phase === 'moving_right' ||
      machine.phase === 'wait_up' ||
      machine.phase === 'moving_up'
    ) {
      ctx.strokeStyle = machine.isRescue ? '#ffbf2e' : 'rgba(255, 110, 165, 0.75)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.ellipse(ground.sx, ground.sy + 4, r * 1.05, r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** フック式は横1列に並んで間隔が狭いので、重なって文字が隠れないよう小さめにする */
  private plushRadius(machine: MachineState): number {
    const radius = Math.max(20, Math.min(34, this.width * 0.088));
    return machine.control === 'hook' ? radius * 0.72 : radius;
  }

  private drawFloorPlush(
    ctx: CanvasRenderingContext2D,
    plush: PlushState,
    machine: MachineState,
  ): void {
    const pos = this.project(plush.x + plush.sway, 0, plush.z);
    const baseRadius = this.plushRadius(machine);
    const radius = baseRadius * pos.scale;
    const bob =
      this.reducedMotion || machine.theme !== 'fever'
        ? 0
        : Math.sin(this.timeSec * 3.5 + plush.id) * 2;

    drawPlushCanvas(ctx, {
      x: pos.sx,
      y: pos.sy - radius * 0.72 + bob,
      radius,
      kanaId: plush.kanaId,
      isNew: plush.isNew,
      ringPhase: machine.control === 'hook' ? machine.ringPhase : null,
      showShadow: true,
      timeSec: this.timeSec,
    });
  }

  private drawArmAndHeld(
    ctx: CanvasRenderingContext2D,
    machine: MachineState,
    heldPlush: PlushState | null,
  ): void {
    const { x, y, z } = machine.arm.position;
    const topPos = this.project(x, 1, z);
    const tipPos = this.project(x, y, z);
    const scale = tipPos.scale;

    ctx.save();

    // 確定救済のときはやさしい虹色キラキラオーラ
    if (machine.isRescue) {
      const auraGrad = ctx.createRadialGradient(
        tipPos.sx,
        tipPos.sy,
        4,
        tipPos.sx,
        tipPos.sy,
        36 * scale,
      );
      auraGrad.addColorStop(0, 'rgba(255, 224, 102, 0.5)');
      auraGrad.addColorStop(1, 'rgba(255, 224, 102, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(tipPos.sx, tipPos.sy, 36 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // 伸縮する金属ケーブル／ポール
    const cableGrad = ctx.createLinearGradient(tipPos.sx - 4, 0, tipPos.sx + 4, 0);
    cableGrad.addColorStop(0, '#8d9db5');
    cableGrad.addColorStop(0.5, '#ffffff');
    cableGrad.addColorStop(1, '#7a8aa3');
    ctx.fillStyle = cableGrad;
    const rodW = Math.max(4, 6 * scale);
    ctx.fillRect(tipPos.sx - rodW / 2, topPos.sy, rodW, Math.max(0, tipPos.sy - topPos.sy));

    // つかんでいるぬいぐるみ（爪の内側に描く。releasing 中は取り出し口へふんわり落ちる）
    if (heldPlush) {
      const baseRadius = this.plushRadius(machine);
      const radius = baseRadius * scale;
      const sway = this.reducedMotion ? 0 : Math.sin(this.timeSec * 6) * 0.08;
      const baseOffsetY = machine.control === 'hook' ? radius * 1.15 : radius * 0.62;
      const dropExtra =
        machine.phase === 'releasing' ? machine.arm.open * (this.height * 0.16) : 0;
      const releaseAlpha =
        machine.phase === 'releasing' ? Math.max(0.25, 1 - machine.arm.open * 0.7) : 1;
      ctx.save();
      ctx.globalAlpha = releaseAlpha;
      drawPlushCanvas(ctx, {
        x: tipPos.sx,
        y: tipPos.sy + baseOffsetY + dropExtra,
        radius,
        kanaId: heldPlush.kanaId,
        isNew: heldPlush.isNew,
        ringPhase: machine.control === 'hook' ? 0 : null,
        showShadow: false,
        timeSec: this.timeSec,
        wobbleAngle: sway,
      });
      ctx.restore();
    }

    if (machine.control === 'hook') {
      this.drawHookTip(ctx, tipPos.sx, tipPos.sy, scale);
    } else {
      this.drawClawTip(ctx, tipPos.sx, tipPos.sy, scale, machine.arm.open, machine.theme);
    }

    ctx.restore();
  }

  private drawClawTip(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    scale: number,
    open: number,
    theme: MachineState['theme'],
  ): void {
    const spread = 0.25 + open * 0.65;
    const armLen = 28 * scale;

    // 左右のブラシドクローム爪
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(sx, sy + 4 * scale);
      ctx.rotate(dir * -spread);
      ctx.strokeStyle = theme === 'boss' ? '#d4bfff' : '#dce6f2';
      ctx.lineWidth = Math.max(4, 6.5 * scale);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(dir * armLen * 0.72, armLen * 0.52);
      ctx.lineTo(dir * armLen * 0.34, armLen * 1.12);
      ctx.stroke();

      ctx.strokeStyle = theme === 'boss' ? '#493570' : '#6f809c';
      ctx.lineWidth = Math.max(1.5, 2 * scale);
      ctx.stroke();

      // やわらかいピンク/パープルの滑り止めパッド先端
      ctx.fillStyle = theme === 'boss' ? '#c97dff' : '#ff7fb0';
      ctx.beginPath();
      ctx.arc(dir * armLen * 0.34, armLen * 1.12, 4.2 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 金属ヘッドキャップ
    const headGrad = ctx.createRadialGradient(sx - 4, sy - 4, 2, sx, sy, 14 * scale);
    headGrad.addColorStop(0, '#ffffff');
    headGrad.addColorStop(0.55, theme === 'boss' ? '#8c72bd' : '#c9d7e8');
    headGrad.addColorStop(1, theme === 'boss' ? '#443269' : '#7b8da8');
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, 12 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = theme === 'boss' ? '#2c1e4a' : '#637591';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  private drawHookTip(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    scale: number,
  ): void {
    ctx.save();
    // キャンディケイン風の光沢金属フック
    ctx.strokeStyle = '#ffbe3d';
    ctx.lineWidth = Math.max(4.5, 6.5 * scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx, sy + 18 * scale);
    ctx.arc(sx - 8 * scale, sy + 20 * scale, 8 * scale, 0, Math.PI * 1.15);
    ctx.stroke();

    ctx.strokeStyle = '#fff5cc';
    ctx.lineWidth = Math.max(1.5, 2.2 * scale);
    ctx.beginPath();
    ctx.moveTo(sx - 1, sy + 2);
    ctx.lineTo(sx - 1, sy + 17 * scale);
    ctx.stroke();

    // 付け根の金属丸キャップ
    ctx.fillStyle = '#e7eef8';
    ctx.strokeStyle = '#7b8da8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, 9 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private updateEffects(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
    }

    for (let i = this.slips.length - 1; i >= 0; i--) {
      const s = this.slips[i]!;
      s.life += dt;
      if (s.life >= 0.55) {
        this.slips.splice(i, 1);
        continue;
      }
      s.y += s.vy * dt;
      s.vy += 320 * dt;
    }
  }

  private drawEffects(ctx: CanvasRenderingContext2D): void {
    for (const s of this.slips) {
      const alpha = Math.max(0, 1 - s.life / 0.55);
      ctx.save();
      ctx.globalAlpha = alpha;
      drawPlushCanvas(ctx, {
        x: s.x,
        y: s.y,
        radius: 22,
        kanaId: s.kanaId,
        showShadow: false,
        wobbleAngle: Math.sin(s.life * 20) * 0.25,
      });
      ctx.restore();
    }

    for (const p of this.particles) {
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.kind === 'star') {
        drawTinyStar(ctx, p.x, p.y, p.size, p.color, '#ffffff');
      } else if (p.kind === 'heart') {
        ctx.fillStyle = p.color;
        ctx.translate(p.x, p.y);
        const s = p.size * 0.14;
        ctx.scale(s, s);
        ctx.beginPath();
        ctx.moveTo(0, 4);
        ctx.bezierCurveTo(-8, -4, -12, 4, 0, 12);
        ctx.bezierCurveTo(12, 4, 8, -4, 0, 4);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawGlassSheen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const padX = Math.max(14, w * 0.045);
    const headerH = Math.max(40, h * 0.12);
    const bottomPad = Math.max(12, h * 0.035);

    ctx.save();
    roundRect(ctx, padX, headerH + 4, w - padX * 2, h - headerH - bottomPad - 4, 14);
    ctx.clip();
    const sheen = ctx.createLinearGradient(0, 0, w * 0.55, h * 0.55);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
    sheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.06)');
    sheen.addColorStop(0.32, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
