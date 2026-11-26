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
- How the 5 new projects appear in the scene is still to be discussed with the user. Until then they
  are cards and list entries only.
- Same style and rules as cyphy-life-3d (see its CLAUDE.md): true-size machines with padded hit boxes,
  `?project=<id>` deep links, phone + lab-screen layouts, list fallback, scan never committed or shipped.
- Hosting: not decided; keep the build static.

## First-version goal
- The copied lab scene, rebranded as Milan's portfolio.
- All 9 projects clickable, each with a card: summary, date, paper link, embedded videos.
- List fallback works on phones and for screen readers.

## Commands
- install: **TBD**
- dev: **TBD**
- test: **TBD**
- build: **TBD**
- deploy: **TBD** (hosting not decided)

## Current state
- 2026-11-26: created, not scaffolded.
