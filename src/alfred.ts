import * as THREE from 'three';
import CHAIN from '../scans/cad/alfred/wx250s.json';

/**
 * ALFRED / AIfred (arXiv 2609.38737, github.com/IERoboticsAILab/AIfred): layout, the WidowX 250s arm's
 * IK and the story's timeline, in the desk's frame (front +z, metres). Pure: src/stories.ts draws it and
 * src/alfred.test.ts checks it.
 *
 * What the system does (paper, code, tutorial video): the student lifts the tracked dome to pick a mode;
 * slides it and the arm follows, carrying the projection; writes on paper; points at it, and the webcam
 * on the monitor captures the page; a "Thinking" card shows while Gemini makes the help; the projector
 * puts hint pages beside the paper; rotating the dome turns the page; the student writes the answer.
 */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const at = (i: number) => {
  const m = (CHAIN[i] as unknown as { origin: number[] }).origin;
  return [m[3], m[7], m[11]];
};

// --- Arm geometry, from the official URDF (wx250s, Interbotix) -------------------------------------
const SH_Z = at(1)[2] + at(2)[2]; // shoulder pivot above base_link
const [UX, UZ] = [at(3)[0], at(3)[2]]; // shoulder -> elbow at zero (upper arm with its offset)
const FORE = at(4)[0] + at(5)[0]; // elbow -> wrist_angle joint
const TO_ROT = at(6)[0]; // wrist_angle -> gripper_link
const TO_EE = TO_ROT + 0.043 + 0.023 + 0.027575; // -> ee_gripper (ee_arm, ee_bar, ee_gripper joints)
/** The code's projecting pose (R2_move_robot.py): ee_gripper 0.30 m up, pitched 1.5 rad down. */
export const PITCH = 1.5;
const EE_Z = 0.3;
/** Joint limits [lower, upper] for waist, shoulder, elbow, wrist_angle (URDF). */
export const LIMITS = { waist: [-Math.PI, Math.PI], shoulder: [-1.885, 1.99], elbow: [-2.147, 1.606], wrist: [-1.745, 2.147] };

// --- Desk layout -------------------------------------------------------------------------------------
export const TOP = 0.74;
const PLATE = 0.012; // the printed base plate the arm stands on
/** base_link origin: on the plate, clamped to the desk's back edge at the user's left. */
export const BASE = V(-0.42, TOP + PLATE, -0.27);
/** The student's sheet: A3 landscape (0.42 × 0.297), in front of the user. */
export const PAPER = { c: V(0.08, TOP + 0.002, 0.12), hw: 0.21, hd: 0.1485 };
/** Monitor (centre of its foot) and the webcam clipped to its top edge, looking down at the paper. */
export const MONITOR = V(0.35, TOP, -0.3);
export const WEBCAM = V(0.35, TOP + 0.52, -0.29);
/** The projected panel (16:9, cast from the Chromecast): width across the arm's heading, depth along it. */
export const PROJ = { w: 0.32, d: 0.18 };
/** Projector on the gripper's top side (gripper_link frame: +x along the tool): Kodak Ultra Mini 75. */
export const PROJECTOR = { c: V(0.04, 0, 0.065), size: V(0.075, 0.075, 0.022), lens: V(0.0825, 0, 0.065) };
/** The projection lands this far (forward, left) from the dome, as the code's (0.22, 0.08) offset. */
const DOME_OFFSET = { fwd: 0.22, left: 0.08 };
export const DOME_R = 0.04;
export const DOME_A = V(-0.5, TOP, 0.2); // where the loop starts (arm control)
export const DOME_B = V(-0.24, TOP, 0.2); // beside the paper (homework)

// Planar (r forward, z up) helpers in the arm's vertical plane.
const xg = [Math.cos(PITCH), -Math.sin(PITCH)];
const zg = [Math.sin(PITCH), Math.cos(PITCH)];
const W_Z = EE_Z - TO_EE * xg[1];
const LENS = [(TO_ROT + PROJECTOR.lens.x) * xg[0] + PROJECTOR.lens.z * zg[0], (TO_ROT + PROJECTOR.lens.x) * xg[1] + PROJECTOR.lens.z * zg[1]]; // from W
const DESK_Z = -PLATE; // desk top in base_link
const THROW = (W_Z + LENS[1] - DESK_Z) / Math.sin(PITCH);
/** Horizontal distance from the wrist joint to where the lens's axis meets the desk. */
const HIT_FROM_W = LENS[0] + THROW * Math.cos(PITCH);
/** The lens in the projection's frame (x across, y up, z along the heading; origin the panel's centre). */
export const LENS_IN_PROJ = V(0, W_Z + LENS[1] - DESK_Z, -THROW * Math.cos(PITCH));

/** Joint values [waist, shoulder, elbow, forearm_roll, wrist_angle, wrist_rotate] that centre the projection on (x, z). */
export function aimAt(x: number, z: number): number[] {
  const dx = x - BASE.x;
  const dz = z - BASE.z;
  const waist = Math.atan2(-dz, dx); // URDF y is the scene's -z
  const wr = Math.hypot(dx, dz) - HIT_FROM_W;
  const Dr = wr;
  const Dz = W_Z - SH_Z;
  const a = Math.hypot(UX, UZ);
  const d = Math.min(Math.hypot(Dr, Dz), a + FORE - 1e-4);
  const gamma = Math.atan2(Dz, Dr);
  const a1 = gamma + Math.acos(THREE.MathUtils.clamp((a * a + d * d - FORE * FORE) / (2 * a * d), -1, 1)); // elbow up
  const shoulder = Math.atan2(UZ, UX) - a1;
  const a2 = Math.atan2(Dz - a * Math.sin(a1), Dr - a * Math.cos(a1));
  const elbow = -a2 - shoulder;
  return [waist, shoulder, elbow, 0, PITCH - shoulder - elbow, 0];
}

/** Where the projection lands for a dome at (x, z): behind it and to the right, as seen from the arm's heading. */
export function projFor(dome: THREE.Vector3): THREE.Vector3 {
  const h = Math.atan2(dome.x - BASE.x, dome.z - BASE.z); // heading of the dome from the base (0: +z)
  const f = V(Math.sin(h), 0, Math.cos(h));
  const left = V(f.z, 0, -f.x);
  return dome.clone().addScaledVector(f, -DOME_OFFSET.fwd).addScaledVector(left, -DOME_OFFSET.left).setY(TOP);
}

// --- The student's writing: zigzag rows on the paper (question first, then the answer) ----------------
const ROWS = [[0.0, 0.3], [0.035, 0.22], [0.07, 0.27], [0.14, 0.24], [0.175, 0.17]].map(([dz, len]) => ({ z: PAPER.c.z - PAPER.hd + 0.03 + dz, len }));
const ZIG = 15;
export const rowPoints = (i: number) => {
  const { z, len } = ROWS[i];
  const x0 = PAPER.c.x - PAPER.hw + 0.05;
  return Array.from({ length: ZIG }, (_, k) => V(x0 + (len * k) / (ZIG - 1), PAPER.c.y + 0.001, z + (k % 2 ? 0.008 : -0.008)));
};
export const ROW_COUNT = ROWS.length;

// --- Timeline ------------------------------------------------------------------------------------------
export const ALFRED_PERIOD = 16;
export const ALFRED_KEY = 13.2; // reduced motion: hint page 2 projected, the answer being written
const LAG = 0.35; // the arm follows the dome a moment later (10 Hz control, 1.8 s moves)
export type Card = 'mode' | 'think' | 'page1' | 'page2';
export type AlfredState = {
  dome: THREE.Vector3;
  domeSpin: number;
  proj: THREE.Vector3; // centre of the projected panel
  heading: number; // its rotation about y (0: depth along +z)
  q: number[];
  card: Card;
  hand: THREE.Vector3; // fingertip / pen tip
  pen: boolean;
  written: number[]; // per row, how many zig points are drawn (0..ZIG)
  scan: number; // the webcam's capture sweep, 0..1, or -1
  pulses: number[]; // data on its way webcam -> projector, 0..1 each
};

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};
const lerpV = (a: THREE.Vector3, b: THREE.Vector3, f: number) => a.clone().lerp(b, f);
const LIFT = 0.07;
const domeTop = (d: THREE.Vector3) => d.clone().add(V(0, DOME_R + 0.005, 0.01));

function domeAt(t: number): { p: THREE.Vector3; spin: number } {
  const p = t < 1.3 ? DOME_A.clone() : t < 3.3 ? lerpV(DOME_A, DOME_B, smooth((t - 1.3) / 2)) : t < 14.7 ? DOME_B.clone() : lerpV(DOME_B, DOME_A, smooth((t - 14.7) / 0.9));
  if (t > 0.4 && t < 1.3) p.y += LIFT * Math.sin((Math.PI * (t - 0.4)) / 0.9); // lifted: next mode
  return { p, spin: Math.PI * smooth((t - 11.2) / 0.7) };
}

/** Pen moves: writing rows [first, last] from `t0`, `dur` per row, `hop` between rows. */
function writing(t: number, t0: number, rows: number[], dur: number, hop: number): THREE.Vector3 | null {
  let s = t0;
  for (const i of rows) {
    const pts = rowPoints(i);
    if (t < s + dur) {
      const f = Math.max(0, (t - s) / dur) * (ZIG - 1);
      const k = Math.min(ZIG - 2, Math.floor(f));
      return lerpV(pts[k], pts[k + 1], f - k);
    }
    s += dur;
    if (t < s + hop && i !== rows[rows.length - 1]) {
      const next = rowPoints(i + 1)[0];
      return lerpV(pts[ZIG - 1], next, smooth((t - s) / hop)).add(V(0, 0.02 * Math.sin((Math.PI * (t - s)) / hop), 0));
    }
    s += hop;
  }
  return null;
}
const rowsDone = (t: number, t0: number, rows: number[], dur: number, hop: number, out: number[]) => {
  rows.forEach((i, j) => {
    out[i] = Math.round(THREE.MathUtils.clamp((t - (t0 + j * (dur + hop))) / dur, 0, 1) * ZIG);
  });
};

const Q_ROWS = [0, 1, 2];
const A_ROWS = [3, 4];
const [Q_T0, Q_DUR, Q_HOP] = [3.8, 0.75, 0.1];
const [A_T0, A_DUR, A_HOP] = [12.3, 0.9, 0.2];
const POINT = V(PAPER.c.x - 0.02, PAPER.c.y + 0.05, ROWS[1].z + 0.02); // the finger above the writing
const REST = V(0.2, TOP + 0.04, 0.33); // hand back at the desk's front edge

/** A hop from a to b over `dur` from `t0`, with a small arc. */
const hop = (t: number, t0: number, dur: number, a: THREE.Vector3, b: THREE.Vector3) => {
  const f = (t - t0) / dur;
  return lerpV(a, b, smooth(f)).add(V(0, 0.04 * Math.sin(Math.PI * THREE.MathUtils.clamp(f, 0, 1)), 0));
};

export function alfredState(time: number): AlfredState {
  const t = ((time % ALFRED_PERIOD) + ALFRED_PERIOD) % ALFRED_PERIOD;
  const d = domeAt(t);
  const lagged = domeAt((t - LAG + ALFRED_PERIOD) % ALFRED_PERIOD).p; // (the dome is back at A by 15.6 s)
  const proj = projFor(lagged);
  const heading = Math.atan2(proj.x - BASE.x, proj.z - BASE.z);
  const q = aimAt(proj.x, proj.z);

  const card: Card = t < 7.7 ? 'mode' : t < 9.2 ? 'think' : t < 11.55 ? 'page1' : 'page2';
  const qEnd = Q_T0 + Q_ROWS.length * (Q_DUR + Q_HOP) - Q_HOP;
  const aEnd = A_T0 + A_ROWS.length * (A_DUR + A_HOP) - A_HOP;
  const firstQ = rowPoints(0)[0];
  const firstA = rowPoints(3)[0];
  const lastQ = rowPoints(2)[ZIG - 1];
  const lastA = rowPoints(4)[ZIG - 1];
  let hand: THREE.Vector3;
  let pen = false;
  if (t < 3.3) hand = domeTop(d.p);
  else if (t < Q_T0) hand = hop(t, 3.3, Q_T0 - 3.3, domeTop(DOME_B), firstQ);
  else if (t < qEnd) {
    hand = writing(t, Q_T0, Q_ROWS, Q_DUR, Q_HOP) ?? lastQ;
    pen = true;
  } else if (t < 6.7) hand = hop(t, qEnd, 6.7 - qEnd, lastQ, POINT);
  else if (t < 7.9) hand = POINT.clone();
  else if (t < 8.4) hand = hop(t, 7.9, 0.5, POINT, REST);
  else if (t < 10.5) hand = REST.clone();
  else if (t < 11.2) hand = hop(t, 10.5, 0.7, REST, domeTop(DOME_B));
  else if (t < 11.9) hand = domeTop(DOME_B);
  else if (t < A_T0) hand = hop(t, 11.9, A_T0 - 11.9, domeTop(DOME_B), firstA);
  else if (t < aEnd) {
    hand = writing(t, A_T0, A_ROWS, A_DUR, A_HOP) ?? lastA;
    pen = true;
  } else if (t < 14.7) hand = hop(t, aEnd, 14.7 - aEnd, lastA, domeTop(DOME_B));
  else hand = domeTop(d.p);

  const written = Array(ROW_COUNT).fill(0);
  rowsDone(t, Q_T0, Q_ROWS, Q_DUR, Q_HOP, written);
  rowsDone(t, A_T0, A_ROWS, A_DUR, A_HOP, written);
  const scan = t >= 6.8 && t < 7.7 ? (t - 6.8) / 0.9 : -1;
  const pulses = [7.8, 8.3].map((s) => (t >= s && t < s + 0.8 ? (t - s) / 0.8 : -1)).filter((f) => f >= 0);
  return { dome: d.p, domeSpin: d.spin, proj, heading, q, card, hand, pen, written, scan, pulses };
}
