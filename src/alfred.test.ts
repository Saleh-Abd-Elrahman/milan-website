import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import CHAIN from '../scans/cad/alfred/wx250s.json';
import { chainPose, Z_UP_TO_Y_UP, type Chain } from './chain';
import { ALFRED_PERIOD, BASE, DOME_A, DOME_B, DOME_R, LIMITS, PAPER, PROJ, PROJECTOR, TOP, alfredState, projFor } from './alfred';

const root = new THREE.Matrix4().makeTranslation(BASE.x, BASE.y, BASE.z).multiply(Z_UP_TO_Y_UP);

/** Where the lens's axis meets the desk, by forward kinematics on the official chain. */
function lensHit(q: number[]) {
  const m = chainPose(CHAIN as Chain, q, root)[6];
  const lens = PROJECTOR.lens.clone().applyMatrix4(m);
  const dir = new THREE.Vector3(1, 0, 0).transformDirection(m);
  return { lens, hit: lens.clone().addScaledVector(dir, (TOP - lens.y) / dir.y), bodies: chainPose(CHAIN as Chain, q, root).map((b) => new THREE.Vector3().setFromMatrixPosition(b)) };
}

describe('ALFRED', () => {
  it('the arm puts the projection where the story draws it, within joint limits, above the desk', () => {
    const bad: string[] = [];
    for (let t = 0; t < ALFRED_PERIOD; t += 0.05) {
      const s = alfredState(t);
      const [w, sh, el, , wr] = s.q;
      const lim = [[w, LIMITS.waist], [sh, LIMITS.shoulder], [el, LIMITS.elbow], [wr, LIMITS.wrist]] as [number, number[]][];
      if (lim.some(([v, [lo, hi]]) => !(v >= lo && v <= hi))) bad.push(`joint limit at ${t.toFixed(2)}`);
      const { lens, hit, bodies } = lensHit(s.q);
      if (hit.distanceTo(s.proj) > 0.005) bad.push(`projection off by ${hit.distanceTo(s.proj).toFixed(3)} at ${t.toFixed(2)}`);
      if (bodies.slice(2).some((b) => b.y < TOP + 0.1) || lens.y < TOP + 0.15) bad.push(`arm low at ${t.toFixed(2)}`);
      // The arm stays clear of the student's hand and the dome.
      if (bodies.slice(3).some((b) => b.distanceTo(s.hand) < 0.12 || b.distanceTo(s.dome) < 0.12)) bad.push(`arm near hand/dome at ${t.toFixed(2)}`);
    }
    expect(bad.slice(0, 6)).toEqual([]);
  });

  it('the projected panel stays on the desk, and the dome off the paper', () => {
    for (const d of [DOME_A, DOME_B]) {
      const p = projFor(d);
      const r = Math.hypot(PROJ.w, PROJ.d) / 2;
      expect(Math.abs(p.x) + r, 'panel x').toBeLessThan(0.8);
      expect(Math.abs(p.z), 'panel z').toBeLessThan(0.4);
      expect(Math.hypot(p.x - BASE.x, p.z - BASE.z), 'reach (code limit 0.30 m)').toBeLessThanOrEqual(0.3);
      expect(d.x + DOME_R + 0.06 < PAPER.c.x - PAPER.hw || d.z - DOME_R > PAPER.c.z + PAPER.hd, 'dome off the paper').toBe(true);
    }
  });

  it('loops seamlessly', () => {
    const a = alfredState(0);
    const b = alfredState(ALFRED_PERIOD - 1e-4);
    expect(a.dome.distanceTo(b.dome)).toBeLessThan(1e-3);
    expect(a.hand.distanceTo(b.hand)).toBeLessThan(1e-3);
    a.q.forEach((v, i) => expect(Math.abs(v - b.q[i])).toBeLessThan(1e-3));
  });
});
