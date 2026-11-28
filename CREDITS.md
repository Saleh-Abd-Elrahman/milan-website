# Credits

Third-party models and data used on the site, with their licenses. Code-built models are listed at the end.

## TIAGo (PUPPET): `scans/cad/tiago/`

Robot model derived from PAL Robotics' official TIAGo description packages:

- tiago_robot/tiago_description: https://github.com/pal-robotics/tiago_robot (734095c)
- pmb2_robot/pmb2_description: https://github.com/pal-robotics/pmb2_robot (e658413)
- pal_gripper/pal_gripper_description: https://github.com/pal-robotics/pal_gripper (b6352e3)
- pal_urdf_utils: https://github.com/pal-robotics/pal_urdf_utils (f587100)

Copyright (c) PAL Robotics S.L. Licensed under the Apache License, Version 2.0; a copy is in
[LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt).

Modifications: assembled from the URDF (PAL parallel gripper, fingers open, head level), split into
nine rigid bodies (base, torso lift, arm links 1-7 with the gripper on the last) each in its own link
frame, with the joint chain in `tiago.json` so the story can pose the torso and arm; loose parts under
2 cm removed, converted to glTF, materials removed, simplified with meshoptimizer. Reproduce: run
`scripts/cad/tiago.py SRC raw.glb` (it writes `SRC/tiago.urdf`), then

```
python scripts/cad/links.py SRC/tiago.urdf tiago_description=...,pmb2_description=...,pal_gripper_description=...,pal_urdf_utils=... OUT tiago \
  torso_lift_joint,arm_1_joint,arm_2_joint,arm_3_joint,arm_4_joint,arm_5_joint,arm_6_joint,arm_7_joint \
  gripper_left_finger_joint=0.044,gripper_right_finger_joint=0.044
node scripts/cad/simplify.mjs OUT/tiago-<i>.glb scans/cad/tiago/tiago-<i>.glb 0.3 0.002   # base (0): 0.12
```

## RODEO: `scans/cad/rodeo/`

Husarion Panther 2 base (WH02 mecanum wheels) with a Trossen ViperX 300S arm and gripper, the hardware
named in the RODEO pre-print (arXiv 2603.06058).

- Base: husarion/panther_ros, package `husarion_ugv_description`, commit 559e784b,
  https://github.com/husarion/panther_ros. Copyright Husarion. Apache License 2.0
  ([LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt)).
- Arm: Interbotix/interbotix_ros_manipulators, package `interbotix_xsarm_descriptions`, commit
  0bb2b0e6, https://github.com/Interbotix/interbotix_ros_manipulators. Copyright (c) 2023, Trossen
  Robotics. BSD 3-Clause ([LICENSES/BSD-3-Clause-Trossen-Robotics.txt](LICENSES/BSD-3-Clause-Trossen-Robotics.txt)).

Modifications: the base as one mesh (`panther-0.glb`, wheels included) and the arm split into seven
rigid bodies with its joint chain (`vx300s.json`, gripper fingers open), so the story can drive the base
and pose the arm; loose parts under 2 cm removed, converted to glTF, materials removed, simplified with
meshoptimizer (`scripts/cad/links.py`, `scripts/cad/simplify.mjs`; xacro mappings for the base:
`use_sim:=false wheel_type:=WH02`). The arm is mounted on the deck 0.2 m forward of centre (in
`src/stories.ts`). The lab's own black top frame and E-stop are not in the official model.

```
python scripts/cad/links.py panther.urdf husarion_ugv_description=... OUT panther none
python scripts/cad/links.py vx300s.urdf interbotix_xsarm_descriptions=... OUT vx300s \
  waist,shoulder,elbow,forearm_roll,wrist_angle,wrist_rotate left_finger=0.037,right_finger=-0.037
```

## ALFRED arm: `scans/cad/alfred-arm.glb`

Trossen WidowX 250 6DOF (`wx250s`), named in the AIfred README. Same source, commit and BSD 3-Clause
license as the ViperX above. Posed with the tool 0.40 m up and 0.28 m out, pointing down (shoulder 0.05,
elbow -0.9, wrist_angle 2.1 rad), then processed as above:

```
python scripts/cad/assemble_urdf.py raw.glb "${URDF}:interbotix_xsarm_descriptions=${PKG}:shoulder=0.05,elbow=-0.9,wrist_angle=2.1,left_finger=0.03,right_finger=-0.03:0,0,0"
node scripts/cad/simplify.mjs raw.glb scans/cad/alfred-arm.glb
```

(In zsh, write `${PKG}` with braces: `$PKG:shoulder` is read as a `:s` substitution.) The desk, monitor
and the Kodak mini projector at the arm's tool are code-built (`src/models.ts`).

## TurtleBot 2 (D2D, waveSLAM): `scans/cad/turtlebot2.glb`

Kobuki base with the TurtleBot 2 "hexagons" plate stack (no camera), named in the D2D paper (Sec. 4.1)
and the waveSLAM paper (Sec. IV, Fig. 3).

- Base: yujinrobot/kobuki, package `kobuki_description`, commit 4f7f1bee,
  https://github.com/yujinrobot/kobuki. Copyright (c) 2012 Yujin Robot and contributors. BSD License
  ([LICENSES/BSD-Kobuki-Yujin-Robot.txt](LICENSES/BSD-Kobuki-Yujin-Robot.txt), from `kobuki_node/LICENSE`).
- Plates and poles: turtlebot/turtlebot, package `turtlebot_description`, commit bd830d85,
  https://github.com/turtlebot/turtlebot. Copyright (c) 2010-2013 Willow Garage, (c) 2013-2018 Open
  Source Robotics Foundation. BSD 3-Clause ([LICENSES/BSD-3-Clause-TurtleBot.txt](LICENSES/BSD-3-Clause-TurtleBot.txt)).

Modifications: a URDF including `kobuki.urdf.xacro` and `stack_hexagons` only, expanded with xacro
(`$(find …)` replaced by local paths), merged, converted to glTF (Y-up, metres), materials removed,
simplified with meshoptimizer from 28k to 8k triangles:

```
python scripts/cad/assemble_urdf.py raw.glb "tb2.urdf:kobuki_description=${KOBUKI},turtlebot_description=${TB}::0,0,0"
node scripts/cad/simplify.mjs raw.glb scans/cad/turtlebot2.glb 0.3 0.002
```

The RPLIDAR A2, laptops, antennas, parcel, Raspberry Pi, wAP 60G radios and RF absorber on it are
code-built (`src/models.ts`).

## Niryo One (digital twin, FoReCo): `scans/cad/niryo/*.glb`

Niryo One 6-axis arm (v2), named in the 5G-DIVE digital-twin paper (IEEE Access 2021, Sec. IV) and
the FoReCo paper (arXiv 2205.04189, Sec. VI-A), and visible in both videos.

- NiryoRobotics/niryo_one_ros, package `niryo_one_description`, commit e8a218cb,
  https://github.com/NiryoRobotics/niryo_one_ros. Copyright Niryo. **GNU GPL v3**
  ([LICENSES/GPL-3.0.txt](LICENSES/GPL-3.0.txt)).

These files are separate data files under the GPL v3 (the rest of the site is not). One file per link
(`base_link` … `hand_link`), each the v2 Collada visual mesh in its own URDF frame (Z-up, metres), with
parts under 8 mm removed, materials removed and simplified with meshoptimizer (130k to 33k triangles in
all), so the site can move the joints (`src/niryo.ts` copies the joint origins from the v2 URDF). The
source is the package above plus: load each `meshes/v2/collada/<link>.dae` with trimesh, export it as
GLB, then `node scripts/cad/simplify.mjs <link>.glb scans/cad/niryo/<link>.glb 0.12 0.002` (base 0.07,
hand 0.6). The gripper (not in the package) is code-built.

## Project content and images

Project names, dates, blurbs, links and banner images come from https://cyphy.life (the lab's own
site). Banner images are loaded from cyphy.life, not copied into this repository.

## Code-built models (`src/models.ts`)

Drawn in code for this site, modelled on the project images on cyphy.life:

- Devices in Milan's projects with no redistributable CAD, at their spec-sheet sizes: Slamtec
  RPLIDAR A2 (Ø76 × 41 mm), MikroTik wAP 60G with its cover off (185 × 85 × 30 mm), Huawei 5G CPE Pro
  (99 × 107 × 215 mm), Turris Omnia (190 × 135 × 40 mm), Ettus USRP B210, a Linksys WAP300N access
  point, a Netgear desktop switch, Xbox 360 pads, small PCs and laptops; and, from the video frames
  (sizes estimated), the tables, the 5TONIC wire-mesh panel and screen, the light stand, the RF
  absorber, the parcels and the person.
- The **ALFRED** desk, the **PUPPET** setup, the **ONCE** microwave cell, the **RODEO**
  station (desk, monitors, chair, WiBotic wireless charging station, from the lab's photos), and
  stand-ins for TIAGo, RODEO and the ALFRED arm (drawn only if their CAD files are missing).
- Generic versions of commercial devices, not manufacturer CAD (none is redistributable): a
  Kodak mini projector and a WiBotic charger enclosure.
  Brand names are trademarks of their owners.
