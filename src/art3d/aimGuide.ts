/** アームの真下を示す目印。床の輪と影、上からの光、動ける向きの線で奥行きを伝える */
import {
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
} from 'three';
import { ROOM } from './cabinet';

const LIFT = 0.13;
const SEARCH = new Color('#ffffff');
const LOCKED = new Color('#ffe14d');

export class AimGuide {
  readonly group = new Group();
  private readonly spot = new Group();
  private readonly light = new MeshBasicMaterial({ color: SEARCH, transparent: true, opacity: 0.95, depthWrite: false, side: DoubleSide });
  private readonly through = new MeshBasicMaterial({ color: SEARCH, transparent: true, opacity: 0.55, depthWrite: false, depthTest: false, side: DoubleSide });
  private readonly line = new MeshBasicMaterial({ color: SEARCH, transparent: true, opacity: 0.6, depthWrite: false });
  private readonly glow = new MeshBasicMaterial({
    color: SEARCH,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  private readonly beam = new Mesh(new CylinderGeometry(0.1, 0.23, 1, 32, 1, true), this.glow);
  private readonly along = new Mesh(new PlaneGeometry(0.035, ROOM.depth), this.line);
  private readonly across = new Mesh(new PlaneGeometry(ROOM.width, 0.035), this.line);

  constructor() {
    const shadow = new Mesh(
      new CircleGeometry(0.23, 40),
      new MeshBasicMaterial({ color: '#2a1040', transparent: true, opacity: 0.45, depthWrite: false }),
    );
    const ring = new Mesh(new RingGeometry(0.22, 0.27, 48), this.light);
    const dot = new Mesh(new CircleGeometry(0.045, 24), this.light);
    ring.position.z = dot.position.z = 0.004;
    // ぬいぐるみの陰に入っても、輪の場所がうっすら透けて見えるようにする
    const ghost = new Mesh(ring.geometry, this.through);
    this.spot.add(shadow, ring, dot, ghost);
    this.spot.rotation.x = -Math.PI / 2;
    this.along.rotation.x = this.across.rotation.x = -Math.PI / 2;
    this.group.add(this.spot, this.beam, this.along, this.across);
    this.group.traverse((o) => (o.renderOrder = 2));
    ghost.renderOrder = 5;
  }

  update(x: number, z: number, top: number, visible: boolean, locked: boolean, path: { x: boolean; z: boolean }): void {
    this.group.visible = visible;
    if (!visible) return;
    const tone = locked ? LOCKED : SEARCH;
    this.light.color.copy(tone);
    this.glow.color.copy(tone);
    this.through.color.copy(tone);
    this.glow.opacity = locked ? 0.3 : 0.17;
    this.spot.position.set(x, LIFT, z);
    const length = Math.max(top - LIFT, 0.05);
    this.beam.scale.y = length;
    this.beam.position.set(x, LIFT + length / 2, z);
    this.along.visible = path.z;
    this.along.position.set(x, LIFT - 0.005, 0);
    this.across.visible = path.x;
    this.across.position.set(0, LIFT - 0.005, z);
  }
}
