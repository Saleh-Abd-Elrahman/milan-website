import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import projects from './projects.json';
import { buildStory } from './stories';
import type { Project } from './ui';

describe('ONCE', () => {
  it('the arm and tray never pass through the microwave, its door or the desk', async () => {
    const { ONCE } = await import('./models');
    const p = (projects as Project[]).find((x) => x.id === 'once')!;
    const story = (await buildStory(p.robot!, {}))!;
    const top = ONCE.top;
    // Microwave walls as [x0, y0, z0, x1, y1, z1] (as onceSetup() in src/models.ts).
    const walls = [
      [0, top, -0.3, 0.36, top + 0.02, 0.16], [0, top + 0.25, -0.3, 0.36, top + 0.27, 0.16],
      [0.34, top + 0.02, -0.16, 0.36, top + 0.25, 0.16], [0, top + 0.02, 0.14, 0.36, top + 0.25, 0.16],
      [0, top + 0.02, -0.3, 0.36, top + 0.25, -0.16],
    ];
    const inBox = (q: THREE.Vector3, b: number[], r: number) =>
      q.x > b[0] - r && q.x < b[3] + r && q.y > b[1] - r && q.y < b[4] + r && q.z > b[2] - r && q.z < b[5] + r;
    const doorLocal = (q: THREE.Vector3, a: number) => {
      const x = q.x - ONCE.hinge.x;
      const z = q.z - ONCE.hinge.z;
      return new THREE.Vector3(x * Math.cos(a) - z * Math.sin(a), q.y - ONCE.hinge.y, x * Math.sin(a) + z * Math.cos(a));
    };
    const door = [-0.025, 0, -0.32, 0, 0.26, 0];
    const hits: string[] = [];
    for (let t = 0; t < story.period!; t += 0.02) {
      story.update(t);
      const o = story.root.userData.once;
      if (Math.hypot(o.W.x - o.S.x, o.W.z - o.S.z) < 0.12) hits.push(`wrist over the base at ${t.toFixed(2)} s`); // the yaw would spin
      const palm = o.g.clone().addScaledVector(o.d, -0.05);
      const capsules: [THREE.Vector3, THREE.Vector3, number, string][] = [[o.S, o.E, 0.045, 'upper arm'], [o.E, o.W, 0.038, 'forearm'], [o.W, palm, 0.035, 'hand']];
      for (const [a, b, r, name] of capsules) {
        for (let k = 0; k <= 20; k++) {
          const q = a.clone().lerp(b, k / 20);
          const what = walls.some((w) => inBox(q, w, r)) ? 'microwave' : inBox(doorLocal(q, o.door), door, r) ? 'door' : q.y - r < top - 0.001 ? 'desk' : '';
          if (what) hits.push(`${name} in ${what} at ${t.toFixed(2)} s`);
        }
      }
      const tr = o.tray as THREE.Vector3; // tray: plate and fin box, slightly shrunk (it rests on the floor)
      for (const x of [-0.13, 0, 0.09]) for (const y of [0.003, 0.08]) for (const z of [-0.087, 0, 0.087]) {
        const q = tr.clone().add(new THREE.Vector3(x, y, z));
        if (walls.some((w) => inBox(q, w, 0)) || inBox(doorLocal(q, o.door), door, 0)) hits.push(`tray at ${t.toFixed(2)} s`);
      }
    }
    expect([...new Set(hits.map((h) => h.replace(/ at .*/, '')))], hits.slice(0, 8).join('\n')).toEqual([]);
  });
});
