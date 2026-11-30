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
import { B as ONCE_B, CAVITY, DIAL, DOOR, HANDLE_GRIP, MW, T as ONCE_T, TRAY_HOME, TRAY_R } from './once';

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
export function tiago(): ModelParts {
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
export function rodeo(): ModelParts {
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

/** Where ALFRED's story draws (desk frame): the projector lens, the webcam and the projected page. */
export const ALFRED = (() => {
  const top = 0.74;
  // The arm reaches from the back edge towards the user's side of the desk (turned -100°, mostly +z), so
  // the page lies in front of it and the room view sees the page below the arm, not behind it.
  const turn = -100;
  const armAt = v(-0.35, top + 0.012, -0.3);
  const arm = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(turn)).setPosition(armAt);
  const fwd = v(1, 0, 0).transformDirection(arm); // where the arm's +x points on the desk
  const lensDir = new THREE.Vector2(Math.cos(-1.25), Math.sin(-1.25));
  const pageAt = 0.235 + lensDir.x * ((0.578 + 0.05) / -lensDir.y);
  return {
    top,
    armAt,
    turn,
    fwd,
    // A3 sheet in landscape, desk-aligned (0.42 along x × 0.297 along z), centred where the lens aims.
    page: v(armAt.x + fwd.x * pageAt, top + 0.003, armAt.z + fwd.z * pageAt),
    half: [0.21, 0.1485] as const,
    lens: v(0.235 + lensDir.x * 0.052, 0.578 + lensDir.y * 0.052, 0.03).applyMatrix4(arm),
    webcam: v(0.12, 0.6, 0.085).applyMatrix4(arm),
  };
})();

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
  // The arm reaches from the back edge towards the front of the desk at an angle (see ALFRED), so the
  // isometric view sees its side profile and the page lies in front of it.
  const armAt: [number, number, number] = ALFRED.armAt.toArray();
  const armTurn = ALFRED.turn;
  const fwd = ALFRED.fwd;
  const at = (forward: number, up: number) => v(armAt[0] + fwd.x * forward, armAt[1] + up, armAt[2] + fwd.z * forward); // arm frame -> desk
  const lensDir = new THREE.Vector2(Math.cos(-1.25), Math.sin(-1.25)); // projector aimed ~72° down
  const projCentre = new THREE.Vector2(0.235, 0.578);
  const { page, half: [hw, hd] } = ALFRED;
  w.push(...rect(page.x - hw, page.z - hd, page.x + hw, page.z + hd, page.y)); // the A3 page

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
    const side = v(fwd.z, 0, -fwd.x);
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

/** RODEO's story anchors (station frame): the docked Panther, the charger's face, the desk. */
export const RODEO = {
  top: 0.74,
  dock: v(-1.3, 0, 0.23), // the Panther docked at the charger, facing it (-z)
  charger: v(-1.3, 0.35, -0.19),
  bin: v(1.075, 0, 0.02), // iTrash, right of the desk, its camera tower at the wall end
  binTop: 0.96,
  lens: v(0.987, 1.01, -0.31),
  item: v(0.3, 0, 2.1), // the piece of trash on the floor in front of the desk
};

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

  // iTrash, the smart bin that confirms each cleaning task (RODEO pre-print, Sec. IV-A1): turned so its
  // camera tower stands at the wall end and the robot drops into the nearest opening. The Panther itself
  // drives in the story (src/stories.ts).
  const bin = place(itrash(), RODEO.bin.toArray() as [number, number, number], -90);
  const chair = officeChair(0.0, 0.72);
  return { solids: [...s, ...bin.solids, ...chair.solids], wires: [...w, ...bin.wires, ...chair.wires] };
}

/** iTrash: white three-bin cabinet, steel top, black sorting unit with camera tower and LED strip. */
function itrash(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const [W, D, H] = [0.9, 0.45, 0.82];
  s.push(box(W, H, D)); // cabinet
  for (const x of [-W / 6, W / 6]) w.push(...wire([[x, 0.02, D / 2 + 0.001], [x, H - 0.02, D / 2 + 0.001]])); // bin doors
  for (const x of [-W / 3, 0, W / 3]) s.push(box(0.2, 0.3, 0.004, x, 0.32, D / 2)); // sorting labels
  s.push(box(W + 0.04, 0.02, D + 0.04, 0, H, 0)); // steel top plate
  s.push(box(W + 0.02, 0.016, 0.016, 0, H - 0.005, D / 2 + 0.03)); // LED strip along the front
  // Sorting unit: long black box with three openings and a camera tower at the left end.
  const uy = H + 0.02;
  s.push(box(0.66, 0.1, 0.3, 0.1, uy, -0.02));
  w.push(...circle(-0.1, uy + 0.101, -0.02, 0.055), ...circle(0.1, uy + 0.101, -0.02, 0.075), ...circle(0.31, uy + 0.101, -0.02, 0.055));
  s.push(box(0.18, 0.24, 0.24, -0.33, uy, -0.04)); // camera tower
  s.push(axle(v(-0.33, uy + 0.17, 0.08), v(0, 0, 1), 0.028, 0.012, 16)); // camera lens
  s.push(axle(v(-0.33, uy + 0.17, 0.088), v(0, 0, 1), 0.016, 0.01, 12));
  return { solids: s, wires: w };
}

/** PUPPET's story anchors: the cylinder on the table, TIAGo's home, the shelf. */
export const PUPPET = { top: 0.74, tableZ: -0.85, cylinder: v(-0.15, 0.74, -0.8), home: v(0, 0, 0.85), shelf: v(-0.95, 0, 0.35) };

/**
 * PUPPET's table-to-shelf task (arXiv 2611.26350): TIAGo picks a plastic cylinder off a table and
 * places it on a shelf, starting from a home pose 1.7 m from the table. The cylinder and the robot's
 * base carry OptiTrack marker clusters. Sizes of the table, shelf and cylinder aren't given; these
 * are estimates. Frame: the table at -z, TIAGo facing it from +z, the shelf to TIAGo's side at -x (by the
 * left wall, its open side towards the default view),
 * perpendicular to its heading and facing it (it turns 90° to place the cylinder).
 */
function puppetSetup(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const top = 0.74;
  const tableZ = -0.85;
  s.push(...table(1.2, 0.6, top, 0, tableZ));
  // TIAGo (home 1.7 m from the table) and the cylinder move in the story (src/stories.ts).
  // Open shelf unit to TIAGo's side, shelves facing it: four posts, four boards.
  const { x: shelfX, z: shelfZ } = PUPPET.shelf;
  const [sw, sd, sh] = [0.8, 0.4, 1.2];
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) s.push(box(0.03, sh, 0.03, shelfX + (dx * (sd - 0.03)) / 2, 0, shelfZ + (dz * (sw - 0.03)) / 2));
  for (const y of [0.08, 0.45, 0.82, sh - 0.02]) s.push(box(sd, 0.02, sw, shelfX, y, shelfZ));
  return { solids: s, wires: w };
}

/**
 * ONCE: accessible robot-assisted microwave cell, from lab photos. A sit-stand desk with a Kinova-style
 * arm on a base plate, a microwave, the grey accessible control box (big red STOP, small buttons, time
 * knob), a joystick and mini PC, blue tape round the tray's spot, and a black board at the left end with
 * a depth camera on a short tripod. Sizes are estimates. Front +z. The arm, the microwave's door and
 * timer dial and the tray move, so src/stories.ts draws them (layout in src/once.ts: the microwave is
 * drawn hinged on the right so its door swings clear of the arm).
 */
function onceSetup(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const top = ONCE_T;
  const [DW, DD] = [1.6, 0.8];
  s.push(...desk(DW, DD, top));
  // Blue tape round the tray's spot on the desk.
  w.push(...rect(TRAY_HOME.x - 0.15, TRAY_HOME.z - 0.15, TRAY_HOME.x + 0.15, TRAY_HOME.z + 0.15, top + 0.001));
  // The arm's base plate (the arm itself is drawn by the story).
  s.push(box(0.2, 0.02, 0.2, ONCE_B.x, top, ONCE_B.z));
  // Microwave: a shell open at the front (the cavity), the control panel on the left with a start button.
  const { x0, x1, z0, z1, h, panel } = MW;
  const c = CAVITY;
  const slab = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => box(bx - ax, by - ay, bz - az, (ax + bx) / 2, ay, (az + bz) / 2);
  s.push(
    slab(x0, top, z0, x1, c.y0, z1), // floor
    slab(x0, c.y1, z0, x1, top + h, z1), // roof
    slab(x0, c.y0, z0, x1, c.y1, c.z0), // back
    slab(x0, c.y0, z0, panel, c.y1, z1), // control panel
    slab(c.x1, c.y0, z0, x1, c.y1, z1), // right wall
  );
  s.push(axle(v(DIAL.x, top + 0.09, z1 + 0.006), v(0, 0, 1), 0.016, 0.012, 16)); // start button
  // Control box at the back left: big red STOP on an orange ring, small buttons, time knob.
  const k = v(-0.5, top, -0.22);
  s.push(box(0.22, 0.07, 0.16, k.x, top, k.z));
  s.push(cyl(0.035, 0.004, k.x, top + 0.07, k.z + 0.02, 24), cyl(0.024, 0.018, k.x, top + 0.074, k.z + 0.02, 20));
  for (const dx of [-0.07, 0.07]) s.push(cyl(0.008, 0.006, k.x + dx, top + 0.07, k.z + 0.03, 12));
  s.push(cyl(0.014, 0.022, k.x + 0.05, top + 0.07, k.z - 0.045, 16)); // time knob
  // Joystick and mini PC at the left.
  s.push(box(0.07, 0.03, 0.09, -0.65, top, -0.02), cyl(0.008, 0.07, -0.65, top + 0.03, -0.02, 10), cyl(0.014, 0.02, -0.65, top + 0.1, -0.02, 12));
  s.push(box(0.12, 0.05, 0.12, -0.2, top, -0.3));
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

/** ONCE's tray: round tray, the food container in its handled holder, an orange grip; centre at the origin. */
export function onceTray(): THREE.BufferGeometry[] {
  return [
    cyl(TRAY_R, 0.015, 0, 0, 0, 32),
    box(0.14, 0.06, 0.14, 0, 0.015, 0),
    link(v(-0.085, 0.015, 0), v(-0.085, 0.1, 0), 0.045, 0.01),
    link(v(0.085, 0.015, 0), v(0.085, 0.1, 0), 0.045, 0.01),
    box(0.18, 0.01, 0.045, 0, 0.1, 0), // strap over the lid
    cyl(0.006, 0.035, 0, 0.11, 0, 10),
    cyl(0.022, 0.008, 0, 0.145, 0, 20), // orange grip
  ];
}

/** ONCE's microwave door in its hinge frame (closed along -x, front +z): frame round the window, handle. */
export function onceDoor(): ModelParts {
  const { w: dw, h: dh, t } = DOOR;
  const handle = HANDLE_GRIP;
  return {
    solids: [
      box(0.07, dh, t, -dw + 0.035, 0, t / 2), // free edge (handle side)
      box(0.04, dh, t, -0.02, 0, t / 2), // hinge side
      box(dw - 0.11, 0.05, t, -dw / 2 + 0.015, 0, t / 2), // bottom
      box(dw - 0.11, 0.05, t, -dw / 2 + 0.015, dh - 0.05, t / 2), // top
      ...[0.07, 0.2].map((y) => link(v(handle.x, y, t), v(handle.x, y, handle.z), 0.012)), // handle posts
      rod(v(handle.x, 0.06, handle.z), v(handle.x, 0.21, handle.z), 0.009), // handle bar
    ],
    wires: [], // the window is open line work: its edges are the frame's
  };
}

/** The timer dial on its own (axis +z, face at z = 0.022), with a grip bar across its face so its turn shows. */
export function onceDial(): THREE.BufferGeometry[] {
  return [axle(v(0, 0, 0.011), v(0, 0, 1), 0.03, 0.022, 24), box(0.012, 0.056, 0.012, 0, -0.028, 0.028)];
}

/** One Kinova-style arm link: a rod along +x of length len, radius r, with its joint housing at the origin. */
export function armLink(len: number, r: number): THREE.BufferGeometry[] {
  return [rod(v(0.02, 0, 0), v(len, 0, 0), r), axle(v(0, 0, 0), v(0, 0, 1), r + 0.01, 2 * r + 0.02, 24)];
}

/** The arm's base actuator (yaw), standing on the plate, up to the shoulder. */
export function armBase(height: number): THREE.BufferGeometry[] {
  return [cyl(0.055, height - 0.05, 0, 0, 0, 24), cyl(0.05, 0.05, 0, height - 0.05, 0, 24)];
}

/** The hand along +x from the wrist (0) to the fingertips (len): wrist ring, gripper body, two fingers spread along z. */
export function armHand(len: number): THREE.BufferGeometry[] {
  const f = 0.05;
  return [
    axle(v(0.025, 0, 0), v(1, 0, 0), 0.035, 0.05, 20),
    box(len - f - 0.05, 0.045, 0.085, (len - f + 0.05) / 2, -0.0225, 0),
    ...[-0.03, 0.03].map((z) => box(f, 0.02, 0.012, len - f / 2, -0.01, z)),
  ];
}

// ---------------------------------------------------------------------------------------------------
// Milan's projects, drawn from the hardware in their papers and videos (sources in CREDITS.md):
// TurtleBot 2 (Kobuki + hexagon plates) and Niryo One are official CAD; the smaller devices are
// code-built from spec-sheet sizes, and furniture from the video frames (estimates).
// What moves (robots, the walker, packets, waves) is drawn by src/stories.ts, which holds a key frame
// with reduced motion.

/** Capsule (rounded rod) from a to b: smooth, so only its outline is drawn. */
function capsule(a: V3, b: V3, r: number): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const g = new THREE.CapsuleGeometry(r, Math.max(1e-3, dir.length()), 4, 14);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5);
  return g.translate(m.x, m.y, m.z);
}

/** Dashed line from a to b: `dash` long pieces with `gap` between them, as wire segments. */
export function dashed(a: V3, b: V3, dash = 0.08, gap = 0.06): number[] {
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
export function dashedArc(cx: number, y: number, cz: number, r: number, a0: number, a1: number): number[] {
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

/** Box with rounded vertical edges (w along x, d along z), standing on y0. */
function roundedBox(w: number, h: number, d: number, r: number, x = 0, y0 = 0, z = 0) {
  const s = new THREE.Shape();
  const [a, b] = [w / 2 - r, d / 2 - r];
  s.moveTo(-a, -d / 2).lineTo(a, -d / 2).absarc(a, -b, r, -Math.PI / 2, 0, false).lineTo(w / 2, b)
    .absarc(a, b, r, 0, Math.PI / 2, false).lineTo(-a, d / 2).absarc(-a, b, r, Math.PI / 2, Math.PI, false)
    .lineTo(-w / 2, -b).absarc(-a, -b, r, Math.PI, Math.PI * 1.5, false);
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 4 }).rotateX(-Math.PI / 2).translate(x, y0, z);
}

export const TB2_TOP = 0.41; // TurtleBot 2 top plate's upper face (turtlebot_description hexagons stack)
const TB2_MIDDLE = 0.204; // middle plate's upper face
const TB2_BOTTOM = 0.147; // bottom plate's upper face

/** Code stand-in for the TurtleBot 2 file: Kobuki base, three hexagon plates, poles. Front +x. */
export function turtlebot2Standin(): ModelParts {
  const s = [cyl(0.176, 0.1, 0, 0.01, 0, 32)];
  for (const y of [TB2_BOTTOM, TB2_MIDDLE, TB2_TOP]) s.push(cyl(0.17, 0.006, 0, y - 0.006, 0, 6));
  for (const a of [0.5, 2.6, 3.7, 5.8]) s.push(cyl(0.006, TB2_TOP - 0.11, 0.13 * Math.cos(a), 0.11, 0.13 * Math.sin(a), 8));
  return { solids: s, wires: [] };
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

/**
 * D2D (Edge robotics, 5G-CORAL demo): two Kobuki TurtleBot 2s, each with an RPLIDAR A2, a laptop on
 * the lower deck and two Wi-Fi antennas, driving side by side with one parcel laid across both top
 * plates, on a straight dashed route from the storehouse (parcels waiting) to the recipient's drop point. The
 * robots and their parcel move (src/stories.ts); the edge node is a small mast mark beside the route.
 */
export const D2D = { xs: [-0.19, 0.19], zRobots: -0.45, A: -1.75, B: 1.75, edge: v(0.85, 1.2, 0) };

/** What each D2D TurtleBot carries (robot frame, front +x): lidar, laptop on the lower deck, antennas. */
export const d2dKit = () => [
  ...rplidarA2(0.02, TB2_MIDDLE, 0),
  box(0.26, 0.022, 0.2, -0.03, TB2_BOTTOM, 0), // laptop, closed, on the lower deck
  cyl(0.005, 0.11, -0.1, TB2_TOP, 0.12, 8), cyl(0.005, 0.11, -0.1, TB2_TOP, -0.12, 8), // Wi-Fi antennas
];

/** The parcel laid across both top plates, centred on x = z = 0, base at y = 0. */
export const d2dParcel = (): ModelParts => ({ solids: [box(0.65, 0.33, 0.35)], wires: [-0.325, 0.33, 0, 0.325, 0.33, 0] });

function d2dDelivery(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const y = 0.003;
  // Storehouse (start) and recipient (end): taped squares; parcels waiting at the storehouse. The
  // robots and the parcel they carry move (src/stories.ts).
  const [A, B] = [v(0, y, D2D.A), v(0, y, D2D.B)];
  for (const p of [A, B]) w.push(...rect(p.x - 0.45, p.z - 0.45, p.x + 0.45, p.z + 0.45, y));
  w.push(...wire([[B.x - 0.25, y, B.z - 0.25], [B.x + 0.25, y, B.z + 0.25]]), ...wire([[B.x - 0.25, y, B.z + 0.25], [B.x + 0.25, y, B.z - 0.25]]));
  s.push(box(0.5, 0.3, 0.32, A.x - 0.05, 0, A.z), box(0.4, 0.25, 0.3, A.x + 0.02, 0.3, A.z + 0.01));
  w.push(...dashed(v(0, y, A.z + 0.45), v(0, y, B.z - 0.45), 0.14, 0.09));
  // The edge (5G-CORAL fog node) as a small mast mark beside the route: pole, antenna panel.
  const e = D2D.edge;
  s.push(cyl(0.012, e.y - 0.1, e.x, 0, e.z, 10), box(0.04, 0.16, 0.07, e.x, e.y - 0.12, e.z), box(0.2, 0.02, 0.2, e.x, 0, e.z));
  return { solids: s, wires: w };
}

/**
 * Digital twin over 5G (5G-DIVE demo at 5TONIC): a Niryo One on a small grey table with the Huawei 5G
 * CPE Pro beside it (its 5G link), an Xbox pad and the red cube it picks and places; behind, a black
 * wire-mesh panel on castors with the screen showing the arm's twin, and a small 5G mast mark standing
 * for the network and edge server (off-site at 5TONIC). The arm, the cube, the twin on the screen and
 * the data pulses move (src/stories.ts). Front (viewer side) +x.
 */
export const TWIN = {
  top: 0.75,
  arm: v(-0.06, 0.75, 0.15), // Niryo base, reach +x
  pick: 0.6, // pick and place azimuths (radians, arm frame)
  place: -0.6,
  cpeTop: v(0, 0.75 + 0.215, -0.27),
  mastTop: v(-0.42, 2.36, 0.48),
  tv: { x: -0.38, y: 1.3, w: 0.72, h: 0.42 }, // screen centre x, bottom y, width (z), height
};

function digitalTwin(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const { top, tv } = TWIN;
  s.push(...table(0.6, 0.8, top));
  s.push(roundedBox(0.099, 0.215, 0.107, 0.03, TWIN.cpeTop.x, top, TWIN.cpeTop.z)); // Huawei 5G CPE Pro
  s.push(...gamepad().map((g) => g.rotateY(Math.PI / 2).translate(0.2, top, -0.2)));
  // Wire-mesh panel: frame, grid, shelf, castors; screen on it.
  const px = -0.42;
  const [H, W] = [1.8, 1.0];
  for (const z of [-W / 2, W / 2]) s.push(box(0.03, H, 0.03, px, 0.08, z));
  for (const y of [0.08, 0.08 + H]) s.push(box(0.03, 0.03, W, px, y - 0.015, 0));
  for (let z = -W / 2 + 0.1; z < W / 2 - 0.01; z += 0.1) w.push(px, 0.1, z, px, 0.08 + H - 0.02, z);
  for (let y = 0.2; y < 0.08 + H; y += 0.1) w.push(px, y, -W / 2, px, y, W / 2);
  for (const z of [-W / 2, W / 2]) s.push(cyl(0.03, 0.05, px, 0.02, z, 12), box(0.3, 0.03, 0.04, px, 0.05, z));
  s.push(box(0.15, 0.02, 0.6, px + 0.09, 1.12, 0)); // shelf
  s.push(box(0.04, tv.h, tv.w, tv.x, tv.y, 0));
  // 5G mast mark on the panel's corner: pole, antenna panel, two radio arcs.
  const m = TWIN.mastTop;
  s.push(cyl(0.012, m.y - 0.08 - 1.88, m.x, 1.88, m.z, 10), box(0.04, 0.16, 0.07, m.x + 0.03, m.y - 0.16, m.z));
  for (const r of [0.08, 0.14]) {
    w.push(...wire(Array.from({ length: 9 }, (_, i) => {
      const a = -0.7 + (i / 8) * 1.4;
      return [m.x + 0.05 + r * Math.cos(a), m.y - 0.08 + r * Math.sin(a), m.z];
    })));
  }
  return { solids: s, wires: w };
}

/**
 * FoReCo (SIGCOMM '22 demo): one white table. From the left: the wired Xbox 360 pad, the edge PC, the
 * Netgear switch and the Linksys WAP300N access point, the fog PC, and the Niryo One at the right end
 * moving the yellow block between its markers. The arm, the block and the command packets move
 * (src/stories.ts). Front (operator side) +z.
 */
export const FORECO = {
  top: 0.74,
  arm: v(0.62, 0.74, -0.12), // Niryo base
  armTurn: -90, // reach +z, towards the operator, as in the video
  pick: 1.0, // wide swing so the route reads; both ends stay on the table
  place: -0.55,
  pad: v(-0.6, 0.74, 0.22),
  ap: v(0, 0.74 + 0.145, 0.06), // top of the access point's antennas
};

function forecoTeleop(): ModelParts {
  const s: THREE.BufferGeometry[] = [];
  const w: number[] = [];
  const { top, pad } = FORECO;
  s.push(...table(1.6, 0.8, top));
  s.push(...gamepad().map((g) => g.rotateY(0.3).translate(pad.x, top, pad.z)));
  s.push(box(0.22, 0.07, 0.2, -0.45, top, -0.2)); // edge PC
  s.push(box(0.16, 0.03, 0.1, -0.02, top, -0.26)); // switch
  s.push(box(0.17, 0.035, 0.15, 0.0, top, 0.12)); // access point
  for (const dx of [-0.05, 0.05]) s.push(cyl(0.006, 0.11, dx, top + 0.035, 0.06, 8)); // its antennas
  s.push(box(0.22, 0.07, 0.2, 0.28, top, -0.22)); // fog PC
  // Pad cable to the edge PC.
  w.push(...wire([[pad.x, top + 0.02, pad.z - 0.04], [pad.x + 0.05, top + 0.005, pad.z - 0.2], [-0.45, top + 0.03, -0.1]]));
  return { solids: s, wires: w };
}

/**
 * waveSLAM: the paper's prototype. A Kobuki TurtleBot 2 with an RPLiDAR A2 on the middle plate, a
 * Raspberry Pi on the lower deck, and on the top plate two MikroTik wAP 60G radios (covers off) at
 * either end, facing the same way (+x), with black pyramid RF absorber between them. Dashed rays leave
 * one radio, bounce off the glass wall and return to the other.
 */
export function waveKit(): ModelParts {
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
  const solids = [...radios.flatMap((r) => r.solids), ...absorber, ...rplidarA2(0.03, TB2_MIDDLE, 0), box(0.09, 0.02, 0.06, -0.04, TB2_BOTTOM, 0.05)];
  return { solids, wires: radios.flatMap((r) => r.wires) };
}

/** waveSLAM rays (robot frame): out of one radio, off the glass (2.35 m along +x, ROOM.x1), into the other. */
export const WAVE = { tx: v(0.05, TB2_TOP + 0.13, -0.14), rx: v(0.05, TB2_TOP + 0.13, 0.14), glassX: 2.34, hitY: 0.9, hitZ: 0.32, travel: 0.4 };

/** waveSLAM's static part: the strip of floor it drives along the glass; the robot is in src/stories.ts. */
function waveSlam(): ModelParts {
  return { solids: [], wires: dashed(v(0, 0.003, -WAVE.travel - 0.2), v(0, 0.003, WAVE.travel + 0.2), 0.06, 0.06) };
}

/** Passive sensing's story anchors: the 60 GHz array's centre (waves start here), the station's antenna cable. */
export const PASSIVE = {
  waves: v(0, 0.9 + 0.16, -1.7 + 0.14),
  cable: [v(0.13, 2.5, 1.3), v(0.2, 1.6, 1.35), v(0.4, 0.89, 1.35)],
  walk: { z: -0.1, x0: -0.85, x1: 0.85 },
};

/**
 * A person about 1.7 m tall mid-stride, walking +x, feet on y = 0 at x = z = 0: rounded limbs so the
 * outline reads at scale. `flip` swaps the forward foot (and the arms), for the next step.
 */
export function person(flip = false): THREE.BufferGeometry[] {
  const s: THREE.BufferGeometry[] = [];
  const f = flip ? -1 : 1;
  const at = (x: number, y: number, z: number) => v(x, y, z);
  const stride = [
    [0.17 * f, -0.08],
    [-0.15 * f, 0.08],
  ]; // [foot x, side z]: one foot forward, the other back
  for (const [fx, z] of stride) {
    const hip = at(0, 0.88, z * 1.1);
    const knee = at(fx * 0.55, 0.47, z);
    const ankle = at(fx, 0.08, z);
    s.push(capsule(hip, knee, 0.06), capsule(knee, ankle, 0.05), capsule(ankle, at(fx + 0.12, 0.04, z), 0.04)); // thigh, shin, foot
  }
  s.push(new THREE.CapsuleGeometry(0.1, 0.36, 4, 16).scale(0.95, 1, 1.55).translate(0, 1.12, 0)); // torso and hips
  for (const [hx, z] of [
    [-0.14 * f, -0.21],
    [0.13 * f, 0.21],
  ]) {
    const shoulder = at(0, 1.27, z * 0.85);
    const elbow = at(hx * 0.5, 1.1, z * 1.05);
    s.push(capsule(shoulder, elbow, 0.042), capsule(elbow, at(hx, 0.86, z * 1.05), 0.036)); // arms swing against the legs
  }
  s.push(capsule(at(0, 1.42, 0), at(0.01, 1.5, 0), 0.045)); // neck
  s.push(new THREE.SphereGeometry(0.1, 20, 14).scale(1, 1.15, 0.92).translate(0.01, 1.6, 0)); // head
  return s;
}

/**
 * 802.11bf passive sensing (corridor scenario): on the back wall (-z), the access-point site, a
 * Turris Omnia (5 GHz) with a MikroTik wAP 60G (60 GHz, cover off) on top; across the corridor the
 * passive station, a tall light stand with the USRP B210's two 5 GHz antennas and a second wAP 60G,
 * beside a grey cabinet holding the B210 and the laptop. The waves from the APs and the person walking
 * between them move (src/stories.ts).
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
