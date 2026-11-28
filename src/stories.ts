import * as THREE from 'three';
import { drawSolids, type Style } from './room';
import { FORECO, TWIN, dashed, type ModelParts } from './models';
import { NIRYO_LINKS, niryoGripper, niryoPose, niryoTip, pickAndPlace } from './niryo';
import { loadModelGeometries, type Robot } from './robots';
import { modelUrl, type Project } from './ui';

// Short looping stories for setups whose meaning is in what happens, not in the hardware alone:
// FoReCo (lost remote-control commands, forecast and filled in) and the digital twin (the arm mirrored
// over 5G). Line-drawing style; the highlight blue only for what FoReCo forecasts and for the twin.
// With reduced motion, and in the icons, each story holds its key frame.

export const STORY_PERIOD = 8; // seconds per loop
/** Setups with a story: selecting one eases the camera in on it (src/main.ts). */
export const STORY_SHAPES = new Set(['foreco-teleop', 'digital-twin']);
const BLUE = 0x1769d1; // the site's highlight blue (--blue)
const INK = 0x2a2c30;
const PAPER = 0xffffff;
const TRACE = 0x8f949b; // faint grey: the route the gripper has followed

/**
 * Geometry drawn in `node`'s frame. `color` fixes its line colour (not highlighted with the robot);
 * `fill` fills its faces; `thin` halves its silhouette so a small drawing doesn't fill in.
 */
type Piece = { node: THREE.Object3D; parts: ModelParts; color?: number; fill?: number; crease?: number; thin?: boolean };
export type Story = { root: THREE.Group; pieces: Piece[]; key: number; update(t: number): void };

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

/** The story for this robot's setup, if it has one (loads the arm's link files). */
export async function buildStory(robot: NonNullable<Project['robot']>, files: Record<string, string>): Promise<Story | null> {
  if (robot.shape !== 'foreco-teleop' && robot.shape !== 'digital-twin') return null;
  const links = await loadNiryo(files);
  if (!links) return null;
  return robot.shape === 'foreco-teleop' ? forecoStory(links) : twinStory(links);
}

/** Draws the story into the robot: the hardware highlights with it; packets, marks and the twin keep their colours. */
export function drawStory(story: Story, style: Style, robot: Robot) {
  const highlight: ReturnType<typeof drawSolids>[] = [];
  for (const p of story.pieces) {
    const d = drawSolids(p.parts.solids, style, true, p.parts.wires, p.crease ?? 30);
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
