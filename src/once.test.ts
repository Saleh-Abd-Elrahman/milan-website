import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { B, CAVITY, DOOR, HINGE, MW, ONCE_KEY, ONCE_PERIOD, T, TRAY_HOME, TRAY_IN, TRAY_R, fk, ik, onceState } from './once';

type Box = { min: THREE.Vector3; max: THREE.Vector3 };
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box => ({ min: new THREE.Vector3(x0, y0, z0), max: new THREE.Vector3(x1, y1, z1) });
const grow = (b: Box, r: number): Box => ({ min: b.min.clone().subScalar(r), max: b.max.clone().addScalar(r) });
const inside = (p: THREE.Vector3, b: Box) => p.x > b.min.x && p.x < b.max.x && p.y > b.min.y && p.y < b.max.y && p.z > b.min.z && p.z < b.max.z;
/** Does the segment a-b (a rod of radius r) touch the box? Sampled every 5 mm. */
const hits = (a: THREE.Vector3, b: THREE.Vector3, r: number, bx: Box) => {
  const g = grow(bx, r);
  const n = Math.ceil(a.distanceTo(b) / 0.005);
  for (let i = 0; i <= n; i++) if (inside(a.clone().lerp(b, i / n), g)) return true;
  return false;
};

// The microwave's solid parts (its cavity is open at the front).
const shell: Record<string, Box> = {
  floor: box(MW.x0, T, MW.z0, MW.x1, CAVITY.y0, MW.z1),
  roof: box(MW.x0, CAVITY.y1, MW.z0, MW.x1, T + MW.h, MW.z1),
  back: box(MW.x0, T, MW.z0, MW.x1, T + MW.h, CAVITY.z0),
  panel: box(MW.x0, T, MW.z0, MW.panel, T + MW.h, MW.z1),
  side: box(CAVITY.x1, T, MW.z0, MW.x1, T + MW.h, MW.z1),
};
const body = box(MW.x0, T, MW.z0, MW.x1, T + MW.h, MW.z1);
const table = box(-0.8, T - 0.03, -0.4, 0.8, T, 0.4);
/** The door at angle a, as its corners' bounding box (fine: it is only checked at its two rest angles). */
const door = (a: number): Box => {
  const pts = [0, -DOOR.w].flatMap((x) => [0, DOOR.t].map((z) => new THREE.Vector3(x * Math.cos(a) + z * Math.sin(a), 0, -x * Math.sin(a) + z * Math.cos(a)).add(HINGE)));
  const b = new THREE.Box3().setFromPoints(pts);
  return box(b.min.x, HINGE.y, b.min.z, b.max.x, HINGE.y + DOOR.h, b.max.z);
};

describe('ONCE microwave loop', () => {
  const times = Array.from({ length: Math.ceil(ONCE_PERIOD / 0.01) }, (_, i) => i * 0.01);

  it('runs about 18 s and holds on the tray going in', () => {
    expect(ONCE_PERIOD).toBeGreaterThan(16);
    expect(ONCE_PERIOD).toBeLessThan(20);
    const s = onceState(ONCE_KEY);
    expect(s.tray.z).toBeLessThan(CAVITY.z1 + TRAY_R); // partly inside
    expect(s.tray.z).toBeGreaterThan(TRAY_IN.z);
  });

  it('reaches every pose it is asked for (IK round trip)', () => {
    for (const t of times) {
      const { q } = onceState(t);
      const p = fk(q);
      expect(fk(ik({ tip: p.tip, d: p.d, roll: p.roll })).tip.distanceTo(p.tip)).toBeLessThan(1e-6);
      expect(p.wrist.distanceTo(new THREE.Vector3(B.x, p.shoulder.y, B.z))).toBeLessThan(0.82);
    }
  });

  it('never moves the arm through the microwave, its door or the table', () => {
    const bad: string[] = [];
    for (const t of times) {
      const s = onceState(t);
      const { shoulder, elbow, wrist, tip } = fk(s.q);
      const links: [string, THREE.Vector3, THREE.Vector3, number][] = [
        ['upper arm', shoulder, elbow, 0.045],
        ['forearm', elbow, wrist, 0.04],
        ['hand', wrist, tip.clone().lerp(wrist, 0.15), 0.03], // fingertips may touch what they grip
      ];
      for (const [name, a, b, r] of links) {
        if (name !== 'hand' && hits(a, b, r, body)) bad.push(`${t.toFixed(2)} ${name} in microwave`);
        if (name === 'hand') for (const [k, part] of Object.entries(shell)) if (hits(a, b, r, part)) bad.push(`${t.toFixed(2)} hand in ${k}`);
        if (hits(a, b, r, table)) bad.push(`${t.toFixed(2)} ${name} in table`);
        // The door is checked when it stands still (open or shut) and the hand isn't on it.
        if ((s.door === 0 || s.door === DOOR.open) && name !== 'hand' && hits(a, b, r, door(s.door))) bad.push(`${t.toFixed(2)} ${name} in door`);
      }
      // The tray: on the table, held clear, or wholly in the cavity once it's past the front.
      const tr = s.tray;
      if (tr.z - TRAY_R < MW.z1) {
        if (tr.x - TRAY_R < CAVITY.x0 || tr.x + TRAY_R > CAVITY.x1 || tr.y < CAVITY.y0 - 1e-6 || tr.y + 0.16 > CAVITY.y1) bad.push(`${t.toFixed(2)} tray clips cavity`);
      }
      if (tr.y < T - 1e-6) bad.push(`${t.toFixed(2)} tray below table`);
      if (Math.hypot(tr.x - B.x, tr.z - B.z) < TRAY_R + 0.06) bad.push(`${t.toFixed(2)} tray hits arm base`);
    }
    expect(bad.slice(0, 12)).toEqual([]);
  });

  it('starts where it ends, with the tray home and the door shut', () => {
    const [a, b] = [onceState(0), onceState(ONCE_PERIOD - 1e-6)];
    expect(fk(a.q).tip.distanceTo(fk(b.q).tip)).toBeLessThan(1e-3);
    expect(a.door).toBe(0);
    expect(b.door).toBeCloseTo(0, 3);
    expect(a.tray.distanceTo(TRAY_HOME)).toBeLessThan(1e-6);
  });
});
