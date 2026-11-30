import * as THREE from 'three';
import { drawSolids, type Style } from './room';
import {
  D2D, FORECO, PASSIVE, PUPPET, RODEO, TB2_TOP, TWIN, WAVE,
  ONCE, aifredDome, d2dKit, d2dParcel, dashed, dashedArc, person, rodeo, tiago, turtlebot2Standin, waveKit, type ModelParts,
} from './models';
import { NIRYO_LINKS, niryoGripper, niryoPose, niryoTip, pickAndPlace } from './niryo';
import { chainPose, mixQ, Z_UP_TO_Y_UP, type Chain } from './chain';
import { loadModelGeometries, type Robot } from './robots';
import VX300S from '../scans/cad/rodeo/vx300s.json';
import TIAGO_CHAIN from '../scans/cad/tiago/tiago.json';
import WX250S from '../scans/cad/alfred/wx250s.json';
import * as AL from './alfred';
import { modelUrl, type Project } from './ui';

// Short looping stories, one per setup, showing what each project does (from its paper or video):
// FoReCo (lost remote-control commands, forecast and filled in), the digital twin (the arm mirrored
// over 5G), RODEO (cleans up trash, is paid on-chain, buys charging), ALFRED (the dome steers the arm's projection; the student writes, points, gets hint pages;
// rotates to turn them), PUPPET (a VR user moves the cylinder to the shelf through TIAGo's replica, the trial
// logged), ONCE (the arm cooks the tray in the microwave, a ~22 s loop), D2D (two robots deliver a parcel, talking to
// the edge), waveSLAM (mmWave bounces off the glass and maps it), passive sensing (Wi-Fi waves sense a person walking). Line-drawing style; the highlight blue only for
// what FoReCo forecasts, the twin and PUPPET's replica. With reduced motion, and in the icons, each
// story holds its key frame.

export const STORY_PERIOD = 8; // seconds per loop
/** Stories drawn in blue: selected, these setups stay in ink so the blue stays distinct (src/main.ts). */
export const STORY_SHAPES = new Set(['foreco-teleop', 'digital-twin', 'puppet-setup']);
const BLUE = 0x1769d1; // the site's highlight blue (--blue)
const INK = 0x2a2c30;
const PAPER = 0xffffff;
const TRACE = 0x8f949b; // faint grey: the route the gripper has followed

/**
 * Geometry drawn in `node`'s frame. `color` fixes its line colour (not highlighted with the robot);
 * `fill` fills its faces; `thin` halves its silhouette so a small drawing doesn't fill in; `weight` scales
 * its line width (marks that must read from the whole-room view).
 */
type Piece = { node: THREE.Object3D; parts: ModelParts; color?: number; fill?: number; crease?: number; thin?: boolean; weight?: number };
/** `period`: the loop's length in seconds when not STORY_PERIOD. */
export type Story = { root: THREE.Group; pieces: Piece[]; key: number; period?: number; update(t: number): void };

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const node = (parent: THREE.Object3D) => {
  const n = new THREE.Object3D();
  parent.add(n);
  return n;
};

/** Point at distance d along a polyline (clamped), and the polyline's length. */
function along(points: THREE.Vector3[], d: number): THREE.Vector3 {
  for (let i = 1; i < points.length; i++) {
    const len = points[i - 1].distanceTo(points[i]);
    if (d <= len || i === points.length - 1) return points[i - 1].clone().lerp(points[i], Math.min(1, Math.max(0, d / len)));
    d -= len;
  }
  return points[0].clone();
}
const lengthOf = (points: THREE.Vector3[]) => points.slice(1).reduce((n, p, i) => n + p.distanceTo(points[i]), 0);

/** A small ball: a packet or a data pulse (a few cm, light, outlined). */
const ball = (r: number): ModelParts => ({ solids: [new THREE.SphereGeometry(r, 14, 10)], wires: [] });

/** An x mark facing the default view (in the plane of (1, 0, -1) and up), size s. */
function cross(s: number): ModelParts {
  const u = V(1, 0, -1).normalize();
  const a = u.clone().add(V(0, 1, 0)).multiplyScalar(s / 2);
  const b = u.clone().sub(V(0, 1, 0)).multiplyScalar(s / 2);
  return { solids: [], wires: [...a.clone().negate().toArray(), ...a.toArray(), ...b.clone().negate().toArray(), ...b.toArray()] };
}

/** A dotted square facing the default view (same plane as `cross`), side s: a forecast waypoint. */
function dottedSquare(s: number): ModelParts {
  const u = V(1, 0, -1).normalize().multiplyScalar(s / 2);
  const up = V(0, s / 2, 0);
  const c = [u.clone().negate().sub(up), u.clone().sub(up), u.clone().add(up), u.clone().negate().add(up)];
  return { solids: [], wires: c.flatMap((p, i) => dashed(p, c[(i + 1) % 4], s / 7, s / 7)) };
}

/** The Niryo One as seven link nodes under `root`, with the gripper on the hand; set(q) poses it. */
function niryoRig(links: THREE.BufferGeometry[][], root: THREE.Object3D, color?: number, sharpOnly = false) {
  // sharpOnly: the twin on the screen, drawn as its silhouette and only its sharpest edges.
  const nodes = links.map(() => {
    const n = node(root);
    n.matrixAutoUpdate = false;
    return n;
  });
  const pieces: Piece[] = links.map((g, i) => ({
    node: nodes[i],
    parts: { solids: i === 6 ? [...g, ...niryoGripper()] : g, wires: [] },
    color,
    crease: sharpOnly ? 85 : 50,
    thin: sharpOnly,
  }));
  return {
    pieces,
    set(q: number[]) {
      niryoPose(q).forEach((m, i) => {
        nodes[i].matrix.copy(m);
        nodes[i].matrixWorldNeedsUpdate = true;
      });
    },
  };
}

/**
 * Two-way pick and place over one period: pick at `a`, place at `b`, then carry it back. Returns the
 * joint angles and where the part's base is (arm frame).
 */
function shuttle(u: number, a: number, b: number) {
  const first = u < 0.5;
  const h = first ? u * 2 : u * 2 - 1; // phase within this half
  const [from, to] = first ? [a, b] : [b, a];
  const { q, grip } = pickAndPlace(h, from, to);
  const tip = niryoTip(q);
  const restAt = (az: number) => niryoTip(pickAndPlace(0.2, az, az).q).setY(0); // under the fingertips, on the table
  const part = grip ? tip.setY(tip.y - 0.03) : restAt(h < 0.21 ? from : to);
  return { q, part, grip };
}

async function loadNiryo(files: Record<string, string>): Promise<THREE.BufferGeometry[][] | null> {
  const urls = NIRYO_LINKS.map((f) => modelUrl(f, files));
  if (urls.some((u) => !u)) {
    console.warn('scans/cad/niryo/ link files missing; the arm is not drawn.');
    return null;
  }
  return Promise.all(urls.map((u, i) => loadModelGeometries(u!, NIRYO_LINKS[i], 1, false)));
}

/**
 * FoReCo: the joystick sends a command packet every 0.4 s, by cable to the access point, then over
 * Wi-Fi to the arm. Each packet that arrives is a waypoint: a small solid marker drops on the route
 * ahead of the gripper and the gripper moves to it. When a packet is lost (an x on the link), no
 * waypoint arrives; FoReCo forecasts it from the route's trend, a dotted blue square marks where, and
 * the gripper moves there, then the route carries on with real waypoints. A faint trace shows the
 * route, so real waypoints and forecast squares sit side by side along it. The route is a two-way pick
 * and place of the yellow block, 20 waypoints per 8 s loop, 2 of them forecast.
 */
function forecoStory(links: THREE.BufferGeometry[][]): Story {
  const root = new THREE.Group();
  const pieces: Piece[] = [];
  const { arm, pad, ap, top, pick, place } = FORECO;
  const armRoot = node(root);
  armRoot.position.copy(arm);
  armRoot.rotation.y = THREE.MathUtils.degToRad(FORECO.armTurn);
  const rig = niryoRig(links, armRoot);
  pieces.push(...rig.pieces);
  const block = node(armRoot);
  pieces.push({ node: block, parts: { solids: [new THREE.BoxGeometry(0.025, 0.05, 0.025).translate(0, 0.025, 0)], wires: [] } });

  // The route: one waypoint (joint angles) per packet; a lost packet's waypoint is the forecast, a
  // straight continuation of the last two (FoReCo forecasts lost commands from the recent ones).
  const SPAWN = 0.4;
  const N = Math.round(STORY_PERIOD / SPAWN); // 20 waypoints per loop
  // Waypoints evenly spaced along the fingertips' path (so the swings get several, not one jump).
  const dense = Array.from({ length: 801 }, (_, i) => i / 800);
  const denseTips = dense.map((u) => niryoTip(shuttle(u % 1, pick, place).q));
  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + denseTips[i].distanceTo(denseTips[i - 1]));
  const uOf = Array.from({ length: N }, (_, k) => {
    const s = (k / N) * cum[cum.length - 1];
    const i = cum.findIndex((c) => c >= s);
    return i <= 0 ? 0 : dense[i - 1] + ((s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)) * (dense[i] - dense[i - 1]);
  });
  // One lost packet per swing, mid-swing, so the forecast visibly continues the trend.
  const nearest = (u: number) => uOf.reduce((best, v, k) => (Math.abs(v - u) < Math.abs(uOf[best] - u) ? k : best), 0);
  const LOST = new Set([nearest(0.26), nearest(0.76)]);
  const planned = uOf.map((u) => shuttle(u, pick, place).q);
  const prev = (k: number) => planned[(k + N) % N];
  const waypoints = planned.map((q, k) => (LOST.has(k) ? q.map((_, i) => 2 * prev(k - 1)[i] - prev(k - 2)[i]) : q));
  armRoot.updateMatrix();
  const tips = waypoints.map((q) => niryoTip(q).applyMatrix4(armRoot.matrix)); // in the setup's frame, so marks face the view
  pieces.push({ node: root, parts: { solids: [], wires: tips.flatMap((p, k) => [...p.toArray(), ...tips[(k + 1) % N].toArray()]) }, color: TRACE });
  const SHOWN = 7; // waypoints kept on the route behind the gripper
  const markers = Array.from({ length: SHOWN }, () => node(root));
  for (const m of markers) pieces.push({ node: m, parts: { solids: [new THREE.BoxGeometry(0.014, 0.014, 0.014)], wires: [] }, fill: INK, color: INK });
  const square = node(root);
  pieces.push({ node: square, parts: dottedSquare(0.05), color: BLUE });

  // The link: cable to the access point, then a dashed Wi-Fi arc to the arm; packets are small light dots.
  const start = V(pad.x, top + 0.06, pad.z);
  const end = V(arm.x, top + 0.18, arm.z);
  const arc = Array.from({ length: 13 }, (_, i) => {
    const f = i / 12;
    return ap.clone().lerp(end, f).setY(ap.y + (end.y - ap.y) * f + 0.32 * Math.sin(Math.PI * f));
  });
  const link = [start, ...arc];
  pieces.push({ node: root, parts: { solids: [], wires: [...start.toArray(), ...ap.toArray(), ...arc.slice(1).flatMap((p, i) => dashed(arc[i], p, 0.05, 0.04))] } });
  const [leg1, leg2] = [start.distanceTo(ap), lengthOf(arc)];
  const [T1, T2] = [0.45, 0.65]; // seconds on the cable, on the Wi-Fi
  const TRAVEL = T1 + T2;
  const LOSS_AT = 0.45; // fraction of the Wi-Fi leg where a lost packet breaks off
  const dots = Array.from({ length: 4 }, () => node(root));
  for (const d of dots) pieces.push({ node: d, parts: ball(0.022), fill: PAPER, color: INK });
  const mark = node(root);
  pieces.push({ node: mark, parts: cross(0.07), color: INK });
  mark.position.copy(along(link, leg1 + leg2 * LOSS_AT));
  const onLink = (tau: number) => (tau < T1 ? along(link, (tau / T1) * leg1) : along(link, leg1 + ((tau - T1) / T2) * leg2));
  const wrap = (k: number) => ((k % N) + N) % N;

  const update = (t: number) => {
    const time = ((t % STORY_PERIOD) + STORY_PERIOD) % STORY_PERIOD;
    // Packets on the link.
    const lostAt = T1 + T2 * LOSS_AT; // seconds after leaving the joystick
    for (const d of dots) d.visible = false;
    for (let back = 0; back < 3; back++) {
      const k = Math.floor(time / SPAWN) - back;
      const tau = time - k * SPAWN;
      if (tau > TRAVEL || (LOST.has(wrap(k)) && tau >= lostAt)) continue;
      const d = dots[wrap(k) % dots.length];
      d.visible = true;
      d.position.copy(onLink(tau));
    }
    // A lost packet's x shows from where it broke off until about the gripper reaching the forecast.
    mark.visible = [...LOST].some((k) => (((time - k * SPAWN - lostAt) % STORY_PERIOD) + STORY_PERIOD) % STORY_PERIOD < 1.0);
    // Waypoint j arrived at j * SPAWN + TRAVEL; the gripper is on its way from waypoint j - 1 to j.
    const j = Math.floor((time - TRAVEL) / SPAWN);
    const f = (time - TRAVEL) / SPAWN - j;
    const [qa, qb] = [waypoints[wrap(j - 1)], waypoints[wrap(j)]];
    const q = qa.map((v, i) => v + (qb[i] - v) * f);
    rig.set(q);
    const [ua, ub0] = [uOf[wrap(j - 1)], uOf[wrap(j)]];
    const ub = ub0 < ua ? ub0 + 1 : ub0;
    const plan = shuttle((ua + (ub - ua) * f) % 1, pick, place);
    block.position.copy(plan.grip ? niryoTip(q).setY(niryoTip(q).y - 0.03) : plan.part);
    square.visible = false;
    markers.forEach((m) => (m.visible = false));
    for (let back = 0; back < SHOWN; back++) {
      const k = wrap(j - back);
      if (LOST.has(k)) {
        square.visible = true;
        square.position.copy(tips[k]);
      } else {
        const m = markers[k % SHOWN];
        m.visible = true;
        m.position.copy(tips[k]);
      }
    }
  };
  // Key frame: the gripper on its way to the first forecast square, the x still on the link.
  const firstLost = Math.min(...LOST);
  return { root, pieces, key: firstLost * SPAWN + TRAVEL + 0.2, update };
}

/**
 * Digital twin: the Niryo moves the red cube back and forth; data pulses run from it to the 5G CPE,
 * up to the mast (the 5G network and edge server) and down to the screen, where the twin (blue)
 * follows the arm in sync, a moment behind.
 */
function twinStory(links: THREE.BufferGeometry[][]): Story {
  const root = new THREE.Group();
  const pieces: Piece[] = [];
  const { arm, pick, place, cpeTop, mastTop, tv, top } = TWIN;
  const armRoot = node(root);
  armRoot.position.copy(arm);
  const rig = niryoRig(links, armRoot);
  const cube = node(armRoot);
  pieces.push(...rig.pieces, { node: cube, parts: { solids: [new THREE.BoxGeometry(0.03, 0.03, 0.03).translate(0, 0.015, 0)], wires: [] } });

  // The twin on the screen: the same arm at 0.85 scale, flattened towards the screen, drawn in blue as
  // a clean outline (silhouette and its sharpest edges only), like a line drawing on the display.
  const screen = node(root);
  screen.position.set(tv.x + 0.05, tv.y + 0.03, 0.02);
  screen.scale.set(0.35, 0.85, 0.85);
  const twin = niryoRig(links, screen, BLUE, true);
  const twinCube = node(screen);
  pieces.push(...twin.pieces, { node: twinCube, parts: { solids: [new THREE.BoxGeometry(0.03, 0.03, 0.03).translate(0, 0.015, 0)], wires: [] }, color: BLUE });
  pieces.push({ node: screen, parts: { solids: [], wires: [0, 0, -0.38, 0, 0, 0.38] }, color: BLUE }); // its table

  // Up from the CPE, across above the panel to the mast, down to the screen's edge: clear of the twin.
  const route = [V(arm.x, top + 0.2, arm.z), cpeTop, V(cpeTop.x, mastTop.y, cpeTop.z), mastTop, V(tv.x + 0.03, tv.y + tv.h * 0.6, tv.w / 2 + 0.01)];
  pieces.push({ node: root, parts: { solids: [], wires: route.slice(1).flatMap((p, i) => dashed(route[i], p, 0.05, 0.04)) } });
  const total = lengthOf(route);
  const TRAVEL = 1.6; // seconds from the arm to the screen
  const SPAWN = 0.5;
  const LAG = 0.35; // the twin trails the arm by this much
  const pulses = Array.from({ length: 4 }, () => node(root));
  for (const p of pulses) pieces.push({ node: p, parts: ball(0.022), fill: PAPER, color: INK });

  const update = (t: number) => {
    const time = ((t % STORY_PERIOD) + STORY_PERIOD) % STORY_PERIOD;
    const real = shuttle(time / STORY_PERIOD, pick, place);
    rig.set(real.q);
    cube.position.copy(real.part);
    const late = shuttle((((time - LAG) % STORY_PERIOD) + STORY_PERIOD) % STORY_PERIOD / STORY_PERIOD, pick, place);
    twin.set(late.q);
    twinCube.position.copy(late.part);
    pulses.forEach((p, i) => {
      const tau = (time + i * SPAWN) % (pulses.length * SPAWN);
      p.visible = tau < TRAVEL;
      if (p.visible) p.position.copy(along(route, (tau / TRAVEL) * total));
    });
  };
  return { root, pieces, key: 1.9, update };
}

// --- The other seven setups -------------------------------------------------------------------------

const PULSE = 0.032; // data pulses and tokens on the overlays: big enough to read from the whole-room view
const loopT = (t: number) => ((t % STORY_PERIOD) + STORY_PERIOD) % STORY_PERIOD;
const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};
const dashes = (pts: THREE.Vector3[], dash = 0.05, gap = 0.04) => pts.slice(1).flatMap((p, i) => dashed(pts[i], p, dash, gap));
const lines = (wires: number[]): ModelParts => ({ solids: [], wires });
const bx = (w: number, h: number, d: number, x = 0, y0 = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z);
const SIGN = { color: INK }; // overlay marks keep their ink when the setup is hovered or selected
const DATA = { fill: PAPER, color: INK }; // a light data pulse
const TOKEN = { fill: INK, color: INK }; // a solid token

/** A story's root and pieces, and `add` to put a piece on a new node under `parent`. */
function storyKit() {
  const root = new THREE.Group();
  const pieces: Piece[] = [];
  const add = (parent: THREE.Object3D, parts: ModelParts, opts: Omit<Piece, 'node' | 'parts'> = {}) => {
    const n = node(parent);
    pieces.push({ node: n, parts, ...opts });
    return n;
  };
  return { root, pieces, add };
}

/**
 * A camera's view of a rectangle on the surface y: dashed lines to its corners and a line sweeping across it
 * (along z), drawn heavier, with soft ink tints (see below) so the scan reads from the whole-room view.
 */
function scanner(add: ReturnType<typeof storyKit>['add'], parent: THREE.Object3D, eye: THREE.Vector3, [x0, z0, x1, z1]: readonly number[], y: number) {
  const corners = [V(x0, y, z0), V(x1, y, z0), V(x1, y, z1), V(x0, y, z1)];
  const cone = add(parent, lines(corners.flatMap((c) => dashed(eye, c, 0.03, 0.03))), { ...SIGN, weight: 1.4 });
  const line = add(parent, lines([x0, y + 0.002, 0, x1, y + 0.002, 0]), { ...SIGN, weight: 2.2 });
  // A soft ink band trails the line (strong at the line, fading over BAND), then a faint tint back to
  // the edge the pass started from: what has been scanned so far. Plus a faint sheet of light from the
  // eye to the line, so the scan reads from the whole-room view. One mesh; its rows move with the line.
  const BAND = Math.min(0.1, Math.abs(z1 - z0) / 3);
  const pos = new THREE.Float32BufferAttribute(new Float32Array(27), 3);
  const ink = new THREE.Color(INK);
  const g = new THREE.BufferGeometry().setAttribute('position', pos);
  g.setAttribute('color', new THREE.Float32BufferAttribute([0.6, 0.6, 0.16, 0.16, 0.08, 0.08, 0.32, 0.32, 0.04].flatMap((a) => [ink.r, ink.g, ink.b, a]), 4));
  g.setIndex([0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5, 6, 7, 8]);
  [z0, z1, z1, z0].forEach((r, i) => pos.setXYZ(2 * i, x0, y, r).setXYZ(2 * i + 1, x1, y, r));
  pos.setXYZ(8, eye.x, eye.y, eye.z);
  g.computeBoundingBox(); // the eye and the whole rectangle: the marks never leave them, so bounds stay valid
  g.computeBoundingSphere();
  const band = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  parent.add(band);
  return {
    cone,
    line,
    band,
    /** Line at fraction f across, moving towards +z (dir 1) or -z (dir -1). */
    sweep(f: number, dir = 1) {
      const z = z0 + (z1 - z0) * f;
      line.position.z = z;
      const start = dir > 0 ? z0 : z1;
      const rows = [z, z - dir * Math.min(BAND, Math.abs(z - start)), start];
      [...rows, z].forEach((r, i) => pos.setXYZ(2 * i, x0, y + 0.0015, r).setXYZ(2 * i + 1, x1, y + 0.0015, r));
      pos.needsUpdate = true;
    },
  };
}

/** Joint values eased between keyframes [time, values]; held before the first and after the last. */
function keyed(keys: [number, number[]][], time: number): number[] {
  if (time <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, b] = keys[i];
    if (time < t1) {
      const [t0, a] = keys[i - 1];
      return mixQ(a, b, smooth((time - t0) / (t1 - t0)));
    }
  }
  return keys[keys.length - 1][1];
}

/** A rigid-body chain (src/chain.ts) under `parent`, one node per body; set(q) poses it. */
function chainRig(bodies: THREE.BufferGeometry[][], chain: Chain, parent: THREE.Object3D, root: THREE.Matrix4, opts: Omit<Piece, 'node' | 'parts'> = {}) {
  const nodes = chain.map(() => {
    const n = node(parent);
    n.matrixAutoUpdate = false;
    return n;
  });
  const pieces: Piece[] = bodies.flatMap((g, i) => (g.length ? [{ node: nodes[i], parts: { solids: g, wires: [] }, ...opts }] : []));
  const mats = chain.map(() => new THREE.Matrix4());
  return {
    pieces,
    mats,
    set(q: number[]) {
      chainPose(chain, q, root, mats).forEach((m, i) => {
        nodes[i].matrix.copy(m);
        nodes[i].matrixWorldNeedsUpdate = true;
      });
    },
  };
}

/** The chain's body meshes (scans/cad/<robot>/), or null if any file is missing or fails to load. */
async function loadChain(chain: Chain, files: Record<string, string>): Promise<THREE.BufferGeometry[][] | null> {
  const urls = chain.map((b) => (b.file ? modelUrl(b.file, files) : null));
  if (chain.some((b, i) => b.file && !urls[i])) return null;
  try {
    return await Promise.all(urls.map((u, i) => (u ? loadModelGeometries(u, chain[i].file!, 1, false) : [])));
  } catch (err) {
    console.warn('Could not load a robot link file.', err);
    return null;
  }
}

/** A robot on the floor at (x, z) facing yaw (0: +x, π/2: -z), from a keyed [x, z, yaw]. */
const placeBase = (n: THREE.Object3D, [x, z, yaw]: number[]) => {
  n.position.set(x, 0, z);
  n.rotation.y = yaw;
  n.updateMatrix();
};
const FACE_X = 0;
const FACE_WALL = Math.PI / 2; // facing -z
const FACE_ROOM = -Math.PI / 2; // facing +z

// RODEO's Panther + ViperX 300S. Arm poses solved offline (scipy least squares on the official URDF):
// folded "sleep", above and at the trash on the floor, carrying it, presenting it at iTrash, dropping it.
const VX = {
  sleep: [0, -1.88, 1.5, 0, 0.8, 0],
  floorAbove: [0, 0.951, 0.208, 0, 0.411, 0],
  floor: [0, 1.257, -0.01, 0, 0.323, 0],
  carry: [0, -0.772, 0.88, 0, 0.185, 0],
  present: [0, -0.365, -0.678, 0, 1.328, 0],
  drop: [0, -0.129, -0.834, 0, 1.426, 0],
};
const VX_TOOL = V(0.1072, 0, 0); // between the fingertips, in the gripper body's frame
const PANTHER_FLOOR = 0.192; // base_link above the floor (wheel radius)
const PANTHER = new THREE.Matrix4().makeTranslation(0, PANTHER_FLOOR, 0).multiply(Z_UP_TO_Y_UP);
const ARM_MOUNT = PANTHER.clone().multiply(new THREE.Matrix4().makeTranslation(0.2, 0, 0.19)); // on the deck, forward

/**
 * RODEO (pre-print Sec. IV): the organization's task is cleaning, the robot does it and is paid for it.
 * The Panther undocks, picks a piece of trash off the floor, drives it to iTrash, whose camera checks it
 * as it drops in; the robot submits that as its proof to the DAO (a light pulse up to the chain over the
 * desk), a new block is added and the robot is paid a token. Its battery has run down doing the work,
 * so it drives back to the charger, pays the token for charging, and the battery fills. The Panther is
 * mecanum-wheeled: it strafes back along the front of the desk.
 */
function rodeoStory(panther: THREE.BufferGeometry[] | null, arm: THREE.BufferGeometry[][] | null): Story {
  const { root, pieces, add } = storyKit();
  const { dock, charger, item, lens, binTop } = RODEO;
  const robot = node(root);
  robot.matrixAutoUpdate = false;
  if (panther) {
    const body = add(robot, { solids: panther, wires: [] }, { crease: 40 });
    body.matrixAutoUpdate = false;
    body.matrix.copy(PANTHER);
  } else add(robot, rodeo()); // the code stand-in, arm folded
  const rig = chainRig(arm ?? [], VX300S as Chain, robot, ARM_MOUNT, { crease: 40 });
  pieces.push(...rig.pieces);
  const BASE: [number, number[]][] = [
    [0, [dock.x, dock.z, FACE_WALL]],
    [0.7, [-0.9, 1.1, FACE_X]],
    [1.4, [item.x, item.z - 0.6, FACE_ROOM]], // the trash 0.6 m ahead, the arm towards the viewer
    [2.7, [item.x, item.z - 0.6, FACE_ROOM]],
    [3.6, [1.075, 0.9, FACE_WALL]], // at iTrash
    [4.6, [1.075, 0.9, FACE_WALL]],
    [5.2, [1.0, 1.55, FACE_WALL]],
    [6.3, [dock.x, 1.55, FACE_WALL]], // strafing
    [6.9, [dock.x, dock.z, FACE_WALL]],
  ];
  const ARM: [number, number[]][] = [
    [1.4, VX.sleep], [1.9, VX.floorAbove], [2.2, VX.floor], [2.7, VX.carry],
    [3.6, VX.carry], [3.9, VX.present], [4.1, VX.drop], [4.6, VX.sleep],
  ];
  const trash = add(root, { solids: [new THREE.CylinderGeometry(0.033, 0.033, 0.12, 16)], wires: [] }, { crease: 40 });
  const GRIP = 0.022; // the gripper holds the can this far above its middle
  // iTrash's camera checks the item as it is presented: a dashed sight line from the lens.
  const sight = add(root, lines(dashed(V(0, 0, 0), V(0, 0, 1), 0.04, 0.04)), SIGN);
  // The DAO: a chain of blocks above the desk; the newest joins once the proof is verified.
  const S = 0.06;
  const chainY = 1.5;
  const blocks = [0.34, 0.18, 0.02, -0.14].map((x) => V(x, chainY, -0.3));
  const newest = V(-0.3, chainY, -0.3);
  for (const b of blocks) add(root, { solids: [bx(S, S, S)], wires: [] }, SIGN).position.copy(b);
  const block = add(root, { solids: [bx(S, S, S)], wires: [] }, SIGN);
  block.position.copy(newest);
  add(root, lines([...blocks, newest].slice(1).flatMap((b, i) => [blocks[i].x - S / 2, chainY + S / 2, -0.3, b.x + S / 2, chainY + S / 2, -0.3])), SIGN);
  const proof = add(root, ball(PULSE), DATA);
  const token = add(root, ball(PULSE), TOKEN);
  // Battery standing on the back of the deck: four cells, filled (ink) by charge.
  const cellY = [0, 1, 2, 3].map((i) => 0.42 + i * 0.055); // from the deck up
  add(robot, { solids: [...cellY.map((y) => bx(0.045, 0.045, 0.045, -0.28, y, 0)), bx(0.02, 0.012, 0.02, -0.28, cellY[3] + 0.045, 0)], wires: [] }, SIGN);
  const cells = cellY.map((y) => add(robot, { solids: [bx(0.047, 0.047, 0.047, -0.28, y - 0.001, 0)], wires: [] }, TOKEN));
  const onTop = V(-0.28, cellY[3] + 0.1, 0);

  const tip = new THREE.Vector3();
  const top = new THREE.Vector3();
  const blockAt = newest.clone().setY(chainY - 0.01);
  const fly = (a: THREE.Vector3, b: THREE.Vector3, f: number, lift: number) => {
    f = Math.min(1, Math.max(0, f)); // hidden pulses stay put too: the zoom frames everything the setup draws
    return a.clone().lerp(b, f).setY(a.y + (b.y - a.y) * f + lift * Math.sin(Math.PI * f));
  };
  // Where the gripper lets go (it is still, over the opening, at 4.1 s).
  placeBase(robot, keyed(BASE, 4.1));
  rig.set(keyed(ARM, 4.1));
  const release = VX_TOOL.clone().applyMatrix4(rig.mats[6]).applyMatrix4(robot.matrix);
  release.y -= GRIP;

  const update = (t: number) => {
    const time = loopT(t);
    placeBase(robot, keyed(BASE, time));
    rig.set(keyed(ARM, time));
    tip.copy(VX_TOOL).applyMatrix4(rig.mats[6]).applyMatrix4(robot.matrix);
    top.copy(onTop).applyMatrix4(robot.matrix);
    // The trash: on the floor, carried, dropped into iTrash's nearest opening, then gone (a new piece next loop).
    trash.visible = time < 4.35;
    if (time < 2.2) trash.position.set(item.x, 0.06, item.z);
    else if (time < 4.1) trash.position.copy(tip).y -= GRIP;
    else {
      const f = Math.min(1, (time - 4.1) / 0.25);
      trash.position.copy(release).setY(release.y + (binTop - release.y) * f * f);
    }
    sight.visible = time > 3.7 && time < 4.1;
    if (sight.visible) {
      const d = trash.position.clone().sub(lens);
      sight.position.copy(lens);
      sight.scale.set(1, 1, d.length());
      sight.quaternion.setFromUnitVectors(V(0, 0, 1), d.normalize());
    }
    proof.visible = time > 4.2 && time < 4.9;
    if (proof.visible) proof.position.copy(fly(top, blockAt, (time - 4.2) / 0.7, 0.25));
    block.visible = time >= 4.9;
    token.visible = time > 4.9 && time < 7.2;
    if (time < 5.6) token.position.copy(fly(blockAt, top, (time - 4.9) / 0.7, 0.25));
    else if (time < 6.9) token.position.copy(top);
    else token.position.copy(fly(top, charger, (time - 6.9) / 0.3, 0.1));
    const lit = time < 2.2 ? 4 : time < 4.1 ? 3 : time < 7.4 ? 2 : time < 7.8 ? 3 : 4;
    cells.forEach((c, i) => (c.visible = i < lit));
  };
  update(4);
  return { root, pieces, key: 4, update };
}

/**
 * ALFRED / AIfred (story and layout in src/alfred.ts): the student lifts the tracked dome to pick a mode,
 * slides it and the WidowX follows, carrying the projected panel; writes on the paper; points, and the
 * webcam on the monitor captures the page; "Thinking" while the request goes out and the answer comes
 * back to the projector; hint page 1 beside the paper; rotating the dome turns to page 2; the student
 * writes the answer, then slides the dome back. The arm is posed by IK every frame (official chain).
 */
function alfredStory(arm: THREE.BufferGeometry[][] | null): Story {
  const { root, pieces, add } = storyKit();
  const rig = chainRig(arm ?? [], WX250S as Chain, root, new THREE.Matrix4().makeTranslation(AL.BASE.x, AL.BASE.y, AL.BASE.z).multiply(Z_UP_TO_Y_UP), { crease: 40 });
  pieces.push(...rig.pieces);

  // Projector (Kodak Ultra Mini 75) in its printed bracket on the gripper, the Chromecast puck on top.
  const P = AL.PROJECTOR;
  const onGripper = node(root);
  onGripper.matrixAutoUpdate = false;
  pieces.push({
    node: onGripper,
    crease: 40,
    parts: {
      solids: [
        new THREE.BoxGeometry(P.size.x, P.size.y, P.size.z).translate(P.c.x, P.c.y, P.c.z),
        new THREE.CylinderGeometry(0.01, 0.01, 0.008, 16).rotateZ(-Math.PI / 2).translate(P.lens.x - 0.004, 0, P.lens.z), // lens
        new THREE.CylinderGeometry(0.026, 0.026, 0.012, 20).rotateZ(Math.PI / 2).translate(P.c.x - P.size.x / 2 - 0.006, 0, P.c.z), // Chromecast
        bx(0.03, 0.02, 0.035, 0.03, -0.01, 0.035), // bracket
      ],
      wires: [],
    },
  });
  const puck = V(P.c.x - P.size.x / 2 - 0.012, 0, P.c.z);

  // The tracked dome, and the student's hand (fingertip at the node's origin; the forearm comes from the front).
  const dome = add(root, aifredDome(AL.DOME_R), { crease: 40 });
  const cap = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
    const d = b.clone().sub(a);
    return new THREE.CapsuleGeometry(r, d.length(), 4, 12).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  };
  const hand = add(root, { solids: [cap(V(0, 0.008, 0.005), V(0.005, 0.03, 0.06), 0.008), bx(0.075, 0.03, 0.08, 0.01, 0.03, 0.1), cap(V(0.015, 0.05, 0.15), V(0.05, 0.1, 0.42), 0.03)], wires: [] });
  const pen = add(hand, { solids: [cap(V(0, 0.002, 0), V(0.012, 0.12, 0.07), 0.005)], wires: [] });

  // The student's writing, row by row (each row's line grows as the pen moves).
  const rows = Array.from({ length: AL.ROW_COUNT }, (_, i) => {
    const p = AL.rowPoints(i);
    return add(root, lines(p.slice(1).flatMap((q, k) => [...p[k].toArray(), ...q.toArray()])), SIGN);
  });
  const shown = (n: THREE.Object3D, count: number) => {
    n.visible = count > 1;
    n.traverse((o) => {
      const g = (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry | undefined;
      if (g && 'instanceCount' in g && (o as { isLineSegments2?: boolean }).isLineSegments2) g.instanceCount = Math.max(0, count - 1);
    });
  };

  // The webcam's capture of the page.
  const pp = AL.PAPER;
  const camera = scanner(add, root, AL.WEBCAM, [pp.c.x - pp.hw, pp.c.z - pp.hd, pp.c.x + pp.hw, pp.c.z + pp.hd], pp.c.y + 0.002);
  // Data out and the answer back: the frame leaves the webcam, the content arrives at the Chromecast.
  const pulses = [0, 1].map(() => add(root, ball(PULSE / 2), DATA));

  // The projected panel (x across, z along the arm's heading), its beam, its light and the four cards.
  const { w: PW, d: PD } = AL.PROJ;
  const panel = node(root);
  const y = 0.002;
  const seg = (x0: number, z0: number, x1: number, z1: number) => [x0, y, z0, x1, y, z1];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => V((a * PW) / 2, y, (b * PD) / 2));
  add(panel, lines([...corners.flatMap((c, i) => [...c.toArray(), ...corners[(i + 1) % 4].toArray()]), ...corners.flatMap((c) => dashed(AL.LENS_IN_PROJ, c, 0.03, 0.025))]), { ...SIGN, weight: 1.2 });
  const light = new THREE.Mesh(
    new THREE.PlaneGeometry(PW, PD).rotateX(-Math.PI / 2).translate(0, y - 0.0005, 0),
    new THREE.MeshBasicMaterial({ color: LIGHT, transparent: true, opacity: 0.45, depthWrite: false }),
  );
  panel.add(light);
  const title = (x0: number, x1: number, z: number) => [...seg(x0, z, x1, z), ...seg(x0, z + 0.005, x1, z + 0.005)]; // a bold line
  const textRows = (zs: number[], lens: number[]) => zs.flatMap((z, i) => dashed(V(-0.12, y, z), V(-0.12 + lens[i], y, z), 0.02, 0.008));
  const circle = (cx: number, cz: number, rx: number, rz = rx, n = 20) =>
    Array.from({ length: n }, (_, i) => [i, i + 1].map((k) => [cx + rx * Math.cos((k / n) * 2 * Math.PI), y, cz + rz * Math.sin((k / n) * 2 * Math.PI)]).flat()).flat();
  const cards: Record<AL.Card, THREE.Object3D> = {
    // Homework mode: its title, a book, and "move the dome, the arm follows".
    mode: add(panel, lines([...title(-0.12, 0.02, -0.06), ...seg(-0.04, -0.025, 0.04, -0.025), ...seg(-0.04, -0.025, -0.04, 0.03), ...seg(0.04, -0.025, 0.04, 0.03), ...seg(-0.04, 0.03, 0.04, 0.03), ...seg(0, -0.025, 0, 0.03),
      ...seg(-0.09, 0.06, 0.09, 0.06), ...seg(-0.09, 0.06, -0.075, 0.052), ...seg(-0.09, 0.06, -0.075, 0.068), ...seg(0.09, 0.06, 0.075, 0.052), ...seg(0.09, 0.06, 0.075, 0.068)]), { ...SIGN, weight: 1.4 }),
    // "Thinking": its title and a gear.
    think: add(panel, lines([...title(-0.07, 0.07, -0.055), ...circle(0, 0.025, 0.03), ...circle(0, 0.025, 0.012, 0.012, 12),
      ...Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * 2 * Math.PI;
        return seg(0.03 * Math.cos(a), 0.025 + 0.03 * Math.sin(a), 0.042 * Math.cos(a), 0.025 + 0.042 * Math.sin(a));
      }).flat()]), { ...SIGN, weight: 1.4 }),
    // Hint page 1: title, three lines of hints, the quadratic formula (a fraction).
    page1: add(panel, lines([...title(-0.12, 0.04, -0.06), ...textRows([-0.03, -0.01, 0.01], [0.22, 0.18, 0.2]),
      ...seg(-0.1, 0.055, -0.07, 0.055), ...seg(-0.04, 0.055, 0.1, 0.055), ...seg(-0.02, 0.04, 0.08, 0.04), ...seg(0.01, 0.07, 0.05, 0.07)]), { ...SIGN, weight: 1.4 }),
    // Hint page 2: title, an analogous example, one line circled.
    page2: add(panel, lines([...title(-0.12, 0.0, -0.06), ...textRows([-0.03, -0.005, 0.02, 0.045], [0.2, 0.24, 0.14, 0.2]), ...circle(-0.05, 0.02, 0.09, 0.016, 24)]), { ...SIGN, weight: 1.4 }),
  };

  const lens = V(0, 0, 0);
  const mid = V(0, 0, 0);
  const update = (t: number) => {
    const s = AL.alfredState(t);
    rig.set(s.q);
    onGripper.matrix.copy(rig.mats[6]);
    onGripper.matrixWorldNeedsUpdate = true;
    dome.position.copy(s.dome);
    dome.rotation.y = s.domeSpin;
    hand.position.copy(s.hand);
    pen.visible = s.pen;
    rows.forEach((r, i) => shown(r, s.written[i]));
    panel.position.copy(s.proj);
    panel.rotation.y = s.heading;
    for (const [k, c] of Object.entries(cards)) c.visible = k === s.card;
    const scanning = s.scan >= 0;
    camera.cone.visible = camera.line.visible = camera.band.visible = scanning;
    if (scanning) camera.sweep(s.scan);
    lens.copy(puck).applyMatrix4(rig.mats[6]);
    mid.set((AL.WEBCAM.x + lens.x) / 2, Math.max(AL.WEBCAM.y, lens.y) + 0.15, (AL.WEBCAM.z + lens.z) / 2);
    pulses.forEach((p, i) => {
      const f = s.pulses[i];
      p.visible = f !== undefined;
      if (f === undefined) return;
      // Up out of the webcam and over into the Chromecast (a quadratic arc).
      const a = AL.WEBCAM;
      const u = 1 - f;
      p.position.set(u * u * a.x + 2 * u * f * mid.x + f * f * lens.x, u * u * a.y + 2 * u * f * mid.y + f * f * lens.y, u * u * a.z + 2 * u * f * mid.z + f * f * lens.z);
    });
  };
  update(AL.ALFRED_KEY);
  return { root, pieces, key: AL.ALFRED_KEY, period: AL.ALFRED_PERIOD, update };
}

// TIAGo's arm (torso lift, then arm_1..7). Poses solved offline (scipy least squares on the official URDF):
// PAL's tucked "home", above and at the cylinder; then the same grasp lifted / lowered by the torso, so
// carrying and placing on the shelf move only the base and the torso.
const TIAGO = {
  home: [0.15, 0.2, -1.34, -0.2, 1.94, -1.57, 1.37, 0],
  above: [0.2, 0.551, -1.571, -0.959, 2.356, 0.272, 1.267, 0.605],
  grasp: [0.2, 0.987, -1.264, -1.667, 2.287, 0.681, 1.257, 0.736], // gripper 0.6 m ahead, 0.15 m left, 0.8 m up
};
const torsoAt = (q: number[], lift: number) => [lift, ...q.slice(1)];
const TIAGO_TOOL = V(0, 0, 0.193); // between the fingertips, in arm_7's frame

/**
 * PUPPET (arXiv 2611.26350): a remote user in VR controls the physical TIAGo through its synchronized
 * virtual replica (blue, floating above), and every trial is recorded and validated. The task is the
 * paper's: from its home pose 1.7 m away, TIAGo drives to the table, picks up the plastic cylinder,
 * carries it to the shelf and places it there. The replica moves a moment ahead (commands flow from VR
 * to the robot, light pulses down to it); the trial log fills as each step is done, then a tick (the
 * trial is validated).
 */
function puppetStory(bodies: THREE.BufferGeometry[][] | null): Story {
  const { root, pieces, add } = storyKit();
  const { top, tableZ, cylinder, home, shelf } = PUPPET;
  const chain = TIAGO_CHAIN as Chain;
  // Without the link files, the code stand-in rides on the base (arm tucked).
  const robotBodies = bodies ?? [[...tiago().solids.map((g) => g.clone().rotateY(Math.PI / 2).applyMatrix4(Z_UP_TO_Y_UP.clone().invert()))], ...chain.slice(1).map(() => [])];
  const BASE: [number, number[]][] = [
    [0, [home.x, home.z, FACE_WALL]],
    [1.6, [0, tableZ + 0.65, FACE_WALL]], // the cylinder 0.6 m ahead, 0.15 m to the left
    [3.1, [0, tableZ + 0.65, FACE_WALL]],
    [3.9, [-0.05, 0.3, 0.75 * Math.PI]],
    [4.6, [-0.12, 0.2, Math.PI]],
    [5.0, [-0.35, 0.2, Math.PI]], // the cylinder over the middle shelf
    [5.5, [-0.35, 0.2, Math.PI]],
    [5.9, [-0.15, 0.2, Math.PI]],
    [6.7, [-0.15, 0.2, Math.PI]],
    [7.3, [-0.05, 0.6, 0.75 * Math.PI]],
    [7.8, [home.x, home.z, FACE_WALL]],
  ];
  const lift = torsoAt(TIAGO.grasp, 0.35);
  const ARM: [number, number[]][] = [
    [1.6, TIAGO.home], [2.1, TIAGO.above], [2.5, TIAGO.grasp], [2.7, TIAGO.grasp], [3.1, lift],
    [5.0, lift], [5.4, torsoAt(TIAGO.grasp, 0.3)], [5.9, torsoAt(TIAGO.grasp, 0.3)], [6.7, TIAGO.home],
  ];
  const cylinderParts = (): ModelParts => {
    const wires: number[] = [];
    const solids: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.035, 0.035, 0.12, 20)];
    for (let i = 0; i < 4; i++) { // OptiTrack marker cluster on top
      const a = (i / 4) * 2 * Math.PI + 0.4;
      const m = V(0.03 * Math.cos(a), 0.09 + (i % 2) * 0.015, 0.03 * Math.sin(a));
      wires.push(0, 0.06, 0, ...m.toArray());
      solids.push(new THREE.SphereGeometry(0.007, 8, 6).translate(m.x, m.y, m.z));
    }
    return { solids, wires };
  };

  // The real lab: TIAGo and the cylinder.
  const base = node(root);
  base.matrixAutoUpdate = false;
  const rig = chainRig(robotBodies, chain, base, Z_UP_TO_Y_UP, { crease: 45 });
  pieces.push(...rig.pieces);
  const cyl = add(root, cylinderParts(), { crease: 40 });

  // The VR replica, scaled down above the lab: table, shelf, TIAGo and the cylinder, in blue.
  const k = 0.28;
  const C = V(-0.25, 0, 0); // the middle of the setup
  const O = V(0.35, 2.45, -0.1); // high enough to float clear of the real table from the default view
  const toReplica = (p: THREE.Vector3) => p.clone().sub(C).multiplyScalar(k).add(O);
  const replica = node(root);
  replica.position.copy(O.clone().sub(C.clone().multiplyScalar(k)));
  replica.scale.setScalar(k);
  const blue = { color: BLUE, thin: true, crease: 85 };
  const solids = [
    bx(1.2, 0.03, 0.6, 0, top - 0.03, tableZ),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => bx(0.04, top - 0.03, 0.04, sx * 0.54, 0, tableZ + sz * 0.24))),
    ...[0.08, 0.45, 0.82, 1.18].map((y) => bx(0.4, 0.02, 0.8, shelf.x, y, shelf.z)),
    ...[-1, 1].flatMap((dx) => [-1, 1].map((dz) => bx(0.03, 1.2, 0.03, shelf.x + dx * 0.185, 0, shelf.z + dz * 0.385))),
  ];
  add(replica, { solids, wires: [-1.3, 0, -1.3, 0.9, 0, -1.3, 0.9, 0, -1.3, 0.9, 0, 1.4, 0.9, 0, 1.4, -1.3, 0, 1.4, -1.3, 0, 1.4, -1.3, 0, -1.3] }, blue);
  const twinBase = node(replica);
  twinBase.matrixAutoUpdate = false;
  const twin = chainRig(robotBodies, chain, twinBase, Z_UP_TO_Y_UP, blue);
  pieces.push(...twin.pieces);
  const twinCyl = add(replica, { solids: [new THREE.CylinderGeometry(0.035, 0.035, 0.12, 20)], wires: [] }, blue);
  // Commands from VR down to the robot: light pulses from the replica's TIAGo to the real one.
  const pulses = [0, 1, 2].map(() => add(root, ball(PULSE), DATA));
  // The trial log beside the replica, in the plane facing the default view: a row per step, then a tick.
  const u = V(1, 0, -1).normalize();
  const L = O.clone().add(V(0.55, 0.32, -0.25));
  const rows = [0, 1, 2, 3].map((i) => {
    const a = L.clone().addScaledVector(V(0, -1, 0), 0.06 * i);
    return add(root, lines([...a.toArray(), ...a.clone().addScaledVector(u, i === 3 ? 0.08 : 0.14).toArray()]), SIGN);
  });
  const t0 = L.clone().add(V(0, -0.3, 0));
  const t1 = t0.clone().addScaledVector(u, 0.035).add(V(0, -0.035, 0));
  const tick = add(root, lines([...t0.toArray(), ...t1.toArray(), ...t1.toArray(), ...t0.clone().addScaledVector(u, 0.1).add(V(0, 0.05, 0)).toArray()]), SIGN);

  /** Poses the base and arm at `time` and returns the fingertips in the setup frame. */
  const pose = (n: THREE.Object3D, r: ReturnType<typeof chainRig>, time: number) => {
    placeBase(n, keyed(BASE, time));
    r.set(keyed(ARM, time));
    return TIAGO_TOOL.clone().applyMatrix4(r.mats[8]).applyMatrix4(n.matrix);
  };
  const onTable = cylinder.clone().setY(top + 0.06);
  const onShelf = pose(base, rig, 5.5);
  const held = (time: number, tip: THREE.Vector3) => (time < 2.5 ? onTable : time < 5.5 ? tip : onShelf);
  const LEAD = 0.2; // the replica moves this far ahead: the user acts in VR, the robot follows
  const update = (t: number) => {
    const time = loopT(t);
    cyl.position.copy(held(time, pose(base, rig, time)));
    const ahead = loopT(time + LEAD);
    twinCyl.position.copy(held(ahead, pose(twinBase, twin, ahead)));
    const head = V(base.position.x, 1.15, base.position.z);
    const from = toReplica(V(twinBase.position.x, 1.15, twinBase.position.z));
    pulses.forEach((p, i) => {
      const f = ((time + i * 0.2) % 0.6) / 0.45; // one every 0.2 s, 0.45 s on the way
      p.visible = f < 1;
      if (p.visible) p.position.copy(from).lerp(head, f);
    });
    [1.6, 2.5, 5.0, 5.5].forEach((at, i) => (rows[i].visible = time > at));
    tick.visible = time > 6.0;
  };
  update(5.3); // the key frame: placing the cylinder on the shelf
  return { root, pieces, key: 5.3, update };
}

const LIGHT = 0xffe08a; // the microwave's light, through its door window

/**
 * ONCE: the arm opens the microwave, puts the tray in, closes the door and turns the timer dial; after
 * 5 s of cooking (light on, dial winding back) it opens the door, takes the tray back to the table and
 * shuts the door. The arm (Kinova-style: base yaw, shoulder and elbow, a spherical wrist) is solved each
 * frame for its gripper's pose, so it follows the handle round the door's arc. Layout: ONCE in models.ts.
 */
function onceStory(): Story {
  const { root, pieces, add } = storyKit();
  const { top, hinge } = ONCE;
  const [L1, L2, L3] = [0.41, 0.37, 0.14]; // upper arm, forearm, wrist centre to grasp point
  const S = ONCE.base.clone().setY(top + ONCE.shoulder);
  const UP = V(0, 1, 0);
  const cylY = (r: number, l: number, y0 = 0) => new THREE.CylinderGeometry(r, r, l, 18).translate(0, y0 + l / 2, 0);
  const cylZ = (r: number, l: number) => new THREE.CylinderGeometry(r, r, l, 20).rotateX(Math.PI / 2);

  // Door (hinge frame: closed it runs along -z, outer face at -x), its handle and window.
  const door = add(root, {
    solids: [bx(0.025, 0.26, 0.32, -0.0125, 0, -0.16), cylY(0.008, 0.13, 0.065).translate(-0.045, 0, -0.29),
      ...[0.08, 0.18].map((y) => bx(0.022, 0.012, 0.012, -0.035, y, -0.29))],
    wires: [-0.026, 0.05, -0.04, -0.026, 0.05, -0.24, -0.026, 0.05, -0.24, -0.026, 0.21, -0.24, -0.026, 0.21, -0.24, -0.026, 0.21, -0.04, -0.026, 0.21, -0.04, -0.026, 0.05, -0.04],
  });
  door.position.copy(hinge);
  const light = add(door, { solids: [bx(0.002, 0.16, 0.2, -0.027, 0.05, -0.14)], wires: [] }, { fill: LIGHT, color: INK });
  // Timer dial: a knob with a ridge to grip, which is also its pointer.
  const dial = add(root, { solids: [cylY(0.022, 0.02).rotateZ(Math.PI / 2).translate(0.01, 0, 0), bx(0.025, 0.034, 0.008, -0.0325, -0.017)], wires: [] }, { crease: 40 });
  dial.position.copy(ONCE.dial);
  // Tray (origin: bottom centre) with a bowl and a fin at its -x edge for the gripper.
  const tray = add(root, { solids: [bx(0.18, 0.012, 0.18), new THREE.CylinderGeometry(0.06, 0.05, 0.05, 20).translate(0, 0.037, 0), bx(0.06, 0.05, 0.008, -0.1, 0.012)], wires: [] }, { crease: 40 });
  const GRASP = V(-0.115, 0.04, 0); // fin grasp point from the tray's origin

  // Arm: shoulder housing, upper arm, elbow housing, forearm, wrist and gripper (two fingers).
  const shoulder = add(root, { solids: [cylZ(0.055, 0.11)], wires: [] });
  const upper = add(root, { solids: [cylY(0.045, L1)], wires: [] });
  const elbow = add(root, { solids: [cylZ(0.048, 0.1)], wires: [] });
  const fore = add(root, { solids: [cylY(0.038, L2)], wires: [] });
  const hand = add(root, { solids: [new THREE.SphereGeometry(0.042, 16, 10), cylY(0.034, 0.07), bx(0.1, 0.02, 0.035, 0, 0.07)], wires: [] }, { crease: 40 });
  const fingers = [-1, 1].map(() => add(hand, { solids: [bx(0.012, 0.065, 0.022, 0, 0.09)], wires: [] }));
  shoulder.position.copy(S);
  upper.position.copy(S);

  // Gripper poses: g grasp point, d pointing, f the fingers' axis (perpendicular to d).
  type Pose = { g: THREE.Vector3; d: THREE.Vector3; f: THREE.Vector3 };
  const pose = (g: THREE.Vector3, d: THREE.Vector3, f: THREE.Vector3): Pose => ({ g, d: d.normalize(), f: f.normalize() });
  const AIM = V(0.966, -0.259, 0); // tipped 15° down: the gripper clears the desk at the tray
  const Z = V(0, 0, 1);
  const handleAt = (a: number, out: Pose) => {
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const h = ONCE.handle;
    out.g.set(hinge.x + h.x * c + h.z * sn, hinge.y + h.y, hinge.z - h.x * sn + h.z * c);
    out.d.set(c, 0, -sn); // into the door
    out.f.set(sn, 0, c); // fingers either side of the upright bar
    return out;
  };
  const newPose = (): Pose => pose(V(0, 0, 0), V(1, 0, 0), V(0, 0, 1));
  const back = (p: Pose, by: number) => pose(p.g.clone().addScaledVector(p.d, -by), p.d.clone(), p.f.clone());
  const OPEN = THREE.MathUtils.degToRad(95);
  const H0 = handleAt(0, newPose());
  const H1 = handleAt(OPEN, newPose());
  const REST = pose(V(-0.55, top + 0.6, -0.15), V(0.5, -0.87, 0), Z.clone()); // raised clear of the oven
  const OUTSIDE = pose(V(-0.4, top + 0.22, 0.26), V(0.7, -0.2, -0.7), V(0.7, 0, 0.7)); // round the open door's free edge
  const ABOVE = pose(V(-0.25, top + 0.34, 0.02), AIM.clone(), Z.clone()); // between the door and the tray, not over the base
  const atTray = (c: THREE.Vector3) => pose(c.clone().add(GRASP), AIM.clone(), Z.clone());
  const HOME = atTray(ONCE.tray);
  const LIFT = atTray(ONCE.tray.clone().setY(top + 0.045));
  const DOORWAY = atTray(V(-0.13, top + 0.03, ONCE.oven.z)); // tray just outside the opening
  const IN = atTray(ONCE.oven);
  const CLEAR = pose(V(-0.235, IN.g.y + 0.01, IN.g.z), AIM.clone(), Z.clone()); // gripper out of the cavity
  const DIAL = pose(ONCE.dial.clone().add(V(-0.035, 0, 0)), V(1, 0, 0), Z.clone()); // on the ridge
  const TURN = THREE.MathUtils.degToRad(110);
  const COOK = 5;
  const [GAP_OPEN, GAP_BAR, GAP_FIN, GAP_RIDGE] = [0.04, 0.014, 0.01, 0.01]; // finger offsets from the axis

  // State, replayed from the loop's start each frame by the plan below.
  const st = { p: newPose(), gap: GAP_OPEN, door: 0, dial: 0, held: false, tray: V(0, 0, 0) };
  const plan: { at: number; dur: number; run: (u: number) => void }[] = [];
  let clock = 0;
  let cur = REST;
  let gap = GAP_OPEN;
  let doorAt = 0;
  const seg = (dur: number, run: (u: number) => void) => {
    plan.push({ at: clock, dur: dur * 0.85, run }); // ponytail: one pace knob for every move
    clock += dur * 0.85;
  };
  const blend = (a: Pose, b: Pose, f: number, out: Pose) => {
    out.g.lerpVectors(a.g, b.g, f);
    out.d.lerpVectors(a.d, b.d, f).normalize();
    out.f.lerpVectors(a.f, b.f, f);
    out.f.addScaledVector(out.d, -out.f.dot(out.d)).normalize();
  };
  const go = (to: Pose, dur: number) => {
    const from = cur;
    seg(dur, (u) => blend(from, to, smooth(u), st.p));
    cur = to;
  };
  const grip = (to: number) => {
    const [from, at] = [gap, cur];
    seg(0.15, (u) => {
      blend(at, at, 0, st.p);
      st.gap = from + (to - from) * smooth(u);
    });
    gap = to;
  };
  const swing = (to: number, dur: number) => {
    const from = doorAt;
    seg(dur, (u) => handleAt((st.door = from + (to - from) * smooth(u)), st.p));
    cur = handleAt(to, newPose());
    doorAt = to;
  };
  const hold = (on: boolean) =>
    seg(0, () => {
      st.held = on;
      if (!on) st.tray.copy(st.p.g).sub(GRASP);
    });
  const openDoor = () => {
    go(back(H0, 0.08), 0.8);
    go(H0, 0.25);
    grip(GAP_BAR);
    swing(OPEN, 1.2);
    grip(GAP_OPEN);
    go(back(H1, 0.08), 0.25);
  };
  const shutDoor = () => {
    go(OUTSIDE, 0.5);
    go(back(H1, 0.08), 0.45);
    go(H1, 0.25);
    grip(GAP_BAR);
    swing(0, 1.0);
    grip(GAP_OPEN);
    go(back(H0, 0.08), 0.25);
  };
  // (1) open the door; (2) tray from the table into the oven; (3) shut the door, turn the timer.
  openDoor();
  go(OUTSIDE, 0.5);
  go(ABOVE, 0.4);
  go(back(HOME, 0.08), 0.5);
  go(HOME, 0.25);
  grip(GAP_FIN);
  hold(true);
  go(LIFT, 0.25);
  go(DOORWAY, 0.6);
  const key = clock + 0.4 * 0.85; // reduced motion: the tray going in
  go(IN, 0.8);
  grip(GAP_OPEN);
  hold(false);
  go(CLEAR, 0.4);
  shutDoor();
  go(back(DIAL, 0.05), 0.4);
  go(DIAL, 0.2);
  grip(GAP_RIDGE);
  const turnFrom = cur;
  seg(0.5, (u) => {
    st.dial = TURN * smooth(u);
    blend(turnFrom, turnFrom, 0, st.p);
    st.p.f.set(0, -Math.sin(st.dial), Math.cos(st.dial)); // the fingers roll with the ridge
  });
  cur = pose(DIAL.g.clone(), DIAL.d.clone(), V(0, -Math.sin(TURN), Math.cos(TURN)));
  grip(GAP_OPEN);
  // (4) cook for 5 s, then the tray back out onto the table and the door shut.
  const cooking = clock;
  go(back(cur, 0.05), 0.2);
  go(REST, 0.7);
  seg((cooking + COOK - clock) / 0.85 - 1.05, () => {});
  openDoor();
  go(OUTSIDE, 0.5);
  go(CLEAR, 0.5);
  go(IN, 0.4);
  grip(GAP_FIN);
  hold(true);
  go(DOORWAY, 0.7);
  go(LIFT, 0.6);
  go(HOME, 0.25);
  grip(GAP_OPEN);
  hold(false);
  go(back(HOME, 0.08), 0.25);
  go(ABOVE, 0.4);
  shutDoor();
  go(REST, 0.7);
  const period = clock;

  const u = V(0, 0, 0);
  const E = V(0, 0, 0);
  const W = V(0, 0, 0);
  const dir = V(0, 0, 0);
  const basis = new THREE.Matrix4();
  const update = (t: number) => {
    const time = ((t % period) + period) % period;
    Object.assign(st, { gap: GAP_OPEN, door: 0, dial: 0, held: false });
    blend(REST, REST, 0, st.p);
    st.tray.copy(ONCE.tray);
    for (const s of plan) {
      if (time < s.at) break;
      s.run(s.dur ? Math.min(1, (time - s.at) / s.dur) : 1);
    }
    const c = (time - cooking) / COOK;
    const on = c >= 0 && c <= 1;
    if (on) st.dial = TURN * (1 - c); // the dial winds back while it cooks
    light.visible = on;
    door.rotation.y = st.door;
    dial.rotation.x = st.dial;
    tray.position.copy(st.held ? u.copy(st.p.g).sub(GRASP) : st.tray);
    // Arm: wrist centre behind the grasp point; base yaw, then shoulder and elbow (elbow up) in that plane.
    W.copy(st.p.g).addScaledVector(st.p.d, -L3);
    u.set(W.x - S.x, 0, W.z - S.z);
    const r = u.length();
    u.divideScalar(r);
    const y = W.y - S.y;
    const D = Math.min(Math.hypot(r, y), L1 + L2 - 1e-4);
    const a = Math.atan2(y, r) + Math.acos(Math.min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D)));
    E.copy(S).addScaledVector(u, L1 * Math.cos(a)).addScaledVector(UP, L1 * Math.sin(a));
    const yaw = Math.atan2(-u.z, u.x);
    shoulder.rotation.y = elbow.rotation.y = yaw;
    elbow.position.copy(E);
    upper.quaternion.setFromUnitVectors(UP, dir.subVectors(E, S).normalize());
    fore.position.copy(E);
    fore.quaternion.setFromUnitVectors(UP, dir.subVectors(W, E).normalize());
    hand.position.copy(W);
    hand.quaternion.setFromRotationMatrix(basis.makeBasis(st.p.f, st.p.d, dir.crossVectors(st.p.f, st.p.d)));
    fingers.forEach((f, i) => (f.position.x = (i ? 1 : -1) * st.gap));
    root.userData.once = { S, E, W, g: st.p.g, d: st.p.d, door: st.door, tray: tray.position };
  };
  return { root, pieces, key, period, update };
}

/** TurtleBot 2 CAD (or its code stand-in) as geometry, front +x. */
async function loadPanther(files: Record<string, string>): Promise<THREE.BufferGeometry[] | null> {
  const url = modelUrl('panther-0.glb', files);
  if (!url) return null;
  return loadModelGeometries(url, 'panther-0.glb', 1, false).catch((err) => {
    console.warn('Could not load panther-0.glb; drawing the stand-in.', err);
    return null;
  });
}

async function loadTurtlebot(files: Record<string, string>): Promise<THREE.BufferGeometry[]> {
  const url = modelUrl('turtlebot2.glb', files);
  if (url) {
    try {
      return await loadModelGeometries(url, 'turtlebot2.glb', 1, false);
    } catch (err) {
      console.warn('Could not load turtlebot2.glb; drawing the stand-in.', err);
    }
  } else console.warn('scans/cad/turtlebot2.glb not found; drawing the stand-in.');
  return turtlebot2Standin().solids;
}

/**
 * D2D (edge robotics): the two TurtleBots carry the parcel side by side from the storehouse to the drop
 * point and drive back for the next, exchanging radio data and commands with the edge node (pulses).
 */
function d2dStory(tb: THREE.BufferGeometry[]): Story {
  const { root, pieces, add } = storyKit();
  const fleet = node(root);
  for (const x of D2D.xs) {
    const g = [...tb, ...d2dKit()].map((s) => s.clone().rotateY(-Math.PI / 2).translate(x, 0, 0)); // front +z, towards the drop point
    add(fleet, { solids: g, wires: [] }, { crease: 45 });
  }
  const parcel = add(root, d2dParcel());
  const pulses = [0, 1].map(() => add(root, ball(PULSE), DATA));
  const [z0, z1] = [D2D.A + 0.65, D2D.B - 0.35];
  const zAt = (time: number) => (time < 5 ? z0 + (z1 - z0) * smooth(time / 5) : time < 5.6 ? z1 : z1 - (z1 - z0) * smooth((time - 5.6) / 2.4));

  const update = (t: number) => {
    const time = loopT(t);
    const z = zAt(time);
    fleet.position.z = z;
    if (time < 5) parcel.position.set(0, TB2_TOP, z);
    else parcel.position.set(0, 0, D2D.B);
    // One pulse each way per 0.5 s: radio data up to the edge, commands back down.
    const robotTop = V(0, TB2_TOP + 0.13, z);
    pulses.forEach((p, i) => {
      const f = ((time + i * 0.25) % 0.5) / 0.5;
      const [a, b] = i ? [D2D.edge, robotTop] : [robotTop, D2D.edge];
      p.position.copy(a).lerp(b, f);
      p.visible = f < 0.9;
    });
  };
  return { root, pieces, key: 2.5, update };
}

/**
 * waveSLAM: the robot drives along the glass wall; one radio's signal bounces off the glass into the
 * other (a pulse along the dashed rays), and the stretch of glass it has measured is mapped (solid marks).
 */
function waveStory(tb: THREE.BufferGeometry[]): Story {
  const { root, pieces, add } = storyKit();
  const { tx, rx, glassX, hitY, hitZ, travel } = WAVE;
  const bot = node(root);
  const kit = waveKit();
  add(bot, { solids: [...tb.map((g) => g.clone().rotateY(-Math.PI / 2)), ...kit.solids], wires: kit.wires }, { crease: 45 }); // drives along z, radios face the glass
  const paths = [-hitZ, hitZ].map((z) => [tx, V(glassX, hitY, z), rx]);
  add(bot, lines(paths.flatMap((p) => dashes(p, 0.07, 0.05))), SIGN);
  const pulse = add(bot, ball(PULSE), DATA);
  const cellZ = Array.from({ length: 13 }, (_, i) => -(travel + hitZ) + (i * 2 * (travel + hitZ)) / 12);
  // Map marks just under the bounce points: higher up, the glass wall's top rail hides them from the default view.
  const cells = cellZ.map((z) => add(root, { solids: [bx(0.015, 0.045, 0.11, glassX - 0.01, hitY - 0.06, z)], wires: [] }, TOKEN));
  const zAt = (time: number) => travel * Math.sin((time / STORY_PERIOD) * 2 * Math.PI);
  const [len0] = [lengthOf(paths[0])];

  const update = (t: number) => {
    const time = loopT(t);
    const z = zAt(time);
    bot.position.z = z;
    const k = Math.floor(time / 0.8);
    pulse.position.copy(along(paths[k % 2], ((time % 0.8) / 0.8) * len0));
    // Glass measured so far this run: the robot's span of z, widened by the bounce points.
    const [lo, hi] = time < 2 ? [0, z] : time < 6 ? [z, travel] : [-travel, travel];
    cells.forEach((c, i) => (c.visible = cellZ[i] >= lo - hitZ - 0.06 && cellZ[i] <= hi + hitZ + 0.06));
  };
  return { root, pieces, key: 4.6, update };
}

/**
 * Passive sensing: the access point's Wi-Fi waves spread across the corridor; a person walks through
 * and back; while they're between the AP and the passive station they're detected (a dashed frame),
 * and channel data (pulses) runs from the station's antennas to the laptop.
 */
function passiveStory(): Story {
  const { root, pieces, add } = storyKit();
  const c = PASSIVE.waves;
  const arcs = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0].map((r) => {
    const half = Math.min(0.7, Math.asin(Math.min(1, 1.25 / r)));
    return add(root, lines(dashedArc(c.x, c.y, c.z, r, Math.PI / 2 - half, Math.PI / 2 + half)), SIGN);
  });
  const walker = node(root);
  const poses = [false, true].map((flip) => add(walker, { solids: person(flip), wires: [] }));
  const frame = add(walker, lines([[-0.32, 0], [0.32, 0], [0.32, 1.85], [-0.32, 1.85], [-0.32, 0]].flatMap(([x, y], i, a) =>
    (i ? dashed(V(a[i - 1][0], a[i - 1][1], 0), V(x, y, 0), 0.06, 0.05) : []))), SIGN);
  const csi = add(root, ball(PULSE), DATA);
  const cableLen = lengthOf(PASSIVE.cable);
  const { z, x0, x1 } = PASSIVE.walk;

  const update = (t: number) => {
    const time = loopT(t);
    const out = time < STORY_PERIOD / 2;
    const x = out ? x0 + (x1 - x0) * smooth(time / 4) : x1 - (x1 - x0) * smooth(time / 4 - 1);
    walker.position.set(x, 0, z);
    walker.rotation.y = out ? 0 : Math.PI;
    const step = Math.floor((x - x0) / 0.3) % 2;
    poses.forEach((p, i) => (p.visible = i === step));
    frame.visible = Math.abs(x) < 0.6;
    arcs.forEach((a, i) => (a.visible = ((((time * 2.5 - i) % 6) + 6) % 6) < 1.5));
    const f = (time % 1) / 0.6;
    csi.visible = f < 1;
    csi.position.copy(along(PASSIVE.cable, f * cableLen));
  };
  return { root, pieces, key: 2, update };
}

/** The story for this robot's setup, if it has one (loads the arm's link files or the TurtleBot). */
export async function buildStory(robot: NonNullable<Project['robot']>, files: Record<string, string>): Promise<Story | null> {
  switch (robot.shape) {
    case 'foreco-teleop':
    case 'digital-twin': {
      const links = await loadNiryo(files);
      if (!links) return null;
      return robot.shape === 'foreco-teleop' ? forecoStory(links) : twinStory(links);
    }
    case 'rodeo-station':
      return rodeoStory(await loadPanther(files), await loadChain(VX300S as Chain, files));
    case 'alfred-desk':
      return alfredStory(await loadChain(WX250S as Chain, files));
    case 'puppet-setup':
      return puppetStory(await loadChain(TIAGO_CHAIN as Chain, files));
    case 'once-setup':
      return onceStory();
    case 'd2d-delivery':
      return d2dStory(await loadTurtlebot(files));
    case 'wave-slam':
      return waveStory(await loadTurtlebot(files));
    case 'passive-sensing':
      return passiveStory();
    default:
      return null;
  }
}

/** Draws the story into the robot: the hardware highlights with it; packets, marks and the twin keep their colours. */
export function drawStory(story: Story, style: Style, robot: Robot) {
  const highlight: ReturnType<typeof drawSolids>[] = [];
  for (const p of story.pieces) {
    const d = drawSolids(p.parts.solids, style, true, p.parts.wires, p.crease ?? 30);
    if (p.weight) d.lines.userData.weight = p.weight; // its width is set by main.ts (weighLines)
    if (p.fill !== undefined) (d.faces.material as THREE.MeshBasicMaterial).color.set(p.fill);
    if (p.color !== undefined) {
      d.lines.material.color.set(p.color);
      if (d.hull) {
        const u = (d.hull.material as THREE.ShaderMaterial).uniforms;
        u.color.value.set(p.color);
        if (p.thin) u.width.value *= 0.5;
      }
    } else highlight.push(d);
    p.node.add(d.group);
  }
  robot.extras.add(story.root);
  robot.highlightWith(highlight);
}

/** The story at its key frame as plain parts in the setup's frame (for the icons). */
export function storyKeyFrame(story: Story): ModelParts[] {
  story.update(story.key);
  story.root.updateMatrixWorld(true);
  const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent));
  const p = new THREE.Vector3();
  return story.pieces.filter((x) => shown(x.node)).map(({ node: n, parts, crease }) => {
    const wires: number[] = [];
    for (let i = 0; i < parts.wires.length; i += 3) wires.push(...p.fromArray(parts.wires, i).applyMatrix4(n.matrixWorld).toArray());
    return { solids: parts.solids.map((g) => g.clone().applyMatrix4(n.matrixWorld)), wires, crease };
  });
}
