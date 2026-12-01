# milan-website

A single-page research portfolio for Milan: the same isometric line drawing of the CyPhy Life lab as
cyphy-life-3d, with Milan's projects drawn in place. Clicking or tapping one opens a project card
(media, date, NAME in bold capitals, short blurb, links to paper / video where they exist). For
visitors, collaborators and reviewers looking at Milan's work. Solo repo.

## Stack, and why
- Vite + TypeScript + three.js, copied from ~/dev/cyphy-life-3d (commit 3dbc9f3) without its history:
  same lab, same drawing style, so reuse the working scene, cards, deep links, edit/idle modes and
  list fallback instead of rebuilding them. Static page, no server.
- Separate repo by choice (2026-11-26): it's a separate website. Fixes to the shared lab/scene code
  are NOT shared automatically; port them by hand from cyphy-life-3d when needed.

## Key decisions
- Projects (9):
  - from cyphy-life-3d: RODEO, ONCE, ALFRED, PUPPET (reuse their models and content).
  - new:
    - D2D robot delivery: https://www.sciencedirect.com/science/article/pii/S2352864822000888,
      https://www.youtube.com/watch?v=fyA7UKe494A, https://www.youtube.com/watch?v=zzjxDSLGdas
    - Digital twin of an arm over 5G: https://www.youtube.com/watch?v=MIvcJWb0YVE
    - FoReCo: https://dl.acm.org/doi/pdf/10.1145/3546037.3546047, https://www.youtube.com/watch?v=DwsewsDLQuA
    - Self sensing: https://arxiv.org/pdf/2312.07192
    - Passive sensing: https://arxiv.org/pdf/2507.22591
- Content comes only from these links and from cyphy.life; don't invent details.
- The 5 new projects (ids: d2d, digital-twin, foreco, wave-slam, passive-sensing) are drawn with
  their real hardware (2026-11-27), identified from the papers and the videos' frames: TurtleBot 2 and
  Niryo One as official CAD (Niryo is GPL v3, a separate data file), the rest code-built at spec-sheet
  size; the user's picked concepts stay as static dashed links/routes/rays. Passive sensing's real
  setup is one AP site (Turris Omnia + wAP 60G) facing a receiver on a stand, not two APs on a wall. Video cards show thumbnails; the player loads only on click (idle mode never
  loads one). The D2D paper's real title is "Edge robotics: are we ready?".
- Same style and rules as cyphy-life-3d (see its CLAUDE.md): true-size machines with padded hit boxes,
  `?project=<id>` deep links, phone + lab-screen layouts, list fallback, scan never committed or shipped.
- Hosting (2026-12-01): GitHub Pages, https://saleh-abd-elrahman.github.io/milan-website/ (repo made
  public for it). Vite `base` (build and preview only) is `$BASE`, which pages.yml sets to `/<repo name>/`, else `/milan-website/`. Also pushed to Milan's repo (remote `milan`, github.com/milangroshev/milan-research-website).
- Milan's intro in `index.html` (2026-12-01) is Milan's own text, line breaks as given; don't reword it.
- No OptiTrack truss, cameras, floor-tape arena (removed 2026-11-26) or cube shelving along the left
  wall (removed 2026-11-27) here, at the user's request; don't port them back from cyphy-life-3d.
- Layout (2026-11-28): 3 columns × 3 rows, each setup with ≥ 0.9 m clear floor around its hit box;
  RODEO front-left, PUPPET mid-left, ALFRED against the back wall (rotation 0).
- FoReCo's story (2026-11-28): each arriving command packet is a waypoint (small solid marker) the
  gripper moves to; a lost packet (x on the link) becomes a forecast waypoint, a dotted blue square
  continuing the route's trend in joint space; a faint grey trace shows the route. 20 waypoints per
  8 s loop, spaced along the path, 2 forecast (mid-swing).
- FoReCo and the digital twin are short looping stories (`src/stories.ts`, 8 s): the Niryo One is
  jointed (`src/niryo.ts`, per-link CAD in `scans/cad/niryo/`); packets/pulses are small light
  symbols (a few cm), the lost mark a small x; highlight blue only for FoReCo's forecast packet and
  the twin (blue outline drawing on the screen). The selected story setup stays in ink so the blue
  stays distinct.
- ONCE (2026-11-30, job 18): cyphy-life-3d's version (its 6c33704), ported as is: hollow microwave
  facing the arm, door hinged towards the desk front, timer dial, tray; the arm (code-built
  Kinova-style) is solved by IK each frame so it follows the handle round the door's arc. ~22 s loop
  (`Story.period`); key frame: tray going in. Setup at rotation 90 (microwave front, door and dial face the default camera; at 0 they faced away), x = -0.3. Layout
  in `ONCE` (models.ts); `stories.test.ts` checks the arm and tray never pass through the microwave,
  door or desk: run it after moving anything.
- ALFRED / AIfred (2026-11-30, job 18; `src/alfred.ts`, checked by `alfred.test.ts`), from the paper,
  repo code and tutorial video. 16 s loop: the student lifts the tracked dome (mode), slides it and the
  WidowX 250s follows (the code's pose: ee 0.30 m up, pitch 1.5, projection offset (0.22, 0.08) from
  the dome, reach <= 0.30 m), writes on the A3 sheet, points; the webcam clipped to the monitor
  captures the page (scan marks); "Thinking" card while data goes webcam -> Chromecast; hint page 1
  projected beside the paper; rotating the dome turns to page 2; the student writes the answer, then
  slides the dome back. The arm is the official URDF split per link (`scans/cad/alfred/`), posed by
  analytic IK each frame; the Kodak projector + Chromecast ride on the gripper. The camera is NOT on
  the arm (it never was in the real setup). Key frame 13.2 s: page 2 up, the answer being written.
- Scan marks (2026-11-30): the sweep line and view cone carry a `weight` (line width that doesn't thin
  at room view, `weighLines` in main.ts), plus soft ink tints in one mesh. Don't weight dense marks
  (handwriting): they merge into a black block at room view; and no thin (2 mm) solids for paper:
  their silhouette hull shows through as a black fill.
- Every setup has an 8 s story (2026-11-28, `src/stories.ts`), from its paper/video: ALFRED and
  ONCE: see their own bullets; D2D robots carry the parcel to the drop point and back, pulses
  to an edge mast mark; waveSLAM drives along the glass (TurtleBot turned to drive along z, radios
  facing the glass), bounces map the glass; passive sensing: waves ripple, the person walks across and
  back, framed while detected, CSI pulses to the laptop. Moving hardware (TurtleBots, parcel, walker)
  lives in the story, not the static model; the hit box and marker count story hardware and static
  line work. waveSLAM's bounce point is at 0.9 m: above that the glass wall's top rail hides marks.
- RODEO and PUPPET redone (2026-11-28, job 14) so the real robot does the paper's task:
  - RODEO: the Panther (mecanum: it strafes) undocks, its ViperX picks a can off the floor (facing the
    viewer so the pick shows), drops it into iTrash (camera sight line), proof pulse → new block →
    token back, drives home, pays the charger, battery fills. iTrash (ported from cyphy-life-3d) stands
    right of the desk, camera tower at the wall end; RODEO moved to z = -0.2 to keep PUPPET clear.
  - PUPPET: TIAGo drives 1.7 m from home to the table, the arm unfolds and grasps the cylinder, the torso
    lifts it, the base turns to the shelf, the torso lowers it on, the arm tucks, it drives home. The
    blue replica above leads by 0.2 s (the VR user acts, the robot follows; command pulses down), the
    log fills per step, tick when placed. The shelf is at local x = -0.95 by the left wall so its open
    side faces the default view (at +x it hid the placing).
  - Both arms are posed from official URDFs split per rigid body (`scripts/cad/links.py` →
    `scans/cad/tiago/`, `scans/cad/rodeo/`, chains in their JSON, FK in `src/chain.ts`); arm poses
    were solved offline by least squares against the URDF and are hard-coded in `src/stories.ts`.
- Select-to-zoom (2026-11-28): selecting any project eases the camera in until everything its setup
  draws (incl. links, routes, rays, waves) fits the stage with ~15% margin; switching projects glides
  between them; closing eases out; reduced motion jumps. Idle mode (2026-12-01) tours with the same
  zoom: each project 10 s (`IDLE_CYCLE_MS`), zooming in via `select`, back out to the room 1.5 s before
  the next; no sway (it broke the iso framing); any input stops it. With
  prefers-reduced-motion, and in the icons, each holds its key frame.
  waveSLAM must stay at x = -1.0 (its rays end on the glass wall); passive sensing needs the back wall.

## Style and scene rules (from cyphy-life-3d)
- Grey page, white solids, thin dark lines, diorama slab, fixed isometric orthographic view that turns
  ±30° and eases back on release. Our own take on the simonjeger.ch style: don't copy its artwork.
- The lab is simplified geometry in code (`src/room.ts`); machines are official CAD where the license
  allows (`scans/cad/*.glb`, built by `scripts/cad/`, credited in `CREDITS.md`, texts in `LICENSES/`),
  else code-built (`src/models.ts`). A code setup can mount CAD (`CadSlot`) and falls back to code.
- Content and placement in `src/projects.json` (`robot`: position in metres, rotation, `shape`,
  `model`); validated against `src/projects.schema.json` by Vitest.
- Edit mode (`E` / `?edit=1`) prints hit points; idle mode cycles cards after ~30 s; list fallback via
  `?list=1`, no WebGL, and always present for screen readers.

## Gotchas
- From the iso angle the 1.1 m front wall hides low objects within ~0.5 m of it; check placements near
  the front and glass walls visually.
- Small CAD parts merge into knots at scene scale (check at 1× DPR): turn the model to show its profile
  and/or raise that CAD slot's `crease`.
- After changing a model, run `npm run icons` (icons draw each story's key frame).
- The paprika3d test browser is shared with subagents and runs on a paused clock (timers and rAF never
  fire in `game_eval`).
- Build warns over 500 kB (three.js); expected.

## First-version goal
- The copied lab scene, rebranded as Milan's portfolio.
- All 9 projects clickable, each with a card: summary, date, paper link, embedded videos.
- List fallback works on phones and for screen readers.

## Commands
- install: `npm install`
- dev: `npm run dev`
- test: `npm test` (Vitest: projects.json schema, unique ids, https links; URL flags, CAD lookup,
  edit-mode formatting, idle timer)
- lint / typecheck: `npm run lint` · `npm run typecheck`
- build: `npm run build` → `dist/` (`npm run preview` to serve it)
- icons: `npm run icons` → `icons/` (needs Chrome, `CHROME_PATH`)
- scan: `npm run scan -- scans/raw/<file>.glb --scale 5 --rotate=-16.5 --ceiling 2.3` → `scans/lab.glb`
- deploy: push to `main` → `.github/workflows/pages.yml` builds and deploys (`gh run watch`)

## Current state
- 2026-11-26: created; scaffolded from cyphy-life-3d 3dbc9f3, rebranded, trimmed to rodeo, once,
  alfred, puppet (dropped djesthesia, itrash, game, botzo models, icons, credits). Added the 5 new
  projects as cards with YouTube embeds, plus a project index under the intro; then drew all 5 in
  the scene and switched embeds to click-to-load thumbnails. 2026-11-27: removed the truss; redrew
  the 5 with real hardware. 2026-11-28: stories for FoReCo and the twin, select-to-zoom, then
  stories for the other 7; RODEO and PUPPET redone with jointed robots doing the papers' tasks.
