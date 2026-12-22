import type { KanaId } from '../core/types';
import { CONFIG } from '../data/config';
import { getPlushPalette } from './palette';

const FONT_STACK = "'Hiragino Maru Gothic ProN', 'Yu Gothic UI', 'BIZ UDPGothic', sans-serif";

/** もこもこ雲形シルエットのパスを Canvas に描く */
function traceFluffyPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  lobes = 10,
): void {
  const steps = lobes * 10;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    // やわらかいもこもこの波。内側を十分大きく保って文字をつぶさない
    const bump = 1 + 0.085 * Math.sin(theta * lobes);
    const x = cx + Math.cos(theta) * rx * bump;
    const y = cy + Math.sin(theta) * ry * bump;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export interface DrawPlushCanvasOptions {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly kanaId: KanaId;
  readonly isNew?: boolean;
  /** フック式のリボン輪っか位相（-1〜1）。null なら描かない */
  readonly ringPhase?: number | null;
  readonly showShadow?: boolean;
  readonly timeSec?: number;
  readonly wobbleAngle?: number;
}

/**
 * 2D Canvas 上にもこもこひらがなぬいぐるみを描画する。
 * 字形がくっきり正しく読めることを最優先にする。
 */
export function drawPlushCanvas(
  ctx: CanvasRenderingContext2D,
  opts: DrawPlushCanvasOptions,
): void {
  const {
    x,
    y,
    radius: r,
    kanaId,
    isNew = false,
    ringPhase = null,
    showShadow = true,
    timeSec = 0,
    wobbleAngle = 0,
  } = opts;
  const pal = getPlushPalette(kanaId);

  ctx.save();
  ctx.translate(x, y);

  // 床のやわらかい影
  if (showShadow) {
    ctx.save();
    ctx.fillStyle = 'rgba(72, 38, 62, 0.2)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.82, r * 0.9, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (wobbleAngle !== 0) {
    ctx.rotate(wobbleAngle);
  }

  // フック式のリボン輪っか（頭の上にちょこんと付ける）
  if (ringPhase !== null) {
    drawHookRibbonCanvas(ctx, r, ringPhase, pal.ribbon, timeSec);
  }

  // 小さなもこもこ耳（ぬいぐるみの可愛さ演出、文字領域の外側）
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.fillStyle = pal.base;
    ctx.strokeStyle = pal.stroke;
    ctx.lineWidth = Math.max(1.5, r * 0.065);
    ctx.beginPath();
    ctx.ellipse(dir * r * 0.62, -r * 0.7, r * 0.26, r * 0.22, dir * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pal.light;
    ctx.beginPath();
    ctx.ellipse(dir * r * 0.62, -r * 0.7, r * 0.14, r * 0.11, dir * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // もこもこ本体（ふんわり立体グラデーション）
  const grad = ctx.createRadialGradient(-r * 0.28, -r * 0.32, r * 0.12, 0, 0, r * 1.15);
  grad.addColorStop(0, pal.light);
  grad.addColorStop(0.55, pal.base);
  grad.addColorStop(1, pal.shade);

  traceFluffyPath(ctx, 0, 0, r * 1.02, r * 0.96, 10);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = Math.max(1.8, r * 0.075);
  ctx.strokeStyle = pal.stroke;
  ctx.stroke();

  // ぬいぐるみのステッチ線（外周寄り）
  ctx.save();
  ctx.setLineDash([r * 0.12, r * 0.1]);
  ctx.lineWidth = Math.max(1, r * 0.035);
  ctx.strokeStyle = 'rgba(255,255,255,0.68)';
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.85, r * 0.8, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 中央のクリーム色フェイスバッジ（ひらがなの視認性を最優先！）
  ctx.save();
  ctx.fillStyle = pal.badge;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.02, r * 0.72, r * 0.68, 0, 0, Math.PI * 2);
  ctx.fill();

  // バッジ上部のほのかなツヤ
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.18, -r * 0.42, r * 0.24, r * 0.1, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // ぽっぺのチーク（文字の邪魔にならない左右下部）
  ctx.fillStyle = 'rgba(255, 130, 165, 0.34)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.56, r * 0.24, r * 0.13, r * 0.08, 0, 0, Math.PI * 2);
  ctx.ellipse(r * 0.56, r * 0.24, r * 0.13, r * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();

  // くっきり読めるひらがな文字（白フチ＋濃いベリー色）
  ctx.save();
  const fontSize = Math.round(r * 1.06);
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2.5, r * 0.13);
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText(kanaId, 0, r * 0.06);
  ctx.fillStyle = pal.ink;
  ctx.fillText(kanaId, 0, r * 0.06);
  ctx.restore();

  // 未獲得バッジ（きらめく小さな星）
  if (isNew) {
    const pulse = 1 + 0.12 * Math.sin(timeSec * 4);
    drawTinyStar(ctx, r * 0.72, -r * 0.68, r * 0.28 * pulse, '#ffd447', '#b56c00');
  }

  ctx.restore();
}

/** フック式ぬいぐるみの回転リボン輪っかを描画 */
function drawHookRibbonCanvas(
  ctx: CanvasRenderingContext2D,
  r: number,
  ringPhase: number,
  ribbonColor: string,
  timeSec: number,
): void {
  const isFront = Math.abs(ringPhase) <= CONFIG.hook.ringWindow;
  // phase=0 で正面（丸く大きく開く）、±1 で横向き（細い楕円）
  const openness = Math.max(0.16, Math.cos(Math.min(1, Math.abs(ringPhase)) * Math.PI * 0.5));
  const ringY = -r * 1.24;
  const ringRx = r * 0.36 * openness;
  const ringRy = r * 0.34;

  ctx.save();
  // 正面タイミングのやわらかい光オーラ
  if (isFront) {
    const glowAlpha = 0.35 + 0.2 * Math.sin(timeSec * 6);
    ctx.strokeStyle = `rgba(255, 214, 70, ${glowAlpha})`;
    ctx.lineWidth = Math.max(4, r * 0.18);
    ctx.beginPath();
    ctx.ellipse(0, ringY, ringRx + r * 0.06, ringRy + r * 0.06, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 輪っか本体
  ctx.strokeStyle = isFront ? '#ffbf2e' : ribbonColor;
  ctx.lineWidth = Math.max(3, r * 0.13);
  ctx.beginPath();
  ctx.ellipse(0, ringY, ringRx, ringRy, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 内側ハイライト
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = Math.max(1, r * 0.045);
  ctx.beginPath();
  ctx.ellipse(0, ringY, Math.max(1, ringRx - r * 0.03), Math.max(1, ringRy - r * 0.03), 0, 0, Math.PI * 2);
  ctx.stroke();

  // 根元の小さなリボン結び
  ctx.fillStyle = ribbonColor;
  ctx.beginPath();
  ctx.ellipse(-r * 0.14, -r * 0.9, r * 0.15, r * 0.09, -0.35, 0, Math.PI * 2);
  ctx.ellipse(r * 0.14, -r * 0.9, r * 0.15, r * 0.09, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3f8';
  ctx.beginPath();
  ctx.arc(0, -r * 0.9, r * 0.075, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawTinyStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  fill: string,
  stroke: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? radius : radius * 0.48;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const px = Math.cos(angle) * rad;
    const py = Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, radius * 0.14);
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.restore();
}

/** SVG 用のもこもこ雲形パス文字列を生成 */
function buildFluffySvgPath(cx: number, cy: number, rx: number, ry: number, lobes = 10): string {
  const steps = lobes * 6;
  const pts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const bump = 1 + 0.08 * Math.sin(theta * lobes);
    const x = (cx + Math.cos(theta) * rx * bump).toFixed(2);
    const y = (cy + Math.sin(theta) * ry * bump).toFixed(2);
    pts.push(`${i === 0 ? 'M' : 'L'}${x} ${y}`);
  }
  return `${pts.join(' ')} Z`;
}

const FLUFFY_PATH_100 = buildFluffySvgPath(50, 54, 37, 34, 10);

export interface PlushSvgOptions {
  readonly caught?: boolean;
  readonly showNewStar?: boolean;
  readonly className?: string;
}

/**
 * ずかん・ポップアップ・タイトル・結果画面向けの SVG ぬいぐるみを返す。
 */
export function createPlushSvg(kanaId: KanaId, opts: PlushSvgOptions = {}): string {
  const { caught = true, showNewStar = false, className = 'plush-svg' } = opts;
  const pal = getPlushPalette(kanaId);
  const gradId = `pg-${kanaId.charCodeAt(0)}-${caught ? 'c' : 's'}`;

  if (!caught) {
    // 未獲得のシルエット（やさしい影のもこもこ）
    return `
      <svg class="${className}" viewBox="0 0 100 100" aria-hidden="true">
        <ellipse cx="28" cy="28" rx="9" ry="7.5" transform="rotate(-24 28 28)" fill="#dec8d6" />
        <ellipse cx="72" cy="28" rx="9" ry="7.5" transform="rotate(24 72 28)" fill="#dec8d6" />
        <path d="${FLUFFY_PATH_100}" fill="#e6d4e0" stroke="#c8aec0" stroke-width="2.5" stroke-dasharray="4 3" />
        <text x="50" y="61" text-anchor="middle" font-size="30" font-weight="700" fill="#b495aa"
          font-family="${FONT_STACK}">？</text>
      </svg>
    `.trim();
  }

  return `
    <svg class="${className}" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="${gradId}" cx="35%" cy="32%" r="72%">
          <stop offset="0%" stop-color="${pal.light}" />
          <stop offset="56%" stop-color="${pal.base}" />
          <stop offset="100%" stop-color="${pal.shade}" />
        </radialGradient>
      </defs>
      <ellipse cx="27" cy="27" rx="9.5" ry="8" transform="rotate(-25 27 27)" fill="${pal.base}" stroke="${pal.stroke}" stroke-width="2.6" />
      <ellipse cx="27" cy="27" rx="5" ry="4" transform="rotate(-25 27 27)" fill="${pal.light}" />
      <ellipse cx="73" cy="27" rx="9.5" ry="8" transform="rotate(25 73 27)" fill="${pal.base}" stroke="${pal.stroke}" stroke-width="2.6" />
      <ellipse cx="73" cy="27" rx="5" ry="4" transform="rotate(25 73 27)" fill="${pal.light}" />
      <path d="${FLUFFY_PATH_100}" fill="url(#${gradId})" stroke="${pal.stroke}" stroke-width="3" />
      <ellipse cx="50" cy="54" rx="31" ry="28" fill="none" stroke="rgba(255,255,255,0.72)" stroke-width="1.6" stroke-dasharray="4 3.5" />
      <ellipse cx="50" cy="55" rx="26" ry="24" fill="${pal.badge}" />
      <ellipse cx="43" cy="39" rx="9" ry="3.6" transform="rotate(-12 43 39)" fill="rgba(255,255,255,0.8)" />
      <ellipse cx="29" cy="62" rx="4.5" ry="2.8" fill="rgba(255,130,165,0.38)" />
      <ellipse cx="71" cy="62" rx="4.5" ry="2.8" fill="rgba(255,130,165,0.38)" />
      <text x="50" y="65.5" text-anchor="middle" font-size="38" font-weight="700"
        fill="${pal.ink}" stroke="#ffffff" stroke-width="4.5" paint-order="stroke"
        font-family="${FONT_STACK}">${kanaId}</text>
      ${
        showNewStar
          ? `<polygon points="82,12 85,19 93,20 87,25 89,33 82,29 75,33 77,25 71,20 79,19" fill="#ffd447" stroke="#b56c00" stroke-width="1.6" />`
          : ''
      }
    </svg>
  `.trim();
}
