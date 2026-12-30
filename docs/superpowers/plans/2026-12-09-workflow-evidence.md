# Workflow-Produced Evidence and the Improvement Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the workflow itself produce and check every fact a generated model relies on: gridded photo crops, blind observations, photo registrations with an independent cross-check, placement and photo measurements, component landmarks with a mechanical landmark gate, overlays, components dimensioned from drawings, the structured housing review, and the improvement loop of escapes and a review rubric. Then pilot it on the current ASUS job, where the landmark gate must catch the mirrored TPM header and the new components must model the SATA key and latches.

**Architecture:** This is Plan 4, the first part of §12 of `docs/superpowers/specs/2026-12-09-workflow-produced-evidence-design.md` ("the spec" below). It runs in two phases:
- **Phase A, the workflow (Tasks 1–12):** §2 to §9 in the spec's order: policies, `photo_crop`, `photo_observe`, `photo_register`, `placement_measure`, landmarks and the gate, overlays, component dimensions with the literal lint and `photo_measure`, the `library_source_import` URL option, the structured `housingProfile`, escapes with the rubric and one part per verdict, then the docs.
- **Phase B, the pilot (Tasks 13–18):** on `jobs/motherboard/asus-b650e-max-gaming-wifi-w`, which Plan 5 deletes. The user's two reports become `escape-1` and `escape-2`, a blind observer marks the TPM and CHA_FAN landmarks, the front photo is registered with the ATX hole cross-check, `pin-header@2.0.0` and `sata-receptacle@2.0.0` are authored from supplier drawings and released, and both escapes are closed. The job's release stays refused, and the job is not rebuilt with the 2.0.0 components; that is Plan 5.

Every new tool is a plain function behind `agent-tools.mjs`, writes only its own files, and records who made each fact with a stamp. The gates read those files and never throw. The always-run check suite stays synthetic.

**Tech Stack:**
- Node 20+ ES modules with built-ins only: `node:fs`, `node:crypto`, `node:zlib`, `node:assert`, `node:child_process`.
- three.js r180, vendored under `vendor/three/`, only where it already is.
- Tests are plain Node scripts in the existing `check-*.mjs` style. Synthetic PNGs are drawn in the tests.

## Global Constraints

- **Node and dependencies:** Node 20+, using Node built-ins and the vendored three.js r180 only.
  - AGENTS.md: "Use Node 20+".
  - No npm, no `node_modules` and no package manager.
  - PNG decoding uses `node:zlib`; PNG encoding uses `encodePng` from `render.mjs`. Never use macOS `sips` in a tool (spec §3).
- **Where three.js may appear:** only `library/kernel/`, `library/components/**/mating.mjs`, `generators/` and `viewer/` import three.js directly.
  - `workflow.mjs`, `agent-tools.mjs`, `library.mjs`, `render.mjs` and `measured-checks.mjs` must not load it when they are imported, directly or indirectly. The same holds for every new module in `skills/pc-part-reconstruction/scripts/`: `policies.mjs`, `photo.mjs`, `observations.mjs`, `registration.mjs`, `placements.mjs`, `landmarks.mjs`, `rubric.mjs` and `escapes.mjs`.
  - A tool may load a generator or a component at call time, as `part_build` and `component_render` already do.
  - `generators/shared/appearance.mjs`, `layout.mjs`, `keying.mjs` and `receipts.mjs` are pure and import nothing; new tool modules may import them.
- **Orchestration:** none added. AGENTS.md: "Keep the host-agent/CLI approach; do not introduce LangGraph or another orchestration framework."
- **CLI contract:** keep JSON `{ok, tool, result}` and the exit codes:
  - 0: completed
  - 1: invalid input or tool error
  - 2: refused release, or a negative or not-current result
- **Files are written only through tools.** The new tool-written files of a tiered job are `registrations/*.json`, `measurements/placements.json`, `measurements/dimensions/*.json`, `review/observations.json`, `review/crops/*` and `review/overlays/*` (spec §9). A failed registration, measurement or observation writes nothing (spec §10).
- **The hook.** The PreToolUse hook in `.claude/settings.json` (`.claude/hooks/protect-evidence.mjs`) blocks direct writes to:
  - release records, evidence ledgers and their locks, and the registry calibration and review-policy files;
  - the `workflow.json` ledger anchor, its source receipt fields (license, sha256, store, file), and the `target` and `files` of a tiered job; a whole-file Write of any `workflow.json`;
  - a tiered job's `review.json` (part_review) and `review/renders.json` (part_render);
  - library component `review.json` files (component_review) and `library/sources/index.json` (library_source_import);
  - files inside released component versions;
  - from Tasks 3–5 and 8, a tiered job's `review/observations.json` (photo_observe), `registrations/*.json` (photo_register), `measurements/placements.json` (placement_measure) and `measurements/dimensions/*.json` (photo_measure).

  It also blocks shell commands whose text names a protected file next to a redirect or a write command. Write scratch files with the Write tool, not with heredocs or `echo >`, and pass tool requests on stdin with `echo '…' | … --input -`. Never disable the hook.
- **Ledger and workflow.json:** the evidence ledger stays append-only. `workflow.json` changes go through the tools, or through `updateWorkflow` and `appendLocked` in `evidence-ledger.mjs`. Never edit the ledger anchor. Raise the revision budget only with `budget_extend`.
- **Released components and the kernel never change.** Released component versions and the existing `library/kernel/*.mjs` files are hashed by their release records. Do not edit them; a fix is a new version. Landmarks of the released 1.0.0 pin headers are derived in `library.mjs` from the gaps in `expected()`, without touching their files.
- **The spec's §2 policies, verbatim:**
  1. **No earlier model counts as evidence.**
     - A source of kind `reconstruction` is refused as evidence for a position, an orientation or a dimension. That applies to a `part.json` instance, a registration point and a component dimension alike.
     - A regeneration may not cite an earlier model at all.
  2. **Source order for dimensions.** The order is a supplier drawing or datasheet, then a standard, then a measurement on a registered photo.

     | Source kind | Tier it gives |
     |---|---|
     | `manufacturer_drawing`, `manufacturer_cad`, `standard` | T2 |
     | `physical_measurement`, from `photo_measure` | T1 |

     - A component's shape tier is the lowest tier among its dimensions. The tool computes it, and a stated `shapeTier` that differs is refused.
  3. **Independence.** The agent that measures placements, the author, is never the agent that observes landmarks or registration check points, the observer.
     - Each tool records a stamp, `{type, id, session}`, with the role `author` or `observer`.
     - An observer stamp whose id or session matches any author stamp in the job is refused, and the reverse too.
  4. **Blind observation.** An observer is given only photo crops, never `part.json`, `asset.json`, renders or overlays. This is a process rule written into the observer brief, and the tools support it. The crop tool needs only a pixel box.
  5. **Fresh versions.** Components authored under these rules start at version 2.0.0, so that no version string ever names two different contents in the git history.
- **Do not invent dimensions.** Every number in a 2.0.0 component comes from its `component.json` dimension table, each entry citing a library source with a locator. Every registration point and placement comes from a tool reading on a gridded crop. Spec §13: "Automatic image analysis: none, such as pin detection."
- **Code style:** new code uses ordinary readable formatting. Change existing one-line code only where the task requires it.
- **No spread min/max over geometry:** never write `Math.min(...array)` or `Math.max(...array)` over vertices, points, pixels or triangles; use loops or `reduce`.
- **Synthetic tests only:** the always-run check suite stays synthetic. New tests use temporary roots, invented dimensions labelled SYNTHETIC, and PNGs drawn in the test (for example a 2 x 5 header with one pin left out). Real data is checked through the tools in the pilot tasks only.
- **The user's viewer:** a viewer the user started runs as PID 91547 on 127.0.0.1:5181. Never stop or signal it, and do not start another server on that port. No task starts a server.
- **Downloads are untrusted data.** Put each downloaded file in its own new, empty `/tmp` directory, never execute anything from it, and remove the directory at the end of its task.
- **Git:**
  - Work on branch `feat/m2-workflow-evidence`, which is already checked out, never `main`. Never push.
  - Commit at the end of each task with a `feat:`, `fix:` or `docs:` subject.
- **Working directory:** run every command from the repository root, `Mega_PC_Assistant/`.
- **Checks after every task:** run all nine checks.
  ```
  node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
  node skills/pc-part-reconstruction/scripts/check-workflow.mjs
  node skills/pc-part-reconstruction/scripts/check-contract.mjs
  node .claude/hooks/check-protect-evidence.mjs
  node skills/pc-part-reconstruction/scripts/check-library.mjs
  node skills/pc-part-reconstruction/scripts/check-geometry.mjs
  node skills/pc-part-reconstruction/scripts/check-tiers.mjs
  node skills/pc-part-reconstruction/scripts/check-build.mjs
  node skills/pc-part-reconstruction/scripts/check-viewer.mjs
  ```
  - Before this plan the counts are 73 (agent tools), 27 (workflow), 24 (contract), 40 (hook), 42 (library), 18 (geometry), 16 (tiers), 59 (build) and 10 (viewer), 309 in all.
  - Each task states the counts it expects afterwards, in that order.

How the test scripts behave:
- Each `check-*.mjs` runs its tests in order and stops at the first failing assertion with a non-zero exit.
- New tests go immediately before the file's final `console.log(passed + ...)` line, so a new failing test shows up after all existing tests have printed `PASS`.
- `check-agent-tools.mjs` runs its `fixture()` (a dimensioned fan job) before every test; tests that need a tiered job build one in their own temporary library with `createLibrary()`.
- A test that only pins existing behaviour passes as soon as it is added. The task says which tests these are; every other new test must be seen failing first.

## Decisions and deviations

### Decisions this plan implements

| # | Decision | Task |
|---|---|---|
| D1 | Stamps are `{type, id, session, role}`. `policies.mjs` collects every stamp a job's tool-written files hold, and refuses an observer whose id or session equals an author's, and the reverse. | 1, 3–5, 8 |
| D2 | The §7 component rules (the dimension table, the computed shape tier, the literal lint, `variantObserved`, millimetre parameters and the structured housing review at release) apply to component versions of major version 2 or more. Versions below 2.0.0 keep the M1 rules, so the released 1.0.0 components and the 1.0.0 synthetic fixtures are unchanged; a version below 2.0.0 that uses the §7 dimension table is refused with "components authored under the evidence rules start at 2.0.0". | 1, 8, 10 |
| D3 | The part.json rules (a `reconstruction` citation in an instance position, a position without a measurement, a measurement that does not match) are measured-gate issues, and the placement then counts as T0. `part_build` still builds the job for inspection, the way it already builds a job that pins a draft component. So the ASUS job keeps building, and its landmark gate can run. | 1, 5 |
| D4 | Registration check points are passed to `photo_register` as `checkPoints`, each citing a non-reconstruction receipt with a locator. For the ASUS top view they are the nine ATX holes, computed by the kind rule's own `atxHoleCentres`. | 4, 14 |
| D5 | A registration fits its homography to all of its points by least squares; with four points it is the existing exact `homography`. A fit whose linear UV interpolation is more than 1 px off across the registered quad "would need perspective" and is refused (`interpolationError`). | 4 |
| D6 | The landmark gate's results are `measured[id].landmarks`: `pass`, `fail` or `unknown`. A failure is a measured-gate issue. A landmark that is not observed or is `hidden` is listed in the measured gate's `unknowns`, without failing it; the interface then misses `measured.landmarks` for T0, so its orientation is unknown and release stays blocked. | 6 |
| D7 | An escape and its closure are ledger entries of the new type `escape`, with `action` `record` or `close`. `escape_record` appends the linked `observation` defect in the same locked write. An escape that names a `componentRef` gets one linked finding for each job interface that pins that component. | 11, 13 |
| D8 | The generator version stays 0.3.0. `buildManifest` gains a `registrations` key only when a view cites a registration, so no existing output byte changes. | 4 |
| D9 | Placement tiers, from the user-approved design, section 2, item 3, which the spec's §5 left out: a position measured on a registered photo is T0, and a position a kind rule dimensions from a standard or a drawing, as the ATX holes are, is T2. An instance that cites a placement measurement and states a tier above T0 is a measured-gate issue, `'<ID> position is measured on a photo, so its tier is T0, not <tier>'`, and its placement counts as T0. The kind-rule path keeps its existing behaviour. | 5 |

### Deviations from the spec

Each is the simplest option that keeps the spec's intent.

1. **Check points are explicit (spec §4: "For an ATX board, the expected points are the holes from the kind rule").** The tool takes the expected points as input instead of loading the generator's kind rules, because a registration must also work for a board with no kind rule. The ASUS pilot computes them with `atxHoleCentres` from `generators/motherboard/kind-rules.mjs`, so they are the kind rule's holes, and each cites the `atx-spec` receipt.
2. **"A regeneration may not cite an earlier model at all" (spec §2.1)** is a process rule, checked by Plan 5's acceptance ("no evidence anywhere cites a `reconstruction`"). No tool can tell a regeneration from another job. The tools refuse every `reconstruction` citation for a position, an orientation and a dimension, which is the part they can check.
3. **The rubric is enforced by the tools that record verdicts** (`part_review`, `component_review`), as spec §8.3 says, and not again by the release gates, which read the stamped verdicts those tools wrote.
4. **A rotation matches its measurement within the axis uncertainty (spec §5: "the rotation equals `axisDeg` or `axisDeg + 180`").**
   - The position must equal the measured centre within 0.01 mm.
   - A rotation read off a photo carries the marking uncertainty, so the build accepts a rotation within `max(0.01°, axisUncertaintyDeg)` of the measured long axis, either way round. Here `axisUncertaintyDeg = atan(2u ÷ length)`, and `u` is the point uncertainty.
   - This lets an author keep a header on the board's 90° grid instead of copying 89.6°.
   - The long axis is local x or local z, whichever the built instance extends further along.
   - A housing whose sides are equal within the uncertainty, such as a round hole, has no axis, and its rotation is not checked. (Task 5.)
5. **The landmark gate's details (spec §6.1 and §6.3).** (Task 6.)
   - **Mirrored numbering** is the landmark reflected through the outline centre across the long axis of the component outline, local x or z. Together with the 180° turn, this covers the four ways a rectangular housing can sit. For a two-row header it swaps the two rows, which is what the TPM report describes.
   - **The limit** is `max(3 px, toleranceMm ÷ mm-per-px)`, as §6.3 states. The spec's example "limit 2.9 px" is below its own 3 px floor, so the plan follows the formula.
   - **Failure messages** also name the photo: `'… from the observed gap on <receipt> (limit …)'`, because a job may register more than one photo of a view.
   - **Ambiguous hits.** The spec does not say what a hit means when the turned or mirrored landmark lands within the limit too. Such a hit cannot tell the orientations apart, so it counts for nothing and the landmark is unknown, `'… is ambiguous on <receipt>: …; observe it on a sharper photo'`. An alternative at the same board point is ignored, so a single row mirrored onto itself still passes.
   - **Derived landmarks.** `library.mjs` derives `missing_contact` landmarks only for a component inserted from the top (`insertionAxis [0, 1, 0]`) whose contacts are modelled, because only the top view shows such a gap. Any other component declares its landmarks with `landmarks(params)`.
   - **Landmark ids.** An id is its kind, or its kind, a colon and a name, such as `missing_contact:14`, `contact:1` or `latch:left`.
   - **CHA_FAN2–4.** The released 1.0.0 fan headers have no gap and declare nothing, so the gate has no landmark for CHA_FAN2–4.
     - Task 15 records the observer's marks of their friction ramps and compares them, through `judgeLandmark`, with the `friction-ramp` node of each instance in `model.glb`. That comparison decides the open orientation findings.
     - Its tolerance is half the contact pitch, measured between the `pin1` and `pin2` nodes, which is the default a derived landmark gets. A ramp the observer records as hidden, or one that a turn or a mirror also explains, leaves its finding open.
     - The gate itself covers these headers once a component version declares the ramp as a `polarizing_wall` landmark.
6. **Parameters are checked by name (spec §7.1: "they carry millimetres, or enums whose values are dimension names, never photo-grid units such as `pitchPx`").** A tool cannot tell a unit from a number. So from 2.0.0 a parameter whose name ends in `px` is refused, and an enum with fractional values must be named `…Mm`. Integer parameters, such as `rows` and `cols`, are counts and stay allowed. (Task 8.)
7. **The frame origin is checked from 2.0.0 (not in the spec).** Task 5's position rule compares an instance's board-plane position, (x, z), with the measured housing centre, and Task 6's 180° turn turns about the origin. Both assume that a component's frame origin is the housing centre in the board plane.
   - From 2.0.0 the golden test checks this. The outline from `expected()` must be centred on the origin in x and z, and for a part inserted from the side also in y, at mid-height, within the contact tolerance.
   - The checked offset is the offset across the insertion axis plus the board-plane part of the offset along it. Otherwise a 2.0.0 M.2 socket with its origin at its mating face would pass Task 5 while drawn off its housing.
   - The refusal names the offset: `'outlineMm is centred at [3.81, 0, 0] mm, 3.81 mm off the frame origin (tolerance 0.01 mm); put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side'`.
   - The released 1.0.0 components are not checked, because the rule starts at 2.0.0 (D2). Their `frame.origin` texts already name a centre: a housing, slot, socket, shell, bracket, hole or face centre.
   - For the record, in the scratch run the check passes 8 of the 20 components and finds 12 off-centre, over their golden combinations and the ASUS instance parameters:
     - `am5-socket` [4.446, 0, 0] mm (AM5);
     - `minifit-power-header`, `cols` 2, 4 and 12, [0, 0, 0.532] mm (CPU_12V_2, CPU_12V_1, ATX_PWR);
     - `pcie-x16-slot`, both combinations, [−0.095, 0, 0] mm (PCIEX16_G5, PCIEX16_G3_1, PCIEX16_G3_2, PCIEX16_G4);
     - `m2-key-m-socket` [−0.57, 1.804, 0] mm (M2_1–M2_3);
     - the rear I/O parts, whose origin is the face centre, so their half-depth shows in x:
       - `usb-a-receptacle` (USB2_1, USB2_5, USB5_3, USB5_4, USB10_6, USB10_10, USB10_11), `usb-c-receptacle` (USB10_C2), `hdmi-receptacle` (HDMI) and `displayport-receptacle` (DISPLAYPORT), each [3.988, 0, 0] mm;
       - `rj45-jack` [3.656, 0, 0] mm (LAN);
       - `audio-jack-3p5`, all three insulators, [1.519, 0, 0] mm (LINE_IN, LINE_OUT, MIC_IN);
       - `flashback-button` [−1.139, 0, 0] mm (BIOS_FLASHBACK);
       - `q-antenna-connector` [0.38, 0, 0] mm (Q_ANT_A, Q_ANT_B).
   - `pin-header@1.0.0` is centred in all eleven golden combinations and every ASUS instance, the TPM among them. So the landmark work of Tasks 14–15 is unaffected, and the pilot measures no placement.
   - For Plan 5:
     - a 2.0.0 rear I/O component puts its origin at the housing centre, not the face, and its depth comes from the component frame;
     - a 2.0.0 M.2 socket's placement y is its half-height;
     - a 2.0.0 version of any component listed above must move its origin. (Task 8.)
8. **`variantObserved.sourceId` is a library source (spec §7.5: "which is what the photo shows").** A component lives in the library, and every component source must be a `lib:` ID. So the photo the variant was read from is imported with `library_source_import`, as Tasks 16 and 17 do. (Task 8.)
9. **The `restricted` default also applies to a local file (spec §7.4: "the licence defaults to `restricted`", under the URL option).** One default for both inputs is simpler, and it is already the rule for a receipt without a license. So `library_source_import` no longer requires `license` or `path`; it requires a `path` or a `url`. An import that gives a license behaves as before. (Task 9.)
10. **The structured `housingProfile` starts at 2.0.0, and `seenIn` lists library sources (spec §7.6: "`seenIn: [<sourceId or crop>]`").**
    - The released 1.0.0 components were reviewed before the rule, and the rules for components authored under the evidence rules start at 2.0.0 (§2.5). An earlier version may still give features, and they are then checked.
    - A component lives in the library, so, as in deviation 8, a crop is cited by importing it with `library_source_import`, and every `seenIn` entry is a `lib:` ID.
    - A named node must be in the GLB of every golden combination.
    - `component_release` does not check the features again: it reads the verdicts `component_review` wrote, as in deviation 3. (Task 10.)
11. **Spec §2.1 and §2.2 hold for every version (decision D2).** D2 starts the §7 component rules at 2.0.0, but the §2 policies are not limited by version.
    - So a release below 2.0.0 also refuses a dimension `source` of kind `reconstruction`, and a stated dimension `tier` above the tier that `DIMENSION_SOURCE_TIERS` gives its source kind.
    - Source kinds outside that table keep the M1 rules.
    - A released version is not checked again, because `releaseRecordIssues` does not re-run the sources gate. (Task 8.)
12. **Escapes and the rubric (spec §8).** (Task 11.)
    - **Keyed** (§8.4: "a component with landmarks or keying", and the rubric's `appliesWhen: keyed`):
      - An instance is keyed when its contract's `polarization.code` is neither `null` nor `'none'`, or when its component has landmarks for its params.
      - A component is keyed when any golden combination is.
      - An instance whose component cannot be resolved counts as keyed, so it is judged alone.
      - Every keyed check fails closed. An instance counts as keyed when part.json is missing or invalid, when it has no instance for the interface, when the instance's component is not a string, when the component resolves to no mating module, and when resolving it or its landmarks throws. `componentKeyed` counts a golden combination as keyed when reading its stated keying or its landmarks throws.
    - **Where the rubric applies:**
      - every new `part_review` instance verdict;
      - `component_review` from 2.0.0, as D2 has it. Answers given for an earlier version are checked.
      - Verdicts recorded before this task are not checked again (deviation 3).
    - **The `escapes` gate** runs for every target, right after `findings`, because any job can record an escape.
    - **The closing reviewer:**
      - The tool refuses a reviewer whose id is the `foundBy.id` of the escape.
      - Whether the prevention would have caught the defect is a process rule (§8.2). A separate reviewer agent judges it in Task 18.
      - A gate prevention must check the model. The `escapes` and `findings` gates only report defects already recorded, so `escape_close` refuses them as a prevention, and Tasks 13 and 18 never name them.
    - **A test prevention** is the name in a `test(...)` call of a `check-*.mjs` file in `skills/pc-part-reconstruction/scripts/` or `.claude/hooks/`, the directories of the nine checks. The closure records the file.
    - **Human feedback overrides agent verdicts (§8.5)** through the linked finding, and `effectiveVerdict` is unchanged. The linked finding caps the interface's tier. For a T1 feature, such as `pinLayout` or `keying`, it also blocks release, whatever the agent verdicts say.
    - **Evidence:** an escape keeps its `sourceIds` and `artifactFiles` as hash-bound evidence, `{sources, artifacts}`, as an observation does.
    - **`review-rubric.json` is not hook-protected.** An escape closed with a `rubric` prevention adds an item, and that change goes through a git commit and review, as a new gate or test does. Protecting the file would need a rubric-writing tool, which is out of scope.
13. **The features of the two escapes (spec §12, Plan 4 item 2.1, names the reports only).** An escape names one feature. (Task 13.)
    - **`escape-1` is on TPM `orientation`.** A header with its rows swapped, or turned, is what the landmark gate checks, and an orientation needs `measured.landmarks` for T0 (deviation 5).
    - **`escape-2` names `componentRef: sata-receptacle@1.0.0`**, which covers SATA6G_1 to SATA6G_4, with the feature `keying`.
      - The contracts state the keying "L-shaped slot" as verified, but the model has no key.
      - The latches are `retention`, a T2 feature. The escape's description names them, and the `housingProfile` features of `sata-receptacle@2.0.0` list them (Task 17).
      - `keying` is a T1 feature, so the linked findings block release.
    - **`foundBy` is `{type: 'human', id: 'user'}`** for both, because the user made both reports.
14. **The registration's board corners use the inch statement of ATX 2.2 §3.1 (spec §12, Plan 4 item 2.3: "using the ATX hole cross-check").** (Task 14.)
    - §3.1 gives the board as "12" wide by 9.6" deep (305mm x 244mm)". The corners of `front-top` are at 9.6 x 12 in, 243.84 x 304.8 mm, the size the kind rule holds in `ATX.boardIn`. The check points are `atxHoleCentres` for that board, so the corners and the holes come from one statement.
    - part.json's outline keeps 244 x 305 mm. The two statements are 0.16 and 0.2 mm apart, within the kind rule's 0.25 mm tolerance, and at most 1.2 px apart on the front photo.
    - The scratch run checked both statements with the same marks. Each passes the cross-check: with 244 x 305 mm the RMS is 1.00 px and the largest error 1.63 px; with 243.84 x 304.8 mm they are 0.90 px and 1.27 px, against a limit of 2 px.
    - All points and check points cite `lib:atx-specification-2-2`, the kind rule's own source. The job receipt `atx-spec`, which deviation 1 names, holds the same bytes.

## File Structure

New modules in `skills/pc-part-reconstruction/scripts/`, none of which loads three.js:
- `policies.mjs` (Task 1): the §2 policies as pure functions: `stampOf`, `stampIssues`, `independenceIssues`, `jobStamps`, `reconstructionIssues`, `DIMENSION_SOURCE_TIERS`, `derivedShapeTier` and `evidenceRulesApply`.
- `photo.mjs` (Task 2): `decodePng`, `gridStep`, `griddedCrop` and the `photo_crop` tool, `photoCrop`. Task 7 adds `drawMarks` for overlays.
- `observations.mjs` (Task 3): the `photo_observe` tool, `photoObserve`, and `readObservations`.
- `registration.mjs` (Task 4): `fitHomography`, `mmPerPx`, `crossCheck`, the `photo_register` tool, `photoRegister`, and `readRegistration`.
- `placements.mjs` (Task 5): `measureCorners`, the `placement_measure` tool, `placementMeasure`, and `placementIssues`, which the build runs. Task 8 adds the `photo_measure` tool, `photoMeasure`.
- `landmarks.mjs` (Task 6): `landmarkGate`, the §6.3 gate.
- `rubric.mjs` (Task 11): `loadRubric`, `applicableItems`, `rubricIssues` and `rubricBrief`, which also runs as `node rubric.mjs <target> <feature>`.
- `escapes.mjs` (Task 11): the `escape_record` and `escape_close` tools, `escapeRecord` and `escapeClose`, with `escapeState`, `escapesGate` and `escapeCounts`.

Modified gate engine:
- `agent-tools.mjs`: each task registers its tool; Task 2 extends `validateInput` with `number`, `boolean`, `object` and number-array inputs; Task 11 adds the escape counts to `part_next` and `handoff_export`.
- `build-job.mjs`: Task 4 reads appearance registrations; Task 5 runs `placementIssues`; Task 6 runs `landmarkGate`; Task 7 adds the `overlay` mode of `part_render`.
- `tiered-gates.mjs` and `tiers.mjs`: Task 6, the §6.4 orientation rule.
- `library.mjs`: Task 6 `componentLandmarks`; Task 8 the 2.0.0 rules (dimension table, shape tier, literal lint, `dims` for `mating.mjs`); Task 10 the structured `housingProfile`; Task 11 the component rubric.
- `sources.mjs`: Task 9, the URL option of `importLibrarySource`.
- `evidence-ledger.mjs`: Task 11, the `escape` entry type, and `appendLocked` exported, appending a list of entries in one write.
- `workflow.mjs`: Task 11, the `escapes` gate.
- `job-review.mjs`: Task 11, the rubric and one part per verdict.
- `test-library-fixture.mjs`: Task 5, `measureFixturePlacements`, so synthetic jobs measure their placements through the tools.

Generators, library and hook:
- `generators/shared/assemble.mjs`: Task 4, the optional `registrations` manifest key.
- `.claude/hooks/protect-evidence.mjs` and its check: `review/observations.json` (Task 3), `registrations/*.json` (Task 4), `measurements/placements.json` (Task 5) and `measurements/dimensions/*.json` (Task 8) in tiered jobs.

Documentation:
- `skills/pc-part-reconstruction/references/review-rubric.json` and `review-rubric.md` (Task 11).
- `AGENTS.md`, `PC_ASSET_WORKFLOW.md`, `skills/pc-part-reconstruction/SKILL.md`, `references/agent-loop.md` and `references/workflow.md` (Task 12).

Real data, in the pilot (Tasks 13–18):
- `jobs/motherboard/asus-b650e-max-gaming-wifi-w/`: ledger entries (escapes, linked findings, closures), `review/crops/`, `review/observations.json`, `registrations/front-top.json` and `review/overlays/`, all through the tools.
- `library/sources/index.json` and `store/sha256/**`: the two supplier drawings (`library_source_import` with `url`).
- `library/components/pin-header/2.0.0/` and `library/components/sata-receptacle/2.0.0/`: `component.json` and `mating.mjs`, then `golden/`, `review.json` and `release.json` through the tools.

## Task outline

Phase A, the workflow:
1. Policies: stamps, independence, the reconstruction refusal, source tiers and the 2.0.0 switch
2. `photo_crop`: PNG decoding and gridded crops
3. `photo_observe`: blind observations
4. `photo_register`: registrations with the observer cross-check
5. `placement_measure` and the placement citing rules
6. Landmarks and the landmark gate
7. Overlays: `part_render` mode `overlay`
8. Component dimensions, the literal lint and `photo_measure`
9. `library_source_import` with a URL
10. The structured `housingProfile`
11. Escapes, the review rubric and one part per verdict
12. Documentation

Phase B, the pilot on the ASUS job:

13. Record the user's reports as `escape-1` and `escape-2`
14. Register the front photo with the ATX hole cross-check
15. Blind landmark observations and the landmark gate on TPM and CHA_FAN2–4
16. `pin-header@2.0.0` from a supplier drawing
17. `sata-receptacle@2.0.0` from a supplier drawing
18. Close the escapes and the release attempt

---

### Task 1: Policies: stamps, independence, the reconstruction refusal, source tiers and the 2.0.0 switch

Spec §2 states five policies "enforced by the tools". This task writes them once, as pure functions in `policies.mjs`, so every later tool and gate shares one rule:
- **Stamps and independence (§2.3).** A stamp is `{type, id, session, role}`. `jobStamps` reads every stamp in a job's tool-written evidence files, and `independenceIssues` refuses an observer whose id or session matches an author, and the reverse. Tasks 3, 4, 5 and 8 call them.
- **No earlier model (§2.1).** `reconstructionIssues` names every cited source of kind `reconstruction`. This task applies it to part.json instance positions in the measured gate (decision D3): the job still builds, the measured gate fails, and the placement counts as T0. Tasks 4 and 8 apply it to registration points and component dimensions.
- **Source tiers (§2.2).** `DIMENSION_SOURCE_TIERS` and `derivedShapeTier`, which Task 8 uses.
- **Fresh versions (§2.5).** `evidenceRulesApply(version)` is true from major version 2 (decision D2), which Tasks 8 and 10 use.
- **Blind observation (§2.4)** is a process rule. Tools support it because `photo_crop` (Task 2) needs only a pixel box; the observer briefs in Tasks 14 and 15 carry the rule.

Effect on the ASUS job: every one of its 77 instances cites the `e48523c-registration` receipt, of kind `reconstruction`, for its position, so its measured gate goes from pass to 77 issues. That is the honest state: every placement was copied from the old model. Its release was already refused.

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/policies.mjs`
- Modify: `skills/pc-part-reconstruction/scripts/build-job.mjs` (an import, `placementPolicy`, and three lines in `buildGates`)
- Test: `skills/pc-part-reconstruction/scripts/check-tiers.mjs`, `skills/pc-part-reconstruction/scripts/check-build.mjs`

**Interfaces:**
- Consumes: nothing new.
- Produces, in `policies.mjs`:
  - `ROLES = ['author', 'observer']`, `RECONSTRUCTION = 'reconstruction'`
  - `stampOf({agent, session}, role)` → `{type: 'agent', id, session, role}`
  - `stampIssues(stamp, role)` → `string[]`
  - `STAMP_FILES = ['registrations/', 'measurements/placements.json', 'measurements/dimensions/', 'review/observations.json']`
  - `jobStamps(root)` → `Promise<[{type, id, session, role, file}]>`; it throws on a stamp file that is not JSON, and missing files hold no stamps
  - `independenceIssues(stamp, stamps)` → `string[]`
  - `reconstructionIssues(sourceIds, receipts: [{id, kind}], what)` → `string[]`, each `'<what> cites <id>, a reconstruction; no earlier model counts as evidence for a position, an orientation or a dimension'`
  - `DIMENSION_SOURCE_TIERS`, `derivedShapeTier(kinds: string[])` → `{tier: 'T1'|'T2'|null, issues}`
  - `EVIDENCE_RULES_MAJOR = 2`, `evidenceRulesApply(version)` → boolean
- Produces, in `build-job.mjs`: `placementPolicy(resolved)` → `{issues, failed: [instance IDs]}`, called by `buildGates`. Task 5 replaces it with `placementIssues` from `placements.mjs`.

- [ ] **Step 1: Write the failing policy tests**

In `skills/pc-part-reconstruction/scripts/check-tiers.mjs`, add these imports after the `./transform.mjs` import:

```js
import {mkdtemp, mkdir, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {stampOf, stampIssues, independenceIssues, jobStamps, reconstructionIssues, DIMENSION_SOURCE_TIERS, derivedShapeTier, evidenceRulesApply} from './policies.mjs';
```

Add these tests immediately before the final `console.log` line:

```js
await test('Stamps record a role, and an observer who shares an id or a session with an author is refused, and the reverse', async () => {
  const author = stampOf({agent: 'synthetic-author', session: 'synthetic-session-a'}, 'author');
  assert.deepEqual(author, {type: 'agent', id: 'synthetic-author', session: 'synthetic-session-a', role: 'author'});
  assert.deepEqual(stampIssues(author, 'author'), []);
  assert.deepEqual(stampIssues({...author, session: ' '}, 'observer'), ['stamp session must be a nonempty string', 'stamp role must be observer']);
  // A SYNTHETIC job: one registration by the author, one observation by a separate observer.
  const root = await mkdtemp(path.join(tmpdir(), 'pc-policy-test-'));
  await mkdir(path.join(root, 'registrations'));
  await mkdir(path.join(root, 'review'));
  await writeFile(path.join(root, 'registrations', 'front-top.json'), JSON.stringify({id: 'front-top', author}));
  const observer = stampOf({agent: 'synthetic-observer', session: 'synthetic-session-b'}, 'observer');
  await writeFile(path.join(root, 'review', 'observations.json'), JSON.stringify({observations: [{id: 'observation-1', observer}]}));
  const stamps = await jobStamps(root);
  assert.deepEqual(stamps.map(s => [s.role, s.id, s.file]), [['author', 'synthetic-author', 'registrations/front-top.json'], ['observer', 'synthetic-observer', 'review/observations.json']]);
  assert.deepEqual(independenceIssues(observer, stamps), []);
  // Bypass attempts: the author observing, and an author reusing the observer's session.
  assert.deepEqual(independenceIssues({...author, role: 'observer'}, stamps), ['The observer shares id synthetic-author with the author stamp in registrations/front-top.json; an observer must be a separate agent with its own session']);
  assert.deepEqual(independenceIssues(stampOf({agent: 'synthetic-other', session: 'synthetic-session-b'}, 'author'), stamps), ['The author shares session synthetic-session-b with the observer stamp in review/observations.json; an author must be a separate agent with its own session']);
  assert.deepEqual(await jobStamps(await mkdtemp(path.join(tmpdir(), 'pc-policy-empty-'))), []);
  await writeFile(path.join(root, 'review', 'observations.json'), '{not json');
  await assert.rejects(jobStamps(root), /observations\.json is not valid JSON/);
});

await test('A reconstruction source is refused as evidence, dimension sources give tiers, and the evidence rules start at 2.0.0', async () => {
  const receipts = [{id: 'front', kind: 'manufacturer_photo'}, {id: 'old-model', kind: 'reconstruction'}];
  assert.deepEqual(reconstructionIssues(['front', 'old-model'], receipts, 'TPM position'), ['TPM position cites old-model, a reconstruction; no earlier model counts as evidence for a position, an orientation or a dimension']);
  assert.deepEqual(reconstructionIssues(['front'], receipts, 'TPM position'), []);
  assert.deepEqual(reconstructionIssues(undefined, receipts, 'TPM position'), []);
  assert.deepEqual(DIMENSION_SOURCE_TIERS, {manufacturer_drawing: 'T2', manufacturer_cad: 'T2', standard: 'T2', physical_measurement: 'T1'});
  assert.deepEqual(derivedShapeTier(['manufacturer_drawing', 'standard']), {tier: 'T2', issues: []});
  assert.deepEqual(derivedShapeTier(['manufacturer_drawing', 'physical_measurement']), {tier: 'T1', issues: []});
  assert.deepEqual(derivedShapeTier(['reconstruction']).issues, ['a reconstruction source gives no dimension tier; use manufacturer_drawing, manufacturer_cad, standard, physical_measurement']);
  assert.equal(derivedShapeTier([]).tier, null);
  assert.deepEqual(['1.0.0', '1.9.9', '2.0.0', '10.1.0'].map(evidenceRulesApply), [false, false, true, true]);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `node skills/pc-part-reconstruction/scripts/check-tiers.mjs`
Expected: no `PASS` lines; `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../scripts/policies.mjs' imported from .../scripts/check-tiers.mjs`; exit code 1.

- [ ] **Step 3: Write `policies.mjs`**

Create `skills/pc-part-reconstruction/scripts/policies.mjs`:

```js
// The evidence policies of the workflow-produced evidence design (spec §2), as pure functions the tools and gates share.
// - No earlier model counts as evidence: a `reconstruction` source never backs a position, an orientation or a dimension.
// - Dimensions take their tier from their source kind, and a component's shape tier is the lowest of them.
// - Independence: the author of placements and registrations is never the observer of landmarks or check points.
// - Fresh versions: components authored under these rules start at 2.0.0.
// No three.js: tools import this module.
import path from 'node:path';
import {readFile, readdir} from 'node:fs/promises';

export const ROLES = ['author', 'observer'];
export const RECONSTRUCTION = 'reconstruction';

// A tool's stamp: who made the fact, in which session, in which role. Tools are called by agents, so type is 'agent'.
export function stampOf({agent, session}, role) {
  return {type: 'agent', id: agent, session, role};
}

export function stampIssues(stamp, role) {
  const issues = [];
  if (!ROLES.includes(role)) issues.push('role must be ' + ROLES.join(' or '));
  if (!['agent', 'human'].includes(stamp?.type)) issues.push('stamp type must be agent or human');
  for (const key of ['id', 'session']) if (typeof stamp?.[key] !== 'string' || !stamp[key].trim()) issues.push('stamp ' + key + ' must be a nonempty string');
  if (stamp?.role !== role) issues.push('stamp role must be ' + role);
  return issues;
}

// The job files that carry tool stamps, relative to the job root. A directory entry covers its *.json files.
export const STAMP_FILES = ['registrations/', 'measurements/placements.json', 'measurements/dimensions/', 'review/observations.json'];

// Every stamp held anywhere in a JSON value, as {type, id, session, role}.
function stampsIn(value, found = []) {
  if (Array.isArray(value)) value.forEach(v => stampsIn(v, found));
  else if (value && typeof value === 'object') {
    if (ROLES.includes(value.role) && typeof value.id === 'string' && typeof value.session === 'string') found.push({type: value.type, id: value.id, session: value.session, role: value.role});
    for (const child of Object.values(value)) stampsIn(child, found);
  }
  return found;
}

async function readJsonIfPresent(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw Error(file + ' is not valid JSON: ' + e.message);
  }
}

// Every stamp in a job's tool-written evidence files: [{type, id, session, role, file}]. Missing files hold none.
export async function jobStamps(root) {
  const stamps = [];
  for (const entry of STAMP_FILES) {
    const files = [];
    if (entry.endsWith('/')) {
      const names = await readdir(path.join(root, entry)).catch(e => (e.code === 'ENOENT' ? [] : Promise.reject(e)));
      files.push(...names.filter(n => n.endsWith('.json')).sort().map(n => entry + n));
    } else files.push(entry);
    for (const file of files) {
      const value = await readJsonIfPresent(path.join(root, file));
      if (value !== null) for (const stamp of stampsIn(value)) stamps.push({...stamp, file});
    }
  }
  return stamps;
}

// Independence (spec §2.3): an observer whose id or session matches any author in the job is refused, and the reverse.
export function independenceIssues(stamp, stamps) {
  const other = stamp.role === 'observer' ? 'author' : 'observer';
  const issues = [];
  for (const s of stamps.filter(s => s.role === other)) {
    const same = s.id === stamp.id ? 'id ' + s.id : s.session === stamp.session ? 'session ' + s.session : null;
    if (same) issues.push('The ' + stamp.role + ' shares ' + same + ' with the ' + other + ' stamp in ' + s.file + '; an ' + stamp.role + ' must be a separate agent with its own session');
  }
  return [...new Set(issues)];
}

// No earlier model counts as evidence (spec §2.1). sourceIds: the IDs cited; receipts: [{id, kind}] job receipts or
// library sources. what: the claim, such as 'TPM position' or 'registration point A'.
export function reconstructionIssues(sourceIds, receipts, what) {
  const kinds = new Map(receipts.map(r => [r.id, r.kind]));
  return (Array.isArray(sourceIds) ? sourceIds : [])
    .filter(id => kinds.get(id) === RECONSTRUCTION)
    .map(id => what + ' cites ' + id + ', a reconstruction; no earlier model counts as evidence for a position, an orientation or a dimension');
}

// Source order for dimensions (spec §2.2): the tier each source kind gives a dimension.
export const DIMENSION_SOURCE_TIERS = {manufacturer_drawing: 'T2', manufacturer_cad: 'T2', standard: 'T2', physical_measurement: 'T1'};
const TIER_ORDER = ['T0', 'T1', 'T2', 'T3'];

// A component's shape tier: the lowest tier among its dimensions. kinds: [source kind of each dimension's source].
// Returns {tier, issues}; tier is null when there are no dimensions or a source kind gives no tier.
export function derivedShapeTier(kinds) {
  if (!kinds.length) return {tier: null, issues: ['a component needs at least one sourced dimension to have a shape tier']};
  const issues = kinds.filter(kind => !DIMENSION_SOURCE_TIERS[kind]).map(kind => 'a ' + kind + ' source gives no dimension tier; use ' + Object.keys(DIMENSION_SOURCE_TIERS).join(', '));
  if (issues.length) return {tier: null, issues: [...new Set(issues)]};
  const lowest = kinds.map(kind => TIER_ORDER.indexOf(DIMENSION_SOURCE_TIERS[kind])).reduce((a, b) => Math.min(a, b));
  return {tier: TIER_ORDER[lowest], issues: []};
}

// Fresh versions (spec §2.5): the evidence rules apply from major version 2.
export const EVIDENCE_RULES_MAJOR = 2;
export const evidenceRulesApply = version => Number.parseInt(String(version).split('.')[0], 10) >= EVIDENCE_RULES_MAJOR;
```

Run: `node skills/pc-part-reconstruction/scripts/check-tiers.mjs`
Expected: `18 tier and measured-check tests passed; all fixtures are synthetic.`; exit code 0.

- [ ] **Step 4: Write the failing measured-gate test**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, add this test immediately before the final `console.log` line. FAN1 cites a SYNTHETIC receipt of kind `reconstruction` beside its photo:

```js
await test('A position citing a reconstruction is a measured issue, and its placement counts as T0', async () => {
  const part = syntheticPart();
  part.instances[1].evidence.position.sources = ['front', 'old-model'];
  const job = await createBuildJob(released, {part});
  await writeFile(path.join(job, 'references', 'old-model.json'), 'SYNTHETIC earlier model registration; not evidence');
  await runWorkflow('attach-source', job, {id: 'old-model', kind: 'reconstruction', file: 'references/old-model.json', locator: 'SYNTHETIC earlier model'});
  const built = await runBuild(job);
  assert.equal(built.built, true);
  const gates = await gatesOf(job);
  assert.equal(issuesOf(gates, 'measured'), 'FAN1 position cites old-model, a reconstruction; no earlier model counts as evidence for a position, an orientation or a dimension');
  assert.deepEqual(gates.measured.FAN1, {contacts: 'pass', frames: 'pass', placement: 'fail'});
  assert.equal(gates.measured.JHDR1.placement, undefined);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 59 `PASS` lines, then `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal`, because the measured issues are empty; exit code 1.

- [ ] **Step 5: Apply the policy to instance positions**

In `skills/pc-part-reconstruction/scripts/build-job.mjs`, add after `import {imageInfo} from './image-info.mjs';`:

```js
import {reconstructionIssues} from './policies.mjs';
```

Insert directly before the comment line `// The library, measured and rebuild gates of a generated job. Never throws: when the build cannot run, all`:

```js
// The evidence rules for instance positions. No earlier model counts as evidence (spec §2.1): a position citing a
// reconstruction is a measured issue, and its placement counts as T0. Returns {issues, failed: [instance IDs]}.
function placementPolicy(resolved) {
  const issues = [], failed = [];
  for (const instance of resolved.part.instances) {
    const found = reconstructionIssues(instance.evidence?.position?.sources, resolved.sources, instance.id + ' position');
    if (!found.length) continue;
    issues.push(...found);
    failed.push(instance.id);
  }
  return {issues, failed};
}

```

In `buildGates`, directly after the closing brace of the `if (measured.geometry) {` block (the block that ends with the `kind.placement` loop), insert:

```js
  const policy = placementPolicy(resolved);
  measured.issues.push(...policy.issues);
  for (const id of policy.failed) if (measured.byInterface[id]) measured.byInterface[id].placement = 'fail';
```

`tieredGates` already counts a placement of `'fail'` as T0 (Plan 3, Task 21).

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `60 generator and build tests passed; all parts, components and sources are synthetic.`; exit code 0.

- [ ] **Step 6: Read the effect on the ASUS job**

This reads the gates without writing anything; unlike `part_verify`, `audit` adds no ledger entry.

```bash
node --input-type=module -e "
import {readFileSync} from 'node:fs';
import {audit} from './skills/pc-part-reconstruction/scripts/workflow.mjs';
const job = 'jobs/motherboard/asus-b650e-max-gaming-wifi-w';
const report = await audit(job, JSON.parse(readFileSync(job + '/workflow.json', 'utf8')));
console.log(report.gates.map(g => g.id + ':' + g.status + ':' + g.issues.length).join(' '));
console.log(report.gates.find(g => g.id === 'measured').issues.find(i => i.startsWith('TPM')));
"
```

Expected:
```
identity:pass:0 references:pass:0 inventory:fail:1 semantics:pass:0 format:unknown:1 model:pass:0 review:fail:3 knowledge:pass:0 appearance:pass:0 findings:fail:4 library:fail:6 measured:fail:77 rebuild:pass:0 tiers:fail:96
TPM position cites e48523c-registration, a reconstruction; no earlier model counts as evidence for a position, an orientation or a dimension
```

Before this task the measured gate passed with 0 issues; every other gate is unchanged.

- [ ] **Step 7: Run every check**

Run the nine checks from Global Constraints.
Expected: 73, 27, 24, 40, 42, 18, 18, 60, 10, which is 312 in all.

- [ ] **Step 8: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/policies.mjs skills/pc-part-reconstruction/scripts/build-job.mjs skills/pc-part-reconstruction/scripts/check-tiers.mjs skills/pc-part-reconstruction/scripts/check-build.mjs
git commit -m "feat: the evidence policies: stamps and independence, no reconstruction as position evidence, dimension source tiers and the 2.0.0 switch"
```

### Task 2: `photo_crop`: PNG decoding and gridded crops

Spec §3. Every marking step reads its coordinates off a gridded crop: registration corners, placement corners, landmarks, check points and photo measurements. `photo_crop` takes a PNG photo receipt and a pixel box and writes `review/crops/<sourceId>-<x0>-<y0>-<x1>-<y1>.png`:
- enlarged by a whole factor to at least 480 px on its longer side, each photo pixel a square block;
- grid lines every N full-image pixels, N being the first of 5, 10, 20 and 50 that shows at most 30 lines along the longer side, which must then show at least 8;
- the line coordinates in full-image pixels along the top and left edges, in a 3 × 5 digit font drawn by the tool.

**Pixel convention.** Photo coordinates are continuous: pixel (i, j) covers [i, i+1) × [j, j+1), and a grid line at N marks the left or top edge of pixel N. Every later tool uses this convention.

**Determinism.** Decoding uses `node:zlib`, encoding uses `encodePng` from `render.mjs`, and any alpha is composited over white with integer rounding, so the same photo and box always give the same bytes. The tool reads 8-bit, non-interlaced PNGs (grey, grey with alpha, RGB, RGBA and palette), which covers the ASUS photos (8-bit RGBA) and the synthetic test PNGs; a JPEG is refused with the spec's message `'photo_crop reads PNG photos only'`.

The tool also lists each crop in `review/crops/index.json` (file, source, source sha256, box, grid step, scale, crop sha256). `photo_observe` (Task 3) uses the index to check that an observation was read from a crop of the same photo.

The tool catalog gains its first non-string inputs, so `validateInput` learns integer, number, boolean and object values, and arrays of them, with `minItems` and `maxItems`. Its existing messages are kept.

Measured in the scratch run on the ASUS front photo (2000 × 2000 RGBA): the crop `[674, 881, 774, 1021]` around TPM took 0.2 s, has grid step 5 and scale 4, is 448 × 576 px, and shows the header's left column of 7 pins and right column of 6 pins, with the gap at the lower right. Task 15 uses this crop.

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/photo.mjs`
- Modify:
  - `skills/pc-part-reconstruction/scripts/agent-tools.mjs`: the `photo_crop` tool and `checkValue`
  - `skills/pc-part-reconstruction/scripts/test-fidelity-fixture.mjs`: `drawnPng`, a synthetic photo drawn from rectangles
  - `skills/pc-part-reconstruction/references/agent-loop.md`: the new section "Workflow-produced evidence", with `photo_crop`
- Test: `skills/pc-part-reconstruction/scripts/check-geometry.mjs`, `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`

**Interfaces:**
- Consumes: `encodePng(width, height, rgb)` from `render.mjs`; `receiptBytes(root, receipt, roots)` from `sources.mjs`; `imageInfo` from `image-info.mjs`.
- Produces, in `photo.mjs`:
  - `decodePng(bytes)` → `{width, height, rgb}` (RGB, 3 bytes per pixel)
  - `GRID_STEPS = [5, 10, 20, 50]`, `MIN_LINES = 8`, `MAX_LINES = 30`, `MIN_CROP_PX = 480`
  - `gridLines(from, to, step)` → the multiples of `step` in `[from, to)`
  - `gridStep([x0, y0, x1, y1])` → step; throws `'boxPx is too large…'` or `'boxPx is too small…'`
  - `LABEL_MARGIN = {left: 48, top: 16}`
  - `griddedCrop(photo, box, step, scale)` → `{width, height, rgb, toCrop([x, y]) → [cx, cy]}`
  - `CROP_DIR = 'review/crops'`, `CROP_INDEX = 'review/crops/index.json'`
  - `cropIndex(root)` → `Promise<Map<file, {file, sourceId, sourceSha256, boxPx, gridStepPx, scale, sha256, widthPx, heightPx}>>`
  - `photoReceipt(root, sourceId, roots)` → `Promise<{state, receipt, bytes}>`; refuses unknown, non-photo and non-PNG receipts
  - `photoCrop(root, {sourceId, boxPx, scale}, roots)` → the crop record plus a `note`
- Produces, in `test-fidelity-fixture.mjs`: `drawnPng(width, height, rects: [{box: [x0, y0, x1, y1], color: [r, g, b]}], background = [235, 235, 230])` → PNG bytes.
- Produces, in `agent-tools.mjs`: the tool `photo_crop {job, sourceId, boxPx: integer[4], scale?: integer 1–64}`; the helper `integers(description, minItems, maxItems)`; `checkValue(key, value, schema)`, which later tasks' schemas rely on for `number`, `boolean`, `object` and arrays of objects or numbers.

- [ ] **Step 1: Write the failing decoder and grid tests**

In `skills/pc-part-reconstruction/scripts/check-geometry.mjs`, add after `import {imageInfo} from './image-info.mjs';`. The file already has a local test helper named `decodePng`, so the tool's decoder is imported as `decodePhoto`:

```js
import {deflateSync} from 'node:zlib';
import {decodePng as decodePhoto, gridStep, gridLines, griddedCrop, LABEL_MARGIN} from './photo.mjs';
import {hash} from './job-files.mjs';
```

Add immediately before the final `console.log` line:

```js
// A SYNTHETIC PNG written byte by byte: one filter byte per row, then the row's samples.
function pngOf(width, height, color, rows, {depth = 8, interlace = 0, palette = null} = {}) {
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'latin1');
    data.copy(out, 8);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = depth;
  header[9] = color;
  header[12] = interlace;
  const raw = Buffer.concat(rows.map(([filter, ...samples]) => Buffer.from([filter, ...samples])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), ...(palette ? [chunk('PLTE', Buffer.from(palette))] : []), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

await test('decodePng reads 8-bit grey, RGB, RGBA and palette PNGs with every row filter, and refuses JPEG, 16-bit and interlaced files', async () => {
  const rgb = Buffer.from([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]);
  assert.deepEqual(decodePhoto(encodePng(2, 2, rgb)), {width: 2, height: 2, rgb});
  // Grey rows with the Sub and Up filters: 5, 9 then 5 + 2, 9 + 3.
  assert.deepEqual([...decodePhoto(pngOf(2, 2, 0, [[1, 5, 4], [2, 2, 3]])).rgb], [5, 5, 5, 9, 9, 9, 7, 7, 7, 12, 12, 12]);
  // RGBA composites over white: alpha 0 is white, and black at alpha 128 is a mid grey.
  const rgba = decodePhoto(pngOf(2, 2, 6, [[0, 200, 0, 0, 255, 0, 0, 0, 0], [0, 0, 0, 0, 128, 255, 255, 255, 255]]));
  assert.deepEqual([...rgba.rgb], [200, 0, 0, 255, 255, 255, 127, 127, 127, 255, 255, 255]);
  // The Average and Paeth filters on a grey second row under 10, 20.
  const average = decodePhoto(pngOf(2, 2, 0, [[0, 10, 20], [3, 4, 6]]));
  assert.deepEqual([average.rgb[6], average.rgb[9]], [9, 20]);
  const paeth = decodePhoto(pngOf(2, 2, 0, [[0, 10, 20], [4, 1, 1]]));
  assert.deepEqual([paeth.rgb[6], paeth.rgb[9]], [11, 21]);
  assert.deepEqual([...decodePhoto(pngOf(2, 1, 3, [[0, 1, 0]], {palette: [0, 0, 0, 9, 8, 7]})).rgb], [9, 8, 7, 0, 0, 0]);
  assert.throws(() => decodePhoto(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0])), /photo_crop reads PNG photos only/);
  assert.throws(() => decodePhoto(pngOf(1, 1, 0, [[0, 0, 0]], {depth: 16})), /8-bit, non-interlaced PNG photos only/);
  assert.throws(() => decodePhoto(pngOf(1, 1, 0, [[0, 0]], {interlace: 1})), /8-bit, non-interlaced PNG photos only/);
});

await test('A gridded crop shows 8 to 30 grid lines every 5, 10, 20 or 50 px, with its rulers in full-image pixels', async () => {
  assert.deepEqual(gridLines(1003, 1030, 10), [1010, 1020]);
  assert.deepEqual([[0, 0, 140, 60], [654, 881, 794, 1021], [0, 0, 400, 100], [0, 0, 1500, 10]].map(gridStep), [5, 5, 20, 50]);
  assert.throws(() => gridStep([0, 0, 30, 30]), /too small for a gridded crop: 30 px shows fewer than 8 lines every 5 px/);
  assert.throws(() => gridStep([0, 0, 1600, 10]), /too large for a gridded crop/);
  // SYNTHETIC photo: a 60 x 40 grey field with one black pixel at (25, 15).
  const width = 60, height = 40, pixels = Buffer.alloc(width * height * 3, 200);
  pixels.fill(0, (15 * width + 25) * 3, (15 * width + 25) * 3 + 3);
  const photo = {width, height, rgb: pixels};
  const crop = griddedCrop(photo, [10, 5, 55, 40], 5, 11);
  assert.deepEqual([crop.width, crop.height], [LABEL_MARGIN.left + 45 * 11, LABEL_MARGIN.top + 35 * 11]);
  const at = ([x, y]) => [...crop.rgb.subarray((y * crop.width + x) * 3, (y * crop.width + x) * 3 + 3)];
  // The black pixel's enlarged block starts at its full-image corner, and a grid line marks the edge of pixel 25.
  const [cx, cy] = crop.toCrop([25, 15]);
  assert.deepEqual([cx, cy], [LABEL_MARGIN.left + 165, LABEL_MARGIN.top + 110]);
  assert.deepEqual(at([cx, cy + 3]), [255, 0, 255]);
  assert.deepEqual(at([cx + 5, cy + 5]), [0, 0, 0]);
  assert.deepEqual(at([cx - 5, cy + 5]), [200, 200, 200]);
  // The label of column 25 is drawn in black in the top margin, to the right of its line.
  let ink = 0;
  for (let y = 0; y < LABEL_MARGIN.top; y++) for (let x = cx; x < cx + 24; x++) if (at([x, y])[0] === 0) ink++;
  assert.ok(ink > 20, 'the top ruler labels column 25');
  const again = griddedCrop(photo, [10, 5, 55, 40], 5, 11);
  assert.equal(hash(encodePng(again.width, again.height, again.rgb)), hash(encodePng(crop.width, crop.height, crop.rgb)));
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-geometry.mjs`
Expected: no `PASS` lines; `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../scripts/photo.mjs' imported from .../scripts/check-geometry.mjs`; exit code 1.

- [ ] **Step 2: Write `photo.mjs`**

Create `skills/pc-part-reconstruction/scripts/photo.mjs`:

```js
// Photo crops with a pixel grid (spec §3). An agent reads coordinates off the rulers of a gridded crop; no step of the
// workflow detects anything in an image by itself. PNG decoding uses node:zlib and encoding uses render.mjs, so the
// same photo and box always give the same bytes. No three.js and no macOS sips.
import {mkdir} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';
import {confined, hash, json, save, saveBytes, withFileLock} from './job-files.mjs';
import {encodePng} from './render.mjs';
import {imageInfo} from './image-info.mjs';
import {receiptBytes} from './sources.mjs';

const CHANNELS = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4};

// Decode an 8-bit, non-interlaced PNG to RGB, compositing any alpha over white. Returns {width, height, rgb}.
export function decodePng(bytes) {
  if (imageInfo(bytes)?.format !== 'png') throw Error('photo_crop reads PNG photos only');
  let offset = 8, header = null, palette = null;
  const data = [];
  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset), type = bytes.toString('latin1', offset + 4, offset + 8);
    const body = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') header = {width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlace: body[12]};
    else if (type === 'PLTE') palette = body;
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    offset += 12 + length;
  }
  if (!header || header.depth !== 8 || !(header.color in CHANNELS) || header.interlace !== 0) throw Error('photo_crop reads 8-bit, non-interlaced PNG photos only');
  if (header.color === 3 && !palette) throw Error('A palette PNG needs a PLTE chunk');
  const {width, height, color} = header, channels = CHANNELS[color], stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  if (raw.length < (stride + 1) * height) throw Error('PNG image data is shorter than its header says');
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = y * stride, previous = row - stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? pixels[row + i - channels] : 0;
      const b = y > 0 ? pixels[previous + i] : 0;
      const c = y > 0 && i >= channels ? pixels[previous + i - channels] : 0;
      let value = line[i];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw Error('PNG row ' + y + ' has unknown filter ' + filter);
      pixels[row + i] = value & 0xff;
    }
  }
  const rgb = Buffer.alloc(width * height * 3);
  const over = (value, alpha) => Math.round((value * alpha + 255 * (255 - alpha)) / 255);
  for (let p = 0; p < width * height; p++) {
    const s = p * channels;
    let r, g, b, alpha = 255;
    if (color === 0 || color === 4) {
      r = g = b = pixels[s];
      if (color === 4) alpha = pixels[s + 1];
    } else if (color === 3) {
      const entry = pixels[s] * 3;
      [r, g, b] = [palette[entry], palette[entry + 1], palette[entry + 2]];
    } else {
      [r, g, b] = [pixels[s], pixels[s + 1], pixels[s + 2]];
      if (color === 6) alpha = pixels[s + 3];
    }
    rgb[p * 3] = over(r, alpha);
    rgb[p * 3 + 1] = over(g, alpha);
    rgb[p * 3 + 2] = over(b, alpha);
  }
  return {width, height, rgb};
}

// Grid steps in full-image pixels. A crop shows between MIN_LINES and MAX_LINES lines along its longer side.
export const GRID_STEPS = [5, 10, 20, 50];
export const MIN_LINES = 8, MAX_LINES = 30;
export const MIN_CROP_PX = 480;

// Grid lines at multiples of step inside [from, to): the full-image coordinates, each marking a pixel's left or top edge.
export const gridLines = (from, to, step) => {
  const lines = [];
  for (let c = Math.ceil(from / step) * step; c < to; c += step) lines.push(c);
  return lines;
};

// The grid step for a box: the smallest step that shows at most MAX_LINES lines along the longer side, which must then
// show at least MIN_LINES. Throws when no step fits.
export function gridStep([x0, y0, x1, y1]) {
  const [from, to] = x1 - x0 >= y1 - y0 ? [x0, x1] : [y0, y1];
  const step = GRID_STEPS.find(s => gridLines(from, to, s).length <= MAX_LINES);
  if (!step) throw Error('boxPx is too large for a gridded crop: ' + (to - from) + ' px shows more than ' + MAX_LINES + ' lines even every ' + GRID_STEPS.at(-1) + ' px; crop a smaller box');
  if (gridLines(from, to, step).length < MIN_LINES) throw Error('boxPx is too small for a gridded crop: ' + (to - from) + ' px shows fewer than ' + MIN_LINES + ' lines every ' + step + ' px; crop a larger box');
  return step;
}

// A 3 x 5 digit font, drawn at FONT_SCALE: one string of 15 bits per digit, row by row.
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
const FONT_SCALE = 2, ADVANCE = 4 * FONT_SCALE, GLYPH_HEIGHT = 5 * FONT_SCALE;
export const LABEL_MARGIN = {left: 6 * ADVANCE, top: GLYPH_HEIGHT + 6};
const GRID = [255, 0, 255], INK = [0, 0, 0], PAPER = [255, 255, 255];

function setPixel(image, x, y, color) {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return;
  const i = (y * image.width + x) * 3;
  image.rgb[i] = color[0];
  image.rgb[i + 1] = color[1];
  image.rgb[i + 2] = color[2];
}

function drawText(image, text, x, y, color = INK) {
  [...text].forEach((ch, k) => {
    const glyph = DIGITS[Number(ch)];
    for (let row = 0; row < 5; row++) for (let col = 0; col < 3; col++) {
      if (glyph[row * 3 + col] !== '1') continue;
      for (let dy = 0; dy < FONT_SCALE; dy++) for (let dx = 0; dx < FONT_SCALE; dx++) setPixel(image, x + k * ADVANCE + col * FONT_SCALE + dx, y + row * FONT_SCALE + dy, color);
    }
  });
}

// The crop image of box [x0, y0, x1, y1] from a decoded photo: each pixel enlarged scale times, with grid lines every
// step full-image pixels and their full-image coordinates along the top and left edges. Returns {width, height, rgb,
// toCrop}, where toCrop maps a full-image point [x, y] to crop pixels; encode it with encodePng.
export function griddedCrop(photo, [x0, y0, x1, y1], step, scale) {
  const left = LABEL_MARGIN.left, top = LABEL_MARGIN.top;
  const width = left + (x1 - x0) * scale, height = top + (y1 - y0) * scale;
  const image = {width, height, rgb: Buffer.alloc(width * height * 3, 255)};
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const s = (y * photo.width + x) * 3, color = [photo.rgb[s], photo.rgb[s + 1], photo.rgb[s + 2]];
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) setPixel(image, left + (x - x0) * scale + dx, top + (y - y0) * scale + dy, color);
  }
  const toCrop = ([x, y]) => [left + (x - x0) * scale, top + (y - y0) * scale];
  const columns = gridLines(x0, x1, step), rows = gridLines(y0, y1, step);
  for (const c of columns) for (let y = top; y < height; y++) setPixel(image, toCrop([c, y0])[0], y, GRID);
  for (const r of rows) for (let x = left; x < width; x++) setPixel(image, x, toCrop([x0, r])[1], GRID);
  // Label every line, or every few lines where the labels would touch.
  const longest = String(Math.max(x1, y1)).length * ADVANCE;
  const every = Math.max(1, Math.ceil((longest + ADVANCE) / (step * scale)));
  for (const c of columns.filter(c => (c / step) % every === 0)) drawText(image, String(c), toCrop([c, y0])[0] + 2, 3);
  const everyRow = Math.max(1, Math.ceil((GLYPH_HEIGHT + 4) / (step * scale)));
  for (const r of rows.filter(r => (r / step) % everyRow === 0)) drawText(image, String(r), left - 4 - String(r).length * ADVANCE, toCrop([x0, r])[1] + 2);
  return {...image, toCrop};
}

export const CROP_DIR = 'review/crops', CROP_INDEX = 'review/crops/index.json';

// The crop records photo_crop wrote, by file: {file, sourceId, sourceSha256, boxPx, gridStepPx, scale, sha256, widthPx, heightPx}.
export async function cropIndex(root) {
  try {
    const index = await json(await confined(root, CROP_INDEX));
    return new Map((index.crops ?? []).map(c => [c.file, c]));
  } catch {
    return new Map();
  }
}

// The receipt and bytes of a photo receipt. Only PNG photos can be cropped.
export async function photoReceipt(root, sourceId, roots) {
  const state = await json(await confined(root, 'workflow.json'));
  const receipt = (state.sources ?? []).find(s => s.id === sourceId);
  if (!receipt) throw Error('Unknown source receipt ' + sourceId);
  if (receipt.kind !== 'manufacturer_photo') throw Error(sourceId + ' is a ' + receipt.kind + ' receipt, not a manufacturer_photo');
  const bytes = await receiptBytes(root, receipt, roots);
  if (imageInfo(bytes)?.format !== 'png') throw Error('photo_crop reads PNG photos only');
  return {state, receipt, bytes};
}

// photo_crop: write review/crops/<sourceId>-<x0>-<y0>-<x1>-<y1>.png and list it in review/crops/index.json.
export async function photoCrop(root, {sourceId, boxPx, scale}, roots) {
  const {receipt, bytes} = await photoReceipt(root, sourceId, roots);
  const photo = decodePng(bytes);
  const box = boxPx;
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isInteger) || box[0] < 0 || box[1] < 0 || box[0] >= box[2] || box[1] >= box[3] || box[2] > photo.width || box[3] > photo.height) {
    throw Error('boxPx must be four integers [x0, y0, x1, y1] with 0 <= x0 < x1 <= ' + photo.width + ' and 0 <= y0 < y1 <= ' + photo.height);
  }
  const step = gridStep(box);
  const longer = Math.max(box[2] - box[0], box[3] - box[1]), least = Math.ceil(MIN_CROP_PX / longer);
  const factor = scale ?? least;
  if (factor < least) throw Error('scale ' + factor + ' enlarges the box to ' + factor * longer + ' px; use at least ' + least + ' for ' + MIN_CROP_PX + ' px on the longer side');
  const image = griddedCrop(photo, box, step, factor);
  const png = encodePng(image.width, image.height, image.rgb);
  const file = CROP_DIR + '/' + sourceId + '-' + box.join('-') + '.png';
  const record = {file, sourceId, sourceSha256: receipt.sha256, boxPx: box, gridStepPx: step, scale: factor, sha256: hash(png), widthPx: image.width, heightPx: image.height};
  await mkdir(await confined(root, CROP_DIR, false), {recursive: true});
  return withFileLock(await confined(root, CROP_DIR + '/index.lock', false), 'The crop index of ' + root + ' is locked; retry', async () => {
    await saveBytes(await confined(root, file, false), png);
    const crops = [...(await cropIndex(root)).values()].filter(c => c.file !== file);
    await save(await confined(root, CROP_INDEX, false), {crops: [...crops, record].sort((a, b) => a.file.localeCompare(b.file))});
    return {...record, note: 'Grid lines every ' + step + ' full-image px; a line at N marks the left or top edge of pixel N. Read coordinates off the rulers.'};
  });
}
```

`PAPER` is the margin colour the image starts in (`Buffer.alloc(…, 255)`); it is named for readers and later tasks.

Run: `node skills/pc-part-reconstruction/scripts/check-geometry.mjs`
Expected: `20 geometry, export, reader and renderer tests passed; all geometry is synthetic.`; exit code 0.

- [ ] **Step 3: Add the drawn synthetic photo to the image fixture**

In `skills/pc-part-reconstruction/scripts/test-fidelity-fixture.mjs`, the second line holds all the imports on one line. Append `import {encodePng} from './render.mjs';` to the end of that line, after `import {hash} from './job-files.mjs';`. Then append to the end of the file:

```js

// A SYNTHETIC RGB photo drawn in the test: a background colour, then each rectangle filled in order.
// rects: [{box: [x0, y0, x1, y1], color: [r, g, b]}], in pixels, x1 and y1 exclusive.
export function drawnPng(width, height, rects, background = [235, 235, 230]) {
 const rgb = Buffer.alloc(width * height * 3);
 for (let p = 0; p < width * height; p++) rgb.set(background, p * 3);
 for (const {box: [x0, y0, x1, y1], color} of rects) for (let y = Math.max(0, y0); y < Math.min(height, y1); y++) for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) rgb.set(color, (y * width + x) * 3);
 return encodePng(width, height, rgb);
}
```

- [ ] **Step 4: Write the failing tool test**

In `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`:
- change the import `import {prepareFidelity,syntheticPng} from './test-fidelity-fixture.mjs';` to `import {prepareFidelity,syntheticPng,drawnPng} from './test-fidelity-fixture.mjs';`;
- in the test `Tool catalog exposes JSON schemas with no release override`, change `assert.equal(toolDefinitions.length,26);` to `assert.equal(toolDefinitions.length,27);`;
- in the test `CLIs still run through a symlinked directory`, change `assert.equal(JSON.parse(run('agent-tools.mjs','list').out).tools.length,26);` to `assert.equal(JSON.parse(run('agent-tools.mjs','list').out).tools.length,toolDefinitions.length);`, so later tools change only the catalog count.

Add immediately before the final `console.log` line:

```js
await test('photo_crop writes the same gridded crop of a PNG photo every time, and refuses JPEGs, boxes off the photo and too little enlargement', async ({job}) => {
  // A SYNTHETIC photo: a dark 2 x 5 header housing with light pins, and no pin at the top right.
  const rects = [{box: [40, 30, 100, 54], color: [30, 30, 34]}];
  for (let col = 0; col < 5; col++) for (let row = 0; row < 2; row++) if (!(col === 4 && row === 0)) rects.push({box: [46 + col * 12, 35 + row * 12, 50 + col * 12, 39 + row * 12], color: [220, 210, 160]});
  await writeFile(path.join(job, 'photo.png'), drawnPng(160, 90, rects));
  await executeTool('source_attach', {job, id: 'photo', kind: 'manufacturer_photo', file: 'photo.png', locator: 'SYNTHETIC top photo', view: 'front'});
  const crop = await executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [30, 20, 110, 64]});
  assert.deepEqual([crop.file, crop.gridStepPx, crop.scale, crop.widthPx, crop.heightPx], ['review/crops/photo-30-20-110-64.png', 5, 6, 528, 280]);
  const bytes = await readFile(path.join(job, crop.file));
  assert.equal(hash(bytes), crop.sha256);
  const photoSha256 = hash(await readFile(path.join(job, 'photo.png')));
  assert.deepEqual(JSON.parse(await readFile(path.join(job, 'review/crops/index.json'), 'utf8')).crops.map(c => [c.file, c.sourceSha256 === photoSha256]), [['review/crops/photo-30-20-110-64.png', true]]);
  const again = await executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [30, 20, 110, 64]});
  assert.equal(again.sha256, crop.sha256);
  await writeFile(path.join(job, 'photo.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 16, 0, 16, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
  await executeTool('source_attach', {job, id: 'photo-jpeg', kind: 'manufacturer_photo', file: 'photo.jpg', locator: 'SYNTHETIC JPEG photo', view: 'side'});
  await assert.rejects(executeTool('photo_crop', {job, sourceId: 'photo-jpeg', boxPx: [0, 0, 16, 16]}), /photo_crop reads PNG photos only/);
  await assert.rejects(executeTool('photo_crop', {job, sourceId: 'cad', boxPx: [0, 0, 16, 16]}), /cad is a manufacturer_cad receipt, not a manufacturer_photo/);
  await assert.rejects(executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [100, 20, 170, 64]}), /boxPx must be four integers \[x0, y0, x1, y1\] with 0 <= x0 < x1 <= 160 and 0 <= y0 < y1 <= 90/);
  await assert.rejects(executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [30, 20, 110, 64], scale: 2}), /scale 2 enlarges the box to 160 px; use at least 6 for 480 px on the longer side/);
  await assert.rejects(executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [30, 20, 110.5, 64]}), /boxPx\[2\] must be an integer/);
  await assert.rejects(executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [30, 20, 110]}), /boxPx must have 4 items/);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: no `PASS` lines; `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` with `26 !== 27`, from the catalog test; exit code 1.

- [ ] **Step 5: Register the tool, validate the new input types, and document it**

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`:

1. After `import {recordPartVerdict} from './job-review.mjs';`, add:

```js
import {photoCrop} from './photo.mjs';
```

2. After the line `const localPath=str('Local file to import: absolute, or relative to the current directory');`, add:

```js
const integers=(description,minItems,maxItems)=>({type:'array',description,items:{type:'integer'},minItems,maxItems});
```

3. In `definitions`, insert this entry directly before the `['library_source_import',` entry:

```js
 ['photo_crop','Write a gridded crop of a PNG photo receipt to review/crops/: enlarged to at least 480 px, with grid lines every 5, 10, 20 or 50 full-image px and their coordinates along the top and left edges; needs only a pixel box',{job,sourceId:str('PNG manufacturer_photo receipt ID'),boxPx:integers('[x0, y0, x1, y1] in full-image pixels',4,4),scale:{type:'integer',description:'Enlargement factor; default the least that gives 480 px',minimum:1,maximum:64}},['job','sourceId','boxPx']],
```

4. Replace the whole `function validateInput(tool,input){ … }` with:

```js
// One argument against its schema: string, integer, number, boolean, object, or an array of any of these.
function checkValue(key,value,p){
 if(p.type==='string'&&(typeof value!=='string'||!value.trim()))throw Error(key+' must be a nonempty string');
 if(p.type==='integer'&&(!Number.isInteger(value)||(p.minimum!==undefined&&value<p.minimum)||(p.maximum!==undefined&&value>p.maximum)))throw Error(key+' must be an integer'+(p.minimum!==undefined?' from '+p.minimum+' to '+p.maximum:''));
 if(p.type==='number'&&!Number.isFinite(value))throw Error(key+' must be a finite number');
 if(p.type==='boolean'&&typeof value!=='boolean')throw Error(key+' must be true or false');
 if(p.type==='object'&&(!value||typeof value!=='object'||Array.isArray(value)))throw Error(key+' must be a JSON object');
 if(p.type==='array'){
  if(p.items.type==='string'&&(!Array.isArray(value)||value.some(v=>typeof v!=='string'||!v.trim())))throw Error(key+' must be an array of nonempty strings');
  if(!Array.isArray(value))throw Error(key+' must be an array');
  if((p.minItems!==undefined&&value.length<p.minItems)||(p.maxItems!==undefined&&value.length>p.maxItems))throw Error(key+' must have '+(p.minItems===p.maxItems?p.minItems:p.minItems+' to '+(p.maxItems??'any number of'))+' items');
  value.forEach((v,i)=>checkValue(key+'['+i+']',v,p.items));
 }
}
function validateInput(tool,input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Tool input must be a JSON object');
 const schema=tool.inputSchema;
 for(const key of schema.required)if(input[key]===undefined)throw Error('Missing required argument: '+key);
 for(const [key,value] of Object.entries(input)){
  const p=schema.properties[key];if(!p)throw Error('Unknown argument: '+key);
  checkValue(key,value,p);
 }
}
```

5. In `executeTool`, after `if(name==='source_import')return importJobSource(root,args,roots);`, add:

```js
 if(name==='photo_crop')return photoCrop(root,args,roots);
```

In `skills/pc-part-reconstruction/references/agent-loop.md`, insert directly before the line `## Session memory`:

```markdown
## Workflow-produced evidence
Every fact a generated model relies on comes from a tool that records its evidence, and independent agents and mechanical gates check it (design: docs/superpowers/specs/2026-12-09-workflow-produced-evidence-design.md). Photo coordinates are continuous full-image pixels: pixel (i, j) covers [i, i+1) x [j, j+1).
- photo_crop writes a gridded crop of a PNG photo receipt to review/crops/<source>-<x0>-<y0>-<x1>-<y1>.png and lists it in review/crops/index.json. The crop is enlarged to at least 480 px on its longer side, with grid lines every 5, 10, 20 or 50 full-image pixels and their coordinates along the top and left edges; a line at N marks the left or top edge of pixel N. Read coordinates off the rulers. It needs only a pixel box, so an observer can be given crops and nothing else. JPEG photos are refused.

```

Later tasks add one bullet each to this section. The test `Every agent tool is named in references/agent-loop.md…` fails for any tool missing from the file.

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `74 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.`; exit code 0.

- [ ] **Step 6: Crop the ASUS TPM region**

```bash
echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","sourceId":"front","boxPx":[674,881,774,1021]}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call photo_crop --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? JSON.stringify({file: r.file, gridStepPx: r.gridStepPx, scale: r.scale, size: [r.widthPx, r.heightPx], sha256: r.sha256}) : o.error)"
```

Expected: `{"file":"review/crops/front-674-881-774-1021.png","gridStepPx":5,"scale":4,"size":[448,576],"sha256":"30d78ceaa024e4325ab8f7b6008a86317c1fd6cdb5da9b01d070ed9e5ddcf3a6"}`

Open the crop with the Read tool. It shows the TPM header as two columns between x ≈ 712 and 736 and y ≈ 910 and 992: 7 pins on the left and 6 on the right, the gap at the lower right near (729, 986). This crop is the controller's own check for Task 15; do not show it to the observer agent of Task 15, who gets its own crops.

- [ ] **Step 7: Run every check**

Run the nine checks from Global Constraints.
Expected: 74, 27, 24, 40, 42, 20, 18, 60, 10, which is 315 in all.

- [ ] **Step 8: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/photo.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/test-fidelity-fixture.mjs skills/pc-part-reconstruction/scripts/check-geometry.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs skills/pc-part-reconstruction/references/agent-loop.md jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/crops
git commit -m "feat: photo_crop, gridded PNG photo crops with full-image pixel rulers, and the first ASUS crop"
```

### Task 3: `photo_observe`: blind observations

Spec §6.2 and §2.3–§2.4. An observer agent gets only photo crops. It marks where a subject is: a landmark, such as `TPM missing_contact:14`, or one point of a check-point set, such as `mounting-hole`. `photo_observe` appends one stamped entry to `review/observations.json` for each mark:

```json
{"id": "obs-1", "sourceId": "front", "sourceSha256": "…", "subject": "TPM missing_contact:14", "imagePx": [729.5, 986],
 "crop": "review/crops/front-674-881-774-1021.png", "cropSha256": "…",
 "observer": {"type": "agent", "id": "…", "session": "…", "role": "observer"}}
```

An entry has either `imagePx` or `hidden` with a reason.

Rules:
- **The crop.** It must be listed in `review/crops/index.json` for the same receipt and the same photo sha256, and its bytes must still hash to the listed sha256. So every observation was read off a crop that `photo_crop` made from this photo.
- **The point.** `imagePx` must lie inside that crop's box.
- **No model values.** The tool takes a subject, a pixel and a crop and nothing else, so an observation cannot carry a model value.
- **Independence.** An observer stamp that shares an agent ID or a session with any author stamp in the job (`jobStamps`, Task 1) is refused.
- **Binding to the photo.** `observationsOf` returns only the observations made on the photo's current sha256.
- **Repeated subjects.** A subject may be observed more than once. Landmark readers (Task 6) take the latest observation of a subject, and check-point readers (Task 4) take all of them as an unlabelled set.

The hook's tiered verdict table becomes a list of job-relative paths with their owning tools, and it gains `review/observations.json` → `photo_observe`. Tasks 4, 5 and 8 add one row each. The shell refusal message no longer lists the files.

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/observations.mjs`
- Modify:
  - `skills/pc-part-reconstruction/scripts/agent-tools.mjs`: the `photo_observe` tool and the `numbers` schema helper
  - `.claude/hooks/protect-evidence.mjs`: the `tieredToolFiles` table
  - `skills/pc-part-reconstruction/references/agent-loop.md`: the `photo_observe` bullet
- Test: `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`, `.claude/hooks/check-protect-evidence.mjs`

**Interfaces:**
- Consumes: `cropIndex`, `photoReceipt` (Task 2); `stampOf`, `stampIssues`, `jobStamps`, `independenceIssues` (Task 1).
- Produces, in `observations.mjs`:
  - `OBSERVATIONS_FILE = 'review/observations.json'`
  - `readObservations(root)` → `Promise<entry[]>`, oldest first; `[]` when the file is missing
  - `observationsOf(observations, {sourceId, sourceSha256, subject})` → the entries for that subject on those photo bytes
  - `photoObserve(root, {sourceId, subject, imagePx?, hidden?, crop, observer, session}, roots)` → the appended entry
- Produces, in `agent-tools.mjs`: the tool `photo_observe {job, sourceId, subject, imagePx?: number[2], hidden?, crop, observer, session}`; the helper `numbers(description, minItems, maxItems)`.
- Produces, in the hook: `tieredToolFiles`, a list of `[pattern relative to the job, tool, Edit/Write refusal message]`, matched at depths 1 to 3 below the job directory.

- [ ] **Step 1: Write the failing tool test**

In `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`, change `assert.equal(toolDefinitions.length,27);` to `assert.equal(toolDefinitions.length,28);`, and add immediately before the final `console.log` line:

```js
await test('photo_observe records blind observations read off photo_crop crops, bound to the photo, and refuses foreign crops, points outside the crop and an observer who is an author', async ({job}) => {
  // A SYNTHETIC photo: a dark 2 x 5 header housing with light pins, and no pin at the top right.
  const rects = [{box: [40, 30, 100, 54], color: [30, 30, 34]}];
  for (let col = 0; col < 5; col++) for (let row = 0; row < 2; row++) if (!(col === 4 && row === 0)) rects.push({box: [46 + col * 12, 35 + row * 12, 50 + col * 12, 39 + row * 12], color: [220, 210, 160]});
  await writeFile(path.join(job, 'photo.png'), drawnPng(160, 90, rects));
  await executeTool('source_attach', {job, id: 'photo', kind: 'manufacturer_photo', file: 'photo.png', locator: 'SYNTHETIC top photo', view: 'front'});
  const photoSha256 = hash(await readFile(path.join(job, 'photo.png')));
  const crop = await executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [30, 20, 110, 64]});
  const observer = {observer: 'synthetic-observer', session: 'synthetic-observe-1'};
  const gap = await executeTool('photo_observe', {job, sourceId: 'photo', subject: 'JHDR1 missing_contact:9', imagePx: [96, 37], crop: crop.file, ...observer});
  assert.deepEqual(gap, {id: 'obs-1', sourceId: 'photo', sourceSha256: photoSha256, subject: 'JHDR1 missing_contact:9', imagePx: [96, 37], crop: 'review/crops/photo-30-20-110-64.png', cropSha256: crop.sha256, observer: {type: 'agent', id: 'synthetic-observer', session: 'synthetic-observe-1', role: 'observer'}});
  const hidden = await executeTool('photo_observe', {job, sourceId: 'photo', subject: 'JHDR1 key', hidden: 'the key wall faces away from the camera', crop: crop.file, ...observer});
  assert.deepEqual([hidden.id, hidden.hidden, 'imagePx' in hidden], ['obs-2', 'the key wall faces away from the camera', false]);
  const stored = () => readFile(path.join(job, 'review/observations.json'), 'utf8').then(text => JSON.parse(text).observations.map(o => o.id));
  assert.deepEqual(await stored(), ['obs-1', 'obs-2']);
  const observe = extra => executeTool('photo_observe', {job, sourceId: 'photo', subject: 'JHDR1 missing_contact:9', crop: crop.file, ...observer, ...extra});
  await assert.rejects(observe({imagePx: [96, 37], hidden: 'both'}), /Give imagePx or hidden with a reason, not both/);
  await assert.rejects(observe({}), /Give imagePx, or hidden with a reason/);
  await assert.rejects(observe({imagePx: [120, 37]}), /imagePx \[120, 37\] lies outside crop review\/crops\/photo-30-20-110-64\.png box \[30, 20, 110, 64\]/);
  await assert.rejects(observe({imagePx: [96, 37], subject: 'JHDR1 missing contact 9'}), /subject must be "<interface ID> <landmark id>" or one set name such as mounting-hole/);
  await assert.rejects(observe({imagePx: [96, 37], crop: 'review/crops/made-by-hand.png'}), /review\/crops\/made-by-hand\.png is not a photo_crop crop of photo; crop the photo with photo_crop first/);
  // A crop of another photo does not count for this one.
  await writeFile(path.join(job, 'photo-2.png'), drawnPng(160, 90, []));
  await executeTool('source_attach', {job, id: 'photo-2', kind: 'manufacturer_photo', file: 'photo-2.png', locator: 'SYNTHETIC blank photo', view: 'side'});
  await assert.rejects(observe({imagePx: [96, 37], sourceId: 'photo-2'}), /review\/crops\/photo-30-20-110-64\.png is not a photo_crop crop of photo-2/);
  // A crop changed after photo_crop wrote it is refused until it is cut again.
  const cropBytes = await readFile(path.join(job, crop.file));
  await writeFile(path.join(job, crop.file), drawnPng(4, 4, []));
  await assert.rejects(observe({imagePx: [96, 37]}), /no longer matches its photo_crop record; crop it again/);
  await writeFile(path.join(job, crop.file), cropBytes);
  // Independence: an author of this job's registrations may not observe, by agent ID or by session.
  await mkdir(path.join(job, 'registrations'));
  await writeFile(path.join(job, 'registrations/front-top.json'), JSON.stringify({id: 'front-top', author: {type: 'agent', id: 'synthetic-author', session: 'synthetic-author-1', role: 'author'}}));
  await assert.rejects(observe({imagePx: [96, 37], observer: 'synthetic-author'}), /The observer shares id synthetic-author with the author stamp in registrations\/front-top\.json; an observer must be a separate agent with its own session/);
  await assert.rejects(observe({imagePx: [96, 37], session: 'synthetic-author-1'}), /The observer shares session synthetic-author-1 with the author stamp/);
  await assert.rejects(observe({imagePx: [96, 37, 1]}), /imagePx must have 2 items/);
  assert.deepEqual(await stored(), ['obs-1', 'obs-2']);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: no `PASS` lines; `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` with `27 !== 28`, from the catalog test; exit code 1.

- [ ] **Step 2: Write `observations.mjs`**

Create `skills/pc-part-reconstruction/scripts/observations.mjs`:

```js
// Blind observations (spec §6.2). An observer agent, given only photo_crop crops, marks where a subject is in a photo:
// a landmark such as "TPM missing_contact:14", or one point of a check-point set such as mounting-hole. Each entry is
// bound to the photo's sha256 and to the crop it was read from. An observation holds no model value: the tool takes
// a subject, a pixel and a crop, and nothing else. No three.js.
import {readFile} from 'node:fs/promises';
import {confined, hash, json, save, withFileLock} from './job-files.mjs';
import {imageInfo} from './image-info.mjs';
import {cropIndex, photoReceipt} from './photo.mjs';
import {independenceIssues, jobStamps, stampIssues, stampOf} from './policies.mjs';

export const OBSERVATIONS_FILE = 'review/observations.json';

// The observations of a job, oldest first. A job with no observations file has none.
export async function readObservations(root) {
  let file;
  try {
    file = await confined(root, OBSERVATIONS_FILE);
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  return (await json(file)).observations ?? [];
}

// The observations of one subject on the current bytes of a photo. Observations of an earlier photo do not count.
export const observationsOf = (observations, {sourceId, sourceSha256, subject}) =>
  observations.filter(o => o.sourceId === sourceId && o.sourceSha256 === sourceSha256 && o.subject === subject);

// A subject is "<interface ID> <landmark id>" or one set name, with no spaces inside either word.
const SUBJECT = /^\S+( \S+)?$/;

// photo_observe: append one stamped observation to review/observations.json.
export async function photoObserve(root, {sourceId, subject, imagePx, hidden, crop, observer, session}, roots) {
  if (!SUBJECT.test(subject)) throw Error('subject must be "<interface ID> <landmark id>" or one set name such as mounting-hole');
  if (imagePx !== undefined && hidden !== undefined) throw Error('Give imagePx or hidden with a reason, not both');
  if (imagePx === undefined && hidden === undefined) throw Error('Give imagePx, or hidden with a reason');
  const stamp = stampOf({agent: observer, session}, 'observer');
  const stampProblems = stampIssues(stamp, 'observer');
  if (stampProblems.length) throw Error(stampProblems.join('; '));
  const {receipt, bytes} = await photoReceipt(root, sourceId, roots);
  const record = (await cropIndex(root)).get(crop);
  if (!record || record.sourceId !== sourceId || record.sourceSha256 !== receipt.sha256) throw Error(crop + ' is not a photo_crop crop of ' + sourceId + '; crop the photo with photo_crop first');
  if (hash(await readFile(await confined(root, crop))) !== record.sha256) throw Error(crop + ' no longer matches its photo_crop record; crop it again');
  if (imagePx !== undefined) {
    const {width, height} = imageInfo(bytes), [x0, y0, x1, y1] = record.boxPx, [x, y] = imagePx;
    if (!(x >= 0 && y >= 0 && x <= width && y <= height)) throw Error('imagePx [' + imagePx.join(', ') + '] lies outside the ' + width + ' x ' + height + ' px photo');
    if (!(x >= x0 && x <= x1 && y >= y0 && y <= y1)) throw Error('imagePx [' + imagePx.join(', ') + '] lies outside crop ' + crop + ' box [' + record.boxPx.join(', ') + ']');
  }
  return withFileLock(await confined(root, 'review/observations.lock', false), 'The observations of ' + root + ' are locked; retry', async () => {
    const independence = independenceIssues(stamp, await jobStamps(root));
    if (independence.length) throw Error(independence.join('; '));
    const observations = await readObservations(root);
    const entry = {id: 'obs-' + (observations.length + 1), sourceId, sourceSha256: receipt.sha256, subject, ...(imagePx !== undefined ? {imagePx} : {hidden}), crop, cropSha256: record.sha256, observer: stamp};
    await save(await confined(root, OBSERVATIONS_FILE, false), {observations: [...observations, entry]});
    return entry;
  });
}
```

The independence check runs inside the lock, so an author stamp written between the check and the write cannot slip past it. Tasks 4 and 5 lock their own files the same way.

- [ ] **Step 3: Register the tool and document it**

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`:

1. After `import {photoCrop} from './photo.mjs';`, add:

```js
import {photoObserve} from './observations.mjs';
```

2. After the `const integers=…` line, add:

```js
const numbers=(description,minItems,maxItems)=>({type:'array',description,items:{type:'number'},minItems,maxItems});
```

3. In `definitions`, insert directly before the `['library_source_import',` entry:

```js
 ['photo_observe','Record one blind observation of a PNG photo receipt in review/observations.json: the full-image pixel of a subject read off a photo_crop crop, or hidden with a reason; called by an observer agent given crops only, never part.json, renders or overlays',{job,sourceId:str('PNG manufacturer_photo receipt ID'),subject:str('What was marked: "<interface ID> <landmark id>", such as "TPM missing_contact:14", or one point of a set such as mounting-hole'),imagePx:numbers('[x, y] in continuous full-image pixels',2,2),hidden:str('Instead of imagePx: why the subject cannot be seen'),crop:str('The review/crops/ file it was read from'),observer:str('Observer agent ID'),session:str('Observation session ID')},['job','sourceId','subject','crop','observer','session']],
```

4. In `executeTool`, after `if(name==='photo_crop')return photoCrop(root,args,roots);`, add:

```js
 if(name==='photo_observe')return photoObserve(root,args,roots);
```

In `skills/pc-part-reconstruction/references/agent-loop.md`, add this line directly after the `photo_crop` bullet of "Workflow-produced evidence":

```markdown
- photo_observe records one blind observation in review/observations.json: the full-image pixel of a subject, such as "TPM missing_contact:14" or one point of the set "mounting-hole", read off a photo_crop crop of the same photo, or hidden with the reason it cannot be seen. The observer is a separate agent with its own session, given crops only: never part.json, asset.json, renders or overlays. An observer that shares an agent ID or session with an author stamp in the job is refused. Each observation is bound to the photo's sha256 and to its crop's.
```

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `75 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.`; exit code 0.

- [ ] **Step 4: Write the failing hook test**

In `.claude/hooks/check-protect-evidence.mjs`, add immediately before the final `console.log` line:

```js
test('A tiered job\'s review/observations.json is written only by photo_observe; a non-tiered job\'s stays editable',()=>{
 const target=path.join(tieredJob,'review','observations.json');
 assert.match(decide({tool_name:'Write',tool_input:{file_path:target,content:'{}'}}).reason,/written only by photo_observe/);
 assert.equal(decide({tool_name:'Edit',tool_input:{file_path:target,old_string:'a',new_string:'b'}}).block,true);
 assert.equal(inRepo('Write',{file_path:'jobs/motherboard/synthetic-tiered/review/observations.json',content:'{}'}),true);
 assert.equal(bashInRepo('echo {} > jobs/motherboard/synthetic-tiered/review/observations.json'),true);
 assert.match(decide({tool_name:'Bash',tool_input:{command:'echo {} > jobs/motherboard/synthetic-tiered/review/observations.json'},cwd:repo}).reason,/Use photo_observe instead/);
 assert.equal(bashInRepo('node -e "require(\'fs\').writeFileSync(\'jobs/motherboard/synthetic-tiered/review//observations.json\',\'{}\')"'),true);
 assert.equal(bashInRepo('cat jobs/motherboard/synthetic-tiered/review/observations.json'),false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(legacyJob,'review','observations.json'),content:'{}'}}).block,false);
});
```

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: 40 `PASS` lines, then `AssertionError [ERR_ASSERTION]: The "string" argument must be of type string. Received type undefined (undefined)` from the new test; exit code 1.

- [ ] **Step 5: Protect `review/observations.json` in tiered jobs**

In `.claude/hooks/protect-evidence.mjs`, replace everything from the comment line `// A tiered job's verdict files: part_review alone writes review.json and part_render alone writes review/renders.json.` through the end of the `const verdictReason=…;` statement (the comment, `function tieredVerdictTool` and `verdictReason`) with:

```js
// A tiered job's tool-written files, by their path inside the job, and the one tool that writes each: part_review
// writes review.json, part_render review/renders.json and photo_observe review/observations.json. The job is tiered
// when the workflow.json of the directory holding that path says target "tiered"; that target and files.review,
// which the audit requires to be review.json, cannot be changed by hand (workflowDecision). The files of other jobs
// stay hand-editable. A person can still change these files outside Claude Code.
const tieredToolFiles=[
 [/^review\.json$/i,'part_review','review.json in a tiered job is written only by part_review. Record the verdict with part_review, or ask the user to change it by hand.'],
 [/^review\/renders\.json$/i,'part_render','review/renders.json in a tiered job is written only by part_render. Run part_render, or ask the user to change it by hand.'],
 [/^review\/observations\.json$/i,'photo_observe','review/observations.json in a tiered job is written only by photo_observe. Record the observation with photo_observe, or ask the user to change it by hand.'],
];
function tieredVerdictTool(file,cwd){
 const parts=path.resolve(cwd,String(file).replace(/["']/g,'')).split(/[\/\\]/);
 for(let depth=1;depth<=3&&depth<parts.length;depth++){
  const match=tieredToolFiles.find(([pattern])=>pattern.test(parts.slice(-depth).join('/')));
  if(match&&workflowTarget(path.join(path.sep,...parts.slice(0,-depth),'workflow.json'))==='tiered')return match[1];
 }
 return null;
}
const verdictReason=tool=>tieredToolFiles.find(([,owner])=>owner===tool)[2];
```

In `decide`, change the shell refusal

```js
  if(tools.length)return {block:true,reason:'This command appears to modify a tiered job\'s verdict file (review.json or review/renders.json). Use '+tools.join(' or ')+' instead, or ask the user to run it.'};
```

to

```js
  if(tools.length)return {block:true,reason:'This command appears to modify a tiered job\'s file that only a PC-part tool writes. Use '+tools.join(' or ')+' instead, or ask the user to run it.'};
```

The two existing messages for `review.json` and `review/renders.json` are kept word for word. The path is matched at depths 1 to 3 below the job directory, deep enough for `measurements/dimensions/<name>.json` in Task 8.

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: `41 evidence-protection hook tests passed`; exit code 0.

- [ ] **Step 6: Run every check**

Run the nine checks from Global Constraints.
Expected: 75, 27, 24, 41, 42, 20, 18, 60, 10, which is 317 in all.

- [ ] **Step 7: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/observations.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs skills/pc-part-reconstruction/references/agent-loop.md .claude/hooks/protect-evidence.mjs .claude/hooks/check-protect-evidence.mjs
git commit -m "feat: photo_observe, blind stamped observations bound to the photo and its crop, protected in tiered jobs"
```

### Task 4: `photo_register`: registrations with the observer cross-check

Spec §4, decisions D4, D5 and D8. The workflow runs in a fixed order:
1. The observer marks the check points first, through `photo_observe` (Task 3). For a top view these are the mounting holes it can see, marked as an unlabelled set under the subject `mounting-hole`.
2. The author then calls `photo_register` with at least four points read off crops, each with the board position a cited source gives, and with the expected check points.

The tool checks and writes the registration in this order:
- **Citations.** Every point and check point cites a job receipt or a `lib:` source with a locator, and none cites a `reconstruction`.
- **Shape of the points.** `checkPointOrientation` refuses crossed or mirrored first-four points, and `homography` refuses three on one line.
- **The fit.** `fitHomography` fits all the points: exactly for four, by least squares on Hartley-normalised coordinates for more.
- **Perspective.** It is refused when the fitted homography, interpolated linearly across the two triangles of the first four points, is off by more than 1 px.
- **The cross-check.** Each expected check point is mapped into the photo and takes its nearest observation. The registration is accepted only if there are at least two check points, every one is matched, no two take the same observation, and the RMS and the largest error are both within `limitPx = max(2, 0.25 mm ÷ mm-per-px)`. The scale is read at the centroid of the points. Two check points that take one observation are refused first, with `'Registration <id> matches <obs> to both <A> and <B>; each check point needs its own observation'`, because they are not two independent checks.
- **Independence.** The author stamp is checked against every observer stamp in the job.
- **The file.** It goes to `registrations/<id>.json` with status `accepted` and never changes; a second registration with the same id is refused.

An appearance view in `part.json` may then cite the registration with `registrationId` instead of an inline `registration`:
- `resolveBuild` checks that the file is accepted, that it was made from the photo's current bytes, and that it registers the view's source onto the view's target.
- It then gives the generator the registration's first four board points with their fitted photo points (`registrationQuad`). Four exact pairs reproduce the fitted homography, so the generator, `validatePart` and `viewUv` do not change.
- The manifest gains `registrations: [{id, sha256}]` only when a view cites one (D8), so every existing output keeps its bytes.
- The rebuild gate names a registration file that changed after the last build.

The synthetic fixture gains `SYNTHETIC_TOP`, a drawn 260 × 220 px top photo of the synthetic board at 0.5 mm per px, and `registerFixturePhoto`, which registers it through the tools. Task 5 measures its housings.

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/registration.mjs`
- Modify:
  - `skills/pc-part-reconstruction/scripts/agent-tools.mjs`: the `photo_register` tool and the `objects` schema helper
  - `skills/pc-part-reconstruction/scripts/build-job.mjs`: views citing `registrationId`; the rebuild message
  - `generators/motherboard/generate.mjs`, `generators/shared/assemble.mjs`: pass `registrations` to the manifest
  - `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs`: `SYNTHETIC_TOP`, `syntheticTopPhoto`, `FIXTURE_OBSERVER`, `FIXTURE_AUTHOR`, `registerFixturePhoto`
  - `.claude/hooks/protect-evidence.mjs`: the `registrations/*.json` row
  - `skills/pc-part-reconstruction/references/agent-loop.md`: the `photo_register` bullet
- Test: `check-geometry.mjs`, `check-agent-tools.mjs`, `check-build.mjs`, `check-library.mjs` (the import boundary now allows `generators/shared/appearance.mjs`, which imports nothing), `.claude/hooks/check-protect-evidence.mjs`

**Interfaces:**
- Consumes: `homography`, `projectPoint`, `checkPointOrientation`, `interpolationError`, `APPEARANCE_TARGETS` from `generators/shared/appearance.mjs`; `photoReceipt` (Task 2); `readObservations`, `observationsOf` (Task 3); `stampOf`, `stampIssues`, `jobStamps`, `independenceIssues`, `reconstructionIssues` (Task 1); `librarySources` from `library.mjs`; `SOURCE_ID` from `sources.mjs`.
- Produces, in `registration.mjs`:
  - `REGISTRATION_DIR = 'registrations'`, `INTERPOLATION_LIMIT_PX = 1`, `CHECK_LIMIT_MM = 0.25`, `CHECK_LIMIT_MIN_PX = 2`
  - `fitHomography(from, to)` → 9 numbers, row-major, `H[8] = 1`
  - `mmPerPx(h, [x, z])` → mm per px at a board point
  - `quadInterpolationError(h, boardMm)` → px
  - `crossCheck({h, checkPoints: [{name, boardMm}], observations: [{id, imagePx}], limitPx})` → `{points: [{name, expectedPx, observationId, observedPx, errorPx}], shared: [{observationId, checkPoints: [nameA, nameB]}], rmsPx, maxPx, maxAt, limitPx, passed}`; `passed` needs `shared` empty
  - `readRegistration(root, id, state)` → `Promise<{registration, sha256}>`; throws for a missing, unaccepted or stale file
  - `registrationQuad(registration)` → `{boardMm: 4 points, imagePx: 4 fitted points}`
  - `photoRegister(root, {id, sourceId, target, points, checkPoints, checkSubject = 'mounting-hole', author, session}, roots)` → the registration record
- The registration file holds `{id, sourceId, sourceSha256, image: {width, height}, target, points, homography, mmPerPx, residualsPx: [{name, px}], interpolationErrorPx, crossCheck: {subject, observers, checkPoints, points, shared: [], rmsPx, maxPx, maxAt, limitPx, passed}, author, status: 'accepted'}`.
- Produces, in `build-job.mjs`: `resolveBuild(…)` also returns `registrations: [{id, sha256}]`; `generate({…, registrations})` and `buildManifest({…, registrations})` accept it.
- Produces, in `test-library-fixture.mjs`:
  - `SYNTHETIC_TOP = {width: 260, height: 220, boxes: {board, JHDR1, FAN1, MH1, MH2}, colors}`
  - `syntheticTopPhoto()` → PNG bytes
  - `FIXTURE_OBSERVER = {observer: 'synthetic-observer', session: 'synthetic-observe-1'}`
  - `FIXTURE_AUTHOR = {author: 'synthetic-author', session: 'synthetic-author-1'}`
  - `registerFixturePhoto(job, {roots, id = 'top-board'})` → the registration; it attaches the receipt `top`

- [ ] **Step 1: Write the failing registration arithmetic test**

In `skills/pc-part-reconstruction/scripts/check-geometry.mjs`, after `import {hash} from './job-files.mjs';`, add:

```js
import {homography, projectPoint} from '../../../generators/shared/appearance.mjs';
import {fitHomography, mmPerPx, quadInterpolationError, crossCheck} from './registration.mjs';
```

Add immediately before the final `console.log` line:

```js
await test('fitHomography fits four or more point pairs, mmPerPx reads the scale, and crossCheck matches unlabelled observations', async () => {
  // SYNTHETIC: a 2 px per mm board with a slight perspective, and six points it maps exactly.
  const truth = homography([[0, 0], [100, 0], [100, 80], [0, 80]], [[10, 20], [212, 18], [214, 182], [8, 180]]);
  const board = [[0, 0], [100, 0], [100, 80], [0, 80], [30, 40], [70, 10]], image = board.map(p => projectPoint(truth, p));
  assert.deepEqual(fitHomography(board.slice(0, 4), image.slice(0, 4)), homography(board.slice(0, 4), image.slice(0, 4)));
  const fitted = fitHomography(board, image);
  for (const p of [[50, 50], [5, 75], [95, 5]]) assert.ok(Math.hypot(...projectPoint(fitted, p).map((v, k) => v - projectPoint(truth, p)[k])) < 1e-6, 'six exact pairs give the same homography');
  assert.throws(() => fitHomography(board.slice(0, 3), image.slice(0, 3)), /registration needs at least four point pairs/);
  // A pure scale of 2 px per mm is 0.5 mm per px, and interpolates exactly.
  const affine = homography([[0, 0], [100, 0], [100, 80], [0, 80]], [[10, 20], [210, 20], [210, 180], [10, 180]]);
  assert.ok(Math.abs(mmPerPx(affine, [50, 40]) - 0.5) < 1e-9);
  assert.ok(quadInterpolationError(affine, [[0, 0], [100, 0], [100, 80], [0, 80]]) < 1e-9);
  assert.ok(quadInterpolationError(truth, [[0, 0], [100, 0], [100, 80], [0, 80]]) > 0.1, 'perspective shows as interpolation error');
  // Two check points against three unlabelled observations in any order: each takes its nearest.
  const checkPoints = [{name: 'P', boardMm: [20, 20]}, {name: 'Q', boardMm: [80, 60]}];
  const observations = [{id: 'obs-9', imagePx: [171, 141]}, {id: 'obs-3', imagePx: [300, 10]}, {id: 'obs-5', imagePx: [50, 60]}];
  const passed = crossCheck({h: affine, checkPoints, observations, limitPx: 2});
  assert.deepEqual(passed.points.map(p => [p.name, p.observationId, p.errorPx]), [['P', 'obs-5', 0], ['Q', 'obs-9', 1.4142]]);
  assert.deepEqual([passed.rmsPx, passed.maxPx, passed.maxAt, passed.passed], [1, 1.4142, 'Q', true]);
  assert.deepEqual(passed.shared, []);
  // Two check points 1 mm apart take the same observation: not two independent checks, even within the limit.
  const twice = crossCheck({h: affine, checkPoints: [{name: 'P', boardMm: [20, 20]}, {name: 'P2', boardMm: [21, 20]}], observations, limitPx: 2});
  assert.deepEqual([twice.shared, twice.maxPx, twice.passed], [[{observationId: 'obs-5', checkPoints: ['P', 'P2']}], 2, false]);
  assert.equal(crossCheck({h: affine, checkPoints, observations, limitPx: 1.2}).passed, false);
  assert.equal(crossCheck({h: affine, checkPoints: checkPoints.slice(0, 1), observations, limitPx: 2}).passed, false, 'one check point is not enough');
  assert.equal(crossCheck({h: affine, checkPoints, observations: [], limitPx: 2}).passed, false);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-geometry.mjs`
Expected: no `PASS` lines; `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../scripts/registration.mjs' imported from .../scripts/check-geometry.mjs`; exit code 1.

- [ ] **Step 2: Write `registration.mjs`**

Create `skills/pc-part-reconstruction/scripts/registration.mjs`:

```js
// Photo registration (spec §4). An author marks at least four points of a photo whose board positions a cited,
// non-reconstruction source gives, and the tool fits the homography from board millimetres to photo pixels. An
// independent observer's unlabelled check points, marked before with photo_observe, then decide whether the
// registration is accepted. The fit, the projection and the refusals of crossed, mirrored or perspective points
// reuse generators/shared/appearance.mjs, which imports nothing. No three.js.
import {mkdir, readFile} from 'node:fs/promises';
import {confined, hash, save, withFileLock} from './job-files.mjs';
import {imageInfo} from './image-info.mjs';
import {librarySources} from './library.mjs';
import {readObservations, observationsOf} from './observations.mjs';
import {photoReceipt} from './photo.mjs';
import {independenceIssues, jobStamps, reconstructionIssues, stampIssues, stampOf} from './policies.mjs';
import {SOURCE_ID} from './sources.mjs';
import {APPEARANCE_TARGETS, checkPointOrientation, homography, interpolationError, projectPoint} from '../../../generators/shared/appearance.mjs';

export const REGISTRATION_DIR = 'registrations';
export const INTERPOLATION_LIMIT_PX = 1;
export const CHECK_LIMIT_MM = 0.25, CHECK_LIMIT_MIN_PX = 2;

const mul3 = (a, b) => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]));

// A similarity that moves points to their centroid and scales their mean distance from it to sqrt(2) (Hartley).
function normalizer(points) {
  const cx = points.reduce((s, p) => s + p[0], 0) / points.length, cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  const spread = points.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / points.length;
  const k = Math.SQRT2 / spread;
  return {forward: [k, 0, -k * cx, 0, k, -k * cy, 0, 0, 1], inverse: [1 / k, 0, cx, 0, 1 / k, cy, 0, 0, 1]};
}

// The homography from board mm to photo px (row-major, H[8] = 1) that fits every point pair. Four pairs give the
// exact homography of appearance.mjs; more give the least-squares fit on normalised coordinates. The first four
// pairs must be spread like appearance.mjs requires: no three on one line.
export function fitHomography(from, to) {
  if (from.length < 4 || from.length !== to.length) throw Error('registration needs at least four point pairs');
  const exact = homography(from.slice(0, 4), to.slice(0, 4));
  if (from.length === 4) return exact;
  const a = normalizer(from), b = normalizer(to);
  const n = (t, [x, y]) => [t[0] * x + t[1] * y + t[2], t[3] * x + t[4] * y + t[5]];
  const normal = Array.from({length: 8}, () => new Array(9).fill(0));
  for (let i = 0; i < from.length; i++) {
    const [x, y] = n(a.forward, from[i]), [u, v] = n(b.forward, to[i]);
    for (const [row, rhs] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]]) {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) normal[r][c] += row[r] * row[c];
        normal[r][8] += row[r] * rhs;
      }
    }
  }
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(normal[r][col]) > Math.abs(normal[pivot][col])) pivot = r;
    if (Math.abs(normal[pivot][col]) < 1e-12) throw Error('registration points give a singular homography');
    [normal[col], normal[pivot]] = [normal[pivot], normal[col]];
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const factor = normal[r][col] / normal[col][col];
      for (let c = col; c < 9; c++) normal[r][c] -= factor * normal[col][c];
    }
  }
  const fitted = mul3(b.inverse, mul3([...normal.map((row, i) => row[8] / row[i]), 1], a.forward));
  return fitted.map(value => value / fitted[8]);
}

// Millimetres per photo pixel at a board point: one over the square root of the area scale of the homography there.
export function mmPerPx(h, [x, z]) {
  const d = 0.5, [ax, ay] = projectPoint(h, [x - d, z]), [bx, by] = projectPoint(h, [x + d, z]), [cx, cy] = projectPoint(h, [x, z - d]), [ex, ey] = projectPoint(h, [x, z + d]);
  return 1 / Math.sqrt(Math.abs((bx - ax) * (ey - cy) - (by - ay) * (ex - cx)));
}

// The largest linear-interpolation error, in photo px, across the two triangles of the first four points: what a
// GPU would show if the board top were those two triangles. Above INTERPOLATION_LIMIT_PX the photo needs perspective.
export function quadInterpolationError(h, boardMm) {
  const corners = [0, 1, 2, 0, 2, 3].map(i => boardMm[i]);
  const positions = corners.flatMap(([x, z]) => [x, 0, z]);
  const uvs = corners.flatMap(p => projectPoint(h, p));
  return interpolationError(positions, uvs, null, 0, 6, (x, z) => projectPoint(h, [x, z]), {width: 1, height: 1});
}

const round = (value, places = 4) => Math.round(value * 10 ** places) / 10 ** places;

// Match each expected check point, mapped into the photo, with its nearest observation, and score the errors.
// checkPoints: [{name, boardMm}]; observations: [{id, imagePx}]. Passes when there are at least two check points,
// every one is matched to an observation no other check point takes, and the root-mean-square and the largest error
// are both within limitPx.
export function crossCheck({h, checkPoints, observations, limitPx}) {
  const points = checkPoints.map(({name, boardMm}) => {
    const expectedPx = projectPoint(h, boardMm);
    let best = null;
    for (const o of observations) {
      const errorPx = Math.hypot(o.imagePx[0] - expectedPx[0], o.imagePx[1] - expectedPx[1]);
      if (!best || errorPx < best.errorPx) best = {observationId: o.id, observedPx: o.imagePx, errorPx};
    }
    return {name, expectedPx: expectedPx.map(v => round(v)), observationId: best?.observationId ?? null, observedPx: best?.observedPx ?? null, errorPx: best ? round(best.errorPx) : null};
  });
  // Two check points that take the same observation are not two independent checks.
  const byObservation = new Map();
  for (const p of points) if (p.observationId) byObservation.set(p.observationId, [...(byObservation.get(p.observationId) ?? []), p.name]);
  const shared = [...byObservation].filter(([, names]) => names.length > 1).map(([observationId, names]) => ({observationId, checkPoints: names}));
  const matched = points.filter(p => p.errorPx !== null);
  const worst = matched.reduce((a, b) => (!a || b.errorPx > a.errorPx ? b : a), null);
  const rmsPx = matched.length ? round(Math.sqrt(matched.reduce((s, p) => s + p.errorPx ** 2, 0) / matched.length)) : null;
  const passed = checkPoints.length >= 2 && matched.length === points.length && !shared.length && rmsPx <= limitPx && worst.errorPx <= limitPx;
  return {points, shared, rmsPx, maxPx: worst?.errorPx ?? null, maxAt: worst?.name ?? null, limitPx: round(limitPx), passed};
}

// The kinds of the job receipts and library sources a registration cites: [{id, kind}]. Unknown IDs are issues.
async function citedSources(state, ids, roots) {
  const {entries, issues} = await librarySources(roots, ids.filter(id => id.startsWith('lib:')));
  const receipts = [...(state.sources ?? []).map(s => ({id: s.id, kind: s.kind})), ...[...entries].map(([id, entry]) => ({id, kind: entry.kind}))];
  for (const id of ids) if (!id.startsWith('lib:') && !receipts.some(r => r.id === id)) issues.push('Unknown source receipt ' + id);
  return {receipts, issues};
}

const point2 = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
const text = v => typeof v === 'string' && v.trim() !== '';

// The problems of a list of registration points or check points, each {name, boardMm, sourceId, locator}, and with
// imagePx when withImage.
function pointIssues(list, label, withImage) {
  const issues = [], names = new Set();
  for (const [i, p] of list.entries()) {
    const where = label + '[' + i + ']';
    if (!text(p?.name)) issues.push(where + ': name must be a nonempty string');
    else if (names.has(p.name)) issues.push(where + ': duplicate name ' + p.name);
    names.add(p?.name);
    if (withImage && !point2(p?.imagePx)) issues.push(where + ': imagePx must be [x, y] in full-image pixels');
    if (!point2(p?.boardMm)) issues.push(where + ': boardMm must be [x, z] in millimetres');
    if (!text(p?.sourceId) || !text(p?.locator)) issues.push(where + ': boardMm needs a sourceId and a locator for where the source gives it');
  }
  return issues;
}

// A registration file and its sha256. Throws when it is missing, refused or made from other photo bytes.
export async function readRegistration(root, id, state) {
  if (typeof id !== 'string' || !SOURCE_ID.test(id)) throw Error('Registration ID ' + id + ' must match ' + SOURCE_ID);
  let bytes;
  try {
    bytes = await readFile(await confined(root, REGISTRATION_DIR + '/' + id + '.json'));
  } catch (e) {
    if (e.code === 'ENOENT') throw Error('Registration ' + id + ' is not in registrations/; register the photo with photo_register');
    throw e;
  }
  const registration = JSON.parse(bytes.toString('utf8'));
  if (registration.status !== 'accepted') throw Error('Registration ' + id + ' is ' + registration.status + ', not accepted');
  const receipt = (state.sources ?? []).find(s => s.id === registration.sourceId);
  if (!receipt || receipt.sha256 !== registration.sourceSha256) throw Error('Registration ' + id + ' was made from other bytes of ' + registration.sourceId + '; register the current photo');
  return {registration, sha256: hash(bytes)};
}

// The four board points of a registration and their fitted photo points: the exact registration a generator view
// takes, which reproduces the fitted homography.
export const registrationQuad = registration => {
  const boardMm = registration.points.slice(0, 4).map(p => p.boardMm);
  return {boardMm, imagePx: boardMm.map(p => projectPoint(registration.homography, p))};
};

// photo_register: fit, check and write registrations/<id>.json.
export async function photoRegister(root, {id, sourceId, target, points, checkPoints, checkSubject = 'mounting-hole', author, session}, roots) {
  if (!SOURCE_ID.test(id)) throw Error('Registration ID ' + id + ' must match ' + SOURCE_ID);
  if (!APPEARANCE_TARGETS.includes(target)) throw Error('target must be ' + APPEARANCE_TARGETS.join(' or '));
  if (points.length < 4) throw Error('Registration ' + id + ' needs at least four points');
  if (checkPoints.length < 2) throw Error('Registration ' + id + ' needs at least two check points');
  const stamp = stampOf({agent: author, session}, 'author');
  const {state, receipt, bytes} = await photoReceipt(root, sourceId, roots);
  const ids = [...new Set([...points, ...checkPoints].map(p => p?.sourceId).filter(text))];
  const cited = await citedSources(state, ids, roots);
  const issues = [
    ...stampIssues(stamp, 'author'),
    ...pointIssues(points, 'points', true),
    ...pointIssues(checkPoints, 'checkPoints', false),
    ...cited.issues,
    ...reconstructionIssues(ids, cited.receipts, 'Registration ' + id)
  ];
  if (issues.length) throw Error(issues.join('; '));
  const boardMm = points.map(p => p.boardMm), imagePx = points.map(p => p.imagePx);
  checkPointOrientation(boardMm.slice(0, 4), imagePx.slice(0, 4));
  const h = fitHomography(boardMm, imagePx);
  if (boardMm.some(([x, z]) => h[6] * x + h[7] * z + h[8] <= 0)) throw Error('registration flips the board');
  const interpolationPx = quadInterpolationError(h, boardMm);
  if (interpolationPx > INTERPOLATION_LIMIT_PX) throw Error('Registration ' + id + ' needs perspective: linear interpolation across its points is off by ' + interpolationPx.toFixed(1) + ' px (limit ' + INTERPOLATION_LIMIT_PX + ' px); register a rectified or orthographic photo');
  const centre = [boardMm.reduce((s, p) => s + p[0], 0) / boardMm.length, boardMm.reduce((s, p) => s + p[1], 0) / boardMm.length];
  const scale = mmPerPx(h, centre), limitPx = Math.max(CHECK_LIMIT_MIN_PX, CHECK_LIMIT_MM / scale);
  const {width, height} = imageInfo(bytes);
  await mkdir(await confined(root, REGISTRATION_DIR, false), {recursive: true});
  return withFileLock(await confined(root, REGISTRATION_DIR + '/' + id + '.lock', false), 'Registration ' + id + ' is locked; retry', async () => {
    const independence = independenceIssues(stamp, await jobStamps(root));
    if (independence.length) throw Error(independence.join('; '));
    const file = await confined(root, REGISTRATION_DIR + '/' + id + '.json', false);
    if (await readFile(file).then(() => true, e => (e.code === 'ENOENT' ? false : Promise.reject(e)))) throw Error('Registration ' + id + ' already exists; registrations never change, so register under a new id');
    const observed = observationsOf(await readObservations(root), {sourceId, sourceSha256: receipt.sha256, subject: checkSubject}).filter(o => o.imagePx);
    if (!observed.length) throw Error('Registration ' + id + ' has no ' + checkSubject + ' observations of ' + sourceId + '; an observer marks them with photo_observe first');
    const check = crossCheck({h, checkPoints, observations: observed, limitPx});
    const [twice] = check.shared;
    if (twice) throw Error('Registration ' + id + ' matches ' + twice.observationId + ' to both ' + twice.checkPoints.slice(0, -1).join(', ') + ' and ' + twice.checkPoints.at(-1) + '; each check point needs its own observation');
    if (!check.passed) throw Error('Registration ' + id + ' misses its check points: RMS ' + check.rmsPx.toFixed(1) + ' px, max ' + check.maxPx.toFixed(1) + ' px at ' + check.maxAt + ' (limit ' + check.limitPx.toFixed(1) + ' px)');
    const usedIds = new Set(check.points.map(p => p.observationId));
    const observers = [...new Map(observed.filter(o => usedIds.has(o.id)).map(o => [o.observer.id + '/' + o.observer.session, o.observer])).values()];
    const registration = {
      id, sourceId, sourceSha256: receipt.sha256, image: {width, height}, target,
      points, homography: h, mmPerPx: round(scale, 6),
      residualsPx: points.map(p => ({name: p.name, px: round(Math.hypot(...projectPoint(h, p.boardMm).map((v, k) => v - p.imagePx[k])))})),
      interpolationErrorPx: round(interpolationPx),
      crossCheck: {subject: checkSubject, observers, checkPoints, ...check},
      author: stamp,
      status: 'accepted'
    };
    await save(file, registration);
    return registration;
  });
}
```

A refused registration writes nothing: the author fixes the marked points or the check-point list and calls the tool again. The registration file repeats the observer stamps it used, so `jobStamps` finds them there too.

Run: `node skills/pc-part-reconstruction/scripts/check-geometry.mjs`
Expected: `21 geometry, export, reader and renderer tests passed; all geometry is synthetic.`; exit code 0. The line `THREE.BufferGeometryUtils: .mergeGeometries() failed…` printed before it comes from an existing test and is expected.

- [ ] **Step 3: Write the failing tool test**

In `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`, change `assert.equal(toolDefinitions.length,28);` to `assert.equal(toolDefinitions.length,29);`, and add immediately before the final `console.log` line:

```js
await test('photo_register fits the board corners, accepts the registration only when an independent observer\'s holes land on it, and refuses reconstructions, crossed points and perspective', async ({job}) => {
  // A SYNTHETIC 80 x 60 mm board photographed at 0.5 mm per px, with four light holes.
  const holes = [[40, 35], [160, 35], [40, 115], [160, 115]];
  await writeFile(path.join(job, 'board.png'), drawnPng(200, 150, [{box: [20, 15, 180, 135], color: [40, 90, 60]}, ...holes.map(([x, y]) => ({box: [x - 2, y - 2, x + 2, y + 2], color: [200, 200, 190]}))]));
  await executeTool('source_attach', {job, id: 'board', kind: 'manufacturer_photo', file: 'board.png', locator: 'SYNTHETIC board photo', view: 'front'});
  const crop = await executeTool('photo_crop', {job, sourceId: 'board', boxPx: [0, 0, 200, 150]});
  const observer = {observer: 'synthetic-observer', session: 'synthetic-observe-1'};
  for (const imagePx of holes) await executeTool('photo_observe', {job, sourceId: 'board', subject: 'mounting-hole', imagePx, crop: crop.file, ...observer});
  const corner = (name, boardMm, imagePx) => ({name, imagePx, boardMm, sourceId: 'cad', locator: 'SYNTHETIC drawing sheet 1: board outline'});
  const points = [corner('A', [0, 0], [20, 15]), corner('B', [80, 0], [180, 15]), corner('C', [80, 60], [180, 135]), corner('D', [0, 60], [20, 135])];
  const hole = (name, boardMm) => ({name, boardMm, sourceId: 'cad', locator: 'SYNTHETIC drawing sheet 1: hole table'});
  const checkPoints = [hole('H1', [10, 10]), hole('H2', [70, 10]), hole('H3', [10, 50]), hole('H4', [70, 50])];
  const author = {author: 'synthetic-author', session: 'synthetic-register-1'};
  const register = extra => executeTool('photo_register', {job, id: 'top-board', sourceId: 'board', target: 'top', points, checkPoints, ...author, ...extra});
  await assert.rejects(register({author: 'synthetic-observer'}), /The author shares id synthetic-observer with the observer stamp in review\/observations\.json; an author must be a separate agent with its own session/);
  await assert.rejects(register({checkPoints: [...checkPoints.slice(0, 3), hole('H4', [70, 45])]}), /Registration top-board misses its check points: RMS 5\.0 px, max 10\.0 px at H4 \(limit 2\.0 px\)/);
  await writeFile(path.join(job, 'old-model.json'), '{"SYNTHETIC": "an earlier model"}');
  await executeTool('source_attach', {job, id: 'old-model', kind: 'reconstruction', file: 'old-model.json', locator: 'SYNTHETIC earlier model'});
  await assert.rejects(register({points: [{...points[0], sourceId: 'old-model'}, ...points.slice(1)]}), /Registration top-board cites old-model, a reconstruction; no earlier model counts as evidence/);
  await assert.rejects(register({points: [{...points[0], sourceId: 'nowhere'}, ...points.slice(1)]}), /Unknown source receipt nowhere/);
  await assert.rejects(register({points: [{...points[0], locator: ' '}, ...points.slice(1)]}), /points\[0\]: boardMm needs a sourceId and a locator for where the source gives it/);
  await assert.rejects(register({points: [points[0], points[1], {...points[2], imagePx: points[3].imagePx}, {...points[3], imagePx: points[2].imagePx}]}), /registration points are crossed or mirrored/);
  await assert.rejects(register({points: [points[0], points[1], {...points[2], imagePx: [190, 145]}, points[3]]}), /Registration top-board needs perspective: linear interpolation across its points is off by 7\.3 px \(limit 1 px\); register a rectified or orthographic photo/);
  await assert.rejects(register({points: points.slice(0, 3)}), /Registration top-board needs at least four points/);
  await assert.rejects(register({checkSubject: 'shield-corner'}), /Registration top-board has no shield-corner observations of board; an observer marks them with photo_observe first/);
  await assert.rejects(register({checkPoints: [hole('H1', [10, 10]), hole('H1b', [10.5, 10])]}), /Registration top-board matches obs-1 to both H1 and H1b; each check point needs its own observation/);
  const registration = await register({});
  assert.deepEqual([registration.status, registration.mmPerPx, registration.interpolationErrorPx, registration.crossCheck.rmsPx, registration.crossCheck.maxPx, registration.crossCheck.limitPx], ['accepted', 0.5, 0, 0, 0, 2]);
  assert.deepEqual(registration.crossCheck.points.map(p => [p.name, p.observationId]), [['H1', 'obs-1'], ['H2', 'obs-2'], ['H3', 'obs-3'], ['H4', 'obs-4']]);
  assert.deepEqual(registration.crossCheck.observers, [{type: 'agent', id: 'synthetic-observer', session: 'synthetic-observe-1', role: 'observer'}]);
  assert.deepEqual(registration.author, {type: 'agent', id: 'synthetic-author', session: 'synthetic-register-1', role: 'author'});
  assert.equal(registration.sourceSha256, hash(await readFile(path.join(job, 'board.png'))));
  assert.deepEqual(JSON.parse(await readFile(path.join(job, 'registrations/top-board.json'), 'utf8')), registration);
  await assert.rejects(register({}), /Registration top-board already exists; registrations never change, so register under a new id/);
  // Once the job has an author, that agent can no longer observe.
  await assert.rejects(executeTool('photo_observe', {job, sourceId: 'board', subject: 'mounting-hole', imagePx: [40, 35], crop: crop.file, observer: 'synthetic-author', session: 'synthetic-observe-2'}), /The observer shares id synthetic-author with the author stamp in registrations\/top-board\.json/);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: no `PASS` lines; `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` with `28 !== 29`; exit code 1.

- [ ] **Step 4: Register the tool, document it, and allow `appearance.mjs` across the import boundary**

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`:

1. After `import {photoObserve} from './observations.mjs';`, add `import {photoRegister} from './registration.mjs';`.
2. After the `const numbers=…` line, add:

```js
const objects=description=>({type:'array',description,items:{type:'object'}});
```

3. In `definitions`, insert directly before the `['library_source_import',` entry:

```js
 ['photo_register','Fit a photo registration and write it to registrations/<id>.json: at least four points read off photo_crop crops, each with the board position a cited non-reconstruction source gives; accepted only if an independent observer\'s photo_observe check points land within max(2 px, 0.25 mm); called by the author, never the observer',{job,id:str('Registration ID, such as front-top'),sourceId:str('PNG manufacturer_photo receipt ID'),target:str('top|rear'),points:objects('At least four {name, imagePx: [x, y], boardMm: [x, z], sourceId, locator}; the first four, in order around the board, carry the photo texture'),checkPoints:objects('At least two {name, boardMm: [x, z], sourceId, locator}: where the cited source puts the points the observer marked'),checkSubject:str('The photo_observe subject of the check points; default mounting-hole'),author:str('Author agent ID'),session:str('Registration session ID')},['job','id','sourceId','target','points','checkPoints','author','session']],
```

4. In `executeTool`, after `if(name==='photo_observe')return photoObserve(root,args,roots);`, add `if(name==='photo_register')return photoRegister(root,args,roots);` (one leading space, like its neighbours).

The schema gives `points` and `checkPoints` no `minItems`, so `photoRegister` refuses short lists with its own messages ("needs at least four points").

In `skills/pc-part-reconstruction/references/agent-loop.md`, add after the `photo_observe` bullet:

```markdown
- photo_register fits the homography from board millimetres to photo pixels and writes registrations/<id>.json. The author gives at least four points read off photo_crop crops, each with the board position a cited source gives and its locator, such as the board corners of ATX 2.2 §3.1; no point may cite a reconstruction. Crossed, mirrored and perspective points are refused. The registration is accepted only when the check points, such as the mounting holes, which the observer marked beforehand as an unlabelled set with photo_observe, land within max(2 px, 0.25 mm) by RMS and at worst. A registration never changes; register again under a new id. Appearance views cite it with registrationId instead of an inline registration.
```

In `skills/pc-part-reconstruction/scripts/check-library.mjs`, in the test `Importing workflow.mjs or agent-tools.mjs does not load three.js`, change

```js
  const pureGeneratorModules = ['generators/shared/keying.mjs', 'generators/shared/layout.mjs', 'generators/shared/receipts.mjs'];
```

to

```js
  const pureGeneratorModules = ['generators/shared/appearance.mjs', 'generators/shared/keying.mjs', 'generators/shared/layout.mjs', 'generators/shared/receipts.mjs'];
```

The same test asserts that each of these modules imports nothing, which `appearance.mjs` already satisfies.

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `76 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.`; exit code 0.

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: `42 store and library tests passed; all components and sources are synthetic.`; exit code 0.

- [ ] **Step 5: Write the fixture photo and the failing build test**

In `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs`, change `import {syntheticPng} from './test-fidelity-fixture.mjs';` to `import {syntheticPng, drawnPng} from './test-fidelity-fixture.mjs';`, and insert directly before the comment line `// Replace the JSON chunk of a GLB and keep its BIN chunk, for tamper tests.`:

```js
// A SYNTHETIC top photo of the syntheticPart() board at 0.5 mm per px: the 120 x 100 mm board from (10, 10) to
// (250, 210) px, board x to the right and z down, with the housings and holes drawn where syntheticPart() places them.
// Each box is [x0, y0, x1, y1] in px, x1 and y1 exclusive.
export const SYNTHETIC_TOP = {
  width: 260, height: 220,
  boxes: {board: [10, 10, 250, 210], JHDR1: [45, 27, 55, 53], FAN1: [120, 44, 140, 56], MH1: [17, 17, 23, 23], MH2: [237, 197, 243, 203]},
  colors: {board: [40, 90, 60], JHDR1: [30, 30, 34], FAN1: [235, 235, 225], MH1: [200, 200, 190], MH2: [200, 200, 190]}
};
export const syntheticTopPhoto = () => drawnPng(SYNTHETIC_TOP.width, SYNTHETIC_TOP.height, Object.entries(SYNTHETIC_TOP.boxes).map(([name, box]) => ({box, color: SYNTHETIC_TOP.colors[name]})));
export const FIXTURE_OBSERVER = {observer: 'synthetic-observer', session: 'synthetic-observe-1'};
export const FIXTURE_AUTHOR = {author: 'synthetic-author', session: 'synthetic-author-1'};

// Register the SYNTHETIC top photo of a build job through the tools, the way the workflow does: attach it as the
// receipt 'top', crop it, mark the two mounting holes as the observer, then register the four board corners as the
// author, with the holes as check points. Both cite the synthetic board drawing, the receipt 'manual'.
export async function registerFixturePhoto(job, {roots, id = 'top-board'} = {}) {
  const call = (tool, args) => executeTool(tool, {job, ...args}, {roots});
  await mkdir(path.join(job, 'references'), {recursive: true});
  await writeFile(path.join(job, 'references', 'synthetic-top.png'), syntheticTopPhoto());
  await call('source_attach', {id: 'top', kind: 'manufacturer_photo', file: 'references/synthetic-top.png', locator: 'SYNTHETIC top photo, 0.5 mm per px', view: 'front'});
  const crop = await call('photo_crop', {sourceId: 'top', boxPx: [0, 0, SYNTHETIC_TOP.width, SYNTHETIC_TOP.height]});
  for (const imagePx of [[20, 20], [240, 200]]) await call('photo_observe', {sourceId: 'top', subject: 'mounting-hole', imagePx, crop: crop.file, ...FIXTURE_OBSERVER});
  const drawing = (name, boardMm, what) => ({name, boardMm, sourceId: 'manual', locator: 'SYNTHETIC board drawing p.2: ' + what});
  const corner = (name, boardMm, imagePx) => ({...drawing(name, boardMm, 'board outline'), imagePx});
  return call('photo_register', {
    id, sourceId: 'top', target: 'top', ...FIXTURE_AUTHOR,
    points: [corner('A', [0, 0], [10, 10]), corner('B', [120, 0], [250, 10]), corner('C', [120, 100], [250, 210]), corner('D', [0, 100], [10, 210])],
    checkPoints: [drawing('MH1', [5, 5], 'mounting holes'), drawing('MH2', [115, 95], 'mounting holes')]
  });
}

```

The boxes are centred where `syntheticPart()` places each instance: JHDR1 at board (20, 15) is px (50, 40), FAN1 at (60, 20) is px (130, 50), MH1 at (5, 5) is px (20, 20) and MH2 at (115, 95) is px (240, 200).

In `skills/pc-part-reconstruction/scripts/check-build.mjs`:
- add `registerFixturePhoto,` to the import from `./test-library-fixture.mjs`, after `runSyntheticLoop,`;
- after `import {hash} from './job-files.mjs';`, add `import {registrationQuad} from './registration.mjs';`;
- add immediately before the final `console.log` line:

```js
await test('An appearance view may cite a photo_register registration: the build takes its fitted quad and pins the file in the manifest', async () => {
  const job = await createBuildJob(released);
  const registration = await registerFixturePhoto(job, {roots: released});
  const writePart = views => writeFile(path.join(job, 'part.json'), JSON.stringify({...syntheticPart(), appearance: {views}}, null, 2) + '\n');
  const view = {id: 'top-photo', source: 'top', target: 'top', method: 'SYNTHETIC: photo_register top-board', registrationId: 'top-board'};
  await writePart([view]);
  assert.equal((await runBuild(job, 'SYNTHETIC registered top photo')).built, true);
  const manifest = () => readFile(path.join(job, 'build-manifest.json'), 'utf8').then(JSON.parse);
  const registrationFile = path.join(job, 'registrations', 'top-board.json');
  assert.deepEqual((await manifest()).registrations, [{id: 'top-board', sha256: hash(await readFile(registrationFile))}]);
  // The same quad given inline builds the same model.glb, and a manifest with no registrations key.
  const glb = hash(await readFile(path.join(job, 'model.glb')));
  const {registrationId, ...inline} = view;
  await writePart([{...inline, registration: registrationQuad(registration)}]);
  await runBuild(job, 'SYNTHETIC inline quad');
  assert.equal(hash(await readFile(path.join(job, 'model.glb'))), glb);
  assert.equal('registrations' in await manifest(), false);
  for (const [views, pattern] of [
    [[{...view, source: 'front'}], /Appearance view top-photo cites registration top-board, which registers top onto top, not front onto top/],
    [[{...view, registrationId: 'elsewhere'}], /Registration elsewhere is not in registrations\/; register the photo with photo_register/],
    [[{...view, registration: registrationQuad(registration)}], /Appearance view top-photo gives both registration and registrationId; cite the registration only/]
  ]) {
    await writePart(views);
    await assert.rejects(runBuild(job, 'SYNTHETIC refused view'), pattern);
  }
  // A registration file changed after part_build: the rebuild gate names it.
  await writePart([view]);
  await runBuild(job, 'SYNTHETIC registered again');
  await writeFile(registrationFile, JSON.stringify({...JSON.parse(await readFile(registrationFile, 'utf8')), note: 'SYNTHETIC hand edit'}, null, 2) + '\n');
  assert.match(issuesOf(await gatesOf(job), 'rebuild'), /registrations\/top-board\.json changed after the last part_build; run part_build/);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 60 `PASS` lines, then the new test fails with `Error: part.json is invalid: appearance.views[0] top-photo: registration needs four imagePx and four boardMm points`; exit code 1.

- [ ] **Step 6: Resolve registrations in the build and pin them in the manifest**

In `skills/pc-part-reconstruction/scripts/build-job.mjs`:

1. After `import {reconstructionIssues} from './policies.mjs';`, add `import {readRegistration, registrationQuad} from './registration.mjs';`.
2. At the end of `resolveBuild`, replace

```js
  return {generator, part, partSha256: hash(partBytes), sources, components, libraryIssues, images};
}
```

with

```js
  // A view that cites a photo_register registration takes its fitted quad, which reproduces the fitted homography;
  // the manifest pins each registration file by sha256.
  const registrations = [];
  if (Array.isArray(part?.appearance?.views) && part.appearance.views.some(v => v?.registrationId !== undefined)) {
    const views = [];
    for (const view of part.appearance.views) {
      if (view?.registrationId === undefined) {
        views.push(view);
        continue;
      }
      if (view.registration !== undefined) throw Error('Appearance view ' + view.id + ' gives both registration and registrationId; cite the registration only');
      const {registration, sha256} = await readRegistration(root, view.registrationId, state);
      if (registration.sourceId !== view.source || registration.target !== view.target) throw Error('Appearance view ' + view.id + ' cites registration ' + view.registrationId + ', which registers ' + registration.sourceId + ' onto ' + registration.target + ', not ' + view.source + ' onto ' + view.target);
      registrations.push({id: view.registrationId, sha256});
      views.push({...view, registration: registrationQuad(registration)});
    }
    part = {...part, appearance: {...part.appearance, views}};
  }
  return {generator, part, partSha256: hash(partBytes), sources, components, libraryIssues, images, registrations};
}
```

`part` is declared with `let` earlier in `resolveBuild`. `partSha256` stays the hash of the `part.json` bytes.

3. In `generateJob`, add `, registrations: resolved.registrations` to the object passed to `resolved.generator.generate(…)`, after `images: resolved.images`.
4. In `buildGates`, directly after the line `if (manifest && manifest.part?.sha256 !== resolved.partSha256) rebuild.issues.unshift('part.json changed after the last part_build; run part_build');`, add:

```js
  for (const {id, sha256} of resolved.registrations) {
    const built = (manifest?.registrations ?? []).find(r => r.id === id);
    if (built && built.sha256 !== sha256) rebuild.issues.unshift('registrations/' + id + '.json changed after the last part_build; run part_build');
  }
```

In `generators/motherboard/generate.mjs`:
- extend the input comment above `generate` with a third line, `//         registrations: [{id, sha256}] of the photo_register files the views cite}`, moving the closing brace from the `images:` line to it;
- change the signature to `export async function generate({part, partSha256, sources, components, images = new Map(), registrations = []}) {`;
- change `files['build-manifest.json'] = jsonBytes(buildManifest({generator, partSha256, part, sources, components, files}));` to `files['build-manifest.json'] = jsonBytes(buildManifest({generator, partSha256, part, sources, components, files, registrations}));`.

In `generators/shared/assemble.mjs`, change the signature of `buildManifest` to `export function buildManifest({generator, partSha256, part, sources, components, files, registrations = []}) {`, and after its line `    sources: sources.filter(s => cited.has(s.id)).map(s => ({id: s.id, sha256: s.sha256})),` add:

```js
    // Only a build whose views cite photo_register files has this key, so earlier manifests keep their bytes.
    ...(registrations.length ? {registrations} : {}),
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `61 generator and build tests passed; all parts, components and sources are synthetic.`; exit code 0.

- [ ] **Step 7: Write the failing hook test**

In `.claude/hooks/check-protect-evidence.mjs`, add immediately before the final `console.log` line:

```js
test('A tiered job\'s registrations/*.json are written only by photo_register; other jobs\' and other paths stay editable',()=>{
 const target=path.join(tieredJob,'registrations','front-top.json');
 assert.match(decide({tool_name:'Write',tool_input:{file_path:target,content:'{}'}}).reason,/written only by photo_register, and never changes/);
 assert.equal(decide({tool_name:'Edit',tool_input:{file_path:target,old_string:'a',new_string:'b'}}).block,true);
 assert.equal(inRepo('Write',{file_path:'jobs/motherboard/synthetic-tiered/registrations/front-top.json',content:'{}'}),true);
 assert.equal(bashInRepo('rm jobs/motherboard/synthetic-tiered/registrations/front-top.json'),true);
 assert.match(decide({tool_name:'Bash',tool_input:{command:'echo {} > jobs/motherboard/synthetic-tiered/registrations//front-top.json'},cwd:repo}).reason,/Use photo_register instead/);
 assert.equal(bashInRepo('cat jobs/motherboard/synthetic-tiered/registrations/front-top.json'),false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(tieredJob,'registrations','notes.md'),content:'x'}}).block,false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(legacyJob,'registrations','front-top.json'),content:'{}'}}).block,false);
});
```

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: 41 `PASS` lines, then `AssertionError [ERR_ASSERTION]: The "string" argument must be of type string. Received type undefined (undefined)`; exit code 1.

- [ ] **Step 8: Protect registrations in tiered jobs**

In `.claude/hooks/protect-evidence.mjs`:

1. Replace the comment above `const tieredToolFiles=[` (six lines, from `// A tiered job's tool-written files, by their path inside the job…` to `// stay hand-editable. A person can still change these files outside Claude Code.`) with:

```js
// A tiered job's tool-written files, by their path inside the job, and the one tool that writes each: part_review
// writes review.json, part_render review/renders.json, photo_observe review/observations.json and photo_register
// registrations/<id>.json. The job is tiered when the workflow.json of the directory holding that path says target
// "tiered"; that target and files.review, which the audit requires to be review.json, cannot be changed by hand
// (workflowDecision). The files of other jobs stay hand-editable. A person can still change these files outside
// Claude Code.
```

2. After the `photo_observe` row of `tieredToolFiles`, add:

```js
 [/^registrations\/[^/]+\.json$/i,'photo_register','A registration in a tiered job is written only by photo_register, and never changes. Register the photo again under a new id with photo_register, or ask the user to change it by hand.'],
```

3. In `shellWritesVerdicts`, change `if(!/review/i.test(command))return [];` to `if(!/review|registrations/i.test(command))return [];`.

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: `42 evidence-protection hook tests passed`; exit code 0.

- [ ] **Step 9: Run every check**

Run the nine checks from Global Constraints.
Expected: 76, 27, 24, 42, 42, 21, 18, 61, 10, which is 321 in all.

- [ ] **Step 10: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/registration.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/build-job.mjs skills/pc-part-reconstruction/scripts/test-library-fixture.mjs skills/pc-part-reconstruction/scripts/check-geometry.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs skills/pc-part-reconstruction/scripts/check-build.mjs skills/pc-part-reconstruction/scripts/check-library.mjs skills/pc-part-reconstruction/references/agent-loop.md generators/motherboard/generate.mjs generators/shared/assemble.mjs .claude/hooks/protect-evidence.mjs .claude/hooks/check-protect-evidence.mjs
git commit -m "feat: photo_register, least-squares registrations accepted only on an independent observer's check points, cited by appearance views and pinned in the manifest"
```

### Task 5: `placement_measure` and the placement citing rules

Spec §5, decisions D3 and D9, deviation 4. The author marks the four corners of a housing in a gridded crop. `placement_measure` maps them through an accepted registration to board millimetres and appends a stamped entry to `measurements/placements.json`:
- the corners and centre in mm;
- `axisDeg`, the angle of the longer pair of opposite sides modulo 180, or `null` when the sides are equal within twice the uncertainty, as for a round hole;
- `lengthMm`, `widthMm`, `mmPerPx` and the optional `heightMm`;
- `uncertaintyMm` = mm-per-px × √(1² + RMS²), from 1 px of marking and the registration's cross-check RMS;
- `axisUncertaintyDeg` = atan(2u ÷ length);
- the registration's sha256, the method text and the author stamp.

The angle convention matches `rotationDeg`: a board direction (x, z) is at angle a when it points along (cos a, −sin a), which is where local +x points at `rotationDeg` a.

`part_build`'s measured gate then runs `placementIssues` for every instance:
- **Citing a measurement.** An instance cites one with `evidence.position.measurementId`. The measurement must exist, measure this interface, and have been made on the registration file as it is now.
- **Position.** `(x, z)` must be within 0.01 mm of the centre; `(z, −y)` for a rear registration.
- **Rotation.** On the top target, `rotationDeg` must match the long axis within `max(0.01°, axisUncertaintyDeg)`, either way round (deviation 4). The long axis is the built instance's local x or z, whichever its vertices in `model.glb` extend further along.
- **Tier (D9).** A measured position states tier T0. Stating more is the issue `'<ID> position is measured on a photo, so its tier is T0, not <tier>'`, and the placement counts as T0.
- **No measurement.** A position with no measurement is the issue `'<ID> position has no placement measurement; measure it with placement_measure, or cite a kind rule's standard'`, unless a kind rule placed it. The kind-rule path is unchanged.
- **Every failure** marks `placement: 'fail'`, so it counts as T0 (D3), and `part_build` still builds.
- **An unreadable file.** The gate never throws (spec §10). A malformed `measurements/placements.json` is the issue `'measurements/placements.json cannot be read: <reason>'`, and every position citing it then fails as not found. Every later gate reader follows the same rule: observations in Task 6, dimensions in Task 8 and escapes in Task 11.

**Effect on the synthetic fixture.** Every synthetic build job now measures its positions through the tools:
- `createBuildJob` calls the new `measureFixturePlacements` unless given `measure: false`, and `runSyntheticLoop` calls it after writing `part.json`.
- `measureFixturePlacements` registers `SYNTHETIC_TOP`, measures JHDR1, FAN1, MH1 and MH2 on their drawn housings, and rewrites each position to cite its measurement at T0, sourced to the receipt `top`.
- Any other instance is marked as a 4 × 4 mm square on its position. A square has no axis, so its rotation is not checked.
- An instance citing a `standard` receipt is left to its kind rule.

D9 therefore lowers the synthetic JHDR1, MH1 and MH2 from T2 to T1, and eleven existing `check-build.mjs` expectations change, each listed in Step 5. The ATX tests keep their T2 mounts, which is D9's distinction made visible: a kind rule from a standard gives T2, and a photo gives T0.

**Effect on the ASUS job (read-only, measured in the scratch run).**
- Its measured gate goes from 77 to 145 issues: the 68 instances without a measurement or a kind rule each gain `'… has no placement measurement …'`. The nine ATX holes stay with their kind rule.
- It still builds. Plan 5 regenerates it with measured positions.

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/placements.mjs`
- Modify:
  - `skills/pc-part-reconstruction/scripts/agent-tools.mjs`: the `placement_measure` tool
  - `skills/pc-part-reconstruction/scripts/build-job.mjs`: run `placementIssues` in `buildGates`
  - `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs`: `measureFixturePlacements`; `createBuildJob` and `runSyntheticLoop` use it
  - `.claude/hooks/protect-evidence.mjs`: the `measurements/placements.json` row
  - `skills/pc-part-reconstruction/references/agent-loop.md`: the `placement_measure` bullet
- Test: `check-agent-tools.mjs`, `check-build.mjs` (one new test and eleven updated expectations), `.claude/hooks/check-protect-evidence.mjs`

**Interfaces:**
- Consumes: `readRegistration`, `mmPerPx` (Task 4); `projectPoint` from `appearance.mjs`; `invertRigid`, `transformPoint` from `transform.mjs`; the policies of Task 1; `registerFixturePhoto`, `SYNTHETIC_TOP`, `FIXTURE_AUTHOR`, `FIXTURE_OBSERVER` (Task 4).
- Produces, in `placements.mjs`:
  - `PLACEMENTS_FILE = 'measurements/placements.json'`, `POSITION_TOLERANCE_MM = 0.01`, `ROTATION_TOLERANCE_DEG = 0.01`, `MARKING_UNCERTAINTY_PX = 1`
  - `axisDifference(a, b)` → degrees from 0 to 90 between two sign-free axes
  - `invertHomography(h)` → 9 numbers
  - `measureCorners(registration, cornersPx)` → `{cornersMm, centreMm, axisDeg, lengthMm, widthMm, mmPerPx, uncertaintyMm, axisUncertaintyDeg}`
  - `readPlacements(root)` → `Promise<entry[]>`
  - `placementMeasure(root, {interfaceId, registrationId, cornersPx, heightMm?, author, session})` → the entry `{id: 'pm-<n>', interfaceId, registrationId, registrationSha256, sourceId, sourceSha256, target, cornersPx, …measureCorners, heightMm?, method, author}`
  - `placementIssues({root, state, resolved, geometry, kindRuled: Set})` → `Promise<{issues, failed}>`
- Produces, in `agent-tools.mjs`: the tool `placement_measure {job, interfaceId, registrationId, cornersPx: number[2][4], heightMm?, author, session}`.
- Produces, in `test-library-fixture.mjs`: `measureFixturePlacements(job, {roots})` → `{registration, placements: {interfaceId: entry}}`; `createBuildJob(roots, {part, measure = true})`.

- [ ] **Step 1: Write the failing tool test**

In `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`:
- change `import {createLibrary,approveComponent} from './test-library-fixture.mjs';` to `import {createLibrary,approveComponent,registerFixturePhoto,SYNTHETIC_TOP,FIXTURE_AUTHOR,FIXTURE_OBSERVER} from './test-library-fixture.mjs';`;
- change `assert.equal(toolDefinitions.length,29);` to `assert.equal(toolDefinitions.length,30);`;
- add immediately before the final `console.log` line:

```js
await test('placement_measure maps housing corners through the registration to a centre, a long axis, a size and an uncertainty', async ({job}) => {
  await writeFile(path.join(job, 'manual.txt'), 'SYNTHETIC board drawing for software tests');
  await executeTool('source_attach', {job, id: 'manual', kind: 'manufacturer_manual', file: 'manual.txt', locator: 'SYNTHETIC board drawing'});
  await registerFixturePhoto(job);
  const corners = ([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const measure = extra => executeTool('placement_measure', {job, interfaceId: 'JHDR1', registrationId: 'top-board', cornersPx: corners(SYNTHETIC_TOP.boxes.JHDR1), ...FIXTURE_AUTHOR, ...extra});
  const header = await measure({heightMm: 8.5});
  assert.deepEqual([header.id, header.cornersMm, header.centreMm, header.axisDeg, header.lengthMm, header.widthMm, header.mmPerPx, header.uncertaintyMm, header.axisUncertaintyDeg, header.heightMm, header.target], ['pm-1', [[17.5, 8.5], [22.5, 8.5], [22.5, 21.5], [17.5, 21.5]], [20, 15], 90, 13, 5, 0.5, 0.5, 4.3987, 8.5, 'top']);
  assert.equal(header.registrationSha256, hash(await readFile(path.join(job, 'registrations/top-board.json'))));
  assert.deepEqual(header.author, {type: 'agent', id: 'synthetic-author', session: 'synthetic-author-1', role: 'author'});
  const fan = await measure({interfaceId: 'FAN1', cornersPx: corners(SYNTHETIC_TOP.boxes.FAN1)});
  assert.deepEqual([fan.id, fan.centreMm, fan.axisDeg, fan.lengthMm, fan.widthMm], ['pm-2', [60, 20], 0, 10, 6]);
  // A round hole has no long axis, and a housing turned 45° has its axis at 135°: (cos 135°, -sin 135°) runs along +x +z.
  const hole = await measure({interfaceId: 'MH1', cornersPx: corners(SYNTHETIC_TOP.boxes.MH1)});
  assert.deepEqual([hole.centreMm, hole.axisDeg, hole.axisUncertaintyDeg, hole.lengthMm], [[5, 5], null, null, 3]);
  const tilted = await measure({interfaceId: 'TILT1', cornersPx: [[100, 100], [110, 90], [130, 110], [120, 120]]});
  assert.deepEqual([tilted.centreMm, tilted.axisDeg], [[52.5, 47.5], 135]);
  await assert.rejects(measure({cornersPx: [[45, 27], [55, 53], [55, 27], [45, 53]]}), /cornersPx must be the four housing corners in order around the housing, with no three on one line/);
  await assert.rejects(measure({cornersPx: [[-1, 27], [55, 27], [55, 53], [45, 53]]}), /cornersPx \[-1, 27\] lies outside the 260 x 220 px photo/);
  await assert.rejects(measure({cornersPx: corners(SYNTHETIC_TOP.boxes.JHDR1).slice(0, 3)}), /cornersPx must have 4 items/);
  await assert.rejects(measure({registrationId: 'elsewhere'}), /Registration elsewhere is not in registrations\//);
  await assert.rejects(measure({author: FIXTURE_OBSERVER.observer}), /The author shares id synthetic-observer with the observer stamp in review\/observations\.json/);
  assert.deepEqual(JSON.parse(await readFile(path.join(job, 'measurements/placements.json'), 'utf8')).placements.map(p => [p.id, p.interfaceId]), [['pm-1', 'JHDR1'], ['pm-2', 'FAN1'], ['pm-3', 'MH1'], ['pm-4', 'TILT1']]);
});
```

The job of this test is a fan job with the receipt `cad` only, so it attaches the `manual` receipt that `registerFixturePhoto` cites.

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: no `PASS` lines; `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` with `29 !== 30`; exit code 1.

- [ ] **Step 2: Write `placements.mjs`**

Create `skills/pc-part-reconstruction/scripts/placements.mjs`:

```js
// Placement measurement (spec §5) and the rules for citing it (decisions D3 and D9). An author marks the four corners
// of a housing in a registered photo; the tool maps them to board millimetres through the registration and records the
// centre, the long-axis angle, the size and the uncertainty. part_build then checks every instance position against
// its measurement. A position that is neither measured nor dimensioned by a kind rule is a measured-gate issue, and
// a measured position is T0. No three.js.
import {mkdir} from 'node:fs/promises';
import {confined, json, save, withFileLock} from './job-files.mjs';
import {mmPerPx, readRegistration} from './registration.mjs';
import {independenceIssues, jobStamps, stampIssues, stampOf} from './policies.mjs';
import {invertRigid, transformPoint} from './transform.mjs';
import {projectPoint} from '../../../generators/shared/appearance.mjs';

export const PLACEMENTS_FILE = 'measurements/placements.json';
export const POSITION_TOLERANCE_MM = 0.01, ROTATION_TOLERANCE_DEG = 0.01;
export const MARKING_UNCERTAINTY_PX = 1;
const INSTANCE_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

const round = (value, places = 4) => Math.round(value * 10 ** places) / 10 ** places;
const mod = (value, m) => ((value % m) + m) % m;
// The angle between two axis directions, in degrees from 0 to 90: axes have no sign, so 0° and 180° are the same.
export const axisDifference = (a, b) => Math.abs(mod(a - b + 90, 180) - 90);

// The inverse of a homography, row-major with H[8] = 1.
export function invertHomography(h) {
  const [a, b, c, d, e, f, g, k, l] = h;
  const inverse = [e * l - f * k, c * k - b * l, b * f - c * e, f * g - d * l, a * l - c * g, c * d - a * f, d * k - e * g, b * g - a * k, a * e - b * d];
  if (Math.abs(inverse[8]) < 1e-15) throw Error('registration homography cannot be inverted');
  return inverse.map(v => v / inverse[8]);
}

// The housing a photo shows between four corners [x, y] in order: its corners and centre on the target plane in mm,
// the long-axis angle modulo 180 (null when the sides are equal within the uncertainty, as for a round hole), the
// two side lengths, and the uncertainty of a marked point combined with the registration RMS.
export function measureCorners(registration, cornersPx) {
  const area = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const turns = [0, 1, 2, 3].map(i => area(cornersPx[i], cornersPx[(i + 1) % 4], cornersPx[(i + 2) % 4]));
  if (!(turns.every(t => t > 0) || turns.every(t => t < 0))) throw Error('cornersPx must be the four housing corners in order around the housing, with no three on one line');
  const toMm = invertHomography(registration.homography);
  const cornersMm = cornersPx.map(p => projectPoint(toMm, p));
  const centreMm = [0, 1].map(k => cornersMm.reduce((s, p) => s + p[k], 0) / 4);
  const side = (i, j) => [cornersMm[j][0] - cornersMm[i][0], cornersMm[j][1] - cornersMm[i][1]];
  const [s01, s12, s32, s03] = [side(0, 1), side(1, 2), side(3, 2), side(0, 3)];
  const along = [(s01[0] + s32[0]) / 2, (s01[1] + s32[1]) / 2], across = [(s12[0] + s03[0]) / 2, (s12[1] + s03[1]) / 2];
  const [long, short] = Math.hypot(...along) >= Math.hypot(...across) ? [along, across] : [across, along];
  const lengthMm = Math.hypot(...long), widthMm = Math.hypot(...short);
  const scale = mmPerPx(registration.homography, centreMm);
  const uncertaintyMm = scale * Math.hypot(MARKING_UNCERTAINTY_PX, registration.crossCheck?.rmsPx ?? 0);
  // A board axis (x, z) is at angle a when it points along (cos a, -sin a): the direction local +x takes at rotationDeg a.
  const axisDeg = lengthMm - widthMm > 2 * uncertaintyMm ? round(mod(Math.atan2(-long[1], long[0]) * 180 / Math.PI, 180)) : null;
  return {
    cornersMm: cornersMm.map(p => p.map(v => round(v))), centreMm: centreMm.map(v => round(v)), axisDeg,
    lengthMm: round(lengthMm), widthMm: round(widthMm), mmPerPx: round(scale, 6), uncertaintyMm: round(uncertaintyMm),
    axisUncertaintyDeg: axisDeg === null ? null : round(Math.atan2(2 * uncertaintyMm, lengthMm) * 180 / Math.PI)
  };
}

// The placement measurements of a job, oldest first. A job with no measurements file has none.
export async function readPlacements(root) {
  let file;
  try {
    file = await confined(root, PLACEMENTS_FILE);
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  return (await json(file)).placements ?? [];
}

// placement_measure: append one stamped measurement to measurements/placements.json.
export async function placementMeasure(root, {interfaceId, registrationId, cornersPx, heightMm, author, session}) {
  if (!INSTANCE_ID.test(interfaceId)) throw Error('interfaceId must match ' + INSTANCE_ID);
  if (heightMm !== undefined && !(heightMm > 0)) throw Error('heightMm must be a positive number of millimetres');
  const stamp = stampOf({agent: author, session}, 'author');
  const stampProblems = stampIssues(stamp, 'author');
  if (stampProblems.length) throw Error(stampProblems.join('; '));
  const state = await json(await confined(root, 'workflow.json'));
  const {registration, sha256} = await readRegistration(root, registrationId, state);
  const {width, height} = registration.image;
  for (const [x, y] of cornersPx) if (!(x >= 0 && y >= 0 && x <= width && y <= height)) throw Error('cornersPx [' + x + ', ' + y + '] lies outside the ' + width + ' x ' + height + ' px photo');
  const measured = measureCorners(registration, cornersPx);
  await mkdir(await confined(root, 'measurements', false), {recursive: true});
  return withFileLock(await confined(root, 'measurements/placements.lock', false), 'The placement measurements of ' + root + ' are locked; retry', async () => {
    const independence = independenceIssues(stamp, await jobStamps(root));
    if (independence.length) throw Error(independence.join('; '));
    const placements = await readPlacements(root);
    const entry = {
      id: 'pm-' + (placements.length + 1), interfaceId, registrationId, registrationSha256: sha256,
      sourceId: registration.sourceId, sourceSha256: registration.sourceSha256, target: registration.target,
      cornersPx, ...measured, ...(heightMm !== undefined ? {heightMm} : {}),
      method: 'The four housing corners marked on ' + registration.sourceId + ' and mapped to board mm through registration ' + registrationId + '; the centre is their mean, the axis the longer pair of opposite sides, and the uncertainty ' + MARKING_UNCERTAINTY_PX + ' px of marking combined with the registration RMS of ' + (registration.crossCheck?.rmsPx ?? 0) + ' px',
      author: stamp
    };
    await save(await confined(root, PLACEMENTS_FILE, false), {placements: [...placements, entry]});
    return entry;
  });
}

// The long axis of a built instance in its own frame, 'x' or 'z', whichever its vertices extend further along. It is
// read from the instance node of model.glb, so it is the component's footprint whatever part.json now says.
function footprintAxis(geometry, id) {
  const node = geometry.byName.get('instance:' + id);
  const points = node ? geometry.subtree(node).flatMap(n => geometry.vertices(n)) : [];
  if (!points.length) return null;
  const inverse = invertRigid(node.world);
  const local = points.map(p => transformPoint(inverse, p));
  const extent = k => local.reduce((hi, p) => Math.max(hi, p[k]), -Infinity) - local.reduce((lo, p) => Math.min(lo, p[k]), Infinity);
  return extent(0) >= extent(2) ? 'x' : 'z';
}

// The placement citing rules, for buildGates. kindRuled: the instance IDs a kind rule measures. Returns
// {issues, failed}: a failed placement counts as T0, and issues fail the measured gate.
export async function placementIssues({root, state, resolved, geometry, kindRuled}) {
  const issues = [], failed = new Set();
  // A gate never throws (spec §10): an unreadable measurements file is an issue, and every citation of it then fails.
  let recorded = [];
  try {
    recorded = await readPlacements(root);
  } catch (e) {
    issues.push(PLACEMENTS_FILE + ' cannot be read: ' + e.message);
  }
  const placements = new Map(recorded.map(p => [p.id, p]));
  const registrations = new Map();
  const registrationSha = async id => {
    if (!registrations.has(id)) registrations.set(id, await readRegistration(root, id, state).then(r => r.sha256, () => null));
    return registrations.get(id);
  };
  for (const instance of resolved.part.instances) {
    const fail = message => {
      issues.push(instance.id + ' ' + message);
      failed.add(instance.id);
    };
    const position = instance.evidence?.position ?? {};
    if (position.measurementId === undefined) {
      if (!kindRuled.has(instance.id)) fail('position has no placement measurement; measure it with placement_measure, or cite a kind rule\'s standard');
      continue;
    }
    const m = placements.get(position.measurementId);
    if (!m) {
      fail('position cites placement measurement ' + position.measurementId + ', which is not in ' + PLACEMENTS_FILE);
      continue;
    }
    if (m.interfaceId !== instance.id) {
      fail('position cites placement measurement ' + m.id + ', which measures ' + m.interfaceId);
      continue;
    }
    if (await registrationSha(m.registrationId) !== m.registrationSha256) {
      fail('placement measurement ' + m.id + ' was made on another version of registration ' + m.registrationId + '; measure it again');
      continue;
    }
    if (position.tier !== 'T0') fail('position is measured on a photo, so its tier is T0, not ' + position.tier);
    const [x, y, z] = instance.placement.positionMm;
    const onPlane = m.target === 'rear' ? [z, -y] : [x, z];
    const offset = Math.hypot(onPlane[0] - m.centreMm[0], onPlane[1] - m.centreMm[1]);
    if (offset > POSITION_TOLERANCE_MM) fail('position ' + (m.target === 'rear' ? '(z, -y)' : '(x, z)') + ' [' + onPlane.map(v => round(v)).join(', ') + '] is ' + offset.toFixed(4) + ' mm from placement measurement ' + m.id + ' centre [' + m.centreMm.join(', ') + '] (tolerance ' + POSITION_TOLERANCE_MM + ' mm)');
    if (m.target === 'top' && m.axisDeg !== null && geometry) {
      const axis = footprintAxis(geometry, instance.id);
      if (!axis) fail('has no instance node in model.glb to measure its long axis');
      else {
        const turn = axis === 'x' ? 0 : 90;
        const tolerance = Math.max(ROTATION_TOLERANCE_DEG, m.axisUncertaintyDeg);
        if (axisDifference(instance.placement.rotationDeg - turn, m.axisDeg) > tolerance) {
          const expected = mod(m.axisDeg + turn, 180);
          fail('rotation ' + instance.placement.rotationDeg + '° does not match placement measurement ' + m.id + ': its long axis (local ' + axis + ') is at ' + m.axisDeg + '° ± ' + tolerance + '°, so rotationDeg is ' + round(expected, 2) + ' or ' + round(expected + 180, 2));
        }
      }
    }
  }
  return {issues, failed: [...failed]};
}
```

Local z points along (sin a, cos a) at `rotationDeg` a, which is the direction at a − 90°. So a footprint that is long along local z matches the measured axis when `rotationDeg − 90` does. The same holds on the bottom side, whose extra half-turn about x only reverses local z.

- [ ] **Step 3: Register the tool and document it**

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`:

1. After `import {photoRegister} from './registration.mjs';`, add `import {placementMeasure} from './placements.mjs';`.
2. In `definitions`, insert directly before the `['library_source_import',` entry:

```js
 ['placement_measure','Measure one housing on a registered photo and append it to measurements/placements.json: its four corners read off a photo_crop crop, mapped to board mm, give the centre, the long-axis angle modulo 180, the size and the uncertainty; part.json cites it as evidence.position.measurementId; called by the author',{job,interfaceId:str('Instance ID in part.json'),registrationId:str('Accepted photo_register registration'),cornersPx:{type:'array',description:'The four housing corners [x, y] in full-image px, in order around the housing',items:{type:'array',items:{type:'number'},minItems:2,maxItems:2},minItems:4,maxItems:4},heightMm:{type:'number',description:'Optional housing height from the component drawing'},author:str('Author agent ID'),session:str('Measurement session ID')},['job','interfaceId','registrationId','cornersPx','author','session']],
```

3. In `executeTool`, after the line ` if(name==='photo_register')return photoRegister(root,args,roots);`, add the line ` if(name==='placement_measure')return placementMeasure(root,args);`.

In `skills/pc-part-reconstruction/references/agent-loop.md`, add after the `photo_register` bullet:

```markdown
- placement_measure maps the four housing corners of one instance, read off a photo_crop crop, through an accepted registration to board millimetres, and appends the centre, the long-axis angle modulo 180, the length, the width and the uncertainty to measurements/placements.json. part.json cites it as evidence.position.measurementId at tier T0: the build checks the position within 0.01 mm of the centre and the rotation against the long axis within its uncertainty, either way round, since a rectangle cannot tell 0° from 180°; the landmark gate decides that. A position with no measurement fails the measured gate unless a kind rule dimensions it from a standard, as the ATX holes are, at T2.
```

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `77 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.`; exit code 0.

- [ ] **Step 4: Measure the fixture's positions through the tools**

In `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs`:

1. After `import {syntheticPng, drawnPng} from './test-fidelity-fixture.mjs';`, add `import {projectPoint} from '../../../generators/shared/appearance.mjs';`.
2. Change the signature `export async function createBuildJob(roots, {part = syntheticPart()} = {}) {` to `export async function createBuildJob(roots, {part = syntheticPart(), measure = true} = {}) {`, and in its body replace the last two lines

```js
  await writeFile(path.join(job, 'part.json'), JSON.stringify(part, null, 2) + '\n');
  return job;
```

with

```js
  await writeFile(path.join(job, 'part.json'), JSON.stringify(part, null, 2) + '\n');
  if (measure) await measureFixturePlacements(job, {roots});
  return job;
```

3. In `runSyntheticLoop`, after `await writeFile(path.join(job, 'part.json'), JSON.stringify(syntheticPart(), null, 2) + '\n');`, add `await measureFixturePlacements(job, {roots});`.
4. Insert directly before the comment line `// Replace the JSON chunk of a GLB and keep its BIN chunk, for tamper tests.`:

```js
// Measure every part.json position on the SYNTHETIC top photo through the tools, as the author: register the photo,
// then one placement_measure for each instance, which then cites its measurement at T0 (D9). An instance drawn in the
// photo is measured on its housing; any other is marked as a 4 x 4 mm square centred on its position, which has no
// long axis, so its rotation is not checked. An instance whose position cites a standard is left to its kind rule.
// Returns {registration, placements: {interfaceId: measurement}}.
export async function measureFixturePlacements(job, {roots} = {}) {
  const registration = await registerFixturePhoto(job, {roots});
  const state = JSON.parse(await readFile(path.join(job, 'workflow.json'), 'utf8'));
  const standards = new Set((state.sources ?? []).filter(s => s.kind === 'standard').map(s => s.id));
  const file = path.join(job, 'part.json'), part = JSON.parse(await readFile(file, 'utf8')), placements = {};
  const toPx = ([x, z]) => projectPoint(registration.homography, [x, z]);
  for (const instance of part.instances) {
    if ((instance.evidence?.position?.sources ?? []).some(id => standards.has(id))) continue;
    const [x, , z] = instance.placement.positionMm;
    const drawn = instance.id !== 'board' && SYNTHETIC_TOP.boxes[instance.id];
    const cornersPx = drawn
      ? [[drawn[0], drawn[1]], [drawn[2], drawn[1]], [drawn[2], drawn[3]], [drawn[0], drawn[3]]]
      : [[x - 2, z - 2], [x + 2, z - 2], [x + 2, z + 2], [x - 2, z + 2]].map(toPx);
    const measured = await executeTool('placement_measure', {job, interfaceId: instance.id, registrationId: registration.id, cornersPx, ...FIXTURE_AUTHOR}, {roots});
    placements[instance.id] = measured;
    instance.evidence.position = {tier: 'T0', sources: ['top'], locator: 'SYNTHETIC top photo, placement_measure ' + measured.id, measurementId: measured.id};
  }
  await writeFile(file, JSON.stringify(part, null, 2) + '\n');
  return {registration, placements};
}

```

- [ ] **Step 5: Update the build tests for measured positions, and write the failing placement test**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, add `measureFixturePlacements,` to the import from `./test-library-fixture.mjs`, after `registerFixturePhoto,`. After `import {registrationQuad} from './registration.mjs';`, add `import {placementIssues} from './placements.mjs';`. Then make these eleven changes. Each one follows from D9, from the new citing rule, or from the fixture now citing the receipt `top`:

1. In `A built job with released components passes its library, measured and rebuild gates`, change `assert.deepEqual(manifest.sources.map(s => s.id), ['manual', 'front', 'side']);` to `assert.deepEqual(manifest.sources.map(s => s.id), ['manual', 'side', 'top']);`. FAN1 no longer cites `front`.
2. In `A reviewed tiered job releases on agent verdicts alone, with achieved tiers and its tier gap`, replace

```js
  assert.deepEqual(report.tiers.tiers, {appearance: 'T0', interfaces: {JHDR1: 'T2', FAN1: 'T1', MH1: 'T2', MH2: 'T2'}});
  assert.match(report.tiers.details.FAN1.missing.T2.join('; '), /instance tier T0 is below T2/);
```

with

```js
  // Every position is measured on the SYNTHETIC top photo, so every placement is T0 (D9) and no interface reaches T2.
  assert.deepEqual(report.tiers.tiers, {appearance: 'T0', interfaces: {JHDR1: 'T1', FAN1: 'T1', MH1: 'T1', MH2: 'T1'}});
  assert.match(report.tiers.details.JHDR1.missing.T2.join('; '), /instance tier T0 is below T2 \(shape T2, placement T0\)/);
```

and replace

```js
  assert.deepEqual(receipt.tiers.interfaces, {JHDR1: 'T2', FAN1: 'T1', MH1: 'T2', MH2: 'T2'});
  assert.deepEqual(receipt.tierGap, {interfaces: {FAN1: {required: 'T2', achieved: 'T1'}}});
```

with

```js
  assert.deepEqual(receipt.tiers.interfaces, {JHDR1: 'T1', FAN1: 'T1', MH1: 'T1', MH2: 'T1'});
  const gap = {required: 'T2', achieved: 'T1'};
  assert.deepEqual(receipt.tierGap, {interfaces: {JHDR1: gap, FAN1: gap, MH1: gap, MH2: gap}});
```

3. Replace the head of the test `An open T2 finding lowers the tier without blocking; an open T1 finding blocks release`:

```js
await test('An open T2 finding lowers the tier without blocking; an open T1 finding blocks release', async () => {
  const job = await reviewedJob();
  await executeTool('observation_record', {job, interfaceId: 'JHDR1', feature: 'dimensions', verdict: 'defect', note: 'SYNTHETIC housing 0.2 mm too long'});
  let report = await verify(job);
  assert.equal(report.ready, true, JSON.stringify(report.gates.filter(g => g.status !== 'pass')));
  assert.equal(report.tiers.tiers.interfaces.JHDR1, 'T1');
  assert.deepEqual(report.tiers.details.JHDR1.cappedBy, ['finding-1']);
```

with

```js
await test('An open T2 finding does not block release; an open T1 finding blocks it', async () => {
  const job = await reviewedJob();
  await executeTool('observation_record', {job, interfaceId: 'JHDR1', feature: 'dimensions', verdict: 'defect', note: 'SYNTHETIC housing 0.2 mm too long'});
  let report = await verify(job);
  assert.equal(report.ready, true, JSON.stringify(report.gates.filter(g => g.status !== 'pass')));
  // The measured T0 placement already holds JHDR1 at T1, so the T2 cap changes nothing (check-tiers tests the cap).
  assert.equal(report.tiers.tiers.interfaces.JHDR1, 'T1');
  assert.deepEqual(report.tiers.details.JHDR1.cappedBy, []);
```

The rest of the test is unchanged. `Open findings cap their interface below the feature tier` in `check-tiers.mjs` keeps testing the cap itself.

4. In `The whole loop runs through agent tools, and its release still reports deprecation and tampering`, change `assert.deepEqual(loop.release.tiers.interfaces, {JHDR1: 'T2', FAN1: 'T1', MH1: 'T2', MH2: 'T2'});` to `assert.deepEqual(loop.release.tiers.interfaces, {JHDR1: 'T1', FAN1: 'T1', MH1: 'T1', MH2: 'T1'});`. `runSyntheticLoop` now measures its positions. The step list it asserts is unchanged.
5. In `A hand-made job switched to target tiered fails its build gates until part_build generates the outputs`, replace `  const generated = await builtJob();` with:

```js
  // Unmeasured, so the copied part.json cites only the receipts copied below.
  const generated = await builtJob(released, {measure: false});
```

6. In `An interface missing from the instance review loses its tier while the others keep theirs`, change `assert.deepEqual(report.tiers.tiers.interfaces, {JHDR1: 'T2', FAN1: null, MH1: 'T2', MH2: 'T2'});` to `assert.deepEqual(report.tiers.tiers.interfaces, {JHDR1: 'T1', FAN1: null, MH1: 'T1', MH2: 'T1'});`.
7. Replace `atxJob` so that the standard is attached before the fixture measures, and the mounts stay with their kind rule:

```js
async function atxJob(part, {roots = atxRoots, file = atxStandIn} = {}) {
  const job = await createBuildJob(roots, {part, measure: false});
  await executeTool('source_import', {job, id: 'atx', kind: 'standard', path: file, locator: 'SYNTHETIC ATX Figure 3'}, {roots});
  // The headers are measured on the photo; the mounts cite the standard, so the kind rule places them.
  await measureFixturePlacements(job, {roots});
  await runBuild(job, 'SYNTHETIC ATX build', roots);
  return job;
}
```

8. In `A position citing the ATX specification counts as T2 only while the measured gate finds it on its ATX hole`, replace `  assert.deepEqual(passing.tiers.tiers.interfaces, {JHDR1: 'T2', FAN1: 'T1', MH1: 'T2', MH2: 'T2'});` with

```js
  // The kind rule dimensions the mounts from the standard (T2); the headers are measured on the photo (T0, D9).
  assert.deepEqual(passing.tiers.tiers.interfaces, {JHDR1: 'T1', FAN1: 'T1', MH1: 'T2', MH2: 'T2'});
```

and change `assert.deepEqual(failing.tiers.tiers.interfaces, {JHDR1: 'T2', FAN1: 'T1', MH1: 'T1', MH2: 'T2'});` to `assert.deepEqual(failing.tiers.tiers.interfaces, {JHDR1: 'T1', FAN1: 'T1', MH1: 'T1', MH2: 'T2'});`.
9. In `The ATX rule fails a citation from a board that is not ATX, a board of the wrong size and a library without the standard`, replace

```js
  const unrelated = await atxJob(atxPart({offsetMm: 0.05}), {file: otherBytes});
  assert.equal(await measuredIssues(unrelated), '');
  assert.equal((await gatesOf(unrelated, atxRoots)).measured.MH1.placement, undefined);
```

with

```js
  // With no kind rule to dimension them, the mounts' positions are unmeasured, so they fail the gate and count as T0.
  const unrelated = await atxJob(atxPart({offsetMm: 0.05}), {file: otherBytes});
  assert.equal(await measuredIssues(unrelated), ['MH1', 'MH2'].map(id => id + ' position has no placement measurement; measure it with placement_measure, or cite a kind rule\'s standard').join('; '));
  assert.equal((await gatesOf(unrelated, atxRoots)).measured.MH1.placement, 'fail');
```

Before, a position citing a document that is not the standard passed silently at its stated tier; the new rule closes that.

10. In the same test, replace

```js
  const missing = await atxJob(atxPart(), {roots: released});
  assert.equal(issuesOf(await gatesOf(missing), 'measured'), 'kind rule atx: Library source lib:atx-specification-2-2 is not in library/sources/index.json');
```

with

```js
  // The rule cannot run, so nothing dimensions the mounts either.
  const missing = await atxJob(atxPart(), {roots: released});
  assert.equal(issuesOf(await gatesOf(missing), 'measured'), ['kind rule atx: Library source lib:atx-specification-2-2 is not in library/sources/index.json', ...['MH1', 'MH2'].map(id => id + ' position has no placement measurement; measure it with placement_measure, or cite a kind rule\'s standard')].join('; '));
```

11. In Task 1's test `A position citing a reconstruction is a measured issue, and its placement counts as T0`, replace its first five lines

```js
  const part = syntheticPart();
  part.instances[1].evidence.position.sources = ['front', 'old-model'];
  const job = await createBuildJob(released, {part});
  await writeFile(path.join(job, 'references', 'old-model.json'), 'SYNTHETIC earlier model registration; not evidence');
  await runWorkflow('attach-source', job, {id: 'old-model', kind: 'reconstruction', file: 'references/old-model.json', locator: 'SYNTHETIC earlier model'});
```

with

```js
  const job = await createBuildJob(released);
  await writeFile(path.join(job, 'references', 'old-model.json'), 'SYNTHETIC earlier model registration; not evidence');
  await runWorkflow('attach-source', job, {id: 'old-model', kind: 'reconstruction', file: 'references/old-model.json', locator: 'SYNTHETIC earlier model'});
  // FAN1 keeps its placement measurement and also cites the earlier model.
  const file = path.join(job, 'part.json'), part = JSON.parse(await readFile(file, 'utf8'));
  part.instances[1].evidence.position.sources.push('old-model');
  await writeFile(file, JSON.stringify(part, null, 2) + '\n');
```

Also, in Task 4's test `An appearance view may cite a photo_register registration: …`, change `const job = await createBuildJob(released);` to `const job = await createBuildJob(released, {measure: false});`. That test registers the photo itself.

Then add immediately before the final `console.log` line:

```js
await test('part_build checks each position against its placement measurement, and a position measured on a photo is T0', async () => {
  const job = await createBuildJob(released);
  assert.equal((await runBuild(job)).built, true);
  const file = path.join(job, 'part.json'), measuredPart = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(measuredPart.instances.map(i => [i.id, i.evidence.position.tier, i.evidence.position.measurementId]), [['JHDR1', 'T0', 'pm-1'], ['FAN1', 'T0', 'pm-2'], ['MH1', 'T0', 'pm-3'], ['MH2', 'T0', 'pm-4']]);
  assert.equal(gateOf(await gatesOf(job), 'measured').status, 'pass');
  // The rules on edited copies of part.json, against the built model and the recorded measurements.
  const geometry = readGeometry(await readFile(path.join(job, 'model.glb')));
  const check = async (edit, kindRuled = new Set()) => {
    const part = structuredClone(measuredPart);
    edit(Object.fromEntries(part.instances.map(i => [i.id, i])));
    return placementIssues({root: job, state: await stateOf(job), resolved: {part}, geometry, kindRuled});
  };
  assert.deepEqual(await check(() => {}), {issues: [], failed: []});
  // D9: a measured position is T0 whatever tier it states, and stating more is a measured issue.
  assert.deepEqual(await check(p => { p.JHDR1.evidence.position.tier = 'T2'; }), {issues: ['JHDR1 position is measured on a photo, so its tier is T0, not T2'], failed: ['JHDR1']});
  assert.deepEqual((await check(p => { p.JHDR1.placement.positionMm = [20.5, 0, 15]; })).issues, ['JHDR1 position (x, z) [20.5, 15] is 0.5000 mm from placement measurement pm-1 centre [20, 15] (tolerance 0.01 mm)']);
  // A rectangle cannot tell 0° from 180°, and the rotation may round to the board grid within the axis uncertainty.
  assert.deepEqual((await check(p => { p.JHDR1.placement.rotationDeg = 270; })).issues, []);
  assert.deepEqual((await check(p => { p.FAN1.placement.rotationDeg = 3; })).issues, []);
  assert.deepEqual((await check(p => { p.FAN1.placement.rotationDeg = 90; })).issues, ['FAN1 rotation 90° does not match placement measurement pm-2: its long axis (local x) is at 0° ± 5.7106°, so rotationDeg is 0 or 180']);
  // A round hole has no long axis, so any rotation matches.
  assert.deepEqual((await check(p => { p.MH1.placement.rotationDeg = 45; })).issues, []);
  const unmeasured = p => { delete p.JHDR1.evidence.position.measurementId; };
  assert.deepEqual((await check(unmeasured)).issues, ['JHDR1 position has no placement measurement; measure it with placement_measure, or cite a kind rule\'s standard']);
  assert.deepEqual(await check(unmeasured, new Set(['JHDR1'])), {issues: [], failed: []}, 'a kind rule dimensions it');
  assert.deepEqual((await check(p => { p.JHDR1.evidence.position.measurementId = 'pm-9'; })).issues, ['JHDR1 position cites placement measurement pm-9, which is not in measurements/placements.json']);
  assert.deepEqual((await check(p => { p.JHDR1.evidence.position.measurementId = 'pm-2'; })).issues, ['JHDR1 position cites placement measurement pm-2, which measures FAN1']);
  // A malformed measurements file is a gate issue, never a throw (spec §10), and every citation of it then fails.
  const placementsFile = path.join(job, 'measurements', 'placements.json'), saved = await readFile(placementsFile);
  await writeFile(placementsFile, '{SYNTHETIC not json');
  const broken = await check(() => {});
  assert.match(broken.issues[0], /^measurements\/placements\.json cannot be read: /);
  assert.deepEqual(broken.failed, ['JHDR1', 'FAN1', 'MH1', 'MH2']);
  await writeFile(placementsFile, saved);
  // In the build: the stated T2 is a measured issue, and the placement counts as T0.
  await writeFile(file, JSON.stringify({...measuredPart, instances: measuredPart.instances.map(i => (i.id === 'JHDR1' ? {...i, evidence: {...i.evidence, position: {...i.evidence.position, tier: 'T2'}}} : i))}, null, 2) + '\n');
  const gates = await gatesOf(job);
  assert.equal(issuesOf(gates, 'measured'), 'JHDR1 position is measured on a photo, so its tier is T0, not T2');
  assert.equal(gates.measured.JHDR1.placement, 'fail');
});
```

The rotation tolerances are the measurements' `axisUncertaintyDeg`: atan(2 × 0.5 ÷ 10) = 5.7106° for FAN1 and atan(2 × 0.5 ÷ 13) = 4.3987° for JHDR1.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 55 `PASS` lines, the last `PASS A position citing the ATX specification counts as T2 only while the measured gate finds it on its ATX hole`. Then the next test fails at change 9: `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` with actual `''` and expected `"MH1 position has no placement measurement; …"`. Exit code 1. The tests that pass already do so because the fixture now states T0 and cites its measurements.

- [ ] **Step 6: Run the citing rules in the measured gate**

In `skills/pc-part-reconstruction/scripts/build-job.mjs`:

1. After `import {readRegistration, registrationQuad} from './registration.mjs';`, add `import {placementIssues} from './placements.mjs';`.
2. In `buildGates`, replace

```js
  if (measured.geometry) {
    const kind = await measureKindRules({resolved, geometry: measured.geometry, roots});
    measured.issues.push(...kind.issues);
    for (const [id, status] of Object.entries(kind.placement)) measured.byInterface[id].placement = status;
  }
  const policy = placementPolicy(resolved);
  measured.issues.push(...policy.issues);
  for (const id of policy.failed) if (measured.byInterface[id]) measured.byInterface[id].placement = 'fail';
```

with

```js
  let kindRuled = new Set();
  if (measured.geometry) {
    const kind = await measureKindRules({resolved, geometry: measured.geometry, roots});
    measured.issues.push(...kind.issues);
    for (const [id, status] of Object.entries(kind.placement)) measured.byInterface[id].placement = status;
    kindRuled = new Set(Object.keys(kind.placement));
  }
  const policy = placementPolicy(resolved);
  measured.issues.push(...policy.issues);
  for (const id of policy.failed) if (measured.byInterface[id]) measured.byInterface[id].placement = 'fail';
  // Every other position cites a placement measurement (spec §5), and a measured position is T0 (D9).
  if (measured.geometry) {
    const placements = await placementIssues({root, state, resolved, geometry: measured.geometry, kindRuled});
    measured.issues.push(...placements.issues);
    for (const id of placements.failed) if (measured.byInterface[id]) measured.byInterface[id].placement = 'fail';
  }
```

A passing measured placement adds no `placement` key, so `gates.measured` keeps its existing shape. Only failures and kind rules write one.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `62 generator and build tests passed; all parts, components and sources are synthetic.`; exit code 0.

- [ ] **Step 7: Write the failing hook test**

In `.claude/hooks/check-protect-evidence.mjs`, add immediately before the final `console.log` line:

```js
test('A tiered job\'s measurements/placements.json is written only by placement_measure',()=>{
 const target=path.join(tieredJob,'measurements','placements.json');
 assert.match(decide({tool_name:'Write',tool_input:{file_path:target,content:'{}'}}).reason,/written only by placement_measure/);
 assert.equal(inRepo('Edit',{file_path:'jobs/motherboard/synthetic-tiered/measurements/placements.json',old_string:'a',new_string:'b'}),true);
 assert.match(decide({tool_name:'Bash',tool_input:{command:'echo {} > jobs/motherboard/synthetic-tiered/measurements/placements.json'},cwd:repo}).reason,/Use placement_measure instead/);
 assert.equal(bashInRepo('cat jobs/motherboard/synthetic-tiered/measurements/placements.json'),false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(legacyJob,'measurements','placements.json'),content:'{}'}}).block,false);
});
```

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: 42 `PASS` lines, then `AssertionError [ERR_ASSERTION]: The "string" argument must be of type string. Received type undefined (undefined)`; exit code 1.

- [ ] **Step 8: Protect the placement measurements in tiered jobs**

In `.claude/hooks/protect-evidence.mjs`:

1. Replace the comment above `const tieredToolFiles=[` with:

```js
// A tiered job's tool-written files, by their path inside the job, and the one tool that writes each: part_review
// writes review.json, part_render review/renders.json, photo_observe review/observations.json, photo_register
// registrations/<id>.json and placement_measure measurements/placements.json. The job is tiered when the
// workflow.json of the directory holding that path says target "tiered"; that target and files.review, which the
// audit requires to be review.json, cannot be changed by hand (workflowDecision). The files of other jobs stay
// hand-editable. A person can still change these files outside Claude Code.
```

2. After the `photo_register` row of `tieredToolFiles`, add:

```js
 [/^measurements\/placements\.json$/i,'placement_measure','measurements/placements.json in a tiered job is written only by placement_measure. Measure the housing again with placement_measure, or ask the user to change it by hand.'],
```

3. In `shellWritesVerdicts`, change `if(!/review|registrations/i.test(command))return [];` to `if(!/review|registrations|measurements/i.test(command))return [];`.

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: `43 evidence-protection hook tests passed`; exit code 0.

- [ ] **Step 9: Run every check**

Run the nine checks from Global Constraints.
Expected: 77, 27, 24, 43, 42, 21, 18, 62, 10, which is 324 in all.

- [ ] **Step 10: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/placements.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/build-job.mjs skills/pc-part-reconstruction/scripts/test-library-fixture.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs skills/pc-part-reconstruction/scripts/check-build.mjs skills/pc-part-reconstruction/references/agent-loop.md .claude/hooks/protect-evidence.mjs .claude/hooks/check-protect-evidence.mjs
git commit -m "feat: placement_measure, positions checked against photo measurements at T0, and the synthetic fixture measured through the tools"
```

### Task 6: Landmarks and the landmark gate

This task covers spec §6.1, §6.3 and §6.4, decision D6 and deviation 5.

**Landmarks (§6.1).** A landmark is a visibly asymmetric point of a component. `componentLandmarks(loaded, params)` in `library.mjs` returns `{id, kind, localMm, view, toleranceMm}` entries in the component frame, from two sources:
- **Declared:** whatever `mating.mjs` declares with `landmarks(params)`.
- **Derived:** a `missing_contact:<n>` at the cell of every gap in `expected().missing`, for a component inserted from the top whose contacts are modelled. This gives the released 1.0.0 pin headers, among them the ASUS TPM header with `keyPosition 14`, their landmark with no change to their files.

`toleranceMm` defaults to half the contact pitch, or to 1 mm when there is no pitch. The golden test checks the landmarks of every combination, so a component whose landmarks are malformed never releases.

**The gate (§6.3), `landmarkGate` in the new `landmarks.mjs`.** For each landmark of each instance:
- it places the landmark on the board with `placementMatrix(instance.placement)`, which is the transform the contact check uses;
- it maps the result into every registered photo of the landmark's view;
- it compares that with the latest `photo_observe` observation of the subject `"<ID> <landmark id>"` on the photo's current bytes.

The limit is `max(3 px, toleranceMm ÷ mm-per-px)`. Outcomes:
- **Miss.** A miss is a measured-gate issue. The gate then tries the landmark turned 180° about the instance's vertical axis, and the landmark with its numbering mirrored, and names whichever lands within the limit: `'GAP1 missing_contact:10 lands 41.6 px from the observed gap on top (limit 3.0 px); a 180° turn matches the photo'`.
- **Ambiguous hit.** A hit counts only when neither the 180° turn nor the mirrored numbering also lands within the limit. Otherwise the landmark is unknown: `'<ID> landmark <id> is ambiguous on <receipt>: a 180° turn also lands within 3.0 px of the observed gap; observe it on a sharper photo'`, or `'… mirrored numbering also lands …'`, or `'… a 180° turn and mirrored numbering also land …'`. An alternative that is the same board point within 1e-6 mm, such as a single row mirrored onto itself, is ignored.
- **No result.** A landmark with no registered photo of its view, with no observation, with only `hidden` observations or with only ambiguous hits is unknown (D6). It is listed in the measured gate's new `unknowns` key, which appears only when the list is non-empty, and does not fail the gate. The ambiguous hits come first, then the hidden ones, and otherwise `'<ID> landmark <id> not observed'`.
- **Per-interface status.** `gates.measured[<ID>].landmarks` is `pass`, `fail` or `unknown`. Only instances whose component has landmarks get the key.
- **Unreadable files** never throw (spec §10):
  - An unreadable `review/observations.json` is the issue `'review/observations.json cannot be read: <reason>'`.
  - An `observations` value that is not a list is the issue `'review/observations.json has no observations list'`.
  - The gate keeps only well-formed observations: an object with a string `sourceId`, `sourceSha256` and `subject`, and either `imagePx` of two finite numbers or a string `hidden`. Each other entry is the issue `'review/observations.json entry <n> is malformed, so it is not used'`, counting from 1.
  - A registration that cannot be read, or no longer matches its photo, is an issue with the reason. One whose `homography` is not nine finite numbers, whose `target` is not `top` or `rear`, or whose `sourceId` is not a string is the issue `'Registration <id> is malformed, so it is not used'`. Neither is used.

**The tier rule (§6.4).** `REQUIRED_CHECKS.T0landmarks = ['measured.landmarks']` joins the T0 checks of an interface whose component has landmarks. Orientation then needs both the landmark gate and the reviewer's stamped orientation verdict. An unknown landmark leaves the interface without a tier, so release stays blocked.

**`judgeLandmark` and `landmarkPoints`** are exported. Task 15 uses `judgeLandmark` for the CHA_FAN ramps, which have no component landmark (deviation 5).

**Effect on the ASUS job (read-only, measured in the scratch run).** Thirteen keyed 1.0.0 headers get a derived landmark: ADD_GEN2_1–3, USB_1415, USB_16E1, USB_E23, F_AUDIO, COM, SPDIF_OUT, TB_USB4_HEADER, TPM, F_PANEL and U5G_89.
- Before Task 14 the job has no registration, so each one is listed as `'<ID> landmark missing_contact:<n> has no registered top photo; register one with photo_register'`.
- The measured gate keeps its 145 issues.
- The tiers gate goes from 96 to 116 issues.
- The interface tiers go from 29 T1, 26 T0 and 22 none to 19 T1, 23 T0 and 35 none.

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/landmarks.mjs`
- Modify:
  - `skills/pc-part-reconstruction/scripts/library.mjs`: `componentLandmarks`, and the golden test checks it.
  - `skills/pc-part-reconstruction/scripts/tiers.mjs`: `T0landmarks`.
  - `skills/pc-part-reconstruction/scripts/tiered-gates.mjs`: `measured.landmarks`.
  - `skills/pc-part-reconstruction/scripts/build-job.mjs`: run `landmarkGate`.
  - `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs`: `LANDMARK_COMPONENTS`.
- Test: `check-library.mjs`, `check-tiers.mjs`, `check-build.mjs` (two tests)

**Interfaces:**
- Consumes:
  - `readObservations`, `observationsOf` and `OBSERVATIONS_FILE` (Task 3);
  - `readRegistration`, `mmPerPx` and `REGISTRATION_DIR` (Task 4);
  - `measureFixturePlacements` and `FIXTURE_OBSERVER` (Tasks 4–5);
  - `placementMatrix` from `measured-checks.mjs`, `contactCell` and `contactSegments` from `layout.mjs` (through `measured-checks.mjs`), and `projectPoint` from `appearance.mjs`.
- Produces, in `library.mjs`:
  - `LANDMARK_KINDS = ['missing_contact', 'contact', 'key', 'latch', 'polarizing_wall', 'notch']`
  - `LANDMARK_VIEWS = ['top', 'rear']`
  - `DEFAULT_LANDMARK_TOLERANCE_MM = 1`
  - `componentLandmarks(loaded, params)` → `{landmarks: [{id, kind, localMm, view, toleranceMm}], issues}`
- Produces, in `landmarks.mjs`:
  - `LANDMARK_LIMIT_MIN_PX = 3`
  - `onPlane(target, [x, y, z])`
  - `landmarkPoints(placement, landmark, outlineMm)` → `{modelled, turned, mirrored}` board points in mm
  - `judgeLandmark({interfaceId, landmark, points, registrations: [{id, registration}], observations})` → `{status, issues, unknowns}`
  - `landmarkGate({root, state, resolved})` → `Promise<{issues, unknowns, byInterface}>`
- Produces, in `tiers.mjs`: `REQUIRED_CHECKS.T0landmarks`, and the `interfaceTier` input `landmarks` (boolean).
- Produces, in `test-library-fixture.mjs`: `LANDMARK_COMPONENTS['gap-header@1.0.0']`.

- [ ] **Step 1: Add the synthetic gap header and write the failing library test**

In `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs`, insert directly before `export async function writeComponent(libraryRoot, ref, {component, mating}) {`:

```js
// A SYNTHETIC header with a landmark: the 2 x 5 grid of pin-header@1.0.0 with position 10 left out, so library.mjs
// derives the landmark missing_contact:10 at that cell.
export const LANDMARK_COMPONENTS = {
  'gap-header@1.0.0': {
    component: {
      id: 'gap-header', version: '1.0.0', status: 'candidate', family: 'synthetic-gap-header', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: false,
      keying: null,
      dimensions: {pitch: {value: 2.54, toleranceMm: 0.01, tier: 'T2', source: lib}},
      frame: {origin: 'pin 1 base', insertionAxis: [0, 1, 0]},
      supplierParts: [], mates: [], shapeTier: 'T2'
    },
    mating: header + `
export function expected() {
  const positions = [];
  for (let p = 1; p <= 9; p++) positions.push({position: p, mm: [Math.floor((p - 1) / 2) * PITCH, 3, ((p - 1) % 2) * PITCH]});
  return {positions, populated: 9, rows: 2, cols: 5, missing: [10], numbering: 'column_major', pitchMm: {row: PITCH, col: PITCH}, pin1Mm: [0, 3, 0],
    outlineMm: {min: [-PITCH / 2, 0, -PITCH / 2], max: [4.5 * PITCH, 6, 1.5 * PITCH]}};
}

export function build() {
  const e = expected();
  const housing = mesh('housing', box([5 * PITCH, 2.5, 2 * PITCH], [2 * PITCH, 1.25, PITCH / 2]), housingMaterial);
  const pins = e.positions.map(p => mesh('pin' + p.position, box([0.64, 6, 0.64], p.mm), pinMaterial, {featureType: 'contact', contactPosition: p.position}));
  return {object3d: group('gap-header', [housing, ...pins]), contacts: e.positions.map(p => p.position), frame: {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]}, keepOut: []};
}
`
  }
};

```

In `skills/pc-part-reconstruction/scripts/check-library.mjs`:
- add `componentLandmarks` to the end of the first import from `./library.mjs`, after `releaseRecordIssues`;
- change `import {FIXTURE_COMPONENTS, SEGMENTED_COMPONENTS, createLibrary, writeComponent} from './test-library-fixture.mjs';` to `import {FIXTURE_COMPONENTS, SEGMENTED_COMPONENTS, LANDMARK_COMPONENTS, createLibrary, writeComponent} from './test-library-fixture.mjs';`;
- add immediately before the final `console.log` line:

```js
await test('Landmarks are derived from the gaps in expected(), and declared landmarks are checked', async () => {
  const {libraryRoot} = await createLibrary();
  await writeComponent(libraryRoot, 'gap-header@1.0.0', structuredClone(LANDMARK_COMPONENTS['gap-header@1.0.0']));
  const load = ref => loadComponent(componentDir(libraryRoot, ref));
  // Position 10 is column 4, row 1 of the column-major grid; the tolerance is half the 2.54 mm pitch.
  assert.deepEqual(componentLandmarks(await load('gap-header@1.0.0'), {}), {landmarks: [{id: 'missing_contact:10', kind: 'missing_contact', localMm: [10.16, 3, 2.54], view: 'top', toleranceMm: 1.27}], issues: []});
  assert.equal((await golden(libraryRoot, 'gap-header@1.0.0')).status, 'pass');
  // A full grid is symmetric: no landmarks.
  assert.deepEqual(componentLandmarks(await load('pin-header@1.0.0'), {rows: 2, cols: 5}), {landmarks: [], issues: []});
  // Declared landmarks: the fan header's ramp, with the default tolerance.
  const declare = async body => {
    const definition = fixture('fan-header@1.0.0');
    await writeComponent(libraryRoot, 'fan-header@1.0.0', {...definition, mating: definition.mating + '\nexport function landmarks() {\n' + body + '\n}\n'});
    return load('fan-header@1.0.0');
  };
  assert.deepEqual(componentLandmarks(await declare("  return [{id: 'polarizing_wall', kind: 'polarizing_wall', localMm: [3.81, 2, 1.77], view: 'top'}];"), {}), {landmarks: [{id: 'polarizing_wall', kind: 'polarizing_wall', localMm: [3.81, 2, 1.77], view: 'top', toleranceMm: 1.27}], issues: []});
  const broken = await declare(`  return [
    {id: 'key', kind: 'bump', localMm: [0, 0, 0], view: 'top'},
    {id: 'latch left', kind: 'latch', localMm: [0, 0, 0], view: 'top'},
    {id: 'key', kind: 'key', localMm: [0, 0], view: 'side', toleranceMm: 0},
    {id: 'notch', kind: 'notch', localMm: [0, 0, 0], view: 'top'},
    {id: 'notch', kind: 'notch', localMm: [1, 0, 0], view: 'top'}
  ];`);
  const found = componentLandmarks(broken, {});
  assert.deepEqual(found.landmarks.map(l => l.id), ['notch']);
  assert.deepEqual(found.issues, [
    'landmark key kind must be one of missing_contact, contact, key, latch, polarizing_wall, notch',
    'landmark latch left id must be latch or start with "latch:", with no spaces',
    'landmark key localMm must be [x, y, z] in mm',
    'landmark key view must be top or rear',
    'landmark key toleranceMm must be a positive number',
    'landmark notch is declared twice'
  ]);
  // The golden test checks the landmarks of every combination, so a component with broken landmarks never releases.
  const result = await golden(libraryRoot, 'fan-header@1.0.0');
  assert.equal(result.status, 'fail');
  assert.ok(result.issues.includes('fan-header@1.0.0 {}: landmark notch is declared twice'), result.issues.join('; '));
  assert.deepEqual(componentLandmarks(await declare("  throw Error('SYNTHETIC landmark failure');"), {}), {landmarks: [], issues: ['landmarks() failed: SYNTHETIC landmark failure']});
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: no `PASS` lines; `SyntaxError: The requested module './library.mjs' does not provide an export named 'componentLandmarks'`; exit code 1.

- [ ] **Step 2: Derive and check landmarks in `library.mjs`**

In `skills/pc-part-reconstruction/scripts/library.mjs`:

1. Change `import {DEFAULT_TOLERANCE_MM, contactCell, contactTotal, measureContactGrid, measureOutline} from './measured-checks.mjs';` to `import {DEFAULT_TOLERANCE_MM, contactCell, contactSegments, contactTotal, measureContactGrid, measureOutline} from './measured-checks.mjs';`.
2. Insert directly after the line `export const contactTolerance = component => component.dimensions?.pitch?.toleranceMm ?? DEFAULT_TOLERANCE_MM;`:

```js

// Landmarks (spec §6.1): visibly asymmetric points, each {id, kind, localMm: [x, y, z], view, toleranceMm} in the
// component frame. An id is its kind, or its kind and a colon and a name, such as missing_contact:14 or latch:left.
export const LANDMARK_KINDS = ['missing_contact', 'contact', 'key', 'latch', 'polarizing_wall', 'notch'];
export const LANDMARK_VIEWS = ['top', 'rear'];
export const DEFAULT_LANDMARK_TOLERANCE_MM = 1;

// The landmarks of one parameter combination: those mating.mjs declares with landmarks(params), plus a
// missing_contact landmark at the cell of every gap in the modelled contacts of a component inserted from the top,
// so the released 1.0.0 pin headers have theirs without a change to their files. toleranceMm defaults to half the
// contact pitch, or 1 mm when there is no pitch. Returns {landmarks, issues}; a symmetric component has none.
export function componentLandmarks(loaded, params) {
  const {component, mating} = loaded;
  const expected = mating.expected(structuredClone(params));
  const segments = contactSegments(expected);
  const halfPitch = list => {
    const steps = list.flatMap(s => [s.colStepMm, s.rowStepMm]).map(step => Math.hypot(...step)).filter(v => v > 0);
    return steps.length ? steps.reduce((a, b) => Math.min(a, b)) / 2 : DEFAULT_LANDMARK_TOLERANCE_MM;
  };
  let declared = [];
  if (typeof mating.landmarks === 'function') {
    try {
      declared = mating.landmarks(structuredClone(params));
    } catch (e) {
      return {landmarks: [], issues: ['landmarks() failed: ' + e.message]};
    }
    if (!Array.isArray(declared)) return {landmarks: [], issues: ['landmarks() must return an array']};
  }
  const issues = [], landmarks = [], ids = new Set();
  declared.forEach((landmark, index) => {
    const name = 'landmark ' + (typeof landmark?.id === 'string' ? landmark.id : index + 1);
    const problems = [];
    if (!LANDMARK_KINDS.includes(landmark?.kind)) problems.push(name + ' kind must be one of ' + LANDMARK_KINDS.join(', '));
    else if (typeof landmark.id !== 'string' || !/^\S+$/.test(landmark.id) || !(landmark.id === landmark.kind || landmark.id.startsWith(landmark.kind + ':'))) problems.push(name + ' id must be ' + landmark.kind + ' or start with "' + landmark.kind + ':", with no spaces');
    if (!finite3(landmark?.localMm)) problems.push(name + ' localMm must be [x, y, z] in mm');
    if (!LANDMARK_VIEWS.includes(landmark?.view)) problems.push(name + ' view must be ' + LANDMARK_VIEWS.join(' or '));
    if (landmark?.toleranceMm !== undefined && !(Number.isFinite(landmark.toleranceMm) && landmark.toleranceMm > 0)) problems.push(name + ' toleranceMm must be a positive number');
    if (!problems.length && ids.has(landmark.id)) problems.push(name + ' is declared twice');
    issues.push(...problems);
    if (problems.length) return;
    ids.add(landmark.id);
    landmarks.push({id: landmark.id, kind: landmark.kind, localMm: [...landmark.localMm], view: landmark.view, toleranceMm: landmark.toleranceMm ?? halfPitch(segments)});
  });
  const axis = component.frame?.insertionAxis;
  if (expected.populated > 0 && Array.isArray(axis) && axis[0] === 0 && axis[1] === 1 && axis[2] === 0) {
    for (const position of expected.missing ?? []) {
      const id = 'missing_contact:' + position, cell = contactCell(expected, position);
      if (ids.has(id) || !cell) continue;
      const segment = segments.find(s => position >= s.firstPosition && position < s.firstPosition + s.rows * s.cols);
      landmarks.push({id, kind: 'missing_contact', localMm: cell, view: 'top', toleranceMm: halfPitch([segment])});
    }
  }
  return {landmarks, issues};
}
```

3. In `goldenTest`, after the line `    issues.push(...outline.issues.map(i => label + ': ' + i));`, add:

```js
    issues.push(...componentLandmarks(loaded, params).issues.map(i => label + ': ' + i));
```

The `expected.populated > 0` guard matters. A connector whose contacts are unmodelled may list every position as missing with no `pin1Mm`, and the segmented-slot test builds exactly such a combination.

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: `43 store and library tests passed; all components and sources are synthetic.`; exit code 0.

- [ ] **Step 3: Write the failing tier test**

In `skills/pc-part-reconstruction/scripts/check-tiers.mjs`, add immediately before the final `console.log` line:

```js
await test('A component with landmarks reaches T0 only when the landmark gate passes too (spec §6.4)', async () => {
  assert.deepEqual(REQUIRED_CHECKS.T0landmarks, ['measured.landmarks']);
  const keyed = interfaceTier(header({landmarks: true}));
  assert.equal(keyed.tier, null);
  assert.deepEqual(keyed.missing.T0, ['measured.landmarks not passed']);
  assert.equal(interfaceTier(header({landmarks: true, passed: allChecks('T0', 'T0landmarks', 'T1', 'T2')})).tier, 'T2');
  // A component without landmarks is judged as before.
  assert.equal(interfaceTier(header()).tier, 'T2');
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-tiers.mjs`
Expected: 18 `PASS` lines, then `AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:` with actual `undefined`; exit code 1.

- [ ] **Step 4: Add the §6.4 check to the tiers**

In `skills/pc-part-reconstruction/scripts/tiers.mjs`:

1. In `REQUIRED_CHECKS`, after the `T0: [...]` line, add:

```js
  // Spec §6.4: when the component has landmarks, orientation also needs the landmark gate to pass.
  T0landmarks: ['measured.landmarks'],
```

2. Replace the comment line `// input: {matingRole, pinoutRequired, shapeTier, placementTier, contract (asset.json interface), passed: Set<string>, findings: [{id, feature}]}` with:

```js
// input: {matingRole, pinoutRequired, shapeTier, placementTier, landmarks (the component has landmarks), contract
// (asset.json interface), passed: Set<string>, findings: [{id, feature}]}
```

3. In `interfaceTier`, change `const missing = {T0: lacking(REQUIRED_CHECKS.T0), T1: [], T2: [], T3: []};` to:

```js
  const missing = {T0: lacking([...REQUIRED_CHECKS.T0, ...(input.landmarks ? REQUIRED_CHECKS.T0landmarks : [])]), T1: [], T2: [], T3: []};
```

Run: `node skills/pc-part-reconstruction/scripts/check-tiers.mjs`
Expected: `19 tier and measured-check tests passed; all fixtures are synthetic.`; exit code 0.

- [ ] **Step 5: Write the failing gate tests**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`:
- add `LANDMARK_COMPONENTS, FIXTURE_OBSERVER,` to the import from `./test-library-fixture.mjs`, after `measureFixturePlacements,`;
- after `import {placementIssues} from './placements.mjs';`, add `import {judgeLandmark, landmarkGate} from './landmarks.mjs';`;
- add immediately before the final `console.log` line:

```js
// syntheticPart() with GAP1, a gap-header at an empty spot of the SYNTHETIC top photo. Its landmark missing_contact:10
// sits at local [10.16, 3, 2.54], which is board (90.16, 72.54) mm and photo px (190.32, 155.08) at 0.5 mm per px.
const gapPart = () => {
  const part = syntheticPart();
  part.instances.push({id: 'GAP1', component: 'gap-header@1.0.0', params: {}, placement: {positionMm: [80, 0, 70], rotationDeg: 0, side: 'top'}, evidence: structuredClone(part.instances[0].evidence)});
  return part;
};
const gapRoots = async () => {
  const roots = resolveRoots(await createLibrary());
  await writeComponent(roots.libraryRoot, 'gap-header@1.0.0', structuredClone(LANDMARK_COMPONENTS['gap-header@1.0.0']));
  return roots;
};
const observeGap = (job, roots, extra) => executeTool('photo_observe', {job, sourceId: 'top', subject: 'GAP1 missing_contact:10', crop: 'review/crops/top-0-0-260-220.png', ...FIXTURE_OBSERVER, ...extra}, {roots});

await test('The landmark gate compares each landmark with the blind observation, and names a 180° turn or mirrored numbering that matches', async () => {
  const roots = await gapRoots();
  const job = await createBuildJob(roots, {part: gapPart()});
  assert.equal((await runBuild(job, 'SYNTHETIC landmark build', roots)).built, true);
  const landmarks = async () => {
    const result = await gatesOf(job, roots);
    const gate = result.gates.find(g => g.id === 'measured');
    return {status: gate.status, issues: gate.issues, unknowns: gate.unknowns, GAP1: result.measured.GAP1.landmarks, JHDR1: result.measured.JHDR1.landmarks};
  };
  // Not observed yet: unknown, listed without failing the gate (D6). Only GAP1's component has a landmark.
  assert.deepEqual(await landmarks(), {status: 'pass', issues: [], unknowns: ['GAP1 landmark missing_contact:10 not observed'], GAP1: 'unknown', JHDR1: undefined});
  await observeGap(job, roots, {imagePx: [190, 155]});
  assert.deepEqual(await landmarks(), {status: 'pass', issues: [], unknowns: undefined, GAP1: 'pass', JHDR1: undefined});
  // A model turned 180° misses the observed gap, and the gate names the turn.
  const {resolved} = await gatesOf(job, roots);
  const turned = structuredClone(resolved.part);
  turned.instances.find(i => i.id === 'GAP1').placement.rotationDeg = 180;
  const turnedMiss = 'GAP1 missing_contact:10 lands 41.6 px from the observed gap on top (limit 3.0 px); a 180° turn matches the photo';
  assert.deepEqual(await landmarkGate({root: job, state: await stateOf(job), resolved: {...resolved, part: turned}}), {issues: [turnedMiss], unknowns: [], byInterface: {GAP1: 'fail'}});
  // The latest observation counts. The gap at the turned place, then in the other row (the numbering mirrored
  // across the outline's long axis, local z = 1.27 mm), then somewhere else.
  await observeGap(job, roots, {imagePx: [150, 145]});
  assert.deepEqual(await landmarks(), {status: 'fail', issues: [turnedMiss], unknowns: undefined, GAP1: 'fail', JHDR1: undefined});
  await observeGap(job, roots, {imagePx: [190, 150]});
  assert.deepEqual((await landmarks()).issues, ['GAP1 missing_contact:10 lands 5.1 px from the observed gap on top (limit 3.0 px); mirrored numbering matches the photo']);
  await observeGap(job, roots, {imagePx: [100, 100]});
  assert.deepEqual((await landmarks()).issues, ['GAP1 missing_contact:10 lands 105.8 px from the observed gap on top (limit 3.0 px); neither a 180° turn nor mirrored numbering matches the photo']);
  // A hidden landmark is unknown with the observer's reason, never passed.
  await observeGap(job, roots, {hidden: 'SYNTHETIC cable over the header'});
  assert.deepEqual(await landmarks(), {status: 'pass', issues: [], unknowns: ['GAP1 landmark missing_contact:10 is hidden on top: SYNTHETIC cable over the header'], GAP1: 'unknown', JHDR1: undefined});
  // A job with no registered top photo cannot place the landmark at all.
  const bare = await createBuildJob(roots, {part: gapPart(), measure: false});
  const bareState = await stateOf(bare);
  assert.deepEqual(await landmarkGate({root: bare, state: bareState, resolved: (await generateJob(bare, bareState, roots)).resolved}), {issues: [], unknowns: ['GAP1 landmark missing_contact:10 has no registered top photo; register one with photo_register'], byInterface: {GAP1: 'unknown'}});
  // A malformed observations file is a gate issue, never a throw.
  const observationsFile = path.join(job, 'review', 'observations.json'), recorded = JSON.parse(await readFile(observationsFile, 'utf8')).observations;
  await writeFile(observationsFile, '{SYNTHETIC not json');
  const broken = await landmarks();
  assert.match(broken.issues[0], /^review\/observations\.json cannot be read: /);
  assert.deepEqual([broken.status, broken.unknowns, broken.GAP1], ['fail', ['GAP1 landmark missing_contact:10 not observed'], 'unknown']);
  // So are an observations value that is not a list, a malformed entry and a malformed registration, and none of them
  // is used: the latest usable observation of the gap is still the hidden one.
  await writeFile(observationsFile, JSON.stringify({observations: 'SYNTHETIC'}));
  assert.deepEqual(await landmarks(), {status: 'fail', issues: ['review/observations.json has no observations list'], unknowns: ['GAP1 landmark missing_contact:10 not observed'], GAP1: 'unknown', JHDR1: undefined});
  const {sourceId, sourceSha256, subject} = recorded.at(-1);
  await writeFile(observationsFile, JSON.stringify({observations: [...recorded, {sourceId, sourceSha256, subject, imagePx: [190, 'SYNTHETIC']}]}));
  const registration = JSON.parse(await readFile(path.join(job, 'registrations', 'top-board.json'), 'utf8'));
  await writeFile(path.join(job, 'registrations', 'top-skewed.json'), JSON.stringify({...registration, homography: [1, 0, 0]}));
  assert.deepEqual(await landmarks(), {
    status: 'fail', issues: ['Registration top-skewed is malformed, so it is not used', 'review/observations.json entry ' + (recorded.length + 1) + ' is malformed, so it is not used'],
    unknowns: ['GAP1 landmark missing_contact:10 is hidden on top: SYNTHETIC cable over the header'], GAP1: 'unknown', JHDR1: undefined
  });
  // A hit is ambiguous when the 180° turn or mirrored numbering also lands within the limit, and the landmark is then
  // unknown. An alternative at the same board point, such as a single row mirrored onto itself, is ignored. At 0.5 mm
  // per px the limit is the 3 px floor.
  const flat = {target: 'top', sourceId: 'top', sourceSha256: 'SYNTHETIC', homography: [2, 0, 0, 0, 2, 0, 0, 0, 1]};
  const judge = (turned, mirrored) => judgeLandmark({
    interfaceId: 'ROW1', landmark: {id: 'missing_contact:3', kind: 'missing_contact', localMm: [0, 0, 0], view: 'top', toleranceMm: 1.27},
    points: {modelled: [10, 0, 10], turned, mirrored}, registrations: [{id: 'flat', registration: flat}],
    observations: [{sourceId: 'top', sourceSha256: 'SYNTHETIC', subject: 'ROW1 missing_contact:3', imagePx: [20, 20]}]
  });
  const ambiguous = also => ({status: 'unknown', issues: [], unknowns: ['ROW1 landmark missing_contact:3 is ambiguous on top: ' + also + ' within 3.0 px of the observed gap; observe it on a sharper photo']});
  assert.deepEqual(judge([11, 0, 10], [10, 0, 10]), ambiguous('a 180° turn also lands'));
  assert.deepEqual(judge([30, 0, 10], [10, 0, 11]), ambiguous('mirrored numbering also lands'));
  assert.deepEqual(judge([11, 0, 10], [10, 0, 11]), ambiguous('a 180° turn and mirrored numbering also land'));
  assert.deepEqual(judge([30, 0, 10], [10, 0, 10]), {status: 'pass', issues: [], unknowns: []});
});

await test('An interface whose component has landmarks reaches T0 only while its landmark gate passes', async () => {
  const roots = await gapRoots();
  await releaseFixtures(roots);
  await releaseFixtures(roots, ['gap-header@1.0.0']);
  const job = await reviewedJob(roots, {part: gapPart()});
  let report = await verify(job, roots);
  assert.equal(report.tiers.tiers.interfaces.GAP1, null);
  assert.deepEqual(report.tiers.details.GAP1.missing.T0, ['measured.landmarks not passed']);
  assert.equal(report.ready, false);
  await observeGap(job, roots, {imagePx: [190, 155]});
  report = await verify(job, roots);
  assert.equal(report.tiers.tiers.interfaces.GAP1, 'T1');
  assert.equal(report.ready, true, JSON.stringify(report.gates.filter(g => g.status !== 'pass')));
  await observeGap(job, roots, {imagePx: [150, 145]});
  report = await verify(job, roots);
  assert.equal(report.tiers.tiers.interfaces.GAP1, null);
  assert.equal(gateOf(report, 'measured').status, 'fail');
  assert.equal(report.ready, false);
});
```

How the expected numbers arise:
- `GAP1` is not drawn in `SYNTHETIC_TOP`, so `measureFixturePlacements` marks it as a 4 × 4 mm square. A square has no axis, so its rotation is not checked.
- The photo is at 0.5 mm per px, so the half-pitch tolerance of 1.27 mm is 2.54 px, and the 3 px floor sets the limit.
- The turned gap is local (−10.16, −2.54), which is photo px (149.68, 144.92). It lies hypot(40.32, 10.08) = 41.6 px from the modelled gap.
- The mirrored gap reflects local z = 2.54 across the outline centre z = 1.27 to z = 0, giving px (190.32, 150).
- Every observation reads the whole-photo crop that `registerFixturePhoto` made, `review/crops/top-0-0-260-220.png`.
- The malformed registration `top-skewed` sorts after `top-board`, so its issue comes before the observation issues, which the gate collects after reading the registrations.
- In the ambiguity checks, the homography maps board (x, z) to photo (2x, 2z), so the modelled point (10, 10) lands on the observed (20, 20), and an alternative 1 mm away lands 2 px away, within the 3 px floor.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: no `PASS` lines; `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/skills/pc-part-reconstruction/scripts/landmarks.mjs'`; exit code 1.

- [ ] **Step 6: Write `landmarks.mjs`**

Create `skills/pc-part-reconstruction/scripts/landmarks.mjs`:

```js
// The landmark gate (spec §6.3). A landmark is a visibly asymmetric point of a component, such as a missing contact
// or a key. The gate places each landmark on the board with the instance placement, maps it into every registered
// photo of its view, and compares it with the latest blind observation of it there. When the observation misses, it
// tries the 180° turn about the instance's vertical axis and the mirrored contact numbering, and names whichever
// matches. Like every gate it never throws: an unreadable file is an issue. No three.js.
import {readdir} from 'node:fs/promises';
import {confined} from './job-files.mjs';
import {componentLandmarks} from './library.mjs';
import {placementMatrix} from './measured-checks.mjs';
import {transformPoint} from './transform.mjs';
import {OBSERVATIONS_FILE, observationsOf, readObservations} from './observations.mjs';
import {REGISTRATION_DIR, mmPerPx, readRegistration} from './registration.mjs';
import {projectPoint} from '../../../generators/shared/appearance.mjs';

export const LANDMARK_LIMIT_MIN_PX = 3;
// What the observer marked, by landmark kind, for the messages.
const SEEN_AS = {missing_contact: 'gap', contact: 'contact', key: 'key', latch: 'latch', polarizing_wall: 'polarizing wall', notch: 'notch'};

// A board point [x, y, z] on a registration's target plane: (x, z) for the top, (z, -y) for the rear.
export const onPlane = (target, [x, y, z]) => (target === 'rear' ? [z, -y] : [x, z]);

// The board points of one landmark: as modelled, turned 180° about the instance's vertical axis, and with the contact
// numbering mirrored, which reflects the landmark across the long axis of the component outline (local x or z,
// whichever is longer) through the outline centre.
export function landmarkPoints(placement, landmark, outlineMm) {
  const place = (point, rotationDeg = placement.rotationDeg) => transformPoint(placementMatrix({...placement, rotationDeg}), point);
  const centre = [0, 1, 2].map(k => (outlineMm.min[k] + outlineMm.max[k]) / 2);
  const longX = outlineMm.max[0] - outlineMm.min[0] >= outlineMm.max[2] - outlineMm.min[2];
  const [x, y, z] = landmark.localMm;
  const mirrored = longX ? [x, y, 2 * centre[2] - z] : [2 * centre[0] - x, y, z];
  return {modelled: place(landmark.localMm), turned: place(landmark.localMm, placement.rotationDeg + 180), mirrored: place(mirrored)};
}

// One landmark against the latest observation of "<interfaceId> <landmark id>" on each registered photo of its view.
// registrations: [{id, registration}]. The limit is max(3 px, toleranceMm / mm-per-px at the landmark).
// Returns {status: 'pass' | 'fail' | 'unknown', issues, unknowns}: any miss fails; otherwise a hit passes. A hit is
// ambiguous, and counts for nothing, when the 180° turn or the mirrored numbering also lands within the limit; an
// alternative that is the same board point, such as a single row mirrored onto itself, is ignored. A landmark with no
// registered photo, no observation, only hidden observations or only ambiguous hits is unknown.
export function judgeLandmark({interfaceId, landmark, points, registrations, observations}) {
  const subject = interfaceId + ' ' + landmark.id, named = interfaceId + ' landmark ' + landmark.id;
  const views = registrations.filter(r => r.registration.target === landmark.view);
  if (!views.length) return {status: 'unknown', issues: [], unknowns: [named + ' has no registered ' + landmark.view + ' photo; register one with photo_register']};
  const distinct = point => Math.hypot(point[0] - points.modelled[0], point[1] - points.modelled[1], point[2] - points.modelled[2]) > 1e-6;
  const issues = [], ambiguous = [], hidden = [];
  let hit = false;
  for (const {registration} of views) {
    const seen = observationsOf(observations, {sourceId: registration.sourceId, sourceSha256: registration.sourceSha256, subject}).at(-1);
    if (!seen) continue;
    if (seen.hidden !== undefined) {
      hidden.push(named + ' is hidden on ' + registration.sourceId + ': ' + seen.hidden);
      continue;
    }
    const plane = point => onPlane(registration.target, point);
    const limitPx = Math.max(LANDMARK_LIMIT_MIN_PX, landmark.toleranceMm / mmPerPx(registration.homography, plane(points.modelled)));
    const offPx = point => {
      const [u, v] = projectPoint(registration.homography, plane(point));
      return Math.hypot(u - seen.imagePx[0], v - seen.imagePx[1]);
    };
    const distancePx = offPx(points.modelled);
    const turn = distinct(points.turned) && offPx(points.turned) <= limitPx, mirror = distinct(points.mirrored) && offPx(points.mirrored) <= limitPx;
    if (distancePx <= limitPx) {
      if (!turn && !mirror) hit = true;
      else {
        const also = turn && mirror ? 'a 180° turn and mirrored numbering also land' : turn ? 'a 180° turn also lands' : 'mirrored numbering also lands';
        ambiguous.push(named + ' is ambiguous on ' + registration.sourceId + ': ' + also + ' within ' + limitPx.toFixed(1) + ' px of the observed ' + SEEN_AS[landmark.kind] + '; observe it on a sharper photo');
      }
      continue;
    }
    const alternative = turn && mirror ? 'a 180° turn or mirrored numbering matches the photo'
      : turn ? 'a 180° turn matches the photo'
      : mirror ? 'mirrored numbering matches the photo'
      : 'neither a 180° turn nor mirrored numbering matches the photo';
    issues.push(subject + ' lands ' + distancePx.toFixed(1) + ' px from the observed ' + SEEN_AS[landmark.kind] + ' on ' + registration.sourceId + ' (limit ' + limitPx.toFixed(1) + ' px); ' + alternative);
  }
  if (issues.length) return {status: 'fail', issues, unknowns: []};
  if (hit) return {status: 'pass', issues: [], unknowns: []};
  const unknowns = [...ambiguous, ...hidden];
  return {status: 'unknown', issues: [], unknowns: unknowns.length ? unknowns : [named + ' not observed']};
}

// Every registration in registrations/, read as photo_register wrote it. A registration that no longer matches its
// photo is an issue, and is not used.
async function readRegistrations(root, state, issues) {
  let names = [];
  try {
    names = (await readdir(await confined(root, REGISTRATION_DIR))).filter(name => name.endsWith('.json')).sort();
  } catch (e) {
    if (e.code !== 'ENOENT') issues.push(REGISTRATION_DIR + '/ cannot be read: ' + e.message);
  }
  const registrations = [];
  for (const name of names) {
    const id = name.slice(0, -'.json'.length);
    try {
      const read = await readRegistration(root, id, state);
      // A registration the gate cannot project with is an issue, and is left out (spec §10).
      const {homography, target, sourceId} = read.registration;
      if (Array.isArray(homography) && homography.length === 9 && homography.every(Number.isFinite) && ['top', 'rear'].includes(target) && typeof sourceId === 'string') registrations.push({id, ...read});
      else issues.push('Registration ' + id + ' is malformed, so it is not used');
    } catch (e) {
      issues.push(e.message);
    }
  }
  return registrations;
}

// The observations the gate can use: each an object with a string sourceId, sourceSha256 and subject, and either
// imagePx of two finite numbers or a string hidden. Anything else is pushed to issues and left out (spec §10).
function usableObservations(observations, issues) {
  if (!Array.isArray(observations)) {
    issues.push(OBSERVATIONS_FILE + ' has no observations list');
    return [];
  }
  return observations.filter((o, index) => {
    const located = Array.isArray(o?.imagePx) && o.imagePx.length === 2 && o.imagePx.every(Number.isFinite);
    const usable = ['sourceId', 'sourceSha256', 'subject'].every(key => typeof o?.[key] === 'string')
      && ((located && o.hidden === undefined) || (typeof o?.hidden === 'string' && o.imagePx === undefined));
    if (!usable) issues.push(OBSERVATIONS_FILE + ' entry ' + (index + 1) + ' is malformed, so it is not used');
    return usable;
  });
}

// The landmark gate for buildGates, over every instance whose component has landmarks. Returns
// {issues, unknowns, byInterface: {id: 'pass' | 'fail' | 'unknown'}}: an instance fails when a landmark fails or its
// landmarks are malformed, and is unknown when a landmark is not observed, hidden or ambiguous (decision D6).
export async function landmarkGate({root, state, resolved}) {
  const issues = [], unknowns = [], byInterface = {}, keyed = [];
  for (const instance of resolved.part.instances) {
    const component = resolved.components.get(instance.component);
    if (!component) continue;
    const params = instance.params ?? {};
    const found = componentLandmarks(component, params);
    issues.push(...found.issues.map(issue => instance.id + ' landmarks: ' + issue));
    if (found.issues.length) byInterface[instance.id] = 'fail';
    if (found.landmarks.length) keyed.push({instance, landmarks: found.landmarks, outlineMm: component.mating.expected(structuredClone(params)).outlineMm});
  }
  if (!keyed.length) return {issues, unknowns, byInterface};
  const registrations = await readRegistrations(root, state, issues);
  let observations = [];
  try {
    observations = usableObservations(await readObservations(root), issues);
  } catch (e) {
    issues.push(OBSERVATIONS_FILE + ' cannot be read: ' + e.message);
  }
  for (const {instance, landmarks, outlineMm} of keyed) {
    const statuses = landmarks.map(landmark => {
      const result = judgeLandmark({interfaceId: instance.id, landmark, points: landmarkPoints(instance.placement, landmark, outlineMm), registrations, observations});
      issues.push(...result.issues);
      unknowns.push(...result.unknowns);
      return result.status;
    });
    if (byInterface[instance.id] === 'fail' || statuses.includes('fail')) byInterface[instance.id] = 'fail';
    else byInterface[instance.id] = statuses.includes('unknown') ? 'unknown' : 'pass';
  }
  return {issues, unknowns, byInterface};
}
```

The gate places landmarks from `part.json` and the component, not from `model.glb`. For a fresh build that is the same thing, because the contacts and frames checks hold `model.glb` to that placement. For a stale build the rebuild gate fails.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 62 `PASS` lines, the last `PASS part_build checks each position against its placement measurement, and a position measured on a photo is T0`. Then `AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:` with `+   GAP1: undefined,` in the diff, because the build does not run the gate yet. Exit code 1.

- [ ] **Step 7: Run the gate in the build, and the §6.4 rule in the tiers**

In `skills/pc-part-reconstruction/scripts/build-job.mjs`:

1. After `import {placementIssues} from './placements.mjs';`, add `import {landmarkGate} from './landmarks.mjs';`.
2. In `buildGates`, replace

```js
    for (const id of placements.failed) if (measured.byInterface[id]) measured.byInterface[id].placement = 'fail';
  }
  const gate = (id, issues, extra = {}) => ({id, status: issues.length ? 'fail' : 'pass', issues, ...extra});
  return {
    gates: [
      gate('library', resolved.libraryIssues),
      gate('measured', measured.issues),
```

with

```js
    for (const id of placements.failed) if (measured.byInterface[id]) measured.byInterface[id].placement = 'fail';
  }
  // The landmark gate (spec §6.3): a miss fails the measured gate. A landmark not observed or hidden is listed in its
  // unknowns without failing it, and the interface then lacks measured.landmarks for T0 (decision D6).
  const landmarks = await landmarkGate({root, state, resolved});
  measured.issues.push(...landmarks.issues);
  for (const [id, status] of Object.entries(landmarks.byInterface)) if (measured.byInterface[id]) measured.byInterface[id].landmarks = status;
  const gate = (id, issues, extra = {}) => ({id, status: issues.length ? 'fail' : 'pass', issues, ...extra});
  return {
    gates: [
      gate('library', resolved.libraryIssues),
      gate('measured', measured.issues, landmarks.unknowns.length ? {unknowns: landmarks.unknowns} : {}),
```

In `skills/pc-part-reconstruction/scripts/tiered-gates.mjs`:

1. In `passedChecks`, after `  if (passed.has('review.orientation')) passed.add('socket.orientation');`, add:

```js
  if (measured?.landmarks === 'pass') passed.add('measured.landmarks');
```

2. In `tieredGates`, in the `interfaceTier({...})` call, insert `landmarks: build.measured[contract.id]?.landmarks !== undefined, ` directly before `contract, passed, findings: open.filter(f => f.interfaceId === contract.id)`.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `64 generator and build tests passed; all parts, components and sources are synthetic.`; exit code 0.

- [ ] **Step 8: Run every check**

Run the nine checks from Global Constraints.
Expected: 77, 27, 24, 43, 43, 21, 19, 64, 10, which is 328 in all.

- [ ] **Step 9: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/landmarks.mjs skills/pc-part-reconstruction/scripts/library.mjs skills/pc-part-reconstruction/scripts/tiers.mjs skills/pc-part-reconstruction/scripts/tiered-gates.mjs skills/pc-part-reconstruction/scripts/build-job.mjs skills/pc-part-reconstruction/scripts/test-library-fixture.mjs skills/pc-part-reconstruction/scripts/check-library.mjs skills/pc-part-reconstruction/scripts/check-tiers.mjs skills/pc-part-reconstruction/scripts/check-build.mjs
git commit -m "feat: component landmarks and the landmark gate, which names a 180° turn or mirrored numbering, and orientation needs it at T0"
```

### Task 7: Overlays: `part_render` mode `overlay`

This task implements spec §6.5. `part_render` gains `mode: 'overlay'`. For each instance and each registration whose view shows it, it writes `review/overlays/<ID>-<registration id>.png`.

**Which instances a registration shows:**
- A top registration shows the top-side instances.
- A rear registration shows the instances that are not inserted from the top, such as the rear I/O.

**What an overlay contains:**
- The photo around the instance, as a gridded crop with the same rulers as `photo_crop`.
- Marks drawn on top, all placed from `part.json` and the components exactly as the landmark gate places them:
  - the projected component outline, in cyan;
  - the contacts, in yellow, with contact 1 in green;
  - each landmark as a red ring at the landmark gate's limit.

The view is named by the registration id, because a job may register more than one photo of a view.

**How overlays are indexed and cited:**
- Each overlay is listed in `review/renders.json` with `framing: 'overlay'`, the registration and its sha256, the box and the scale.
- `part_review` lets an instance verdict cite an overlay of its interface next to at least one close-up. That puts the overlay's hash into `review.json`, where the review gate checks it.
- Overlays are for instance reviewers and for the user. The observer brief never includes them (Task 15).

**Effect on the ASUS job:** none until Task 14 registers its photo. Default `part_render` output is unchanged.

**Files:**
- Modify:
  - `skills/pc-part-reconstruction/scripts/photo.mjs`: `MARK_COLORS`, `drawMarks`
  - `skills/pc-part-reconstruction/scripts/landmarks.mjs`: export `readRegistrations`
  - `skills/pc-part-reconstruction/scripts/build-job.mjs`: `renderOverlays`, `indexCaptures` and the `mode` of `partRender`
  - `skills/pc-part-reconstruction/scripts/agent-tools.mjs`: the `mode` input, and pass the roots
  - `skills/pc-part-reconstruction/scripts/job-review.mjs`: instance verdicts may cite overlays
  - `skills/pc-part-reconstruction/references/agent-loop.md`: the overlay bullet
- Test: `check-build.mjs`

**Interfaces:**
- Consumes:
  - from Task 6: `componentLandmarks`, `landmarkPoints`, `onPlane`, `LANDMARK_LIMIT_MIN_PX`, and the test helpers `gapPart`, `gapRoots`;
  - from Task 2: `decodePng`, `griddedCrop`, `gridStep`, `photoReceipt`, `MIN_CROP_PX`;
  - `encodePng` from `render.mjs`, `projectPoint` from `appearance.mjs`, `resolveBuild` and `placementMatrix`.
- Produces, in `photo.mjs`:
  - `MARK_COLORS = {outline: [0, 200, 255], contact: [255, 220, 0], pin1: [0, 255, 0], landmark: [255, 0, 0]}`
  - `drawMarks(image, marks)`, where each mark is `{type: 'line', from, to, color}`, `{type: 'dot', at, radius, color}` or `{type: 'ring', at, radius, color}` in crop pixels
- Produces, in `landmarks.mjs`: `readRegistrations(root, state, issues)` → `Promise<[{id, registration, sha256}]>`
- Produces, in `build-job.mjs`: `OVERLAY_DIR = 'review/overlays'`, and `partRender(root, {interfaces, views, mode}, roots)`
- Produces, in the tool `part_render`: the input `mode`. Its overlay capture is `{interfaceId, framing: 'overlay', mode: 'overlay', registrationId, registrationSha256, sourceId, boxPx, scale, renderFile, renderSha256}`.

- [ ] **Step 1: Write the failing overlay test**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, after `import {judgeLandmark, landmarkGate} from './landmarks.mjs';`, add `import {decodePng} from './photo.mjs';`. Then add immediately before the final `console.log` line:

```js
await test('part_render mode overlay draws the outline, contacts and landmarks of each instance on every registered photo', async () => {
  const roots = await gapRoots();
  const job = await createBuildJob(roots, {part: gapPart()});
  await runBuild(job, 'SYNTHETIC overlay build', roots);
  const render = args => executeTool('part_render', {job, mode: 'overlay', ...args}, {roots});
  const {modelSha256, captures} = await render({});
  // MH2 is on the bottom side, so the top photo does not show it.
  assert.deepEqual(captures.map(c => c.renderFile), ['JHDR1', 'FAN1', 'MH1', 'GAP1'].map(id => 'review/overlays/' + id + '-top-board.png'));
  const gap = captures.find(c => c.interfaceId === 'GAP1');
  assert.deepEqual([gap.framing, gap.mode, gap.registrationId, gap.sourceId, gap.boxPx, gap.scale], ['overlay', 'overlay', 'top-board', 'top', [144, 124, 215, 180], 7]);
  assert.equal(gap.registrationSha256, hash(await readFile(path.join(job, 'registrations', 'top-board.json'))));
  const png = await readFile(path.join(job, gap.renderFile));
  assert.equal(gap.renderSha256, hash(png));
  // Crop px = margin + (full-image px - box corner) x scale, with the 48 x 16 px ruler margin. Contact 1 at photo
  // (170, 150) is crop (230, 198) and contact 2 at (170, 155.08) is crop (230, 233.56). The landmark at
  // (190.32, 155.08) is crop (372.24, 233.56), its ring at the 3 px limit is 21 crop px out, and the outline's near
  // edge is at photo y 147.46, crop y 180.22. Away from the marks the photo shows through.
  const image = decodePng(png), at = (x, y) => [...image.rgb.subarray((y * image.width + x) * 3, (y * image.width + x) * 3 + 3)];
  assert.deepEqual([image.width, image.height], [48 + 71 * 7, 16 + 56 * 7]);
  assert.deepEqual([at(230, 198), at(230, 234), at(393, 234), at(301, 180), at(86, 54)], [[0, 255, 0], [255, 220, 0], [255, 0, 0], [0, 200, 255], [40, 90, 60]]);
  const index = JSON.parse(await readFile(path.join(job, 'review', 'renders.json'), 'utf8'));
  assert.equal(index.modelSha256, modelSha256);
  assert.deepEqual(index.captures.map(c => c.renderFile), captures.map(c => c.renderFile));
  // The same photo, registration and model give the same bytes.
  assert.deepEqual((await render({interfaces: ['GAP1']})).captures.map(c => c.renderSha256), [gap.renderSha256]);
  await assert.rejects(render({interfaces: ['MH2']}), /MH2 lies in no registered photo; register a photo of its view with photo_register/);
  await assert.rejects(render({interfaces: ['NOPE']}), /part\.json has no instance NOPE/);
  await assert.rejects(render({views: ['front']}), /mode overlay draws on registered photos; leave views out/);
  await assert.rejects(render({mode: 'xray'}), /mode must be overlay, or left out for close-ups and views/);
  const bare = await createBuildJob(roots, {part: gapPart(), measure: false});
  await runBuild(bare, 'SYNTHETIC unregistered build', roots);
  await assert.rejects(executeTool('part_render', {job: bare, mode: 'overlay'}, {roots}), /This job has no registration; register a photo with photo_register before rendering overlays/);
  // An instance verdict may cite an overlay of its interface next to a close-up, never alone or of another interface.
  await executeTool('part_render', {job, interfaces: ['GAP1']}, {roots});
  await writeFile(path.join(job, 'knowledge.json'), JSON.stringify({assetId: 'synthetic', facts: []}) + '\n');
  const review = renderFiles => executeTool('part_review', {job, target: 'instance', feature: 'orientation', status: 'pass', reason: 'SYNTHETIC gap matches the overlay', reviewer: 'synthetic-reviewer', session: 'synthetic-review-1', referenceSourceIds: ['top'], interfaceIds: ['GAP1'], renderFiles}, {roots});
  await review(['review/closeups/GAP1-mating_face.png', gap.renderFile]);
  const reviewed = JSON.parse(await readFile(path.join(job, 'review.json'), 'utf8'));
  assert.equal(reviewed.renderSha256[gap.renderFile], gap.renderSha256);
  await assert.rejects(review([gap.renderFile]), /renderFiles must cite at least one close-up of GAP1/);
  await assert.rejects(review(['review/closeups/GAP1-mating_face.png', 'review/overlays/JHDR1-top-board.png']), /review\/overlays\/JHDR1-top-board\.png is an overlay of JHDR1, not GAP1/);
});
```

How the expected box comes out for GAP1:
- Its projected outline spans photo x 167.46–192.86 and y 147.46–157.62.
- The margin is 20 px plus a tenth of 25.4 px, which is 22.54 px.
- That gives sides of ⌈70.48⌉ = 71 px and ⌈55.24⌉ = 56 px about the centre (180.16, 152.54), so the box is [144, 124, 215, 180].
- The scale is ⌈480 ÷ 71⌉ = 7.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 64 `PASS` lines, the last `PASS An interface whose component has landmarks reaches T0 only while its landmark gate passes`, then `Error: Unknown argument: mode`; exit code 1.

- [ ] **Step 2: Draw marks on a gridded crop**

In `skills/pc-part-reconstruction/scripts/photo.mjs`, insert directly before `export const CROP_DIR = 'review/crops', CROP_INDEX = 'review/crops/index.json';`:

```js
// Overlay marks (spec §6.5), drawn by part_render on a gridded crop: the model outline, its contacts, contact 1 and the
// landmarks.
export const MARK_COLORS = {outline: [0, 200, 255], contact: [255, 220, 0], pin1: [0, 255, 0], landmark: [255, 0, 0]};

// Draw marks in crop pixels on an image from griddedCrop: {type: 'line', from, to, color}, {type: 'dot', at, radius,
// color}, a filled square, and {type: 'ring', at, radius, color}. Returns the image.
export function drawMarks(image, marks) {
  for (const mark of marks) {
    if (mark.type === 'line') {
      const [x0, y0] = mark.from, [x1, y1] = mark.to;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let k = 0; k <= steps; k++) setPixel(image, Math.round(x0 + ((x1 - x0) * k) / steps), Math.round(y0 + ((y1 - y0) * k) / steps), mark.color);
    } else if (mark.type === 'dot') {
      const x = Math.round(mark.at[0]), y = Math.round(mark.at[1]);
      for (let dy = -mark.radius; dy <= mark.radius; dy++) for (let dx = -mark.radius; dx <= mark.radius; dx++) setPixel(image, x + dx, y + dy, mark.color);
    } else if (mark.type === 'ring') {
      const samples = Math.max(16, Math.ceil(4 * Math.PI * mark.radius));
      for (let k = 0; k < samples; k++) {
        const angle = (2 * Math.PI * k) / samples;
        setPixel(image, Math.round(mark.at[0] + mark.radius * Math.cos(angle)), Math.round(mark.at[1] + mark.radius * Math.sin(angle)), mark.color);
      }
    } else throw Error('Unknown mark type ' + mark.type);
  }
  return image;
}

```

In `skills/pc-part-reconstruction/scripts/landmarks.mjs`, replace

```js
// Every registration in registrations/, read as photo_register wrote it. A registration that no longer matches its
// photo is an issue, and is not used.
async function readRegistrations(root, state, issues) {
```

with

```js
// Every registration in registrations/, as [{id, registration, sha256}], read as photo_register wrote it. A registration
// that no longer matches its photo is pushed to issues, and is not used.
export async function readRegistrations(root, state, issues) {
```

- [ ] **Step 3: Render overlays in `part_render`**

In `skills/pc-part-reconstruction/scripts/build-job.mjs`:

1. Change these imports:
   - `import {resolveComponent, componentSources, librarySources, validateParams, contactTolerance} from './library.mjs';` → `import {resolveComponent, componentSources, librarySources, validateParams, contactTolerance, componentLandmarks} from './library.mjs';`
   - `import {fromTRS, scaleMatrix, transformDirection} from './transform.mjs';` → `import {fromTRS, scaleMatrix, transformDirection, transformPoint} from './transform.mjs';`
   - `import {interfaceViews, partViews} from './render.mjs';` → `import {interfaceViews, partViews, encodePng} from './render.mjs';`
   - `import {readRegistration, registrationQuad} from './registration.mjs';` → `import {mmPerPx, readRegistration, registrationQuad} from './registration.mjs';`
   - replace `import {landmarkGate} from './landmarks.mjs';` with:

```js
import {LANDMARK_LIMIT_MIN_PX, landmarkGate, landmarkPoints, onPlane, readRegistrations} from './landmarks.mjs';
import {MARK_COLORS, MIN_CROP_PX, decodePng, drawMarks, gridStep, griddedCrop, photoReceipt} from './photo.mjs';
import {projectPoint} from '../../../generators/shared/appearance.mjs';
```

2. Replace the comment and signature

```js
// part_render: mating_face, oblique and geometry_only close-ups of each interface instance in the current
// model.glb, written to review/closeups/<id>-<mode>.png, and, when views are named, whole-part beauty and
// geometry_only views, written to review/views/<view>-<mode>.png. With views and no interfaces, no close-ups
// are rendered. Every capture is listed in review/renders.json under the model hash it was rendered from.
// Returns capture records for review.json.
export async function partRender(root, {interfaces = null, views = null} = {}) {
```

with

```js
export const OVERLAY_DIR = 'review/overlays';
const OVERLAY_MARGIN_PX = 20, OVERLAY_MIN_PX = 50, OVERLAY_MAX_PX = 1480;
// The eight corners of a box, numbered by the bits x, y, z, and its twelve edges.
const boxCorners = ({min, max}) => [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]);
const BOX_EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

// One side of an overlay box: the span from lo to hi with the margin on both ends, from OVERLAY_MIN_PX to
// OVERLAY_MAX_PX long, moved inside 0..limit where it would cross an edge of the photo.
function overlaySide(lo, hi, margin, limit) {
  const size = Math.ceil(Math.min(OVERLAY_MAX_PX, Math.max(OVERLAY_MIN_PX, hi - lo + 2 * margin)));
  let from = Math.floor((lo + hi) / 2 - size / 2), to = from + size;
  if (from < 0) [from, to] = [0, size];
  if (to > limit) [from, to] = [Math.max(0, limit - size), limit];
  return [from, to];
}

// The photo box an overlay shows: the bounds of the projected points with a margin of 20 px and a tenth of their
// size. null when the points lie outside the photo.
function overlayBox(points, {width, height}) {
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const point of points) {
    for (const k of [0, 1]) {
      lo[k] = Math.min(lo[k], point[k]);
      hi[k] = Math.max(hi[k], point[k]);
    }
  }
  if (hi[0] < 0 || hi[1] < 0 || lo[0] > width || lo[1] > height) return null;
  const margin = OVERLAY_MARGIN_PX + 0.1 * Math.max(hi[0] - lo[0], hi[1] - lo[1]);
  const [x0, x1] = overlaySide(lo[0], hi[0], margin, width), [y0, y1] = overlaySide(lo[1], hi[1], margin, height);
  return [x0, y0, x1, y1];
}

// part_render mode overlay (spec §6.5): for each instance and each registration of a view that shows it, the photo
// around the instance as a gridded crop with the model's outline, contacts and landmarks drawn on top, written to
// review/overlays/<ID>-<registration id>.png. A top registration shows the top-side instances; a rear registration
// shows the instances inserted sideways, such as the rear I/O. Each landmark is a ring at the landmark gate's limit,
// and contact 1 is green. The marks come from part.json and the components, as the landmark gate places them.
// Overlays are for instance reviewers and the user, never for observers. ids: the instances to draw, or null for all.
async function renderOverlays(root, state, roots, ids) {
  const resolved = await resolveBuild(root, state, roots);
  const instances = resolved.part.instances;
  for (const id of ids ?? []) if (!instances.some(i => i.id === id)) throw Error('part.json has no instance ' + id);
  const problems = [];
  const registrations = await readRegistrations(root, state, problems);
  if (problems.length) throw Error(problems.join('; '));
  if (!registrations.length) throw Error('This job has no registration; register a photo with photo_register before rendering overlays');
  const photos = new Map(), overlays = [];
  for (const {id: registrationId, registration, sha256} of registrations) {
    if (!photos.has(registration.sourceId)) photos.set(registration.sourceId, decodePng((await photoReceipt(root, registration.sourceId, roots)).bytes));
    const photo = photos.get(registration.sourceId);
    const plane = point => onPlane(registration.target, point);
    const toPx = point => projectPoint(registration.homography, plane(point));
    for (const instance of instances) {
      if (ids && !ids.includes(instance.id)) continue;
      const component = resolved.components.get(instance.component);
      const upright = component.component.frame?.insertionAxis?.[1] === 1;
      if (registration.target === 'top' ? instance.placement.side !== 'top' : upright) continue;
      const params = instance.params ?? {};
      const expected = component.mating.expected(structuredClone(params));
      const place = point => transformPoint(placementMatrix(instance.placement), point);
      const outline = boxCorners(expected.outlineMm).map(corner => toPx(place(corner)));
      const contacts = expected.positions.map(p => ({position: p.position, px: toPx(place(p.mm))}));
      const landmarks = componentLandmarks(component, params).landmarks.filter(l => l.view === registration.target).map(l => {
        const modelled = landmarkPoints(instance.placement, l, expected.outlineMm).modelled;
        return {px: toPx(modelled), limitPx: Math.max(LANDMARK_LIMIT_MIN_PX, l.toleranceMm / mmPerPx(registration.homography, plane(modelled)))};
      });
      const box = overlayBox([...outline, ...contacts.map(c => c.px), ...landmarks.map(l => l.px)], photo);
      if (!box) continue;
      const scale = Math.ceil(MIN_CROP_PX / Math.max(box[2] - box[0], box[3] - box[1]));
      const image = griddedCrop(photo, box, gridStep(box), scale);
      drawMarks(image, [
        ...BOX_EDGES.map(([a, b]) => ({type: 'line', from: image.toCrop(outline[a]), to: image.toCrop(outline[b]), color: MARK_COLORS.outline})),
        ...contacts.map(c => ({type: 'dot', at: image.toCrop(c.px), radius: Math.max(1, Math.round(scale / 2)), color: c.position === 1 ? MARK_COLORS.pin1 : MARK_COLORS.contact})),
        ...landmarks.map(l => ({type: 'ring', at: image.toCrop(l.px), radius: l.limitPx * scale, color: MARK_COLORS.landmark}))
      ]);
      const png = encodePng(image.width, image.height, image.rgb);
      const renderFile = OVERLAY_DIR + '/' + instance.id + '-' + registrationId + '.png';
      overlays.push({png, capture: {interfaceId: instance.id, framing: 'overlay', mode: 'overlay', registrationId, registrationSha256: sha256, sourceId: registration.sourceId, boxPx: box, scale, renderFile, renderSha256: hash(png)}});
    }
  }
  for (const id of ids ?? []) if (!overlays.some(o => o.capture.interfaceId === id)) throw Error(id + ' lies in no registered photo; register a photo of its view with photo_register');
  await mkdir(await confined(root, OVERLAY_DIR, false), {recursive: true});
  for (const {png, capture} of overlays) await saveBytes(await confined(root, capture.renderFile, false), png);
  return overlays.map(o => o.capture);
}

// Write review/renders.json: renders of an older model drop out of the index, and renders of this model are replaced
// by file.
async function indexCaptures(root, glb, captures) {
  const modelSha256 = hash(glb), kept = [...(await currentRenders(root, modelSha256)).values()].filter(c => !captures.some(n => n.renderFile === c.renderFile));
  await saveBytes(await confined(root, RENDER_INDEX, false), Buffer.from(JSON.stringify({modelSha256, captures: [...kept, ...captures]}, null, 2) + '\n'));
  return {modelSha256, captures};
}

// part_render: mating_face, oblique and geometry_only close-ups of each interface instance in the current
// model.glb, written to review/closeups/<id>-<mode>.png, and, when views are named, whole-part beauty and
// geometry_only views, written to review/views/<view>-<mode>.png. With views and no interfaces, no close-ups
// are rendered. Mode overlay draws the model on the registered photos instead (renderOverlays). Every capture is
// listed in review/renders.json under the model hash it was rendered from. Returns capture records for review.json.
export async function partRender(root, {interfaces = null, views = null, mode} = {}, roots) {
```

3. In `partRender`, replace

```js
    throw Error('model.glb is missing; run part_build first');
  }
  const geometry = readGeometry(glb);
```

with

```js
    throw Error('model.glb is missing; run part_build first');
  }
  if (mode !== undefined && mode !== 'overlay') throw Error('mode must be overlay, or left out for close-ups and views');
  if (mode === 'overlay') {
    if (views) throw Error('mode overlay draws on registered photos; leave views out');
    return indexCaptures(root, glb, await renderOverlays(root, state, roots, interfaces));
  }
  const geometry = readGeometry(glb);
```

4. At the end of `partRender`, replace

```js
  // Renders of an older model drop out of the index; renders of this model are replaced by file.
  const modelSha256 = hash(glb), kept = [...(await currentRenders(root, modelSha256)).values()].filter(c => !captures.some(n => n.renderFile === c.renderFile));
  await saveBytes(await confined(root, RENDER_INDEX, false), Buffer.from(JSON.stringify({modelSha256, captures: [...kept, ...captures]}, null, 2) + '\n'));
  return {modelSha256, captures};
}
```

with

```js
  return indexCaptures(root, glb, captures);
}
```

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`:

1. Replace the `part_render` definition with:

```js
 ['part_render','Render mating_face, oblique and geometry_only close-ups of interfaces in the current model.glb into review/closeups/, and whole-part beauty and geometry_only views into review/views/; mode overlay instead draws each instance\'s outline, contacts and landmarks on every registered photo into review/overlays/, for reviewers and never for observers; lists every capture in review/renders.json',{job,interfaces:strings('Interface IDs; default every interface, or none when views are given'),views:strings('Whole-part views: front|side|rear_io (motherboard) or front|side'),mode:str('overlay, or leave out for close-ups and views')},['job']],
```

2. Change ` if(name==='part_render')return partRender(root,args);` to ` if(name==='part_render')return partRender(root,args,roots);`.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 64 `PASS` lines, then `Error: review/overlays/GAP1-top-board.png is a close-up of GAP1, not GAP1`; exit code 1. `part_review` does not accept overlays yet.

- [ ] **Step 4: Let instance verdicts cite overlays**

In `skills/pc-part-reconstruction/scripts/job-review.mjs`, replace

```js
        // An instance verdict needs at least one close-up, and every cited capture must be a close-up of this interface.
        if (!files.length) throw Error('renderFiles must cite at least one close-up of ' + id);
        for (const f of files) {
          const capture = await currentCapture(root, renders, f);
          if (capture.framing !== 'interface' || capture.interfaceId !== id) throw Error(f + ' is a close-up of ' + (capture.interfaceId ?? capture.view) + ', not ' + id);
          next.renderSha256[f] = capture.renderSha256;
        }
```

with

```js
        // An instance verdict needs at least one close-up, and every cited capture must be a close-up or an overlay
        // (spec §6.5) of this interface.
        let closeups = 0;
        for (const f of files) {
          const capture = await currentCapture(root, renders, f);
          const what = capture.framing === 'overlay' ? 'an overlay' : 'a close-up';
          if (!['interface', 'overlay'].includes(capture.framing) || capture.interfaceId !== id) throw Error(f + ' is ' + what + ' of ' + (capture.interfaceId ?? capture.view) + ', not ' + id);
          if (capture.framing === 'interface') closeups++;
          next.renderSha256[f] = capture.renderSha256;
        }
        if (!closeups) throw Error('renderFiles must cite at least one close-up of ' + id);
```

An empty `renderFiles` still gets the old message, because no close-up is counted.

In `skills/pc-part-reconstruction/references/agent-loop.md`, add after the `placement_measure` bullet:

```markdown
- part_render with mode overlay draws, for each instance and each registered photo of a view that shows it, the photo around the instance as a gridded crop with the model's outline (cyan), contacts (yellow, contact 1 green) and landmarks (red rings at the landmark gate's limit), into review/overlays/<ID>-<registration>.png, listed in review/renders.json. An instance reviewer may cite overlays next to at least one close-up; never give an overlay to an observer.
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `65 generator and build tests passed; all parts, components and sources are synthetic.`; exit code 0.

- [ ] **Step 5: Run every check**

Run the nine checks from Global Constraints.
Expected: 77, 27, 24, 43, 43, 21, 19, 65, 10, which is 329 in all.

- [ ] **Step 6: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/photo.mjs skills/pc-part-reconstruction/scripts/landmarks.mjs skills/pc-part-reconstruction/scripts/build-job.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/job-review.mjs skills/pc-part-reconstruction/scripts/check-build.mjs skills/pc-part-reconstruction/references/agent-loop.md
git commit -m "feat: part_render mode overlay, the model's outline, contacts and landmarks drawn on every registered photo for reviewers"
```

### Task 8: Component dimensions, the literal lint and `photo_measure`

This task covers spec §7.1, §7.2, §7.3, §7.5 and §7.7, decision D2, and deviations 6, 7 and 8.

**The rules from 2.0.0, in `library.mjs` (D2).** They apply to a component version of major version 2 or more:
- **Dimension table (§7.1).** `component.json` `dimensions` holds every length as `{valueMm, raw: {value, unit, locator}, sourceId}`, with an optional `toleranceMm`.
  - Each entry is checked with `checkRawMeasurement`, so `valueMm` must be the raw reading in millimetres and the locator must be present.
  - A name must be camelCase, so that `mating.mjs` can read it as `dims.<name>`.
  - `sourceId` must be a `lib:` ID, like every component source; `componentSources` now also collects `sourceId` keys.
- **`dims`.** `loadComponent` passes the table to `mating.mjs` as `dims`, `{name: valueMm}`, after `params`: `build(params, dims)`, `expected(params, dims)` and `landmarks(params, dims)`. Every caller keeps calling `build(params)`.
- **Literal lint (§7.2).** `component_release`'s schema gate scans `mating.mjs` outside comments, strings and template text, and refuses every numeric literal other than 0, 1, 2 and 0.5. −1 is the unary minus on 1, and `Math` constants are names. Message: `'mating.mjs line <n> uses the literal <v>; put the dimension in component.json dimensions with its source'`.
  - Materials therefore use `hexMaterial(name, '#rrggbb', …)` from `library/kernel/profile.mjs`, with its defaults or 0, 0.5 and 1.
  - A regular-expression literal is refused: `'mating.mjs line <n> has a regular-expression literal; a 2.0.0 mating.mjs may not use one, because the literal lint reads it as code'`. A `/` that is not `//` or `/*` and does not follow an operand starts one. An operand ends with a name that is not a keyword (`return`, `typeof`, `case`, `do`, `else`, `in`, `of`, `new`, `delete`, `void`, `throw`, `instanceof`, `yield`, `await`), a number, `)`, `]`, a string or a template. The scan skips the regex body, so a quote or backtick inside it hides no code.
- **Kernel imports.** A 2.0.0 `mating.mjs` may import only `../../../kernel/geometry.mjs` and `../../../kernel/profile.mjs`. The schema gate refuses any other import with `'mating.mjs imports '<spec>'; a 2.0.0 mating.mjs may import only ../../../kernel/geometry.mjs and ../../../kernel/profile.mjs'`. `loadComponent` does not import such a `mating.mjs`: its `build` and `expected` throw instead, so the release reports the schema issue rather than a module error.
- **`variantObserved` (§7.5).** `{sourceId, locator, description}` is required: the variant the photo shows, which the drawing must be for. Its `sourceId` is a library source (deviation 8).
- **Parameters (deviation 6).** A parameter named `…px` is refused, and an enum with fractional values must be named `…Mm`.
- **The frame origin (deviation 7).** The golden test refuses an outline that is not centred on the frame origin in the board plane (x, z), and also at mid-height (y) for a part inserted from the side.
- **Shape tier and the no-earlier-model rule (§7.7, §2.1, §2.2).** `component_release`'s sources gate refuses:
  - a dimension citing a `reconstruction`: `'dimension <name> cites <id>, a reconstruction; no earlier model counts as evidence for a position, an orientation or a dimension'`;
  - otherwise, a stated `shapeTier` other than the lowest tier of the dimension sources: `'shapeTier T2 differs from T1, the lowest tier its dimension sources give; state shapeTier T1'`.
- **Below 2.0.0.** The M1 rules hold, and a version that uses `valueMm`, `raw`, `sourceId` dimensions or `variantObserved` is refused with `'components authored under the evidence rules start at 2.0.0'`. Spec §2.1 and §2.2 still apply (deviation 11), so `component_release`'s sources gate refuses:
  - a dimension `source` of kind `reconstruction`, with the same message as from 2.0.0;
  - a stated dimension `tier` above the `DIMENSION_SOURCE_TIERS` tier of its source kind: `'dimension <name> states <tier>, above the <kindTier> that <id>, a <kind>, gives'`.

  Kinds outside that table keep the M1 rules. A released version is not checked again, because `releaseRecordIssues` does not re-run the sources gate.

**`photo_measure` (§7.3), in `placements.mjs`.** The author marks the two ends of a distance on a gridded crop of a registered photo. The tool maps both through the registration to board millimetres and writes `measurements/dimensions/<name>.json` once, with:
- the distance;
- the uncertainty, √2 × mm-per-px × √(1² + RMS²), because each end carries 1 px of marking combined with the registration's cross-check RMS;
- the mm per px at the midpoint, the note, the method and the author stamp.

A second measurement under the same name is refused; a measurement never changes. A component cites it by importing the file with `library_source_import` as kind `physical_measurement`, which gives T1. The hook protects `measurements/dimensions/*.json` in tiered jobs.

**Readers never throw (spec §10).** No gate reads `measurements/dimensions/`: a component reaches a measurement only through its library source, which `librarySources` resolves without throwing. The tools read the files through `jobStamps` for the independence check, and a tool may refuse on a malformed file.

**Effect on the released components and the ASUS job:** none.
- The rules start at 2.0.0, and a released version is trusted through its release record.
- No 1.0.0 `component.json` has a `sourceId` key.
- In the scratch run the ASUS measured gate keeps its 145 issues and the tiers gate its 116.

**Files:**
- Modify:
  - `skills/pc-part-reconstruction/scripts/library.mjs`: `componentSources`, `validateComponent`, `literalIssues`, `loadComponent`, `originIssues`, `dimensionSourceIssues`, and the golden test and release gates.
  - `skills/pc-part-reconstruction/scripts/placements.mjs`: `photoMeasure`.
  - `skills/pc-part-reconstruction/scripts/agent-tools.mjs`: the `photo_measure` tool.
  - `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs`: `EVIDENCE_COMPONENTS`.
  - `.claude/hooks/protect-evidence.mjs`: the `measurements/dimensions/*.json` row.
  - `skills/pc-part-reconstruction/references/agent-loop.md`: the `photo_measure` and 2.0.0 bullets.
- Test: `check-library.mjs` (four tests), `check-agent-tools.mjs`, `.claude/hooks/check-protect-evidence.mjs`

**Interfaces:**
- Consumes:
  - `derivedShapeTier`, `evidenceRulesApply`, `reconstructionIssues`, `stampOf`, `stampIssues`, `independenceIssues` and `jobStamps` (Task 1);
  - `checkRawMeasurement` from `measurements.mjs`;
  - `readRegistration` and `mmPerPx` (Task 4), and `invertHomography` and `MARKING_UNCERTAINTY_PX` (Task 5);
  - `registerFixturePhoto`, `FIXTURE_AUTHOR` and `FIXTURE_OBSERVER` (Tasks 4–5), and `importLibrarySource` from `sources.mjs`.
- Produces, in `library.mjs`:
  - `ALLOWED_LITERALS = [0, 1, 2, 0.5]`
  - `literalIssues(text)` → `string[]`
  - `originIssues(component, expected)` → `string[]`
  - `dimensionSourceIssues(component, entries: Map<lib ID, source entry>)` → `string[]`
  - `loadComponent(dir).mating`: for a 2.0.0 component, `build`, `expected` and `landmarks` called with `dims`
- Produces, in `placements.mjs`:
  - `DIMENSIONS_DIR = 'measurements/dimensions'`
  - `photoMeasure(root, {registrationId, aPx, bPx, name, note, author, session})` → `{file, name, registrationId, registrationSha256, sourceId, sourceSha256, target, aPx, bPx, aMm, bMm, distanceMm, uncertaintyMm, mmPerPx, note, method, author}`
- Produces, in `agent-tools.mjs`: the tool `photo_measure {job, registrationId, aPx: [x, y], bPx: [x, y], name, note, author, session}`.
- Produces, in `test-library-fixture.mjs`: `EVIDENCE_COMPONENTS['ruled-header@2.0.0']`, a SYNTHETIC 1 × `cols` header centred on its origin.

- [ ] **Step 1: Add the synthetic 2.0.0 header and write the failing validation and lint tests**

In `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs`, insert directly before `export async function writeComponent(libraryRoot, ref, {component, mating}) {`, followed by a blank line:

```js
// A SYNTHETIC header under the evidence rules (spec §7): version 2.0.0, every length in the dimension table with its
// raw reading and source, mating.mjs reading them from dims and writing only the literals 0, 1, 2 and 0.5, and the
// frame origin at the housing centre on the board top.
export const EVIDENCE_COMPONENTS = {
  'ruled-header@2.0.0': {
    component: {
      id: 'ruled-header', version: '2.0.0', status: 'candidate', family: 'synthetic-ruled-header', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: false,
      params: {cols: {type: 'integer', min: 1, max: 8}},
      golden: {params: [{cols: 4}]},
      keying: null,
      dimensions: {
        pitch: {valueMm: 2.54, raw: {value: 0.1, unit: 'in', locator: 'SYNTHETIC sheet 1, pitch'}, sourceId: lib},
        pinLength: {valueMm: 6.096, raw: {value: 0.24, unit: 'in', locator: 'SYNTHETIC sheet 1, pin length'}, sourceId: lib},
        pinWidth: {valueMm: 0.635, raw: {value: 0.025, unit: 'in', locator: 'SYNTHETIC sheet 1, pin width'}, sourceId: lib},
        housingHeight: {valueMm: 2.5, raw: {value: 2.5, unit: 'mm', locator: 'SYNTHETIC sheet 1, housing height'}, sourceId: lib}
      },
      variantObserved: {sourceId: lib, locator: 'SYNTHETIC sheet 1, view A', description: 'SYNTHETIC straight single-row header'},
      frame: {origin: 'housing centre on the board top', insertionAxis: [0, 1, 0]},
      supplierParts: [], mates: [], shapeTier: 'T2'
    },
    mating: `import {box, mesh, group} from '../../../kernel/geometry.mjs';
import {hexMaterial} from '../../../kernel/profile.mjs';
// SYNTHETIC test component: every length comes from dims, the component.json dimension table.
const pinMaterial = hexMaterial('synthetic-pin', '#d9a633', 1, 0.5);
const housingMaterial = hexMaterial('synthetic-housing', '#111214');

export function expected({cols}, dims) {
  const {pitch, pinLength} = dims;
  const first = -(cols - 1) * pitch / 2;
  const positions = [];
  for (let p = 1; p <= cols; p++) positions.push({position: p, mm: [first + (p - 1) * pitch, pinLength / 2, 0]});
  return {positions, populated: cols, rows: 1, cols, missing: [], numbering: 'column_major', pitchMm: {row: pitch, col: pitch}, pin1Mm: [first, pinLength / 2, 0],
    outlineMm: {min: [first - pitch / 2, 0, -pitch / 2], max: [first + (cols - 0.5) * pitch, pinLength, pitch / 2]}};
}

export function build(params, dims) {
  const e = expected(params, dims), {pitch, pinLength, pinWidth, housingHeight} = dims;
  const centre = (e.outlineMm.min[0] + e.outlineMm.max[0]) / 2;
  const housing = mesh('housing', box([params.cols * pitch, housingHeight, pitch], [centre, housingHeight / 2, 0]), housingMaterial);
  const pins = e.positions.map(p => mesh('pin' + p.position, box([pinWidth, pinLength, pinWidth], p.mm), pinMaterial, {featureType: 'contact', contactPosition: p.position}));
  return {object3d: group('ruled-header', [housing, ...pins]), contacts: e.positions.map(p => p.position), frame: {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]}, keepOut: []};
}
`
  }
};
```

In `skills/pc-part-reconstruction/scripts/check-library.mjs`:
- add `literalIssues` to the first import from `./library.mjs`, after `componentLandmarks`;
- add `EVIDENCE_COMPONENTS,` to the import from `./test-library-fixture.mjs` that names `LANDMARK_COMPONENTS`, after it;
- add immediately before the final `console.log` line:

```js
await test('Components from 2.0.0 carry a sourced dimension table, the observed variant and parameters in millimetres; earlier versions may not use them', async () => {
  const ruled = () => structuredClone(EVIDENCE_COMPONENTS['ruled-header@2.0.0'].component);
  const where = {id: 'ruled-header', version: '2.0.0'};
  assert.deepEqual(validateComponent(ruled(), where), []);
  const bad = ruled();
  // The raw reading of 0.11 in is 2.794 mm, not 2.54.
  bad.dimensions.pitch.raw.value = 0.11;
  // The M1 form of a dimension, a missing raw reading, a name mating.mjs cannot read as dims.<name>, a bare source.
  bad.dimensions.pinLength = {value: 6.096, toleranceMm: 0.01, tier: 'T2', source: 'lib:synthetic-header-drawing'};
  delete bad.dimensions.pinWidth.raw;
  bad.dimensions['housing-height'] = bad.dimensions.housingHeight;
  delete bad.dimensions.housingHeight;
  bad.dimensions.keyWidth = {valueMm: 1.2, raw: {value: 1.2, unit: 'mm', locator: 'SYNTHETIC sheet 1, key'}, sourceId: 'synthetic-header-drawing'};
  delete bad.variantObserved.description;
  bad.params.pitchPx = {enum: [5, 10]};
  bad.params.offset = {enum: [1.27, 2.54]};
  bad.params.offsetMm = {enum: [1.27, 2.54]};
  assert.deepEqual(validateComponent(bad, where), [
    'dimension pitch: Check raw units/value and source locator',
    'dimension pinLength needs valueMm > 0, raw {value, unit, locator} and a lib: sourceId',
    'dimension pinWidth: Verified dimensions require original value/units and locator',
    'dimension housing-height must be a camelCase name, so mating.mjs can read it as dims.housing-height',
    'variantObserved needs sourceId, locator and description: the variant the photo shows, which the drawing must be for',
    'param pitchPx is in photo pixels; parameters carry millimetres, counts or names of dimensions, never photo-grid units',
    'param offset has fractional values, so it carries millimetres; name it offsetMm',
    'Component source synthetic-header-drawing must be a lib: ID from library/sources/index.json'
  ]);
  const empty = ruled();
  delete empty.dimensions;
  assert.deepEqual(validateComponent(empty, where), ['a component authored under the evidence rules needs a dimensions table, {<name>: {valueMm, raw: {value, unit, locator}, sourceId}}']);
  // Decision D2: a version below 2.0.0 keeps the M1 rules and may not use the evidence-rule fields.
  const early = ruled();
  early.version = '1.1.0';
  assert.deepEqual(validateComponent(early, {id: 'ruled-header', version: '1.1.0'}), ['components authored under the evidence rules start at 2.0.0']);
  assert.deepEqual(validateComponent(fixture('pin-header@1.0.0').component, {id: 'pin-header', version: '1.0.0'}), []);
});

await test('mating.mjs of a 2.0.0 component reads its lengths from dims and may write only the literals 0, 1, 2 and 0.5', async () => {
  // Comments, strings and template text are skipped, and so are digits inside names; template ${} expressions are code.
  assert.deepEqual(literalIssues([
    '// SYNTHETIC 2.54 in a comment, /* and 3 */',
    "const a = 'pin 3', b = \"6.1\", c = `row ${dims.pitch * 2} of 4`, pin1Mm = x1;",
    '/* 2.54',
    '   5 */ const d = -1 + 0.5 * 2 - .5 + 0x10;',
    'const e = `${{f: 2.54}.f}`, g = 1e3, h = 1_000;'
  ].join('\n')), [
    'mating.mjs line 4 uses the literal 0x10; put the dimension in component.json dimensions with its source',
    'mating.mjs line 5 uses the literal 2.54; put the dimension in component.json dimensions with its source',
    'mating.mjs line 5 uses the literal 1e3; put the dimension in component.json dimensions with its source',
    'mating.mjs line 5 uses the literal 1_000; put the dimension in component.json dimensions with its source'
  ]);
  assert.deepEqual(literalIssues(EVIDENCE_COMPONENTS['ruled-header@2.0.0'].mating), []);
  assert.deepEqual(literalIssues(fixture('pin-header@1.0.0').mating).slice(0, 2), [
    'mating.mjs line 3 uses the literal 2.54; put the dimension in component.json dimensions with its source',
    'mating.mjs line 4 uses the literal 0.85; put the dimension in component.json dimensions with its source'
  ]);
  // build() and expected() receive the dimension table as dims, and the 2.0.0 header passes the golden test.
  const {libraryRoot, storeRoot} = await createLibrary();
  const ref = 'ruled-header@2.0.0', definition = structuredClone(EVIDENCE_COMPONENTS[ref]);
  await writeComponent(libraryRoot, ref, definition);
  const loaded = await loadComponent(componentDir(libraryRoot, ref));
  assert.deepEqual([loaded.mating.expected({cols: 4}).pin1Mm, loaded.mating.expected({cols: 4}).outlineMm.max], [[-3.81, 3.048, 0], [5.08, 6.096, 1.27]]);
  assert.equal((await golden(libraryRoot, ref)).status, 'pass');
  // A literal in mating.mjs fails the schema gate of the release; a 1.0.0 component is not linted.
  const lines = definition.mating.split('\n').length;
  await writeComponent(libraryRoot, ref, {...definition, mating: definition.mating + 'export const SYNTHETIC_WIDTH = 0.635;\n'});
  const refused = await releaseComponent({libraryRoot, storeRoot}, ref);
  assert.deepEqual(refused.gates.find(g => g.id === 'schema').issues, ['mating.mjs line ' + lines + ' uses the literal 0.635; put the dimension in component.json dimensions with its source']);
  assert.deepEqual((await releaseComponent({libraryRoot, storeRoot}, 'pin-header@1.0.0')).gates.find(g => g.id === 'schema').issues, []);
  // Fix 1: divisions are not flagged; a regex literal emits its own issue (spec §7.2: "a regular-expression literal is read as code").
  assert.deepEqual(literalIssues('const half = pitch / 2, q = (a + b) / 2, r = x[0] / 2;'), []);
  const regexMsg = n => 'mating.mjs line ' + n + ' has a regular-expression literal; a 2.0.0 mating.mjs may not use one, because the literal lint reads it as code';
  assert.deepEqual(literalIssues('const r = /`/;\nconst w = 6.096, h = 2.5;\nconst s = /`/;'), [
    regexMsg(1),
    'mating.mjs line 2 uses the literal 6.096; put the dimension in component.json dimensions with its source',
    'mating.mjs line 2 uses the literal 2.5; put the dimension in component.json dimensions with its source',
    regexMsg(3)
  ]);
  assert.ok(literalIssues("const r = /'/; const w = 2.54; // '").includes(regexMsg(1)));
  assert.ok(literalIssues('const r = /a\\//; const w = 2.54;').includes(regexMsg(1)));
  // Fix 2: a 2.0.0 mating.mjs may import only geometry.mjs and profile.mjs from the kernel.
  await writeComponent(libraryRoot, ref, {...definition, mating: definition.mating + "import {SYNTHETIC} from '../../../kernel/header-lengths.mjs';\n"});
  const refused2 = await releaseComponent({libraryRoot, storeRoot}, ref);
  assert.ok(refused2.gates.find(g => g.id === 'schema').issues.some(i => i.includes("imports '../../../kernel/header-lengths.mjs'; a 2.0.0 mating.mjs may import only")));
});
```

How the expected values arise:
- For four pins at the 2.54 mm pitch the first pin sits at −(4 − 1) × 2.54 ÷ 2 = −3.81 mm, at half the 6.096 mm pin length. The outline runs to −3.81 + 3.5 × 2.54 = 5.08 mm.
- The 1.0.0 pin header's `mating.mjs` writes `const PITCH = 2.54;` on line 3 and the colour `[0.85, 0.65, 0.2]` on line 4; it is not linted, because the rules start at 2.0.0.

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: no `PASS` lines; `SyntaxError: The requested module './library.mjs' does not provide an export named 'literalIssues'`; exit code 1.

- [ ] **Step 2: Apply the dimension table, `dims` and the literal lint from 2.0.0**

In `skills/pc-part-reconstruction/scripts/library.mjs`:

1. After `import {DEFAULT_TOLERANCE_MM, contactCell, contactSegments, contactTotal, measureContactGrid, measureOutline} from './measured-checks.mjs';`, add:

```js
import {checkRawMeasurement} from './measurements.mjs';
import {DIMENSION_SOURCE_TIERS, derivedShapeTier, evidenceRulesApply, reconstructionIssues} from './policies.mjs';
```

2. Replace `componentSources` and its comment with:

```js
// Every string under a "source" or "sourceId" key or inside a "sources" array, anywhere in the component.
export function componentSources(value, found = new Set()) {
  if (Array.isArray(value)) value.forEach(v => componentSources(v, found));
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if ((key === 'source' || key === 'sourceId') && typeof child === 'string') found.add(child);
      else if (key === 'sources' && Array.isArray(child)) child.filter(s => typeof s === 'string').forEach(s => found.add(s));
      else componentSources(child, found);
    }
  }
  return found;
}
```

3. Insert directly before `// Static component.json rules. where = {id, version} from the directory path.`, followed by a blank line:

```js
// The §7 component rules, for versions from 2.0.0 (spec §7.1 and §7.5, decision D2): a dimension table whose every
// entry matches its raw reading and cites a library source, the variant the photo shows, and parameters that carry
// millimetres, counts or names of dimensions, never photo pixels.
const DIMENSION_NAME = /^[a-z][A-Za-z0-9]*$/;
const usesEvidenceTable = component => component.variantObserved !== undefined
  || Object.values(component.dimensions ?? {}).some(d => d && typeof d === 'object' && ['valueMm', 'raw', 'sourceId'].some(key => key in d));

function evidenceRuleIssues(component) {
  const issues = [], dimensions = Object.entries(component.dimensions ?? {});
  if (!dimensions.length) issues.push('a component authored under the evidence rules needs a dimensions table, {<name>: {valueMm, raw: {value, unit, locator}, sourceId}}');
  for (const [name, d] of dimensions) {
    if (!DIMENSION_NAME.test(name)) issues.push('dimension ' + name + ' must be a camelCase name, so mating.mjs can read it as dims.' + name);
    if (!(Number.isFinite(d?.valueMm) && d.valueMm > 0) || typeof d?.sourceId !== 'string' || !d.sourceId) {
      issues.push('dimension ' + name + ' needs valueMm > 0, raw {value, unit, locator} and a lib: sourceId');
      continue;
    }
    const raw = checkRawMeasurement({value: d.valueMm, raw: d.raw, status: 'verified'});
    if (!raw.valid) issues.push('dimension ' + name + ': ' + raw.reason);
    if (d.toleranceMm !== undefined && !(Number.isFinite(d.toleranceMm) && d.toleranceMm >= 0)) issues.push('dimension ' + name + ' toleranceMm must be a number >= 0');
  }
  const variant = component.variantObserved;
  if (typeof variant?.sourceId !== 'string' || !['locator', 'description'].every(key => typeof variant?.[key] === 'string' && variant[key].trim())) {
    issues.push('variantObserved needs sourceId, locator and description: the variant the photo shows, which the drawing must be for');
  }
  for (const [name, spec] of Object.entries(component.params ?? {})) {
    if (/px$/i.test(name)) issues.push('param ' + name + ' is in photo pixels; parameters carry millimetres, counts or names of dimensions, never photo-grid units');
    else if (Array.isArray(spec?.enum) && spec.enum.some(v => typeof v === 'number' && !Number.isInteger(v)) && !name.endsWith('Mm')) issues.push('param ' + name + ' has fractional values, so it carries millimetres; name it ' + name + 'Mm');
  }
  return issues;
}
```

4. In `validateComponent`, replace

```js
  if (!isTier(component.shapeTier)) issues.push('shapeTier must be one of ' + TIERS.join(', '));
  for (const [name, d] of Object.entries(component.dimensions ?? {})) {
    if (!(Number.isFinite(d?.value) && d.value > 0) || !(Number.isFinite(d?.toleranceMm) && d.toleranceMm >= 0) || !isTier(d?.tier) || typeof d?.source !== 'string') {
      issues.push('dimension ' + name + ' needs value > 0, toleranceMm >= 0, tier and source');
    } else if (tierIndex(component.shapeTier) >= 2 && tierIndex(d.tier) < tierIndex(component.shapeTier)) {
      issues.push('dimension ' + name + ' is ' + d.tier + ', below shapeTier ' + component.shapeTier);
    }
  }
  if (tierIndex(component.shapeTier) >= 2 && !Object.keys(component.dimensions ?? {}).length) issues.push('shapeTier ' + component.shapeTier + ' needs sourced dimensions');
```

with

```js
  if (!isTier(component.shapeTier)) issues.push('shapeTier must be one of ' + TIERS.join(', '));
  if (evidenceRulesApply(component.version)) issues.push(...evidenceRuleIssues(component));
  else if (usesEvidenceTable(component)) issues.push('components authored under the evidence rules start at 2.0.0');
  else {
    for (const [name, d] of Object.entries(component.dimensions ?? {})) {
      if (!(Number.isFinite(d?.value) && d.value > 0) || !(Number.isFinite(d?.toleranceMm) && d.toleranceMm >= 0) || !isTier(d?.tier) || typeof d?.source !== 'string') {
        issues.push('dimension ' + name + ' needs value > 0, toleranceMm >= 0, tier and source');
      } else if (tierIndex(component.shapeTier) >= 2 && tierIndex(d.tier) < tierIndex(component.shapeTier)) {
        issues.push('dimension ' + name + ' is ' + d.tier + ', below shapeTier ' + component.shapeTier);
      }
    }
    if (tierIndex(component.shapeTier) >= 2 && !Object.keys(component.dimensions ?? {}).length) issues.push('shapeTier ' + component.shapeTier + ' needs sourced dimensions');
  }
```

5. After the closing brace of `scanMatingSource`, add, after a blank line:

```js
// Under the evidence rules mating.mjs may write only these numbers (spec §7.2); -1 is the unary minus on 1. Every other
// number is a dimension in component.json with its source. Math constants such as Math.PI are names, not literals.
// A regular-expression literal is detected and refused: it hides code from the scan (a '/' or '`' inside the
// regex switches the tokenizer into division, template or comment mode unless the regex body is consumed).
export const ALLOWED_LITERALS = [0, 1, 2, 0.5];
const NUMBER = /^(?:0[xX][\da-fA-F_]+|0[oO][0-7_]+|0[bB][01_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?)n?/;
const KEYWORDS = new Set(['return','typeof','case','do','else','in','of','new','delete','void','throw','instanceof','yield','await']);

// The numeric literals of a mating.mjs source outside its comments, strings and template text; the ${} expressions of a
// template are code. A regular-expression literal is refused with its own message; a '/' after a value is division.
// prevValue: true after an identifier (non-keyword), number, ')', ']', string or template; false otherwise.
export function literalIssues(text) {
  const issues = [], templates = [];
  let line = 1, depth = 0, i = 0, prevValue = false;
  const skipTo = end => {
    for (; i < end && i < text.length; i++) if (text[i] === '\n') line++;
  };
  // Template text from i up to its closing backtick, or into its next ${ expression.
  const templateText = () => {
    while (i < text.length && text[i] !== '`') {
      if (text[i] === '\\') skipTo(i + 2);
      else if (text[i] === '$' && text[i + 1] === '{') {
        i += 2;
        templates.push(++depth);
        return;
      } else skipTo(i + 1);
    }
    i++;
    prevValue = true; // the template literal closes as a value
  };
  // Regex body from i (after the opening '/'); consume until the closing '/', accounting for escapes and classes.
  const regexBody = () => {
    while (i < text.length && text[i] !== '\n') {
      if (text[i] === '\\') skipTo(i + 2);
      else if (text[i] === '[') {
        i++;
        while (i < text.length && text[i] !== ']' && text[i] !== '\n') {
          if (text[i] === '\\') skipTo(i + 2);
          else skipTo(i + 1);
        }
        if (text[i] === ']') i++;
      } else if (text[i] === '/') {
        i++;
        while (i < text.length && /[a-z]/i.test(text[i])) i++;
        return;
      } else skipTo(i + 1);
    }
  };
  while (i < text.length) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') {
      const end = text.indexOf('\n', i);
      skipTo(end < 0 ? text.length : end);
      // comments don't change prevValue
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      skipTo(end < 0 ? text.length : end + 2);
      // comments don't change prevValue
    } else if (c === '/' && !prevValue) {
      // regex literal: a 2.0.0 mating.mjs may not use one
      issues.push('mating.mjs line ' + line + ' has a regular-expression literal; a 2.0.0 mating.mjs may not use one, because the literal lint reads it as code');
      i++;
      regexBody();
      prevValue = true; // regex literal is a value
    } else if (c === '"' || c === "'") {
      i++;
      while (i < text.length && text[i] !== c && text[i] !== '\n') skipTo(text[i] === '\\' ? i + 2 : i + 1);
      if (text[i] === c) i++;
      prevValue = true;
    } else if (c === '`') {
      i++;
      templateText();
      // prevValue set inside templateText() when the template closes
    } else if (c === '{') {
      depth++;
      i++;
      prevValue = false;
    } else if (c === '}') {
      const closesTemplate = templates.at(-1) === depth;
      depth--;
      i++;
      if (closesTemplate) {
        templates.pop();
        templateText(); // prevValue set inside templateText() when it closes
      } else {
        prevValue = false;
      }
    } else if (/[A-Za-z_$]/.test(c)) {
      const start = i;
      while (i < text.length && /[\w$]/.test(text[i])) i++;
      prevValue = !KEYWORDS.has(text.slice(start, i));
    } else if (/\d/.test(c) || (c === '.' && /\d/.test(text[i + 1] ?? ''))) {
      const literal = NUMBER.exec(text.slice(i))[0];
      if (!ALLOWED_LITERALS.includes(Number(literal.replace(/_|n$/g, '')))) issues.push('mating.mjs line ' + line + ' uses the literal ' + literal + '; put the dimension in component.json dimensions with its source');
      i += literal.length;
      prevValue = true;
    } else if (c === ')' || c === ']') {
      skipTo(i + 1);
      prevValue = true;
    } else if (/\s/.test(c)) {
      skipTo(i + 1);
      // whitespace does not change prevValue
    } else {
      skipTo(i + 1);
      prevValue = false;
    }
  }
  return issues;
}
```

6. Replace `loadComponent` with:

```js
// Under the evidence rules mating.mjs reads every length from dims, the component.json dimension table as
// {name: valueMm}, which it receives after params (spec §7.1). Callers keep calling build(params), expected(params)
// and landmarks(params).
function withDims(matingModule, component) {
  if (!evidenceRulesApply(component.version)) return matingModule;
  const dims = Object.freeze(Object.fromEntries(Object.entries(component.dimensions ?? {}).map(([name, d]) => [name, d?.valueMm])));
  return {
    build: params => matingModule.build(params, dims),
    expected: params => matingModule.expected(params, dims),
    ...(typeof matingModule.landmarks === 'function' ? {landmarks: params => matingModule.landmarks(params, dims)} : {})
  };
}

export async function loadComponent(dir) {
  const component = await json(path.join(dir, 'component.json'));
  const matingFile = path.join(dir, 'mating.mjs');
  const matingBytes = await readFile(matingFile);
  const matingSha256 = hash(matingBytes);
  const matingSource = matingBytes.toString('utf8');
  // Under the evidence rules, skip the actual import if mating.mjs cites a forbidden module: the import would throw
  // ERR_MODULE_NOT_FOUND, but the schema gate catches the issue from the source text without loading the module.
  if (evidenceRulesApply(component.version)) {
    const forbidden = [...matingSource.matchAll(/\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g)]
      .map(m => m[1] ?? m[2])
      .find(spec => spec !== '../../../kernel/geometry.mjs' && spec !== '../../../kernel/profile.mjs');
    if (forbidden) {
      const stub = msg => { throw Error(msg); };
      const stubMating = {build: () => stub('mating.mjs has a forbidden import; fix the schema issues first'), expected: () => stub('mating.mjs has a forbidden import; fix the schema issues first')};
      return {dir, component, mating: withDims(stubMating, component), matingSource, componentSha256: componentDigest(component), matingSha256};
    }
  }
  // The content hash in the URL makes a changed mating.mjs load fresh instead of from the module cache.
  const mating = await import(pathToFileURL(matingFile).href + '?sha256=' + matingSha256);
  if (typeof mating.build !== 'function' || typeof mating.expected !== 'function') throw Error(matingFile + ' must export build(params) and expected(params)');
  return {dir, component, mating: withDims(mating, component), matingSource, componentSha256: componentDigest(component), matingSha256};
}
```

7. In `releaseComponent`, replace `  const schema = [...validateComponent(loaded.component, parseRef(ref)), ...scanMatingSource(loaded.matingSource)];` with:

```js
  // Under the evidence rules mating.mjs is linted for literals (spec §7.2) and restricted to two kernel modules.
  const evidence = evidenceRulesApply(loaded.component.version);
  const schema = [...validateComponent(loaded.component, parseRef(ref)), ...scanMatingSource(loaded.matingSource), ...(evidence ? literalIssues(loaded.matingSource) : [])];
  if (evidence) {
    for (const match of loaded.matingSource.matchAll(/\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g)) {
      const spec = match[1] ?? match[2];
      if (spec !== '../../../kernel/geometry.mjs' && spec !== '../../../kernel/profile.mjs') schema.push('mating.mjs imports \'' + spec + '\'; a 2.0.0 mating.mjs may import only ../../../kernel/geometry.mjs and ../../../kernel/profile.mjs');
    }
  }
```

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: `45 store and library tests passed; all components and sources are synthetic.`; exit code 0.

- [ ] **Step 3: Write the failing shape-tier and origin tests**

In `skills/pc-part-reconstruction/scripts/check-library.mjs`, after `import {repoRoot, resolveRoots} from './roots.mjs';`, add `import {importLibrarySource} from './sources.mjs';`. Then add immediately before the final `console.log` line:

```js
await test('The shape tier of a 2.0.0 component is the lowest tier of its dimension sources, and no dimension cites a reconstruction', async () => {
  const roots = resolveRoots(await createLibrary());
  const {libraryRoot, storeRoot} = roots;
  const addSource = async (id, kind, title) => {
    const file = path.join(path.dirname(libraryRoot), id + '.json');
    await writeFile(file, JSON.stringify({SYNTHETIC: title + ', for software tests; not real hardware'}) + '\n');
    await importLibrarySource(roots, {id, kind, title, locator: 'distanceMm', license: 'redistributable', path: file});
  };
  await addSource('synthetic-pitch-measurement', 'physical_measurement', 'SYNTHETIC pitch measured on a registered photo');
  await addSource('synthetic-old-model', 'reconstruction', 'SYNTHETIC earlier model');
  const ref = 'ruled-header@2.0.0', definition = structuredClone(EVIDENCE_COMPONENTS[ref]);
  const release = async () => {
    await writeComponent(libraryRoot, ref, definition);
    await renderGolden({libraryRoot}, ref);
    await approveComponent(libraryRoot, ref);
    return releaseComponent({libraryRoot, storeRoot}, ref);
  };
  // A pitch measured on a photo is T1, so the stated T2 is refused.
  definition.component.dimensions.pitch.sourceId = 'lib:synthetic-pitch-measurement';
  let result = await release();
  assert.deepEqual(result.gates.map(g => g.id + ':' + g.status), ['schema:pass', 'golden:pass', 'renders:pass', 'judgments:pass', 'sources:fail']);
  assert.deepEqual(result.issues, ['shapeTier T2 differs from T1, the lowest tier its dimension sources give; state shapeTier T1']);
  // An earlier model is never evidence for a dimension.
  definition.component.dimensions.pinLength.sourceId = 'lib:synthetic-old-model';
  result = await release();
  assert.deepEqual(result.issues, ['dimension pinLength cites lib:synthetic-old-model, a reconstruction; no earlier model counts as evidence for a position, an orientation or a dimension']);
  // With the drawing for the pin length and the stated tier T1, the version releases.
  definition.component.dimensions.pinLength.sourceId = 'lib:synthetic-header-drawing';
  definition.component.shapeTier = 'T1';
  result = await release();
  assert.equal(result.released, true, (result.issues ?? []).join('; '));
  assert.deepEqual(result.release.sources.map(s => s.id).sort(), ['lib:synthetic-header-drawing', 'lib:synthetic-pitch-measurement']);
  // Fix 3: §2.1 and §2.2 also apply to M1 (non-evidence-rules) releases.
  const m1 = structuredClone(fixture('pin-header@1.0.0'));
  m1.component.id = 'synthetic-m1-header';
  const m1ref = 'synthetic-m1-header@1.0.0';
  const m1release = async () => {
    await writeComponent(libraryRoot, m1ref, m1);
    await renderGolden({libraryRoot}, m1ref);
    await approveComponent(libraryRoot, m1ref);
    return releaseComponent({libraryRoot, storeRoot}, m1ref);
  };
  m1.component.dimensions.pitch.source = 'lib:synthetic-old-model';
  let m1result = await m1release();
  assert.ok(m1result.issues.some(i => i.includes('dimension pitch cites lib:synthetic-old-model, a reconstruction')));
  m1.component.dimensions.pitch.source = 'lib:synthetic-pitch-measurement';
  m1.component.dimensions.pitch.tier = 'T2';
  m1result = await m1release();
  assert.ok(m1result.issues.some(i => i.includes('dimension pitch states T2')));
});

await test('The outline of a 2.0.0 component is centred on its frame origin in the board plane, and at mid-height when inserted from the side', async () => {
  const {libraryRoot} = await createLibrary();
  const ref = 'ruled-header@2.0.0', definition = structuredClone(EVIDENCE_COMPONENTS[ref]);
  // Pin 1 at the origin, as the 1.0.0 headers have it, puts the 4-pin housing centre 3.81 mm along +x.
  definition.mating = definition.mating.replace('const first = -(cols - 1) * pitch / 2;', 'const first = 0;');
  await writeComponent(libraryRoot, ref, definition);
  const result = await golden(libraryRoot, ref);
  assert.deepEqual(result.issues, ['ruled-header@2.0.0 {"cols":4}: outlineMm is centred at [3.81, 0, 0] mm, 3.81 mm off the frame origin (tolerance 0.01 mm); put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side']);
  // Inserted from the side along -x, the part is still measured on the top photo, so the x offset counts, and so
  // does the height: its origin is at mid-height too.
  definition.component.frame.insertionAxis = [-1, 0, 0];
  await writeComponent(libraryRoot, ref, definition);
  assert.deepEqual((await golden(libraryRoot, ref)).issues, ['ruled-header@2.0.0 {"cols":4}: outlineMm is centred at [3.81, 3.048, 0] mm, 4.879 mm off the frame origin (tolerance 0.01 mm); put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side']);
  // A 1.0.0 component keeps its pin-1 origin.
  assert.equal((await golden(libraryRoot, 'pin-header@1.0.0')).status, 'pass');
});
```

How the expected values arise:
- The tolerance is the contact tolerance, `dimensions.pitch.toleranceMm` or 0.01 mm.
- With `first = 0` the outline runs from −1.27 to 8.89 mm in x, so its centre is at 3.81 mm.
- Inserted along −x, the 3.81 mm in x still counts, and the outline's height of 0 to 6.096 mm puts its centre 3.048 mm above the origin: √(3.81² + 3.048²) = 4.879 mm.

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: 45 `PASS` lines, the last `PASS mating.mjs of a 2.0.0 component reads its lengths from dims and may write only the literals 0, 1, 2 and 0.5`. Then `AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:` with `+   'sources:pass'` and `-   'sources:fail'` in the diff; exit code 1.

- [ ] **Step 4: Check the origin, the shape tier and the dimension sources**

In `skills/pc-part-reconstruction/scripts/library.mjs`:

1. Insert directly before `// Gate 2: for every param combination, build, export, read the GLB back and measure it against expected(),`, followed by a blank line:

```js
// Under the evidence rules the outline from expected() is centred on the frame origin in the board plane (x, z),
// and also at mid-height (y) for a part inserted from the side, within the contact tolerance. The position rule of
// placement_measure and the 180° turn of the landmark gate both rely on it.
export function originIssues(component, expected) {
  const axis = component.frame?.insertionAxis;
  const length = finite3(axis) ? Math.hypot(axis[0], axis[1], axis[2]) : 0;
  if (!length) return ['frame.insertionAxis must be a direction [x, y, z]'];
  const unit = axis.map(v => v / length);
  const centre = [0, 1, 2].map(k => (expected.outlineMm.min[k] + expected.outlineMm.max[k]) / 2);
  const along = centre[0] * unit[0] + centre[1] * unit[1] + centre[2] * unit[2];
  const offset = centre.map((v, k) => v - along * unit[k]);
  offset[0] += along * unit[0]; offset[2] += along * unit[2];
  const distance = Math.hypot(offset[0], offset[1], offset[2]), tolerance = contactTolerance(component);
  if (distance <= tolerance) return [];
  const mm = v => String(Number(v.toFixed(3)) || 0);
  return ['outlineMm is centred at [' + offset.map(mm).join(', ') + '] mm, ' + mm(distance) + ' mm off the frame origin (tolerance ' + tolerance + ' mm); put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side'];
}
```

2. In `goldenTest`, after `    issues.push(...componentLandmarks(loaded, params).issues.map(i => label + ': ' + i));`, add:

```js
    if (evidenceRulesApply(component.version)) issues.push(...originIssues(component, expected).map(i => label + ': ' + i));
```

3. Insert directly before `// Run the five component gates and, when all pass, write release.json and mark the version released.`, followed by a blank line:

```js
// Under the evidence rules (spec §2.1 and §2.2): no dimension cites a reconstruction, and the stated shapeTier is the
// lowest tier among the dimension sources. entries: the resolved library sources by lib: ID; a source that did not
// resolve is already a sources issue.
export function dimensionSourceIssues(component, entries) {
  const cited = Object.entries(component.dimensions ?? {}).map(([name, d]) => ({name, id: d?.sourceId, entry: entries.get(d?.sourceId)}));
  if (cited.some(c => !c.entry)) return [];
  const reconstruction = cited.flatMap(c => reconstructionIssues([c.id], [{id: c.id, kind: c.entry.kind}], 'dimension ' + c.name));
  if (reconstruction.length) return reconstruction;
  const {tier, issues} = derivedShapeTier(cited.map(c => c.entry.kind));
  if (issues.length) return issues;
  return tier === component.shapeTier ? [] : ['shapeTier ' + component.shapeTier + ' differs from ' + tier + ', the lowest tier its dimension sources give; state shapeTier ' + tier];
}
```

4. In `releaseComponent`, replace

```js
  const gates = [gate('schema', schema), gate('golden', golden.issues), gate('renders', renders.issues), gate('judgments', await judgmentIssues(loaded, renders.files)), gate('sources', sources.issues)];
```

with

```js
  const sourceIssues = [...sources.issues];
  if (evidence) {
    sourceIssues.push(...dimensionSourceIssues(loaded.component, sources.entries));
  } else {
    // §2.1 and §2.2 also apply to M1 (non-evidence-rules) releases: a reconstruction source is refused, and a source
    // whose kind gives a tier must not be stated above that tier in the dimension.
    for (const [name, d] of Object.entries(loaded.component.dimensions ?? {})) {
      if (typeof d?.source !== 'string') continue;
      const entry = sources.entries.get(d.source);
      if (!entry) continue;
      const rec = reconstructionIssues([d.source], [{id: d.source, kind: entry.kind}], 'dimension ' + name);
      if (rec.length) { sourceIssues.push(...rec); continue; }
      const kindTier = DIMENSION_SOURCE_TIERS[entry.kind];
      if (kindTier && d.tier && tierIndex(kindTier) < tierIndex(d.tier)) sourceIssues.push('dimension ' + name + ' states ' + d.tier + ', above the ' + kindTier + ' that ' + d.source + ', a ' + entry.kind + ', gives');
    }
  }
  const gates = [gate('schema', schema), gate('golden', golden.issues), gate('renders', renders.issues), gate('judgments', await judgmentIssues(loaded, renders.files)), gate('sources', sourceIssues)];
```

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: `47 store and library tests passed; all components and sources are synthetic.`; exit code 0.

- [ ] **Step 5: Write the failing `photo_measure` test**

In `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`, change `assert.equal(toolDefinitions.length,30);` to `assert.equal(toolDefinitions.length,31);`, and add immediately before the final `console.log` line:

```js
await test('photo_measure measures one distance on a registered photo once, and a component cites it through library_source_import', async ({job}) => {
  await writeFile(path.join(job, 'manual.txt'), 'SYNTHETIC board drawing for software tests');
  await executeTool('source_attach', {job, id: 'manual', kind: 'manufacturer_manual', file: 'manual.txt', locator: 'SYNTHETIC board drawing'});
  await registerFixturePhoto(job);
  // The long side of the drawn JHDR1 housing, 26 px at 0.5 mm per px.
  const measure = extra => executeTool('photo_measure', {job, registrationId: 'top-board', aPx: [45, 27], bPx: [45, 53], name: 'jhdr1-housing-length', note: 'SYNTHETIC JHDR1 housing length between its short ends', ...FIXTURE_AUTHOR, ...extra});
  const record = await measure({});
  assert.deepEqual([record.file, record.aMm, record.bMm, record.distanceMm, record.mmPerPx, record.uncertaintyMm, record.target, record.sourceId], ['measurements/dimensions/jhdr1-housing-length.json', [17.5, 8.5], [17.5, 21.5], 13, 0.5, 0.7071, 'top', 'top']);
  assert.equal(record.registrationSha256, hash(await readFile(path.join(job, 'registrations/top-board.json'))));
  assert.deepEqual(record.author, {type: 'agent', id: 'synthetic-author', session: 'synthetic-author-1', role: 'author'});
  const {file, ...written} = record;
  assert.deepEqual(JSON.parse(await readFile(path.join(job, file), 'utf8')), written);
  await assert.rejects(measure({}), /measurements\/dimensions\/jhdr1-housing-length\.json already exists; a measurement never changes, so measure again under a new name/);
  await assert.rejects(measure({name: 'JHDR1 length'}), /name must be lowercase letters, digits and dashes/);
  await assert.rejects(measure({name: 'same-point', bPx: [45, 27]}), /aPx and bPx are the same point; mark the two ends of the distance/);
  await assert.rejects(measure({name: 'outside', bPx: [45, 400]}), /bPx \[45, 400\] lies outside the 260 x 220 px photo/);
  await assert.rejects(measure({name: 'unregistered', registrationId: 'elsewhere'}), /Registration elsewhere is not in registrations\//);
  await assert.rejects(measure({name: 'observed', author: FIXTURE_OBSERVER.observer}), /The author shares id synthetic-observer with the observer stamp in review\/observations\.json/);
  // A component dimension cites the record as a library source of kind physical_measurement.
  const roots = resolveRoots(await createLibrary());
  const entry = await executeTool('library_source_import', {id: 'synthetic-jhdr1-housing-length', kind: 'physical_measurement', title: 'SYNTHETIC JHDR1 housing length measured on top-board', locator: 'distanceMm', license: 'redistributable', path: path.join(job, file)}, {roots});
  assert.deepEqual([entry.id, entry.kind, entry.sha256], ['lib:synthetic-jhdr1-housing-length', 'physical_measurement', hash(await readFile(path.join(job, file)))]);
});
```

The fixture's registration maps board mm (x, z) to photo px (2x + 10, 2z + 10) and fits its points exactly, so its RMS is 0. The uncertainty is then 0.5 × √(1² + 0²) × √2 = 0.7071 mm.

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: no `PASS` lines; `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` with `30 !== 31`; exit code 1.

- [ ] **Step 6: Write `photo_measure`**

In `skills/pc-part-reconstruction/scripts/placements.mjs`, insert directly before `// The long axis of a built instance in its own frame, 'x' or 'z', whichever its vertices extend further along.`, followed by a blank line:

```js
// Photo measurement (spec §7.3): one distance between two points of a registered photo, each read off a photo_crop
// crop. Each end carries the marking uncertainty combined with the registration RMS, so the distance carries √2 times
// that. A component cites the record after library_source_import as kind physical_measurement, at T1.
export const DIMENSIONS_DIR = 'measurements/dimensions';
const MEASUREMENT_NAME = /^[a-z0-9][a-z0-9-]*$/;

// photo_measure: write measurements/dimensions/<name>.json once; a measurement never changes.
export async function photoMeasure(root, {registrationId, aPx, bPx, name, note, author, session}) {
  if (typeof name !== 'string' || !MEASUREMENT_NAME.test(name)) throw Error('name must be lowercase letters, digits and dashes, such as sata-housing-length');
  if (typeof note !== 'string' || !note.trim()) throw Error('note must say what was measured');
  const stamp = stampOf({agent: author, session}, 'author');
  const stampProblems = stampIssues(stamp, 'author');
  if (stampProblems.length) throw Error(stampProblems.join('; '));
  const state = await json(await confined(root, 'workflow.json'));
  const {registration, sha256} = await readRegistration(root, registrationId, state);
  const {width, height} = registration.image;
  for (const [label, [x, y]] of [['aPx', aPx], ['bPx', bPx]]) if (!(x >= 0 && y >= 0 && x <= width && y <= height)) throw Error(label + ' [' + x + ', ' + y + '] lies outside the ' + width + ' x ' + height + ' px photo');
  if (aPx[0] === bPx[0] && aPx[1] === bPx[1]) throw Error('aPx and bPx are the same point; mark the two ends of the distance');
  const toMm = invertHomography(registration.homography);
  const [aMm, bMm] = [aPx, bPx].map(p => projectPoint(toMm, p));
  const scale = mmPerPx(registration.homography, [(aMm[0] + bMm[0]) / 2, (aMm[1] + bMm[1]) / 2]);
  const rmsPx = registration.crossCheck?.rmsPx ?? 0;
  const file = DIMENSIONS_DIR + '/' + name + '.json';
  await mkdir(await confined(root, DIMENSIONS_DIR, false), {recursive: true});
  return withFileLock(await confined(root, 'measurements/dimensions.lock', false), 'The dimension measurements of ' + root + ' are locked; retry', async () => {
    const independence = independenceIssues(stamp, await jobStamps(root));
    if (independence.length) throw Error(independence.join('; '));
    const present = await confined(root, file).then(() => true, e => (e.code === 'ENOENT' ? false : Promise.reject(e)));
    if (present) throw Error(file + ' already exists; a measurement never changes, so measure again under a new name');
    const record = {
      name, registrationId, registrationSha256: sha256, sourceId: registration.sourceId, sourceSha256: registration.sourceSha256, target: registration.target,
      aPx, bPx, aMm: aMm.map(v => round(v)), bMm: bMm.map(v => round(v)), distanceMm: round(Math.hypot(bMm[0] - aMm[0], bMm[1] - aMm[1])),
      uncertaintyMm: round(scale * Math.hypot(MARKING_UNCERTAINTY_PX, rmsPx) * Math.SQRT2), mmPerPx: round(scale, 6), note,
      method: 'Two ends marked on ' + registration.sourceId + ' and mapped to board mm through registration ' + registrationId + '; the uncertainty is √2 times ' + MARKING_UNCERTAINTY_PX + ' px of marking combined with the registration RMS of ' + rmsPx + ' px, at the mm per px of the midpoint',
      author: stamp
    };
    await save(await confined(root, file, false), record);
    return {file, ...record};
  });
}
```

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`:

1. Change `import {placementMeasure} from './placements.mjs';` to `import {photoMeasure,placementMeasure} from './placements.mjs';`.
2. After the `placement_measure` definition, add:

```js
 ['photo_measure','Measure one distance between two points of a registered photo, read off a photo_crop crop, and write it once to measurements/dimensions/<name>.json with its uncertainty and method; a component dimension cites it after library_source_import as kind physical_measurement, at T1; called by the author',{job,registrationId:str('Accepted photo_register registration'),aPx:numbers('First end [x, y] in full-image px',2,2),bPx:numbers('Second end [x, y] in full-image px',2,2),name:str('Measurement name: lowercase letters, digits and dashes, such as sata-housing-length'),note:str('What was measured, between which edges'),author:str('Author agent ID'),session:str('Measurement session ID')},['job','registrationId','aPx','bPx','name','note','author','session']],
```

3. After ` if(name==='placement_measure')return placementMeasure(root,args);`, add ` if(name==='photo_measure')return photoMeasure(root,args);`.

In `skills/pc-part-reconstruction/references/agent-loop.md`, add after the `part_render with mode overlay` bullet:

```markdown
- photo_measure maps two points read off a photo_crop crop through an accepted registration and writes their distance once to measurements/dimensions/<name>.json, with the uncertainty, √2 × mm-per-px × √(1² + RMS²), the method and the author stamp. A measurement never changes; measure again under a new name. A component dimension cites it after library_source_import of that file as kind physical_measurement, which gives T1.
- A component version from 2.0.0 follows the evidence rules: component.json dimensions holds every length as {valueMm, raw: {value, unit, locator}, sourceId}, checked against its raw reading; mating.mjs receives them as dims after params and may write no number other than 0, 1, 2 and 0.5 outside comments and strings; variantObserved {sourceId, locator, description} says which variant the photo shows; parameters carry millimetres, counts or dimension names, never photo pixels; the outline from expected() is centred on the frame origin in the board plane, and at mid-height for a part inserted from the side; and component_release refuses a dimension citing a reconstruction and a shapeTier other than the lowest tier of the dimension sources (T2 for a drawing, CAD or standard, T1 for a photo measurement).
```

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `78 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.`; exit code 0.

- [ ] **Step 7: Write the failing hook test**

In `.claude/hooks/check-protect-evidence.mjs`, add immediately before the final `console.log` line:

```js
test('A tiered job\'s measurements/dimensions/*.json are written only by photo_measure, and never change',()=>{
 const target=path.join(tieredJob,'measurements','dimensions','sata-housing-length.json');
 assert.match(decide({tool_name:'Write',tool_input:{file_path:target,content:'{}'}}).reason,/written only by photo_measure, and never changes/);
 assert.equal(inRepo('Edit',{file_path:'jobs/motherboard/synthetic-tiered/measurements/dimensions/sata-housing-length.json',old_string:'a',new_string:'b'}),true);
 assert.match(decide({tool_name:'Bash',tool_input:{command:'echo {} > jobs/motherboard/synthetic-tiered/measurements/dimensions/sata-housing-length.json'},cwd:repo}).reason,/Use photo_measure instead/);
 assert.equal(bashInRepo('cat jobs/motherboard/synthetic-tiered/measurements/dimensions/sata-housing-length.json'),false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(tieredJob,'measurements','dimensions','notes.md'),content:'x'}}).block,false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(legacyJob,'measurements','dimensions','sata-housing-length.json'),content:'{}'}}).block,false);
});
```

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: 43 `PASS` lines, then `AssertionError [ERR_ASSERTION]: The "string" argument must be of type string. Received type undefined (undefined)`; exit code 1.

- [ ] **Step 8: Protect the dimension measurements in tiered jobs**

In `.claude/hooks/protect-evidence.mjs`:

1. In the comment above `const tieredToolFiles=[`, replace

```js
// writes review.json, part_render review/renders.json, photo_observe review/observations.json, photo_register
// registrations/<id>.json and placement_measure measurements/placements.json. The job is tiered when the
```

with

```js
// writes review.json, part_render review/renders.json, photo_observe review/observations.json, photo_register
// registrations/<id>.json, placement_measure measurements/placements.json and photo_measure
// measurements/dimensions/<name>.json. The job is tiered when the
```

2. After the `placement_measure` row of `tieredToolFiles`, add:

```js
 [/^measurements\/dimensions\/[^/]+\.json$/i,'photo_measure','A dimension measurement in a tiered job is written only by photo_measure, and never changes. Measure again under a new name with photo_measure, or ask the user to change it by hand.'],
```

`tieredVerdictTool` already matches paths up to three parts deep, and `shellWritesVerdicts` already looks at commands naming `measurements`.

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: `44 evidence-protection hook tests passed`; exit code 0.

- [ ] **Step 9: Run every check**

Run the nine checks from Global Constraints.
Expected: 78, 27, 24, 44, 47, 21, 19, 65, 10, which is 335 in all.

- [ ] **Step 10: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/library.mjs skills/pc-part-reconstruction/scripts/placements.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/test-library-fixture.mjs skills/pc-part-reconstruction/scripts/check-library.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs skills/pc-part-reconstruction/references/agent-loop.md .claude/hooks/protect-evidence.mjs .claude/hooks/check-protect-evidence.mjs
git commit -m "feat: components from 2.0.0 take every length from a sourced dimension table, with the literal lint, the derived shape tier and a centred origin, and photo_measure records photo distances"
```

### Task 9: `library_source_import` with a URL

This task covers spec §7.4 and deviation 9.

**What changes.** When `path` is absent and `url` is given, `library_source_import` fetches the URL itself:
- **HTTPS only, on every hop.** A URL that is not HTTPS is refused before any request. Redirects are followed by hand (`redirect: 'manual'`), at most five:
  - a hop to a URL that is not HTTPS is refused before it is requested: `'url <url> redirected to <target>, which is not HTTPS'`;
  - a redirect without a `Location`, or a sixth redirect, is refused: `'url <url> redirects too often or without a Location; give the final HTTPS URL'`;
  - an opaque redirect, which a browser-style fetch returns instead of the headers, is refused: `'url <url> redirected without a readable Location; give the final HTTPS URL'`.

  `workflow.mjs`'s `source_fetch` keeps its own fetch. Merging the two is left for the final review.
- **The 100 MiB cap of `source_fetch`.** The body is read as a stream and refused with `'Source exceeds 100 MiB limit'` as soon as it passes `MAX_SOURCE_BYTES`, so a larger body is never held in full. An empty body is refused with `'Empty source'`.
- **The expected hash.** Given `sha256`, the tool refuses other bytes with `'Fetched bytes hash <h>, not the expected <sha256>'`.
- **The license defaults to `restricted`**, for a URL and for a local file alike (deviation 9).
- **The URL is recorded** in the index entry, as it was for a local file.
- **The bytes are data.** They go into the store and are never run, like every other import.

With a `path`, the tool reads the local file as before, and a given `url` is only recorded as the original source. With neither, it refuses with `'Give path, a local file to import, or url, an HTTPS URL to fetch'`.

**No test opens a connection.** `executeTool(name, input, {fetch})` passes a stand-in for the global `fetch` through to `importLibrarySource` as `fetchImpl`, in the same way that `context.roots` replaces the repository directories. The CLI passes no context, so it always uses the network.

**Effect on the ASUS job and the library:** none. No library source changes, and the earlier path imports gave a license.

**Files:**
- Modify:
  - `skills/pc-part-reconstruction/scripts/sources.mjs`: `fetchBytes` and `importLibrarySource`.
  - `skills/pc-part-reconstruction/scripts/agent-tools.mjs`: the `library_source_import` definition and the `context.fetch` pass-through.
  - `skills/pc-part-reconstruction/references/agent-loop.md`: the `library_source_import` sentence.
- Test: `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`

**Interfaces:**
- Consumes, in `sources.mjs`: `MAX_SOURCE_BYTES`, `LICENSES`, `importBytes`, `licenseLoosen`, `hash` and `openStore`; and `createLibrary` from `test-library-fixture.mjs`.
- Produces, in `sources.mjs`: `importLibrarySource({libraryRoot, storeRoot, repoRoot, fetchImpl}, {id, kind, title, locator, license?, path?, url?, sha256?})` → `{id: 'lib:<id>', kind, title, locator, license, sha256, bytes, url?, importedAt}`. `fetchImpl` defaults to the global `fetch`.
- Produces, in `agent-tools.mjs`:
  - the tool `library_source_import {id, kind, title, locator, license?, path?, sha256?, url?}`, which requires `id`, `kind`, `title` and `locator`;
  - `executeTool(name, input, {roots, fetch})`, where `fetch` replaces the global `fetch` for `library_source_import`.

- [ ] **Step 1: Write the failing test**

In `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`, add immediately before the final `console.log` line:

```js
await test('library_source_import fetches an HTTPS URL when no path is given, within the 100 MiB cap, and the license defaults to restricted', async () => {
  const roots = await createLibrary();
  const bytes = Buffer.from('%PDF SYNTHETIC drawing fetched for software tests; not real hardware');
  const requested = [];
  // A stand-in for the network: no test opens a connection.
  const serve = body => async url => {
    requested.push(String(url));
    return new Response(body, {status: 200});
  };
  const input = {id: 'synthetic-fetched-drawing', kind: 'manufacturer_drawing', title: 'SYNTHETIC fetched drawing', locator: 'SYNTHETIC sheet 1', url: 'https://example.invalid/drawing.pdf'};
  const entry = await executeTool('library_source_import', input, {roots, fetch: serve(bytes)});
  assert.deepEqual([entry.id, entry.license, entry.sha256, entry.bytes, entry.url], ['lib:synthetic-fetched-drawing', 'restricted', hash(bytes), bytes.length, 'https://example.invalid/drawing.pdf']);
  assert.deepEqual(requested, ['https://example.invalid/drawing.pdf']);
  assert.deepEqual(await openStore(roots.storeRoot).get(hash(bytes)), bytes);
  // A redirect to another HTTPS URL is followed, and the entry records the URL that was given.
  const bytes2 = Buffer.from('%PDF SYNTHETIC drawing behind a redirect, for software tests; not real hardware');
  const hops = [];
  const redirecting = async url => {
    hops.push(String(url));
    if (String(url) === 'https://example.invalid/drawing.pdf') return new Response(null, {status: 302, headers: {location: 'https://example.invalid/final.pdf'}});
    return new Response(bytes2, {status: 200});
  };
  const moved = await executeTool('library_source_import', {...input, id: 'synthetic-redirected-drawing'}, {roots, fetch: redirecting});
  assert.deepEqual([moved.sha256, moved.url], [hash(bytes2), 'https://example.invalid/drawing.pdf']);
  assert.deepEqual(hops, ['https://example.invalid/drawing.pdf', 'https://example.invalid/final.pdf']);
  const fetchFrom = (extra, fetch = serve(bytes)) => executeTool('library_source_import', {...input, id: 'synthetic-refused', ...extra}, {roots, fetch});
  await assert.rejects(fetchFrom({url: 'http://example.invalid/drawing.pdf'}), /url http:\/\/example\.invalid\/drawing\.pdf is not HTTPS; library_source_import fetches only HTTPS URLs/);
  await assert.rejects(fetchFrom({url: 'drawing.pdf'}), /url must be an absolute HTTPS URL: drawing\.pdf/);
  await assert.rejects(fetchFrom({}, async () => new Response('SYNTHETIC not found', {status: 404})), /Download HTTP 404 for https:\/\/example\.invalid\/drawing\.pdf/);
  await assert.rejects(fetchFrom({}, async () => new Response(null, {status: 302, headers: {location: 'http://example.invalid/drawing.pdf'}})), /redirected to http:\/\/example\.invalid\/drawing\.pdf, which is not HTTPS/);
  // An endless body stops at the cap; the same 8 MiB chunk is sent again and again.
  const chunk = new Uint8Array(8 * 1024 * 1024);
  await assert.rejects(fetchFrom({}, async () => new Response(new ReadableStream({pull: controller => controller.enqueue(chunk)}), {status: 200})), /Source exceeds 100 MiB limit/);
  await assert.rejects(fetchFrom({}, async () => new Response(new Uint8Array(0), {status: 200})), /Empty source/);
  await assert.rejects(fetchFrom({sha256: '0'.repeat(64)}), new RegExp('Fetched bytes hash ' + hash(bytes) + ', not the expected 0{64}'));
  await assert.rejects(executeTool('library_source_import', {id: 'synthetic-nothing', kind: 'manufacturer_drawing', title: 'SYNTHETIC', locator: 'SYNTHETIC'}, {roots}), /Give path, a local file to import, or url, an HTTPS URL to fetch/);
  // A refused import adds nothing.
  const index = JSON.parse(await readFile(path.join(roots.libraryRoot, 'sources', 'index.json'), 'utf8'));
  assert.deepEqual(index.sources.map(s => s.id), ['synthetic-header-drawing', 'synthetic-fetched-drawing', 'synthetic-redirected-drawing']);
});
```

How the expected values arise:
- The first two imports succeed: one direct, and one behind a 302 to `https://example.invalid/final.pdf`, which records the URL it was given. The refused imports use the ID `synthetic-refused`, and the index ends with the fixture's `synthetic-header-drawing`, then `synthetic-fetched-drawing` and `synthetic-redirected-drawing`.
- `example.invalid` is a reserved name that never resolves, and the stand-in `fetch` never calls it.
- The endless body sends the same 8 MiB chunk again and again. The 13th chunk takes it to 104 MiB, past the 100 MiB cap.

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: 78 `PASS` lines, the last `PASS photo_measure measures one distance on a registered photo once, and a component cites it through library_source_import`, then `Error: Missing required argument: license`; exit code 1.

- [ ] **Step 2: Fetch the URL when no path is given**

In `skills/pc-part-reconstruction/scripts/sources.mjs`:

1. Insert directly before `// A job source ID: letters, digits, underscores and dashes, starting with a letter or digit.`:

```js
// Bytes of an HTTPS URL to import (spec §7.4): HTTPS only, at most MAX_SOURCE_BYTES, read as a stream so a larger
// body is never held, and checked against the expected hash when one is given. Redirects are followed by hand, at
// most five, so that every hop is checked for HTTPS before it is requested. The bytes are data: they go into the store
// and are never run. fetchImpl replaces the global fetch for tests.
async function fetchBytes(input, fetchImpl = fetch) {
  let url;
  try {
    url = new URL(input.url);
  } catch {
    throw Error('url must be an absolute HTTPS URL: ' + input.url);
  }
  if (url.protocol !== 'https:') throw Error('url ' + input.url + ' is not HTTPS; library_source_import fetches only HTTPS URLs');
  let response;
  for (let hop = 0; ; hop++) {
    response = await fetchImpl(url, {signal: AbortSignal.timeout(45000), redirect: 'manual'});
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const next = response.headers.get('location');
    if (!next || hop >= 5) throw Error('url ' + input.url + ' redirects too often or without a Location; give the final HTTPS URL');
    const target = new URL(next, url);
    if (target.protocol !== 'https:') throw Error('url ' + input.url + ' redirected to ' + target.href + ', which is not HTTPS');
    url = target;
  }
  if (response.type === 'opaqueredirect') throw Error('url ' + input.url + ' redirected without a readable Location; give the final HTTPS URL');
  if (!response.ok) throw Error('Download HTTP ' + response.status + ' for ' + input.url);
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body ?? []) {
    total += chunk.length;
    if (total > MAX_SOURCE_BYTES) throw Error('Source exceeds 100 MiB limit');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (!bytes.length) throw Error('Empty source');
  const sha256 = hash(bytes);
  if (input.sha256 !== undefined && input.sha256 !== sha256) throw Error('Fetched bytes hash ' + sha256 + ', not the expected ' + input.sha256);
  return {bytes, sha256};
}

```

2. Replace `importLibrarySource`, from its comment `// Copy a local file into the store and add it to library/sources/index.json under a new, permanent ID.` through the closing `}` of the function, with:

```js
// Copy a local file into the store, or fetch an HTTPS URL when no path is given (spec §7.4), and add it to
// library/sources/index.json under a new, permanent ID. A missing license counts as restricted. fetchImpl replaces
// the global fetch for tests. There is no library writer lock: run one library import at a time.
export async function importLibrarySource({libraryRoot, storeRoot, repoRoot, fetchImpl}, input) {
  if (typeof input.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(input.id)) throw Error('Library source id must be lowercase letters, digits and dashes, without the lib: prefix');
  const license = input.license ?? 'restricted';
  if (!LICENSES.includes(license)) throw Error('license must be restricted or redistributable');
  if (input.path === undefined && input.url === undefined) throw Error('Give path, a local file to import, or url, an HTTPS URL to fetch');
  const indexFile = path.join(libraryRoot, 'sources', 'index.json');
  let index = {sources: []};
  try {
    index = await json(indexFile);
  } catch (e) {
    if (e.code !== 'ENOENT') throw Error('library/sources/index.json is unreadable: ' + e.message);
  }
  if (index.sources.some(s => s.id === input.id)) throw Error('Library source lib:' + input.id + ' already exists; library sources are permanent; use a new ID for new content');
  const {bytes, sha256} = input.path !== undefined ? await importBytes(input, repoRoot) : await fetchBytes(input, fetchImpl);
  const existingBySha = (index.sources ?? []).find(s => s.sha256 === sha256);
  if (existingBySha) licenseLoosen('lib:' + existingBySha.id, existingBySha.license, license);
  await openStore(storeRoot).put(bytes);
  const entry = {
    id: input.id, kind: input.kind, title: input.title, locator: input.locator, license, sha256, bytes: bytes.length,
    ...(input.url ? {url: input.url} : {}), importedAt: new Date().toISOString()
  };
  index.sources.push(entry);
  await mkdir(path.dirname(indexFile), {recursive: true});
  await save(indexFile, index);
  return {...entry, id: 'lib:' + input.id};
}
```

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`:

1. Replace the `library_source_import` definition, the last entry of the tool list, with:

```js
 ['library_source_import','Copy a local file, or fetch an HTTPS URL when path is absent, into the store and add it to library/sources/index.json as a new, permanent library source; the license defaults to restricted',{id:str('Library source ID without the lib: prefix'),kind:str('Source category'),title:str('Document title'),locator:str('Edition, page or figure'),license:str('restricted|redistributable; default restricted'),path:localPath,sha256:str('Expected sha256 of the bytes'),url:str('HTTPS URL: fetched, up to 100 MiB, when path is absent; else recorded as the original source')},['id','kind','title','locator']]
```

2. In `libraryTools`, replace `  library_source_import: (input, roots) => importLibrarySource(roots, input)` with:

```js
  library_source_import: (input, roots, context) => importLibrarySource({...roots, fetchImpl: context.fetch}, input)
```

3. Replace the comment above `export async function executeTool(name,input,context={}){`:

```js
// context.roots replaces the repository's library, store, jobs and generators directories. Only in-process
// callers (tests and the demo script) pass it; the CLI always uses the repository directories.
```

with

```js
// context.roots replaces the repository's library, store, jobs and generators directories, and context.fetch the
// global fetch for library_source_import's URL imports. Only in-process callers (tests and the demo script) pass
// them; the CLI always uses the repository directories and the network.
```

4. Replace ` if(libraryTools[name])return libraryTools[name](input,roots);` with:

```js
 if(libraryTools[name])return libraryTools[name](input,roots,context);
```

In `skills/pc-part-reconstruction/references/agent-loop.md`, replace `library_source_import adds a permanent library source to library/sources/index.json in the same way.` with:

```markdown
library_source_import adds a permanent library source to library/sources/index.json in the same way; given url and no path, it fetches the HTTPS URL itself, refusing plain HTTP, a redirect away from HTTPS and more than 100 MiB, and records the URL.
```

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `79 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.`; exit code 0.

- [ ] **Step 3: Run every check**

Run the nine checks from Global Constraints.
Expected: 79, 27, 24, 44, 47, 21, 19, 65, 10, which is 336 in all.

- [ ] **Step 4: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/sources.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs skills/pc-part-reconstruction/references/agent-loop.md
git commit -m "feat: library_source_import fetches an HTTPS URL when no path is given, within the 100 MiB cap, and the license defaults to restricted"
```

### Task 10: The structured `housingProfile`

This task covers spec §7.6 and deviation 10.

**What the reviewer records.** From 2.0.0, a `component_review` verdict on `housingProfile` carries `features: [{name, seenIn, modelledAs}]`, with one entry for every housing feature the reviewer sees in the drawing or the photo, such as a key, a latch or a friction ramp:
- `seenIn` lists the `lib:` sources the feature was seen in. They must resolve, like `sourceIds`.
- `modelledAs` names the node of the golden GLB that models the feature, or is `null` when nothing does.

**What the tool refuses** (spec §7.6), before it writes anything:
- a 2.0.0 `housingProfile` verdict without features: `'housingProfile needs features [{name, seenIn, modelledAs}], one for every housing feature seen in the drawing or the photo'`;
- a malformed feature: `'housingProfile feature <n> needs name, seenIn [lib: source IDs] and modelledAs, a golden GLB node name or null'`, with n counted from 1;
- a feature listed twice: `'housingProfile feature <name> is listed twice'`;
- a `pass` with an unmodelled feature: `'housingProfile cannot pass: <name> is not modelled (modelledAs null); record fail, or model it and run component_render again'`;
- whatever the status, a node that the golden GLB lacks: `'housingProfile feature <name> names node <node>, which the golden GLB of <params> does not contain'`. The tool builds and exports every golden combination as the golden test does, and reads the node names back with `readGeometry`.
- features on another judgment: `'features belong to a housingProfile verdict only'`.

A `fail` may list unmodelled features, which is how the reviewer records what the model lacks. The verdict stores the features as given.

**Effect on the released components and the ASUS job:** none. The rule applies when a verdict is recorded, and every 1.0.0 component is released.

**Files:**
- Modify:
  - `skills/pc-part-reconstruction/scripts/library.mjs`: `goldenNodeNames`, `housingFeatureIssues` and `recordComponentVerdict`.
  - `skills/pc-part-reconstruction/scripts/agent-tools.mjs`: the `component_review` definition.
  - `skills/pc-part-reconstruction/references/agent-loop.md`: a `housingProfile` bullet.
- Test: `skills/pc-part-reconstruction/scripts/check-library.mjs`

**Interfaces:**
- Consumes:
  - `evidenceRulesApply` (Task 1);
  - `paramCombos`, `exportGlb`, `readGeometry` and `librarySources` in `library.mjs`;
  - `EVIDENCE_COMPONENTS['ruled-header@2.0.0']` (Task 8), whose golden GLB has the nodes `ruled-header`, `housing` and `pin1` to `pin4`.
- Produces, in `library.mjs`:
  - `recordComponentVerdict(roots, {component, judgment, status, reason, reviewer, session, renderFiles?, sourceIds?, features?})` → `{component, judgment, verdict, replacedStaleReview, pending}`, where a structured verdict has `features: [{name, seenIn, modelledAs}]`;
  - `goldenNodeNames(loaded)` → `[{params, names: Set<string>}]` and `housingFeatureIssues(features, status, combos)` → `string[]`, both internal.
- Produces, in `agent-tools.mjs`: `component_review` gains `features`, an array of objects.

- [ ] **Step 1: Write the failing test**

In `skills/pc-part-reconstruction/scripts/check-library.mjs`, add immediately before the final `console.log` line:

```js
await test('A housingProfile verdict on a 2.0.0 component lists every housing feature, where it was seen and the golden node that models it, and cannot pass with a feature unmodelled', async () => {
  const roots = await createLibrary();
  const ref = 'ruled-header@2.0.0';
  await writeComponent(roots.libraryRoot, ref, structuredClone(EVIDENCE_COMPONENTS[ref]));
  await renderGolden(roots, ref);
  const reviewer = {reviewer: 'synthetic-reviewer', session: 'synthetic-session-housing'};
  const review = (status, features, judgment = 'housingProfile') => recordComponentVerdict(roots, {component: ref, judgment, status, reason: 'SYNTHETIC housing compared with the drawing', ...reviewer, ...(features ? {features} : {})});
  const body = {name: 'SYNTHETIC housing body', seenIn: ['lib:synthetic-header-drawing'], modelledAs: 'housing'};
  const latch = {name: 'SYNTHETIC latch at each end', seenIn: ['lib:synthetic-header-drawing'], modelledAs: null};
  await assert.rejects(review('pass'), {message: 'housingProfile needs features [{name, seenIn, modelledAs}], one for every housing feature seen in the drawing or the photo'});
  await assert.rejects(review('pass', [body, latch]), {message: 'housingProfile cannot pass: SYNTHETIC latch at each end is not modelled (modelledAs null); record fail, or model it and run component_render again'});
  await assert.rejects(review('fail', [body, {...latch, modelledAs: 'latch'}]), {message: 'housingProfile feature SYNTHETIC latch at each end names node latch, which the golden GLB of {"cols":4} does not contain'});
  await assert.rejects(review('fail', [{...body, seenIn: ['synthetic-header-drawing']}]), {message: 'housingProfile feature 1 needs name, seenIn [lib: source IDs] and modelledAs, a golden GLB node name or null'});
  await assert.rejects(review('fail', [body, body]), {message: 'housingProfile feature SYNTHETIC housing body is listed twice'});
  await assert.rejects(review('fail', [{...body, seenIn: ['lib:synthetic-missing']}]), /Library source lib:synthetic-missing is not in library\/sources\/index\.json/);
  await assert.rejects(review('pass', [body], 'matingFace'), {message: 'features belong to a housingProfile verdict only'});
  // A refused verdict writes nothing.
  await assert.rejects(readFile(path.join(componentDir(roots.libraryRoot, ref), 'review.json')), /ENOENT/);
  // The unmodelled latch is recorded as a failure; a pass names a golden node for every feature.
  assert.deepEqual((await review('fail', [body, latch])).verdict.features, [body, latch]);
  const pin = {name: 'SYNTHETIC first pin', seenIn: ['lib:synthetic-header-drawing'], modelledAs: 'pin1'};
  assert.deepEqual((await review('pass', [body, pin])).verdict.features, [body, pin]);
  const saved = await readJson(path.join(componentDir(roots.libraryRoot, ref), 'review.json'));
  assert.deepEqual(saved.judgments.housingProfile.map(v => v.status), ['fail', 'pass']);
  // The rule starts at 2.0.0: a verdict on the synthetic 1.0.0 header may leave the features out.
  await renderGolden(roots, 'pin-header@1.0.0');
  const earlier = await recordComponentVerdict(roots, {component: 'pin-header@1.0.0', judgment: 'housingProfile', status: 'pass', reason: 'SYNTHETIC', ...reviewer});
  assert.equal(earlier.verdict.features, undefined);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: 47 `PASS` lines, the last `PASS The outline of a 2.0.0 component is centred on its frame origin in the board plane, and at mid-height when inserted from the side`, then `AssertionError [ERR_ASSERTION]: Missing expected rejection.`; exit code 1. The current tool records the first verdict, which has no features.

- [ ] **Step 2: Record and check the features in `component_review`**

In `skills/pc-part-reconstruction/scripts/library.mjs`:

1. Replace the comment above `export async function recordComponentVerdict({libraryRoot, storeRoot}, input) {`:

```js
// component_review: append one stamped agent verdict for one judgment to an unreleased version's review.json.
// The verdict cites current golden renders (all of them by default) and, optionally, the lib: sources the
// reviewer compared them with. A review made for other content is replaced: none of its verdicts describe the
// current component.json and mating.mjs. A separate reviewer agent records verdicts, never the component author.
```

with the two functions and the new comment:

```js
// The node names in the GLB of every golden combination, built and exported as the golden test builds them.
async function goldenNodeNames(loaded) {
  const combos = [];
  for (const params of paramCombos(loaded.component)) {
    const geometry = readGeometry(await exportGlb(loaded.mating.build(structuredClone(params)).object3d));
    combos.push({params, names: new Set(geometry.nodes.map(node => node.name).filter(name => name !== null))});
  }
  return combos;
}

// A structured housingProfile verdict (spec §7.6): features [{name, seenIn, modelledAs}], one for every housing
// feature the reviewer saw in the drawing or the photo. seenIn lists the lib: sources it was seen in, and modelledAs
// names the node of the golden GLB that models it, or is null when nothing does. A named node must be in the GLB of
// every golden combination, and a pass needs every feature modelled. combos: from goldenNodeNames.
function housingFeatureIssues(features, status, combos) {
  if (!Array.isArray(features) || !features.length) return ['housingProfile needs features [{name, seenIn, modelledAs}], one for every housing feature seen in the drawing or the photo'];
  const issues = [], names = new Set();
  features.forEach((feature, index) => {
    const named = typeof feature?.name === 'string' && feature.name.trim() !== '';
    const seen = Array.isArray(feature?.seenIn) && feature.seenIn.length > 0 && feature.seenIn.every(id => typeof id === 'string' && id.startsWith('lib:'));
    const modelled = feature?.modelledAs === null || (typeof feature?.modelledAs === 'string' && feature.modelledAs.trim() !== '');
    if (!named || !seen || !modelled) {
      issues.push('housingProfile feature ' + (index + 1) + ' needs name, seenIn [lib: source IDs] and modelledAs, a golden GLB node name or null');
      return;
    }
    if (names.has(feature.name)) issues.push('housingProfile feature ' + feature.name + ' is listed twice');
    names.add(feature.name);
    if (feature.modelledAs === null) {
      if (status === 'pass') issues.push('housingProfile cannot pass: ' + feature.name + ' is not modelled (modelledAs null); record fail, or model it and run component_render again');
      return;
    }
    for (const combo of combos) {
      if (!combo.names.has(feature.modelledAs)) issues.push('housingProfile feature ' + feature.name + ' names node ' + feature.modelledAs + ', which the golden GLB of ' + JSON.stringify(combo.params) + ' does not contain');
    }
  });
  return issues;
}

// component_review: append one stamped agent verdict for one judgment to an unreleased version's review.json.
// The verdict cites current golden renders (all of them by default) and, optionally, the lib: sources the
// reviewer compared them with; from 2.0.0 a housingProfile verdict also lists the housing features. A review made
// for other content is replaced: none of its verdicts describe the current component.json and mating.mjs. A
// separate reviewer agent records verdicts, never the component author.
```

2. In `recordComponentVerdict`, after `  if (refusedPass) throw Error(refusedPass);`, add:

```js
  if (input.features !== undefined && input.judgment !== 'housingProfile') throw Error('features belong to a housingProfile verdict only');
```

3. In `recordComponentVerdict`, replace

```js
  const sourceIds = input.sourceIds ?? [];
  const sources = await librarySources({libraryRoot, storeRoot}, sourceIds);
  if (sources.issues.length) throw Error(sources.issues.join('; '));
  const verdict = {
    status: input.status, reason: input.reason, reviewer: {type: 'agent', id: input.reviewer, session: input.session},
    renderFiles, ...(sourceIds.length ? {sourceIds} : {}), recordedAt: new Date().toISOString()
  };
```

with

```js
  // From 2.0.0 a housingProfile verdict lists the housing features; given for an earlier version, they are checked too.
  const structured = input.judgment === 'housingProfile' && (input.features !== undefined || evidenceRulesApply(loaded.component.version));
  if (structured) {
    const issues = housingFeatureIssues(input.features, input.status, await goldenNodeNames(loaded));
    if (issues.length) throw Error(issues.join('; '));
  }
  const features = structured ? input.features.map(({name, seenIn, modelledAs}) => ({name, seenIn, modelledAs})) : null;
  const sourceIds = input.sourceIds ?? [];
  const sources = await librarySources({libraryRoot, storeRoot}, [...new Set([...sourceIds, ...(features ?? []).flatMap(f => f.seenIn)])]);
  if (sources.issues.length) throw Error(sources.issues.join('; '));
  const verdict = {
    status: input.status, reason: input.reason, reviewer: {type: 'agent', id: input.reviewer, session: input.session},
    renderFiles, ...(sourceIds.length ? {sourceIds} : {}), ...(features ? {features} : {}), recordedAt: new Date().toISOString()
  };
```

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`, replace the `component_review` definition with:

```js
 ['component_review','Record one stamped agent verdict for one judgment of an unreleased library component version, citing its current golden renders; from 2.0.0 a housingProfile verdict lists every housing feature, where it was seen and the golden GLB node that models it, and cannot pass with a feature unmodelled; called by a separate reviewer agent, never the component author',{component,judgment:str(JUDGMENTS.join('|')),status:str('pass|fail|not_applicable'),reason:str('What the reviewer compared and what it saw'),reviewer:str('Reviewer agent ID'),session:str('Review session ID'),renderFiles:strings('Golden render files the verdict was made from; default every current golden render'),sourceIds:strings('lib: source IDs the renders were compared with'),features:objects('housingProfile only, required from 2.0.0: [{name, seenIn: [lib: source IDs], modelledAs: golden GLB node name or null}], one for every housing feature in the drawing or the photo')},['component','judgment','status','reason','reviewer','session']],
```

In `skills/pc-part-reconstruction/references/agent-loop.md`, add after the bullet that starts `- A component version from 2.0.0 follows the evidence rules:`:

```markdown
- From 2.0.0, a component_review verdict on housingProfile carries features [{name, seenIn, modelledAs}]: one entry for every housing feature the reviewer sees in the drawing or the photo, such as a key, a latch or a friction ramp, with the lib: sources it was seen in and the golden GLB node that models it, or null when nothing does. A pass is refused while a feature is null or names a node missing from the golden GLB of any golden combination; record fail, or model the feature and run component_render again. component_release reads these verdicts and does not check the features again.
```

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: `48 store and library tests passed; all components and sources are synthetic.`; exit code 0.

- [ ] **Step 3: Run every check**

Run the nine checks from Global Constraints.
Expected: 79, 27, 24, 44, 48, 21, 19, 65, 10, which is 337 in all.

- [ ] **Step 4: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/library.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/check-library.mjs skills/pc-part-reconstruction/references/agent-loop.md
git commit -m "feat: component_review records a structured housingProfile from 2.0.0, every housing feature with where it was seen and its golden node, and refuses a pass with a feature unmodelled"
```

### Task 11: Escapes, the review rubric and one part per verdict

This task covers spec §8, decision D7 and deviations 3 and 12.

**The review rubric (§8.3).** `references/review-rubric.json` holds nine items `{id, target, feature, appliesWhen, question}`:
- for instance verdicts:
  - `R-TYPE-1` (type);
  - `R-POS-1` (position);
  - `R-ORIENT-1` and `R-ORIENT-2` (orientation, keyed parts only);
  - `R-ORIENT-3` (orientation).
- for component verdicts:
  - `R-HOUSING-1` and `R-VARIANT-1` (housingProfile);
  - `R-LAYOUT-1` (contactLayout);
  - `R-POLAR-1` (polarization, keyed components only).

An item with `appliesWhen: keyed` applies only to a part with landmarks or a stated keying (deviation 12). `rubric.mjs` provides four functions:
- `loadRubric` reads the file and refuses a malformed one.
- `applicableItems` lists the items a verdict must answer.
- `rubricIssues` checks the answers.
- `rubricBrief` writes the rubric part of a reviewer brief, and `node rubric.mjs <target> <feature>` prints it.

**Where the rubric applies:**
- `part_review`: every instance verdict. The rubric has no appearance or detail items, so answers given for those verdicts are refused as answers to another verdict.
- `component_review`: from 2.0.0. An earlier version may give answers, and they are then checked.
- The answers are stored with the verdict, as `rubric`. The release gates do not check them again (deviation 3), so the verdicts already in the ASUS `review.json` and the released 1.0.0 components are unaffected.

**What the tools refuse**, before writing anything:
- an applicable item left unanswered: `'Answer rubric item <id>: <question>'`, one for each such item, joined by `'; '`;
- an empty answer: `'rubric item <id> needs an answer in words'`;
- an answer to another verdict's item: `'rubric item <id> is for <target> <feature>, not <target> <feature>'`;
- an unknown item: `'rubric item <id> is not in the review rubric'`;
- a `rubric` that is not an object: the schema's `'rubric must be a JSON object'`.

**One part per verdict (§8.4).** An instance verdict that names more than one interface is refused when any of them is keyed. The refusal lists each keyed interface, for example: `'One part per verdict: FAN1 has keying "synthetic-ramp"; GAP1 has landmarks missing_contact:10. Judge each of them in a part_review verdict of its own; only symmetric parts may share one'`.

Every keyed check fails closed (deviation 12). An interface also counts as keyed, as `'a component that cannot be resolved (<reason>)'`, when:
- part.json is missing or invalid: `(part.json is missing or invalid)`;
- part.json has no instance for it, or the instance's component is not a string: `(no instance or component in part.json)`;
- its component is job-local, with no mating module: `(job-local component, no landmarks available)`;
- resolving the component or its landmarks throws: the error message.

**Escapes (§8.1, §8.2, §8.5 and §8.6; D7).**
- **`escape_record`** takes:
  - `job`;
  - exactly one of `interfaceId` and `componentRef`;
  - `feature`, an observation feature;
  - `foundBy: {type: human|agent|gate, id}`;
  - `description`;
  - `rootCause: {step, explanation}`, where `step` is one of the nine steps of §8.1;
  - optionally `sourceIds` and `artifactFiles`.

  In one locked write it appends two kinds of entry:
  - the escape: type `escape`, with `action: 'record'` and id `escape-<n>`;
  - a linked `observation` defect for each interface the escape covers, with id `finding-<sequence>`, `escapeId` and the note `'<escapeId>: <description>'`.

  A `componentRef` covers every interface whose `asset.json` contract pins that component.
- **It refuses:**
  - both `interfaceId` and `componentRef`, or neither: `'Give interfaceId, the interface with the defect, or componentRef, the component whose interfaces in this job all have it; not both'`;
  - `'Unknown interface ID: <id>'`;
  - `'No interface of this job uses <ref>'`;
  - `'Choose a socket feature: …'`;
  - a `foundBy` that is not an object: `'foundBy must be a JSON object'`;
  - `'foundBy must be {type: human|agent|gate, id}'`;
  - `'rootCause must be {step, explanation}, with step one of registration, placement, landmark, component-shape, component-dimensions, inventory, knowledge, review, other'`;
  - an unknown source: `'Unknown source ID: <id>'`.
- **`escape_close`** takes `job`, `escapeId`, `prevention: {kind: gate|test|rubric, ref}`, `demonstration: {note, artifactFiles}`, `reviewer` and `session`. It appends an `escape` entry with `action: 'close'` after checking the prevention:
  - a `gate` must be one the audit runs on this job, other than `escapes` and `findings`, which only report defects already recorded;
  - a `test` must be the name in a `test(...)` call of a `check-*.mjs` file (deviation 12), and the closure records that file;
  - a `rubric` item must be in `review-rubric.json`.
- **It refuses:**
  - `'prevention must be {kind: gate|test|rubric, ref}: the gate, test or rubric item that would have caught the defect'`;
  - `'prevention gate <ref> only reports defects already recorded; name a gate that checks the model, a test or a rubric item'`, for `escapes` or `findings`;
  - `'prevention gate <ref> is not a gate the audit runs on this job; it runs <gates>'`;
  - `'prevention test "<ref>" is not a test in any check-*.mjs file; write the test first'`;
  - `'prevention rubric item <ref> is not in references/review-rubric.json'`;
  - `'demonstration needs a note on how the prevention catches the original defect'`;
  - `'Unknown escape <id>; escape_record names them escape-<n>'`;
  - `'<id> is already closed; an escape closes once'`;
  - `'The reviewer who closes <id> must not be <reviewer>, who found it'`.
- **The `escapes` gate** comes right after `findings`, for every target. It gives one issue for each open escape: `'<id>: <interfaceId or componentRef>/<feature> found by <type> <id> — <description>'`. It never throws: a ledger it cannot read, or an escape entry it cannot read, gives `'The escapes cannot be read: …'`, and the findings gate reports a ledger integrity error. A close counts only when its ledger entry comes after the record it names.
- **Fixing the model** is separate: the linked findings close with `observation_resolve`. Release needs both the closed escape and the resolved findings.
- **`part_next` and `handoff_export`** report `escapes: {open, closed}`. When the ledger cannot be read, they report `{open: null, closed: null, error}`.

**Effect on the ASUS job:**
- The audit gains `escapes: pass`, with no issue.
- `part_next` reports `escapes: {open: 0, closed: 0}`.
- No other gate changes: measured still has 145 issues and tiers 116.

**Changes to existing tests:**
- `check-library.mjs`: the Task 10 test's verdicts answer `R-HOUSING-1` and `R-VARIANT-1`.
- `check-build.mjs`:
  - the `partReview` helper answers every item of its verdict, read with `loadRubric`;
  - the first `part_review` test judges FAN1, which states a keying, in verdicts of its own;
  - the overlay test's GAP1 orientation verdict answers `R-ORIENT-1` to `R-ORIENT-3`;
  - the tiered gate list gains `escapes` after `findings`.
- `check-agent-tools.mjs`: the catalog has 33 tools.

**Files:**
- Create:
  - `skills/pc-part-reconstruction/references/review-rubric.json` and `review-rubric.md`
  - `skills/pc-part-reconstruction/scripts/rubric.mjs`
  - `skills/pc-part-reconstruction/scripts/escapes.mjs`
- Modify:
  - `skills/pc-part-reconstruction/scripts/library.mjs`: `componentKeyed` and `recordComponentVerdict`.
  - `skills/pc-part-reconstruction/scripts/job-review.mjs`: `asymmetricInterfaces`, `rubricRefusal` and `recordPartVerdict`.
  - `skills/pc-part-reconstruction/scripts/evidence-ledger.mjs`: `OBSERVATION_FEATURES`, the `escape` type, and `evidenceFiles` and `appendLocked` exported.
  - `skills/pc-part-reconstruction/scripts/workflow.mjs`: the `escapes` gate.
  - `skills/pc-part-reconstruction/scripts/agent-tools.mjs`: `escape_record`, `escape_close`, the `rubric` inputs and the escape counts.
  - `skills/pc-part-reconstruction/references/agent-loop.md`: two bullets and the Session memory sentence.
- Test: `skills/pc-part-reconstruction/scripts/check-library.mjs`, `check-build.mjs` and `check-agent-tools.mjs`.

**Interfaces:**
- Consumes:
  - `evidenceRulesApply` (Task 1);
  - `componentLandmarks` (Task 6), and `resolveComponent`, `paramCombos` and `statedKeying` in `library.mjs`;
  - `PART_FILE` and `currentRenders` in `build-job.mjs`;
  - `readLedger`, `snapshot`, `withLedgerLock` and `anchorIssues` in `evidence-ledger.mjs`;
  - `audit` in `workflow.mjs`, and `repoRoot` from `resolveRoots`;
  - the fixtures `gapPart` and `gapRoots` (Task 6) and `EVIDENCE_COMPONENTS['ruled-header@2.0.0']` (Task 8).
- Produces, in `rubric.mjs`:
  - `RUBRIC_FILE`, `RUBRIC_TARGETS` and `APPLIES_WHEN`;
  - `loadRubric(file = RUBRIC_FILE)` → `[{id, target, feature, appliesWhen, question}]`, which throws on a malformed file;
  - `applicableItems(items, {target, feature, keyed})` → items;
  - `rubricIssues(items, {target, feature, keyed}, answers)` → `string[]`;
  - `rubricBrief(items, {target, feature})` → string.
- Produces, in `escapes.mjs`:
  - `ESCAPE_STEPS`, `FOUND_BY`, `PREVENTION_KINDS` and `CHECK_DIRS`;
  - `escapeState(entries)` → `{escapes, open, closed}`, each escape with its `closure` or `null`;
  - `escapesGate(root)` → the `escapes` gate, never throwing;
  - `escapeCounts(root)` → `{open, closed}`, or `{open: null, closed: null, error}`;
  - `escapeRecord(root, input)` → `{escape, findings, sequence}`;
  - `escapeClose(root, input, {gateIds, repoRoot})` → the closure payload with its `sequence`.
- Produces, in `evidence-ledger.mjs`:
  - `OBSERVATION_FEATURES`;
  - `evidenceFiles`, now exported;
  - `appendLocked(root, build)`, now exported, where `build` may return a list of entries, which are appended in one write.
- Produces, elsewhere:
  - `recordPartVerdict(root, input, roots = resolveRoots())` and `recordComponentVerdict(roots, input)`, whose input gains `rubric`; their verdicts carry it.
  - The audit's gate list gains `escapes` after `findings`.
  - `agent-tools.mjs`:
    - two new tools, `escape_record` and `escape_close`, making 33;
    - `part_review` and `component_review` gain `rubric`;
    - `part_next` and `handoff_export` gain `escapes`.
  - Task 13 records the escapes, and Task 18 closes them. The briefs of Tasks 15 to 18 quote `rubricBrief`.

- [ ] **Step 1: Write the failing rubric test**

In `skills/pc-part-reconstruction/scripts/check-library.mjs`:

1. After `import {statedKeying as sharedStatedKeying} from '../../../generators/shared/keying.mjs';`, add:

```js
import {loadRubric, rubricBrief} from './rubric.mjs';
```

2. In the Task 10 test, replace

```js
  const review = (status, features, judgment = 'housingProfile') => recordComponentVerdict(roots, {component: ref, judgment, status, reason: 'SYNTHETIC housing compared with the drawing', ...reviewer, ...(features ? {features} : {})});
```

with

```js
  const rubric = {'R-HOUSING-1': 'SYNTHETIC the housing body and the first pin, each with its node', 'R-VARIANT-1': 'SYNTHETIC the drawing shows the straight single-row header of the photo'};
  const review = (status, features, judgment = 'housingProfile') => recordComponentVerdict(roots, {component: ref, judgment, status, reason: 'SYNTHETIC housing compared with the drawing', ...reviewer, rubric, ...(features ? {features} : {})});
```

3. Add immediately before the final `console.log` line:

```js
await test('The review rubric loads with unique item IDs and gives each brief, and a 2.0.0 component verdict answers every item of its judgment that applies', async () => {
  const items = await loadRubric();
  assert.equal(new Set(items.map(item => item.id)).size, items.length);
  assert.equal(rubricBrief(items, {target: 'component', feature: 'polarization'}), 'Answer each rubric item in rubric: {<itemId>: <answer>}:\n- R-POLAR-1 (only for a part with landmarks or a keying): Where is each key, gap or ramp in the drawing, and where in the golden renders?');
  assert.equal(rubricBrief(items, {target: 'component', feature: 'cavity'}), 'The review rubric has no items for component cavity.');
  // A malformed rubric file is refused with what to fix.
  const dir = await mkdtemp(path.join(tmpdir(), 'pc-rubric-test-'));
  const rubricFile = async value => {
    const file = path.join(dir, 'review-rubric.json');
    await writeFile(file, typeof value === 'string' ? value : JSON.stringify(value));
    return file;
  };
  await assert.rejects(loadRubric(await rubricFile('{SYNTHETIC not json')), /The review rubric .*review-rubric\.json cannot be read: /);
  await assert.rejects(loadRubric(await rubricFile({items: 5})), {message: 'The review rubric needs an items list'});
  const item = {id: 'R-SYNTHETIC-1', target: 'instance', feature: 'type', appliesWhen: 'always', question: 'SYNTHETIC question'};
  await assert.rejects(loadRubric(await rubricFile({items: [{...item, target: 'board'}]})), {message: 'Rubric item 1 needs id R-<NAME>-<n>, target instance|component, feature, appliesWhen always|keyed and a question'});
  await assert.rejects(loadRubric(await rubricFile({items: [item, item]})), {message: 'Rubric item R-SYNTHETIC-1 is listed twice'});
  // From 2.0.0 a component verdict answers the items of its judgment; polarization's only when a combination is keyed.
  const roots = await createLibrary();
  const ref = 'ruled-header@2.0.0', definition = structuredClone(EVIDENCE_COMPONENTS[ref]);
  await writeComponent(roots.libraryRoot, ref, definition);
  await renderGolden(roots, ref);
  const reviewer = {reviewer: 'synthetic-reviewer', session: 'synthetic-session-rubric'};
  const review = (judgment, rubric, component = ref) => recordComponentVerdict(roots, {component, judgment, status: 'pass', reason: 'SYNTHETIC ' + judgment + ' compared with the drawing', ...reviewer, ...(rubric ? {rubric} : {})});
  const layout = {'R-LAYOUT-1': 'SYNTHETIC one row of four in the drawing and in the renders, none missing'};
  await assert.rejects(review('contactLayout'), {message: 'Answer rubric item R-LAYOUT-1: Count the contacts per row and per column in the drawing and in the golden renders, including every missing contact. Give both counts.'});
  await assert.rejects(review('contactLayout', {'R-LAYOUT-1': ' '}), {message: 'rubric item R-LAYOUT-1 needs an answer in words'});
  await assert.rejects(review('contactLayout', {...layout, 'R-ORIENT-1': 'SYNTHETIC'}), {message: 'rubric item R-ORIENT-1 is for instance orientation, not component contactLayout'});
  await assert.rejects(review('contactLayout', {...layout, 'R-SYNTHETIC-1': 'SYNTHETIC'}), {message: 'rubric item R-SYNTHETIC-1 is not in the review rubric'});
  assert.deepEqual((await review('contactLayout', layout)).verdict.rubric, layout);
  // The header states no keying and has no landmarks, so its polarization verdict needs no answer.
  assert.equal((await review('polarization')).verdict.rubric, undefined);
  definition.component.keying = 'SYNTHETIC key beside pin 1';
  await writeComponent(roots.libraryRoot, ref, definition);
  await renderGolden(roots, ref);
  await assert.rejects(review('polarization'), {message: 'Answer rubric item R-POLAR-1: Where is each key, gap or ramp in the drawing, and where in the golden renders?'});
  await review('polarization', {'R-POLAR-1': 'SYNTHETIC beside pin 1 in the drawing and in the renders'});
  // Before 2.0.0 the rubric may be left out; given, it is checked.
  await renderGolden(roots, 'pin-header@1.0.0');
  assert.equal((await review('contactLayout', undefined, 'pin-header@1.0.0')).verdict.rubric, undefined);
  await assert.rejects(review('contactLayout', {}, 'pin-header@1.0.0'), {message: 'Answer rubric item R-LAYOUT-1: Count the contacts per row and per column in the drawing and in the golden renders, including every missing contact. Give both counts.'});
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: no `PASS` line, then `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/skills/pc-part-reconstruction/scripts/rubric.mjs' imported from …/check-library.mjs`; exit code 1.

- [ ] **Step 2: Write the rubric and `rubric.mjs`**

Create `skills/pc-part-reconstruction/references/review-rubric.json`:

```json
{
  "schemaVersion": "1.0",
  "note": "Questions a reviewer answers in rubric: {<itemId>: <answer>} of every verdict they apply to. part_review asks the instance items; component_review asks the component items from 2.0.0. appliesWhen keyed: only for a part whose component has landmarks or states a keying. See review-rubric.md.",
  "items": [
    {"id": "R-TYPE-1", "target": "instance", "feature": "type", "appliesWhen": "always", "question": "Name the connector type the photo shows and the type the close-up shows. Are they the same type and size?"},
    {"id": "R-POS-1", "target": "instance", "feature": "position", "appliesWhen": "always", "question": "Which photo did you compare the position with, and which neighbouring part or board edge did you check it against? Give any offset you see, in contact pitches or mm."},
    {"id": "R-ORIENT-1", "target": "instance", "feature": "orientation", "appliesWhen": "keyed", "question": "Count the contacts per row and per column in the photo and in the render, including every missing contact. Give both counts."},
    {"id": "R-ORIENT-2", "target": "instance", "feature": "orientation", "appliesWhen": "keyed", "question": "Where is each key, gap, ramp or latch in the photo, and where in the render? Name the side or the contact positions."},
    {"id": "R-ORIENT-3", "target": "instance", "feature": "orientation", "appliesWhen": "always", "question": "Which way does the mating face point in the photo, up or to a side, and which way in the close-up?"},
    {"id": "R-HOUSING-1", "target": "component", "feature": "housingProfile", "appliesWhen": "always", "question": "List every housing feature you see in the drawing or the photo, such as a key, a latch, a ramp, a shroud or a cut-out, and the golden node that models each. List a feature that no node models as unmodelled."},
    {"id": "R-VARIANT-1", "target": "component", "feature": "housingProfile", "appliesWhen": "always", "question": "Is the drawing for the variant that variantObserved describes, as the photo shows it? Name any difference."},
    {"id": "R-LAYOUT-1", "target": "component", "feature": "contactLayout", "appliesWhen": "always", "question": "Count the contacts per row and per column in the drawing and in the golden renders, including every missing contact. Give both counts."},
    {"id": "R-POLAR-1", "target": "component", "feature": "polarization", "appliesWhen": "keyed", "question": "Where is each key, gap or ramp in the drawing, and where in the golden renders?"}
  ]
}
```

Create `skills/pc-part-reconstruction/references/review-rubric.md`:

```markdown
# Review rubric

`review-rubric.json` lists the questions a reviewer answers (spec §8.3). Each item is `{id, target, feature, appliesWhen, question}`:
- `id`: `R-<NAME>-<n>`, unique and permanent. An escape that a question would have caught names it as its prevention, so never renumber an item. Retire one by leaving it in place, and add new items with new IDs.
- `target` and `feature`: the verdict it belongs to.
  - `instance` with `type`, `position` or `orientation`: a `part_review` instance verdict.
  - `component` with a `component_review` judgment: a component verdict from 2.0.0.
- `appliesWhen`:
  - `always`;
  - `keyed`: only for a part whose component has landmarks or states a keying. For an instance this is the keying in its contract, `polarization.code`, or the landmarks of its component. For a component, it is any golden combination.
- `question`: what the reviewer compares and reports.

## How the tools enforce it

`part_review` and `component_review` take `rubric: {<itemId>: <answer>}`, with every answer in words. A verdict is refused when:
- it leaves an applicable item unanswered: `'Answer rubric item <id>: <question>'`;
- it answers an item that is not in the rubric;
- it answers an item for another target or feature;
- an answer is empty.

An answer to a `keyed` item of the same feature, given for a symmetric part, is kept. The answers are stored with the verdict. `component_release` and the review gates do not check them again (deviation 3).

## Briefs

A reviewer brief quotes the rubric instead of restating it. To print the items for one verdict, run:

    node skills/pc-part-reconstruction/scripts/rubric.mjs instance orientation
    node skills/pc-part-reconstruction/scripts/rubric.mjs component housingProfile

## One part per verdict

An instance verdict whose interfaces include one with landmarks or a stated keying is refused (spec §8.4). Judge each such interface in a verdict of its own; symmetric parts may still share one.
```

Create `skills/pc-part-reconstruction/scripts/rubric.mjs`:

```js
// The review rubric (spec §8.3): the questions a reviewer answers in every verdict they apply to, kept in
// references/review-rubric.json. part_review and component_review refuse a verdict that leaves an applicable item
// unanswered, and reviewer briefs are generated from the same file: node rubric.mjs <target> <feature>.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {isMain} from './job-files.mjs';

export const RUBRIC_FILE = fileURLToPath(new URL('../references/review-rubric.json', import.meta.url));
export const RUBRIC_TARGETS = ['instance', 'component'];
export const APPLIES_WHEN = ['always', 'keyed'];
const ITEM_ID = /^R-[A-Z]+-\d+$/;

// The rubric items, each {id, target, feature, appliesWhen, question}, with unique IDs. Throws on a malformed file.
export async function loadRubric(file = RUBRIC_FILE) {
  let rubric;
  try {
    rubric = JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    throw Error('The review rubric ' + file + ' cannot be read: ' + e.message);
  }
  if (!Array.isArray(rubric?.items)) throw Error('The review rubric needs an items list');
  const ids = new Set();
  rubric.items.forEach((item, index) => {
    const wellFormed = ITEM_ID.test(item?.id ?? '') && RUBRIC_TARGETS.includes(item.target) && typeof item.feature === 'string' && item.feature.trim() !== ''
      && APPLIES_WHEN.includes(item.appliesWhen) && typeof item.question === 'string' && item.question.trim() !== '';
    if (!wellFormed) throw Error('Rubric item ' + (index + 1) + ' needs id R-<NAME>-<n>, target ' + RUBRIC_TARGETS.join('|') + ', feature, appliesWhen ' + APPLIES_WHEN.join('|') + ' and a question');
    if (ids.has(item.id)) throw Error('Rubric item ' + item.id + ' is listed twice');
    ids.add(item.id);
  });
  return rubric.items;
}

// The items a verdict must answer: those of its target and feature that apply. keyed: whether the judged part has
// landmarks or states a keying.
export function applicableItems(items, {target, feature, keyed}) {
  return items.filter(item => item.target === target && item.feature === feature && (item.appliesWhen === 'always' || keyed));
}

// The refusals for a verdict's answers {<itemId>: <answer>}: every applicable item answered in words, and no answer
// to an item that is not in the rubric or belongs to another target or feature. An answer to a keyed item of the same
// feature, given for a symmetric part, is kept.
export function rubricIssues(items, verdict, answers) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return ['rubric must be a JSON object'];
  const issues = [];
  for (const [id, answer] of Object.entries(answers)) {
    const item = items.find(i => i.id === id);
    if (!item) issues.push('rubric item ' + id + ' is not in the review rubric');
    else if (item.target !== verdict.target || item.feature !== verdict.feature) issues.push('rubric item ' + id + ' is for ' + item.target + ' ' + item.feature + ', not ' + verdict.target + ' ' + verdict.feature);
    else if (typeof answer !== 'string' || !answer.trim()) issues.push('rubric item ' + id + ' needs an answer in words');
  }
  for (const item of applicableItems(items, verdict)) if (!Object.hasOwn(answers, item.id)) issues.push('Answer rubric item ' + item.id + ': ' + item.question);
  return issues;
}

// The rubric section of a reviewer brief for one target and feature, generated from the items.
export function rubricBrief(items, {target, feature}) {
  const own = items.filter(item => item.target === target && item.feature === feature);
  if (!own.length) return 'The review rubric has no items for ' + target + ' ' + feature + '.';
  return ['Answer each rubric item in rubric: {<itemId>: <answer>}:', ...own.map(item => '- ' + item.id + (item.appliesWhen === 'keyed' ? ' (only for a part with landmarks or a keying)' : '') + ': ' + item.question)].join('\n');
}

if (isMain(import.meta.url)) {
  const [target, feature] = process.argv.slice(2);
  if (!target || !feature) {
    console.error('Usage: node rubric.mjs <target> <feature>, for example: node rubric.mjs instance orientation');
    process.exitCode = 1;
  } else {
    try {
      console.log(rubricBrief(await loadRubric(), {target, feature}));
    } catch (e) {
      console.error(e.message);
      process.exitCode = 1;
    }
  }
}
```

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: 48 `PASS` lines, the last `PASS A housingProfile verdict on a 2.0.0 component lists every housing feature, where it was seen and the golden node that models it, and cannot pass with a feature unmodelled`, then `AssertionError [ERR_ASSERTION]: Missing expected rejection.`; exit code 1. The rubric file passes; `component_review` does not ask for answers yet.

Run: `node skills/pc-part-reconstruction/scripts/rubric.mjs instance orientation`
Expected, exit code 0:

```
Answer each rubric item in rubric: {<itemId>: <answer>}:
- R-ORIENT-1 (only for a part with landmarks or a keying): Count the contacts per row and per column in the photo and in the render, including every missing contact. Give both counts.
- R-ORIENT-2 (only for a part with landmarks or a keying): Where is each key, gap, ramp or latch in the photo, and where in the render? Name the side or the contact positions.
- R-ORIENT-3: Which way does the mating face point in the photo, up or to a side, and which way in the close-up?
```

- [ ] **Step 3: Answer the rubric in `component_review`**

In `skills/pc-part-reconstruction/scripts/library.mjs`:

1. After `import {DIMENSION_SOURCE_TIERS, derivedShapeTier, evidenceRulesApply, reconstructionIssues} from './policies.mjs';`, add:

```js
import {loadRubric, rubricIssues} from './rubric.mjs';
```

2. Replace the comment above `export async function recordComponentVerdict({libraryRoot, storeRoot}, input) {`:

```js
// component_review: append one stamped agent verdict for one judgment to an unreleased version's review.json.
// The verdict cites current golden renders (all of them by default) and, optionally, the lib: sources the
// reviewer compared them with; from 2.0.0 a housingProfile verdict also lists the housing features. A review made
// for other content is replaced: none of its verdicts describe the current component.json and mating.mjs. A
// separate reviewer agent records verdicts, never the component author.
```

with

```js
// Whether a component is keyed for the review rubric: a golden combination states a keying or has landmarks.
// A combination whose landmarks are malformed or throw counts as keyed (the component cannot be verified as symmetric).
function componentKeyed(loaded) {
  return paramCombos(loaded.component).some(params => {
    try {
      const keying = statedKeying(loaded.component, loaded.mating.expected(structuredClone(params)));
      if (keying !== null && keying !== 'none') return true;
      return componentLandmarks(loaded, params).landmarks.length > 0;
    } catch {
      return true;
    }
  });
}

// component_review: append one stamped agent verdict for one judgment to an unreleased version's review.json.
// The verdict cites current golden renders (all of them by default) and, optionally, the lib: sources the
// reviewer compared them with; from 2.0.0 a housingProfile verdict also lists the housing features, and every
// verdict answers the review rubric items of its judgment (references/review-rubric.json). A review made
// for other content is replaced: none of its verdicts describe the current component.json and mating.mjs. A
// separate reviewer agent records verdicts, never the component author.
```

3. In `recordComponentVerdict`, after `  const features = structured ? input.features.map(({name, seenIn, modelledAs}) => ({name, seenIn, modelledAs})) : null;`, add:

```js
  // From 2.0.0 a verdict answers the rubric items of its judgment; given for an earlier version, they are checked too.
  if (input.rubric !== undefined || evidenceRulesApply(loaded.component.version)) {
    const issues = rubricIssues(await loadRubric(), {target: 'component', feature: input.judgment, keyed: componentKeyed(loaded)}, input.rubric ?? {});
    if (issues.length) throw Error(issues.join('; '));
  }
```

4. In `recordComponentVerdict`, replace

```js
    renderFiles, ...(sourceIds.length ? {sourceIds} : {}), ...(features ? {features} : {}), recordedAt: new Date().toISOString()
```

with

```js
    renderFiles, ...(sourceIds.length ? {sourceIds} : {}), ...(features ? {features} : {}), ...(input.rubric !== undefined ? {rubric: input.rubric} : {}), recordedAt: new Date().toISOString()
```

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`:

1. After `const objects=description=>({type:'array',description,items:{type:'object'}});`, add:

```js
const object=description=>({type:'object',description});
```

2. Replace the `component_review` definition with:

```js
 ['component_review','Record one stamped agent verdict for one judgment of an unreleased library component version, citing its current golden renders; from 2.0.0 a housingProfile verdict lists every housing feature, where it was seen and the golden GLB node that models it, and cannot pass with a feature unmodelled, and every verdict answers the review rubric items of its judgment; called by a separate reviewer agent, never the component author',{component,judgment:str(JUDGMENTS.join('|')),status:str('pass|fail|not_applicable'),reason:str('What the reviewer compared and what it saw'),reviewer:str('Reviewer agent ID'),session:str('Review session ID'),renderFiles:strings('Golden render files the verdict was made from; default every current golden render'),sourceIds:strings('lib: source IDs the renders were compared with'),features:objects('housingProfile only, required from 2.0.0: [{name, seenIn: [lib: source IDs], modelledAs: golden GLB node name or null}], one for every housing feature in the drawing or the photo'),rubric:object('Required from 2.0.0: {<itemId>: <answer>}, an answer in words to every review-rubric.json item of this judgment; print them with node skills/pc-part-reconstruction/scripts/rubric.mjs component <judgment>')},['component','judgment','status','reason','reviewer','session']],
```

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: `49 store and library tests passed; all components and sources are synthetic.`; exit code 0.

- [ ] **Step 4: Write the failing `part_review` tests**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`:

1. After `import {openStore} from './store.mjs';`, add:

```js
import {loadRubric} from './rubric.mjs';
```

2. Replace

```js
const partReview = (job, input) => executeTool('part_review', {job, status: 'pass', reason: 'SYNTHETIC ' + input.feature + ' compared with the photo', reviewer: 'synthetic-reviewer', session: 'synthetic-session-4', ...input}, {roots: released});
```

with

```js
// An answer to every rubric item of the verdict's target and feature, as a reviewer gives them.
const rubricAnswers = async ({target, feature}) => Object.fromEntries((await loadRubric()).filter(item => item.target === target && item.feature === feature).map(item => [item.id, 'SYNTHETIC answer to ' + item.id]));
const partReview = async (job, input) => executeTool('part_review', {job, status: 'pass', reason: 'SYNTHETIC ' + input.feature + ' compared with the photo', reviewer: 'synthetic-reviewer', session: 'synthetic-session-4', rubric: await rubricAnswers(input), ...input}, {roots: released});
```

3. In the test `part_review records stamped verdicts on current renders, and the review and appearance gates pass on them alone`, replace

```js
  const ids = ['JHDR1', 'FAN1', 'MH1', 'MH2'];
```

with

```js
  const ids = ['JHDR1', 'MH1', 'MH2'];
```

and replace

```js
  for (const feature of ['type', 'position', 'orientation']) await partReview(job, {target: 'instance', feature, interfaceIds: ids, referenceSourceIds: ['front']});
```

with

```js
  // FAN1 states a keying, so it is judged in a verdict of its own.
  for (const feature of ['type', 'position', 'orientation']) for (const interfaceIds of [ids, ['FAN1']]) await partReview(job, {target: 'instance', feature, interfaceIds, referenceSourceIds: ['front']});
```

4. In the test `part_render mode overlay draws the outline, contacts and landmarks of each instance on every registered photo`, replace

```js
  const review = renderFiles => executeTool('part_review', {job, target: 'instance', feature: 'orientation', status: 'pass', reason: 'SYNTHETIC gap matches the overlay', reviewer: 'synthetic-reviewer', session: 'synthetic-review-1', referenceSourceIds: ['top'], interfaceIds: ['GAP1'], renderFiles}, {roots});
```

with

```js
  const rubric = {'R-ORIENT-1': 'SYNTHETIC the same rows and columns, and the same missing contact, in both', 'R-ORIENT-2': 'SYNTHETIC the gap is at contact 10 in both', 'R-ORIENT-3': 'SYNTHETIC up in both'};
  const review = renderFiles => executeTool('part_review', {job, target: 'instance', feature: 'orientation', status: 'pass', reason: 'SYNTHETIC gap matches the overlay', reviewer: 'synthetic-reviewer', session: 'synthetic-review-1', referenceSourceIds: ['top'], interfaceIds: ['GAP1'], renderFiles, rubric}, {roots});
```

5. Add immediately before the final `console.log` line:

```js
await test('part_review judges a part with landmarks or a stated keying in a verdict of its own, and needs an answer to every rubric item that applies', async () => {
  const roots = await gapRoots();
  const job = await createBuildJob(roots, {part: gapPart()});
  await runBuild(job, 'SYNTHETIC rubric build', roots);
  await writeKnowledge(job);
  await executeTool('part_render', {job}, {roots});
  const answers = ids => Object.fromEntries(ids.map(id => [id, 'SYNTHETIC answer to ' + id]));
  const review = (interfaceIds, rubric, feature = 'orientation') => executeTool('part_review', {job, target: 'instance', feature, status: 'pass', reason: 'SYNTHETIC ' + feature + ' compared with the photo', reviewer: 'synthetic-reviewer', session: 'synthetic-session-rubric', referenceSourceIds: ['front'], interfaceIds, ...(rubric ? {rubric} : {})}, {roots});
  const orientation = answers(['R-ORIENT-1', 'R-ORIENT-2', 'R-ORIENT-3']);
  // FAN1 states a keying and GAP1's component has a landmark, so neither shares a verdict.
  await assert.rejects(review(['JHDR1', 'FAN1', 'GAP1', 'MH1'], orientation), {message: 'One part per verdict: FAN1 has keying "synthetic-ramp"; GAP1 has landmarks missing_contact:10. Judge each of them in a part_review verdict of its own; only symmetric parts may share one'});
  // Symmetric parts may share one, answering the items that always apply.
  await assert.rejects(review(['JHDR1', 'MH1']), {message: 'Answer rubric item R-ORIENT-3: Which way does the mating face point in the photo, up or to a side, and which way in the close-up?'});
  assert.deepEqual((await review(['JHDR1', 'MH1'], answers(['R-ORIENT-3']))).verdict.rubric, answers(['R-ORIENT-3']));
  // A part with landmarks or a keying also counts its contacts and places its keys.
  const keyed = 'Answer rubric item R-ORIENT-1: Count the contacts per row and per column in the photo and in the render, including every missing contact. Give both counts.; Answer rubric item R-ORIENT-2: Where is each key, gap, ramp or latch in the photo, and where in the render? Name the side or the contact positions.';
  await assert.rejects(review(['GAP1'], answers(['R-ORIENT-3'])), {message: keyed});
  await assert.rejects(review(['FAN1'], answers(['R-ORIENT-3'])), {message: keyed});
  for (const id of ['GAP1', 'FAN1']) await review([id], orientation);
  const saved = JSON.parse(await readFile(path.join(job, 'review.json'), 'utf8'));
  assert.deepEqual(saved.sockets.find(s => s.interfaceId === 'GAP1').features.orientation[0].rubric, orientation);
  // An interface with no instance in part.json is treated as unresolvable and counts as keyed.
  const partFile = path.join(job, 'part.json');
  const partData = JSON.parse(await readFile(partFile, 'utf8'));
  await writeFile(partFile, JSON.stringify({...partData, instances: partData.instances.filter(i => i.id !== 'JHDR1')}));
  await assert.rejects(review(['JHDR1', 'MH1'], answers(['R-ORIENT-3'])), /One part per verdict: JHDR1 has a component that cannot be resolved/);
  await writeFile(partFile, JSON.stringify(partData));
  // An answer is in words, to an item of this target and feature.
  await assert.rejects(review(['FAN1'], {'R-TYPE-1': ' '}, 'type'), {message: 'rubric item R-TYPE-1 needs an answer in words'});
  await assert.rejects(review(['FAN1'], {...answers(['R-TYPE-1']), 'R-POS-1': 'SYNTHETIC'}, 'type'), {message: 'rubric item R-POS-1 is for instance position, not instance type'});
  await assert.rejects(review(['FAN1'], {...answers(['R-TYPE-1']), 'R-SYNTHETIC-1': 'SYNTHETIC'}, 'type'), {message: 'rubric item R-SYNTHETIC-1 is not in the review rubric'});
  await assert.rejects(review(['FAN1'], ['SYNTHETIC'], 'type'), {message: 'rubric must be a JSON object'});
  await assert.rejects(executeTool('part_review', {job, target: 'appearance', feature: 'silhouette', status: 'pass', reason: 'SYNTHETIC', reviewer: 'synthetic-reviewer', session: 'synthetic-session-rubric', referenceSourceIds: ['front'], rubric: answers(['R-TYPE-1'])}, {roots}), {message: 'rubric item R-TYPE-1 is for instance type, not appearance silhouette'});
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 46 `PASS` lines, the last `PASS part_render renders whole-part views and lists every capture under its model hash in review/renders.json`, then `AssertionError [ERR_ASSERTION]: The input did not match the regular expression /knowledge\.json is missing; run part_build and write knowledge\.json before the review/. Input:` and `'Error: Unknown argument: rubric'`; exit code 1.

- [ ] **Step 5: Answer the rubric and judge keyed parts alone in `part_review`**

In `skills/pc-part-reconstruction/scripts/job-review.mjs`:

1. Replace

```js
// A separate reviewer agent records verdicts, never the agent that wrote part.json.
import {readFile} from 'node:fs/promises';
import {confined, hash, json, save, withFileLock} from './job-files.mjs';
import {readGlb} from './glb-reader.mjs';
import {effectiveVerdict} from './library.mjs';
import {INSTANCE_REVIEW_FEATURES} from './tiered-gates.mjs';
import {currentRenders} from './build-job.mjs';
import {APPEARANCE_FEATURES, CLOSEUP_MODES, DETAIL_KINDS, VIEW_MODES, wholePartViews} from './review-vocabulary.mjs';
```

with

```js
// A separate reviewer agent records verdicts, never the agent that wrote part.json.
// An instance verdict answers the review rubric items of its feature (references/review-rubric.json), and an
// interface with landmarks or a stated keying is judged in a verdict of its own (spec §8.3 and §8.4).
import {readFile} from 'node:fs/promises';
import {confined, hash, json, save, withFileLock} from './job-files.mjs';
import {readGlb} from './glb-reader.mjs';
import {componentLandmarks, effectiveVerdict, resolveComponent} from './library.mjs';
import {INSTANCE_REVIEW_FEATURES} from './tiered-gates.mjs';
import {PART_FILE, currentRenders} from './build-job.mjs';
import {APPEARANCE_FEATURES, CLOSEUP_MODES, DETAIL_KINDS, VIEW_MODES, wholePartViews} from './review-vocabulary.mjs';
import {loadRubric, rubricIssues} from './rubric.mjs';
import {resolveRoots} from './roots.mjs';
```

2. After `const union = (a, b) => [...new Set([...(a ?? []), ...b])].sort();`, add:

```js

// The interfaces among ids that are not symmetric, each {id, what}: the contract states a keying (polarization.code
// other than null or 'none'), or the instance's component has landmarks for its params. An instance whose component
// cannot be resolved, or whose landmarks are malformed, counts too, so it is judged alone.
async function asymmetricInterfaces(root, roots, asset, ids) {
  let instances = [];
  let partReadable = false;
  try {
    const part = await json(await confined(root, PART_FILE));
    if (Array.isArray(part?.instances)) { instances = part.instances; partReadable = true; }
  } catch {}
  const found = [];
  for (const id of ids) {
    const what = [];
    const code = asset.interfaces.find(i => i.id === id)?.polarization?.code ?? null;
    if (code !== null && code !== 'none') what.push('keying "' + code + '"');
    if (!partReadable) {
      what.push('a component that cannot be resolved (part.json is missing or invalid)');
    } else {
      const instance = instances.find(i => i?.id === id);
      if (typeof instance?.component !== 'string') {
        what.push('a component that cannot be resolved (no instance or component in part.json)');
      } else {
        try {
          const resolved = await resolveComponent({libraryRoot: roots.libraryRoot, jobRoot: root}, instance.component);
          if (!resolved.mating) {
            what.push('a component that cannot be resolved (job-local component, no landmarks available)');
          } else {
            const landmarks = componentLandmarks(resolved, instance.params ?? {});
            if (landmarks.landmarks.length) what.push('landmarks ' + landmarks.landmarks.map(l => l.id).join(', '));
            if (landmarks.issues.length) what.push('landmarks that cannot be read (' + landmarks.issues.join('; ') + ')');
          }
        } catch (e) {
          what.push('a component that cannot be resolved (' + e.message + ')');
        }
      }
    }
    if (what.length) found.push({id, what: what.join(' and ')});
  }
  return found;
}

// The refusals of a verdict's rubric answers; keyed applies the items for a part with landmarks or a keying.
async function rubricRefusal(input, keyed) {
  const issues = rubricIssues(await loadRubric(), {target: input.target, feature: input.feature, keyed}, input.rubric ?? {});
  if (issues.length) throw Error(issues.join('; '));
}
```

3. Replace `export async function recordPartVerdict(root, input) {` with:

```js
export async function recordPartVerdict(root, input, roots = resolveRoots()) {
```

4. Replace

```js
  const verdict = {status: input.status, reason: input.reason, reviewer: {type: 'agent', id: input.reviewer, session: input.session}, recordedAt: new Date().toISOString()};
```

with

```js
  const verdict = {status: input.status, reason: input.reason, reviewer: {type: 'agent', id: input.reviewer, session: input.session}, ...(input.rubric !== undefined ? {rubric: input.rubric} : {}), recordedAt: new Date().toISOString()};
```

5. After `      if (input.renderFiles && ids.length !== 1) throw Error('renderFiles applies to one interface; leave it out to cite each interface\'s close-ups');`, add:

```js
      // One part per verdict: a part with landmarks or a keying can be turned or mirrored, so it is judged alone.
      const asymmetric = await asymmetricInterfaces(root, roots, asset, ids);
      if (ids.length > 1 && asymmetric.length) throw Error('One part per verdict: ' + asymmetric.map(a => a.id + ' has ' + a.what).join('; ') + '. Judge each of them in a part_review verdict of its own; only symmetric parts may share one');
      await rubricRefusal(input, asymmetric.length > 0);
```

6. Replace

```js
    } else {
      const fresh = next.appearance?.modelSha256 === hashes.modelSha256;
```

with

```js
    } else {
      // The rubric has no appearance or detail items, so answers given here can only be for another verdict.
      if (input.rubric !== undefined) await rubricRefusal(input, false);
      const fresh = next.appearance?.modelSha256 === hashes.modelSha256;
```

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`:

1. Replace the `part_review` definition with:

```js
 ['part_review','Record one stamped agent verdict in a tiered job\'s review.json: an instance feature for one or more interfaces, a whole-part appearance feature, or an appearance detail; an instance verdict answers the review rubric items of its feature, and an interface with landmarks or a stated keying is judged in a verdict of its own; called by a separate reviewer agent, never the author of part.json',{job,target:str('instance|appearance|detail'),feature:str('instance: type|position|orientation; appearance: silhouette|componentPlacement|surfaceDetail|materials|referenceLikeness; detail: markings|surfacePattern|smallComponents|materialFinish'),status:str('pass|fail'),reason:str('What the reviewer compared and what it saw'),reviewer:str('Reviewer agent ID'),session:str('Review session ID'),referenceSourceIds:strings('Source receipt IDs the renders were compared with; appearance needs one photo receipt per whole-part view'),interfaceIds:strings('instance: the interfaces judged'),renderFiles:strings('instance, one interface: the close-ups cited; default its three part_render close-ups'),implementedBy:str('detail: the model.glb node or material that carries the detail'),rubric:object('instance: {<itemId>: <answer>}, an answer in words to every review-rubric.json item of this feature that applies; print them with node skills/pc-part-reconstruction/scripts/rubric.mjs instance <feature>')},['job','target','feature','status','reason','reviewer','session','referenceSourceIds']],
```

2. Replace ` if(name==='part_review')return recordPartVerdict(root,args);` with:

```js
 if(name==='part_review')return recordPartVerdict(root,args,roots);
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `66 generator and build tests passed; all parts, components and sources are synthetic.`; exit code 0.

- [ ] **Step 6: Write the failing escape tests**

In `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`:

1. Replace `assert.equal(toolDefinitions.length,31);` with `assert.equal(toolDefinitions.length,33);`.

2. Add immediately before the final `console.log` line:

```js
await test('escape_record keeps a defect found after the workflow passed it, with its root cause and a linked defect on each interface it covers, and an open escape blocks release',async({job,put,asset})=>{
 const escape={job,interfaceId:'fan',feature:'pinLayout',foundBy:{type:'human',id:'synthetic-user'},description:'SYNTHETIC the real header has its key on the other side',rootCause:{step:'landmark',explanation:'SYNTHETIC no landmark compared the key with the photo'},sourceIds:['cad'],artifactFiles:['render.png']};
 const recorded=await executeTool('escape_record',escape);
 assert.deepEqual([recorded.escape.action,recorded.escape.id,recorded.escape.interfaceId,recorded.escape.interfaceIds,recorded.findings,recorded.sequence],['record','escape-1','fan',['fan'],['finding-2'],1]);
 assert.deepEqual(recorded.escape.rootCause,{step:'landmark',explanation:'SYNTHETIC no landmark compared the key with the photo'});
 const entries=await readLedger(job);
 assert.deepEqual(entries.map(e=>e.type),['escape','observation']);
 assert.deepEqual([entries[1].payload.id,entries[1].payload.verdict,entries[1].payload.escapeId,entries[1].payload.note],['finding-2','defect','escape-1','escape-1: SYNTHETIC the real header has its key on the other side']);
 const gates=async()=>{const report=await audit(job,JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8')));return Object.fromEntries(report.gates.map(g=>[g.id,g]));};
 let gate=await gates();
 assert.deepEqual(Object.keys(gate).slice(Object.keys(gate).indexOf('findings')),['findings','escapes']);
 assert.deepEqual(gate.escapes.issues,['escape-1: fan/pinLayout found by human synthetic-user — SYNTHETIC the real header has its key on the other side']);
 assert.deepEqual(gate.findings.issues,['finding-2: fan/pinLayout defect — escape-1: SYNTHETIC the real header has its key on the other side']);
 assert.equal((await executeTool('part_release',{job})).released,false);
 // Resolving the linked finding records the repair; the escape stays open until its prevention is recorded.
 await executeTool('observation_resolve',resolve(job,'finding-2'));
 gate=await gates();
 assert.deepEqual([gate.findings.status,gate.escapes.status],['pass','fail']);
 assert.equal((await executeTool('part_release',{job})).released,false);
 assert.deepEqual((await executeTool('part_next',{job})).escapes,{open:1,closed:0});
 assert.deepEqual((await executeTool('handoff_export',{job})).escapes,{open:1,closed:0});
 // Each refusal writes nothing.
 const before=(await readLedger(job)).length;
 const {interfaceId,...unplaced}=escape;
 const refused=(input,message)=>assert.rejects(executeTool('escape_record',input),{message});
 await refused({...escape,componentRef:'synthetic-header@1.0.0'},'Give interfaceId, the interface with the defect, or componentRef, the component whose interfaces in this job all have it; not both');
 await refused(unplaced,'Give interfaceId, the interface with the defect, or componentRef, the component whose interfaces in this job all have it; not both');
 await refused({...escape,interfaceId:'synthetic-missing'},'Unknown interface ID: synthetic-missing');
 await refused({...unplaced,componentRef:'synthetic-header@1.0.0'},'No interface of this job uses synthetic-header@1.0.0');
 await refused({...escape,feature:'shape'},'Choose a socket feature: type, contactGender, pinCount, pinLayout, keying, opening, position, orientation, pinout, dimensions, electrical, clearance, retention');
 await refused({...escape,foundBy:{type:'user',id:'synthetic-user'}},'foundBy must be {type: human|agent|gate, id}');
 await refused({...escape,foundBy:'synthetic-user'},'foundBy must be a JSON object');
 await refused({...escape,rootCause:{step:'luck',explanation:'SYNTHETIC'}},'rootCause must be {step, explanation}, with step one of registration, placement, landmark, component-shape, component-dimensions, inventory, knowledge, review, other');
 await refused({...escape,sourceIds:['invented']},'Unknown source ID: invented');
 assert.equal((await readLedger(job)).length,before);
 // componentRef covers every interface whose contract pins that component.
 await put('asset.json',{...asset,interfaces:asset.interfaces.map(i=>({...i,component:'synthetic-header@1.0.0'}))});
 const byComponent=await executeTool('escape_record',{...unplaced,componentRef:'synthetic-header@1.0.0',feature:'keying'});
 assert.deepEqual([byComponent.escape.id,byComponent.escape.componentRef,byComponent.escape.interfaceIds,byComponent.findings],['escape-2','synthetic-header@1.0.0',['fan'],['finding-'+(before+2)]]);
 assert.deepEqual((await gates()).escapes.issues.at(-1),'escape-2: synthetic-header@1.0.0/keying found by human synthetic-user — SYNTHETIC the real header has its key on the other side');
 // A chain-valid escape entry without foundBy makes the gate fail rather than throwing.
 await appendLocked(job,()=>({type:'escape',data:{action:'record',id:'escape-malformed',interfaceIds:['fan'],feature:'type'}}));
 gate=await gates();
 assert.equal(gate.escapes.status,'fail');
 assert.ok(gate.escapes.issues[0].startsWith('The escapes cannot be read:'));
});
await test('escape_close records the gate, test or rubric item that would have caught an escape, confirmed by a reviewer who did not find it, and then release can pass',async({job})=>{
 const record=feature=>executeTool('escape_record',{job,interfaceId:'fan',feature,foundBy:{type:'agent',id:'synthetic-checker'},description:'SYNTHETIC the render shows three pins and the drawing four',rootCause:{step:'review',explanation:'SYNTHETIC the reviewer did not count the pins'}});
 const first=await record('pinCount');
 await executeTool('observation_resolve',resolve(job,first.findings[0]));
 const close={job,escapeId:'escape-1',prevention:{kind:'test',ref:'Saved defects block both shared tools and the original CLI'},demonstration:{note:'SYNTHETIC the test saves a pinCount defect, and part_release refuses',artifactFiles:['section.csv']},reviewer:'synthetic-closer',session:'synthetic-session-close'};
 const refused=(input,message)=>assert.rejects(executeTool('escape_close',input),{message});
 const {prevention,...unprevented}=close;
 await refused(unprevented,'Missing required argument: prevention');
 await refused({...close,prevention:{kind:'luck',ref:'SYNTHETIC'}},'prevention must be {kind: gate|test|rubric, ref}: the gate, test or rubric item that would have caught the defect');
 await refused({...close,prevention:{kind:'test',ref:'SYNTHETIC missing test'}},'prevention test "SYNTHETIC missing test" is not a test in any check-*.mjs file; write the test first');
 await refused({...close,prevention:{kind:'gate',ref:'synthetic-gate'}},'prevention gate synthetic-gate is not a gate the audit runs on this job; it runs identity, references, inventory, semantics, format, model, measurements, review, knowledge, appearance, socket_geometry, findings, escapes');
 await refused({...close,prevention:{kind:'gate',ref:'escapes'}},'prevention gate escapes only reports defects already recorded; name a gate that checks the model, a test or a rubric item');
 await refused({...close,prevention:{kind:'rubric',ref:'R-SYNTHETIC-1'}},'prevention rubric item R-SYNTHETIC-1 is not in references/review-rubric.json');
 await refused({...close,demonstration:{artifactFiles:['section.csv']}},'demonstration needs a note on how the prevention catches the original defect');
 await refused({...close,escapeId:'escape-9'},'Unknown escape escape-9; escape_record names them escape-<n>');
 await refused({...close,reviewer:'synthetic-checker'},'The reviewer who closes escape-1 must not be synthetic-checker, who found it');
 assert.equal((await executeTool('part_release',{job})).released,false);
 const closed=await executeTool('escape_close',close);
 assert.deepEqual([closed.action,closed.escapeId,closed.prevention],['close','escape-1',{kind:'test',ref:'Saved defects block both shared tools and the original CLI',file:'skills/pc-part-reconstruction/scripts/check-agent-tools.mjs'}]);
 assert.deepEqual([closed.demonstration.evidence.artifacts.map(a=>a.file),closed.reviewer],[['section.csv'],{type:'agent',id:'synthetic-closer',session:'synthetic-session-close'}]);
 await refused(close,'escape-1 is already closed; an escape closes once');
 // A gate the audit runs and a rubric item close escapes too.
 for(const [n,feature,kind,ref] of [[2,'pinLayout','gate','model'],[3,'orientation','rubric','R-ORIENT-1']]){
  const escape=await record(feature);
  await executeTool('observation_resolve',resolve(job,escape.findings[0]));
  assert.deepEqual((await executeTool('escape_close',{...close,escapeId:'escape-'+n,prevention:{kind,ref}})).prevention,{kind,ref});
 }
 assert.deepEqual((await executeTool('part_next',{job})).escapes,{open:0,closed:3});
 const released=await executeTool('part_release',{job});
 assert.equal(released.released,true,released.next);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: no `PASS` line, then `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` and `31 !== 33`; exit code 1.

- [ ] **Step 7: Keep escapes in the ledger**

In `skills/pc-part-reconstruction/scripts/evidence-ledger.mjs`:

1. Replace

```js
const features=new Set(['type','contactGender','pinCount','pinLayout','keying','opening','position','orientation','pinout','dimensions','electrical','clearance','retention']);
```

with

```js
export const OBSERVATION_FEATURES=['type','contactGender','pinCount','pinLayout','keying','opening','position','orientation','pinout','dimensions','electrical','clearance','retention'];
const features=new Set(OBSERVATION_FEATURES);
```

2. Replace

```js
  if(!['observation','resolution','verification','budget'].includes(entry.type))throw Error('Unknown evidence ledger entry type');
```

with

```js
  if(!['observation','resolution','verification','budget','escape'].includes(entry.type))throw Error('Unknown evidence ledger entry type');
```

3. Replace `async function evidenceFiles(root,state,sourceIds=[],artifactFiles=[],required=false){` with:

```js
export async function evidenceFiles(root,state,sourceIds=[],artifactFiles=[],required=false){
```

4. Replace

```js
// build(entries, state) receives the on-disk ledger and workflow.json and returns {type, data, mutate?}.
// The optional mutate(state) is saved together with the new anchor, in one write.
async function appendLocked(root,build){
 return withLedgerLock(root,async()=>{
  const entries=await readLedger(root),stateFile=await confined(root,'workflow.json'),state=await json(stateFile);
  const integrity=anchorIssues(entries,state);
  if(integrity.length)throw Error(integrity.join('; ')+'; refusing to append');
  const payload=await build(entries,state);
  const body={sequence:entries.length+1,previousHash:entries.at(-1)?.entryHash??null,type:payload.type,createdAt:new Date().toISOString(),payload:payload.data};
  const entry={...body,entryHash:hash(JSON.stringify(body))};
  const file=await confined(root,ledgerName,false);await appendFile(file,JSON.stringify(entry)+'\n');
  payload.mutate?.(state);
  state.ledger={entries:entry.sequence,head:entry.entryHash};await save(stateFile,state);
  return entry;
 });
}
```

with

```js
// build(entries, state) receives the on-disk ledger and workflow.json and returns {type, data, mutate?}, or a list of
// them, chained in order and appended in one write. The optional mutate(state) is saved together with the new
// anchor, in one write. Returns the entry, or the list of entries for a list.
export async function appendLocked(root,build){
 return withLedgerLock(root,async()=>{
  const entries=await readLedger(root),stateFile=await confined(root,'workflow.json'),state=await json(stateFile);
  const integrity=anchorIssues(entries,state);
  if(integrity.length)throw Error(integrity.join('; ')+'; refusing to append');
  const built=await build(entries,state),payloads=Array.isArray(built)?built:[built];
  if(!payloads.length)throw Error('Nothing to append to the evidence ledger');
  const written=[];
  for(const payload of payloads){
   const body={sequence:entries.length+written.length+1,previousHash:(written.at(-1)??entries.at(-1))?.entryHash??null,type:payload.type,createdAt:new Date().toISOString(),payload:payload.data};
   written.push({...body,entryHash:hash(JSON.stringify(body))});
  }
  const file=await confined(root,ledgerName,false);await appendFile(file,written.map(entry=>JSON.stringify(entry)+'\n').join(''));
  for(const payload of payloads)payload.mutate?.(state);
  state.ledger={entries:written.at(-1).sequence,head:written.at(-1).entryHash};await save(stateFile,state);
  return Array.isArray(built)?written:written[0];
 });
}
```

Create `skills/pc-part-reconstruction/scripts/escapes.mjs`:

```js
// Escapes (spec §8.1 and §8.2): a defect that got past the workflow and was found afterwards, by the user, an agent or
// a gate. escape_record keeps it in the evidence ledger with its root cause, together with a linked observation
// defect on every interface it covers, so it blocks release as any open finding does and survives revisions.
// escape_close records the prevention, a gate, a test or a rubric item that would have caught the defect, confirmed by
// a reviewer who did not find it. An open escape fails the escapes gate. Fixing the model is separate: the linked
// findings close through observation_resolve with new evidence.
import {readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
import {confined, json} from './job-files.mjs';
import {OBSERVATION_FEATURES, appendLocked, evidenceFiles, readLedger, snapshot} from './evidence-ledger.mjs';
import {loadRubric} from './rubric.mjs';

export const ESCAPE_STEPS = ['registration', 'placement', 'landmark', 'component-shape', 'component-dimensions', 'inventory', 'knowledge', 'review', 'other'];
export const FOUND_BY = ['human', 'agent', 'gate'];
export const PREVENTION_KINDS = ['gate', 'test', 'rubric'];
// The check scripts a test prevention may name, relative to the repository root.
export const CHECK_DIRS = ['skills/pc-part-reconstruction/scripts', '.claude/hooks'];

// The escapes of a ledger in order, each with its closure or null. Both are ledger entries of type escape (decision
// D7): action record, written by escape_record, and action close, written by escape_close. A close entry is only
// counted when its sequence is after the record it names; an earlier one is ignored.
export function escapeState(entries) {
  const records = entries.filter(e => e.type === 'escape' && e.payload?.action === 'record');
  const closes = entries.filter(e => e.type === 'escape' && e.payload?.action === 'close');
  const closures = new Map();
  for (const close of closes) {
    const record = records.find(r => r.payload.id === close.payload.escapeId);
    if (record && close.sequence > record.sequence) closures.set(close.payload.escapeId, close.payload);
  }
  const escapes = records.map(r => ({...r.payload, closure: closures.get(r.payload.id) ?? null}));
  return {escapes, open: escapes.filter(e => !e.closure), closed: escapes.filter(e => e.closure)};
}

const ESCAPES_ACTION = 'Close each escape with escape_close: name the gate, test or rubric item that would have caught it, confirmed by a reviewer who did not find it. Fix the model separately and resolve its linked findings with observation_resolve';

// The escapes gate: an open escape blocks release. It never throws (spec §10): a ledger that cannot be read is an issue.
export async function escapesGate(root) {
  try {
    const state = escapeState(await readLedger(root));
    const issues = state.open.map(e => e.id + ': ' + (e.interfaceId ?? e.componentRef) + '/' + e.feature + ' found by ' + e.foundBy.type + ' ' + e.foundBy.id + ' — ' + e.description);
    return {id: 'escapes', status: issues.length ? 'fail' : 'pass', issues, action: ESCAPES_ACTION};
  } catch (e) {
    return {id: 'escapes', status: 'fail', issues: ['The escapes cannot be read: ' + e.message], action: ESCAPES_ACTION};
  }
}

// For part_next and handoff_export: how many escapes are open and closed. It never throws.
export async function escapeCounts(root) {
  try {
    const state = escapeState(await readLedger(root));
    return {open: state.open.length, closed: state.closed.length};
  } catch (e) {
    return {open: null, closed: null, error: e.message};
  }
}

const words = value => typeof value === 'string' && value.trim() !== '';

// escape_record: one escape entry, then one linked observation defect per covered interface, appended together.
// interfaceId names one interface; componentRef covers every interface of the job whose contract pins that component.
export async function escapeRecord(root, input) {
  const state = await json(await confined(root, 'workflow.json'));
  const asset = await json(await confined(root, state.files.asset));
  if ((input.interfaceId === undefined) === (input.componentRef === undefined)) throw Error('Give interfaceId, the interface with the defect, or componentRef, the component whose interfaces in this job all have it; not both');
  const interfaceIds = (asset.interfaces ?? []).filter(i => (input.interfaceId !== undefined ? i.id === input.interfaceId : i.component === input.componentRef)).map(i => i.id);
  if (!interfaceIds.length) throw Error(input.interfaceId !== undefined ? 'Unknown interface ID: ' + input.interfaceId : 'No interface of this job uses ' + input.componentRef);
  if (!OBSERVATION_FEATURES.includes(input.feature)) throw Error('Choose a socket feature: ' + OBSERVATION_FEATURES.join(', '));
  const found = input.foundBy;
  if (!found || typeof found !== 'object' || Array.isArray(found)) throw Error('foundBy must be a JSON object');
  if (!FOUND_BY.includes(found?.type) || !words(found?.id)) throw Error('foundBy must be {type: human|agent|gate, id}');
  if (!words(input.description)) throw Error('Describe the defect as it was found');
  const cause = input.rootCause;
  if (!ESCAPE_STEPS.includes(cause?.step) || !words(cause?.explanation)) throw Error('rootCause must be {step, explanation}, with step one of ' + ESCAPE_STEPS.join(', '));
  const evidence = await evidenceFiles(root, state, input.sourceIds ?? [], input.artifactFiles ?? []);
  const binding = await snapshot(root, state);
  const written = await appendLocked(root, entries => {
    const id = 'escape-' + (escapeState(entries).escapes.length + 1);
    const covers = input.interfaceId !== undefined ? {interfaceId: input.interfaceId} : {componentRef: input.componentRef};
    const escape = {action: 'record', id, ...covers, interfaceIds, feature: input.feature, foundBy: {type: found.type, id: found.id}, description: input.description, rootCause: {step: cause.step, explanation: cause.explanation}, evidence, binding};
    const linked = interfaceIds.map((interfaceId, k) => ({
      type: 'observation',
      data: {id: 'finding-' + (entries.length + 2 + k), interfaceId, feature: input.feature, verdict: 'defect', note: id + ': ' + input.description, evidence, binding, escapeId: id}
    }));
    return [{type: 'escape', data: escape}, ...linked];
  });
  return {escape: written[0].payload, findings: written.slice(1).map(e => e.payload.id), sequence: written[0].sequence};
}

// The test names of one check script: the first argument of every test(...) call, unescaped.
function testNames(text) {
  return [...text.matchAll(/\btest\(\s*(['"])((?:\\.|(?!\1)[^\\\n])*)\1/g)].map(m => m[2].replace(/\\(.)/g, '$1'));
}

// Where a prevention lives: a gate the audit runs on this job, a test in a check-*.mjs file, or a rubric item.
// Returns the extra fields to record, such as the file of a test; throws when the prevention does not exist.
async function preventionWhere(prevention, {gateIds, repoRoot}) {
  const {kind, ref} = prevention;
  if (kind === 'gate') {
    if (['escapes', 'findings'].includes(ref)) throw Error('prevention gate ' + ref + ' only reports defects already recorded; name a gate that checks the model, a test or a rubric item');
    if (!gateIds.includes(ref)) throw Error('prevention gate ' + ref + ' is not a gate the audit runs on this job; it runs ' + gateIds.join(', '));
    return {};
  }
  if (kind === 'rubric') {
    if (!(await loadRubric()).some(item => item.id === ref)) throw Error('prevention rubric item ' + ref + ' is not in references/review-rubric.json');
    return {};
  }
  for (const dir of CHECK_DIRS) {
    let files = [];
    try {
      files = (await readdir(path.join(repoRoot, dir))).filter(name => /^check-.*\.mjs$/.test(name)).sort();
    } catch {}
    for (const name of files) {
      if (testNames(await readFile(path.join(repoRoot, dir, name), 'utf8')).includes(ref)) return {file: dir + '/' + name};
    }
  }
  throw Error('prevention test "' + ref + '" is not a test in any check-*.mjs file; write the test first');
}

// escape_close: the prevention and its demonstration, confirmed by a reviewer who did not find the escape. gateIds:
// the gates the audit runs on this job; repoRoot: the repository whose check scripts a test prevention names.
export async function escapeClose(root, input, {gateIds, repoRoot}) {
  const state = await json(await confined(root, 'workflow.json'));
  const prevention = input.prevention;
  if (!PREVENTION_KINDS.includes(prevention?.kind) || !words(prevention?.ref)) throw Error('prevention must be {kind: gate|test|rubric, ref}: the gate, test or rubric item that would have caught the defect');
  const demonstration = input.demonstration;
  if (!words(demonstration?.note)) throw Error('demonstration needs a note on how the prevention catches the original defect');
  if (!words(input.reviewer) || !words(input.session)) throw Error('The closing reviewer needs reviewer and session');
  const where = await preventionWhere(prevention, {gateIds, repoRoot});
  const evidence = await evidenceFiles(root, state, [], demonstration.artifactFiles ?? []);
  const entry = await appendLocked(root, entries => {
    const escape = escapeState(entries).escapes.find(e => e.id === input.escapeId);
    if (!escape) throw Error('Unknown escape ' + input.escapeId + '; escape_record names them escape-<n>');
    if (escape.closure) throw Error(input.escapeId + ' is already closed; an escape closes once');
    if (escape.foundBy.id === input.reviewer) throw Error('The reviewer who closes ' + input.escapeId + ' must not be ' + input.reviewer + ', who found it');
    return {type: 'escape', data: {action: 'close', escapeId: input.escapeId, prevention: {kind: prevention.kind, ref: prevention.ref, ...where}, demonstration: {note: demonstration.note, evidence}, reviewer: {type: 'agent', id: input.reviewer, session: input.session}}};
  });
  return {...entry.payload, sequence: entry.sequence};
}
```

Now that `evidence-ledger.mjs` exports `appendLocked`, the escape test of Step 6 can import it to write a malformed escape. In `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`, replace `import {findings,readLedger,recordVerification} from './evidence-ledger.mjs';` with `import {findings,readLedger,recordVerification,appendLocked} from './evidence-ledger.mjs';`.

Run: `node skills/pc-part-reconstruction/scripts/check-workflow.mjs`
Expected: a last line that starts `27 workflow tests passed; all fixtures synthetic, no real fit approval.`; exit code 0. Every existing append still writes one entry.

- [ ] **Step 8: Add the `escapes` gate and the escape tools**

In `skills/pc-part-reconstruction/scripts/workflow.mjs`:

1. After `import {tieredConfigurationIssues,tieredInit,libraryReceiptIds,tieredReviewGate,tieredAppearanceGate,blocksRelease,tieredGates,tieredUnbuilt} from './tiered-gates.mjs';`, add:

```js
import {escapesGate} from './escapes.mjs';
```

2. After ` const memory=await openFindings(root,state,roots);gates.push(findingsGate(memory,tiered?blocksRelease:null));`, add:

```js
 // An escape stays open until escape_close records its prevention, even after its linked findings are resolved.
 gates.push(await escapesGate(root));
```

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`:

1. Replace `import {findings,recordObservation,resolveObservation,recordVerification,recordAcceptance,snapshot,extendBudget} from './evidence-ledger.mjs';` with:

```js
import {findings,recordObservation,resolveObservation,recordVerification,recordAcceptance,snapshot,extendBudget,OBSERVATION_FEATURES} from './evidence-ledger.mjs';
import {escapeRecord,escapeClose,escapeCounts,ESCAPE_STEPS} from './escapes.mjs';
```

2. Before the `part_verify` definition, add:

```js
 ['escape_record','Record an escape, a defect found after the workflow passed it, by the user, an agent or a gate: an escape entry in the evidence ledger with its root cause, and a linked observation defect on each interface it covers, which blocks release and caps the tier like any finding; record the user\'s observations with foundBy type human',{job,interfaceId:str('The interface with the defect'),componentRef:str('Instead of interfaceId: the component id@version whose interfaces in this job all have the defect'),feature:str(OBSERVATION_FEATURES.join('|')),foundBy:object('{type: human|agent|gate, id}: who found the defect'),description:str('The defect as it was found'),rootCause:object('{step, explanation}: step '+ESCAPE_STEPS.join('|')+', the workflow step that let the defect through, and how'),sourceIds:strings('Source receipt IDs that show the defect'),artifactFiles:strings('Job-relative files that show the defect')},['job','feature','foundBy','description','rootCause']],
 ['escape_close','Close an escape with its prevention, a gate the audit runs, a test in a check-*.mjs file or a review rubric item that would have caught the defect, and a note demonstrating it; called by a separate reviewer agent, never the one who found it. An open escape fails the escapes gate; fixing the model is separate: resolve the linked findings with observation_resolve',{job,escapeId:str('escape-N'),prevention:object('{kind: gate|test|rubric, ref}: a gate ID, a test name or a rubric item ID'),demonstration:object('{note, artifactFiles}: how the prevention catches the original defect, and the job-relative files that show it'),reviewer:str('Reviewer agent ID'),session:str('Review session ID')},['job','escapeId','prevention','demonstration','reviewer','session']],
```

3. After ` if(name==='observation_resolve')return resolveObservation(root,state,args);`, add:

```js
 if(name==='escape_record')return escapeRecord(root,args);
 if(name==='escape_close')return escapeClose(root,args,{gateIds:(await audit(root,state,roots)).gates.map(g=>g.id),repoRoot:roots.repoRoot});
```

4. In the `handoff_export` result, replace `report:compact(report),findings:memory.items,history:` with `report:compact(report),findings:memory.items,escapes:await escapeCounts(root),history:`.

5. In the `part_next` result, after `  openFindings:open.slice(0,limit).map(f=>({id:f.id,interfaceId:f.interfaceId,feature:f.feature,note:f.note,resolutionStale:!!f.resolution})),`, add:

```js
  escapes:await escapeCounts(root),
```

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, replace `'knowledge', 'appearance', 'findings', 'library', 'measured', 'rebuild', 'tiers']);` with `'knowledge', 'appearance', 'findings', 'escapes', 'library', 'measured', 'rebuild', 'tiers']);`.

In `skills/pc-part-reconstruction/references/agent-loop.md`:

1. After the bullet that starts `- From 2.0.0, a component_review verdict on housingProfile carries features`, add:

```markdown
- The review rubric, references/review-rubric.json (described in review-rubric.md), lists the questions a reviewer answers. part_review on target instance, and component_review from 2.0.0, take rubric: {<itemId>: <answer>} and refuse a verdict that leaves an applicable item unanswered. Print the items of a verdict with node skills/pc-part-reconstruction/scripts/rubric.mjs <target> <feature> and put them in the reviewer brief. part_review judges an interface with landmarks or a stated keying in a verdict of its own; symmetric parts may share one.
- escape_record keeps an escape, a defect found after the workflow passed it, in the evidence ledger: who found it (foundBy type human for the user, agent or gate), the root-cause step, and a linked observation defect on each interface it covers, given as interfaceId or as componentRef for every interface pinning that component. The linked defect blocks release and caps the tier like any finding, so the user's observation outweighs an agent's passing verdict. escape_close records the prevention, a gate the audit runs, a test in a check-*.mjs file or a rubric item, with a note demonstrating that it catches the defect; a reviewer agent who did not find the escape closes it. An open escape fails the escapes gate. Fixing the model is separate: resolve the linked findings with observation_resolve. part_next and handoff_export report escapes: {open, closed}.
```

2. In the Session memory paragraph, replace `stores observations, resolutions, verification records (part_verify, part_release and acceptance_record) and budget extensions.` with `stores observations, resolutions, verification records (part_verify, part_release and acceptance_record), budget extensions, and escapes and their closures (escape_record and escape_close).`

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `81 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.`; exit code 0.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `66 generator and build tests passed; all parts, components and sources are synthetic.`; exit code 0.

- [ ] **Step 9: Run every check, and look at the ASUS job**

Run the nine checks from Global Constraints.
Expected: 81, 27, 24, 44, 49, 21, 19, 66, 10, which is 341 in all.

Run: `node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/motherboard/asus-b650e-max-gaming-wifi-w`
Expected: exit code 0, with `"status": "needs_work"` and `"escapes": {"open": 0, "closed": 0}`. The repair queue still names the gates inventory, format, review, findings, library, measured and tiers. The new `escapes` gate passes, so the queue does not list it. The call writes no file in the job.

- [ ] **Step 10: Commit**

```bash
git add skills/pc-part-reconstruction/references/review-rubric.json skills/pc-part-reconstruction/references/review-rubric.md skills/pc-part-reconstruction/scripts/rubric.mjs skills/pc-part-reconstruction/scripts/escapes.mjs skills/pc-part-reconstruction/scripts/evidence-ledger.mjs skills/pc-part-reconstruction/scripts/workflow.mjs skills/pc-part-reconstruction/scripts/job-review.mjs skills/pc-part-reconstruction/scripts/library.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/check-library.mjs skills/pc-part-reconstruction/scripts/check-build.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs skills/pc-part-reconstruction/references/agent-loop.md
git commit -m "feat: escape_record and escape_close keep a defect the workflow let through with its root cause and prevention, an open escape blocks release, reviewers answer the review rubric, and a keyed part is judged alone"
```

### Task 12: Documentation

This task covers spec §9, the hook lists, and §11, the coverage line. It also states the frame-origin rule and the landmark gate in each instruction file an agent reads first. Tasks 2 to 11 have already added a tool bullet each to `references/agent-loop.md`. This task adds:
- `AGENTS.md`:
  - one paragraph on workflow-produced evidence: the reconstruction refusal, the blind observer, the frame origin, the landmark gate, the rubric and escapes;
  - the four new protected files in the hook sentence.
- `PC_ASSET_WORKFLOW.md`:
  - a short section, "Evidence from the workflow";
  - the coverage line, with the counts after Task 11.
- `SKILL.md`:
  - a routing bullet;
  - three essential constraints.
- `references/agent-loop.md`:
  - a frame-origin bullet and a landmark-gate bullet;
  - the four protected files in the Session memory hook list.
- `references/workflow.md`:
  - the new files of a tiered job;
  - an `Escapes` gate row and the landmark gate in the `Measured` row;
  - the rubric and the T0 landmark rule for tiered jobs;
  - the escape counts after release.

No check counts change. `check-agent-tools.mjs` reads `agent-loop.md`, and every tool is still named in it.

**Files:**
- Modify: `AGENTS.md`, `PC_ASSET_WORKFLOW.md`, `skills/pc-part-reconstruction/SKILL.md`, `skills/pc-part-reconstruction/references/agent-loop.md` and `skills/pc-part-reconstruction/references/workflow.md`.

**Interfaces:**
- Consumes: what Tasks 1 to 11 built, as their intros describe it, and the hook rules of Tasks 3, 4, 5 and 8.
- Produces: no code.

- [ ] **Step 1: `AGENTS.md`**

1. After the paragraph that starts `Generated jobs (target tiered) are built from part.json and pinned library components.`, add a blank line and this paragraph:

```markdown
Every position, orientation and dimension of a generated model comes from a workflow tool that records its evidence, never from an earlier model: a source of kind reconstruction is refused for any of them. photo_crop writes gridded crops. A separate observer agent, given crops only and never part.json, asset.json, renders or overlays, records blind marks with photo_observe. photo_register, placement_measure and photo_measure turn crop readings into registrations, placements and dimensions. From 2.0.0 a component's frame origin is the housing centre in the board plane, and at mid-height for a part inserted from the side, and every length comes from its sourced dimension table. The landmark gate compares each landmark of an instance, such as a missing pin, with the observer's mark. A miss fails the measured gate and says whether a 180° turn or mirrored numbering matches the photo; a landmark that is not observed, hidden or ambiguous leaves the orientation unknown, which blocks release. Reviewers answer the review rubric (skills/pc-part-reconstruction/references/review-rubric.json) and judge a part with landmarks or a keying in a verdict of its own. Record a defect found after the workflow passed it with escape_record, and every report from the user with foundBy type human. An open escape blocks release until escape_close names the gate, test or rubric item that would have caught it, confirmed by a reviewer who did not find it. See Workflow-produced evidence in skills/pc-part-reconstruction/references/agent-loop.md.
```

2. In the hook paragraph, replace `a tiered job's review.json (part_review) and review/renders.json (part_render), the workflow.json ledger anchor` with `a tiered job's review.json (part_review), review/renders.json (part_render), review/observations.json (photo_observe), registrations/*.json (photo_register), measurements/placements.json (placement_measure) and measurements/dimensions/*.json (photo_measure), the workflow.json ledger anchor`.

- [ ] **Step 2: `PC_ASSET_WORKFLOW.md`**

1. Before `## Start or resume`, add this section, followed by a blank line:

```markdown
## Evidence from the workflow
A generated model takes every position and dimension from a tool that records its evidence: gridded photo crops, blind marks by a separate observer agent, photo registrations checked against the observer's marks, measured placements, and component dimension tables that cite their drawings. An earlier model is never a source. The landmark gate checks the orientation of each keyed part against the observer's marks, and reviewers answer the review rubric. A defect found later, by the user or by an agent, is recorded as an escape. It blocks release until it is closed with the gate, test or rubric item that would have caught it. See [workflow-produced evidence](skills/pc-part-reconstruction/references/agent-loop.md#workflow-produced-evidence).
```

2. Replace `Current coverage includes 73 tool/persistence, 27 coordinator, 24 connector/evidence, 40 hook, 42 store/library, 18 geometry, 16 tier, 59 build and 10 viewer cases.` with `Current coverage includes 81 tool/persistence, 27 coordinator, 24 connector/evidence, 44 hook, 49 store/library, 21 geometry, 19 tier, 66 build and 10 viewer cases.`

- [ ] **Step 3: `SKILL.md`**

In `skills/pc-part-reconstruction/SKILL.md`:

1. After the bullet that starts `- For generated (tiered) jobs, part.json, part_build, library components, reviews and kind rules, read`, add:

```markdown
- For photo crops, blind observations, registrations, placements, photo measurements, landmarks, 2.0.0 components, the review rubric and escapes, read [workflow-produced evidence](references/agent-loop.md#workflow-produced-evidence).
```

2. After the bullet that starts `- Model actual cavities, contacts, keys and latches.`, add:

```markdown
- Take positions, orientations and dimensions only from cited sources and the workflow tools, never from an earlier model; a reconstruction source is refused. An observer agent marks landmarks and check points blind, on gridded crops only: never part.json, renders or overlays, and never with an author's ID or session.
- From 2.0.0 a component's frame origin is the housing centre in the board plane, and at mid-height for a part inserted from the side, and every length comes from its sourced dimension table. A keyed part's orientation counts only while the landmark gate passes; a landmark that is not observed, hidden or ambiguous leaves it unknown.
- Reviewers answer every review-rubric item that applies, and judge a part with landmarks or a keying in a verdict of its own. Record every defect found after the workflow passed it, including each user report, with escape_record; close it with escape_close only when a gate, test or rubric item would catch it.
```

- [ ] **Step 4: `agent-loop.md`**

In `skills/pc-part-reconstruction/references/agent-loop.md`:

1. After the bullet that starts `- placement_measure maps the four housing corners of one instance`, add:

```markdown
- A component's frame origin is the point its placement puts on the board. From 2.0.0 it is the housing centre in the board plane, and at mid-height for a part inserted from the side: the golden test refuses an outline from expected() that is not centred on it within the contact tolerance. The placement check, which compares an instance's position with the measured housing centre, and the landmark gate's 180° turn, which turns about the origin, both rely on it. A 1.0.0 component keeps its recorded origin, so a 2.0.0 version of an off-centre one, such as am5-socket or a rear I/O receptacle, moves its origin to the housing centre.
- The landmark gate, part of the measured gate, checks orientation. A component's landmarks are its visibly asymmetric points, {id, kind, localMm, view, toleranceMm}: mating.mjs declares them with landmarks(params), and a component inserted from the top with modelled contacts gets a missing_contact:<n> landmark at each gap. For each instance, the gate maps every landmark through the instance's placement and the registration of its view, top or rear, into the photo, and compares it with the latest photo_observe mark of "<interface ID> <landmark id>" on that photo. It passes within max(3 px, toleranceMm ÷ mm-per-px). A miss fails the measured gate and says whether a 180° turn, mirrored numbering or neither matches the photo. A landmark that is not observed, is hidden, has no registered photo of its view, or is ambiguous, because a turned or mirrored landmark also lands within the limit, is listed in the measured gate's unknowns without failing it. Its interface then lacks measured.landmarks, which T0 needs, so release stays blocked.
```

2. In the Session memory paragraph, replace `a tiered job's review.json (written by part_review) and review/renders.json (written by part_render), and writes inside released component versions.` with `a tiered job's review.json (written by part_review), review/renders.json (written by part_render), review/observations.json (photo_observe), registrations/*.json (photo_register), measurements/placements.json (placement_measure) and measurements/dimensions/*.json (photo_measure), and writes inside released component versions.`

- [ ] **Step 5: `workflow.md`**

In `skills/pc-part-reconstruction/references/workflow.md`:

1. In the tiered job's folder tree, after the line `  review/renders.json           part_render index of the current GLB's captures`, add:

```markdown
  review/crops/                 photo_crop gridded crops, listed in review/crops/index.json
  review/observations.json      written by photo_observe: the observer's blind marks
  review/overlays/              part_render mode overlay, <interface>-<registration>.png
  registrations/<id>.json       written by photo_register; a registration never changes
  measurements/placements.json  written by placement_measure: measured housing placements
  measurements/dimensions/      written by photo_measure, <name>.json; a measurement never changes
```

2. After the `| Findings |` row of the gate table, add:

```markdown
| Escapes | No open escape: escape_close has closed every escape_record entry with the gate, test or rubric item that would have caught it |
```

3. Replace the `| Measured |` row with:

```markdown
| Measured | Tiered: contacts sit on their component grid and mating frames match part.json placements, measured from the GLB; the generator's kind rules, such as the ATX rule, verify the outline and the positions that cite a form-factor standard; a position citing a placement_measure measurement matches it; each landmark lands on its blind photo_observe mark (the landmark gate), and one not observed, hidden or ambiguous is listed as unknown |
```

4. Replace `and open findings on T2 and T3 checks lower tiers instead of blocking.` with `and open findings on T2 and T3 checks lower tiers instead of blocking. part_review records an instance verdict only with answers to the review rubric, and judges an interface with landmarks or a stated keying in a verdict of its own. An interface whose component has landmarks reaches T0 only while the landmark gate passes.`

5. Replace `so also check part_next's findings gate.` with `so also check part_next's findings gate and its escapes counts.`

- [ ] **Step 6: Run every check, and check the statements**

Run the nine checks from Global Constraints.
Expected: 81, 27, 24, 44, 49, 21, 19, 66, 10, which is 341 in all, as after Task 11.

Run: `grep -L "landmark gate" AGENTS.md PC_ASSET_WORKFLOW.md skills/pc-part-reconstruction/SKILL.md skills/pc-part-reconstruction/references/agent-loop.md skills/pc-part-reconstruction/references/workflow.md`
Expected: no output, because every file states the landmark gate.

Run: `grep -L "housing centre in the board plane" AGENTS.md skills/pc-part-reconstruction/SKILL.md skills/pc-part-reconstruction/references/agent-loop.md`
Expected: no output, because each of these files states the frame-origin rule.

- [ ] **Step 7: Commit**

```bash
git add AGENTS.md PC_ASSET_WORKFLOW.md skills/pc-part-reconstruction/SKILL.md skills/pc-part-reconstruction/references/agent-loop.md skills/pc-part-reconstruction/references/workflow.md
git commit -m "docs: the instruction files state the workflow-produced evidence, the frame-origin rule, the landmark gate, the review rubric and escapes, list the new protected files, and update the coverage line"
```

### Task 13: Record the user's reports as `escape-1` and `escape-2`

This task starts the pilot, spec §12, Plan 4 item 2.1. The user found two defects in the ASUS model after the workflow had passed it, and each becomes an escape with `foundBy` human (spec §8.5):
- **TPM:** "the real board has 7 pins in the left column and 6 in the right; the model has 6 and 7".
  - The TPM position cites the e48523c registration. Its rotation, 90°, and `keyPosition` 14 cite no source.
  - Plan 3's instance review judged TPM in one verdict with TB_USB4_HEADER and F_PANEL. It counted "approximately 14 contacts" in two columns, not the pins in each column.
  - So the root-cause step is `landmark`: no step compared the header's gap, `missing_contact:14`, with the photo.
- **SATA6G_1 to SATA6G_4:** "modelled as plain boxes; the real receptacles have an L-shaped key and a latch at each end".
  - `sata-receptacle@1.0.0` draws the housing as a box, from photo crops and the e48523c reconstruction, with no supplier drawing.
  - Its `housingProfile` review passed "a compact wide-low rectangular box" without listing the housing features the photos show.
  - So the root-cause step is `component-shape`.

Deviation 13 gives the features the two escapes name.

The task changes no code, so the check counts stay at 341. It only appends to the job's ledger, through `escape_record`.

The ledger is append-only, so run each `escape_record` call once. A refused call exits with 1 and writes nothing; correct its input and run it again.

**Files:**
- Modify, through `escape_record` only: `jobs/motherboard/asus-b650e-max-gaming-wifi-w/evidence-ledger.jsonl` (seven entries, sequences 11 to 17) and the ledger anchor in its `workflow.json`.

**Interfaces:**
- Consumes:
  - `escape_record`, the `escapes` gate and the escape counts of `part_next` (Task 11);
  - the crop `review/crops/front-674-881-774-1021.png` (Task 2) and the close-ups of Plan 3's `part_render` in `review/closeups/`;
  - the job's photo receipts `front` and `side`.
- Produces:
  - `escape-1`, sequence 11, on TPM `orientation`, with its linked defect `finding-12`;
  - `escape-2`, sequence 13, on `sata-receptacle@1.0.0` `keying`, with the linked defects `finding-14` to `finding-17` on SATA6G_1 to SATA6G_4.
  - Task 15 checks that the landmark gate catches what escape-1 describes, and Task 18 closes both escapes.
  - The linked findings stay open, because the job is not rebuilt with the 2.0.0 components (Plan 5).

- [ ] **Step 1: Check the job before the escapes**

```bash
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/motherboard/asus-b650e-max-gaming-wifi-w | node -e "const r = JSON.parse(require('fs').readFileSync(0, 'utf8')).result; console.log(JSON.stringify({status: r.status, escapes: r.escapes, totalOpenFindings: r.totalOpenFindings, queue: r.repairQueue.map(q => q.gate + ':' + q.issueCount)}))"
```

Expected: `{"status":"needs_work","escapes":{"open":0,"closed":0},"totalOpenFindings":6,"queue":["inventory:1","format:1","review:3","findings:4","library:6","measured:145","tiers:116"]}`

Run: `wc -l jobs/motherboard/asus-b650e-max-gaming-wifi-w/evidence-ledger.jsonl`
Expected: `10`, followed by the path. So escape-1 becomes sequence 11.

- [ ] **Step 2: Look at what the escapes cite**

Open these files with the Read tool:
- `review/crops/front-674-881-774-1021.png` in the job: the front photo shows the TPM header with 7 pins in its left column and 6 in its right, the gap at the lower right.
- `review/closeups/TPM-mating_face.png`: the model shows 6 contacts in its left column and 7 in its right.
- `review/closeups/SATA6G_1-oblique.png` and `review/closeups/SATA6G_3-oblique.png`: each receptacle is a plain black box with an opening on top, with no key and no latch.

- [ ] **Step 3: Record `escape-1`**

```bash
echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","interfaceId":"TPM","feature":"orientation","foundBy":{"type":"human","id":"user"},"description":"the real board has 7 pins in the left column and 6 in the right; the model has 6 and 7","rootCause":{"step":"landmark","explanation":"The TPM position cites the e48523c registration, and its rotation of 90 degrees and keyPosition 14 cite no source. No step compared the header gap, missing_contact:14, with the front photo, and the review judged TPM in one verdict with TB_USB4_HEADER and F_PANEL, counting about 14 contacts in two columns instead of the pins in each column."},"sourceIds":["front"],"artifactFiles":["review/crops/front-674-881-774-1021.png","review/closeups/TPM-mating_face.png"]}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call escape_record --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? JSON.stringify({id: r.escape.id, interfaceIds: r.escape.interfaceIds, findings: r.findings, sequence: r.sequence}) : o.error)"
```

Expected: `{"id":"escape-1","interfaceIds":["TPM"],"findings":["finding-12"],"sequence":11}`

The linked finding takes its id from its ledger sequence, 12.

- [ ] **Step 4: Record `escape-2`**

```bash
echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","componentRef":"sata-receptacle@1.0.0","feature":"keying","foundBy":{"type":"human","id":"user"},"description":"modelled as plain boxes; the real receptacles have an L-shaped key and a latch at each end","rootCause":{"step":"component-shape","explanation":"sata-receptacle@1.0.0 draws the housing as a rectangular box, from photo crops and the e48523c reconstruction, with no supplier drawing. Its housingProfile review passed a compact wide-low rectangular box without listing the housing features the photos show, so neither the L-shaped key nor the two latches was checked against a node of the model."},"sourceIds":["front","side"],"artifactFiles":["review/closeups/SATA6G_1-oblique.png","review/closeups/SATA6G_3-oblique.png"]}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call escape_record --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? JSON.stringify({id: r.escape.id, componentRef: r.escape.componentRef, interfaceIds: r.escape.interfaceIds, findings: r.findings, sequence: r.sequence}) : o.error)"
```

Expected: `{"id":"escape-2","componentRef":"sata-receptacle@1.0.0","interfaceIds":["SATA6G_1","SATA6G_2","SATA6G_3","SATA6G_4"],"findings":["finding-14","finding-15","finding-16","finding-17"],"sequence":13}`

`componentRef` covers the four interfaces of the job that pin `sata-receptacle@1.0.0`, in asset order.

- [ ] **Step 5: Check the ledger and the gates**

```bash
node -e "for (const line of require('fs').readFileSync('jobs/motherboard/asus-b650e-max-gaming-wifi-w/evidence-ledger.jsonl', 'utf8').trim().split('\n').slice(10)) { const e = JSON.parse(line), p = e.payload; console.log([e.sequence, e.type, p.action ?? p.verdict, p.id, p.escapeId, p.interfaceId ?? p.componentRef, p.feature].filter(Boolean).join(' ')); }"
```

Expected:

```
11 escape record escape-1 TPM orientation
12 observation defect finding-12 escape-1 TPM orientation
13 escape record escape-2 sata-receptacle@1.0.0 keying
14 observation defect finding-14 escape-2 SATA6G_1 keying
15 observation defect finding-15 escape-2 SATA6G_2 keying
16 observation defect finding-16 escape-2 SATA6G_3 keying
17 observation defect finding-17 escape-2 SATA6G_4 keying
```

Run the `part_next` command of Step 1 again.
Expected: `{"status":"needs_work","escapes":{"open":2,"closed":0},"totalOpenFindings":11,"queue":["inventory:1","format:1","review:3","findings:9","escapes:2","library:6","measured:145","tiers:116"]}`

What changed:
- **escapes:** the gate fails with the two escapes, `escape-1: TPM/orientation found by human user — …` and `escape-2: sata-receptacle@1.0.0/keying found by human user — …`.
- **findings:** the gate's issues go from 4 to 9. `orientation` is a T0 feature and `keying` a T1 feature, so their linked defects block release, whatever the agent verdicts in `review.json` say (deviation 12).
- **tiers:** the gate keeps its 116 issues. TPM and SATA6G_1 to SATA6G_4 were already below T0:
  - TPM needs `measured.landmarks`;
  - each SATA receptacle needs `socket.housingProfile` and `socket.matingFace`.

- [ ] **Step 6: Run every check**

Run the nine checks from Global Constraints.
Expected: 81, 27, 24, 44, 49, 21, 19, 66, 10, which is 341 in all, as after Task 11. The checks are synthetic and do not read the job.

- [ ] **Step 7: Commit**

Run: `git status --short`
Expected: only ` M jobs/motherboard/asus-b650e-max-gaming-wifi-w/evidence-ledger.jsonl` and ` M jobs/motherboard/asus-b650e-max-gaming-wifi-w/workflow.json`.

```bash
git add jobs/motherboard/asus-b650e-max-gaming-wifi-w/evidence-ledger.jsonl jobs/motherboard/asus-b650e-max-gaming-wifi-w/workflow.json
git commit -m "feat: the ASUS job records the user's TPM and SATA reports as escape-1 and escape-2, with their root causes and linked defects"
```

### Task 14: Register the front photo with the ATX hole cross-check

This task is spec §12, Plan 4 item 2.3, with decision D4 and deviations 1 and 14. It registers the ASUS photo `front` onto the board top as `registrations/front-top.json`, which the landmark gate of Task 15 needs. The work follows Task 4's order:
1. **You, the author, read the board edges** on gridded crops (Step 2).
   - The registration points are the four board corners, where the edges meet.
   - Their board positions come from `lib:atx-specification-2-2` §3.1: a board 12 in wide by 9.6 in deep, as the kind rule's `ATX.boardIn` has it (deviation 14).
   - The rear I/O cover hides the corner at the top left of the photo, so that corner comes from the two edges and is not seen.
2. **A separate observer agent marks every mounting hole it can see** (Step 3).
   - It works from crops it makes itself with `photo_crop`, which needs only a pixel box.
   - It is never given part.json, asset.json, renders, overlays or the expected hole positions.
3. **You register the photo** (Step 5).
   - The check points are every ATX hole the kind rule gives, from `atxHoleCentres`, less only the holes the observer recorded as hidden.
   - The tool accepts the registration only if each check point lands within `max(2 px, 0.25 mm)` of an observation of its own.
4. **For information only, you compare the new registration with the old one** (Step 6), the e48523c registration that part.json's `top-photo` view still holds inline. The comparison is never evidence, and no file records it.

part.json does not change. Its `top-photo` view keeps its inline registration, so the model, the manifest and the gates stay as they are, apart from one thing: the landmark gate reads `registrations/` directly. Its 13 landmarks, one for each header with a gap, TPM among them, go from "has no registered top photo" to "not observed". They stay in the measured gate's unknowns until Task 15.

The checks stay at 341.

**Files:**
- Create, through the tools only, in `jobs/motherboard/asus-b650e-max-gaming-wifi-w/`:
  - `registrations/front-top.json` (`photo_register`);
  - `review/observations.json` (`photo_observe`);
  - new crops in `review/crops/`, and their entries in `review/crops/index.json` (`photo_crop`).
- Scratch: `/tmp/front-top-request.mjs` and `/tmp/front-top-compare.mjs`, written with the Write tool and deleted in Step 9.

**Interfaces:**
- Consumes:
  - `photo_crop` (Task 2), `photo_observe` (Task 3), `photo_register` (Task 4) and the landmark gate (Task 6);
  - `ATX`, `INCH_MM` and `atxHoleCentres` from `generators/motherboard/kind-rules.mjs`;
  - `homography` and `projectPoint` from `generators/shared/appearance.mjs`.
- Produces:
  - `registrations/front-top.json`: `{id: 'front-top', sourceId: 'front', target: 'top', points, homography, mmPerPx, crossCheck, author, status: 'accepted'}`, with the author stamp `pilot-author` in session `plan4-task14-register`;
  - the observer's `mounting-hole` observations, stamped `pilot-observer` in session `plan4-task14-holes`. Task 15's observer must not use the author's id or session either.

- [ ] **Step 1: Check the landmark gate before the registration**

```bash
node --input-type=module -e "import {readFileSync} from 'node:fs'; import {audit} from './skills/pc-part-reconstruction/scripts/workflow.mjs'; import {resolveRoots} from './skills/pc-part-reconstruction/scripts/roots.mjs'; const job = 'jobs/motherboard/asus-b650e-max-gaming-wifi-w'; const report = await audit(job, JSON.parse(readFileSync(job + '/workflow.json', 'utf8')), resolveRoots()); const measured = report.gates.find(g => g.id === 'measured'); console.log(measured.issues.length + ' issues; ' + measured.unknowns.filter(u => u.includes(' landmark ')).length + ' landmark unknowns'); console.log(measured.unknowns.filter(u => u.startsWith('TPM landmark')).join('\n'))"
```

Expected:

```
145 issues; 13 landmark unknowns
TPM landmark missing_contact:14 has no registered top photo; register one with photo_register
```

- [ ] **Step 2: Read the board edges**

Crop two places of each edge:

```bash
for box in 340,92,400,122 1500,92,1560,122 272,1150,302,1210 272,1700,302,1760 1698,150,1728,210 1698,1500,1728,1560 300,1876,360,1906 1040,1876,1100,1906; do echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","sourceId":"front","boxPx":['$box']}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call photo_crop --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? r.file + ' grid ' + r.gridStepPx + ' scale ' + r.scale : o.error)"; done
```

Expected: eight lines, from `review/crops/front-340-92-400-122.png grid 5 scale 8` to `review/crops/front-1040-1876-1100-1906.png grid 5 scale 8`.

Open each crop with the Read tool. In the board frame the rear edge is x = 0, the left edge of the photo, and the rear I/O end is z = 0, the top of the photo. Read where each edge lies, halfway between the white background and the grey board:

| Edge | Crops | Reading, full-image px |
|---|---|---|
| Rear (left) | `front-272-1150-302-1210.png`, `front-272-1700-302-1760.png` | x = 286.5: white to x = 285, a light column, then the board from x = 287 |
| Front (right) | `front-1698-150-1728-210.png`, `front-1698-1500-1728-1560.png` | x = 1714 |
| Rear I/O end (top) | `front-340-92-400-122.png`, `front-1500-92-1560-122.png` | y = 107.5: white to y = 106, a light row, then the board from y = 108 |
| Slot end (bottom) | `front-300-1876-360-1906.png`, `front-1040-1876-1100-1906.png` | y = 1892: the board, with a darker line along its edge, then white from y = 1892 |

Each edge reads the same in both of its crops, so the photo is square to the board. If you read an edge more than 0.5 px from the table, put your reading into `edges` in Step 5's script. The `mmPerPx` of Step 5 and the comparison of Step 6 then differ from the values given there.

- [ ] **Step 3: The observer marks the mounting holes**

Dispatch a fresh general-purpose agent with the brief below. It must not be you, and it has no other context. The brief's first line is for you: stop at this step. The controller sends the observer the rest of the brief.

````markdown
Stop here and report to the controller; the controller dispatches this agent and resumes you with its result.

You are the observer for a registration check of a motherboard photo. Mark where the board's mounting holes are in the photo `front` of the job `jobs/motherboard/asus-b650e-max-gaming-wifi-w`. Your observer ID is `pilot-observer` and your session `plan4-task14-holes`.

Rules, which keep your marks independent of the model:
- Work from the repository root, `Mega_PC_Assistant/`.
- Use only two tools, through `node skills/pc-part-reconstruction/scripts/agent-tools.mjs call <tool> --input -`:
  - `photo_crop`, to make gridded crops;
  - `photo_observe`, to record marks.
- With the Read tool, open only the PNG crops that `photo_crop` returns to you.
- Open no other file: not part.json, asset.json, model.glb, inventory.json, knowledge.json, renders, close-ups, overlays, registrations, other crops, plans or specs. Do not search the repository.
- Every pixel is a full-image pixel of the 2000 x 2000 px photo. The crop's grid labels give them.

Steps:
1. Crop the four quadrants of the photo, `[0,0,1000,1000]`, `[1000,0,2000,1000]`, `[0,1000,1000,2000]` and `[1000,1000,2000,2000]`, and look at each one:
   `echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","sourceId":"front","boxPx":[0,0,1000,1000]}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call photo_crop --input -`
   The result's `file` is the crop, such as `review/crops/front-0-0-1000-1000.png` inside the job directory.
2. Find every mounting hole. A mounting hole is a plated through-hole about 23 px across, with a wide metal ring, through which a chassis standoff screw goes. An ATX board has up to nine. These are not mounting holes:
   - the M.2 standoff holes, which are smaller and labelled with a length such as 2242, 2260, 2280 or 22110;
   - the screws of the CPU socket, the heatsinks and the covers.
3. For each mounting hole, crop a box of about 40 x 40 px around it, and read the centre of its white through-hole to 0.5 px. Record it:
   `echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","sourceId":"front","subject":"mounting-hole","imagePx":[<x>,<y>],"crop":"<the crop file>","observer":"pilot-observer","session":"plan4-task14-holes"}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call photo_observe --input -`
4. If you can see where a mounting hole is but cannot see its centre, because a part or a cover hides it, record it with `"hidden":"<where it is, in full-image px, and what covers it>"` in place of `imagePx`.

Each `photo_observe` call records one mark, and a mark cannot be taken back, so record each hole once. A refused call records nothing: correct the request and run it again.

Report one line per mark: its `id`, its `imagePx` or hidden reason, and its crop. Then say how many holes you marked and how many you recorded as hidden.
````

The scratch run of this plan found nine marks and no hidden hole. With the scratch observer's marks:
- (346, 1796), (347, 1067) and (481, 145) on the left;
- (1253, 1794.5), (1253, 1067) and (1254, 145.5) in the middle;
- (1676.5, 1795.5), (1676, 1067) and (1676.5, 145.5) on the right.

The real observer's marks may differ by a pixel.

- [ ] **Step 4: Check the marks**

```bash
node -e "const all = JSON.parse(require('fs').readFileSync('jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/observations.json', 'utf8')).observations.filter(o => o.subject === 'mounting-hole'); console.log(all.filter(o => o.imagePx).length + ' marked, ' + all.filter(o => o.hidden !== undefined).length + ' hidden'); for (const o of all) console.log(o.id + ' ' + (o.imagePx ? JSON.stringify(o.imagePx) : 'hidden: ' + o.hidden) + ' ' + o.crop + ' ' + o.observer.id + '/' + o.observer.session)"
```

Expected: `9 marked, 0 hidden`, then one line per mark with `pilot-observer/plan4-task14-holes`.

Decision rules:
- **A hole recorded as hidden:** its reason says where it is. Under Step 2's edges, the kind rule's holes land near:
  - A (346, 1795), C (346, 1067), F (480, 145);
  - G (1253, 1795), H (1253, 1067), J (1253, 145);
  - K (1677, 1795), L (1677, 1067), M (1677, 145).

  Name the hole each hidden mark describes on Step 5's command line, so that it is dropped from the check points. If a reason does not tell you which hole it is, stop and report to the controller.
- **Fewer marks than nine, and none hidden:** the observer missed a hole. Step 5 would refuse the registration, because two check points would share one mark. The controller resumes the observer with: "You recorded N mounting holes; an ATX board has up to nine. Look again at all four quadrants, and mark each further mounting hole you find, or record it as hidden." The controller never says where a hole is.
- **A mark that is not an ATX hole,** such as an M.2 standoff, does no harm: each check point takes the observation nearest to it.

- [ ] **Step 5: Register the photo**

Write this script to `/tmp/front-top-request.mjs` with the Write tool:

```js
// The photo_register request for registrations/front-top.json of the ASUS job (Plan 4, Task 14). Run it from the
// repository root: node /tmp/front-top-request.mjs [<letter of a hole the observer recorded as hidden> ...]
// The four registration points are the board corners, where the board edges read on the Step 2 crops meet; their
// board positions are the 12 x 9.6 in board of ATX 2.2 section 3.1, as the kind rule's ATX.boardIn has it. The
// check points are every ATX hole the kind rule gives for that board, less the hidden ones named on the command line.
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const {ATX, INCH_MM, atxHoleCentres} = await import(pathToFileURL(path.resolve('generators/motherboard/kind-rules.mjs')).href);
const SOURCE = 'lib:atx-specification-2-2';
const mm = value => Math.round(value * 1e6) / 1e6;
const width = mm(INCH_MM * ATX.boardIn.width), depth = mm(INCH_MM * ATX.boardIn.depth);

// The board edges in full-image px of the front photo, read in Step 2.
const edges = {rear: 286.5, front: 1714, io: 107.5, slot: 1892};

// In the board frame the rear edge is x = 0 (the left edge of the photo), the front edge x = width, the rear I/O
// end z = 0 (the top of the photo) and the slot end z = depth. The corners go around the board in that order.
const corner = (name, imagePx, boardMm) => ({
  name, imagePx, boardMm, sourceId: SOURCE,
  locator: '3.1 Board Size p. 9, 12 in wide by 9.6 in deep: the ' + name.replace(/-/g, ' ') + ' corner at (' + boardMm.join(', ') + ') mm'
});
const points = [
  corner('rear-io', [edges.rear, edges.io], [0, 0]),
  corner('front-io', [edges.front, edges.io], [width, 0]),
  corner('front-slot', [edges.front, edges.slot], [width, depth]),
  corner('rear-slot', [edges.rear, edges.slot], [0, depth])
];

const hidden = new Set(process.argv.slice(2));
const unknown = [...hidden].filter(letter => !(letter in ATX.holesIn));
if (unknown.length) throw Error('Not an ATX hole letter: ' + unknown.join(', ') + '; the kind rule gives ' + Object.keys(ATX.holesIn).join(', '));
const checkPoints = Object.entries(atxHoleCentres({rearEdgeMm: 0, slotEdgeMm: depth}))
  .filter(([letter]) => !hidden.has(letter))
  .map(([letter, centre]) => ({
    name: 'hole-' + letter, boardMm: centre.map(mm), sourceId: SOURCE,
    locator: '3.2 Table 2 p. 9 and Figure 3 p. 12: hole ' + letter + ' at (' + ATX.holesIn[letter].join(', ') + ') in from datum hole A, which is 0.4 in from the rear edge and 0.65 in from the slot-end edge'
  }));

console.log(JSON.stringify({
  job: 'jobs/motherboard/asus-b650e-max-gaming-wifi-w', id: 'front-top', sourceId: 'front', target: 'top',
  points, checkPoints, author: 'pilot-author', session: 'plan4-task14-register'
}));
```

Run it, adding the letters of any hidden holes from Step 4 after the script name:

```bash
node /tmp/front-top-request.mjs | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call photo_register --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; if (!o.ok) { console.log(o.error); process.exit(1); } const c = r.crossCheck; console.log(JSON.stringify({id: r.id, status: r.status, mmPerPx: r.mmPerPx, interpolationErrorPx: r.interpolationErrorPx, limitPx: c.limitPx, passed: c.passed, checkPoints: c.points.length})); console.log('RMS ' + c.rmsPx + ' px, max ' + c.maxPx + ' px at ' + c.maxAt); for (const p of c.points) console.log(p.name + ' ' + p.observationId + ' ' + p.errorPx)"
```

Expected first line: `{"id":"front-top","status":"accepted","mmPerPx":0.17081,"interpolationErrorPx":0,"limitPx":2,"passed":true,"checkPoints":9}`

What the first line shows:
- **The scale:** the four corners give 5.8542 px/mm across the board and 5.8547 px/mm along it, so `mmPerPx` is 0.17081 at their centroid.
- **No perspective:** the corners form a rectangle in the photo, so the fit has no perspective and `interpolationErrorPx` is 0.
- **The limit:** 0.25 mm is 1.46 px, so the 2 px floor applies.

The other lines depend on the observer's marks. In the scratch run they were `RMS 0.8972 px, max 1.2671 px at hole-J`, and then one line per hole, from `hole-A obs-1 0.6607` to `hole-M obs-9 0.885`. Each hole is matched to an observation of its own, within 2 px.

If the tool refuses:
- **`Registration front-top misses its check points: …`:** stop and report the message to the controller.
  - Do not change the edge readings or drop a check point to make it pass. The check points are the independent test of those readings.
  - Without the registration, the landmark gate keeps TPM unknown, and Task 15 cannot run its TPM check.
- **`… matches obs-<n> to both hole-<A> and hole-<B> …`:** apply Step 4's rule for a missed hole.
- **`Registration front-top already exists …`:** a registration never changes. Check that `registrations/front-top.json` is the one this step made, and go on.

- [ ] **Step 6: Compare with the old registration, for information only**

Write this script to `/tmp/front-top-compare.mjs` with the Write tool:

```js
// For information only, never as evidence (spec §12): how far the e48523c registration, the inline registration of
// part.json's top-photo view, puts each ATX hole from registrations/front-top.json, and from the observer's mark of
// it. Each registration places the holes in its own board frame. Run it from the repository root:
// node /tmp/front-top-compare.mjs
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const load = file => import(pathToFileURL(path.resolve(file)).href);
const {homography, projectPoint} = await load('generators/shared/appearance.mjs');
const {atxHoleCentres} = await load('generators/motherboard/kind-rules.mjs');
const job = 'jobs/motherboard/asus-b650e-max-gaming-wifi-w';
const view = JSON.parse(readFileSync(job + '/part.json', 'utf8')).appearance.views.find(v => v.id === 'top-photo');
const old = homography(view.registration.boardMm, view.registration.imagePx);
const holes = atxHoleCentres({rearEdgeMm: 0, slotEdgeMm: view.registration.boardMm[2][1]});
const current = JSON.parse(readFileSync(job + '/registrations/front-top.json', 'utf8'));
const rows = current.crossCheck.points.map(point => {
  const [u, v] = projectPoint(old, holes[point.name.slice('hole-'.length)]);
  return {name: point.name, fromNew: Math.hypot(u - point.expectedPx[0], v - point.expectedPx[1]), fromMark: Math.hypot(u - point.observedPx[0], v - point.observedPx[1])};
});
const rms = key => Math.sqrt(rows.reduce((sum, row) => sum + row[key] ** 2, 0) / rows.length);
const largest = key => rows.reduce((a, b) => (b[key] > a[key] ? b : a));
for (const key of ['fromNew', 'fromMark']) {
  const top = largest(key);
  console.log(key === 'fromNew' ? 'old registration vs front-top:' : 'old registration vs the marks:', 'RMS', rms(key).toFixed(2), 'px, max', top[key].toFixed(2), 'px at', top.name);
}
```

Run: `node /tmp/front-top-compare.mjs`

Expected:
- With Step 2's edges and nine check points, the first line is `old registration vs front-top: RMS 1.21 px, max 1.76 px at hole-K`.
- The second line depends on the marks. In the scratch run it was `old registration vs the marks: RMS 1.37 px, max 2.06 px at hole-J`.

Put both lines in your report to the controller as information. They are not evidence: do not cite them, and do not write them into any file of the job.

- [ ] **Step 7: Check the landmark gate after the registration**

Run the command of Step 1 again.
Expected:

```
145 issues; 13 landmark unknowns
TPM landmark missing_contact:14 not observed
```

Run: `node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/motherboard/asus-b650e-max-gaming-wifi-w | node -e "const r = JSON.parse(require('fs').readFileSync(0, 'utf8')).result; console.log(JSON.stringify({status: r.status, escapes: r.escapes, totalOpenFindings: r.totalOpenFindings, queue: r.repairQueue.map(q => q.gate + ':' + q.issueCount)}))"`
Expected, unchanged since Task 13: `{"status":"needs_work","escapes":{"open":2,"closed":0},"totalOpenFindings":11,"queue":["inventory:1","format:1","review:3","findings:9","escapes:2","library:6","measured:145","tiers:116"]}`

- [ ] **Step 8: Run every check**

Run the nine checks from Global Constraints.
Expected: 81, 27, 24, 44, 49, 21, 19, 66, 10, which is 341 in all.

- [ ] **Step 9: Delete the scratch scripts, and commit**

Run: `rm /tmp/front-top-request.mjs /tmp/front-top-compare.mjs`

Run: `git status --short`
Expected, in the job directory only:
- ` M` for `review/crops/index.json`;
- `??` for `registrations/`, `review/observations.json` and the new crops: Step 2's eight, the observer's four quadrants and one per hole.

```bash
git add jobs/motherboard/asus-b650e-max-gaming-wifi-w/registrations jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/observations.json jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/crops
git commit -m "feat: the ASUS front photo is registered as front-top from the ATX 2.2 board corners, accepted by the cross-check with a blind observer's marks of the ATX mounting holes"
```

### Task 15: Blind landmark observations and the landmark gate on TPM and CHA_FAN2–4

This task is spec §12, Plan 4 item 2.2, with decision D6 and deviation 5. A blind observer marks four landmarks on the front photo, and the workflow then judges each one against the model:
- **TPM:** the gap of the header, the derived landmark `missing_contact:14` of `pin-header@1.0.0`.
  - The landmark gate maps the modelled gap through `front-top` to px (719.0, 917.5), at the top of the left column.
  - The front photo shows the gap at the bottom of the right column. A 180° turn of the instance puts the gap at (730.7, 987.5). Mirrored numbering puts it at (730.7, 917.5).
  - So the gate must fail TPM and name the 180° turn, which is what escape-1 reports.
- **CHA_FAN2, CHA_FAN3 and CHA_FAN4:** the friction ramp of each fan header. These are open findings 2 (a defect), 7 and 8 (unknowns), all on `orientation`.
  - The released 1.0.0 fan headers declare no landmark (deviation 5).
  - `/tmp/fan-ramps.mjs` therefore treats the centre of each instance's `friction-ramp` node in `model.glb` as a `polarizing_wall` landmark, and judges it with the gate's own `judgeLandmark`.
  - This plan gives a decision rule for the result, not a predicted result: whether the photo shows the ramp is for the observer to say. Plan 3's reviewer found that the top-down photo does not show it.

The observer is the agent ID of Task 14, `pilot-observer`, in a new session, `plan4-task15-landmarks`. It is never given part.json, asset.json, renders, overlays, the registration or the crop of Task 2: the controller's own check crop, `front-674-881-774-1021.png`, stays with the controller.

Effect on the ASUS job:
- The measured gate gains the TPM failure: 146 issues, and 12 landmark unknowns instead of 13.
- The tiers gate keeps its 116 issues. TPM was below T0 already, and now `measured.landmarks` has failed rather than being unknown.
- Each fan header changes the ledger only through the decision rule of Step 5.

The checks stay at 341.

**Files:**
- Modify, through the tools only, in `jobs/motherboard/asus-b650e-max-gaming-wifi-w/`:
  - `review/observations.json` (`photo_observe`);
  - new crops in `review/crops/` and `review/crops/index.json` (`photo_crop`);
  - `evidence-ledger.jsonl` and the `workflow.json` anchor, only through `observation_resolve` or `observation_record` in Step 5.
- Scratch: `/tmp/fan-ramps.mjs`, written with the Write tool and deleted in Step 8.

**Interfaces:**
- Consumes:
  - the landmark gate, `judgeLandmark`, `landmarkPoints` and `readRegistrations` (Task 6);
  - `registrations/front-top.json` (Task 14);
  - `readGeometry` and `bounds` (`glb-reader.mjs`), `placementMatrix` (`measured-checks.mjs`), and `invertRigid` and `transformPoint` (`transform.mjs`);
  - `readObservations` and `observationsOf` (Task 3), `resolveComponent` (`library.mjs`) and `resolveRoots` (`roots.mjs`);
  - `observation_resolve` and `observation_record`.
- Produces:
  - the observations `TPM missing_contact:14` and `CHA_FAN<n> polarizing_wall`, stamped `pilot-observer` in session `plan4-task15-landmarks`;
  - the landmark gate's failure on TPM, which Task 18 cites to close escape-1;
  - for each fan header, whatever Step 5's rule records.

- [ ] **Step 1: Check the landmarks before the observations**

Run the command of Task 14, Step 1.
Expected:

```
145 issues; 13 landmark unknowns
TPM landmark missing_contact:14 not observed
```

Write this script to `/tmp/fan-ramps.mjs` with the Write tool:

```js
// Plan 4, Task 15 (deviation 5): the friction ramps of CHA_FAN2, CHA_FAN3 and CHA_FAN4 against the observer's latest
// mark of "<ID> polarizing_wall" on each registered top photo. The released pin-header@1.0.0 declares no landmark
// for its ramp, so this treats the centre of each instance's friction-ramp node in model.glb as a polarizing_wall
// landmark, with a tolerance of half the contact pitch, and judges it with the landmark gate's own judgeLandmark:
// a miss names a 180° turn, mirrored numbering or neither; a hit that a turn or a mirror also explains is unknown.
// It writes nothing. Run it from the repository root: node /tmp/fan-ramps.mjs
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const load = file => import(pathToFileURL(path.resolve('skills/pc-part-reconstruction/scripts', file)).href);
const {readGeometry, bounds} = await load('glb-reader.mjs');
const {placementMatrix} = await load('measured-checks.mjs');
const {invertRigid, transformPoint} = await load('transform.mjs');
const {resolveComponent} = await load('library.mjs');
const {resolveRoots} = await load('roots.mjs');
const {judgeLandmark, landmarkPoints, readRegistrations} = await load('landmarks.mjs');
const {readObservations, observationsOf} = await load('observations.mjs');

const job = 'jobs/motherboard/asus-b650e-max-gaming-wifi-w';
const read = file => JSON.parse(readFileSync(path.join(job, file), 'utf8'));
const state = read('workflow.json'), part = read('part.json');
const geometry = readGeometry(readFileSync(path.join(job, 'model.glb')));
const problems = [];
const registrations = await readRegistrations(job, state, problems);
const observations = await readObservations(job);
if (problems.length) console.log('registrations: ' + problems.join('; '));
// The centre of a named node of model.glb, in board millimetres.
const centreMm = name => {
  const node = geometry.byName.get(name);
  if (!node) throw Error(name + ' is not a node of model.glb');
  return bounds(geometry.vertices(node)).center.map(v => v * 1000);
};
for (const id of ['CHA_FAN2', 'CHA_FAN3', 'CHA_FAN4']) {
  const instance = part.instances.find(i => i.id === id);
  const component = await resolveComponent({libraryRoot: resolveRoots().libraryRoot, jobRoot: job}, instance.component);
  const outlineMm = component.mating.expected(structuredClone(instance.params)).outlineMm;
  const [pin1, pin2] = [centreMm(id + '/pin1'), centreMm(id + '/pin2')];
  const landmark = {
    id: 'polarizing_wall', kind: 'polarizing_wall', view: 'top',
    localMm: transformPoint(invertRigid(placementMatrix(instance.placement)), centreMm(id + '/friction-ramp')),
    toleranceMm: Math.hypot(pin2[0] - pin1[0], pin2[2] - pin1[2]) / 2
  };
  const result = judgeLandmark({interfaceId: id, landmark, points: landmarkPoints(instance.placement, landmark, outlineMm), registrations, observations});
  const seen = registrations.map(({registration}) => observationsOf(observations, {sourceId: registration.sourceId, sourceSha256: registration.sourceSha256, subject: id + ' polarizing_wall'}).at(-1)).filter(Boolean);
  console.log(JSON.stringify({id, status: result.status, observations: seen.map(o => ({id: o.id, crop: o.crop})), messages: [...result.issues, ...result.unknowns]}));
}
```

Run: `node /tmp/fan-ramps.mjs`
Expected:

```
{"id":"CHA_FAN2","status":"unknown","observations":[],"messages":["CHA_FAN2 landmark polarizing_wall not observed"]}
{"id":"CHA_FAN3","status":"unknown","observations":[],"messages":["CHA_FAN3 landmark polarizing_wall not observed"]}
{"id":"CHA_FAN4","status":"unknown","observations":[],"messages":["CHA_FAN4 landmark polarizing_wall not observed"]}
```

- [ ] **Step 2: The observer marks the landmarks**

Dispatch a fresh general-purpose agent with the brief below. It must not be you. The brief's first line is for you: stop at this step. The controller sends the observer the rest of the brief.

````markdown
Stop here and report to the controller; the controller dispatches this agent and resumes you with its result.

You are the observer for a landmark check of a motherboard photo. Mark four landmarks in the photo `front` of the job `jobs/motherboard/asus-b650e-max-gaming-wifi-w`. Your observer ID is `pilot-observer` and your session `plan4-task15-landmarks`.

Rules, which keep your marks independent of the model:
- Work from the repository root, `Mega_PC_Assistant/`.
- Use only two tools, through `node skills/pc-part-reconstruction/scripts/agent-tools.mjs call <tool> --input -`:
  - `photo_crop`, to make gridded crops;
  - `photo_observe`, to record marks.
- With the Read tool, open only the PNG crops that `photo_crop` returns to you.
- Open no other file: not part.json, asset.json, model.glb, inventory.json, knowledge.json, renders, close-ups, overlays, registrations, observations, other crops, plans or specs. Do not search the repository.
- Every pixel is a full-image pixel of the 2000 x 2000 px photo. The crop's grid labels give them.

Steps:
1. Crop the four quadrants of the photo, `[0,0,1000,1000]`, `[1000,0,2000,1000]`, `[0,1000,1000,2000]` and `[1000,1000,2000,2000]`:
   `echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","sourceId":"front","boxPx":[0,0,1000,1000]}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call photo_crop --input -`
   The result's `file` is the crop, such as `review/crops/front-0-0-1000-1000.png` inside the job directory. Find the four headers by the labels printed next to them on the board: `TPM`, `CHA_FAN2`, `CHA_FAN3` and `CHA_FAN4`.
2. **TPM** is a header with two columns of pins, and one position of its grid has no pin.
   - Crop a box of about 50 x 100 px around the header.
   - Read the centre of the empty position, where its pin would stand on the pitch of its neighbours, to 0.5 px.
   - Record it with the subject `TPM missing_contact:14`.
3. **CHA_FAN2, CHA_FAN3 and CHA_FAN4** are 4-pin fan headers with one row of pins. A fan header has a raised plastic ramp on the outside of one long wall, which does not run the full length of the header; it stops a fan plug from going in the wrong way round.
   - For each header, crop a box of about 80 x 55 px around it.
   - If the crop shows the ramp, read the middle of the ramp along its length, on its side of the housing, to 0.5 px. Record it with the subject `CHA_FAN2 polarizing_wall`, `CHA_FAN3 polarizing_wall` or `CHA_FAN4 polarizing_wall`.
   - If the photo does not let you tell which long side has the ramp, or where it lies along that side, record the subject as hidden and say what you see. Do not guess: a hidden landmark is a valid result.
4. Record a mark:
   `echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","sourceId":"front","subject":"<subject>","imagePx":[<x>,<y>],"crop":"<the crop file>","observer":"pilot-observer","session":"plan4-task15-landmarks"}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call photo_observe --input -`
   For a hidden subject, give `"hidden":"<what you see, and why it does not show the landmark>"` in place of `imagePx`.

Each `photo_observe` call records one mark, and only the latest mark of a subject counts. Record each subject once, unless you find that a mark you recorded is wrong. A refused call records nothing: correct the request and run it again.

Report one line per subject: the observation `id`, its `imagePx` or hidden reason, and the crop.
````

- [ ] **Step 3: Check the marks**

```bash
node -e "const all = JSON.parse(require('fs').readFileSync('jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/observations.json', 'utf8')).observations.filter(o => o.observer.session === 'plan4-task15-landmarks'); for (const o of all) console.log(o.id + ' ' + o.subject + ' ' + (o.imagePx ? JSON.stringify(o.imagePx) : 'hidden: ' + o.hidden) + ' ' + o.crop + ' ' + o.observer.id)"
```

Expected: at least one line for each of the four subjects, `TPM missing_contact:14` with an `imagePx`, each with observer `pilot-observer`. The ids continue from `obs-10`, after Task 14's nine marks.

In the scratch run the TPM mark was (729.5, 988), read on the crop `review/crops/front-700-900-750-1000.png`.

- [ ] **Step 4: The landmark gate on TPM**

```bash
node --input-type=module -e "import {readFileSync} from 'node:fs'; import {audit} from './skills/pc-part-reconstruction/scripts/workflow.mjs'; import {resolveRoots} from './skills/pc-part-reconstruction/scripts/roots.mjs'; const job = 'jobs/motherboard/asus-b650e-max-gaming-wifi-w'; const report = await audit(job, JSON.parse(readFileSync(job + '/workflow.json', 'utf8')), resolveRoots()); const g = Object.fromEntries(report.gates.map(x => [x.id, x])); console.log(g.measured.issues.length + ' issues; ' + g.measured.unknowns.filter(u => u.includes(' landmark ')).length + ' landmark unknowns; tiers ' + g.tiers.issues.length); console.log([...g.measured.issues, ...g.measured.unknowns].filter(i => i.startsWith('TPM missing_contact') || i.startsWith('TPM landmark')).join('\n'))"
```

Expected, from the scratch run's mark:

```
146 issues; 12 landmark unknowns; tiers 116
TPM missing_contact:14 lands 71.3 px from the observed gap on front (limit 5.8 px); a 180° turn matches the photo
```

The distance depends on the mark. The limit is 5.8 px, half the 2.0 mm pitch: 0.997 mm at 0.17081 mm per px.

Decision rule:
- **The gate fails TPM and names an alternative:** "a 180° turn matches the photo", as expected, or "mirrored numbering matches the photo", or "a 180° turn or mirrored numbering matches the photo". This is the landmark gate catching escape-1. Go on.
- **The gate fails TPM with "neither a 180° turn nor mirrored numbering matches the photo".** The mark is at neither the modelled gap nor a turned or mirrored one. Stop and report to the controller with the mark and its crop. The controller may resume the observer with: "Look again at the TPM header: mark the centre of the position that has no pin." The controller never says where it is.
- **The gate passes TPM, or lists it as hidden or ambiguous.** The gate does not confirm escape-1. Stop and report to the controller. Task 18 then closes escape-1 with the test prevention named there, not with the measured gate.

- [ ] **Step 5: Judge the fan-header ramps**

Run: `node /tmp/fan-ramps.mjs`

It prints one line per header, `{"id", "status", "observations": [{id, crop}], "messages"}`. Apply this rule to each header separately. The open finding of CHA_FAN2 is `finding-2`, of CHA_FAN3 `finding-7` and of CHA_FAN4 `finding-8`.
- **`unknown`:** not observed, hidden, or ambiguous because a 180° turn or mirrored numbering also lands within the limit. Record nothing; the finding stays open. Report the message.
- **`pass`:** the observer's mark lands on the modelled ramp, and neither alternative does. The photo confirms the modelled orientation. Resolve the header's finding, filling in `<finding>`, `<ID>`, `<obs>` and `<crop>` from the line:

  ```bash
  echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","findingId":"<finding>","note":"Plan 4 Task 15: the blind observer mark <obs> of the <ID> friction ramp on front lands on the friction-ramp node of model.glb through registration front-top, within half the contact pitch, and neither a 180 degree turn nor mirrored numbering lands within that limit (/tmp/fan-ramps.mjs with judgeLandmark), so the modelled orientation matches the photo","sourceIds":["front"],"artifactFiles":["<crop>","registrations/front-top.json","model.glb"]}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call observation_resolve --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')); console.log(o.ok ? o.result.type + ' ' + o.result.sequence : o.error)"
  ```

  Expected: `resolution <sequence>`.
- **`fail`:** the mark misses the modelled ramp. The photo contradicts the modelled orientation. Record the defect, with the message as its note:

  ```bash
  echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","interfaceId":"<ID>","feature":"orientation","verdict":"defect","note":"Plan 4 Task 15: <message>, judged from the blind observer mark <obs> through registration front-top against the friction-ramp node of model.glb (/tmp/fan-ramps.mjs with judgeLandmark)","sourceIds":["front"],"artifactFiles":["<crop>","registrations/front-top.json"]}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call observation_record --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')); console.log(o.ok ? o.result.payload.id + ' ' + o.result.sequence : o.error)"
  ```

  Expected: `finding-<sequence> <sequence>`. The header's open finding stays open beside it.

Each call appends to the ledger once, so run it once per header. Every message and note must be free of single quotes, because the request is passed inside `echo '…'`.

The scratch run tested each path without predicting the real result:
- **The simulated observer recorded all three ramps as hidden.** Each line was `unknown`, with the message `CHA_FAN<n> landmark polarizing_wall is hidden on front: <the reason>`, and nothing was written.
- **The pass and fail paths were tested on a throwaway branch.**
  - A mark at the modelled ramp of CHA_FAN2, (967, 1853), passed, and its `observation_resolve` printed `resolution 18`.
  - A mark at the turned ramp of CHA_FAN3, (1045.5, 1875.5), failed with `CHA_FAN3 polarizing_wall lands 26.5 px from the observed polarizing wall on front (limit 7.4 px); a 180° turn matches the photo`, and its `observation_record` printed `finding-19 19`.

- [ ] **Step 6: Check the job**

Run the command of Step 4 again. Expected: the same lines as Step 4. Then run `node /tmp/fan-ramps.mjs` again: each header's status is unchanged.

Run the `part_next` command of Task 14, Step 7.
Expected: `"status":"needs_work"`, `"escapes":{"open":2,"closed":0}`, `measured:146` and `tiers:116` in the queue. The findings count follows Step 5:
- with nothing recorded, `totalOpenFindings` is 11 and the queue has `findings:9`;
- each resolution lowers both by one;
- each recorded defect raises both by one.

- [ ] **Step 7: Run every check**

Run the nine checks from Global Constraints.
Expected: 81, 27, 24, 44, 49, 21, 19, 66, 10, which is 341 in all.

- [ ] **Step 8: Delete the scratch script, and commit**

Run: `rm /tmp/fan-ramps.mjs`

Run: `git status --short`
Expected, in the job directory only:
- ` M` for `review/observations.json` and `review/crops/index.json`;
- `??` for the observer's new crops. `photo_crop` returns the existing file for a box it has cut before, so the quadrants of Task 14 add nothing. The scratch run added four: the TPM crop and the three fan crops;
- ` M` for `evidence-ledger.jsonl` and `workflow.json`, only if Step 5 recorded something.

```bash
git add jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/observations.json jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/crops jobs/motherboard/asus-b650e-max-gaming-wifi-w/evidence-ledger.jsonl jobs/motherboard/asus-b650e-max-gaming-wifi-w/workflow.json
git commit -m "feat: a blind observer marks the TPM gap and the CHA_FAN ramps on the registered front photo, the landmark gate fails TPM and names the 180 degree turn, and the fan ramps are judged against the model"
```

If the gate did not fail TPM in Step 4, end the subject with "and the fan ramps are judged against the model" only, and say what the gate found.

### Tasks 15–18: dropped

On 2026-12-09 the user stopped the pilot after Task 14 ("skip testing and finish working on the workflow itself").
- Task 15, as drafted, was not run and is kept above for reference.
- Tasks 16–18 (pin-header@2.0.0, sata-receptacle@2.0.0, and closing escape-1 and escape-2) were never written.

The fresh regeneration in Plan 5 exercises the same tools on the ASUS job and closes the two escapes.
