/** ぬいぐるみ1体。揺れ・へこみ・落下は見た目だけの計算で、当たり外れには影響しない */
import {
  CircleGeometry,
  ConeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type ShaderMaterial,
} from 'three';
import type { KanaId } from '../core/types';
import { furColor } from './colors';
import { furGeometry, furMaterial, type FurLights } from './fur';
import { plushShape, type PlushShape } from './plushGeometry';

export const PLUSH_SIZE = 0.72;

const eyeGeometry = new SphereGeometry(1, 20, 16);
const cheekGeometry = new CircleGeometry(1, 20);
const mouthGeometry = new TorusGeometry(1, 0.2, 8, 18, Math.PI);
const ringGeometry = new TorusGeometry(0.15, 0.026, 12, 32);
const eyeMaterial = new MeshStandardMaterial({ color: '#0d0912', roughness: 0.08, metalness: 0.1 });
const shineMaterial = new MeshBasicMaterial({ color: '#ffffff' });
const mouthMaterial = new MeshStandardMaterial({ color: '#4a1a30', roughness: 0.6 });
const cheekMaterial = new MeshBasicMaterial({
  color: '#ff5f98',
  transparent: true,
  opacity: 0.5,
  depthWrite: false,
});
/** 先が広がった布の輪 */
const bowGeometry = new ConeGeometry(0.05, 0.1, 20);
const bowMaterial = new MeshStandardMaterial({ color: '#ff86b8', roughness: 0.32, metalness: 0.05 });
const ringMaterial = new MeshStandardMaterial({ color: '#ffc94d', roughness: 0.22, metalness: 0.9 });
const casterMaterial = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });

export type ActorMode = 'floor' | 'held' | 'falling' | 'chute' | 'reveal';

/** ばね。値が目標のまわりで揺れて落ち着く */
class Spring {
  value = 0;
  velocity = 0;
  constructor(
    private readonly stiffness: number,
    private readonly damping: number,
  ) {}
  step(target: number, dt: number): number {
    this.velocity += ((target - this.value) * this.stiffness - this.velocity * this.damping) * dt;
    this.value += this.velocity * dt;
    return this.value;
  }
}

export class PlushActor {
  readonly group = new Group();
  readonly shape: PlushShape;
  readonly home = new Vector3();
  readonly velocity = new Vector3();
  readonly swingX = new Spring(46, 1.9);
  readonly swingZ = new Spring(46, 1.9);
  readonly squash = new Spring(260, 9);
  readonly pinch = new Spring(150, 13);
  private readonly shoveX = new Spring(120, 7);
  private readonly shoveZ = new Spring(120, 7);
  private readonly tilt = new Spring(90, 6);
  readonly material: ShaderMaterial;
  readonly ring: Mesh;
  mode: ActorMode = 'floor';
  modeTime = 0;
  bounces = 0;
  private excited = 0;
  private readonly eyes: Mesh[] = [];
  private readonly seed: number;
  private readonly restYaw: number;
  private readonly restRoll: number;
  private clock: number;
  private readonly previous = new Vector3();
  private readonly flow = new Vector3();

  constructor(
    readonly kana: KanaId,
    id: number,
    lights: FurLights,
  ) {
    this.shape = plushShape(kana);
    this.seed = (id * 7.31 + kana.charCodeAt(0) * 0.37) % 10;
    this.clock = this.seed * 3;
    this.restYaw = Math.sin(this.seed * 12.9) * 0.24;
    this.restRoll = Math.sin(this.seed * 7.7) * 0.16;

    this.material = furMaterial(lights);
    const color = furColor(kana);
    this.material.uniforms.uBase!.value.set(color.base);
    this.material.uniforms.uTip!.value.set(color.tip);
    this.material.uniforms.uRoot!.value.set(color.root);
    this.material.uniforms.uSeed!.value = this.seed;
    const fur = new Mesh(furGeometry(this.shape.geometry), this.material);
    fur.frustumCulled = false;
    this.group.add(fur);

    const caster = new Mesh(this.shape.geometry, casterMaterial);
    caster.castShadow = true;
    this.group.add(caster);

    const { face, eyeGap } = this.shape;
    const z = face.z + 0.05;
    for (const side of [-1, 1]) {
      const eye = new Mesh(eyeGeometry, eyeMaterial);
      eye.position.set(face.x + side * eyeGap, face.y, z);
      eye.scale.setScalar(0.05);
      const shine = new Mesh(eyeGeometry, shineMaterial);
      shine.position.set(0.32, 0.42, 0.78);
      shine.scale.setScalar(0.27);
      eye.add(shine);
      this.eyes.push(eye);
      const cheek = new Mesh(cheekGeometry, cheekMaterial);
      cheek.position.set(face.x + side * (eyeGap + 0.066), face.y - 0.06, z + 0.012);
      cheek.scale.set(0.042, 0.03, 1);
      this.group.add(eye, cheek);
    }
    const mouth = new Mesh(mouthGeometry, mouthMaterial);
    mouth.position.set(face.x, face.y - 0.028, z + 0.022);
    mouth.rotation.z = Math.PI;
    mouth.scale.setScalar(0.032);
    this.group.add(mouth);

    if (Math.floor(this.seed * 10) % 5 < 2) this.addBow();

    this.ring = new Mesh(ringGeometry, ringMaterial);
    this.ring.position.set(0, this.shape.height / 2 + 0.15, 0);
    this.ring.visible = false;
    this.group.add(this.ring);
    this.group.scale.setScalar(PLUSH_SIZE);
  }

  /** 頭の横に付けるサテンのリボン */
  private addBow(): void {
    const { face, eyeGap, width, height } = this.shape;
    const bow = new Group();
    for (const side of [-1, 1]) {
      const loop = new Mesh(bowGeometry, bowMaterial);
      loop.position.set(side * 0.062, 0.006, 0);
      loop.rotation.z = side * (Math.PI / 2 + 0.12);
      loop.scale.set(1, 1, 0.55);
      const tail = new Mesh(bowGeometry, bowMaterial);
      tail.position.set(side * 0.034, -0.058, -0.008);
      tail.rotation.z = side * 0.42;
      tail.scale.set(0.5, 0.85, 0.3);
      bow.add(loop, tail);
    }
    const knot = new Mesh(eyeGeometry, bowMaterial);
    knot.scale.set(0.026, 0.03, 0.026);
    bow.add(knot);
    const up = Math.min(face.y + 0.17, height / 2 - 0.03);
    bow.position.set(Math.min(face.x + eyeGap * 0.9, width / 2 - 0.08), up, face.z + 0.045);
    bow.rotation.z = -0.24;
    this.group.add(bow);
  }

  get restHeight(): number {
    return (this.shape.height / 2 + 0.05) * PLUSH_SIZE;
  }

  /** 狙われている間は、ふくらんで目を見開く */
  setExcited(on: boolean, dt: number): void {
    this.excited += ((on ? 1 : 0) - this.excited) * (1 - Math.exp(-dt * 12));
    if (this.mode === 'floor' || this.mode === 'held') this.group.scale.setScalar(PLUSH_SIZE * (1 + this.excited * 0.12));
  }

  setMode(mode: ActorMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.modeTime = 0;
    this.bounces = 0;
  }

  /** 近くにアームや仲間がぶつかったとき */
  shove(from: Vector3, power: number): void {
    const dx = this.group.position.x - from.x;
    const dz = this.group.position.z - from.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.8) return;
    const k = (power * (1 - d / 0.8)) / Math.max(d, 0.08);
    this.shoveX.velocity += dx * k;
    this.shoveZ.velocity += dz * k;
    this.tilt.velocity -= Math.sign(dx || 1) * power * (1 - d / 0.8) * 2.2;
    this.squash.velocity += power * 0.7;
  }

  /** 床に置かれている間・落ちている間の動き */
  updateFree(dt: number): 'landed' | null {
    this.modeTime += dt;
    const { position, rotation } = this.group;
    let event: 'landed' | null = null;
    if (this.mode === 'falling') {
      this.velocity.y -= 7.2 * dt;
      // 元の場所へ転がりながら戻る
      this.velocity.x += (this.home.x - position.x) * 9 * dt;
      this.velocity.z += (this.home.z - position.z) * 9 * dt;
      position.addScaledVector(this.velocity, dt);
      rotation.z += this.velocity.x * dt * -1.6 + this.swingZ.velocity * dt * 0.3;
      if (position.y < this.restHeight) {
        position.y = this.restHeight;
        const hit = -this.velocity.y;
        this.velocity.y = hit * 0.42;
        this.velocity.x *= 0.6;
        this.velocity.z *= 0.6;
        this.squash.velocity += hit * 2.6;
        this.bounces++;
        if (this.bounces === 1) event = 'landed';
        if (this.bounces > 3) {
          this.shoveX.value = position.x - this.home.x;
          this.shoveZ.value = position.z - this.home.z;
          this.tilt.value = rotation.z - this.restRoll;
          this.setMode('floor');
        }
      }
    } else {
      const breathe = Math.sin(this.clock * 1.7) * 0.012;
      position.set(
        this.home.x + this.shoveX.step(0, dt),
        this.restHeight,
        this.home.z + this.shoveZ.step(0, dt),
      );
      rotation.set(-0.34, this.restYaw + Math.sin(this.clock * 0.6) * 0.04, this.restRoll + this.tilt.step(0, dt));
      this.squash.step(breathe, dt);
    }
    if (this.mode === 'falling') this.squash.step(-0.06, dt);
    this.pinch.step(0, dt);
    return event;
  }

  /** へこみ・毛の流れ・まばたきを描画へ反映する */
  updateLook(dt: number, shells: number, reveal: number): void {
    this.clock += dt;
    const { uniforms } = this.material;
    if (dt > 0) {
      this.flow
        .copy(this.group.position)
        .sub(this.previous)
        .multiplyScalar(-0.55 / dt)
        .clampLength(0, 1.5);
      this.flow.y -= 0.42;
      this.flow.applyQuaternion(this.group.quaternion.clone().invert());
      (uniforms.uFlow!.value as Vector3).lerp(this.flow, 1 - Math.exp(-dt * 11));
    }
    this.previous.copy(this.group.position);
    const squash = Math.min(Math.max(this.squash.value, -0.22), 0.34);
    uniforms.uSquash!.value = squash;
    uniforms.uPinch!.value.set(0, this.shape.height * 0.42, 0, Math.max(this.pinch.value, 0));
    uniforms.uSag!.value.set(this.swingZ.value * 0.5, -0.1, -this.swingX.value * 0.5);
    uniforms.uShells!.value = shells;
    uniforms.uGlow!.value = reveal;
    const fur = this.group.children[0] as Mesh;
    (fur.geometry as ReturnType<typeof furGeometry>).instanceCount = shells;

    const blink = this.clock % 4.3 < 0.13 ? 0.12 : 1;
    const wide = this.mode === 'held' || this.mode === 'falling' ? 1.18 : 1 + this.excited * 0.25;
    for (const eye of this.eyes) eye.scale.set(0.05 * wide, 0.05 * wide * blink, 0.05);
  }

  dispose(): void {
    (this.group.children[0] as Mesh).geometry.dispose();
    this.material.dispose();
  }
}
