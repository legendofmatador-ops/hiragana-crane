/** アーム。3本爪とフックを台に合わせて切り替える */
import {
  CatmullRomCurve3,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';

const v = (x: number, y: number) => new Vector3(x, y, 0);

/** ぬいぐるみの大きさに合わせた、爪の拡大率 */
const SIZE = 1.32;

export class Claw {
  /** 爪の付け根。position が爪の高さ */
  readonly head = new Group();
  readonly carriage = new Group();
  /** 台車を渡す横のレール */
  readonly gantry = new Group();
  readonly cable: Mesh;
  readonly metal = new MeshStandardMaterial({ roughness: 0.16, metalness: 1 });
  private readonly prongs: Group[] = [];
  private readonly clawParts = new Group();
  private readonly hookParts = new Group();

  constructor() {
    const dark = new MeshStandardMaterial({ color: '#8d88a0', roughness: 0.3, metalness: 1 });
    const mesh = (geometry: CylinderGeometry | SphereGeometry | TubeGeometry, y = 0, m = this.metal) => {
      const part = new Mesh(geometry, m);
      part.position.y = y;
      part.castShadow = true;
      return part;
    };
    this.carriage.add(
      mesh(new CylinderGeometry(0.17, 0.17, 0.14, 28), 0.04),
      mesh(new CylinderGeometry(0.1, 0.13, 0.08, 28), -0.06, dark),
    );
    for (const z of [-0.12, 0.12]) {
      const rail = mesh(new CylinderGeometry(0.026, 0.026, 2.1, 14));
      rail.rotation.z = Math.PI / 2;
      rail.position.set(0, 0.06, z);
      this.gantry.add(rail);
    }
    this.cable = mesh(new CylinderGeometry(0.021, 0.021, 1, 14));
    this.clawParts.add(
      mesh(new CylinderGeometry(0.075, 0.075, 0.2, 28), 0.16),
      mesh(new CylinderGeometry(0.088, 0.088, 0.035, 28), 0.24, dark),
      mesh(new CylinderGeometry(0.105, 0.085, 0.06, 28), 0.05, dark),
      mesh(new SphereGeometry(0.06, 24, 16), 0),
    );
    const curve = new CatmullRomCurve3([v(0.05, 0.02), v(0.21, -0.03), v(0.285, -0.19), v(0.24, -0.35), v(0.12, -0.43)]);
    const finger = new TubeGeometry(curve, 28, 0.019, 10);
    const tip = new SphereGeometry(0.03, 16, 12);
    for (let i = 0; i < 3; i++) {
      const turn = new Group();
      turn.rotation.y = (i * Math.PI * 2) / 3 - Math.PI / 6;
      const prong = new Group();
      const pad = mesh(tip);
      pad.position.set(0.115, -0.435, 0);
      prong.add(mesh(finger), pad);
      turn.add(prong);
      this.prongs.push(prong);
      this.clawParts.add(turn);
    }
    const hook = new CatmullRomCurve3([v(0, 0.2), v(0, -0.12), v(0.02, -0.24), v(0.1, -0.3), v(0.17, -0.23), v(0.165, -0.14)]);
    this.hookParts.add(
      mesh(new TubeGeometry(hook, 36, 0.026, 12)),
      mesh(new SphereGeometry(0.034, 16, 12)).translateX(0.165).translateY(-0.13),
      mesh(new CylinderGeometry(0.06, 0.08, 0.12, 24), 0.16, dark),
    );
    this.head.add(this.clawParts, this.hookParts);
    this.head.scale.setScalar(SIZE);
    this.carriage.scale.setScalar(1.15);
  }

  setHook(isHook: boolean): void {
    this.clawParts.visible = !isHook;
    this.hookParts.visible = isHook;
  }

  /** open: 0=閉 1=開。grip は物をつかんでいるときの開き具合 */
  update(top: Vector3, headY: number, open: number, sway: number): void {
    this.carriage.position.copy(top);
    this.gantry.position.set(0, top.y, top.z);
    this.head.position.set(top.x + sway * (top.y - headY) * 0.35, headY, top.z);
    this.head.rotation.z = sway * 0.7;
    const collar = 0.22 * SIZE;
    const length = Math.max(top.y - headY - collar, 0.02);
    this.cable.scale.y = length;
    this.cable.position.set((top.x + this.head.position.x) / 2, headY + collar + length / 2, top.z);
    this.cable.rotation.z = sway * 0.35;
    for (const prong of this.prongs) prong.rotation.z = 0.06 + open * 0.62;
  }
}
