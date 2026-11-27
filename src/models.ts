import * as THREE from 'three';

// Code-built models of the lab's hardware, at real size in metres: base on y = 0, centred on x = z = 0,
// front facing +z. Each is solids (drawn as edges + silhouette) plus `wires`, extra line work for cables,
// rollers and markings that would be noise as geometry. Proportions come from the project images on
// cyphy.life and manufacturer datasheets where known; see CREDITS.md.

import type { RobotShape } from './ui';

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
// Milan's projects, drawn from the hardware in their papers and videos (sources in CREDITS.md):
// TurtleBot 2 (Kobuki + hexagon plates) and Niryo One are official CAD; the smaller devices are
// code-built from spec-sheet sizes, and furniture from the video frames (estimates).
// Links, routes and signals are static dashed lines (nothing moves, so reduced motion needs nothing).

/** Capsule (rounded rod) from a to b: smooth, so only its outline is drawn. */
function capsule(a: V3, b: V3, r: number): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const g = new THREE.CapsuleGeometry(r, Math.max(1e-3, dir.length()), 4, 14);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5);
  return g.translate(m.x, m.y, m.z);
}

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

/** Dashed arc from a to b, bowed `lift` metres upwards in the middle. */
function dashedBow(a: V3, b: V3, lift: number, n = 24): number[] {
  const at = (t: number) => a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t + lift * Math.sin(Math.PI * t));
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(...at(i / n).toArray(), ...at((i + 0.55) / n).toArray());
  return out;
}

/** Box with rounded vertical edges (w along x, d along z), standing on y0. */
function roundedBox(w: number, h: number, d: number, r: number, x = 0, y0 = 0, z = 0) {
  const s = new THREE.Shape();
  const [a, b] = [w / 2 - r, d / 2 - r];
  s.moveTo(-a, -d / 2).lineTo(a, -d / 2).absarc(a, -b, r, -Math.PI / 2, 0, false).lineTo(w / 2, b)
    .absarc(a, b, r, 0, Math.PI / 2, false).lineTo(-a, d / 2).absarc(-a, b, r, Math.PI / 2, Math.PI, false)
    .lineTo(-w / 2, -b).absarc(-a, -b, r, Math.PI, Math.PI * 1.5, false);
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 4 }).rotateX(-Math.PI / 2).translate(x, y0, z);
}

const TB2_TOP = 0.41; // TurtleBot 2 top plate's upper face (turtlebot_description hexagons stack)
const TB2_MIDDLE = 0.204; // middle plate's upper face
const TB2_BOTTOM = 0.147; // bottom plate's upper face

/** Code stand-in for the TurtleBot 2 file: Kobuki base, three hexagon plates, poles. Front +x. */
function turtlebot2Standin(): ModelParts {
  const s = [cyl(0.176, 0.1, 0, 0.01, 0, 32)];
  for (const y of [TB2_BOTTOM, TB2_MIDDLE, TB2_TOP]) s.push(cyl(0.17, 0.006, 0, y - 0.006, 0, 6));
  for (const a of [0.5, 2.6, 3.7, 5.8]) s.push(cyl(0.006, TB2_TOP - 0.11, 0.13 * Math.cos(a), 0.11, 0.13 * Math.sin(a), 8));
  return { solids: s, wires: [] };
}

/** A TurtleBot 2 (official CAD) at `at`, turned `deg`, carrying `extra` (code-built, robot frame). */
function turtlebot2(at: [number, number, number], deg: number, extra: THREE.BufferGeometry[]): CadSlot {
  const standin = turtlebot2Standin();
  return {
    file: 'turtlebot2.glb',
    position: at,
    rotation: deg,
    withCad: { solids: extra, wires: [] },
    fallback: place({ solids: [...standin.solids, ...extra.map((g) => g.clone())], wires: [] }, at, deg),
    crease: 45,
  };
}

/** Slamtec RPLIDAR A2 (Ø76 × 41 mm): fixed base and spinning cap. Base on y0. */
const rplidarA2 = (x: number, y0: number, z: number) => [cyl(0.038, 0.018, x, y0, z, 24), cyl(0.035, 0.023, x, y0 + 0.018, z, 24)];

/**
 * MikroTik wAP 60G (185 × 85 × 30 mm) with its upper cover off, as in the papers' photos: white stand
 * and lower housing, the bare board with the 60 GHz array, the heatsink on top. Array face +x, base y = 0.
 */
function wap60g(): ModelParts {
  return {
    solids: [
      box(0.07, 0.012, 0.09, -0.01, 0, 0), // stand
      box(0.03, 0.09, 0.085, 0, 0.012, 0), // lower housing
      box(0.004, 0.06, 0.08, 0.006, 0.102, 0), // bare board (array side)
      box(0.024, 0.03, 0.075, -0.004, 0.162, 0), // heatsink
    ],
    wires: [0.012, 0.177, -0.03, 0.012, 0.177, 0.03, 0.012, 0.185, -0.03, 0.012, 0.185, 0.03], // heatsink fins
  };
}

/** Wired Xbox 360 pad (about 155 × 105 × 60 mm): body, two grips, sticks. Front (the cable end) -z. */
function gamepad(): THREE.BufferGeometry[] {
  return [
    roundedBox(0.11, 0.035, 0.06, 0.02, 0, 0.01, -0.005), // body
    rod(v(-0.04, 0.025, 0.0), v(-0.06, 0.02, 0.05), 0.022), // grips
    rod(v(0.04, 0.025, 0.0), v(0.06, 0.02, 0.05), 0.022),
    cyl(0.011, 0.012, -0.03, 0.045, -0.01, 12), // left stick
    cyl(0.011, 0.012, 0.015, 0.045, 0.012, 12), // right stick
  ];
}

/** Laptop open towards +z (screen at the back, -z): w wide. Base on y0, centred on (x, z). */
function laptop(x: number, y0: number, z: number, w = 0.36, d = 0.25): THREE.BufferGeometry[] {
  const screen = box(w, d, 0.008, 0, 0, 0).rotateX(-0.25).translate(x, y0 + 0.02, z - d / 2);
  return [box(w, 0.02, d, x, y0, z), screen];
}

/** Niryo One gripper (not in the official arm files): palm and two fingers along `dir` from `hand`. */
function niryoGripper(hand: V3, dir: V3): THREE.BufferGeometry[] {
  const d = dir.clone().normalize();
  const palm = hand.clone().addScaledVector(d, 0.025);
  const tip = hand.clone().addScaledVector(d, 0.075);
  const side = new THREE.Vector3(0, 0, 1);
  return [
    new THREE.BoxGeometry(0.05, 0.03, 0.06).lookAt(d).translate(palm.x, palm.y, palm.z),
    link(palm.clone().addScaledVector(side, 0.018), tip.clone().addScaledVector(side, 0.012), 0.01, 0.012),
    link(palm.clone().addScaledVector(side, -0.018), tip.clone().addScaledVector(side, -0.012), 0.01, 0.012),
  ];
}
// Where the hand ends in scans/cad/niryo-one.glb (pose joint_2 -0.5, joint_3 0.4, joint_5 -1.0).
const NIRYO_HAND = v(0.327, 0.358, 0);
const NIRYO_DIR = v(0.454, -0.891, 0);

/** Niryo One (official CAD) standing at `at` on a table, turned `deg`; front (its reach) +x. */
function niryoOne(at: [number, number, number], deg: number): CadSlot {
  const gripper = niryoGripper(NIRYO_HAND, NIRYO_DIR);
  // Stand-in from the URDF lengths: base, shoulder, upper arm, forearm to the hand.
  const sh = v(0, 0.183, 0);
  const el = v(-0.07, 0.38, 0);
  const standin: ModelParts = {
    solids: [box(0.16, 0.1, 0.18), cyl(0.06, 0.08, 0, 0.1, 0, 20), link(sh, el, 0.06), link(el, NIRYO_HAND, 0.045), ...gripper.map((g) => g.clone())],
    wires: [],
  };
  return { file: 'niryo-one.glb', position: at, rotation: deg, withCad: { solids: gripper, wires: [] }, fallback: place(standin, at, deg), crease: 50 };
}

/**
 * D2D (Edge robotics, 5G-CORAL demo): two Kobuki TurtleBot 2s, each with an RPLIDAR A2, a laptop on
 * the lower deck and two Wi-Fi antennas, driving side by side with one parcel laid across both top
 * plates, on a straight dashed route from the storehouse (parcels waiting) to the recipient's drop point.
 */
function d2dDelivery(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const y = 0.003;
  const kit = () => [
    ...rplidarA2(0.02, TB2_MIDDLE, 0),
    box(0.26, 0.022, 0.2, -0.03, TB2_BOTTOM, 0), // laptop, closed, on the lower deck
    cyl(0.005, 0.11, -0.1, TB2_TOP, 0.12, 8), cyl(0.005, 0.11, -0.1, TB2_TOP, -0.12, 8), // Wi-Fi antennas
  ];
  const zRobots = -0.45;
  const cad = [turtlebot2([-0.19, 0, zRobots], -90, kit()), turtlebot2([0.19, 0, zRobots], -90, kit())];
  s.push(box(0.65, 0.33, 0.35, 0, TB2_TOP, zRobots)); // the parcel across both robots
  w.push(-0.325, TB2_TOP + 0.33, zRobots, 0.325, TB2_TOP + 0.33, zRobots); // tape seam
  // Storehouse (start) and recipient (end): taped squares; parcels waiting at the storehouse.
  const [A, B] = [v(0, y, -1.75), v(0, y, 1.75)];
  for (const p of [A, B]) w.push(...rect(p.x - 0.45, p.z - 0.45, p.x + 0.45, p.z + 0.45, y));
  w.push(...wire([[B.x - 0.25, y, B.z - 0.25], [B.x + 0.25, y, B.z + 0.25]]), ...wire([[B.x - 0.25, y, B.z + 0.25], [B.x + 0.25, y, B.z - 0.25]]));
  s.push(box(0.5, 0.3, 0.32, A.x - 0.05, 0, A.z), box(0.4, 0.25, 0.3, A.x + 0.02, 0.3, A.z + 0.01));
  w.push(...dashed(v(0, y, A.z + 0.45), v(0, y, B.z - 0.45), 0.14, 0.09));
  return { solids: s, wires: w, cad };
}

/**
 * Digital twin over 5G (5G-DIVE demo at 5TONIC): a Niryo One on a small grey table with the Huawei 5G
 * CPE Pro beside it (its 5G link), an Xbox pad and the red cube to pick; behind, a black wire-mesh
 * panel on castors with the screen showing the arm's twin in CoppeliaSim. Front (viewer side) +x.
 */
function digitalTwin(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const top = 0.75;
  s.push(...table(0.6, 0.8, top));
  const cad = [niryoOne([-0.06, top, 0.15], 0)];
  s.push(roundedBox(0.099, 0.215, 0.107, 0.03, 0.0, top, -0.27)); // Huawei 5G CPE Pro
  s.push(...gamepad().map((g) => g.rotateY(Math.PI / 2).translate(0.13, top, -0.08)));
  s.push(box(0.03, 0.03, 0.03, 0.2, top, 0.2)); // red cube
  // Wire-mesh panel: frame, grid, shelf, castors; screen on it.
  const px = -0.42;
  const [H, W] = [1.8, 1.0];
  for (const z of [-W / 2, W / 2]) s.push(box(0.03, H, 0.03, px, 0.08, z));
  for (const y of [0.08, 0.08 + H]) s.push(box(0.03, 0.03, W, px, y - 0.015, 0));
  for (let z = -W / 2 + 0.1; z < W / 2 - 0.01; z += 0.1) w.push(px, 0.1, z, px, 0.08 + H - 0.02, z);
  for (let y = 0.2; y < 0.08 + H; y += 0.1) w.push(px, y, -W / 2, px, y, W / 2);
  for (const z of [-W / 2, W / 2]) s.push(cyl(0.03, 0.05, px, 0.02, z, 12), box(0.3, 0.03, 0.04, px, 0.05, z));
  s.push(box(0.15, 0.02, 0.6, px + 0.09, 1.12, 0)); // shelf
  const tv = { x: px + 0.04, y: 1.3, w: 0.72, h: 0.42 };
  s.push(box(0.04, tv.h, tv.w, tv.x, tv.y, 0));
  // The twin on screen: the arm's outline in the simulator.
  const f = tv.x + 0.021;
  const o = (dy: number, dz: number) => [f, tv.y + dy, dz];
  w.push(...wire([o(0.06, -0.2), o(0.06, 0.2)])); // its table
  w.push(...wire([o(0.06, -0.06), o(0.1, -0.06), o(0.1, -0.03), o(0.22, -0.05), o(0.3, 0.04), o(0.24, 0.1), o(0.2, 0.1)]));
  // 5G link: from the CPE up and over to the screen (the twin runs on the edge server, over 5G).
  w.push(...dashedBow(v(0.0, top + 0.24, -0.27), v(tv.x + 0.03, tv.y + tv.h, -0.25), 0.45, 18));
  return { solids: s, wires: w, cad };
}

/**
 * FoReCo (SIGCOMM '22 demo): one white table. From the left: the wired Xbox 360 pad, the edge PC, the
 * Netgear switch and the Linksys WAP300N access point, the yellow block and place markers, the fog PC,
 * and the Niryo One at the right end. The link from pad to arm is dashed, broken part-way (lost
 * commands, marked with ticks) and then solid (recovered by FoReCo). Front (operator side) +z.
 */
function forecoTeleop(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const top = 0.74;
  s.push(...table(1.6, 0.8, top));
  const arm = { x: 0.62, z: -0.12 };
  const cad = [niryoOne([arm.x, top, arm.z], -90)]; // facing the operator side (+z), as in the video
  const pad = v(-0.6, top, 0.22);
  s.push(...gamepad().map((g) => g.rotateY(0.3).translate(pad.x, top, pad.z)));
  s.push(box(0.22, 0.07, 0.2, -0.45, top, -0.2)); // edge PC
  s.push(box(0.16, 0.03, 0.1, -0.02, top, -0.26)); // switch
  s.push(box(0.17, 0.035, 0.15, 0.0, top, 0.12)); // access point
  for (const dx of [-0.05, 0.05]) s.push(cyl(0.006, 0.11, dx, top + 0.035, 0.06, 8)); // its antennas
  s.push(box(0.025, 0.05, 0.025, 0.28, top, 0.15), box(0.02, 0.003, 0.12, 0.33, top, 0.2)); // block, strip
  s.push(box(0.22, 0.07, 0.2, 0.28, top, -0.22)); // fog PC
  for (const dx of [0.12, 0.2]) s.push(box(0.03, 0.004, 0.03, arm.x + dx, top, arm.z + 0.3)); // place markers
  // Pad cable to the edge PC.
  w.push(...wire([[pad.x, top + 0.02, pad.z - 0.04], [pad.x + 0.05, top + 0.005, pad.z - 0.2], [-0.45, top + 0.03, -0.1]]));
  // The link: dashes, two missing (lost commands), then a solid recovered run to the gripper.
  const hand = NIRYO_HAND.clone().add(NIRYO_DIR.clone().multiplyScalar(0.06));
  const a = v(pad.x, top + 0.12, pad.z);
  const b = v(arm.x, top + hand.y + 0.05, arm.z + hand.x);
  const at = (t: number) => a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t + 0.4 * Math.sin(Math.PI * t));
  const n = 24;
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    if (t0 >= 0.62) w.push(...at(t0).toArray(), ...at((i + 1) / n).toArray());
    else if (i === 9 || i === 12) {
      const m = at((i + 0.3) / n);
      w.push(m.x, m.y - 0.03, m.z, m.x, m.y + 0.03, m.z);
    } else w.push(...at(t0).toArray(), ...at((i + 0.55) / n).toArray());
  }
  return { solids: s, wires: w, cad };
}

/**
 * waveSLAM: the paper's prototype. A Kobuki TurtleBot 2 with an RPLiDAR A2 on the middle plate, a
 * Raspberry Pi on the lower deck, and on the top plate two MikroTik wAP 60G radios (covers off) at
 * either end, facing the same way (+x), with black pyramid RF absorber between them. Dashed rays leave
 * one radio, bounce off the glass wall and return to the other.
 */
function waveSlam(): ModelParts {
  const radios = [-0.14, 0.14].map((z) => place(wap60g(), [0.02, TB2_TOP, z], 0));
  // RF absorber (Fig. 3): two pyramid-foam blocks back to back between the radios, each a 20 mm base
  // with 3 × 4 square pyramids (40 mm base, 50 mm tall) pointing out at a radio. Sizes from the photo.
  const absorber: THREE.BufferGeometry[] = [];
  const [P, H, B] = [0.04, 0.05, 0.02]; // pyramid base, pyramid height, backing thickness
  for (const sz of [-1, 1]) {
    absorber.push(box(3 * P, 4 * P, B, 0, TB2_TOP, sz * (B / 2)));
    for (let col = 0; col < 3; col++) {
      for (let row = 0; row < 4; row++) {
        const pyramid = new THREE.ConeGeometry(P / Math.SQRT2, H, 4, 1).rotateY(Math.PI / 4) // square base
          .rotateX((sz * Math.PI) / 2) // point along ±z
          .translate((col - 1) * P, TB2_TOP + (row + 0.5) * P, sz * (B + H / 2));
        absorber.push(pyramid);
      }
    }
  }
  const kit = [...radios.flatMap((r) => r.solids), ...absorber, ...rplidarA2(0.03, TB2_MIDDLE, 0), box(0.09, 0.02, 0.06, -0.04, TB2_BOTTOM, 0.05)];
  const cad = [turtlebot2([0, 0, 0], 0, kit)];
  const w = radios.flatMap((r) => r.wires);
  // Rays: the glass wall's inner face is 2.35 m along +x from this position (ROOM.x1).
  const tx = v(0.05, TB2_TOP + 0.13, -0.14);
  const rx = v(0.05, TB2_TOP + 0.13, 0.14);
  for (const z of [-0.32, 0.32]) {
    const hit = v(2.34, 0.96, z);
    w.push(...dashed(tx, hit, 0.07, 0.05), ...dashed(hit, rx, 0.07, 0.05));
  }
  return { solids: [], wires: w, cad };
}

/**
 * 802.11bf passive sensing (corridor scenario): on the back wall (-z), the access-point site, a
 * Turris Omnia (5 GHz) with a MikroTik wAP 60G (60 GHz, cover off) on top; across the corridor the
 * passive station, a tall light stand with the USRP B210's two 5 GHz antennas and a second wAP 60G,
 * beside a grey cabinet holding the B210 and the laptop. Dashed waves sweep ±40° from the APs over
 * the person walking between them.
 */
function passiveSensing(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const wallZ = -1.7; // back wall's inner face, from this position
  // AP site on a wall shelf.
  const apY = 0.9;
  s.push(box(0.32, 0.02, 0.2, 0, apY, wallZ + 0.1), link(v(0, apY, wallZ + 0.01), v(0, apY - 0.12, wallZ + 0.01), 0.03, 0.02));
  s.push(box(0.19, 0.04, 0.135, 0, apY + 0.02, wallZ + 0.1)); // Turris Omnia
  for (const dx of [-0.07, 0, 0.07]) s.push(cyl(0.006, 0.17, dx, apY + 0.06, wallZ + 0.04, 8)); // its antennas
  const apWap = place(wap60g(), [0, apY + 0.06, wallZ + 0.12], -90); // array facing +z
  s.push(...apWap.solids);
  w.push(...apWap.wires);
  // Waves: 60 GHz sweep, ±40° (clipped to stay inside the room).
  const c = v(0, apY + 0.16, wallZ + 0.14);
  for (const r of [0.5, 1.0, 1.5, 2.0, 2.5, 3.0]) {
    const half = Math.min(0.7, Math.asin(Math.min(1, 1.25 / r)));
    w.push(...dashedArc(c.x, c.y, c.z, r, Math.PI / 2 - half, Math.PI / 2 + half));
  }
  // Person walking along the corridor (+x), about 1.7 m: rounded limbs so the outline reads at scale.
  const P = v(0.05, 0, -0.1);
  const at = (x: number, y: number, z: number) => v(P.x + x, y, P.z + z);
  const stride = [
    [0.17, -0.08],
    [-0.15, 0.08],
  ]; // [foot x, side z]: left foot forward, right foot back
  for (const [fx, z] of stride) {
    const hip = at(0, 0.88, z * 1.1);
    const knee = at(fx * 0.55, 0.47, z);
    const ankle = at(fx, 0.08, z);
    s.push(capsule(hip, knee, 0.06), capsule(knee, ankle, 0.05), capsule(ankle, at(fx + 0.12, 0.04, z), 0.04)); // thigh, shin, foot
  }
  s.push(new THREE.CapsuleGeometry(0.1, 0.36, 4, 16).scale(0.95, 1, 1.55).translate(P.x, 1.12, P.z)); // torso and hips
  for (const [hx, z] of [
    [-0.14, -0.21],
    [0.13, 0.21],
  ]) {
    const shoulder = at(0, 1.27, z * 0.85);
    const elbow = at(hx * 0.5, 1.1, z * 1.05);
    s.push(capsule(shoulder, elbow, 0.042), capsule(elbow, at(hx, 0.86, z * 1.05), 0.036)); // arms swing against the legs
  }
  s.push(capsule(at(0, 1.42, 0), at(0.01, 1.5, 0), 0.045)); // neck
  s.push(new THREE.SphereGeometry(0.1, 20, 14).scale(1, 1.15, 0.92).translate(P.x + 0.01, 1.6, P.z)); // head
  // Passive station: light stand with the antennas and the wAP 60G, cabinet with B210 and laptop.
  const T = v(0, 0, 1.3);
  s.push(cyl(0.014, 2.35, T.x, 0.35, T.z, 12));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * 2 * Math.PI + 0.5;
    s.push(rod(v(T.x, 0.6, T.z), v(T.x + 0.45 * Math.cos(a), 0, T.z + 0.45 * Math.sin(a)), 0.01));
  }
  s.push(box(0.3, 0.02, 0.02, T.x, 2.7, T.z)); // antenna bar
  for (const dx of [-0.13, 0.13]) s.push(cyl(0.007, 0.2, T.x + dx, 2.5, T.z, 8));
  const staWap = place(wap60g(), [0, 2.1, T.z - 0.03], 90); // array facing -z, at the APs
  s.push(...staWap.solids, box(0.04, 0.02, 0.06, 0, 2.08, T.z - 0.02));
  w.push(...staWap.wires);
  s.push(box(0.42, 0.85, 0.45, 0.35, 0, T.z + 0.2)); // grey cabinet
  s.push(...laptop(0.3, 0.85, T.z + 0.2));
  s.push(box(0.16, 0.04, 0.1, 0.48, 0.85, T.z + 0.05)); // USRP B210
  w.push(...wire([[T.x + 0.13, 2.5, T.z], [T.x + 0.2, 1.6, T.z + 0.05], [0.4, 0.89, T.z + 0.05]])); // antenna cable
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
