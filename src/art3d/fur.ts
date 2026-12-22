/** 毛の表現。同じ立体を少しずつ外へふくらませて何層も重ね、毛の断面だけを残して描く */
import {
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  ShaderMaterial,
  Vector3,
  Vector4,
  type BufferGeometry,
} from 'three';

export const MAX_SHELLS = 26;

export interface FurLights {
  readonly sky: Color;
  readonly ground: Color;
  readonly key: Color;
  readonly rimLeft: Color;
  readonly rimRight: Color;
}

export function furGeometry(base: BufferGeometry): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute('position', base.getAttribute('position'));
  geometry.setAttribute('normal', base.getAttribute('normal'));
  const shells = new Float32Array(MAX_SHELLS).map((_, i) => i);
  geometry.setAttribute('aShell', new InstancedBufferAttribute(shells, 1));
  geometry.instanceCount = MAX_SHELLS;
  return geometry;
}

/** 体の変形（へこみ・つぶれ・しなり）。毛と土台で同じ式を使う */
const DEFORM = /* glsl */ `
  uniform vec4 uPinch;   // xyz: つかまれた点（体の座標） w: 強さ
  uniform vec3 uSag;     // つかまれた点から離れた部分が流れる向き
  uniform float uSquash; // 正で縦につぶれる
  vec3 deform(vec3 p) {
    vec3 q = p;
    float s = uSquash;
    q.y = (q.y + 0.5) * (1.0 - s) - 0.5;
    q.xz *= 1.0 + s * 0.55;
    vec3 toPinch = q - uPinch.xyz;
    float near = exp(-dot(toPinch.xy, toPinch.xy) * 9.0);
    q.x -= toPinch.x * near * uPinch.w * 0.34;
    q.z *= 1.0 + near * uPinch.w * 0.22;
    float far = clamp(uPinch.y - q.y, 0.0, 1.2);
    q += uSag * far * far * uPinch.w;
    return q;
  }
`;

export function furMaterial(lights: FurLights): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uBase: { value: new Color('#ff9cc6') },
      uTip: { value: new Color('#ffe3f0') },
      uRoot: { value: new Color('#c04a80') },
      uShells: { value: MAX_SHELLS },
      uLength: { value: 0.056 },
      uFlow: { value: new Vector3(0, -0.5, 0) },
      uPinch: { value: new Vector4(0, 0.5, 0, 0) },
      uSag: { value: new Vector3() },
      uSquash: { value: 0 },
      uSeed: { value: 0 },
      uGlow: { value: 0 },
      uSky: { value: lights.sky },
      uGround: { value: lights.ground },
      uKey: { value: lights.key },
      uRimL: { value: lights.rimLeft },
      uRimR: { value: lights.rimRight },
    },
    vertexShader: /* glsl */ `
      attribute float aShell;
      uniform float uShells, uLength, uSeed;
      uniform vec3 uFlow;
      ${DEFORM}
      varying vec3 vBase, vNormalW, vView, vWorld;
      varying float vT;
      vec3 tuft(vec3 p) {
        p = p * 8.5 + uSeed;
        return vec3(sin(p.y * 1.3 + sin(p.z * 1.7)), sin(p.z * 1.1 + sin(p.x * 1.9)), sin(p.x * 1.2 + sin(p.y * 1.5)));
      }
      void main() {
        float t = min(aShell / max(uShells - 1.0, 1.0), 1.0);
        vT = t;
        vBase = position;
        vec3 n = normalize(normal);
        // 毛並み：根元は表面に垂直、先へ行くほど流れとくせ毛の向きに寝る
        vec3 dir = n + (tuft(position) * 0.62 + uFlow) * t;
        vec3 p = deform(position) + normalize(dir) * uLength * t;
        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorld = world.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normalize(n + (tuft(position) * 0.3 + uFlow * 0.4) * t));
        vView = cameraPosition - world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBase, uTip, uRoot, uSky, uGround, uKey, uRimL, uRimR;
      uniform float uSeed, uGlow;
      varying vec3 vBase, vNormalW, vView, vWorld;
      varying float vT;
      vec3 hash3(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.xxy + p.yxx) * p.zyx);
      }
      void main() {
        vec3 g = vBase * 86.0;
        vec3 cell = floor(g);
        vec3 h = hash3(cell + 57.0 + uSeed);
        if (vT > 0.001) {
          float d = length(fract(g) - 0.5 - (h - 0.5) * 0.42);
          float tall = 0.5 + 0.5 * h.y;
          float r = 0.66 * (1.0 - pow(vT / tall, 1.6));
          if (vT > tall || d > r) discard;
        }
        vec3 n = normalize(vNormalW);
        vec3 v = normalize(vView);
        float wrap = clamp(dot(n, normalize(vec3(0.25, 0.9, 0.55))) * 0.62 + 0.38, 0.0, 1.0);
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        vec3 tint = mix(uRoot, uBase, smoothstep(0.0, 0.45, vT));
        tint = mix(tint, uTip, smoothstep(0.45, 1.0, vT) * 0.72);
        tint *= 0.94 + h.z * 0.12;
        vec3 light = mix(uGround, uSky, n.y * 0.5 + 0.5) + uKey * wrap;
        vec3 col = tint * light * mix(0.6, 1.0, pow(vT, 0.7));
        // 線の芯を明るく、わきを暗くして、重なった線や輪の形を読みやすくする
        col *= mix(0.62, 1.1, smoothstep(-0.02, 0.075, vBase.z));
        // 逆光で毛先が光る
        float rim = pow(1.0 - ndv, 2.4) * (0.25 + 0.75 * vT);
        col += rim * (uRimL * clamp(0.35 - n.x, 0.0, 1.2) + uRimR * clamp(0.35 + n.x, 0.0, 1.2));
        // 床に近いところは暗くして、置いてある感じを出す
        col *= mix(0.62, 1.0, smoothstep(0.0, 0.34, vWorld.y));
        col += uGlow * uTip * 0.35;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
