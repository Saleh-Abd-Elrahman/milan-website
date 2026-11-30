import * as THREE from 'three';

/**
 * ONCE's microwave loop, as pure geometry and timing (drawn by src/stories.ts, checked by once.test.ts).
 * Frame: the setup's own, desk top at y = T, front +z. The Kinova-style arm is posed by analytic IK:
 * base yaw, shoulder and elbow pitch (elbow up) put the wrist; a spherical wrist points the hand along
 * `d` and rolls it. Free moves interpolate the joints; grasped moves (door arc, straight in and out)
 * follow the path and solve IK every frame.
 */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const T = 0.74; // desk top

// Arm (Kinova Gen3-like sizes): base on a plate at B, shoulder H0 up, links L1, L2, wrist to fingertips L3.
export const B = V(-0.1, T, 0.2);
export const H0 = T + 0.28;
export const [L1, L2, L3] = [0.42, 0.4, 0.15];

// Microwave, door hinged on the right so it swings away from the arm; control panel (dial) on the left.
export const MW = { x0: 0.08, x1: 0.58, z0: -0.35, z1: 0.01, h: 0.28, panel: 0.24 };
export const CAVITY = { x0: 0.24, x1: 0.55, y0: T + 0.03, y1: T + 0.25, z0: -0.32, z1: MW.z1 };
export const HINGE = V(MW.x1, T + 0.005, MW.z1);
export const DOOR = { w: 0.34, h: 0.27, t: 0.025, open: THREE.MathUtils.degToRad(85) };
export const HANDLE_GRIP = V(-0.31, 0.135, 0.08); // grasp point on the handle bar, in the door's frame
export const DIAL = V(0.2, T + 0.19, MW.z1); // timer dial on the panel face
export const DIAL_TURN = 2.1; // radians wound on

// Tray (round tray, handled holder, food container): rests on the table or in the cavity; gripped at G.
export const TRAY_HOME = V(-0.4, T, 0.15);
export const TRAY_IN = V(0.395, CAVITY.y0, -0.155);
export const TRAY_R = 0.11;
const G = V(0, 0.045, 0.075); // grip point from the tray's centre (the holder's front), hand along -z
const LIFT = 0.04;
const PACE = 0.72; // scales every move (not the 5 s of cooking): the loop runs about 18 s

export type Pose = { tip: THREE.Vector3; d: THREE.Vector3; roll: number };
/** Joint values: base yaw, shoulder and forearm angle (from horizontal), hand azimuth and elevation, roll. */
export type Q = number[];

const rotY = (p: THREE.Vector3, a: number) => V(p.x * Math.cos(a) + p.z * Math.sin(a), p.y, -p.x * Math.sin(a) + p.z * Math.cos(a));

export function ik({ tip, d, roll }: Pose): Q {
  const w = tip.clone().addScaledVector(d, -L3);
  const yaw = Math.atan2(w.z - B.z, w.x - B.x);
  const r = Math.hypot(w.x - B.x, w.z - B.z);
  const h = w.y - H0;
  const D = Math.min(Math.hypot(r, h), L1 + L2 - 1e-6);
  const a1 = Math.atan2(h, r) + Math.acos(THREE.MathUtils.clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1));
  const a2 = Math.atan2(h - L1 * Math.sin(a1), r - L1 * Math.cos(a1));
  return [yaw, a1, a2, Math.atan2(d.z, d.x), Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)), roll];
}

export function fk([yaw, a1, a2, az, el, roll]: Q) {
  const u = V(Math.cos(yaw), 0, Math.sin(yaw));
  const shoulder = V(B.x, H0, B.z);
  const elbow = shoulder.clone().addScaledVector(u, L1 * Math.cos(a1)).setY(H0 + L1 * Math.sin(a1));
  const wrist = elbow.clone().addScaledVector(u, L2 * Math.cos(a2)).setY(elbow.y + L2 * Math.sin(a2));
  const d = V(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
  return { yaw, a1, a2, roll, shoulder, elbow, wrist, d, tip: wrist.clone().addScaledVector(d, L3) };
}

const smooth = (x: number) => x * x * (3 - 2 * x);
/** Joint mix; the yaw and azimuth go the short way round. */
const mixQ = (a: Q, b: Q, f: number) =>
  a.map((x, i) => {
    let dx = b[i] - x;
    if (i === 0 || i === 3) dx = Math.atan2(Math.sin(dx), Math.cos(dx));
    return x + dx * f;
  });
const pose = (tip: THREE.Vector3, d: THREE.Vector3, roll = 0): Pose => ({ tip, d, roll });
const back = (p: Pose, by: number): Pose => pose(p.tip.clone().addScaledVector(p.d, -by), p.d, p.roll);

/** Hand on the door handle at door angle a: fingers towards the hinge, rolled to pinch the upright bar. */
const GRIP = rotY(V(1, 0, 0), THREE.MathUtils.degToRad(10)); // towards the hinge, angled in
const onHandle = (a: number) => pose(HINGE.clone().add(rotY(HANDLE_GRIP, a)), rotY(GRIP, a), Math.PI / 2);
const IN = V(0, 0, -1);
const onTray = (c: THREE.Vector3) => pose(c.clone().add(G), IN);
const onDial = (turn: number) => pose(DIAL.clone().setZ(DIAL.z + 0.035), IN, Math.PI / 2 + turn);

export type OnceState = { q: Q; door: number; dial: number; tray: THREE.Vector3; spin: number; cooking: boolean };
/** What the arm doesn't drive within a segment: door angle, dial, turntable turn, tray (null while held). */
type Scene = { door: number; dial: number; spin: number; tray: THREE.Vector3 | null; cooking?: boolean };
type Seg = { dur: number; at(s: number): OnceState };

const state = (q: Q, sc: Scene): OnceState => ({
  q, door: sc.door, dial: sc.dial, spin: sc.spin, cooking: sc.cooking ?? false,
  tray: sc.tray?.clone() ?? fk(q).tip.sub(G),
});

/** The loop: open the door, tray in, close, set the timer, 5 s cooking, open, tray out to the table, close. */
function timeline() {
  const segs: Seg[] = [];
  let q: Q = [];
  let sc: Scene = { door: 0, dial: 0, spin: 0, tray: TRAY_HOME.clone() };
  const add = (dur: number, at: (s: number, now: Scene) => OnceState, paced = true) => {
    const now = { ...sc };
    segs.push({ dur: paced ? dur * PACE : dur, at: (s) => at(s, now) });
  };
  /** Free move: joints interpolated. */
  const joint = (dur: number, to: Pose) => {
    const [a, b] = [q, ik(to)];
    add(dur, (s, now) => state(mixQ(a, b, smooth(s)), now));
    q = b;
  };
  /** Straight move (approach, lift, insert): the hand follows the line, IK each frame. */
  const line = (dur: number, to: Pose) => {
    const a = fk(q);
    add(dur, (s, now) => {
      const k = smooth(s);
      return state(ik(pose(a.tip.clone().lerp(to.tip, k), a.d.clone().lerp(to.d, k).normalize(), a.roll + (to.roll - a.roll) * k)), now);
    });
    q = ik(to);
  };
  /** The hand swings the door on its hinge. */
  const swing = (dur: number, from: number, to: number) => {
    const at = (s: number) => from + (to - from) * smooth(s);
    add(dur, (s, now) => state(ik(onHandle(at(s))), { ...now, door: at(s) }));
    sc.door = to;
    q = ik(onHandle(to));
  };
  // By the shut door's handle, backed off and out from the panel face: where the loop starts and ends.
  const ready = (() => {
    const p = back(onHandle(0), 0.06);
    return pose(p.tip.setZ(p.tip.z + 0.08), p.d, p.roll);
  })();
  const openDoor = (from = true) => {
    if (from) joint(0.8, ready);
    line(0.3, onHandle(0));
    swing(1.1, 0, DOOR.open);
    line(0.25, back(onHandle(DOOR.open), 0.06));
  };
  const closeDoor = () => {
    joint(0.7, back(onHandle(DOOR.open), 0.06));
    line(0.25, onHandle(DOOR.open));
    swing(1.0, DOOR.open, 0);
    line(0.3, ready);
  };
  const up = <P extends THREE.Vector3 | Pose>(p: P, h: number): P =>
    (p instanceof THREE.Vector3 ? p.clone().setY(p.y + h) : { ...p, tip: (p as Pose).tip.clone().setY((p as Pose).tip.y + h) }) as P;
  const lifted = (c: THREE.Vector3) => up(c, LIFT);
  q = ik(ready);
  const OUT = 0.3; // how far the hand backs out of the cavity
  const front = lifted(TRAY_IN).setZ(CAVITY.z1 + TRAY_R + 0.13);
  const elapsed = () => segs.reduce((t, s) => t + s.dur, 0);

  // 1. Open the door (the loop starts with the hand by the handle).
  openDoor(false);
  // 2. Tray from the table into the microwave. Moves near the table come down from above; the hand
  // backs well out of the cavity before swinging past the open door.
  joint(0.6, onTray(front)); // via the front of the cavity, not out over the desk's edge
  joint(0.7, up(back(onTray(TRAY_HOME), 0.06), 0.08));
  line(0.35, onTray(TRAY_HOME));
  sc.tray = null;
  line(0.3, onTray(up(TRAY_HOME, 0.1)));
  joint(1.0, onTray(front));
  const insertAt = elapsed() + 0.5 * PACE;
  line(1.0, onTray(lifted(TRAY_IN)));
  line(0.25, onTray(TRAY_IN));
  sc.tray = TRAY_IN.clone();
  line(0.5, back(onTray(TRAY_IN), OUT));
  // 3. Close the door, then wind the timer dial (the wrist rolls, the dial turns with it).
  closeDoor();
  joint(0.5, back(onDial(0), 0.05));
  line(0.2, onDial(0));
  {
    const a = q;
    add(0.5, (s, now) => state([...a.slice(0, 5), a[5] + DIAL_TURN * smooth(s)], { ...now, dial: DIAL_TURN * smooth(s) }));
    q = ik(onDial(DIAL_TURN));
    sc.dial = DIAL_TURN;
  }
  line(0.2, back(onDial(DIAL_TURN), 0.05));
  // 4. Cook for 5 s (light on, turntable turning, dial winding back) while the arm waits up out of the
  // way, so the dial and the window stay in view.
  {
    const [a, b] = [q, ik(pose(up(TRAY_HOME, 0.3).add(G), V(0, -1, 0)))];
    add(5, (s, now) => state(mixQ(a, b, smooth(Math.min(1, s / 0.25))), { ...now, dial: DIAL_TURN * (1 - s), spin: s * 1.2 * Math.PI, cooking: true }), false);
    q = b;
    sc = { ...sc, dial: 0, spin: 1.2 * Math.PI };
  }
  // Open, take the tray out and put it back on the table, close.
  openDoor();
  joint(0.7, back(onTray(TRAY_IN), OUT));
  line(0.5, onTray(TRAY_IN));
  sc.tray = null;
  line(0.2, onTray(lifted(TRAY_IN)));
  line(0.9, onTray(front));
  joint(1.0, onTray(up(TRAY_HOME, 0.14)));
  line(0.45, onTray(TRAY_HOME));
  sc = { ...sc, tray: TRAY_HOME.clone(), spin: 0 }; // ponytail: the round tray's turn resets as it's let go (unseen)
  line(0.35, up(back(onTray(TRAY_HOME), 0.06), 0.1));
  joint(0.6, onTray(front)); // via the front of the cavity, not out over the desk's edge
  closeDoor(); // ends where the loop starts: by the shut door's handle
  return { segs, insertAt };
}

const { segs, insertAt } = timeline();
export const ONCE_PERIOD = segs.reduce((t, s) => t + s.dur, 0);
/** Reduced motion / icon key frame: the tray halfway into the microwave. */
export const ONCE_KEY = insertAt;

export function onceState(t: number): OnceState {
  let time = ((t % ONCE_PERIOD) + ONCE_PERIOD) % ONCE_PERIOD;
  for (const s of segs) {
    if (time < s.dur) return s.at(time / s.dur);
    time -= s.dur;
  }
  return segs[segs.length - 1].at(1);
}
