# Icons

Line drawings of each project's machine or setup, as drawn on this site (inherited from the
cyphy-life-3d lab drawing): dark lines, white fills, no background, at the site's default isometric
angle and each object's orientation in the lab.

| File | Project | Shows |
|---|---|---|
| `puppet-tiago` | PUPPET | PAL Robotics TIAGo |
| `rodeo-panther-station` | RODEO | Husarion Panther 2 with a Trossen ViperX 300S arm, docked at its WiBotic wireless charger beside the desk |
| `alfred-desk-widowx` | ALFRED | Desk with a Trossen WidowX 250 arm holding a projector |
| `d2d-delivery-robots` | D2D (Edge robotics) | Two delivery robots on a dashed route between drop points |
| `digital-twin-arm-monitor` | Digital twin | Arm with a 5G antenna, linked to a monitor showing its outline |
| `foreco-joystick-arm` | FoReCo | Joystick desk linked to an arm by a broken-then-mended dashed line |
| `wave-slam-robot-rays` | waveSLAM | Mobile robot with Lidar and mmWave radios, rays to the glass wall |
| `passive-sensing-wifi-person` | Passive sensing | Two Wi-Fi access points, sensing waves and a person |
| `once-once-setup` | ONCE | Desk with an assistive arm, microwave and accessible control box |

Each comes as `.svg` (vector, 1024 units wide) and as transparent PNGs `-1024.png` and `-2048.png`
(width in pixels), rasterised from the SVG.

## Regenerating

`npm run icons` rebuilds every file here from the models the site draws (`src/models.ts` and
`scans/cad/`), so run it after a model changes. It starts Vite, renders in headless Chrome (set
`CHROME_PATH` if Chrome isn't found) and replaces the SVG and PNG files. The method: the model's
depth is rendered from the isometric camera, every edge, cable line and silhouette is kept only where
it's visible, and the white fill is the traced outline of the model (`scripts/icons/render.ts`).

## Credits

The ONCE, ALFRED desk and RODEO station drawings come from models built for this site in code.
Three drawings are derived from manufacturers' published robot models, used under their licenses
(full texts in `../LICENSES/`, all sources in `../CREDITS.md`):

**TIAGo (`puppet-tiago`).** Derived from PAL Robotics' official TIAGo description packages:
tiago_robot/tiago_description (https://github.com/pal-robotics/tiago_robot, 734095c),
pmb2_robot/pmb2_description (https://github.com/pal-robotics/pmb2_robot, e658413),
pal_gripper/pal_gripper_description (https://github.com/pal-robotics/pal_gripper, b6352e3) and
pal_urdf_utils (https://github.com/pal-robotics/pal_urdf_utils, f587100). Copyright (c) PAL Robotics
S.L. Licensed under the Apache License, Version 2.0 (`../LICENSES/Apache-2.0.txt`). Modified:
assembled in PAL's "home" pose, merged, simplified, drawn as a line illustration.

**RODEO (`rodeo-panther-station`).** Base from husarion/panther_ros, package `husarion_ugv_description`
(https://github.com/husarion/panther_ros, 559e784b), copyright Husarion, Apache License 2.0
(`../LICENSES/Apache-2.0.txt`). Arm from Interbotix/interbotix_ros_manipulators, package
`interbotix_xsarm_descriptions` (https://github.com/Interbotix/interbotix_ros_manipulators, 0bb2b0e6),
Copyright (c) 2023, Trossen Robotics, BSD 3-Clause (`../LICENSES/BSD-3-Clause-Trossen-Robotics.txt`).
Modified: arm folded on the base, merged, small parts removed, simplified, drawn as a line illustration.
The desk, monitors, chair and WiBotic charging station around it are drawn in code.

**ALFRED arm (`alfred-desk-widowx`).** Trossen WidowX 250 6DOF from the same Interbotix repository,
commit and BSD 3-Clause license as the RODEO arm. Copyright (c) 2023, Trossen Robotics. Modified:
re-posed, merged, simplified, drawn as a line illustration. The desk, monitor and projector are drawn
in code.

When sharing the TIAGo, RODEO or ALFRED files, include these credits and the license texts from
`../LICENSES/`. Brand and product names are trademarks of their owners.
