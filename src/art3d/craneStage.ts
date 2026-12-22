/** 台の中を3Dで描く。位置と結果はエンジンの状態に従い、揺れや弾みだけをここで足す */
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  Quaternion,
  Euler,
  Scene,
  ShaderMaterial,
  SpotLight,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { KanaId, MachineState } from '../core/types';
import { CONFIG } from '../data/config';
import { AimGuide } from './aimGuide';
import { Cabinet, glowTexture, LOOKS, ROOM } from './cabinet';
import { Claw } from './claw';
import { FRAMES } from './frames';
import { MAX_SHELLS } from './fur';
import { PLUSH_SIZE, PlushActor } from './plushActor';

const ARM_TOP = ROOM.height - 0.12;
const HEAD_HIGH = 2.36;
const HEAD_LOW = 0.98;
const GRIP_DROP = 0.56;
/** 見る人の目の高さと、ガラスからの距離 */
const EYE = { y: 3.7, distance: 4.6 } as const;
/** 奥へ動かすときは、本物の台で横から覗き込むように右へ回り込む */
const PEEK = { up: 1.75, lever: 1.05 } as const;
const REVEAL_DEPTH = 2.7;
const MAX_SPARKS = 220;

/**
 * 取り出し口の上（0, 0）からの位置。必ず一直線の式にし、左右と奥行きの倍率も近づける。
 * 途中で傾きを変えると、一定の速さで動かしてもアームの速さが急に変わって見える。
 */
const worldX = (x: number) => -0.7 + x * 1.5;
const worldZ = (z: number) => 0.56 - z * 1.35;

interface Spark {
  readonly position: Vector3;
  readonly velocity: Vector3;
  readonly color: Color;
  life: number;
  span: number;
  size: number;
}

export class CraneStage {
  /** 枠の画像と3Dの窓を重ねた箱 */
  readonly element = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly frame = document.createElement('img');
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 0.1, 30);
  private readonly claw = new Claw();
  private readonly key: SpotLight;
  private readonly fill = new DirectionalLight('#ffffff', 0.5);
  private readonly ambient = new AmbientLight('#ffffff', 0.5);
  private readonly actors = new Map<string, PlushActor>();
  /** 演出中で、もうエンジンの一覧にいないぬいぐるみ */
  private readonly extras = new Set<PlushActor>();
  private cabinet: Cabinet | null = null;
  private lookKey = '';
  /** 大写しを片づけ始めてからの秒数 */
  private revealLeave = 0;
  /** 画面が押されたので、大写しを出さずに（出ていれば片づけて）進む */
  private isRevealSkipped = false;
  private heldKey: string | null = null;
  private lastPhase: MachineState['phase'] = 'idle';
  private time = 0;
  private armSway = 0;
  private armSwayVelocity = 0;
  private readonly armBefore = new Vector3();
  private readonly armVelocity = new Vector3();
  private excite = 0;
  private shake = 0;
  private zoom = 0;
  private lookX = 0;
  private peek = 0;
  private readonly aim = new AimGuide();
  private readonly sparks: Spark[] = [];
  private readonly sparkGeometry = new BufferGeometry();
  private readonly rays: Mesh;
  private readonly sparkScale: { value: number };
  private readonly revealRoot = new Group();
  private shells = MAX_SHELLS - 2;
  private ratio = Math.min(window.devicePixelRatio || 1, 2);
  private slow = 0;
  private lastFrameAt = 0;
  private width = 0;
  private height = 0;
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor() {
    this.element.className = 'crane-3d';
    this.canvas.className = 'crane-3d__view';
    this.frame.className = 'crane-3d__frame';
    this.frame.alt = '';
    this.frame.draggable = false;
    this.element.append(this.canvas, this.frame);
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    pmrem.dispose();

    this.key = new SpotLight('#fff4e6', 26, 8, 0.62, 0.7, 1.6);
    this.key.position.set(0.35, 4.3, 1.9);
    this.key.target.position.set(0, 0, -0.05);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.bias = -0.002;
    this.key.shadow.radius = 5;
    this.fill.position.set(-1, 1.4, 3);
    this.scene.add(this.key, this.key.target, this.fill, this.ambient);
    this.scene.add(this.aim.group, this.claw.gantry, this.claw.carriage, this.claw.cable, this.claw.head);

    this.sparkGeometry.setAttribute('position', new BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3));
    this.sparkGeometry.setAttribute('color', new BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3));
    this.sparkGeometry.setAttribute('aSize', new BufferAttribute(new Float32Array(MAX_SPARKS), 1));
    const points = new Points(
      this.sparkGeometry,
      new ShaderMaterial({
        uniforms: { uMap: { value: glowTexture }, uScale: { value: 1 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: `attribute float aSize; attribute vec3 color; varying vec3 vColor; uniform float uScale;
          void main(){ vColor=color; vec4 p=modelViewMatrix*vec4(position,1.0); gl_PointSize=aSize*uScale/-p.z; gl_Position=projectionMatrix*p; }`,
        fragmentShader: `uniform sampler2D uMap; varying vec3 vColor;
          void main(){ vec2 q=abs(gl_PointCoord-0.5); float star=max(0.0,1.0-(q.x*q.y*90.0+length(q)*2.1)); float a=max(star,texture2D(uMap,gl_PointCoord).a*0.5); gl_FragColor=vec4(vColor*a,a); }`,
      }),
    );
    this.sparkScale = (points.material as ShaderMaterial).uniforms.uScale as { value: number };
    points.frustumCulled = false;
    points.renderOrder = 6;
    this.scene.add(points);

    // 取れたぬいぐるみの後ろで回る光
    this.rays = new Mesh(
      new PlaneGeometry(4, 4),
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uColor: { value: new Color('#ffd98a') } },
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv-0.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `varying vec2 vUv; uniform float uTime,uPower; uniform vec3 uColor;
          void main(){ float r=length(vUv)*2.0; float a=atan(vUv.y,vUv.x); float beam=0.5+0.5*sin(a*12.0+uTime*1.4); beam*=0.6+0.4*sin(a*7.0-uTime);
          float f=(beam*0.55+0.6*exp(-r*3.2))*smoothstep(1.0,0.1,r)*uPower; gl_FragColor=vec4(uColor*f,f); }`,
      }),
    );
    this.rays.renderOrder = 4;
    this.rays.visible = false;
    this.camera.add(this.revealRoot, this.rays);
    this.scene.add(this.camera);
  }

  /** 台を選び直したとき。前の演出を残さない */
  reset(): void {
    for (const actor of [...this.actors.values(), ...this.extras]) this.remove(actor);
    this.actors.clear();
    this.extras.clear();
    this.heldKey = null;
    this.lookKey = '';
    this.sparks.length = 0;
    this.excite = 0;
    this.shake = 0;
  }

  /** 取れた文字の大写しを、すぐに終わらせる */
  skipReveal(): void {
    this.isRevealSkipped = true;
  }

  emitSparkles(x: number, y: number, z: number, count = 12): void {
    this.burst(new Vector3(worldX(x), this.headY(y) - 0.3, worldZ(z)), count, 1);
  }

  /** ぬいぐるみを落としたとき。落下そのものは render が検出する */
  emitSlip(_kana: KanaId, x: number, y: number, z: number): void {
    this.shake = 0.5;
    this.emitSparkles(x, y, z, 6);
  }

  render(machine: MachineState, deltaMs: number, inFever: boolean): void {
    this.resize();
    this.adaptQuality();
    const dt = Math.min(deltaMs / 1000, 0.1);
    this.time += dt;
    this.syncTheme(machine);
    this.syncActors(machine);
    this.moveArm(machine, dt);

    const steps = Math.max(1, Math.ceil(dt / (1 / 90)));
    for (let i = 0; i < steps; i++) this.simulate(machine, dt / steps, inFever);
    this.updateSparks(dt);
    this.excite = Math.max(0, this.excite - dt * 0.6);
    this.cabinet?.update(this.time, Math.max(this.excite, inFever ? 0.7 : 0), this.reduced.matches);
    this.placeCamera(machine, dt);
    const targetKey = this.updateAim(machine);

    const all = [...this.actors.values(), ...this.extras];
    const busy = all.length > 7 ? 0.7 : 1;
    for (const actor of all) {
      // 真下にいるぬいぐるみが光って教える
      const isTarget = targetKey !== null && this.actors.get(targetKey) === actor;
      const reveal = actor.mode === 'reveal' ? 0.32 : isTarget ? 0.1 + Math.sin(this.time * 7) * 0.06 : 0;
      actor.setExcited(isTarget && actor.mode === 'floor', dt);
      const shells = actor.mode === 'reveal' || actor.mode === 'held' ? this.shells : this.shells * busy;
      actor.updateLook(dt, Math.max(9, Math.round(shells)), reveal);
      actor.ring.visible = machine.control === 'hook' && actor.mode !== 'reveal' && actor.mode !== 'chute';
      actor.ring.rotation.y = actor.mode === 'held' ? 0 : (machine.ringPhase ?? 0) * 1.45;
      actor.ring.scale.setScalar(Math.abs(machine.ringPhase ?? 1) < 0.5 ? 1.18 : 1);
    }
    this.renderer.render(this.scene, this.camera);
    this.lastPhase = machine.phase;
  }

  /** アームの真下の目印を動かし、狙いが合っているぬいぐるみの鍵を返す */
  private updateAim(machine: MachineState): string | null {
    const { phase, arm } = machine;
    const aiming = ['idle', 'moving_right', 'wait_up', 'moving_up', 'aiming', 'descending'].includes(phase);
    let best: { key: string; d: number } | null = null;
    if (aiming && phase !== 'idle') {
      for (const p of machine.plushes) {
        const d = Math.hypot(p.x + p.sway - arm.position.x, p.z - arm.position.z);
        if (d <= CONFIG.machines[machine.theme].hitRadius && (!best || d < best.d)) {
          best = { key: `${machine.id}:${p.id}:${p.kanaId}`, d };
        }
      }
    }
    const head = this.claw.head.position;
    this.aim.update(worldX(arm.position.x), worldZ(arm.position.z), head.y - 0.5, aiming, best !== null, {
      x: phase === 'aiming' || phase === 'moving_right',
      z: phase === 'aiming' || phase === 'wait_up' || phase === 'moving_up',
    });
    return best?.key ?? null;
  }

  // ───── 状態の取り込み ─────

  private headY(y: number): number {
    return HEAD_LOW + (HEAD_HIGH - HEAD_LOW) * y;
  }

  private syncTheme(machine: MachineState): void {
    const key = machine.theme;
    this.claw.setHook(machine.control === 'hook');
    if (this.lookKey === key) return;
    this.lookKey = key;
    if (this.cabinet) {
      this.scene.remove(this.cabinet.group);
      this.cabinet.dispose();
    }
    const look = LOOKS[machine.theme];
    this.cabinet = new Cabinet(machine.theme);
    this.scene.add(this.cabinet.group);
    const art = FRAMES[machine.theme];
    this.frame.src = art.src;
    // 枠の縁の下へ少しもぐらせて、すき間が出ないようにする
    this.canvas.style.left = `${art.left - 0.8}%`;
    this.canvas.style.top = `${art.top - 0.8}%`;
    this.canvas.style.width = `${100 - art.left - art.right + 1.6}%`;
    this.canvas.style.height = `${100 - art.top - art.bottom + 1.6}%`;
    this.claw.metal.color.set(look.metal);
    this.scene.background = new Color(look.wallTop);
    this.scene.environmentIntensity = machine.theme === 'standard' ? 0.75 : 0.5;
    this.key.intensity = machine.theme === 'standard' ? 24 : 34;
    this.ambient.intensity = machine.theme === 'standard' ? 0.55 : 0.3;
    this.fill.intensity = machine.theme === 'standard' ? 0.7 : 0.35;
  }

  private syncActors(machine: MachineState): void {
    const lights = LOOKS[machine.theme].lights;
    const seen = new Set<string>();
    let held: string | null = null;
    for (const plush of machine.plushes) {
      const key = `${machine.id}:${plush.id}:${plush.kanaId}`;
      seen.add(key);
      let actor = this.actors.get(key);
      if (!actor) {
        actor = new PlushActor(plush.kanaId, plush.id, lights);
        this.actors.set(key, actor);
        this.scene.add(actor.group);
        if (machine.id === 'fever' && machine.phase !== 'idle') actor.squash.value = 0.3;
      }
      actor.home.set(worldX(plush.x + plush.sway), 0, worldZ(plush.z));
      if (plush.id === machine.heldPlushId) held = key;
    }

    if (held !== this.heldKey) {
      const before = this.heldKey ? this.actors.get(this.heldKey) : undefined;
      if (before?.mode === 'held') {
        // 途中で落とした：放り出して、元の場所へ転がす
        before.setMode('falling');
        before.velocity.set(this.armVelocity.x * 0.5 + 0.25, 0.7, 0.25);
      }
      const next = held ? this.actors.get(held) : undefined;
      if (next) {
        next.setMode('held');
        next.pinch.velocity += 9;
        next.squash.velocity += 2.4;
        next.swingX.velocity += 1.6;
        next.swingZ.velocity += Math.sin(this.time * 13) * 2.6;
        this.shake = 0.35;
      }
      this.heldKey = held;
    }

    for (const [key, actor] of this.actors) {
      if (seen.has(key)) continue;
      this.actors.delete(key);
      if (actor.mode === 'chute' || actor.mode === 'reveal') this.extras.add(actor);
      else this.remove(actor);
    }

    // 取り出し口の上で放した瞬間
    const releasing = machine.phase === 'releasing' && this.lastPhase !== 'releasing';
    const winner = this.heldKey ? this.actors.get(this.heldKey) : undefined;
    if (releasing && winner?.mode === 'held') {
      winner.setMode('chute');
      this.isRevealSkipped = false;
      winner.velocity.set(0, 0.2, 0);
      this.excite = 1;
    }
  }

  private remove(actor: PlushActor): void {
    actor.group.removeFromParent();
    actor.dispose();
  }

  // ───── 動き ─────

  private moveArm(machine: MachineState, dt: number): void {
    const { x, y, z } = machine.arm.position;
    const now = new Vector3(worldX(x), this.headY(y), worldZ(z));
    if (dt > 0) {
      const velocity = now.clone().sub(this.armBefore).divideScalar(dt).clampLength(0, 4);
      const pull = (velocity.x - this.armVelocity.x) * -0.35;
      this.armSwayVelocity += pull - (this.armSway * 60 + this.armSwayVelocity * 3.2) * dt;
      this.armSway += this.armSwayVelocity * dt;
      this.armVelocity.copy(velocity);
    }
    this.armBefore.copy(now);
    const holding = this.heldKey !== null && machine.phase !== 'releasing';
    const open = holding ? Math.max(machine.arm.open, 0.34) : machine.arm.open;
    this.claw.update(new Vector3(now.x, ARM_TOP, now.z), now.y, open, this.reduced.matches ? 0 : this.armSway);
  }

  private simulate(machine: MachineState, dt: number, inFever: boolean): void {
    const head = this.claw.head.position;
    // 降りてきたアームがまわりのぬいぐるみを押しのける
    const pressing = machine.phase === 'descending' && head.y < 1.05;
    for (const actor of [...this.actors.values(), ...this.extras]) {
      if (actor.mode === 'held') this.simulateHeld(actor, machine, dt);
      else if (actor.mode === 'chute') this.simulateChute(actor, dt, inFever);
      else if (actor.mode === 'reveal') this.simulateReveal(actor, dt, machine.phase === 'releasing');
      else {
        if (pressing) actor.shove(head, dt * 9);
        if (actor.updateFree(dt) === 'landed') {
          this.shake = 0.8;
          for (const other of this.actors.values()) if (other !== actor) other.shove(actor.group.position, 1.5);
          this.burst(actor.group.position, 7, 0.6);
        }
      }
    }
  }

  private simulateHeld(actor: PlushActor, machine: MachineState, dt: number): void {
    actor.modeTime += dt;
    const isHook = machine.control === 'hook';
    const head = this.claw.head.position;
    const drop = isHook ? 0.5 : GRIP_DROP;
    // 振り子：アームが動くと遅れてついてくる
    const calm = this.reduced.matches ? 0.2 : 1;
    // 持ち上げの間は「落ちそう」に見える細かな揺れを足す
    const nervous = machine.phase === 'lifting' ? Math.sin(actor.modeTime * 15) * 0.09 : 0;
    const swingZ = actor.swingZ.step((this.armVelocity.x * -0.34 + nervous) * calm, dt);
    const swingX = actor.swingX.step(this.armVelocity.z * 0.3 * calm, dt);
    actor.pinch.step(1, dt);
    actor.squash.step(this.armVelocity.y * -0.05 - 0.05, dt);
    actor.group.rotation.set(-0.08 + swingX * 0.9, Math.sin(actor.modeTime * 1.6) * 0.32, swingZ * 0.95);
    const target = new Vector3(
      head.x + Math.sin(swingZ) * drop,
      head.y - Math.cos(swingZ) * drop,
      head.z - Math.sin(swingX) * drop,
    );
    // つかんだ直後は、床の位置からすっと引き寄せる
    actor.group.position.lerp(target, 1 - Math.exp(-dt * (8 + actor.modeTime * 60)));
  }

  private simulateChute(actor: PlushActor, dt: number, inFever: boolean): void {
    actor.modeTime += dt;
    actor.velocity.y -= 8.5 * dt;
    actor.group.position.addScaledVector(actor.velocity, dt);
    actor.group.rotation.x += dt * 2.6;
    actor.group.rotation.z += dt * 1.4;
    actor.pinch.step(0, dt);
    actor.squash.step(-0.12, dt);
    if (actor.group.position.y > -0.25) return;
    if (!actor.group.visible) {
      this.finish(actor);
      return;
    }
    this.shake = 1;
    this.burst(new Vector3(worldX(0), 0.25, worldZ(0)), inFever ? 26 : 46, 1.7);
    if (inFever || this.isRevealSkipped) {
      actor.group.visible = false;
      this.finish(actor);
      return;
    }
    // 画面の手前に大きく登場させる
    actor.setMode('reveal');
    this.revealRoot.add(actor.group);
    actor.group.position.set(-0.4, -0.9, -REVEAL_DEPTH);
    actor.velocity.set(0, 0, 0);
    actor.squash.value = 0.3;
  }

  private simulateReveal(actor: PlushActor, dt: number, isReading: boolean): void {
    // 文字の読み上げが終わる（releasing が明ける）までは、大写しのまま待つ
    const canLeave = this.isRevealSkipped || (actor.modeTime >= 1.7 && !isReading);
    this.revealLeave = canLeave ? this.revealLeave + dt : 0;
    actor.modeTime += dt;
    const t = actor.modeTime;
    const grow = Math.min(t / 0.42, 1);
    const leave = this.revealLeave / 0.3;
    // 行きすぎてから戻る動き
    const back = 1 + 2.4 * (grow - 1) ** 3 + 1.4 * (grow - 1) ** 2;
    const size = PLUSH_SIZE * (0.35 + 0.9 * back) * (1 - Math.min(leave, 1) ** 2);
    actor.group.scale.setScalar(Math.max(size, 0.001));
    const target = new Vector3(0, 0.02 + Math.sin(t * 5) * 0.03, -REVEAL_DEPTH);
    actor.group.position.lerp(target, 1 - Math.exp(-dt * 9));
    const spin = (1 - Math.min(t / 0.75, 1)) ** 2 * Math.PI * 2.2;
    actor.group.quaternion.slerp(
      new Quaternion().setFromEuler(new Euler(Math.sin(t * 5) * 0.06, spin + Math.sin(t * 3) * 0.22, Math.sin(t * 6) * 0.1)),
      1 - Math.exp(-dt * 26),
    );
    actor.squash.step(Math.sin(t * 10) * 0.05, dt);
    const uniforms = (this.rays.material as ShaderMaterial).uniforms;
    this.rays.visible = true;
    uniforms.uTime!.value = this.time;
    uniforms.uPower!.value = grow * (1 - Math.min(leave, 1)) * 0.85;
    if (leave >= 1) {
      this.rays.visible = false;
      this.finish(actor);
    }
  }

  /** 演出を終えたぬいぐるみを片づける。エンジンの一覧にまだいる間は隠すだけ */
  private finish(actor: PlushActor): void {
    actor.group.visible = false;
    if (this.extras.delete(actor)) this.remove(actor);
  }

  // ───── 光の粒 ─────

  private burst(at: Vector3, count: number, power: number): void {
    const n = this.reduced.matches ? Math.ceil(count / 4) : count;
    const tones = ['#ffd34d', '#ff7fc0', '#7fe3ff', '#c59bff', '#ffffff'];
    for (let i = 0; i < n && this.sparks.length < MAX_SPARKS; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = 0.5 + Math.random() * 1.5;
      this.sparks.push({
        position: at.clone(),
        velocity: new Vector3(Math.cos(a) * (0.3 + Math.random()), up, Math.sin(a) * 0.7).multiplyScalar(power),
        color: new Color(tones[i % tones.length]!),
        life: 0,
        span: 0.55 + Math.random() * 0.75,
        size: 0.08 + Math.random() * 0.13,
      });
    }
  }

  private updateSparks(dt: number): void {
    const position = this.sparkGeometry.getAttribute('position') as BufferAttribute;
    const color = this.sparkGeometry.getAttribute('color') as BufferAttribute;
    const size = this.sparkGeometry.getAttribute('aSize') as BufferAttribute;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const spark = this.sparks[i]!;
      spark.life += dt;
      if (spark.life > spark.span) {
        this.sparks.splice(i, 1);
        continue;
      }
      spark.velocity.y -= 2.6 * dt;
      spark.position.addScaledVector(spark.velocity, dt);
    }
    this.sparks.forEach((spark, i) => {
      const fade = 1 - spark.life / spark.span;
      position.setXYZ(i, spark.position.x, spark.position.y, spark.position.z);
      color.setXYZ(i, spark.color.r * fade * 1.6, spark.color.g * fade * 1.6, spark.color.b * fade * 1.6);
      size.setX(i, spark.size);
    });
    position.needsUpdate = color.needsUpdate = size.needsUpdate = true;
    this.sparkGeometry.setDrawRange(0, this.sparks.length);
  }

  // ───── カメラと画質 ─────

  private placeCamera(machine: MachineState, dt: number): void {
    const close = ['descending', 'grabbing', 'lifting', 'returning'].includes(machine.phase) ? 1 : 0;
    const ease = 1 - Math.exp(-dt * 2.6);
    this.zoom += (close - this.zoom) * ease;
    this.lookX += (this.claw.head.position.x - this.lookX) * ease;
    this.shake = Math.max(0, this.shake - dt * 2.4);
    const jolt = this.reduced.matches ? 0 : this.shake ** 2 * 0.03;

    // 台の前面のガラスが、枠の窓にぴったり重なる投影にする。寄るときは床を下端に保つ
    const aspect = this.width / Math.max(this.height, 1);
    const view = Math.min(ROOM.width, ROOM.height * aspect) * (1 - 0.1 * this.zoom);
    const tall = view / aspect;
    const slack = (ROOM.width - view) / 2;
    const centerX = Math.min(Math.max(this.lookX * 0.4, -slack), slack) + Math.sin(this.time * 61) * jolt;
    const bottom = 0.02 + Math.sin(this.time * 47) * jolt;
    const side =
      machine.control === 'lever'
        ? PEEK.lever
        : ['wait_up', 'moving_up', 'descending', 'grabbing'].includes(machine.phase)
          ? PEEK.up
          : 0;
    this.peek += (side - this.peek) * (1 - Math.exp(-dt * 4.5));
    const eyeX = this.lookX * 0.28 + this.peek * (1 - 0.4 * Math.max(this.lookX, 0));
    const near = this.camera.near;
    const k = near / EYE.distance;
    this.camera.position.set(eyeX, EYE.y, ROOM.depth / 2 + EYE.distance);
    this.camera.projectionMatrix.makePerspective(
      (centerX - view / 2 - eyeX) * k,
      (centerX + view / 2 - eyeX) * k,
      (bottom + tall - EYE.y) * k,
      (bottom - EYE.y) * k,
      near,
      this.camera.far,
    );
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.sparkScale.value = (this.height * this.ratio * EYE.distance) / tall;

    // 大写しは、いつも窓の真ん中に出す
    const place = (object: Group | Mesh, depth: number) => {
      const r = depth / EYE.distance;
      object.position.set((centerX - eyeX) * r, (bottom + tall * 0.57 - EYE.y) * r, 0);
    };
    place(this.revealRoot, REVEAL_DEPTH);
    place(this.rays, 3.5);
    this.rays.position.z = -3.5;
  }

  private resize(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (!width || !height || (width === this.width && height === this.height)) return;
    this.width = width;
    this.height = height;
    this.applySize();
  }

  private applySize(): void {
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(this.width, this.height, false);
  }

  /** 遅い端末では、まず毛の層、次に解像度を落とす */
  private adaptQuality(): void {
    const now = performance.now();
    const frame = now - this.lastFrameAt;
    this.lastFrameAt = now;
    if (frame > 200) return;
    this.slow += ((frame > 24 ? 1 : 0) - this.slow) * 0.03;
    if (this.slow < 0.6) return;
    this.slow = 0;
    if (this.shells > 13) this.shells -= 4;
    else if (this.ratio > 1.25) {
      this.ratio = Math.max(1.25, this.ratio - 0.35);
      this.applySize();
    }
  }
}

let shared: CraneStage | null = null;

/** WebGL の準備は重いので、台を選び直しても使い回す。使えない端末では null */
export function getCraneStage(): CraneStage | null {
  try {
    shared ??= new CraneStage();
    shared.reset();
    return shared;
  } catch (error) {
    console.warn('3D表示を使えないため、2D表示に切り替えます', error);
    return null;
  }
}
