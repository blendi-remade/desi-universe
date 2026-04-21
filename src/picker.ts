import * as THREE from "three";

export type PickResult = {
  classKey: string;
  classLabel: string;
  index: number;
  position: THREE.Vector3;
  ra: number;   // degrees, 0..360
  dec: number;  // degrees, -90..90
  z: number;
  comovingMpc: number;
  lookbackGyr: number;
};

export type LookbackTable = { z: number[]; lookback_gyr: number[] };

export function lookbackAt(z: number, table: LookbackTable): number {
  const zs = table.z;
  const gs = table.lookback_gyr;
  if (z <= zs[0]) return gs[0];
  if (z >= zs[zs.length - 1]) return gs[gs.length - 1];
  // linear search is fine — 401 entries, single click
  let i = 1;
  while (i < zs.length && zs[i] < z) i++;
  const t = (z - zs[i - 1]) / (zs[i] - zs[i - 1]);
  return gs[i - 1] + t * (gs[i] - gs[i - 1]);
}

export function xyzToRaDec(v: THREE.Vector3): { ra: number; dec: number } {
  const r = v.length();
  const dec = Math.asin(v.z / r) * (180 / Math.PI);
  let ra = Math.atan2(v.y, v.x) * (180 / Math.PI);
  if (ra < 0) ra += 360;
  return { ra, dec };
}

export class Picker {
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  constructor(
    private camera: THREE.Camera,
    private clouds: Map<string, THREE.Points>,
    private labels: Map<string, string>,
    private lookback: LookbackTable,
  ) {}

  pick(clientX: number, clientY: number, width: number, height: number): PickResult | null {
    this.ndc.x = (clientX / width) * 2 - 1;
    this.ndc.y = -(clientY / height) * 2 + 1;

    this.raycaster.setFromCamera(this.ndc, this.camera);
    // scale threshold by distance to camera — aim for ~5 px on screen
    const camDist = (this.camera as THREE.PerspectiveCamera).position.length();
    this.raycaster.params.Points = { threshold: Math.max(camDist * 0.003, 1.5) };

    const visible: THREE.Points[] = [];
    for (const p of this.clouds.values()) if (p.visible) visible.push(p);
    const hits = this.raycaster.intersectObjects(visible, false);
    if (hits.length === 0) return null;

    // nearest to camera wins
    hits.sort((a, b) => a.distanceToRay! - b.distanceToRay!);
    const hit = hits[0];
    const obj = hit.object as THREE.Points;
    const idx = hit.index!;
    const geom = obj.geometry as THREE.BufferGeometry;
    const posAttr = geom.getAttribute("position") as THREE.BufferAttribute;
    const zAttr = geom.getAttribute("aZ") as THREE.BufferAttribute;

    const pos = new THREE.Vector3(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx));
    const { ra, dec } = xyzToRaDec(pos);
    const z = zAttr.getX(idx);
    const comovingMpc = pos.length();
    const lookbackGyr = lookbackAt(z, this.lookback);

    return {
      classKey: obj.name,
      classLabel: this.labels.get(obj.name) ?? obj.name,
      index: idx,
      position: pos,
      ra,
      dec,
      z,
      comovingMpc,
      lookbackGyr,
    };
  }
}
