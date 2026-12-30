# Sculpted-body pilot: four jobs on branch sculpted-body (2026-12-12)

The branch adds four things:
- look parts (`looks` in part.json);
- the plug clearance check;
- a relief's model.mjs (sculpted bodies);
- parts with no PCB (`body.pcb: false`, `cable`, the fan, battery and cpu generators).

Each of the four done jobs was run on the branch:
1. a fresh author made it look real with the new tools;
2. a fresh reviewer recorded the final ship.

Every job ran in parallel in one worktree, writing only its own folder.

## Before the pilot
With no spec change, all four rebuild byte-identical on the branch: B650E e60656a08114, B850 4ed4e24c0114, M5A97 46aa58a11004 and the GPU f56ad42373b4. The library is unchanged.

The clearance check flagged two things:
- the B850's CPU under its pick-and-place cap. The cap is now marked `removable`.
- the B850's mounting hole J under its VRM heatsink. A mount is not checked, because its screw goes in with the board bare.

## Timing and tokens
| Job | Author | Author tokens | What it added | Review | Review tokens | Verdict |
|---|---|---|---|---|---|---|
| B650E | 14:33–14:43, 10.5 min | 151k | 40 looks: 35 capacitors, 3 chokes, 2 chips | 14:45–15:00, 15.7 min | 187k | ship, 18 minor |
| B850 | 14:33–14:46, 12.8 min | 179k | 31 looks: 27 capacitors, 2 chokes, 2 packages; the PnP cap removable | 14:47–15:02, 15.5 min | 187k | ship, 16 (2 major carried) |
| M5A97 | 14:33–14:43, 10.0 min | 128k | 49 looks: 46 capacitors, 3 chokes | 14:45–14:58, 13.2 min | 197k | ship, 17 (2 major carried) |
| GPU | 14:44–15:12, 28.2 min | 274k | sculpted shroud (3 fan openings, fin ridges), backplate (2 windows), shroud end (4 slots); 3 fan looks | 15:14–15:27, 12.6 min | 204k | ship, 13 minor |

- The whole pilot took 54 minutes of wall time, from 14:33 to 15:27, with the jobs in parallel.
- It used about 1.5M tokens: 732k for the authors and 775k for the reviewers.
- Machine time is small: part_build takes 3–6 s and part_render 12–14 s per job.
- For comparison, GPU round 3 on main took 18 min and 133k tokens for the author, and 17 min and 234k tokens for the reviewer.

## What held
- **No interface moved.** Each reviewer confirmed asset.json's interface entries byte-identical to main's ship.
- **Pins and checks stayed put.** The pins, counts and sockets are unchanged, and no check that passed before fails now.
- **The gates worked.**
  - B650E's first build failed the outline check: five capacitor boxes overlapped the VRM heatsink's traced outline by 0.3 mm.
  - The clearance check found the PnP cap.
- **The looks sat on their parts.**
  - M5A97: all 49 within 2 px (0.8 mm).
  - B850: all 31.
  - B650E: 35 of 40 within about 0.6 mm.
- **The GPU now reads as a three-fan card** rather than a white slab:
  - the openings are within 1.4 mm;
  - the blade count matches;
  - the vent slots show dark fins where round 3 showed white.

## Findings, by what they cost to fix
1. **Oval capacitors** (B650E and M5A97 reviewers). An upright cylinder fills its box, so a box read long, from parallax or a stretched photo region, draws an oval can. It should be round, with the box's shorter side as its diameter. *Generator, small.*
2. **A review issue cannot name a look.** part_review's `instance` takes only interface ids. *Tool, small.*
3. **Heights are typical values, some 2× off.**
   - The audio caps are drawn 9–11 mm against about 5 mm on the side photo, and a PCIe-side cap 8 mm against 11 mm.
   - Fix: authors should read the height-to-diameter ratio off the side or angled photo.
   - *Docs, small.*
4. **Reading boxes off gridded crops is the slow step** (all four authors).
   - The B650E and M5A97 authors had to crop most regions twice.
   - The B850 author wrote its own pixel scans and placed boxes to 2 px.
   - Fix: a helper that proposes boxes in a region of the photo for the author to accept.
   - *Tool, medium.*
5. **No looks on the underside.**
   - The GPU's backplate-side fan and the B850's AM5 backplate need a look placed on a registered bottom photo.
   - A part on the bottom face sits on that plane, so a bottom photo can place it without parallax.
   - *Tool, medium.*
6. **The fan look is generic:** straight blades, one sweep direction and no rim ring. Fix: give it a `sweep` sign and a rim ring. *Generator, small.*
7. **Sculpting is fiddly in model.mjs.**
   - Look values must be positive, so the hole centres had to be given as offsets.
   - Holes that cross the outline needed hand-written polygon clipping.
   - shapes/ cannot change without re-releasing every standard, so a clipping helper would go in a new shapes file in one release step.
   - *Deferred.*
8. **The comparison sheets are too small to judge 6 mm parts.** Two authors and a reviewer enlarged them outside the tools. Fix: a close-up sheet of the looks. *Tool, medium.*
9. **The authors missed parts:** two crystals, two chokes, a capacitor and the chipset heatsink's screws. These are ordinary review findings, now known issues.

Fixes 1, 2, 3 and 6 are small. Fixes 1 and 6 change the models of the jobs that have looks (fans: the GPU only), so each such job would need a ship-only round before the branch is merged.
