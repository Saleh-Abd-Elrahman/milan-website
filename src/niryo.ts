import * as THREE from 'three';

// Niryo One (v2) as a jointed arm, so the digital-twin and FoReCo setups can move it. The links are
// the official meshes (scans/cad/niryo/, one file per link, each in its own URDF frame, Z-up); the
// joint origins below are copied from niryo_one_description's v2 URDF (see CREDITS.md).

export const NIRYO_LINKS = ['base_link', 'shoulder_link', 'arm_link', 'elbow_link', 'forearm_link', 'wrist_link', 'hand_link'].map((l) => `${l}.glb`);

// Each joint: origin translation and rotation (row-major 3 × 3) from parent link to child link; all
// joints turn about their own z axis.
const JOINTS: { xyz: [number, number, number]; r: number[] }[] = [
  { xyz: [0, 0, 0.103], r: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
  { xyz: [0, 0, 0.08], r: [0, -1, 0, 0, 0, -1, 1, 0, 0] },
  { xyz: [0.21, 0, 0], r: [0, 1, 0, -1, 0, 0, 0, 0, 1] },
  { xyz: [0.0415, 0.03, 0], r: [0, 0, 1, 0, 1, 0, -1, 0, 0] },
  { xyz: [0, 0, 0.18], r: [0, 0, -1, 0, 1, 0, 1, 0, 0] },
  { xyz: [0.0164, -0.0055, 0], r: [0, 0, 1, 0, 1, 0, -1, 0, 0] },
];
const ORIGINS = JOINTS.map(({ xyz, r }) => new THREE.Matrix4().set(r[0], r[1], r[2], xyz[0], r[3], r[4], r[5], xyz[1], r[6], r[7], r[8], xyz[2], 0, 0, 0, 1));
const Z_UP_TO_Y_UP = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

/** Each link's transform for joint angles q (6 values, radians): Y-up, metres, base on y = 0, reach +x. */
export function niryoPose(q: number[]): THREE.Matrix4[] {
  const out = [Z_UP_TO_Y_UP.clone()];
  let m = Z_UP_TO_Y_UP.clone();
  const turn = new THREE.Matrix4();
  ORIGINS.forEach((o, i) => {
    m = m.clone().multiply(o).multiply(turn.makeRotationZ(q[i] ?? 0));
    out.push(m);
  });
  return out;
}

/** The gripper's fingertip centre in the hand's frame: 75 mm out along the hand's z axis. */
export const NIRYO_TIP = new THREE.Vector3(0, 0, 0.075);

/** Niryo gripper (not in the official arm files), in the hand's frame: palm and two fingers along +z. */
export function niryoGripper(): THREE.BufferGeometry[] {
  return [
    new THREE.BoxGeometry(0.03, 0.06, 0.03).translate(0, 0, 0.025),
    new THREE.BoxGeometry(0.012, 0.01, 0.04).translate(0, 0.018, 0.058),
    new THREE.BoxGeometry(0.012, 0.01, 0.04).translate(0, -0.018, 0.058),
  ];
}

// Pick-and-place: the gripper points straight down 0.24 m out from the base, at fingertip heights of
// 30 mm ("down") and 130 mm ("up") above the base (found by searching the URDF's kinematics).
const DOWN = [-0.82, -0.47, 0, -0.26];
const UP = [-0.42, -0.49, 0, -0.66];
const smooth = (x: number) => x * x * (3 - 2 * x);

/**
 * Joint angles at phase u (0 to 1) of one pick and place: down to pick at azimuth `a`, up, swing to
 * `b`, down to place, up. It ends where the next one (from `b`) starts, so two chain into a loop.
 * `grip` is 1 while holding the part.
 */
export function pickAndPlace(u: number, a: number, b: number): { q: number[]; grip: number } {
  // [time, azimuth, height 0 = down .. 1 = up]
  const keys: [number, number, number][] = [
    [0, a, 1],
    [0.15, a, 0],
    [0.27, a, 0],
    [0.42, a, 1],
    [0.62, b, 1],
    [0.77, b, 0],
    [0.89, b, 0],
    [1, b, 1],
  ];
  const t = Math.min(1, Math.max(0, u));
  let k = 0;
  while (k < keys.length - 2 && t > keys[k + 1][0]) k++;
  const [t0, az0, h0] = keys[k];
  const [t1, az1, h1] = keys[k + 1];
  const s = smooth((t - t0) / (t1 - t0));
  const az = az0 + (az1 - az0) * s;
  const h = h0 + (h1 - h0) * s;
  const [j2, j3, j4, j5] = DOWN.map((d, i) => d + (UP[i] - d) * h);
  return { q: [az, j2, j3, j4, j5, 0], grip: t > 0.21 && t < 0.83 ? 1 : 0 };
}

/** Fingertip position (arm frame) for joint angles q. */
export function niryoTip(q: number[]): THREE.Vector3 {
  return NIRYO_TIP.clone().applyMatrix4(niryoPose(q)[6]);
}
