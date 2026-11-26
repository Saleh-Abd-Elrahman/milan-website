import * as THREE from 'three';

// Code-built models of the lab's hardware, at real size in metres: base on y = 0, centred on x = z = 0,
// front facing +z. Each is solids (drawn as edges + silhouette) plus `wires`, extra line work for cables,
// rollers and markings that would be noise as geometry. Proportions come from the project images on
// cyphy.life and manufacturer datasheets where known; see CREDITS.md.

import type { RobotShape } from './ui';
import { ARENA } from './room';

/** `crease`: edge angle in degrees; CAD uses a higher one so tessellation facets don't show as dashes. */
export type ModelParts = { solids: THREE.BufferGeometry[]; wires: number[]; crease?: number; cad?: CadSlot[] };

/**
 * An official CAD model mounted in a code-built setup (e.g. ALFRED's arm on its desk). The file is
 * placed as exported (its own origin, not recentred) at `position`, turned `rotation` degrees.
 * `withCad` is drawn alongside it in the same frame (parts the CAD file lacks); `fallback` is drawn
 * instead of both, in the setup's frame, when the file is missing.
 */
export type CadSlot = {
  file: string;
  position: [number, number, number];
  rotation?: number;
  withCad?: ModelParts;
  fallback: ModelParts;
  crease?: number; // edge angle for this file; higher draws only its strong edges (small parts)
};

type V3 = THREE.Vector3;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = v(0, 1, 0);

/** Box of size w × h × d standing on y0, centred on (x, z). */
const box = (w: number, h: number, d: number, x = 0, y0 = 0, z = 0) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z);

/** Vertical cylinder standing on y0. */
const cyl = (r: number, h: number, x = 0, y0 = 0, z = 0, seg = 20, rTop = r) =>
  new THREE.CylinderGeometry(rTop, r, h, seg).translate(x, y0 + h / 2, z);

/** Cylinder of radius r centred on c, its axis along `axis`, length len. */
const axle = (c: V3, axis: V3, r: number, len: number, seg = 20) =>
  new THREE.CylinderGeometry(r, r, len, seg)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, axis.clone().normalize()))
    .translate(c.x, c.y, c.z);

/** Box-section link from a to b, w wide and d deep. */
const link = (a: V3, b: V3, w: number, d = w) => {
  const dir = b.clone().sub(a);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  return new THREE.BoxGeometry(w, dir.length(), d)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()))
    .translate(mid.x, mid.y, mid.z);
};

/** Round rod from a to b: smooth enough that only its outline is drawn, not its facets. */
const rod = (a: V3, b: V3, r: number) => axle(a.clone().add(b).multiplyScalar(0.5), b.clone().sub(a), r, a.distanceTo(b), 18);

/** Low-poly ball (tracking markers): reads as a small round dot. */
const ball = (r: number, c: V3) => new THREE.IcosahedronGeometry(r, 0).translate(c.x, c.y, c.z);

/** Polyline as line segments. */
const wire = (points: number[][]) => points.slice(1).flatMap((p, i) => [...points[i], ...p]);

/** Circle drawn as line work on a horizontal surface. */
const circle = (cx: number, y: number, cz: number, r: number, seg = 32) =>
  wire(Array.from({ length: seg + 1 }, (_, i) => [cx + r * Math.cos((i / seg) * 2 * Math.PI), y, cz + r * Math.sin((i / seg) * 2 * Math.PI)]));

/** Rectangle drawn as line work on a horizontal surface. */
const rect = (x0: number, z0: number, x1: number, z1: number, y: number) =>
  wire([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [x0, y, z0]]);

/** Table: top, four legs and an apron, like the lab's white tables. */
function table(w: number, d: number, h = 0.74, x = 0, z = 0): THREE.BufferGeometry[] {
  const t = 0.03;
  const leg = 0.04;
  const ix = w / 2 - 0.06;
  const iz = d / 2 - 0.06;
  return [
    box(w, t, d, x, h - t, z),
    box(w - 0.16, 0.06, 0.02, x, h - t - 0.06, z + iz), // aprons
    box(w - 0.16, 0.06, 0.02, x, h - t - 0.06, z - iz),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(leg, h - t, leg, x + sx * ix, 0, z + sz * iz))),
  ];
}

/** Desk on two T-legs (sit-stand desk, as in the ALFRED images). */
function desk(w: number, d: number, h = 0.74): THREE.BufferGeometry[] {
  const parts = [box(w, 0.03, d, 0, h - 0.03, 0)];
  for (const sx of [-1, 1]) {
    const x = sx * (w / 2 - 0.12);
    parts.push(box(0.07, h - 0.1, 0.07, x, 0.03, 0)); // column
    parts.push(box(0.05, 0.04, d - 0.08, x, h - 0.07, 0)); // top bracket
    parts.push(box(0.07, 0.03, d - 0.05, x, 0, 0)); // foot
  }
  parts.push(box(w - 0.3, 0.05, 0.03, 0, h - 0.1, -d / 2 + 0.12)); // crossbar
  return parts;
}

/**
 * The OptiTrack rig, from lab photos, in room coordinates: a black box truss across the whole lab on
 * four corner towers (a perimeter frame with two inner beams along x and one along z), and 16 Prime
 * IR cameras on the inner beams over the tracked area, aimed at its centre.
 * Returned as small pieces (0.5 m beam lengths, towers, cameras) so the view can fade or cut away
 * the ones in front of a machine (src/truss.ts).
 */
export function optitrackRig(): ModelParts[] {
  const X = [-7.55, 1.15]; // truss footprint: ROOM (src/room.ts), just inside the walls
  const Z = [-7.9, 2.0];
  const C = ARENA; // tracked area (the floor tape); a machine in each corner
  const Y = 2.45; // bottom chords; estimated, the lab ceiling isn't measured
  const S = 0.25; // box-truss section
  const pieces: ModelParts[] = [];
  const zIn = [Z[0] + (Z[1] - Z[0]) / 3, Z[0] + (2 * (Z[1] - Z[0])) / 3];
  const xMid = (X[0] + X[1]) / 2;
  // Beams as [start, end] on the centre line, cut into 0.5 m lengths of whole lacing bays.
  const beams: [V3, V3][] = [
    ...[Z[0], ...zIn, Z[1]].map((z): [V3, V3] => [v(X[0], 0, z), v(X[1], 0, z)]),
    ...[X[0], xMid, X[1]].map((x): [V3, V3] => [v(x, 0, Z[0]), v(x, 0, Z[1])]),
  ];
  for (const [a, b] of beams) {
    const along = b.clone().sub(a).normalize();
    const side = v(-along.z, 0, along.x).multiplyScalar(S / 2);
    const chords = [-1, 1].flatMap((sy) => [-1, 1].map((ss) => v(0, Y + S / 2 + (sy * S) / 2, 0).addScaledVector(side, ss)));
    const bays = Math.round(a.distanceTo(b) / S);
    for (let k0 = 0; k0 < bays; k0 += 2) {
      const k1 = Math.min(k0 + 2, bays);
      const p0 = a.clone().lerp(b, k0 / bays);
      const p1 = a.clone().lerp(b, k1 / bays);
      const solids = chords.map((c) => rod(p0.clone().add(c), p1.clone().add(c), 0.024));
      const wires: number[] = [];
      for (const [i, j] of [[0, 1], [2, 3], [0, 2], [1, 3]]) {
        const pts = [];
        for (let k = k0; k <= k1; k++) pts.push(a.clone().lerp(b, k / bays).add(chords[k % 2 ? i : j]).toArray());
        wires.push(...wire(pts)); // zig-zag lacing on the four faces
      }
      pieces.push({ solids, wires });
    }
  }
  // Corner towers: four uprights with lacing, floor to the frame.
  for (const x of X) for (const z of Z) {
    const ups = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => v(x + (sx * S) / 2, 0, z + (sz * S) / 2)));
    const solids = [...ups.map((u) => rod(u, v(u.x, Y + S, u.z), 0.024)), box(0.5, 0.02, 0.5, x, 0, z)];
    const wires: number[] = [];
    const n = Math.round((Y + S) / S);
    for (const [i, j] of [[0, 1], [2, 3], [0, 2], [1, 3]]) {
      wires.push(...wire(Array.from({ length: n + 1 }, (_, k) => {
        const u = ups[k % 2 ? i : j];
        return [u.x, (k / n) * (Y + S), u.z];
      })));
    }
    pieces.push({ solids, wires });
  }
  // Prime cameras (≈ 126 × 126 × 88 mm, IR ring round the lens) under the beams, aimed at the floor.
  const aim = v((C.x0 + C.x1) / 2, 0, (C.z0 + C.z1) / 2);
  const camera = (x: number, z: number) => {
    const head = v(x, Y - 0.1, z);
    const dir = aim.clone().sub(head).normalize();
    pieces.push({
      solids: [
        box(0.03, 0.08, 0.03, x, Y - 0.06, z), // clamp and ball head
        new THREE.BoxGeometry(0.126, 0.126, 0.088).lookAt(dir).translate(head.x, head.y, head.z),
        axle(head.clone().addScaledVector(dir, 0.05), dir, 0.05, 0.012, 20), // IR ring
      ],
      wires: [],
    });
  };
  for (const z of zIn) for (const t of [0.03, 0.25, 0.45, 0.75, 0.97]) camera(C.x0 + t * (C.x1 - C.x0), z);
  for (const t of [0.03, 0.15, 0.4, 0.6, 0.85, 0.97]) camera(xMid, C.z0 + t * (C.z1 - C.z0));
  return pieces;
}

// ---------------------------------------------------------------------------------------------------

/** TIAGo (PAL Robotics), used until the official model loads: round base, lifting torso, 7-DOF arm, head. */
function tiago(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  s.push(cyl(0.27, 0.06, 0, 0.02, 0, 32)); // base skirt
  s.push(cyl(0.265, 0.2, 0, 0.08, 0, 32)); // base body
  s.push(cyl(0.255, 0.03, 0, 0.28, 0, 32)); // base top
  w.push(...wire(Array.from({ length: 17 }, (_, i) => {
    const a = -0.9 + (i / 16) * 1.8;
    return [0.266 * Math.sin(a), 0.12, 0.266 * Math.cos(a)];
  }))); // laser window
  s.push(box(0.2, 0.08, 0.04, 0, 0.2, -0.24)); // rear handle block
  s.push(box(0.26, 0.55, 0.24, 0, 0.31, -0.03)); // torso
  s.push(box(0.22, 0.12, 0.2, 0, 0.86, -0.03)); // torso lift section
  s.push(box(0.3, 0.06, 0.3, 0, 0.98, -0.02)); // shoulder plate
  // Head: pan-tilt with the RGB-D camera.
  s.push(cyl(0.05, 0.06, 0, 1.04, -0.02, 16));
  s.push(box(0.2, 0.15, 0.18, 0, 1.1, 0.0));
  s.push(box(0.17, 0.035, 0.02, 0, 1.15, 0.095)); // camera bar
  s.push(axle(v(-0.05, 1.167, 0.108), v(0, 0, 1), 0.012, 0.01, 12));
  s.push(axle(v(0.05, 1.167, 0.108), v(0, 0, 1), 0.012, 0.01, 12));
  // Arm on the right side, folded in front (home pose).
  const sh = v(0.18, 0.93, 0.02);
  const el = v(0.24, 0.66, 0.16);
  const wr = v(0.12, 0.62, 0.3);
  s.push(axle(sh, v(1, 0, 0), 0.06, 0.1));
  s.push(link(sh, el, 0.08));
  s.push(axle(el, v(1, 0, 0.3), 0.055, 0.1));
  s.push(link(el, wr, 0.07));
  s.push(axle(wr, v(0, 1, 0), 0.04, 0.08));
  // Parallel gripper.
  s.push(box(0.09, 0.05, 0.06, wr.x, wr.y - 0.09, wr.z));
  s.push(box(0.015, 0.07, 0.03, wr.x - 0.03, wr.y - 0.16, wr.z));
  s.push(box(0.015, 0.07, 0.03, wr.x + 0.03, wr.y - 0.16, wr.z));
  return { solids: s, wires: w };
}

/** RODEO's mobile manipulator: red mecanum-wheel base with an extrusion frame, E-stop and a 6-DOF arm. */
function rodeo(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const L = 0.78;
  const W = 0.52;
  const H = 0.24;
  const R = 0.1; // wheel radius
  s.push(box(L, H - 0.06, W, 0, 0.08, 0)); // chassis
  s.push(box(L - 0.06, 0.03, W - 0.06, 0, H + 0.02, 0)); // deck
  // Extrusion frame on the deck: outer rails and three cross rails.
  const fy = H + 0.05;
  for (const z of [-W / 2 + 0.05, W / 2 - 0.05]) s.push(box(L - 0.1, 0.03, 0.03, 0, fy, z));
  for (const x of [-0.3, -0.05, 0.2, 0.33]) s.push(box(0.03, 0.03, W - 0.1, x, fy, 0));
  s.push(cyl(0.022, 0.03, 0.3, fy + 0.03, W / 2 - 0.1, 16)); // E-stop collar
  s.push(cyl(0.03, 0.025, 0.3, fy + 0.06, W / 2 - 0.1, 16)); // E-stop mushroom
  s.push(box(0.12, 0.04, 0.08, -0.25, fy + 0.03, -0.1)); // electronics box
  // Mecanum wheels: hub plus diagonal rollers drawn as lines.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const c = v(sx * (L / 2 - 0.13), R, sz * (W / 2 + 0.045));
      s.push(axle(c, v(0, 0, 1), R, 0.08, 20));
      s.push(axle(c.clone().add(v(0, 0, sz * 0.045)), v(0, 0, 1), 0.035, 0.012, 12));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * 2 * Math.PI;
        const y = R * Math.sin(a);
        const x = R * Math.cos(a);
        if (Math.cos(a) < 0.2) continue; // only the rollers facing out, where they show
        w.push(...wire([[c.x + x - 0.02 * sx * sz, c.y + y, c.z - 0.04], [c.x + x + 0.02 * sx * sz, c.y + y, c.z + 0.04]]));
      }
    }
  }
  // 6-DOF arm on the front of the deck, raised as in the RODEO video.
  const b = v(0.18, fy + 0.03, 0);
  const sh = v(0.18, fy + 0.2, 0);
  const el = v(0.32, fy + 0.62, 0);
  const wr = v(0.55, fy + 0.5, 0);
  const tool = v(0.62, fy + 0.36, 0);
  s.push(cyl(0.06, 0.07, b.x, b.y, b.z, 20)); // base
  s.push(cyl(0.05, 0.1, b.x, b.y + 0.07, b.z, 20)); // turret
  s.push(axle(sh, v(0, 0, 1), 0.05, 0.1));
  s.push(link(sh, el, 0.055));
  s.push(axle(el, v(0, 0, 1), 0.045, 0.09));
  s.push(link(el, wr, 0.045));
  s.push(axle(wr, v(0, 0, 1), 0.038, 0.08));
  s.push(link(wr, tool, 0.04));
  s.push(box(0.06, 0.03, 0.08, tool.x, tool.y - 0.03, tool.z)); // gripper palm
  s.push(box(0.012, 0.06, 0.012, tool.x - 0.015, tool.y - 0.09, tool.z - 0.025));
  s.push(box(0.012, 0.06, 0.012, tool.x - 0.015, tool.y - 0.09, tool.z + 0.025));
  w.push(...wire([[b.x - 0.05, fy + 0.04, 0.03], [-0.1, fy + 0.04, 0.12], [-0.25, fy + 0.05, -0.06]])); // arm cable
  return { solids: s, wires: w };
}

/** ALFRED: desk with monitor and keyboard, the desktop arm holding a projector, the page it projects on. */
function alfredDesk(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const top = 0.74;
  s.push(...desk(1.6, 0.8, top));
  // Monitor on a stand, keyboard and mouse.
  s.push(box(0.22, 0.015, 0.18, 0.35, top, -0.22));
  s.push(box(0.05, 0.3, 0.03, 0.35, top + 0.015, -0.27));
  s.push(box(0.6, 0.36, 0.03, 0.35, top + 0.14, -0.24));
  s.push(box(0.44, 0.02, 0.14, 0.32, top, 0.08));
  s.push(box(0.06, 0.02, 0.1, 0.62, top, 0.1));
  // Trossen WidowX 250 6DOF (official model, scans/cad/alfred-arm.glb), posed as in the lab photos:
  // upper arm rising at 56°, forearm near vertical, gripper forward and down at ~0.5 m, carrying the
  // Kodak mini projector (98 × 98 × 21 mm, lens on an edge) tilted down at the page, and a webcam puck.
  // It stands on a black octagonal plate clamped to the desk's back edge by two quick-clamps, inside a
  // black cylindrical housing. Arm-frame numbers (x forward, y up, metres) come from the URDF pose
  // shoulder 0.4, elbow -2.1, wrist_angle 2.14 (see CREDITS.md).
  const plateT = 0.012;
  // The arm reaches diagonally from the back corner towards the front-left, so the isometric view sees
  // its side profile instead of looking down its length (which stacks every link into one knot).
  const armAt: [number, number, number] = [-0.35, top + plateT, -0.3];
  const armTurn = -135;
  const fwd = v(-Math.SQRT1_2, 0, Math.SQRT1_2); // where the arm's +x points on the desk
  const at = (forward: number, up: number) => v(armAt[0] + fwd.x * forward, armAt[1] + up, armAt[2] + fwd.z * forward); // arm frame -> desk
  const lensDir = new THREE.Vector2(Math.cos(-1.25), Math.sin(-1.25)); // projector aimed ~72° down
  const projCentre = new THREE.Vector2(0.235, 0.578);
  const throwT = (projCentre.y + 0.05) / -lensDir.y; // to the desk top from the lens
  const pageAt = projCentre.x + lensDir.x * throwT; // metres in front of the arm base
  const pageC = at(pageAt, 0);
  w.push(...rect(pageC.x - 0.105, pageC.z - 0.148, pageC.x + 0.105, pageC.z + 0.148, top + 0.003)); // projected A4 page

  // Octagonal base plate (overhanging the back edge), its WX-250 label, the housing, two clamps.
  s.push(new THREE.CylinderGeometry(0.15, 0.15, plateT, 8).rotateY(Math.PI / 8).scale(1.1, 1, 0.9).translate(armAt[0], top + plateT / 2, armAt[2] - 0.03));
  s.push(box(0.11, 0.002, 0.03, armAt[0] + 0.0, top + plateT, armAt[2] - 0.13));
  s.push(cyl(0.088, 0.085, armAt[0], armAt[1], armAt[2], 32)); // housing round the waist servo
  for (const dx of [-0.09, 0.09]) {
    const x = armAt[0] + dx;
    const zEdge = -0.4; // desk back edge
    s.push(box(0.02, 0.2, 0.012, x, top - 0.16, zEdge - 0.012)); // clamp bar, down past the desk edge
    s.push(box(0.03, 0.025, 0.07, x, top + plateT, zEdge + 0.02)); // upper jaw on the plate
    s.push(box(0.03, 0.025, 0.06, x, top - 0.055, zEdge + 0.015)); // lower jaw under the desk
    s.push(link(v(x, top - 0.06, zEdge - 0.02), v(x, top - 0.17, zEdge + 0.06), 0.025, 0.02)); // trigger handle
  }

  // Parts the arm file lacks, in its frame: projector bracket, projector, lens, webcam puck.
  const pc = v(projCentre.x, projCentre.y, 0);
  const lens3 = v(lensDir.x, lensDir.y, 0);
  const kodakBody = new THREE.BoxGeometry(0.098, 0.098, 0.021)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(1, 0, 0), lens3))
    .translate(pc.x, pc.y, 0.03);
  const kodak: ModelParts = {
    solids: [
      kodakBody,
      axle(pc.clone().addScaledVector(lens3, 0.052).add(v(0, 0, 0.03)), lens3, 0.008, 0.008, 16), // lens
      link(v(0.209, 0.524, 0), v(pc.x, pc.y, 0.015), 0.025, 0.018), // printed bracket from the gripper
      axle(v(0.12, 0.6, 0.075), v(0, 0, 1), 0.042, 0.018, 28), // webcam puck at the wrist
    ],
    wires: wire([[0.12, 0.6, 0.085], [0.18, 0.66, 0.06], [pc.x, pc.y + 0.05, 0.04]]), // webcam/projector cable
  };

  // Code stand-in for the arm (only if the file is missing): same pose, simplified.
  const arm = { solids: [] as THREE.BufferGeometry[], wires: [] as number[] };
  {
    const sh = at(0.0, 0.11);
    const el = at(0.143, 0.322);
    const wr = at(0.111, 0.569);
    const tool = at(0.254, 0.502);
    const side = v(Math.SQRT1_2, 0, Math.SQRT1_2);
    arm.solids.push(axle(sh, side, 0.035, 0.07, 24), link(sh, el, 0.04, 0.03), axle(el, side, 0.03, 0.06, 24));
    arm.solids.push(link(el, wr, 0.035, 0.03), axle(wr, side, 0.026, 0.05, 20), link(wr, tool, 0.04, 0.05));
    const p = at(projCentre.x, projCentre.y);
    arm.solids.push(box(0.098, 0.098, 0.098, p.x, p.y - 0.049, p.z)); // projector
  }
  // Motion-capture marker on the desk: dome with four balls on posts.
  const m = v(-0.02, top, 0.15);
  s.push(cyl(0.035, 0.03, m.x, m.y, m.z, 12, 0.02));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 2 * Math.PI + 0.4;
    const tipPos = v(m.x + 0.055 * Math.cos(a), m.y + 0.04 + 0.01 * i, m.z + 0.055 * Math.sin(a));
    w.push(...wire([[m.x, m.y + 0.03, m.z], [tipPos.x, tipPos.y, tipPos.z]]));
    s.push(ball(0.008, tipPos));
  }
  w.push(...wire([[0.35, top + 0.1, -0.27], [0.4, top, -0.36], [0.5, 0, -0.38]])); // monitor cable
  return { solids: s, wires: w, cad: [{ file: 'alfred-arm.glb', position: armAt, rotation: armTurn, withCad: kodak, fallback: arm, crease: 55 }] };
}

/** Copy of `parts` turned `deg` about the vertical axis and moved to `at` (for placing sub-models). */
function place(parts: ModelParts, at: [number, number, number], deg: number): ModelParts {
  const m = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(deg)).setPosition(...at);
  const wires: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i < parts.wires.length; i += 3) wires.push(...p.fromArray(parts.wires, i).applyMatrix4(m).toArray());
  return { solids: parts.solids.map((g) => g.clone().applyMatrix4(m)), wires };
}

/** Office chair: five-star base on casters, gas column, seat and a mesh back, facing -z (the desk). */
function officeChair(x: number, z: number): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 2 * Math.PI + 0.3;
    const tip = v(x + 0.32 * Math.cos(a), 0.07, z + 0.32 * Math.sin(a));
    s.push(link(v(x, 0.1, z), tip, 0.035, 0.025)); // leg
    s.push(cyl(0.025, 0.05, tip.x, 0, tip.z, 14)); // caster
  }
  s.push(cyl(0.025, 0.36, x, 0.1, z, 18)); // gas column
  s.push(box(0.5, 0.07, 0.48, x, 0.46, z)); // seat
  s.push(link(v(x, 0.53, z + 0.2), v(x, 1.08, z + 0.3), 0.46, 0.05)); // mesh back, leaning back
  for (let k = 1; k < 5; k++) {
    const t = k / 5;
    w.push(...wire([[x - 0.21, 0.55 + 0.53 * t, z + 0.225 + 0.1 * t], [x + 0.21, 0.55 + 0.53 * t, z + 0.225 + 0.1 * t]])); // mesh ribs
  }
  return { solids: s, wires: w };
}

/**
 * RODEO's station, from the lab photos: a white desk against the wall with two monitors, laptop,
 * tablet, keyboard and mouse, an office chair, and the WiBotic wireless charger (white enclosure with
 * its AprilTag, on a black extrusion stand) with the Panther parked in front of it, arm end and
 * receiver pad towards the charger. The wall is behind, at z = -0.45; the Panther is the official model.
 */
function rodeoStation(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const top = 0.74;
  s.push(...desk(1.6, 0.8, top));
  // Two monitors side by side on stands, laptop, tablet, keyboard and mouse.
  for (const x of [-0.28, 0.28]) {
    s.push(box(0.2, 0.012, 0.16, x, top, -0.26), box(0.05, 0.2, 0.03, x, top + 0.012, -0.3));
    s.push(box(0.54, 0.33, 0.025, x, top + 0.13, -0.27));
  }
  s.push(box(0.44, 0.02, 0.14, 0.05, top, 0.08), box(0.06, 0.02, 0.1, 0.36, top, 0.1));
  s.push(box(0.32, 0.015, 0.22, -0.58, top, 0.05)); // laptop base
  s.push(link(v(-0.58, top + 0.015, -0.06), v(-0.58, top + 0.21, -0.13), 0.32, 0.008)); // laptop screen
  s.push(link(v(-0.68, top, 0.2), v(-0.68, top + 0.17, 0.14), 0.25, 0.012)); // tablet on its stand
  w.push(...wire([[0.28, top + 0.1, -0.31], [0.32, top, -0.4], [0.4, 0.3, -0.44], [0.45, 0, -0.44]])); // monitor cables
  // Wall sockets.
  for (const x of [0.5, -1.0]) s.push(box(0.09, 0.09, 0.012, x, 0.3, -0.444));

  // WiBotic charging station: black extrusion stand against the wall, white enclosure facing the room.
  const cx = -1.3;
  for (const x of [cx - 0.15, cx + 0.15]) {
    s.push(box(0.03, 0.58, 0.03, x, 0, -0.38)); // upright
    s.push(box(0.03, 0.03, 0.22, x, 0, -0.32)); // foot
  }
  s.push(box(0.33, 0.03, 0.03, cx, 0.1, -0.38), box(0.33, 0.03, 0.03, cx, 0.52, -0.38)); // cross rails
  const boxBack = -0.36;
  const boxFront = boxBack + 0.16;
  s.push(box(0.36, 0.46, 0.16, cx, 0.1, boxBack + 0.08)); // enclosure
  s.push(box(0.33, 0.43, 0.01, cx, 0.115, boxFront)); // lid
  for (const [dx, y] of [[-0.2, 0.14], [0.2, 0.14], [-0.2, 0.52], [0.2, 0.52]]) s.push(box(0.04, 0.025, 0.02, cx + dx, y, boxBack + 0.04)); // mounting tabs
  const fz = boxFront + 0.012;
  w.push(...wire([[cx - 0.06, 0.29, fz], [cx + 0.06, 0.29, fz], [cx + 0.06, 0.41, fz], [cx - 0.06, 0.41, fz], [cx - 0.06, 0.29, fz]])); // AprilTag
  w.push(...wire([[cx - 0.03, 0.32, fz], [cx + 0.01, 0.32, fz], [cx + 0.01, 0.36, fz], [cx + 0.03, 0.36, fz], [cx + 0.03, 0.38, fz], [cx - 0.03, 0.38, fz], [cx - 0.03, 0.32, fz]])); // tag pattern
  for (const r of [0.03, 0.05, 0.07]) {
    w.push(...wire(Array.from({ length: 9 }, (_, i) => {
      const a = Math.PI * (0.6 + (i / 8) * 0.8);
      return [cx + 0.03 + r * Math.cos(a) * -1, 0.2 + r * Math.sin(a) * -1 + 0.05, fz];
    }))); // wireless logo arcs
  }
  w.push(...wire([[cx + 0.1, 0.1, boxBack + 0.1], [cx + 0.3, 0.02, 0.0], [-1.0, 0.02, -0.2], [-1.0, 0.3, -0.44]])); // pink cable to the socket
  w.push(...circle(cx + 0.25, 0.01, 0.05, 0.12, 20), ...circle(cx + 0.27, 0.02, 0.06, 0.1, 20)); // coiled power cable

  // The Panther docked in front of the charger: arm end (+x in its file) towards the enclosure.
  const robotAt: [number, number, number] = [cx, 0, boxFront + 0.06 + 0.37];
  const pad: ModelParts = { solids: [box(0.02, 0.16, 0.16, 0.37, 0.27, 0)], wires: [] }; // wireless receiver
  return {
    solids: [...s, ...officeChair(0.0, 0.72).solids],
    wires: [...w, ...officeChair(0.0, 0.72).wires],
    cad: [{ file: 'rodeo.glb', position: robotAt, rotation: 90, withCad: pad, fallback: place(rodeo(), robotAt, 90) }],
  };
}

/**
 * PUPPET's table-to-shelf task (arXiv 2611.26350): TIAGo picks a plastic cylinder off a table and
 * places it on a shelf, starting from a home pose 1.7 m from the table. The cylinder and the robot's
 * base carry OptiTrack marker clusters. Sizes of the table, shelf and cylinder aren't given; these
 * are estimates. Frame: the table at -z, TIAGo facing it from +z, the shelf to TIAGo's side at +x,
 * perpendicular to its heading and facing it (it turns 90° to place the cylinder).
 */
function puppetSetup(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const top = 0.74;
  const tableZ = -0.85;
  s.push(...table(1.2, 0.6, top, 0, tableZ));
  // Plastic cylinder with a rigid-body marker cluster on top.
  const c = v(-0.15, top, tableZ + 0.05);
  s.push(cyl(0.035, 0.12, c.x, c.y, c.z, 20));
  const markers = (at: V3, r: number, n: number, stem: number) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI + 0.4;
      const tip = v(at.x + r * Math.cos(a), at.y + stem * (1 + (i % 2) * 0.5), at.z + r * Math.sin(a));
      w.push(...wire([[at.x, at.y, at.z], tip.toArray()]));
      s.push(ball(0.007, tip));
    }
  };
  markers(v(c.x, c.y + 0.12, c.z), 0.03, 4, 0.03);
  // TIAGo at its home pose facing the table (official model; the code one if the file is missing).
  const home: [number, number, number] = [0, 0, tableZ + 1.7];
  // Open shelf unit to TIAGo's side, shelves facing it: four posts, four boards.
  const [shelfX, shelfZ] = [1.25, home[2] - 0.5];
  const [sw, sd, sh] = [0.8, 0.4, 1.2];
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) s.push(box(0.03, sh, 0.03, shelfX + (dx * (sd - 0.03)) / 2, 0, shelfZ + (dz * (sw - 0.03)) / 2));
  for (const y of [0.08, 0.45, 0.82, sh - 0.02]) s.push(box(sd, 0.02, sw, shelfX, y, shelfZ));
  const base: ModelParts = { solids: [], wires: [] }; // marker cluster on the mobile base, in the file's frame
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 2 * Math.PI + 0.3;
    const tip = v(-0.12 + 0.05 * Math.cos(a), 0.33 + (i % 2) * 0.02, 0.05 * Math.sin(a));
    base.solids.push(ball(0.008, tip), rod(v(-0.12, 0.3, 0), tip, 0.003));
  }
  return {
    solids: s,
    wires: w,
    cad: [{ file: 'tiago.glb', position: home, rotation: 90, withCad: base, fallback: place(tiago(), home, 180) }],
  };
}

/**
 * ONCE: accessible robot-assisted microwave cell, from lab photos. A sit-stand desk with a Kinova-style
 * arm on a black base plate, a black microwave (door open), the grey accessible control box (big red
 * STOP, HOME/OPEN/START buttons, time knob), a food container in a black handled holder on a round
 * tray, a joystick and mini PC, blue tape marking the work area, and a black board at the left end
 * with a depth camera on a short tripod. Sizes are estimates. Front +z.
 */
function onceSetup(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const top = 0.74;
  const [DW, DD] = [1.6, 0.8];
  s.push(...desk(DW, DD, top));
  // Blue tape: a rectangle round the container's spot and a line across the desk.
  w.push(...rect(-0.15, -0.05, 0.35, 0.4, top + 0.001));
  w.push(...wire([[-0.3, top + 0.001, -DD / 2], [-0.3, top + 0.001, DD / 2]]));
  // Kinova-style arm on its base plate, reaching over the container.
  const b = v(-0.5, top, -0.22);
  s.push(box(0.26, 0.02, 0.26, b.x, top, b.z));
  const joints = [
    v(b.x, top + 0.02, b.z),
    v(b.x, top + 0.32, b.z),
    v(b.x + 0.12, top + 0.55, b.z + 0.02),
    v(b.x + 0.45, top + 0.48, b.z + 0.05),
    v(b.x + 0.56, top + 0.25, b.z + 0.2),
    v(b.x + 0.6, top + 0.15, b.z + 0.32),
  ];
  const radii = [0.05, 0.045, 0.04, 0.035, 0.03];
  joints.slice(1).forEach((j, i) => {
    s.push(rod(joints[i], j, radii[i]));
    s.push(axle(j, j.clone().sub(joints[i]), radii[i] + 0.006, 0.025, 24)); // grey ring at the joint
  });
  const wrist = joints[joints.length - 1];
  for (const a of [0, 2.1, 4.2]) {
    const tip = v(wrist.x + 0.035 * Math.cos(a), wrist.y - 0.08, wrist.z + 0.035 * Math.sin(a));
    s.push(link(wrist, tip, 0.018, 0.012)); // three fingers
  }
  // Microwave at the back right, door open towards the arm.
  const m = v(0.48, top, -0.16);
  const [mw, mh, md] = [0.46, 0.27, 0.36];
  s.push(box(mw, mh, md, m.x, top, m.z));
  const fz = m.z + md / 2 + 0.001;
  w.push(...wire([[m.x - mw / 2 + 0.03, top + 0.03, fz], [m.x + 0.08, top + 0.03, fz], [m.x + 0.08, top + mh - 0.03, fz], [m.x - mw / 2 + 0.03, top + mh - 0.03, fz], [m.x - mw / 2 + 0.03, top + 0.03, fz]])); // cavity
  for (const y of [0.18, 0.08]) s.push(axle(v(m.x + 0.16, top + y, fz), v(0, 0, 1), 0.025, 0.02, 20)); // knobs
  const hinge = v(m.x - mw / 2, top, fz);
  s.push(box(0.32, mh - 0.01, 0.025, 0, 0, 0).translate(0.16, 0, 0).rotateY(Math.PI * 0.55).translate(hinge.x, hinge.y, hinge.z)); // door
  // Control box at the front right: big red STOP on an orange ring, small buttons, time knob.
  const k = v(0.55, top, 0.25);
  s.push(box(0.22, 0.07, 0.16, k.x, top, k.z));
  s.push(cyl(0.035, 0.004, k.x, top + 0.07, k.z + 0.02, 24), cyl(0.024, 0.018, k.x, top + 0.074, k.z + 0.02, 20));
  for (const dx of [-0.07, 0.07]) s.push(cyl(0.008, 0.006, k.x + dx, top + 0.07, k.z + 0.03, 12));
  s.push(cyl(0.014, 0.022, k.x + 0.05, top + 0.07, k.z - 0.045, 16)); // time knob
  w.push(...wire([[k.x + 0.11, top + 0.05, k.z - 0.02], [k.x + 0.2, top, k.z - 0.05], [k.x + 0.25, 0.3, k.z - 0.1], [k.x + 0.3, 0, k.z - 0.1]])); // USB cable
  // Food container in its handled holder on a round black tray.
  const f = v(0.1, top, 0.17);
  s.push(cyl(0.14, 0.015, f.x, top, f.z, 32));
  s.push(box(0.17, 0.07, 0.17, f.x, top + 0.015, f.z));
  s.push(link(v(f.x - 0.1, top + 0.015, f.z), v(f.x - 0.1, top + 0.11, f.z), 0.05, 0.01));
  s.push(link(v(f.x + 0.1, top + 0.015, f.z), v(f.x + 0.1, top + 0.11, f.z), 0.05, 0.01));
  s.push(box(0.2, 0.01, 0.05, f.x, top + 0.11, f.z)); // strap over the lid
  s.push(cyl(0.006, 0.04, f.x, top + 0.12, f.z, 10), cyl(0.025, 0.008, f.x, top + 0.16, f.z, 20)); // orange grip
  // Joystick and mini PC at the back left.
  s.push(box(0.07, 0.03, 0.09, -0.62, top, 0.02), cyl(0.008, 0.07, -0.62, top + 0.03, 0.02, 10), cyl(0.014, 0.02, -0.62, top + 0.1, 0.02, 12));
  s.push(box(0.12, 0.05, 0.12, -0.25, top, -0.28));
  // Black board standing at the left end, with a depth camera on a short tripod on the desk.
  s.push(box(0.03, 1.15, 0.5, -DW / 2 - 0.04, 0, -0.05), box(0.25, 0.03, 0.3, -DW / 2 - 0.04, 0, -0.05));
  const t = v(-0.7, top, 0.25);
  s.push(cyl(0.008, 0.28, t.x, top, t.z, 10), box(0.09, 0.025, 0.025, t.x, top + 0.28, t.z));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * 2 * Math.PI;
    w.push(...wire([[t.x, top + 0.06, t.z], [t.x + 0.07 * Math.cos(a), top, t.z + 0.07 * Math.sin(a)]]));
  }
  return { solids: s, wires: w };
}

// ---------------------------------------------------------------------------------------------------
// Milan's projects without lab hardware of their own. Generic, code-built and schematic: the papers
// don't give the robots' models or sizes, so all sizes below are estimates at plausible true size.
// Links, routes and signals are static dashed lines (nothing moves, so reduced motion needs nothing).

/** Dashed line from a to b: `dash` long pieces with `gap` between them, as wire segments. */
function dashed(a: V3, b: V3, dash = 0.08, gap = 0.06): number[] {
  const len = a.distanceTo(b);
  const out: number[] = [];
  for (let t = 0; t < len; t += dash + gap) {
    const p = a.clone().lerp(b, t / len);
    const q = a.clone().lerp(b, Math.min(t + dash, len) / len);
    out.push(...p.toArray(), ...q.toArray());
  }
  return out;
}

/** Dashed horizontal arc round (cx, y, cz), radius r, from angle a0 to a1 (radians, 0 = +x, towards +z). */
function dashedArc(cx: number, y: number, cz: number, r: number, a0: number, a1: number): number[] {
  const n = Math.max(4, Math.round((Math.abs(a1 - a0) * r) / 0.07));
  const out: number[] = [];
  for (let i = 0; i < n; i += 2) {
    const p = (k: number) => {
      const a = a0 + ((a1 - a0) * k) / n;
      return [cx + r * Math.cos(a), y, cz + r * Math.sin(a)];
    };
    out.push(...p(i), ...p(Math.min(i + 1, n)));
  }
  return out;
}

/** Small table with a desktop arm reaching forward (+x), its gripper at the returned tool point. */
function tableArm(s: THREE.BufferGeometry[], x: number, z: number, top = 0.74): V3 {
  s.push(...table(0.6, 0.6, top, x, z));
  const b = v(x - 0.12, top, z);
  const joints = [v(b.x, top + 0.02, b.z), v(b.x, top + 0.16, b.z), v(b.x + 0.06, top + 0.42, b.z), v(b.x + 0.3, top + 0.36, b.z), v(b.x + 0.34, top + 0.2, b.z)];
  s.push(cyl(0.06, 0.02, b.x, top, b.z, 20), cyl(0.045, 0.14, b.x, top + 0.02, b.z, 20)); // base and turret
  const r = [0.04, 0.035, 0.03, 0.025];
  joints.slice(1).forEach((j, i) => {
    if (i) s.push(link(joints[i], j, r[i]));
    s.push(axle(j, v(0, 0, 1), r[i] + 0.008, 0.07, 16)); // joint
  });
  const tool = joints[joints.length - 1];
  s.push(box(0.05, 0.03, 0.07, tool.x, tool.y - 0.04, tool.z)); // gripper palm
  for (const dz of [-0.022, 0.022]) s.push(box(0.012, 0.05, 0.012, tool.x, tool.y - 0.09, tool.z + dz));
  return tool;
}

/** Monitor on a foot, its screen facing +x, centred on (x, z) at desk height `top`. Returns the screen centre. */
function monitor(s: THREE.BufferGeometry[], x: number, z: number, top: number, w = 0.6, h = 0.36): V3 {
  s.push(box(0.18, 0.015, 0.22, x, top, z), box(0.03, 0.14, 0.05, x - 0.02, top + 0.015, z));
  s.push(box(0.03, h, w, x, top + 0.12, z));
  return v(x + 0.016, top + 0.12 + h / 2, z);
}

/**
 * D2D (Edge robotics): two small delivery robots on a dashed route between two drop points on the
 * floor (taped squares, a parcel on one). The paper's demo used two mobile robots; their type isn't
 * given here, so these are generic. Centre of the route at the origin.
 */
function d2dDelivery(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const y = 0.003;
  const A = v(-0.9, y, -1.4);
  const corner = v(-0.9, y, 1.4);
  const B = v(0.9, y, 1.4);
  for (const p of [A, B]) {
    w.push(...rect(p.x - 0.3, p.z - 0.3, p.x + 0.3, p.z + 0.3, y)); // drop point
    w.push(...wire([[p.x - 0.18, y, p.z - 0.18], [p.x + 0.18, y, p.z + 0.18]]), ...wire([[p.x - 0.18, y, p.z + 0.18], [p.x + 0.18, y, p.z - 0.18]]));
  }
  s.push(box(0.26, 0.2, 0.2, B.x, 0, B.z)); // parcel waiting at B
  w.push(...wire([[B.x - 0.13, 0.2, B.z], [B.x + 0.13, 0.2, B.z]])); // tape on the parcel
  w.push(...dashed(v(A.x, y, A.z + 0.3), v(corner.x, y, corner.z), 0.12, 0.08), ...dashed(corner, v(B.x - 0.3, y, B.z), 0.12, 0.08));
  // A robot: wheeled base with a cargo box and a short sensor mast, front +x before turning.
  const robot = (x: number, z: number, deg: number) => {
    const r: ModelParts = { solids: [], wires: [] };
    const R = 0.06;
    r.solids.push(box(0.5, 0.14, 0.34, 0, 0.05, 0)); // base
    r.solids.push(box(0.4, 0.2, 0.3, -0.03, 0.19, 0)); // cargo box
    r.wires.push(...wire([[-0.23, 0.39, 0], [0.17, 0.39, 0]])); // lid seam
    r.solids.push(cyl(0.012, 0.16, 0.18, 0.39, 0, 10), cyl(0.035, 0.03, 0.18, 0.55, 0, 16)); // mast and sensor
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) r.solids.push(axle(v(sx * 0.17, R, sz * 0.18), v(0, 0, 1), R, 0.04, 16));
    const placed = place(r, [x, 0, z], deg);
    s.push(...placed.solids);
    w.push(...placed.wires);
  };
  robot(A.x, -0.2, -90); // heading +z along the first leg
  robot(-0.05, B.z, 0); // heading +x along the second
  return { solids: s, wires: w };
}

/**
 * Digital twin of an arm over 5G (5G-DIVE demo): the arm on a table with a 5G antenna, and a dashed
 * radio link to a monitor that shows the arm's outline (its twin). Monitor at the back (-z).
 */
function digitalTwin(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  tableArm(s, 0, 0.7);
  // 5G antenna on the table's back corner: a mast with a flat panel.
  const ant = v(-0.22, 0.74, 0.92);
  s.push(cyl(0.01, 0.32, ant.x, ant.y, ant.z, 10), box(0.03, 0.16, 0.08, ant.x, ant.y + 0.32, ant.z));
  // Desk with the monitor, screen facing +x (towards the view).
  s.push(...table(0.6, 0.8, 0.74, 0, -0.7));
  const c = monitor(s, -0.12, -0.7, 0.74);
  // The twin on screen: the arm's outline as line work on the screen face.
  const o = (dy: number, dz: number) => [c.x, c.y + dy, c.z + dz];
  w.push(...wire([o(-0.13, -0.12), o(-0.13, -0.04), o(-0.08, -0.04), o(-0.08, -0.08), o(0.09, -0.04), o(0.06, 0.1), o(-0.04, 0.13)]));
  w.push(...wire([o(-0.13, -0.16), o(-0.13, 0.0)])); // its table
  // Radio link from the antenna to the monitor, arcing over the gap.
  const top = v(ant.x, ant.y + 0.48, ant.z);
  const mid = v(-0.15, 1.35, 0.1);
  const end = v(c.x - 0.04, c.y + 0.22, c.z);
  w.push(...dashed(top, mid, 0.06, 0.05), ...dashed(mid, end, 0.06, 0.05));
  return { solids: s, wires: w };
}

/**
 * FoReCo: a joystick on a desk controlling an arm across the room over a lossy wireless link. The
 * dashed link is broken (missing commands) part-way, then mended (recovered) as a solid run to the arm.
 * Desk at the front left (+z, -x), arm at the back right.
 */
function forecoTeleop(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const D = v(-0.75, 0, 0.95);
  s.push(...desk(0.9, 0.6, 0.74).map((g) => g.translate(D.x, 0, D.z)));
  // Joystick: base, stick and knob.
  const j = v(D.x + 0.15, 0.74, D.z);
  s.push(box(0.12, 0.04, 0.14, j.x, j.y, j.z), cyl(0.008, 0.1, j.x, j.y + 0.04, j.z, 10), cyl(0.02, 0.03, j.x, j.y + 0.14, j.z, 12));
  s.push(box(0.3, 0.02, 0.12, D.x - 0.25, 0.74, D.z + 0.1)); // laptop keyboard
  const tool = tableArm(s, 0.85, -0.9);
  // The link: dashes, two missing (lost packets, marked with ticks), then a solid recovered run.
  const a = v(j.x, j.y + 0.2, j.z);
  const b = v(tool.x - 0.08, tool.y + 0.18, tool.z);
  const at = (t: number) => a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t + 0.35 * Math.sin(Math.PI * t));
  const n = 24;
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 0.55) / n;
    if (t0 >= 0.62) w.push(...at(t0).toArray(), ...at((i + 1) / n).toArray()); // mended: continuous
    else if (i === 9 || i === 12) {
      const m = at((i + 0.3) / n);
      w.push(m.x, m.y - 0.03, m.z, m.x, m.y + 0.03, m.z); // a lost command: a tick, no dash
    } else w.push(...at(t0).toArray(), ...at(t1).toArray());
  }
  return { solids: s, wires: w };
}

/**
 * waveSLAM: a mobile robot with a Lidar puck and two mmWave radios on a mast, and dashed signal rays
 * from one radio bouncing off the glass wall (+x) back to the other. Front +x.
 */
function waveSlam(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const R = 0.06;
  s.push(box(0.46, 0.16, 0.38, 0, 0.04, 0)); // base
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.push(axle(v(sx * 0.15, R, sz * 0.2), v(0, 0, 1), R, 0.04, 16));
  s.push(box(0.36, 0.02, 0.3, 0, 0.2, 0)); // deck
  s.push(cyl(0.05, 0.06, 0.1, 0.22, 0, 20)); // Lidar puck
  s.push(box(0.03, 0.66, 0.03, -0.12, 0.22, 0)); // mast
  const radio = (z: number) => {
    s.push(box(0.03, 0.08, 0.12, -0.09, 0.82, z)); // radio, antenna face +x
    return v(-0.07, 0.86, z);
  };
  const tx = radio(-0.09);
  const rx = radio(0.09);
  // Rays to the glass wall and back: the wall is 1.45 m along +x from here (ROOM.x1).
  const hit = v(1.44, 0.98, -0.35);
  const hit2 = v(1.44, 0.98, 0.35);
  w.push(...dashed(tx, hit, 0.07, 0.05), ...dashed(hit, rx, 0.07, 0.05));
  w.push(...dashed(tx, hit2, 0.07, 0.05), ...dashed(hit2, rx, 0.07, 0.05));
  return { solids: s, wires: w };
}

/**
 * 802.11bf passive sensing: two Wi-Fi access points on the back wall (-z) sensing a person across the
 * corridor in front of them: dashed waves spread from each AP, and the person stands where they meet.
 */
function passiveSensing(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const wallZ = -0.7; // back wall's inner face, from this position
  const y = 0.95;
  for (const x of [-0.55, 0.55]) {
    s.push(box(0.2, 0.04, 0.035, x, y - 0.02, wallZ + 0.0175)); // AP body on the wall
    for (const dx of [-0.07, 0.07]) s.push(cyl(0.006, 0.12, x + dx, y + 0.02, wallZ + 0.02, 8)); // antennas
    for (const r of [0.35, 0.65, 0.95]) w.push(...dashedArc(x, y, wallZ, r, 0.2, Math.PI - 0.2));
  }
  // Person: legs, torso, arms, head; about 1.7 m tall, facing +x.
  const P = v(0, 0, 0.55);
  for (const dz of [-0.09, 0.09]) s.push(rod(v(P.x, 0, P.z + dz), v(P.x, 0.85, P.z + dz * 0.7), 0.055));
  s.push(box(0.2, 0.55, 0.36, P.x, 0.85, P.z)); // torso
  for (const dz of [-0.22, 0.22]) s.push(rod(v(P.x, 1.36, P.z + dz), v(P.x + 0.02, 0.82, P.z + dz * 1.05), 0.04));
  s.push(cyl(0.04, 0.08, P.x, 1.4, P.z, 12));
  s.push(new THREE.SphereGeometry(0.11, 16, 12).translate(P.x, 1.59, P.z)); // head
  return { solids: s, wires: w };
}

export const MODELS: Record<RobotShape, () => ModelParts> = {
  box: () => ({ solids: [box(0.5, 0.8, 0.5)], wires: [] }),
  tiago,
  rodeo,
  'rodeo-station': rodeoStation,
  'alfred-desk': alfredDesk,
  'puppet-setup': puppetSetup,
  'once-setup': onceSetup,
  'd2d-delivery': d2dDelivery,
  'digital-twin': digitalTwin,
  'foreco-teleop': forecoTeleop,
  'wave-slam': waveSlam,
  'passive-sensing': passiveSensing,
};
