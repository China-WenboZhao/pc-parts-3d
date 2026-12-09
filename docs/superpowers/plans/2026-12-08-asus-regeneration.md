# ASUS Regeneration Through the Component Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Regenerate the ASUS B650E MAX GAMING WIFI W board from scratch at `jobs/motherboard/asus-b650e-max-gaming-wifi-w` through the Plan 2 pipeline (`part.json`, library components and `part_build`). The result is a textured GLB the user can open in the viewer and test. It matches the e48523c model's 77 interface IDs and 1,647 tagged contacts within 0.05 mm, and it is built, reviewed and verified with an honest gap list. It is released only if every gate passes.

**Architecture:** This is Plan 3, the last of the three plans for milestone 1 in `docs/superpowers/specs/2026-12-07-component-library-registry-design.md`. It runs in four phases, and the user can view the board at the end of Phase C:
- **Phase A, infrastructure (Tasks 1–7):**
  - the Plan 2 follow-ups
  - contact-grid segments
  - store-backed source receipts with licenses
  - a `component_review` tool
  - kernel profile helpers
  - photo appearance through UVs, with the image bytes injected into the GLB
  - the job review tools
- **Phase B, components (Tasks 8–14):** 20 parametric draft components, ported from the e48523c `model/build.js` and citing real library sources.
- **Phase C, board (Tasks 15–17):** generator 0.3.0 with the board body features, then the ASUS job, then a viewer checkpoint.
- **Phase D, verification (Tasks 18–23):** regression acceptance, component reviews and releases, the ATX kind rule, the job review with verification and a release attempt, then the docs.

The gate engine stays in `skills/pc-part-reconstruction/scripts/`. Real data appears for the first time, in `library/sources/`, `library/components/`, `store/` and `jobs/`. The always-run check suite stays synthetic.

**Tech Stack:**
- Node 20+ ES modules with built-ins only: `node:fs`, `node:crypto`, `node:zlib`, `node:http`, `node:assert`, `node:child_process`.
- three.js r180, vendored under `vendor/three/`.
- git LFS for `store/**` and job GLBs.
- Tests are plain Node scripts in the existing `check-*.mjs` style.

## Global Constraints

- **Node and dependencies:** Node 20+, using Node built-ins and the vendored three.js r180 only.
  - AGENTS.md: "Use Node 20+".
  - No npm, no `node_modules` and no package manager.
  - The Khronos glTF validator stays an optional external package, passed by path in `GLTF_VALIDATOR_PATH`.
- **Where three.js may appear:** only `library/kernel/`, `library/components/**/mating.mjs`, `generators/` and `viewer/` import three.js directly.
  - `transform.mjs`, `glb-reader.mjs`, `render.mjs`, `measured-checks.mjs`, `tiers.mjs` and the new `sources.mjs` must not import it, directly or indirectly.
  - After Task 1, importing `workflow.mjs` or `agent-tools.mjs` must not load it either.
- **Orchestration:** none added. AGENTS.md: "Keep the host-agent/CLI approach; do not introduce LangGraph or another orchestration framework."
- **CLI contract:** keep JSON `{ok, tool, result}` and the exit codes:
  - 0: completed
  - 1: invalid input or tool error
  - 2: refused release, or a negative or not-current result
- **Protected files are written only through tools:**
  - release records, evidence ledgers, the `workflow.json` ledger anchor and released component versions;
  - from Task 4, component `review.json` files too.

  The PreToolUse hook also blocks shell commands whose text names a protected file next to a redirect or a write command. Write scratch files with the Write tool, not with heredocs or `echo >`.
- **Ledger and workflow.json:** the evidence ledger stays append-only. `workflow.json` changes go through the tools, or through `updateWorkflow` and `appendLocked` in `evidence-ledger.mjs`. Never edit the ledger anchor. Raise the revision budget only with `budget_extend`.
- **Code style:** new code uses ordinary readable formatting. Change existing one-line code only where the task requires it.
- **No spread min/max over geometry:** never write `Math.min(...array)` or `Math.max(...array)` over vertices, points or triangles; use loops or `reduce`.
- **Real data only where this plan says so:**
  - The always-run check suite (`check-*.mjs`) stays synthetic: temporary directories and invented dimensions labelled SYNTHETIC.
  - Real data is validated through the tools (`component_release` golden tests, `part_build`, `part_verify`) and through the job-specific acceptance script in Task 18.
- **Do not invent dimensions:** every number in a real component or in `part.json` comes from one of:
  - the e48523c `model/build.js`, through the registration scale
  - `model/registration.json`
  - a cited library source
  - a measurement from a cited photo, stated with its method

  Spec §16: "Form-factor rules are entered only from cited standards in `library/sources/`, never from memory." A component without a supplier drawing stays at shape tier T1.
- **Registration scale:** e48523c authored the board in a 900 px registration grid with a non-uniform scale. Its board group scale is X 244/642 mm per px and Y and Z 305/803 mm per px.
  - Components use `PX = 305 / 803` mm per px for every local axis.
  - `part.json` placements convert the grid point `(x, z)` to `[(x - 129) * 244 / 642, level * 305 / 803, (z - 48) * 305 / 803]`.
  - The largest error this introduces is about 0.031 mm, along board X at the far PCIe contacts, which is inside the 0.05 mm acceptance.
- **Store and LFS:** `store/**` goes to git LFS.
  - Before the first real store object is committed (Task 8), run `git lfs install --local --skip-repo`. Never run it, or any other git config command, without `--local`.
  - `core.hooksPath` points at a shared hooks directory that has its own `pre-push` hook, so `--skip-repo` sets up only the LFS filters. Never run `git lfs update --force` or anything else that replaces that hook.
  - Task 16 adds `jobs/**/model.glb` to `.gitattributes`.
- **Determinism:** the same inputs give identical GLB bytes, including the injected images.
- **Viewer:**
  - It stays loopback-only: `node viewer/serve.mjs [port]` binds `127.0.0.1`, and nothing may add a host option.
  - Stop every server you start.
- **Git:**
  - Work on branch `feat/m1-asus-regeneration`, which is already checked out, never `main`. Never push.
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
  - Before this plan the counts are 61 (agent tools), 27 (workflow), 23 (contract), 31 (hook), 31 (library), 15 (geometry), 14 (tiers), 33 (build) and 10 (viewer), 245 in all.
  - Each task states the counts it expects afterwards.

How the test scripts behave:
- Each `check-*.mjs` runs its tests in order and stops at the first failing assertion with a non-zero exit.
- New tests go immediately before the file's final `console.log(passed + ...)` line, so a new failing test shows up after all existing tests have printed `PASS`.
- A test that only pins existing behaviour, filling a coverage gap, passes as soon as it is added. The task says which tests these are; every other new test must be seen failing first.

## Decisions and deviations from the design

### Decisions this plan implements

| # | Decision | Task |
|---|---|---|
| P1 | Job path `jobs/motherboard/asus-b650e-max-gaming-wifi-w`. AGENTS.md, `PC_ASSET_WORKFLOW.md`, `references/workflow.md` and `references/agent-loop.md` are updated from `poc/ASUS_B650E_Max_Gaming_Wifi_W`. | 16, 23 |
| P2 | Fresh ledger. The 4 open e48523c findings are carried in with `observation_record`, citing "git e48523c old ledger sequence N". | 16 |
| P3 | Regression acceptance: 77 interface IDs and 1,647 tagged contacts, each within 0.05 mm of e48523c `outputs/motherboard.glb`. The figures were measured with `glb-reader.mjs` on 2026-12-08 and match. The old GLB is a store-backed job receipt, and a job-specific script records the result as a ledger verification. | 3, 7, 18 |
| P4 | Appearance projects the original photos through UVs, using a homography from `part.json` registration points. The image bytes are injected after export by a GLB post-processor that does not use three.js. No pixel warping, decoding, skins or masks. | 6, 15 |
| P5 | Contact layouts are grid segments with continuous numbering. The single-grid form stays valid. | 2 |
| P6 | `resolveComponent` trusts the hash-locked release record of released and deprecated versions; `validateComponent` runs only for drafts and candidates. | 1 |
| P7 | Source receipts and library sources carry `license: restricted \| redistributable`; an unknown license counts as restricted. A job's `release.json` records the most restrictive license among its inputs. | 3 |
| P8 | Plan 2 follow-ups: <br>• a lazy three.js import<br>• tiered review freshness shared with the tier checks<br>• `review` left out of `loopExhausted` for tiered jobs<br>• four coverage tests | 1 |
| P9 | `component_review` writes stamped agent verdicts into a component version's `review.json`, and the hook blocks hand edits to those files. A separate reviewer agent, never the author, records them. | 4, 19, 20 |
| P10 | 20 parametric components cover 77 interfaces in 36 e48523c families. Geometry comes from `build.js` and pinouts from `contract.py`. All are shape tier T1. | 9–14 |
| P11 | An ATX kind rule from a fetched ATX specification is a measured check that grants T2 form-factor placement to the mounting holes. If no authoritative copy can be fetched, the task records that and skips the rule. | 21 |
| P12 | `part_release` runs only through the tool, and only if every gate passes. A `needs_work` result with a gap list is an acceptable outcome. | 22 |

**Regression frame.** The e48523c model has its origin at the board centre. The generated model has its origin at the board corner, top surface, with `+Y` the board normal. The two frames differ by a translation only. A contact at `old` metres in e48523c is at `old * 1000 + [122, 0, 152.5]` mm in the new frame. This was measured from the e48523c `PCB_Artwork` bounds, which are ±122 mm in X and ±152.5 mm in Z with the top at y = 0.

**Which e48523c contacts exist.**

| Interfaces | Contacts each |
|---|---|
| 7 fan headers | 4 |
| `CPU_12V_1` / `CPU_12V_2` / `ATX_PWR` | 8 / 4 / 24 |
| 15 pin headers | 115 together |
| 4 DIMM slots | 288 |
| `PCIEX16_G5` | 164 |
| 4 SATA connectors | 7 |
| 11 rear ports: `DISPLAYPORT`, `HDMI`, `LAN` and 8 USB | 124 together |

That is 1,647 contacts in all.

The other 32 interfaces have no tagged contacts:
- the three `PCIEX16_G3`/`G4` slots, whose population e48523c left unresolved
- the M.2 sockets, `AM5`, `U5G_C7`, the coin-cell holder, the antennas, the audio jacks and the button
- the mounting holes, brackets and standoffs

The regenerated board keeps exactly this set. Wherever contacts are not modelled, the contract says their counts and layout are unknown (Task 2), so these interfaces cannot reach T1 until evidence arrives.

### Deviations from the spec

1. **Fresh ledger (spec §12 says "Existing ledger history ... is preserved").**
   - The user deleted the old job, so the new job starts a new ledger.
   - The four open findings are re-recorded as new observations. All four stay open; two block release and two cap their interfaces below T2. Their notes cite the old sequence numbers 3–6.
   - The old ledger stays readable in git history at e48523c.
2. **Store-backed job receipts sit beside file receipts.** Spec §10 stores job binaries in the store.
   - A new `source_import` tool writes receipts with `file: null` and `store: true`, verified against the store.
   - `source_fetch` and `source_attach` keep writing job-file receipts, so existing jobs and tests are unchanged.
   - A second new tool, `library_source_import`, adds library sources. Library sources are never hand-edited into `library/sources/index.json`.
3. **Grid segments and unmodelled contacts.** Three extensions to `expected(params)`:
   - It may return `segments` instead of `rows`, `cols`, `pitchMm` and `pin1Mm`.
   - It may return `keying`, which overrides `component.json` `keying` for that parameter combination.
   - A non-mount instance with no modelled contacts gets `unknown` positions, populated count, layout, pin 1 and pinout in its contract, instead of a false "0 positions".

   `component.json` may declare `contacts.modeled: false`. Only such components may use `gender: "unknown"` without being mounts.
4. **Components are ported, not drawn from standards.**
   - Every real component reproduces the e48523c geometry in registration pixels times `PX`, so the 0.05 mm regression holds.
   - Some pitches therefore differ slightly from the nominal standard values: 6.68 px is 2.537 mm against the nominal 2.54 mm, and the DIMM contact pitch is 0.869 mm against the nominal 0.85 mm.
   - All components are shape tier T1 and claim no T2 dimensions. T2 versions need supplier drawings and are later work.
5. **Appearance scope.**
   - The front photo is projected onto the board top and onto the top caps of the body features. The rear photo is projected onto the rear I/O shield.
   - Component meshes keep their material colours.
   - Spec §5 step 5 "masks where skins replace the photo" and skins are not implemented.
   - The software renderer does not sample textures, so whole-part review renders show material colours only. The textured look is judged in the viewer.
6. **Job review tools beyond decision 9.**
   - `part_review` writes stamped instance and appearance verdicts into the job's `review.json`, so job verdicts are never hand-written either.
   - `part_render` gains whole-part `views` for the appearance comparisons.
   - This is a minimal stand-in for milestone 3's `review_submit` (spec §8).
7. **Recorded acceptance.** `recordAcceptance` in `evidence-ledger.mjs` appends a `verification` entry with an `acceptance` payload. Spec §9 lists no such entry kind; it reuses the existing `verification` type, so readers need no change.
8. **Component set (spec §12 says "roughly 20–25").** There are 20 components:
   - `U5G_89` uses `pin-header` style `shrouded`, because its e48523c geometry is the shrouded header. A keyed USB 3 box-header component waits for a drawing.
   - `BIOS_FLASHBACK` uses `matingRole: "mount"` (contactless), because the role list has no "control" role.
9. **Task order.**
   - The ATX kind rule (Task 21) runs before the job review (Task 22), so its `part.json` change does not make a finished review stale.
   - The findings carry-over runs when the job is created (Task 16), not in Phase D, so `part_next` shows the findings from the first build.
10. **ATX kind rule scope (spec §5 lists "motherboard outlines and mounting-hole positions by form factor").** The rule in Task 21:
    - It checks the outline, and the positions of the instances that cite the standard.
    - It does not check the hole diameter ("10X Ø .156").
    - It leaves out hole B, which ATX 2.2 says "is not required for ATX designs".
    - It leaves placement claims that cite other sources to milestone 3's drawing check.
    - The generator version stays 0.3.0, because no output byte changes.
11. **Inventory reconciliation and failed verdicts (Task 22).**
    - The inventory reviewer's result is kept as `review/inventory-reconciliation.json`, so `inventory.complete` has a reviewable basis. The spec names no such file.
    - Each failed instance verdict is also saved as an ordinary finding with `observation_record` (spec §8: "Other corrections arrive as ordinary findings").
    - No finding is resolved, because a verdict is not new evidence.

## File Structure

New modules in `skills/pc-part-reconstruction/scripts/`:
- `sources.mjs`: `importJobSource`, `importLibrarySource` and `restrictiveLicense` (Task 3); `receiptBytes` for job-file and store-backed receipts (Task 6).
- `job-review.mjs`: `recordPartVerdict`, which writes stamped instance and appearance verdicts into a tiered job's `review.json` (Task 7).

Modified gate engine:
- `library.mjs`:
  - Task 1: lazy `glb-export` import; released versions trusted.
  - Task 2: `validateExpected` handles segments and `contacts.modeled`.
  - Task 4: `recordComponentVerdict`.
- `measured-checks.mjs`: `contactSegments` and `contactCell`; per-segment pitch in `measureContactGrid` (Task 2).
- `tiered-gates.mjs`: `tieredReviewFreshness` (Task 1); a failed kind-rule placement counts as T0 (Task 21).
- `workflow.mjs`:
  - Task 1: review freshness and `loopExhausted`.
  - Task 3: store receipts in the references gate, and `license` in `release.json`.
- `evidence-ledger.mjs`:
  - Task 3: store receipts in snapshots and evidence.
  - Task 7: `recordAcceptance`.
- `build-job.mjs`:
  - Task 6: image bytes for appearance views.
  - Task 7: `partRender` `views`, `review/renders.json`, `currentRenders` and `wholePartViews`.
  - Task 21: `measureKindRules`, run by the measured gate.
- `render.mjs`: `partViews`, the whole-part cameras (Task 7).
- `agent-tools.mjs`:
  - Task 3: `source_import`, `library_source_import` and a `license` option.
  - Task 4: `component_review`.
  - Task 7: `part_review`, `acceptance_record` and `part_render` `views`.
- `test-library-fixture.mjs`: synthetic segmented components (Task 2) and a synthetic appearance view (Task 6).

Library, generators and hook:
- `library/kernel/profile.mjs`: outline and extrusion helpers ported from e48523c `build.js`: `rectangle`, `circle`, `roundedRect`, `extrude`, `roundedRing`, `block`, `squarePost`, `rod`, `hexMaterial`, `bake` and `bakeScale` (Task 5).
- `generators/shared/appearance.mjs`: `homography`, `projectPoint`, `viewUv` (Task 6); the `rear` target and finite UVs (Task 15).
- `generators/shared/glb-images.mjs`: `embedImages(glbBytes, images)`, which injects images, textures, samplers and `baseColorTexture` (Task 6).
- `generators/shared/body.mjs`: `boardBody`, whose top face takes the photo material (Task 6); `photoTop`, the outline corners and holes, `featureGroup` and `rearShield` (Task 15).
- `generators/shared/part.mjs`: validates `appearance` (Task 6); `citedSourceIds`, and the `body` corners, holes, features and rear shield (Task 15).
- `generators/shared/contract.mjs`: segment layouts, keying per parameters, unmodelled contacts (Task 2); every cited source in `asset.json`, unknown polarization without keying, appearance layers (Task 15).
- `generators/motherboard/generate.mjs`:
  - Task 6: version 0.2.0, with the textured top.
  - Task 15: version 0.3.0, with the outline corners, holes, features and the rear shield.
  - Task 21: re-exports `kindRules`; the version stays 0.3.0, because no output changes.
- `generators/motherboard/kind-rules.mjs`: the ATX kind rule, with the board size and hole locations of `lib:atx-specification-2-2` (Task 21).
- `.claude/hooks/protect-evidence.mjs` and its check: component `review.json` (Task 4).

Real data:
- `library/sources/index.json` and `store/sha256/**`: 9 library sources (Task 8), the job receipts (Task 16) and the ATX specification (Task 21).
- `library/components/<id>/1.0.0/{component.json, mating.mjs}` (Tasks 9–14). After review, each also holds `golden/` and `review.json`, then `release.json` (Tasks 19–20).
  - The 20 component IDs are: `pin-header`, `minifit-power-header`, `sata-receptacle`, `coin-cell-holder`, `usb-type-e-receptacle`, `ddr5-udimm-slot`, `pcie-x16-slot`, `m2-key-m-socket`, `am5-socket`, `am5-cooler-bracket`, `atx-mount-hole`, `m2-standoff`, `usb-a-receptacle`, `usb-c-receptacle`, `displayport-receptacle`, `hdmi-receptacle`, `rj45-jack`, `q-antenna-connector`, `audio-jack-3p5` and `flashback-button`.
- `jobs/motherboard/asus-b650e-max-gaming-wifi-w/`:
  - `workflow.json`, created by `part_init`
  - `part.json`, written by `scripts/part-from-e48523c.mjs`
  - the generated outputs
  - `knowledge.json`, copied from e48523c (Task 22)
  - `review/` renders, written by `part_render` (Task 22)
  - `review.json`, written by `part_review` (Task 22)
  - `review/inventory-reconciliation.json`, the inventory reviewer's result (Task 22)
  - `workflow-report.json`, the latest verification, written by `part_verify` (Task 22)
  - `scripts/check-regression.mjs`, with its report `review/regression-e48523c.json`

Documentation (Task 23): `AGENTS.md`, `PC_ASSET_WORKFLOW.md`, `skills/pc-part-reconstruction/SKILL.md`, `references/workflow.md`, `references/agent-loop.md` and `references/asset-contract.md`, with a `check-agent-tools.mjs` test that every tool is documented and that no instruction file names the removed job path.

## Task outline

Phase A, infrastructure:
1. Plan 2 follow-ups: lazy three.js, trusted releases, shared review freshness, the tiered budget stop, coverage tests
2. Contact-grid segments, keying per parameters and unmodelled contacts
3. Store-backed job receipts, `source_import`, `library_source_import` and licenses
4. The `component_review` tool, with hook protection for component reviews
5. Kernel profile helpers ported from `build.js`
6. Photo appearance: homography, UVs and GLB image injection
7. Job review tools: `part_render` views, `part_review`, recorded acceptance

Phase B, components (all drafts):

8. Import the real library sources
9. `pin-header`
10. `minifit-power-header`, `sata-receptacle`, `coin-cell-holder`, `usb-type-e-receptacle`
11. `ddr5-udimm-slot`, `pcie-x16-slot`, `m2-key-m-socket`
12. `am5-socket`, `am5-cooler-bracket`, `atx-mount-hole`, `m2-standoff`
13. `usb-a-receptacle`, `usb-c-receptacle`, `displayport-receptacle`, `hdmi-receptacle`
14. `rj45-jack`, `q-antenna-connector`, `audio-jack-3p5`, `flashback-button`

Phase C, board:

15. Motherboard generator 0.3.0: board outline, holes, body features, rear shield
16. The ASUS job: init, receipts, `part.json` from e48523c, first build, findings carry-over
17. **CHECKPOINT: open the textured board in the viewer**

Phase D, verification:

18. Regression acceptance against e48523c
19. Component reviews and releases, part 1 (Tasks 9–11 components)
20. Component reviews and releases, part 2 (Tasks 12–14 components), then rebuild
21. ATX kind rule
22. Job review, verification and release attempt
23. Documentation

---

### Task 1: Plan 2 follow-ups

Plan 2's final review left five follow-ups (memory `plan3-readiness.md`); this task does all of them.
- Importing `workflow.mjs` loads three.js, because `library.mjs` imports `glb-export.mjs` statically.
- `resolveComponent` re-validates released versions against the current schema, so a new rule would invalidate old releases.
- The tier checks treat an instance review as fresh when only the model and contract hashes match. The review gate also compares the inventory and knowledge hashes.
- For tiered jobs, a stale review after the last allowed build stops the job ("Revision budget reached") when only a re-review is needed.
- Four behaviours have no test.

**Files:**
- Modify: `skills/pc-part-reconstruction/scripts/library.mjs:16` (the import), and its `releaseRecordIssues`, `resolveComponent` and `releaseComponent`
- Modify: `skills/pc-part-reconstruction/scripts/tiered-gates.mjs` (`tieredReviewGate`, `tieredGates`)
- Modify: `skills/pc-part-reconstruction/scripts/workflow.mjs:100-101`
- Test: `skills/pc-part-reconstruction/scripts/check-library.mjs`, `skills/pc-part-reconstruction/scripts/check-build.mjs`

**Interfaces:**
- Consumes: the Plan 2 modules as merged at `3b672b4`.
- Produces:
  - In `tiered-gates.mjs`: `export function tieredReviewFreshness({review, glbHash, assetSha, inventorySha, knowledgeSha}): string[]`. It returns `[]` when the review is current. `tieredReviewGate` uses it.
  - `tieredGates({root, state, roots, asset, review, gltf, glbHash, assetSha, inventorySha, knowledgeSha, gates, open})` gains `inventorySha` and `knowledgeSha`.
  - `library.mjs` still exports `goldenTest`, `renderGolden`, `releaseComponent` and `releaseRecordIssues` with the same signatures, and no longer imports three.js statically.

- [ ] **Step 1: Confirm the branch**

Run: `git branch --show-current`
Expected: `feat/m1-asus-regeneration`. If not, stop and ask; do not create branches from `main` yourself.

- [ ] **Step 2: Write the failing library tests**

In `skills/pc-part-reconstruction/scripts/check-library.mjs`, add two imports after `import {execFileSync} from 'node:child_process';`:

```js
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
```

Insert these tests immediately before the final `console.log(passed + ' store and library tests passed; ...')` line:

```js
// Static imports of a module and everything it reaches through relative paths. Dynamic import() is not followed.
const staticImports = (file, seen = new Set()) => {
  if (seen.has(file)) return seen;
  seen.add(file);
  const text = readFileSync(file, 'utf8');
  for (const match of text.matchAll(/\bfrom\s*['"](\.[^'"]+)['"]|\bimport\s*['"](\.[^'"]+)['"]/g)) staticImports(path.resolve(path.dirname(file), match[1] ?? match[2]), seen);
  return seen;
};

await test('Importing workflow.mjs or agent-tools.mjs does not load three.js', async () => {
  for (const entry of ['workflow.mjs', 'agent-tools.mjs']) {
    const reached = [...staticImports(fileURLToPath(new URL('./' + entry, import.meta.url)))].map(f => path.relative(repoRoot, f));
    assert.ok(reached.includes('skills/pc-part-reconstruction/scripts/library.mjs'), entry + ' should reach library.mjs');
    assert.deepEqual(reached.filter(f => f.startsWith('vendor/three/') || f.startsWith('library/kernel/') || f.startsWith('generators/')), [], entry);
  }
});

await test('A released version is trusted through its release record, even when a newer schema rule rejects it', async () => {
  const {libraryRoot, storeRoot} = await createLibrary();
  await releaseFixtures({libraryRoot, storeRoot}, ['fan-header@1.0.0']);
  const dir = componentDir(libraryRoot, 'fan-header@1.0.0');
  // Simulate a version released before validateComponent required "family": drop it and re-lock the record.
  const {family, ...older} = await readJson(path.join(dir, 'component.json'));
  await writeFile(path.join(dir, 'component.json'), JSON.stringify(older, null, 2) + '\n');
  const recordFile = path.join(dir, 'release.json');
  await writeFile(recordFile, JSON.stringify({...await readJson(recordFile), componentSha256: componentDigest(older)}, null, 2) + '\n');
  assert.deepEqual(validateComponent(older, {id: 'fan-header', version: '1.0.0'}), ['family is required']);
  const resolved = await resolveComponent({libraryRoot}, 'fan-header@1.0.0');
  assert.equal(resolved.usable, true, resolved.issues.join('; '));
  // An unreleased version is still validated, and a released one copied to another directory is refused.
  const draft = fixture('mount-hole@1.0.0');
  delete draft.component.family;
  await writeComponent(libraryRoot, 'mount-hole@1.0.0', draft);
  assert.match((await resolveComponent({libraryRoot}, 'mount-hole@1.0.0')).issues.join('; '), /mount-hole@1\.0\.0: family is required/);
  const copy = path.join(libraryRoot, 'components', 'fan-header', '1.0.1');
  await mkdir(copy, {recursive: true});
  for (const file of ['component.json', 'mating.mjs', 'release.json']) await writeFile(path.join(copy, file), await readFile(path.join(dir, file)));
  assert.match((await resolveComponent({libraryRoot}, 'fan-header@1.0.1')).issues.join('; '), /component\.json id\/version must match its directory fan-header@1\.0\.1/);
});
```

These tests are added with the Write or Edit tool. The hook does not inspect file contents, only paths and shell text.

- [ ] **Step 3: Run the library tests to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected:
- 31 `PASS` lines, then an `AssertionError` from the import test. Its `actual` list includes `generators/shared/glb-export.mjs`, `library/kernel/geometry.mjs` and `vendor/three/build/three.module.js`.
- Exit code 1.

- [ ] **Step 4: Make the three.js import lazy**

In `skills/pc-part-reconstruction/scripts/library.mjs`, replace line 16

```js
import {exportGlb, THREE} from '../../../generators/shared/glb-export.mjs';
```

with:

```js

// glb-export.mjs loads three.js. It is imported on first use, so importing this module (and, through it,
// workflow.mjs and agent-tools.mjs) never loads three.js for jobs that do not build or release components.
let exportModule = null;
const glbExport = () => (exportModule ??= import('../../../generators/shared/glb-export.mjs'));
const exportGlb = async object => (await glbExport()).exportGlb(object);
const threeRevision = async () => (await glbExport()).THREE.REVISION;
```

In `releaseRecordIssues`, replace

```js
  if (record.threeRevision !== THREE.REVISION) issues.push('three.js r' + THREE.REVISION + ' differs from r' + record.threeRevision + ' used at release');
```

with:

```js
  const revision = await threeRevision();
  if (record.threeRevision !== revision) issues.push('three.js r' + revision + ' differs from r' + record.threeRevision + ' used at release');
```

In `releaseComponent`, replace `files, kernel: await kernelHashes(libraryRoot), threeRevision: THREE.REVISION,` with `files, kernel: await kernelHashes(libraryRoot), threeRevision: await threeRevision(),`.

The three `exportGlb(...)` calls in `goldenTest` and `renderGolden` are already awaited, so they need no change. After the edit, `grep -n "THREE" skills/pc-part-reconstruction/scripts/library.mjs` shows only line 22 (`threeRevision`) and the `builtIssues` message text.

- [ ] **Step 5: Trust released versions through their release record**

In `resolveComponent`, replace

```js
  const loaded = await loadComponent(libraryDir);
  const issues = validateComponent(loaded.component, {id, version}).map(i => ref + ': ' + i);
```

with:

```js
  const loaded = await loadComponent(libraryDir);
  // Released and deprecated versions are trusted through their hash-locked release record: validateComponent
  // ran when they were released, so a schema rule added later never makes an existing release unusable.
  const trusted = ['released', 'deprecated'].includes(loaded.component.status);
  const schema = trusted
    ? (loaded.component.id === id && loaded.component.version === version ? [] : ['component.json id/version must match its directory ' + ref])
    : validateComponent(loaded.component, {id, version});
  const issues = schema.map(i => ref + ': ' + i);
```

- [ ] **Step 6: Run the library tests to verify they pass**

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: 33 `PASS` lines, then `33 store and library tests passed; all components and sources are synthetic.`

- [ ] **Step 7: Write the build tests**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, change the first `node:fs/promises` import to `import {readFile, writeFile, access, unlink, mkdir} from 'node:fs/promises';`.

Insert these tests immediately before the final `console.log(passed + ' generator and build tests passed; ...')` line:

```js
await test('A hand-made job switched to target tiered fails its build gates until part_build generates the outputs', async () => {
  const generated = await builtJob();
  const job = path.join(released.jobsRoot, 'motherboard', 'synthetic-hand-made');
  await runWorkflow('init', job, {kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC test board', target: 'visual_reference'}, released);
  await mkdir(path.join(job, 'references'));
  for (const receipt of SYNTHETIC_RECEIPTS) {
    await writeFile(path.join(job, receipt.file), await readFile(path.join(generated, receipt.file)));
    await runWorkflow('attach-source', job, {id: receipt.id, kind: receipt.kind, file: receipt.file, locator: receipt.locator, view: receipt.view ?? undefined});
  }
  for (const name of ['model.glb', 'asset.json', 'inventory.json', 'model.json']) await writeFile(path.join(job, name), await readFile(path.join(generated, name)));
  await runWorkflow('record-revision', job, {reason: 'SYNTHETIC hand-made model'});
  await updateWorkflow(job, state => {
    state.target = 'tiered';
    state.build = {generator: 'motherboard'};
  });
  const report = await audit(job, await stateOf(job), released);
  assert.equal(report.ready, false);
  for (const id of ['library', 'measured', 'rebuild']) assert.match(gateOf(report, id).issues.join('; '), /part\.json is missing or unreadable/, id);
  // part_build adopts the hand-made revision only because the generated GLB has exactly the same bytes.
  await writeFile(path.join(job, 'part.json'), await readFile(path.join(generated, 'part.json')));
  const result = await runBuild(job, 'SYNTHETIC first generated build');
  assert.deepEqual([result.revision, result.written], [null, ['build-manifest.json']]);
  assert.equal(gateOf(await gatesOf(job), 'rebuild').status, 'pass');
});

await test('A stale inventory or knowledge review counts toward no tier, and on the last revision it asks for a re-review', async () => {
  const job = await createBuildJob(released);
  await updateWorkflow(job, state => {
    state.maxModelRevisions = 1;
  });
  await runBuild(job, 'SYNTHETIC only build');
  await reviewTieredJob(job);
  assert.equal((await verify(job)).ready, true);
  const knowledge = JSON.parse(await readFile(path.join(job, 'knowledge.json'), 'utf8'));
  knowledge.facts.push({id: 'fan1-pins', subject: 'FAN1', predicate: 'pin_count', value: 4, status: 'verified', sourceIds: ['manual'], conditions: ['SYNTHETIC test only']});
  await writeFile(path.join(job, 'knowledge.json'), JSON.stringify(knowledge, null, 2) + '\n');
  const report = await verify(job);
  assert.deepEqual(gateOf(report, 'review').issues, ['Inventory/knowledge review missing or stale']);
  assert.deepEqual(report.tiers.tiers.interfaces, {JHDR1: null, FAN1: null, MH1: null, MH2: null});
  // The revision budget is spent, but only the review is stale: re-review, do not stop.
  assert.equal(report.status, 'needs_work');
  assert.match(report.next, /Run part_render, compare each interface close-up/);
});

await test('An interface missing from the instance review loses its tier while the others keep theirs', async () => {
  const job = await reviewedJob();
  const review = JSON.parse(await readFile(path.join(job, 'review.json'), 'utf8'));
  review.sockets = review.sockets.filter(s => s.interfaceId !== 'FAN1');
  await writeFile(path.join(job, 'review.json'), JSON.stringify(review, null, 2) + '\n');
  const report = await verify(job);
  assert.deepEqual(gateOf(report, 'review').issues, ['No instance review: FAN1']);
  assert.deepEqual(report.tiers.tiers.interfaces, {JHDR1: 'T2', FAN1: null, MH1: 'T2', MH2: 'T2'});
  assert.match(gateOf(report, 'tiers').issues.join('; '), /FAN1 needs for T0: socket\.orientation not passed; review\.type not passed; review\.position not passed; review\.orientation not passed/);
});

await test('A sources index entry changed after part_build fails the references and library gates', async () => {
  const fresh = resolveRoots(await createLibrary());
  await releaseFixtures(fresh);
  const job = await reviewedJob(fresh);
  assert.equal((await verify(job, fresh)).ready, true);
  const indexFile = path.join(fresh.libraryRoot, 'sources', 'index.json');
  const index = JSON.parse(await readFile(indexFile, 'utf8'));
  index.sources[0].sha256 = await openStore(fresh.storeRoot).put(Buffer.from('SYNTHETIC revised header drawing'));
  await writeFile(indexFile, JSON.stringify(index, null, 2) + '\n');
  const report = await verify(job, fresh);
  assert.match(gateOf(report, 'references').issues.join('; '), /Library source lib:synthetic-header-drawing changed after part_build; run part_build/);
  assert.match(gateOf(report, 'library').issues.join('; '), /Library source lib:synthetic-header-drawing changed since release; release a new component version/);
  assert.equal(report.ready, false);
});
```

The first, third and fourth tests pin existing behaviour (the coverage gaps) and pass as soon as they are added. The second test is the one that must fail.

- [ ] **Step 8: Run the build tests to verify the freshness test fails**

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected:
- 34 `PASS` lines; the last of them is `PASS A hand-made job switched to target tiered ...`.
- Then an `AssertionError` whose `actual` is `{ JHDR1: 'T2', FAN1: 'T1', MH1: 'T2', MH2: 'T2' }` and whose `expected` is all `null`.
- Exit code 1.

- [ ] **Step 9: Share review freshness between the review gate and the tier checks**

In `skills/pc-part-reconstruction/scripts/tiered-gates.mjs`, replace the start of `tieredReviewGate`

```js
export async function tieredReviewGate({root, asset, assetSha, review, receiptIds, glbHash, inventorySha, knowledgeSha}) {
  const issues = [];
  if (review?.knowledgeSha256 !== knowledgeSha || review?.inventorySha256 !== inventorySha) issues.push('Inventory/knowledge review missing or stale');
  if (!review || review.modelSha256 !== glbHash || review.assetSha256 !== assetSha) issues.push('Review missing or stale after model/contract changes');
```

with:

```js
// The instance review is current only for the model, contract, inventory and knowledge it was made against.
// The review gate and the tier checks both use this, so a stale review never counts toward a tier.
export function tieredReviewFreshness({review, glbHash, assetSha, inventorySha, knowledgeSha}) {
  const issues = [];
  if (review?.knowledgeSha256 !== knowledgeSha || review?.inventorySha256 !== inventorySha) issues.push('Inventory/knowledge review missing or stale');
  if (!review || review.modelSha256 !== glbHash || review.assetSha256 !== assetSha) issues.push('Review missing or stale after model/contract changes');
  return issues;
}

export async function tieredReviewGate({root, asset, assetSha, review, receiptIds, glbHash, inventorySha, knowledgeSha}) {
  const issues = tieredReviewFreshness({review, glbHash, assetSha, inventorySha, knowledgeSha});
```

In `tieredGates`, replace

```js
export async function tieredGates({root, state, roots, asset, review, gltf, glbHash, assetSha, gates, open = []}) {
```

with

```js
export async function tieredGates({root, state, roots, asset, review, gltf, glbHash, assetSha, inventorySha, knowledgeSha, gates, open = []}) {
```

and replace

```js
  const reviewFresh = review?.modelSha256 === glbHash && review?.assetSha256 === assetSha;
```

with:

```js
  const reviewFresh = tieredReviewFreshness({review, glbHash, assetSha, inventorySha, knowledgeSha}).length === 0;
```

- [ ] **Step 10: Pass the hashes and stop counting a stale tiered review as a model failure**

In `skills/pc-part-reconstruction/scripts/workflow.mjs`, line 100, replace

```js
const tiering=tiered?await tieredGates({root,state,roots,asset:a,review:q,gltf,glbHash,assetSha:asset.sha,gates,open:memory.open}):null;
```

with:

```js
const tiering=tiered?await tieredGates({root,state,roots,asset:a,review:q,gltf,glbHash,assetSha:asset.sha,inventorySha:inventory?.sha,knowledgeSha:knowledge?.sha,gates,open:memory.open}):null;
```

On line 101, replace

```js
loopExhausted=attempts>=state.maxModelRevisions&&gates.some(g=>['model','review','appearance','socket_geometry','measured'].includes(g.id)&&g.status!=='pass')
```

with:

```js
modelGates=tiered?['model','appearance','socket_geometry','measured']:['model','review','appearance','socket_geometry','measured'],loopExhausted=attempts>=state.maxModelRevisions&&gates.some(g=>modelGates.includes(g.id)&&g.status!=='pass')
```

Then insert this comment line directly above line 101:

```js
 // A stale tiered review needs a re-review, not another model, so it does not exhaust the revision loop.
```

- [ ] **Step 11: Run every check**

Run the nine checks from Global Constraints.
Expected: 61, 27, 23, 31, 33 (library), 15, 14, 37 (build), 10, which is 251 in all, each ending with its summary line.

- [ ] **Step 12: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/library.mjs skills/pc-part-reconstruction/scripts/tiered-gates.mjs skills/pc-part-reconstruction/scripts/workflow.mjs skills/pc-part-reconstruction/scripts/check-library.mjs skills/pc-part-reconstruction/scripts/check-build.mjs
git commit -m "fix: lazy three.js import, trusted releases, shared tiered review freshness and the tiered budget stop"
```


### Task 2: Contact-grid segments, keying per parameters and unmodelled contacts

Plan 2's layout is one grid with columns along +X and rows along +Z. It cannot express any of these:
- the PCIe key gap
- the DDR5 notch
- contacts on two sides of an edge card
- a half-pitch stagger
- header rows that run towards -Z

The e48523c contacts need all of these.

This task adds segments to `expected(params)`:
- Each segment has its own pin 1 and its own column and row steps.
- Positions are numbered continuously across segments.

It also adds two smaller things:
- Keying per parameter combination.
- A contract state for connectors whose contacts are not modelled. e48523c left the contacts of the PCIe x1-electrical slots, the M.2 sockets, AM5 and others unmodelled. Today the contract would state "0 positions, verified" for them.

**Files:**
- Modify: `skills/pc-part-reconstruction/scripts/measured-checks.mjs` (new `contactSegments`, `contactTotal`, `contactCell`; per-segment pitch in `measureContactGrid`)
- Modify: `skills/pc-part-reconstruction/scripts/library.mjs` (`validateComponent`, `validateExpected`, `goldenTest`)
- Modify: `generators/shared/contract.mjs` (`interfaceContract`)
- Modify: `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs` (new `SEGMENTED_COMPONENTS`)
- Test: `skills/pc-part-reconstruction/scripts/check-tiers.mjs`, `check-library.mjs`, `check-build.mjs`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - **The segmented layout form.** `expected(params)` may return `segments: [{firstPosition, rows, cols, numbering, pin1Mm: [x,y,z], colStepMm: [x,y,z], rowStepMm: [x,y,z]}]` instead of `rows`, `cols`, `numbering`, `pitchMm` and `pin1Mm`.
    - Segment 1 starts at position 1. Each later segment starts right after the previous one.
    - Inside a segment, position `local` (from 1) sits at grid index `gridIndex(segment, local)`, at `pin1Mm + col * colStepMm + row * rowStepMm`.
    - A stagger or a second side is a step with more than one non-zero axis.
  - **Keying.** `expected(params).keying` may be a non-empty string or `null`. It overrides `component.json` `keying` in the contract.
  - **New exports in `measured-checks.mjs`:**
    - `contactSegments(expected): Segment[]`. The single grid becomes one segment with `colStepMm: [pitch.col, 0, 0]` and `rowStepMm: [0, 0, pitch.row]`; an empty grid gives `[]`.
    - `contactTotal(expected): number`
    - `contactCell(expected, position): [x,y,z] | null`
  - **`measureContactGrid` return value.** It now returns `{status, issues, count, pitchMm, segments: [{firstPosition, pitchMm: {row, col}}]}`. `pitchMm` is segment 1's pitch.
  - **`component.json` `contacts.modeled: false`.** Such a component declares that its contacts are not modelled. Every combination must then have no contacts, and a non-mount may then use `gender: "unknown"`.
  - **Contract for unmodelled contacts.** A non-mount instance whose `expected().populated` is 0 gets a contract with:
    - `positions` and `populated` set to `{value: null, status: 'unknown', sourceIds: []}`
    - `layout` set to `{rows: null, columns: null, missingPositions: [], numbering: null, status: 'unknown', sourceIds: []}`
    - unknown `pin1` and `pinout`
    - `modeledCount: 0`
  - **Contract for segmented layouts.** The layout is `{rows: null, columns: null, segments: [{firstPosition, rows, columns, numbering}], missingPositions, numbering: 'segmented', status, sourceIds}`.
  - **Fixtures.** `SEGMENTED_COMPONENTS` in `test-library-fixture.mjs`:
    - `edge-slot@1.0.0`, with param `population: full | unknown`
    - `bare-socket@1.0.0`, with `contacts.modeled: false`

- [ ] **Step 1: Add the synthetic segmented fixtures**

In `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs`, insert this block immediately before `export async function writeComponent(`:

```js
// SYNTHETIC layouts beyond one grid. edge-slot is a two-sided edge-card slot with a key gap: four segments,
// positions 1-7 on the -Z side and 8-14 on the +Z side, numbered continuously. Its 'unknown' population leaves
// the contacts unmodelled. bare-socket is a receptacle whose contacts are not modelled at all.
const slotPrefix = `import {box, material, mesh, group} from '../../../kernel/geometry.mjs';
// SYNTHETIC test component: an invented 1 mm edge-card slot, not a real connector.
const contactMaterial = material('synthetic-contact', [0.85, 0.65, 0.2], 1, 0.35);
const housingMaterial = material('synthetic-housing', [0.05, 0.05, 0.06], 0, 0.8);
const OUTLINE = {min: [-1, 0, -2], max: [8.5, 4, 2]};
const housing = () => mesh('housing', box([9.5, 1, 4], [3.75, 0.5, 0]), housingMaterial);
const FRAME = {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]};
`;

export const SEGMENTED_COMPONENTS = {
  'edge-slot@1.0.0': {
    component: {
      id: 'edge-slot', version: '1.0.0', status: 'candidate', family: 'synthetic-edge-slot', matingRole: 'edge_card_receptacle', gender: 'spring_contact', pinoutRequired: false,
      params: {population: {enum: ['full', 'unknown']}},
      keying: null,
      frame: {origin: 'slot centre line at the first contact', insertionAxis: [0, 1, 0]},
      supplierParts: [], mates: [], shapeTier: 'T1'
    },
    mating: slotPrefix + `
const SEGMENTS = [
  {firstPosition: 1, rows: 1, cols: 3, numbering: 'row_major', pin1Mm: [0, 2, -1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]},
  {firstPosition: 4, rows: 1, cols: 4, numbering: 'row_major', pin1Mm: [4.5, 2, -1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]},
  {firstPosition: 8, rows: 1, cols: 3, numbering: 'row_major', pin1Mm: [0, 2, 1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]},
  {firstPosition: 11, rows: 1, cols: 4, numbering: 'row_major', pin1Mm: [4.5, 2, 1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]}
];

export function expected({population}) {
  if (population === 'unknown') {
    return {positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null, keying: 'synthetic-key-gap', outlineMm: OUTLINE};
  }
  const positions = [];
  for (const s of SEGMENTS) for (let c = 0; c < s.cols; c++) positions.push({position: s.firstPosition + c, mm: [s.pin1Mm[0] + c, s.pin1Mm[1], s.pin1Mm[2]]});
  return {positions, populated: positions.length, missing: [], segments: SEGMENTS, keying: 'synthetic-key-gap', outlineMm: OUTLINE};
}

export function build(params) {
  const e = expected(params);
  const contacts = e.positions.map(p => mesh('contact' + p.position, box([0.4, 2, 0.3], p.mm), contactMaterial, {featureType: 'contact', contactPosition: p.position}));
  const walls = [-1, 1].map(side => mesh('wall' + side, box([9.5, 3, 1], [3.75, 2.5, side * 1.5]), housingMaterial));
  return {object3d: group('edge-slot', [housing(), ...walls, ...contacts]), contacts: e.positions.map(p => p.position), frame: FRAME, keepOut: []};
}
`
  },
  'bare-socket@1.0.0': {
    component: {
      id: 'bare-socket', version: '1.0.0', status: 'candidate', family: 'synthetic-bare-socket', matingRole: 'receptacle', gender: 'unknown', pinoutRequired: false,
      contacts: {modeled: false},
      keying: null,
      frame: {origin: 'socket centre', insertionAxis: [0, 1, 0]},
      supplierParts: [], mates: [], shapeTier: 'T1'
    },
    mating: slotPrefix + `
export function expected() {
  return {positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null, outlineMm: {min: [-1, 0, -2], max: [8.5, 1, 2]}};
}

export function build() {
  return {object3d: group('bare-socket', [housing()]), contacts: [], frame: FRAME, keepOut: []};
}
`
  }
};
```

`createLibrary()` does not write these components, so existing tests and fixture counts are unchanged.

- [ ] **Step 2: Write the failing measured-check tests**

In `skills/pc-part-reconstruction/scripts/check-tiers.mjs`, change the `measured-checks.mjs` import to:

```js
import {gridIndex, gridCell, contactSegments, contactCell, contactTotal, measureContactGrid, measureOutline} from './measured-checks.mjs';
```

Insert these tests immediately before the final `console.log(passed + ' tier and measured-check tests passed; ...')` line:

```js
// A SYNTHETIC two-sided edge slot with a key gap: four segments numbered 1..14 on an invented 1 mm pitch.
const slot = {
  missing: [], outlineMm: {min: [-1, 0, -2], max: [8.5, 4, 2]},
  segments: [
    {firstPosition: 1, rows: 1, cols: 3, numbering: 'row_major', pin1Mm: [0, 2, -1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]},
    {firstPosition: 4, rows: 1, cols: 4, numbering: 'row_major', pin1Mm: [4.5, 2, -1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]},
    {firstPosition: 8, rows: 1, cols: 3, numbering: 'row_major', pin1Mm: [0, 2, 1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]},
    {firstPosition: 11, rows: 1, cols: 4, numbering: 'row_major', pin1Mm: [4.5, 2, 1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]}
  ]
};
slot.positions = Array.from({length: 14}, (_, i) => ({position: i + 1}));
slot.populated = 14;
const slotCentres = () => slot.positions.map(p => ({position: p.position, center: contactCell(slot, p.position)}));

await test('Segmented layouts number positions continuously, each segment on its own steps', async () => {
  assert.equal(contactTotal(slot), 14);
  assert.deepEqual(contactCell(slot, 3), [2, 2, -1]);
  assert.deepEqual(contactCell(slot, 4), [4.5, 2, -1]);
  assert.deepEqual(contactCell(slot, 11), [4.5, 2, 1]);
  assert.equal(contactCell(slot, 15), null);
  // The single-grid form is one segment: columns along +X, rows along +Z.
  assert.deepEqual(contactSegments(grid), [{firstPosition: 1, rows: 2, cols: 5, numbering: 'column_major', pin1Mm: [0, 3, 0], colStepMm: [2.54, 0, 0], rowStepMm: [0, 0, 2.54]}]);
  for (let p = 1; p <= 10; p++) assert.deepEqual(contactCell(grid, p), gridCell(grid, p));
  assert.deepEqual(contactSegments({rows: 0, cols: 0, numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null}), []);
  // A half-pitch stagger onto a second side is a row step with two non-zero axes.
  const staggered = {segments: [{firstPosition: 1, rows: 2, cols: 3, numbering: 'column_major', pin1Mm: [0, 0, 0], colStepMm: [1, 0, 0], rowStepMm: [0.5, -0.8, 0]}]};
  assert.equal(contactTotal(staggered), 6);
  assert.deepEqual(contactCell(staggered, 2), [0.5, -0.8, 0]);
  assert.deepEqual(contactCell(staggered, 3), [1, 0, 0]);
});

await test('A segmented layout is measured per segment, and a wrong segment pitch names its segment', async () => {
  const check = centres => measureContactGrid({centres, expected: slot, toleranceMm: 0.01});
  const result = check(slotCentres());
  assert.equal(result.status, 'pass', result.issues.join('; '));
  assert.equal(result.segments.length, 4);
  assert.ok(Math.abs(result.segments[1].pitchMm.col - 1) < 1e-9);
  assert.equal(result.segments[0].pitchMm.row, null);
  // Stretch segment 2 (positions 4-7) by 2% along X from its first contact.
  const stretched = slotCentres().map(c => (c.position >= 4 && c.position <= 7 ? {...c, center: [4.5 + (c.center[0] - 4.5) * 1.02, c.center[1], c.center[2]]} : c));
  assert.match(check(stretched).issues.join('; '), /Segment 2 measured col pitch 1\.0200 mm, expected 1 mm/);
  // A contact placed as if the key gap were not there.
  const closed = slotCentres().map(c => (c.position === 4 ? {...c, center: [3, 2, -1]} : c));
  assert.match(check(closed).issues.join('; '), /Contact 4 is 1\.5000 mm from its grid cell/);
});
```

- [ ] **Step 3: Run the measured-check tests to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-tiers.mjs`
Expected: no `PASS` lines; `SyntaxError: The requested module './measured-checks.mjs' does not provide an export named 'contactCell'`; exit code 1.

- [ ] **Step 4: Implement segments in measured-checks.mjs**

In `skills/pc-part-reconstruction/scripts/measured-checks.mjs`, keep `gridIndex` and `gridCell` unchanged, and insert directly after `gridCell`:

```js

// The contact layout as segments numbered continuously: segment k holds positions firstPosition ..
// firstPosition + rows * cols - 1. Inside a segment, columns advance by colStepMm and rows by rowStepMm from the
// segment's pin1Mm, in the segment's numbering. A key gap or a notch starts a new segment; a second side or a
// half-pitch stagger is a step with more than one non-zero axis. The single-grid form {rows, cols, numbering,
// pitchMm, pin1Mm} is one segment with columns along +X and rows along +Z; an empty grid has no segments.
export function contactSegments(expected) {
  if (Array.isArray(expected.segments)) return expected.segments;
  if (!expected.rows || !expected.cols) return [];
  return [{
    firstPosition: 1, rows: expected.rows, cols: expected.cols, numbering: expected.numbering, pin1Mm: expected.pin1Mm,
    colStepMm: [expected.pitchMm.col, 0, 0], rowStepMm: [0, 0, expected.pitchMm.row]
  }];
}

// Positions in the layout, populated or missing.
export const contactTotal = expected => contactSegments(expected).reduce((total, s) => total + s.rows * s.cols, 0);

// The segment that holds a position, and the position's number inside that segment (from 1).
function locate(expected, position) {
  for (const segment of contactSegments(expected)) {
    const local = position - segment.firstPosition + 1;
    if (local >= 1 && local <= segment.rows * segment.cols) return {segment, local};
  }
  return null;
}

// Cell centre of a position in the component frame, or null when no segment holds the position.
export function contactCell(expected, position) {
  const found = locate(expected, position);
  if (!found) return null;
  const {segment, local} = found;
  const {row, col} = gridIndex(segment, local);
  return [0, 1, 2].map(axis => segment.pin1Mm[axis] + col * segment.colStepMm[axis] + row * segment.rowStepMm[axis]);
}
```

Replace the head of `measuredPitch`

```js
// Pitch measured from centres of grid-adjacent contacts.
function measuredPitch(byPosition, expected) {
  const cells = new Map();
  for (const [position, centre] of byPosition) {
    const {row, col} = gridIndex(expected, position);
    cells.set(row + ',' + col, centre);
  }
```

with:

```js
// Pitch measured from centres of grid-adjacent contacts within one segment.
function measuredPitch(byPosition, segment) {
  const cells = new Map();
  for (const [position, centre] of byPosition) {
    const local = position - segment.firstPosition + 1;
    if (local < 1 || local > segment.rows * segment.cols) continue;
    const {row, col} = gridIndex(segment, local);
    cells.set(row + ',' + col, centre);
  }
```

The rest of `measuredPitch` (the `along` helper and its return) stays.

In `measureContactGrid`, change the second comment line to `// Checks count, numbering, each contact against its cell, pin 1, uniqueness and the pitch of every segment.`. Then replace

```js
    byPosition.set(c.position, c.center);
    const error = distance(c.center, transformPoint(expectedToFrame, gridCell(expected, c.position)));
```

with:

```js
    const cell = contactCell(expected, c.position);
    if (!cell) {
      issues.push('Contact position ' + c.position + ' is outside every layout segment');
      continue;
    }
    byPosition.set(c.position, c.center);
    const error = distance(c.center, transformPoint(expectedToFrame, cell));
```

and replace everything from the pin 1 check to the end of the function

```js
  if (populated.has(1) && byPosition.has(1) && distance(byPosition.get(1), transformPoint(expectedToFrame, expected.pin1Mm)) > toleranceMm) {
    issues.push('Pin 1 is not at its expected location');
  }
  const pitchMm = measuredPitch(byPosition, expected);
  for (const axis of ['row', 'col']) {
    if (pitchMm[axis] !== null && Math.abs(pitchMm[axis] - expected.pitchMm[axis]) > toleranceMm) {
      issues.push('Measured ' + axis + ' pitch ' + pitchMm[axis].toFixed(4) + ' mm, expected ' + expected.pitchMm[axis] + ' mm');
    }
  }
  return {status: issues.length ? 'fail' : 'pass', issues, count: centres.length, pitchMm};
}
```

with:

```js
  if (populated.has(1) && byPosition.has(1) && distance(byPosition.get(1), transformPoint(expectedToFrame, contactCell(expected, 1))) > toleranceMm) {
    issues.push('Pin 1 is not at its expected location');
  }
  const segmented = Array.isArray(expected.segments);
  const segments = contactSegments(expected).map((segment, index) => {
    const pitchMm = measuredPitch(byPosition, segment);
    const declared = {row: Math.hypot(...segment.rowStepMm), col: Math.hypot(...segment.colStepMm)};
    for (const axis of ['row', 'col']) {
      if (pitchMm[axis] !== null && Math.abs(pitchMm[axis] - declared[axis]) > toleranceMm) {
        const what = segmented ? 'Segment ' + (index + 1) + ' measured ' : 'Measured ';
        issues.push(what + axis + ' pitch ' + pitchMm[axis].toFixed(4) + ' mm, expected ' + Number(declared[axis].toFixed(4)) + ' mm');
      }
    }
    return {firstPosition: segment.firstPosition, pitchMm};
  });
  return {status: issues.length ? 'fail' : 'pass', issues, count: centres.length, pitchMm: segments[0]?.pitchMm ?? {row: null, col: null}, segments};
}
```

The single-grid cells are unchanged, because `x + 0` and `0 * pitch` add nothing in floating point. The existing messages are also unchanged: for 2.54, `Number((2.54).toFixed(4))` prints `2.54`. `Math.hypot(...step)` spreads a three-element vector, not geometry, so it is allowed.

- [ ] **Step 5: Run the measured-check tests to verify they pass**

Run: `node skills/pc-part-reconstruction/scripts/check-tiers.mjs`
Expected: 16 `PASS` lines, then `16 tier and measured-check tests passed; all fixtures are synthetic.`

- [ ] **Step 6: Write the failing library tests**

In `skills/pc-part-reconstruction/scripts/check-library.mjs`, change the fixture import to:

```js
import {FIXTURE_COMPONENTS, SEGMENTED_COMPONENTS, createLibrary, writeComponent} from './test-library-fixture.mjs';
```

Insert these tests immediately before the final `console.log(passed + ' store and library tests passed; ...')` line:

```js
await test('expected() may give segments, and broken segment chains, mixed forms and bad keying are refused', async () => {
  const {expected} = await import('data:text/javascript,' + encodeURIComponent(SEGMENTED_COMPONENTS['edge-slot@1.0.0'].mating.replace(/^import .*$/m, 'const box=()=>{},material=()=>{},mesh=()=>{},group=()=>{};')));
  const good = expected({population: 'full'});
  assert.deepEqual(validateExpected(good, 'x'), []);
  assert.deepEqual(validateExpected(expected({population: 'unknown'}), 'x'), []);
  const issues = edit => {
    const copy = structuredClone(good);
    edit(copy);
    return validateExpected(copy, 'x').join('; ');
  };
  assert.match(issues(e => (e.segments[1].firstPosition = 5)), /segment 2 must start at position 4/);
  assert.match(issues(e => (e.rows = 1)), /segments replace rows, cols, numbering, pitchMm and pin1Mm; use one form/);
  assert.match(issues(e => (e.segments = [])), /segments must be a non-empty array/);
  assert.match(issues(e => (e.segments[2].colStepMm = [1, 0])), /segment 3 needs pin1Mm, colStepMm and rowStepMm as \[x, y, z\]/);
  assert.match(issues(e => (e.positions[4].mm[0] += 0.5)), /position 5 is not at its segment grid cell/);
  assert.match(issues(e => (e.keying = '')), /keying must be a non-empty string or null/);
  assert.match(issues(e => {
    e.positions.pop();
    e.populated = 13;
  }), /populated plus missing must equal the 14 layout positions/);
});

await test('A segmented slot passes the golden test; only contacts.modeled false lets a connector leave gender unknown', async () => {
  const {libraryRoot} = await createLibrary();
  for (const [ref, definition] of Object.entries(SEGMENTED_COMPONENTS)) await writeComponent(libraryRoot, ref, structuredClone(definition));
  const slot = await golden(libraryRoot, 'edge-slot@1.0.0');
  assert.equal(slot.status, 'pass', slot.issues.join('; '));
  assert.equal(slot.combos.length, 2);
  const bare = await golden(libraryRoot, 'bare-socket@1.0.0');
  assert.equal(bare.status, 'pass', bare.issues.join('; '));
  const where = {id: 'edge-slot', version: '1.0.0'};
  const component = () => structuredClone(SEGMENTED_COMPONENTS['edge-slot@1.0.0'].component);
  assert.match(validateComponent({...component(), gender: 'unknown'}, where).join('; '), /Contact gender must be known unless contacts\.modeled is false/);
  assert.deepEqual(validateComponent({...component(), gender: 'unknown', contacts: {modeled: false}}, where), []);
  assert.match(validateComponent({...component(), contacts: {modeled: 'no'}}, where).join('; '), /contacts\.modeled must be true or false/);
  // contacts.modeled false must hold for every combination, and an unmodelled combination declares no layout.
  await writeComponent(libraryRoot, 'edge-slot@1.0.0', {...structuredClone(SEGMENTED_COMPONENTS['edge-slot@1.0.0']), component: {...component(), contacts: {modeled: false}}});
  assert.match((await golden(libraryRoot, 'edge-slot@1.0.0')).issues.join('; '), /"population":"full"\}: contacts\.modeled is false, so expected\(\) must have no contacts/);
  const mating = SEGMENTED_COMPONENTS['edge-slot@1.0.0'].mating.replace("positions: [], populated: 0, rows: 0, cols: 0, missing: []", "positions: [], populated: 0, rows: 1, cols: 2, missing: [1, 2]");
  await writeComponent(libraryRoot, 'edge-slot@1.0.0', {component: component(), mating});
  assert.match((await golden(libraryRoot, 'edge-slot@1.0.0')).issues.join('; '), /"population":"unknown"\}: a connector without modelled contacts must declare no layout/);
});
```

- [ ] **Step 7: Run the library tests to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected:
- 33 `PASS` lines.
- Then an `AssertionError` whose `actual` lists `x: rows and cols must be non-negative integers`, `x: numbering must be one of row_major, column_major, zigzag` and `x: pitchMm needs finite row and col`.
- Exit code 1.

- [ ] **Step 8: Implement segments, keying and contacts.modeled in library.mjs**

In `skills/pc-part-reconstruction/scripts/library.mjs`, change the `measured-checks.mjs` import to:

```js
import {DEFAULT_TOLERANCE_MM, contactCell, contactTotal, measureContactGrid, measureOutline} from './measured-checks.mjs';
```

In `validateComponent`, replace

```js
  const mount = component.matingRole === 'mount';
  if (!genders.has(component.gender)) issues.push('gender must be one of ' + [...genders].join(', '));
  else if (mount !== (component.gender === 'unknown')) issues.push(mount ? 'Contactless mounts use gender unknown' : 'Contact gender must be known');
```

with:

```js
  const mount = component.matingRole === 'mount';
  // contacts.modeled false: a connector whose contacts are not modelled yet. Its gender may stay unknown.
  const modeled = component.contacts?.modeled;
  if (modeled !== undefined && typeof modeled !== 'boolean') issues.push('contacts.modeled must be true or false');
  if (!genders.has(component.gender)) issues.push('gender must be one of ' + [...genders].join(', '));
  else if (mount && component.gender !== 'unknown') issues.push('Contactless mounts use gender unknown');
  else if (!mount && component.gender === 'unknown' && modeled !== false) issues.push('Contact gender must be known unless contacts.modeled is false');
```

Replace the whole of `validateExpected`, together with the comment line above it, with:

```js
const SINGLE_GRID = ['rows', 'cols', 'numbering', 'pitchMm', 'pin1Mm'];

// Segments of a segmented layout: each needs a size, a numbering and its steps, and each starts right after the
// previous one, so positions are numbered continuously from 1.
function segmentIssues(segments) {
  if (!Array.isArray(segments) || !segments.length) return ['segments must be a non-empty array'];
  const issues = [];
  let next = 1;
  segments.forEach((segment, index) => {
    const where = 'segment ' + (index + 1);
    if (!Number.isInteger(segment?.rows) || !Number.isInteger(segment?.cols) || segment.rows < 1 || segment.cols < 1) issues.push(where + ' needs integer rows and cols of at least 1');
    if (!NUMBERINGS.includes(segment?.numbering)) issues.push(where + ' numbering must be one of ' + NUMBERINGS.join(', '));
    if (!finite3(segment?.pin1Mm) || !finite3(segment?.colStepMm) || !finite3(segment?.rowStepMm)) issues.push(where + ' needs pin1Mm, colStepMm and rowStepMm as [x, y, z]');
    if (segment?.firstPosition !== next) issues.push(where + ' must start at position ' + next);
    next += (segment?.rows * segment?.cols) || 0;
  });
  return issues;
}

// expected(params) must describe a consistent layout: every populated position at its cell, counts that add up.
// The layout is either one grid (rows, cols, numbering, pitchMm, pin1Mm) or a list of segments.
export function validateExpected(expected, label) {
  const issues = [], fail = message => issues.push(label + ': ' + message);
  if (!expected || typeof expected !== 'object') return [label + ': expected() must return an object'];
  const {positions, populated, rows, cols, missing, numbering, pitchMm, pin1Mm, outlineMm, segments, keying} = expected;
  if (segments !== undefined) {
    if (SINGLE_GRID.some(key => expected[key] !== undefined)) fail('segments replace rows, cols, numbering, pitchMm and pin1Mm; use one form');
    segmentIssues(segments).forEach(fail);
  } else {
    if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 0 || cols < 0) fail('rows and cols must be non-negative integers');
    if (!NUMBERINGS.includes(numbering)) fail('numbering must be one of ' + NUMBERINGS.join(', '));
    if (!Number.isFinite(pitchMm?.row) || !Number.isFinite(pitchMm?.col) || pitchMm.row < 0 || pitchMm.col < 0) fail('pitchMm needs finite row and col');
  }
  if (keying !== undefined && keying !== null && (typeof keying !== 'string' || !keying)) fail('keying must be a non-empty string or null');
  if (!Array.isArray(positions) || positions.some(p => !Number.isInteger(p?.position) || !finite3(p?.mm))) fail('positions must be [{position, mm: [x, y, z]}]');
  if (!Array.isArray(missing) || missing.some(p => !Number.isInteger(p)) || new Set(missing).size !== missing.length) fail('missing must be unique integers');
  if (!finite3(outlineMm?.min) || !finite3(outlineMm?.max) || outlineMm.min.some((v, a) => v > outlineMm.max[a])) fail('outlineMm needs min <= max');
  if (issues.length) return issues;
  const total = contactTotal(expected), numbers = positions.map(p => p.position);
  if (populated !== positions.length) fail('populated ' + populated + ' differs from ' + positions.length + ' positions');
  if (new Set(numbers).size !== numbers.length) fail('duplicate positions');
  if (numbers.some(p => p < 1 || p > total || missing.includes(p))) fail('positions must be 1..' + total + ' (every layout position) and not missing');
  if (missing.some(p => p < 1 || p > total)) fail('missing positions must be 1..' + total);
  if (positions.length + missing.length !== total) fail('populated plus missing must equal the ' + total + ' layout positions');
  if (positions.length) {
    if (segments === undefined && !finite3(pin1Mm)) fail('pin1Mm is required when contacts are populated');
    else {
      for (const p of positions) {
        const cell = contactCell(expected, p.position);
        if (Math.hypot(cell[0] - p.mm[0], cell[1] - p.mm[1], cell[2] - p.mm[2]) > 1e-6) fail('position ' + p.position + ' is not at its ' + (segments === undefined ? numbering : 'segment') + ' grid cell');
      }
    }
  }
  return issues;
}
```

In `goldenTest`, directly after the block

```js
    const shape = [...validateExpected(expected, label), ...builtIssues(built, label)];
    if (shape.length) {
      issues.push(...shape);
      continue;
    }
```

insert:

```js
    // A connector with no populated contacts is unmodelled: its contract says unknown, so it declares no layout.
    if (component.matingRole !== 'mount' && expected.populated === 0 && contactTotal(expected) !== 0) issues.push(label + ': a connector without modelled contacts must declare no layout (rows and cols 0, no segments)');
    if (component.contacts?.modeled === false && expected.populated !== 0) issues.push(label + ': contacts.modeled is false, so expected() must have no contacts');
```

The existing test regex `/Contact gender must be known/` still matches the longer message.

- [ ] **Step 9: Run the library tests to verify they pass**

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: 35 `PASS` lines, then `35 store and library tests passed; all components and sources are synthetic.`

- [ ] **Step 10: Write the failing contract test**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, add `SEGMENTED_COMPONENTS` to the `./test-library-fixture.mjs` import list, directly after `FIXTURE_COMPONENTS`.

Insert this test immediately before the final `console.log(passed + ' generator and build tests passed; ...')` line:

```js
await test('Segmented, keyed and unmodelled connectors get matching contracts, and segmented contacts are measured', async () => {
  const roots = resolveRoots(await createLibrary());
  for (const [ref, definition] of Object.entries(SEGMENTED_COMPONENTS)) await writeComponent(roots.libraryRoot, ref, structuredClone(definition));
  const part = syntheticPart();
  const evidence = structuredClone(part.instances[0].evidence);
  part.instances.push(
    {id: 'SLOT1', component: 'edge-slot@1.0.0', params: {population: 'full'}, placement: {positionMm: [30, 0, 60], rotationDeg: 90, side: 'top'}, evidence},
    {id: 'SLOT2', component: 'edge-slot@1.0.0', params: {population: 'unknown'}, placement: {positionMm: [50, 0, 60], rotationDeg: 0, side: 'top'}, evidence},
    {id: 'SOCK1', component: 'bare-socket@1.0.0', params: {}, placement: {positionMm: [80, 0, 60], rotationDeg: 0, side: 'top'}, evidence}
  );
  const job = await builtJob(roots, {part});
  const asset = JSON.parse(await readFile(path.join(job, 'asset.json'), 'utf8'));
  assert.deepEqual(validateAsset(asset).errors, []);
  const contract = id => asset.interfaces.find(i => i.id === id);
  const slot = contract('SLOT1');
  assert.equal(slot.contacts.positions.value, 14);
  assert.deepEqual(slot.contacts.layout, {
    rows: null, columns: null, numbering: 'segmented', missingPositions: [], status: 'verified', sourceIds: ['manual'],
    segments: [[1, 3], [4, 4], [8, 3], [11, 4]].map(([firstPosition, columns]) => ({firstPosition, rows: 1, columns, numbering: 'row_major'}))
  });
  assert.deepEqual(slot.contacts.pin1.localMm, [0, 2, -1]);
  assert.equal(slot.polarization.code, 'synthetic-key-gap');
  // Unmodelled contacts are unknown, never zero; the gender stays as the component states it.
  const unknown = {status: 'unknown', sourceIds: []};
  for (const id of ['SLOT2', 'SOCK1']) {
    const {contacts} = contract(id);
    assert.deepEqual([contacts.positions, contacts.populated, contacts.pin1, contacts.modeledCount], [{value: null, ...unknown}, {value: null, ...unknown}, unknown, 0], id);
    assert.deepEqual(contacts.layout, {rows: null, columns: null, missingPositions: [], numbering: null, ...unknown}, id);
    assert.deepEqual(contacts.pinout, {...unknown, pins: []}, id);
  }
  assert.deepEqual(contract('SLOT2').contacts.gender, {value: 'spring_contact', status: 'verified', sourceIds: ['manual']});
  assert.deepEqual(contract('SOCK1').contacts.gender, {value: 'unknown', ...unknown});
  assert.deepEqual([contract('SLOT2').polarization.code, contract('SOCK1').polarization.code], ['synthetic-key-gap', 'none']);
  const result = await gatesOf(job, roots);
  assert.equal(result.gates.find(g => g.id === 'measured').status, 'pass', issuesOf(result, 'measured'));
});
```

- [ ] **Step 11: Run the build tests to verify the contract test fails**

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected:
- 37 `PASS` lines.
- Then an `AssertionError` whose `actual` is `[ 'SLOT1: grid dimensions disagree with positions' ]`. The old contract writes `rows: undefined` and a `NaN` position count for the segmented slot.
- Exit code 1.

- [ ] **Step 12: Write segmented, keyed and unmodelled contracts**

In `generators/shared/contract.mjs`, insert directly above `function interfaceContract(placed) {`:

```js
// The contact layout as the contract states it. A segmented layout has no single row and column count.
const layoutTotal = expected => (Array.isArray(expected.segments) ? expected.segments.reduce((total, s) => total + s.rows * s.cols, 0) : expected.rows * expected.cols);
const firstCell = expected => (Array.isArray(expected.segments) ? expected.segments[0].pin1Mm : expected.pin1Mm);
function layoutOf(expected, status, sourceIds) {
  if (!Array.isArray(expected.segments)) return {rows: expected.rows, columns: expected.cols, missingPositions: expected.missing, numbering: expected.numbering, status, sourceIds};
  const segments = expected.segments.map(s => ({firstPosition: s.firstPosition, rows: s.rows, columns: s.cols, numbering: s.numbering}));
  return {rows: null, columns: null, segments, missingPositions: expected.missing, numbering: 'segmented', status, sourceIds};
}
const unknown = () => ({status: 'unknown', sourceIds: []});
```

Generators do not import from `skills/`, so this file computes the total itself.

In `interfaceContract`, replace

```js
  const total = expected.rows * expected.cols;
  const counted = value => ({value, status: identity, sourceIds: withLib});
```

with:

```js
  const counted = value => ({value, status: identity, sourceIds: withLib});
  // A connector with no populated contacts is unmodelled: its counts, layout, pin 1 and pinout are unknown,
  // because zero would be a false claim. Only contactless mounts declare zero contacts.
  const unmodeled = !mount && expected.populated === 0;
  const keying = expected.keying !== undefined ? expected.keying : component.keying;
```

and replace

```js
      gender: mount ? {value: 'unknown', status: 'unknown', sourceIds: []} : counted(component.gender),
      positions: counted(total),
      populated: counted(expected.populated),
      layout: {rows: expected.rows, columns: expected.cols, missingPositions: expected.missing, numbering: expected.numbering, status: identity, sourceIds: withLib},
      modeledCount: expected.populated,
      pin1: mount ? {status: 'unknown', sourceIds: []} : {localMm: expected.pin1Mm, status: identity, sourceIds: withLib},
      pinout: mount ? {status: 'unknown', sourceIds: [], pins: []} : pinoutOf(placed, identity, withLib)
    },
    polarization: mount ? {code: null, status: 'unknown', sourceIds: []} : {code: component.keying ?? 'none', status: identity, sourceIds: withLib},
```

with:

```js
      gender: mount || component.gender === 'unknown' ? {value: 'unknown', ...unknown()} : counted(component.gender),
      positions: unmodeled ? {value: null, ...unknown()} : counted(layoutTotal(expected)),
      populated: unmodeled ? {value: null, ...unknown()} : counted(expected.populated),
      layout: unmodeled ? {rows: null, columns: null, missingPositions: [], numbering: null, ...unknown()} : layoutOf(expected, identity, withLib),
      modeledCount: expected.populated,
      pin1: mount || unmodeled ? unknown() : {localMm: firstCell(expected), status: identity, sourceIds: withLib},
      pinout: mount || unmodeled ? {...unknown(), pins: []} : pinoutOf(placed, identity, withLib)
    },
    polarization: mount ? {code: null, ...unknown()} : {code: keying ?? 'none', status: identity, sourceIds: withLib},
```

For mounts and for single-grid components, the contract keeps the same keys in the same order, so existing generated outputs are byte-identical.

- [ ] **Step 13: Run every check**

Run the nine checks from Global Constraints.
Expected: 61, 27, 23, 31, 35 (library), 15, 16 (tiers), 38 (build), 10, which is 256 in all.

- [ ] **Step 14: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/measured-checks.mjs skills/pc-part-reconstruction/scripts/library.mjs generators/shared/contract.mjs skills/pc-part-reconstruction/scripts/test-library-fixture.mjs skills/pc-part-reconstruction/scripts/check-tiers.mjs skills/pc-part-reconstruction/scripts/check-library.mjs skills/pc-part-reconstruction/scripts/check-build.mjs
git commit -m "feat: segmented contact layouts, keying per parameters and unmodelled contacts"
```

### Task 3: Store-backed job receipts, `source_import`, `library_source_import` and licenses

The ASUS sources already exist as bytes in git history at e48523c: the manual, three photos, the fan candidate, the AMD page and the old GLB. Spec §10 keeps job binaries in the content-addressed store, not in job directories.

This task adds two tools, both reading a local file and putting its bytes in the store:
- `source_import` records a store-backed job receipt.
- `library_source_import` adds a permanent entry to `library/sources/index.json`.

It also adds licenses:
- Every receipt may carry `license`, and a receipt without one counts as restricted.
- Each job `release.json` records the most restrictive license among the job's receipts and cited library sources.

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/sources.mjs`
- Modify: `skills/pc-part-reconstruction/scripts/evidence-ledger.mjs` (`snapshot`, `evidenceFiles`, `evidenceCurrent`)
- Modify: `skills/pc-part-reconstruction/scripts/workflow.mjs` (imports, references gate, `fetch`/`attach-source` license, `release` license)
- Modify: `skills/pc-part-reconstruction/scripts/agent-tools.mjs` (two tools, `license` options)
- Modify: `generators/shared/contract.mjs` (`assetJson` job sources)
- Test: `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`, `skills/pc-part-reconstruction/scripts/check-build.mjs`

**Interfaces:**
- Consumes: `openStore(storeRoot)` from `store.mjs` (`put`, `get`, `has`, `pathFor`); `updateWorkflow(root, mutate)` from `evidence-ledger.mjs`; `imageInfo(bytes)`.
- Produces:
  - **Exports of `sources.mjs`:**
    - `LICENSES = ['restricted', 'redistributable']`
    - `licenseOf(source): 'restricted' | 'redistributable'`
    - `restrictiveLicense(sources[]): 'restricted' | 'redistributable'`: redistributable only when every input is.
    - `licenseIssue(license | undefined): string | null`
    - `importJobSource(root, input, {storeRoot}): Promise<Receipt>`
    - `importLibrarySource({libraryRoot, storeRoot}, input): Promise<{id: 'lib:<id>', kind, title, locator, license, sha256, bytes, url?, importedAt}>`
  - **Store receipt shape:** `{id, kind, file: null, store: true, url, locator, view, sha256, bytes, retrievedAt, license, origin}`.
  - **Store receipts elsewhere:**
    - `snapshot` skips them, because workflow.json binds their hashes.
    - Observation evidence cites them as `{id, store: true, sha256}`.
    - The references gate reads them through the store.
  - **Tool `source_import`** `{job, id, kind, path, locator, sha256?, url?, view?, license?, origin?}`. `path` is a local file, absolute or relative to the current directory.
  - **Tool `library_source_import`** `{id, kind, title, locator, license, path, sha256?, url?}`. It is a library tool, so it takes no `job`.
  - **`license` option on `source_fetch` and `source_attach`.** The receipt gets `license` only when the option is given.
  - **Job `release.json`** gains `license`.
  - **`asset.json` job sources:**
    - Every source gains `license`.
    - A store receipt has no `file`. It has `url` (the original URL, or `store:sha256:<hash>`) and `sha256`.

- [ ] **Step 1: Write the failing tool tests**

In `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`, add these imports directly after the `./test-library-fixture.mjs` import:

```js
import {openStore} from './store.mjs';
import {resolveRoots} from './roots.mjs';
import {librarySources} from './library.mjs';
import {restrictiveLicense} from './sources.mjs';
```

Change `assert.equal(toolDefinitions.length,21);` to `assert.equal(toolDefinitions.length,23);`, and `'list').out).tools.length,21);` to `'list').out).tools.length,23);`.

Insert these tests immediately before the final `console.log(passed+' agent-tool and persistence tests passed; ...')` line. The file's `test` helper passes a fresh fixture job, with source `cad`, interface `fan` and the files `render.png` and `section.csv`, to every test.

```js
const importDir = async () => mkdtemp(path.join(tmpdir(), 'pc-import-test-'));
const stateOf = async job => JSON.parse(await readFile(path.join(job, 'workflow.json'), 'utf8'));

await test('source_import stores the bytes, records a store receipt, and the references gate checks the store object', async ({job}) => {
  const roots = await createLibrary();
  const photo = syntheticPng(32, 32, 'SYNTHETIC imported photo'), file = path.join(await importDir(), 'photo.png');
  await writeFile(file, photo);
  const receipt = await executeTool('source_import', {job, id: 'old-photo', kind: 'manufacturer_photo', path: file, locator: 'SYNTHETIC photo from an old commit', view: 'front', sha256: hash(photo), origin: 'SYNTHETIC git abc1234 photo.png'}, {roots});
  assert.deepEqual([receipt.file, receipt.store, receipt.sha256, receipt.license, receipt.origin, receipt.view], [null, true, hash(photo), 'restricted', 'SYNTHETIC git abc1234 photo.png', 'front']);
  const store = openStore(roots.storeRoot);
  assert.deepEqual(await store.get(hash(photo)), photo);
  assert.equal((await stateOf(job)).sources.at(-1).id, 'old-photo');
  const references = async () => (await audit(job, await stateOf(job), resolveRoots(roots))).gates.find(g => g.id === 'references');
  assert.equal((await references()).status, 'pass', (await references()).issues.join('; '));
  // An observation may cite a store receipt; its evidence is the content address, not a job file.
  const entry = await executeTool('observation_record', {job, interfaceId: 'fan', feature: 'position', verdict: 'unknown', note: 'SYNTHETIC position needs the imported photo', sourceIds: ['old-photo'], artifactFiles: ['render.png']}, {roots});
  assert.deepEqual(entry.payload.evidence.sources, [{id: 'old-photo', store: true, sha256: hash(photo)}]);
  assert.equal((await findings(job, await stateOf(job))).items[0].current, true);
  await unlink(store.pathFor(hash(photo)));
  assert.match((await references()).issues.join('; '), /Store object for source old-photo is missing or corrupt: Store has no object/);
  // Refused: changed bytes, a reused ID, and a photo that is not an image.
  await assert.rejects(executeTool('source_import', {job, id: 'old-photo-2', kind: 'manufacturer_photo', path: file, locator: 'x', sha256: '0'.repeat(64)}, {roots}), /Imported bytes hash [0-9a-f]{64}, not the expected 0{64}/);
  await assert.rejects(executeTool('source_import', {job, id: 'old-photo', kind: 'manufacturer_photo', path: file, locator: 'x'}, {roots}), /Source ID already exists/);
  await writeFile(file, 'SYNTHETIC text, not an image');
  await assert.rejects(executeTool('source_import', {job, id: 'old-text', kind: 'manufacturer_photo', path: file, locator: 'x'}, {roots}), /Photo sources must be PNG or JPEG bytes/);
});

await test('A release records the most restrictive input license, and receipts carry the license they were given', async ({job}) => {
  const roots = await createLibrary();
  const file = path.join(await importDir(), 'notes.txt');
  await writeFile(file, 'SYNTHETIC imported notes');
  await executeTool('source_import', {job, id: 'notes', kind: 'manufacturer_manual', path: file, locator: 'SYNTHETIC notes p.1', license: 'redistributable'}, {roots});
  const attached = await executeTool('source_attach', {job, id: 'section', kind: 'physical_measurement', file: 'section.csv', locator: 'SYNTHETIC section', license: 'redistributable'});
  assert.equal(attached.license, 'redistributable');
  await assert.rejects(executeTool('source_attach', {job, id: 'section-2', kind: 'physical_measurement', file: 'section.csv', locator: 'x', license: 'open'}), /license must be restricted or redistributable/);
  const released = await executeTool('part_release', {job}, {roots});
  assert.equal(released.released, true, released.next);
  // The fixture's CAD receipt was attached without a license, so it counts as restricted.
  assert.equal(released.license, 'restricted');
  assert.equal(restrictiveLicense([{license: 'redistributable'}, {license: 'redistributable'}]), 'redistributable');
  assert.equal(restrictiveLicense([{license: 'redistributable'}, {}]), 'restricted');
  assert.equal(restrictiveLicense([{license: 'redistributable'}, {license: 'public domain'}]), 'restricted');
});

await test('library_source_import stores the bytes and adds a permanent library source', async () => {
  const roots = await createLibrary();
  const file = path.join(await importDir(), 'drawing.pdf'), bytes = Buffer.from('SYNTHETIC drawing bytes');
  await writeFile(file, bytes);
  const input = {id: 'synthetic-imported-drawing', kind: 'manufacturer_drawing', title: 'SYNTHETIC imported drawing', locator: 'SYNTHETIC sheet 2', license: 'restricted', path: file, url: 'https://example.invalid/drawing.pdf'};
  const entry = await executeTool('library_source_import', input, {roots});
  assert.equal(entry.id, 'lib:synthetic-imported-drawing');
  const index = JSON.parse(await readFile(path.join(roots.libraryRoot, 'sources', 'index.json'), 'utf8'));
  assert.deepEqual(index.sources.map(s => s.id), ['synthetic-header-drawing', 'synthetic-imported-drawing']);
  assert.deepEqual([index.sources[1].sha256, index.sources[1].license, index.sources[1].url, index.sources[1].bytes], [hash(bytes), 'restricted', 'https://example.invalid/drawing.pdf', 23]);
  assert.deepEqual((await librarySources(resolveRoots(roots), ['lib:synthetic-imported-drawing'])).issues, []);
  await assert.rejects(executeTool('library_source_import', input, {roots}), /Library source lib:synthetic-imported-drawing already exists; library sources are permanent/);
  await assert.rejects(executeTool('library_source_import', {...input, id: 'lib:synthetic-x'}, {roots}), /without the lib: prefix/);
  await assert.rejects(executeTool('library_source_import', {...input, id: 'synthetic-y', license: 'public'}, {roots}), /license must be restricted or redistributable/);
  await assert.rejects(executeTool('library_source_import', {...input, id: 'synthetic-z', job: '/tmp'}, {roots}), /Unknown argument: job/);
});
```

- [ ] **Step 2: Run the tool tests to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: no `PASS` lines; `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../scripts/sources.mjs' imported from .../scripts/check-agent-tools.mjs`; exit code 1.

- [ ] **Step 3: Create sources.mjs**

Create `skills/pc-part-reconstruction/scripts/sources.mjs`:

```js
// Source imports and licenses. A job receipt names a job file (source_fetch, source_attach) or an object in the
// content-addressed store (source_import). Store objects never change, so a store receipt is bound by the hash
// that workflow.json records, and the references gate checks that the object is still in the store.
// Library sources live in library/sources/index.json, with their bytes in the store; they are permanent.
import {readFile, mkdir} from 'node:fs/promises';
import path from 'node:path';
import {confined, hash, json, save} from './job-files.mjs';
import {openStore} from './store.mjs';
import {imageInfo} from './image-info.mjs';
import {updateWorkflow} from './evidence-ledger.mjs';

export const LICENSES = ['restricted', 'redistributable'];

// A missing or unrecognised license counts as restricted.
export const licenseOf = source => (source?.license === 'redistributable' ? 'redistributable' : 'restricted');

// The most restrictive license among the inputs: redistributable only when every input is.
export const restrictiveLicense = sources => (sources.every(s => licenseOf(s) === 'redistributable') ? 'redistributable' : 'restricted');

export function licenseIssue(license) {
  return license === undefined || LICENSES.includes(license) ? null : 'license must be restricted or redistributable';
}

// Bytes of a local file to import, checked against the expected hash when one is given.
async function importBytes(input) {
  const bytes = await readFile(path.resolve(input.path));
  if (!bytes.length) throw Error('Empty source');
  const sha256 = hash(bytes);
  if (input.sha256 !== undefined && input.sha256 !== sha256) throw Error('Imported bytes hash ' + sha256 + ', not the expected ' + input.sha256);
  return {bytes, sha256};
}

const duplicate = (state, id) => {
  if (state.sources.some(s => s.id === id)) throw Error('Source ID already exists; preserve provenance instead of overwriting');
};

// Copy a local file into the store and record a store-backed receipt in the job's workflow.json.
export async function importJobSource(root, input, {storeRoot}) {
  if (!input.id || !/^[a-z0-9][a-z0-9_-]*$/i.test(input.id) || !input.kind || !input.locator) throw Error('id, kind and locator required');
  const problem = licenseIssue(input.license);
  if (problem) throw Error(problem);
  duplicate(await json(await confined(root, 'workflow.json')), input.id);
  const {bytes, sha256} = await importBytes(input);
  if (input.kind === 'manufacturer_photo' && !imageInfo(bytes)) throw Error('Photo sources must be PNG or JPEG bytes');
  await openStore(storeRoot).put(bytes);
  const receipt = {
    id: input.id, kind: input.kind, file: null, store: true, url: input.url ?? null, locator: input.locator, view: input.view ?? null,
    sha256, bytes: bytes.length, retrievedAt: new Date().toISOString(), license: input.license ?? 'restricted', origin: input.origin ?? null
  };
  // The file was read unlocked; re-check the ID against the on-disk state before saving the receipt.
  await updateWorkflow(root, current => {
    duplicate(current, input.id);
    current.sources.push(receipt);
  });
  return receipt;
}

// Copy a local file into the store and add it to library/sources/index.json under a new, permanent ID.
// There is no library writer lock: run one library import at a time.
export async function importLibrarySource({libraryRoot, storeRoot}, input) {
  if (typeof input.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(input.id)) throw Error('Library source id must be lowercase letters, digits and dashes, without the lib: prefix');
  if (!LICENSES.includes(input.license)) throw Error('license must be restricted or redistributable');
  const indexFile = path.join(libraryRoot, 'sources', 'index.json');
  let index = {sources: []};
  try {
    index = await json(indexFile);
  } catch (e) {
    if (e.code !== 'ENOENT') throw Error('library/sources/index.json is unreadable: ' + e.message);
  }
  if (index.sources.some(s => s.id === input.id)) throw Error('Library source lib:' + input.id + ' already exists; library sources are permanent, so import changed bytes under a new ID');
  const {bytes, sha256} = await importBytes(input);
  await openStore(storeRoot).put(bytes);
  const entry = {
    id: input.id, kind: input.kind, title: input.title, locator: input.locator, license: input.license, sha256, bytes: bytes.length,
    ...(input.url ? {url: input.url} : {}), importedAt: new Date().toISOString()
  };
  index.sources.push(entry);
  await mkdir(path.dirname(indexFile), {recursive: true});
  await save(indexFile, index);
  return {...entry, id: 'lib:' + input.id};
}
```

- [ ] **Step 4: Bind store receipts by hash in the evidence ledger**

In `skills/pc-part-reconstruction/scripts/evidence-ledger.mjs`, in `snapshot`, replace

```js
 for(const source of state.sources??[])await add(source.file);
```

with:

```js
 // Store receipts are bound by the hash workflow.json records; the references gate checks the store object.
 for(const source of state.sources??[])if(!source.store)await add(source.file);
```

In `evidenceFiles`, replace `if(!source)throw Error('Unknown source ID: '+id);const bytes=` with:

```js
if(!source)throw Error('Unknown source ID: '+id);if(source.store){sources.push({id,store:true,sha256:source.sha256});continue;}const bytes=
```

Replace the start of `evidenceCurrent`

```js
async function evidenceCurrent(root,evidence){for(const e of [...(evidence?.sources??[]),...(evidence?.artifacts??[])]){const bytes=
```

with:

```js
// A cited store object is identified by its hash, so only job files can go stale.
async function evidenceCurrent(root,evidence){for(const e of [...(evidence?.sources??[]),...(evidence?.artifacts??[])]){if(e.store)continue;const bytes=
```

- [ ] **Step 5: Check store receipts in the references gate, and record licenses**

In `skills/pc-part-reconstruction/scripts/workflow.mjs`, add two imports directly after `import {resolveRoots} from './roots.mjs';`:

```js
import {openStore} from './store.mjs';
import {licenseIssue,restrictiveLicense} from './sources.mjs';
```

In `audit`, replace the start of the receipt loop

```js
 for(const r of state.sources??[]){try{const b=await readFile(await confined(root,r.file));
```

with:

```js
 for(const r of state.sources??[]){
  if(r.store===true){
   try{await openStore(roots.storeRoot).get(r.sha256);receiptIds.add(r.id);}
   catch(e){referenceIssues.push('Store object for source '+r.id+' is missing or corrupt: '+e.message);}
   continue;
  }
  try{const b=await readFile(await confined(root,r.file));
```

The rest of that line, from `if(hash(b)!==r.sha256)` through its closing `}}`, is unchanged.

In the `fetch`/`attach-source` branch of `runWorkflow`, replace

```js
  assertNewSource(state,opts.id);
  let file,bytes,url=opts.url??null;
```

with:

```js
  assertNewSource(state,opts.id);
  const licenseProblem=licenseIssue(opts.license);
  if(licenseProblem)throw Error(licenseProblem);
  let file,bytes,url=opts.url??null;
```

and replace

```js
view:opts.view??null,sha256:hash(bytes),bytes:bytes.length,retrievedAt:new Date().toISOString()};
```

with:

```js
view:opts.view??null,sha256:hash(bytes),bytes:bytes.length,retrievedAt:new Date().toISOString(),...(opts.license?{license:opts.license}:{})};
```

In the `release` branch, replace `const receipt={releasedAt:new Date().toISOString(),qualityTarget:state.target,` with:

```js
const releasedAsset=await json(await confined(root,state.files.asset)),license=restrictiveLicense([...state.sources,...(releasedAsset.sources??[]).filter(s=>String(s.id).startsWith('lib:'))]);const receipt={releasedAt:new Date().toISOString(),qualityTarget:state.target,license,
```

- [ ] **Step 6: Add the two tools and the license options**

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`, add `import {importJobSource,importLibrarySource} from './sources.mjs';` directly after the `./build-job.mjs` import.

Directly after the `const component=str(...)` line, add:

```js
const license=str('restricted|redistributable; a source without a license counts as restricted');
const localPath=str('Local file to import: absolute, or relative to the current directory');
```

In the `source_fetch` definition, replace `view:str('For photos: front|rear_io|side')},['job','id','kind','url','locator']],` with `view:str('For photos: front|rear_io|side'),license},['job','id','kind','url','locator']],`.

Replace the `source_attach` definition's ending `view:str('Photo view')},['job','id','kind','file','locator']],` with the following two lines:

```js
view:str('Photo view'),license},['job','id','kind','file','locator']],
 ['source_import','Copy a local file into the content-addressed store and record a store-backed source receipt; with sha256, changed bytes are refused',{job,id:str('Stable source ID'),kind:str('Source category'),path:localPath,locator:str('Page, figure or drawing revision'),sha256:str('Expected sha256 of the file'),url:str('Original source URL if known'),view:str('For photos: front|rear_io|side'),license,origin:str('Where the bytes came from, such as a git commit and path')},['job','id','kind','path','locator']],
```

Replace the last definition and the closing bracket

```js
 ['library_impact','List jobs whose build-manifest.json pins this component version, and jobs pinning other versions of it',{component},['component']]
];
```

with:

```js
 ['library_impact','List jobs whose build-manifest.json pins this component version, and jobs pinning other versions of it',{component},['component']],
 ['library_source_import','Copy a local file into the store and add it to library/sources/index.json as a new, permanent library source',{id:str('Library source ID without the lib: prefix'),kind:str('Source category'),title:str('Document title'),locator:str('Edition, page or figure'),license:str('restricted|redistributable'),path:localPath,sha256:str('Expected sha256 of the file'),url:str('Original source URL if known')},['id','kind','title','locator','license','path']]
];
```

In `libraryTools`, replace `  library_impact: (input, roots) => libraryImpact(roots, input.component)` with:

```js
  library_impact: (input, roots) => libraryImpact(roots, input.component),
  library_source_import: (input, roots) => importLibrarySource(roots, input)
```

After `if(name==='source_attach')return runWorkflow('attach-source',root,args);`, add:

```js
 if(name==='source_import')return importJobSource(root,args,roots);
```

- [ ] **Step 7: Run the tool tests to verify they pass**

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: 64 `PASS` lines, then `64 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.`

- [ ] **Step 8: Write the failing asset.json test**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, insert immediately before the final `console.log(passed + ' generator and build tests passed; ...')` line:

```js
await test('Store receipts appear in asset.json by content address, and every job source states its license', async () => {
  const sources = SYNTHETIC_RECEIPTS.map(r => (r.id === 'side' ? {...r, file: null, store: true, license: 'redistributable'} : r));
  const files = await generate({part: syntheticPart(), partSha256: 'f'.repeat(64), sources, components});
  const asset = JSON.parse(files['asset.json'].toString('utf8'));
  assert.deepEqual(validateAsset(asset).errors, []);
  const byId = Object.fromEntries(asset.sources.map(s => [s.id, s]));
  assert.deepEqual(byId.side, {id: 'side', kind: 'manufacturer_photo', locator: 'SYNTHETIC side photo', url: 'store:sha256:' + '4'.repeat(64), view: 'side', sha256: '4'.repeat(64), license: 'redistributable'});
  assert.deepEqual([byId.manual.file, byId.manual.license], ['references/synthetic-manual.pdf', 'restricted']);
});
```

- [ ] **Step 9: Run the build tests to verify the new test fails**

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected:
- 38 `PASS` lines.
- Then an `AssertionError` whose `actual` is `[ 'Source requires id, kind, locator and url/file' ]`.
- Exit code 1.

- [ ] **Step 10: Write store receipts and licenses into asset.json**

In `generators/shared/contract.mjs`, insert directly above `export function assetJson({part, sources, instances}) {`:

```js
// A job source names its job file or, for a store receipt, its content address. A missing license is restricted.
function jobSource(s) {
  return {
    id: s.id, kind: s.kind, ...(s.file ? {file: s.file} : {}), locator: s.locator,
    ...(s.url ? {url: s.url} : s.store ? {url: 'store:sha256:' + s.sha256} : {}),
    ...(s.view ? {view: s.view} : {}), ...(s.store ? {sha256: s.sha256} : {}),
    license: s.license === 'redistributable' ? 'redistributable' : 'restricted'
  };
}
```

In `assetJson`, replace

```js
  const jobSources = sources.filter(s => cited.has(s.id)).map(s => ({id: s.id, kind: s.kind, file: s.file, locator: s.locator, ...(s.url ? {url: s.url} : {}), ...(s.view ? {view: s.view} : {})}));
```

with:

```js
  const jobSources = sources.filter(s => cited.has(s.id)).map(jobSource);
```

- [ ] **Step 11: Run every check**

Run the nine checks from Global Constraints.
Expected: 64 (agent tools), 27, 23, 31, 35, 15, 16, 39 (build), 10, which is 260 in all.

The import-graph test from Task 1 still passes. `sources.mjs` reaches only `job-files`, `store`, `image-info` and `evidence-ledger`.

- [ ] **Step 12: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/sources.mjs skills/pc-part-reconstruction/scripts/evidence-ledger.mjs skills/pc-part-reconstruction/scripts/workflow.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs generators/shared/contract.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs skills/pc-part-reconstruction/scripts/check-build.mjs
git commit -m "feat: store-backed source receipts, source_import, library_source_import and licenses"
```

**Task 3 fix round (commit `e236b2a`, already applied):**
- `release_verify`, `evidenceCurrent`, `findings` and `openFindings` check store receipts through the store.
- `isStoreReceipt` is exported from `evidence-ledger.mjs`, with a copy in `contract.mjs`.
- `sources.mjs` refuses to loosen a license when the same bytes are imported again.

It added three agent-tools tests, so agent tools stand at 67 after Task 3, and every later agent-tools count includes them.

### Task 4: The `component_review` tool, hook protection for library files, and the Task 2 follow-ups

Plan 2 left component verdicts as hand-written `review.json` files, which the fixtures still do with `approveComponent`. Decision 9 makes agent verdicts a tool call instead.

**The tool.** `component_review` records one stamped verdict for one judgment:
- It applies only to unreleased versions.
- The verdict cites current golden renders and, optionally, the `lib:` sources they were compared with.

**The hook.** It now blocks hand edits to:
- library component `review.json` files
- `library/sources/index.json`, which only `library_source_import` writes

**Task 2 review follow-ups folded in here:**
- Golden combos and golden renders record the keying each combination states, so the polarization reviewer sees it.
- An unmodelled connector is no longer credited with measured contacts.
- `validateAsset` checks verified segmented layouts.

**Files:**
- Modify: `.claude/hooks/protect-evidence.mjs`
- Modify: `skills/pc-part-reconstruction/scripts/library.mjs` (new `statedKeying`, `recordComponentVerdict`; `goldenTest` and `renderGolden` record keying)
- Modify: `skills/pc-part-reconstruction/scripts/build-job.mjs` (`measureInstances`)
- Modify: `skills/pc-part-reconstruction/scripts/asset-contract.mjs` (`validateAsset` segments)
- Modify: `skills/pc-part-reconstruction/scripts/agent-tools.mjs` (tool `component_review`)
- Test: `.claude/hooks/check-protect-evidence.mjs`, `skills/pc-part-reconstruction/scripts/check-library.mjs`, `check-agent-tools.mjs`, `check-build.mjs`, `check-contract.mjs`

**Interfaces:**
- Consumes:
  - from Task 2: `SEGMENTED_COMPONENTS` and segmented contracts
  - from Task 3: the 23-tool catalogue
- Produces:
  - **`library.mjs`:**
    - `statedKeying(component, expected): string | null`. It returns null for mounts and `'none'` when nothing declares a keying.
    - `recordComponentVerdict({libraryRoot, storeRoot}, {component, judgment, status, reason, reviewer, session, renderFiles?, sourceIds?})`, which returns `{component, judgment, verdict, replacedStaleReview, pending: string[]}`.
    - The verdict shape is `{status, reason, reviewer: {type: 'agent', id, session}, renderFiles, sourceIds?, recordedAt}`, appended to `review.judgments[judgment]` as a list.
  - **Tool `component_review`** takes `{component, judgment, status, reason, reviewer, session, renderFiles?, sourceIds?}`. It is a library tool, which brings the catalogue to 24 tools.
  - **Golden records:** golden combo records `{params, keying, glbSha256}` (also stored in component `release.json` `golden`) and golden render records `{params, keying, mode, file, ...}`.
  - **Measured results:** `measureInstances` reports `contacts: 'unknown'` for a non-mount with `expected().populated === 0`.

- [ ] **Step 1: Write the failing hook tests**

In `.claude/hooks/check-protect-evidence.mjs`, insert immediately before the final `console.log(passed+' evidence-protection hook tests passed');` line. The tests use the file's existing `repo`, `draft`, `inRepo` and `bash` helpers.

```js
test('Writing a library component review.json is blocked; a job review.json stays editable',()=>{
 const result=inRepo('Write',{file_path:path.join(draft,'review.json'),content:'{}'});
 assert.equal(result,true);
 assert.match(decide({tool_name:'Edit',cwd:repo,tool_input:{file_path:'library/components/synthetic-header/1.1.0/review.json',old_string:'a',new_string:'b'}}).reason,/review\.json in the library is written only by component_review/);
 assert.equal(decide({tool_name:'Edit',tool_input:{file_path:'/repo/jobs/motherboard/a/review.json',old_string:'a',new_string:'b'}}).block,false);
});
test('Writing the library sources index is blocked',()=>{
 assert.match(decide({tool_name:'Write',tool_input:{file_path:'/repo/library/sources/index.json',content:'{}'}}).reason,/index\.json in the library is written only by library_source_import/);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:'/repo/library/sources/notes.md',content:'x'}}).block,false);
});
test('Shell writes to a component review or the sources index are blocked, reads are allowed',()=>{
 assert.equal(bash('echo {} > library/components/synthetic-header/1.1.0/review.json'),true);
 assert.equal(bash('rm library/sources/index.json'),true);
 assert.equal(bash('cat library/components/synthetic-header/1.1.0/review.json'),false);
 assert.equal(bash('jq .sources library/sources/index.json 2>&1'),false);
});
```

- [ ] **Step 2: Run the hook tests to verify they fail**

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: 31 `PASS` lines, then `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` with `actual: false`; exit code 1.

- [ ] **Step 3: Protect component reviews and the sources index**

Edit `.claude/hooks/protect-evidence.mjs` with the Edit tool; do not use a shell command whose text names these files. Replace

```js
const protectedNames=/release\.json|evidence-ledger\.(jsonl|lock)|calibration\.jsonl|review-policy\.json/i;
```

with:

```js
// Library files that one PC-part tool writes: component verdicts (component_review) and the sources index
// (library_source_import). A job's own review.json is not one of them.
const toolWrittenLibraryFiles=[
 [/(^|[\/\\])library[\/\\]components[\/\\][^\/\\]+[\/\\][^\/\\]+[\/\\]review\.json$/i,'component_review'],
 [/(^|[\/\\])library[\/\\]sources[\/\\]index\.json$/i,'library_source_import']
];
const protectedNames=/release\.json|evidence-ledger\.(jsonl|lock)|calibration\.jsonl|review-policy\.json|library[\/\\]components[\/\\][^\s'"<>|;&()]+[\/\\]review\.json|library[\/\\]sources[\/\\]index\.json/i;
```

In `decide`, directly after the line `  const releasedFile=releasedVersions(file,cwd);if(releasedFile.length)return {block:true,reason:releasedReason(releasedFile)};`, insert:

```js
  const libraryFile=toolWrittenLibraryFiles.find(([pattern])=>pattern.test(file));
  if(libraryFile)return {block:true,reason:path.basename(file)+' in the library is written only by '+libraryFile[1]+'. Use the tool, or ask the user to change it by hand.'};
```

The released-version check comes first, so the existing test that expects the "is released" reason for a released `review.json` still passes.

In the Bash reason string, replace `(release.json, evidence-ledger.jsonl, registry calibration or review policy).` with `(release.json, evidence-ledger.jsonl, registry calibration or review policy, a library component review.json or library/sources/index.json).`.

- [ ] **Step 4: Run the hook tests to verify they pass**

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: `34 evidence-protection hook tests passed`.

From this commit on, the hook is live for this repository. Component verdicts are recorded only with `component_review`, and library sources are added only with `library_source_import`. The fixtures' `approveComponent` writes `review.json` files in temporary directories with Node, which the hook never sees.

- [ ] **Step 5: Write the failing library tests**

In `skills/pc-part-reconstruction/scripts/check-library.mjs`, change the second `./library.mjs` import line to:

```js
import {renderGolden, effectiveVerdict, releaseComponent, deprecateComponent, libraryImpact, recordComponentVerdict, JUDGMENTS} from './library.mjs';
```

Insert these tests immediately before the final `console.log(passed + ' store and library tests passed; ...')` line:

```js
await test('Golden combos and golden renders record the keying each combination states', async () => {
  const roots = await createLibrary();
  for (const [ref, definition] of Object.entries(SEGMENTED_COMPONENTS)) await writeComponent(roots.libraryRoot, ref, structuredClone(definition));
  const keyings = async ref => (await golden(roots.libraryRoot, ref)).combos.map(c => c.keying);
  assert.deepEqual(await keyings('edge-slot@1.0.0'), ['synthetic-key-gap', 'synthetic-key-gap']);
  assert.deepEqual(await keyings('fan-header@1.0.0'), ['synthetic-ramp']);
  assert.deepEqual(await keyings('pin-header@1.0.0'), ['none', 'none']);
  assert.deepEqual(await keyings('mount-hole@1.0.0'), [null]);
  const {renders} = await renderGolden(roots, 'edge-slot@1.0.0');
  assert.deepEqual(renders.map(r => r.keying), Array(6).fill('synthetic-key-gap'));
});

await test('component_review appends stamped agent verdicts on current renders, and the release accepts them', async () => {
  const roots = await createLibrary();
  const ref = 'fan-header@1.0.0', reviewer = {reviewer: 'synthetic-reviewer', session: 'synthetic-session-2'};
  const review = (judgment, status, extra = {}) => recordComponentVerdict(roots, {component: ref, judgment, status, reason: 'SYNTHETIC ' + judgment + ' compared with the drawing', ...reviewer, ...extra});
  await assert.rejects(review('cavity', 'pass'), /Golden renders are not current \(golden\/renders\.json is missing; run component_render\); run component_render first/);
  await renderGolden(roots, ref);
  const first = await review('polarization', 'fail');
  assert.deepEqual(first.verdict.reviewer, {type: 'agent', id: 'synthetic-reviewer', session: 'synthetic-session-2'});
  assert.deepEqual(first.verdict.renderFiles, ['golden/combo-0-geometry_only.png', 'golden/combo-0-mating_face.png', 'golden/combo-0-oblique.png']);
  assert.equal(first.replacedStaleReview, false);
  for (const judgment of JUDGMENTS) await review(judgment, ['cavity', 'retention'].includes(judgment) ? 'not_applicable' : 'pass', {sourceIds: ['lib:synthetic-header-drawing']});
  const saved = await readJson(path.join(componentDir(roots.libraryRoot, ref), 'review.json'));
  assert.equal(saved.judgments.polarization.length, 2);
  assert.equal(effectiveVerdict(saved.judgments.polarization).status, 'pass');
  await assert.rejects(review('cavity', 'pass', {renderFiles: ['golden/nope.png']}), /Cite current golden renders; not current: golden\/nope\.png/);
  await assert.rejects(review('cavity', 'pass', {sourceIds: ['lib:synthetic-missing']}), /Library source lib:synthetic-missing is not in library\/sources\/index\.json/);
  await assert.rejects(review('wiring', 'pass'), /judgment must be one of housingProfile/);
  const released = await releaseComponent(roots, ref);
  assert.equal(released.released, true, (released.issues ?? []).join('; '));
  await assert.rejects(review('cavity', 'pass'), /fan-header@1\.0\.0 is released; released versions never change/);
  // A review made before component.json changed is replaced, not extended.
  const other = 'pin-header@1.0.0';
  await renderGolden(roots, other);
  await recordComponentVerdict(roots, {component: other, judgment: 'cavity', status: 'not_applicable', reason: 'SYNTHETIC open header', ...reviewer});
  const file = path.join(componentDir(roots.libraryRoot, other), 'component.json');
  await writeFile(file, JSON.stringify({...await readJson(file), supplierParts: [{part: 'SYNTHETIC-2X5', source: 'lib:synthetic-header-drawing'}]}, null, 2) + '\n');
  await renderGolden(roots, other);
  const replaced = await recordComponentVerdict(roots, {component: other, judgment: 'retention', status: 'not_applicable', reason: 'SYNTHETIC no latch', ...reviewer});
  assert.equal(replaced.replacedStaleReview, true);
  assert.deepEqual(Object.keys((await readJson(path.join(componentDir(roots.libraryRoot, other), 'review.json'))).judgments), ['retention']);
  assert.deepEqual(replaced.pending, ['housingProfile', 'cavity', 'contactShape', 'contactLayout', 'polarization', 'matingFace']);
});
```

- [ ] **Step 6: Run the library tests to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: no `PASS` lines; `SyntaxError: The requested module './library.mjs' does not provide an export named 'recordComponentVerdict'`; exit code 1.

- [ ] **Step 7: Record keying in golden records, and add recordComponentVerdict**

In `skills/pc-part-reconstruction/scripts/library.mjs`, directly after the `export const contactTolerance = ...` line, insert:

```js

// The keying the contract states for one parameter combination; generators/shared/contract.mjs writes the same.
// Golden combos and renders record it, so the polarization reviewer sees what each combination will claim.
export const statedKeying = (component, expected) => (component.matingRole === 'mount' ? null : (expected.keying !== undefined ? expected.keying : component.keying) ?? 'none');
```

In `goldenTest`, replace `    combos.push({params, glbSha256: hash(bytes)});` with:

```js
    combos.push({params, keying: statedKeying(component, expected), glbSha256: hash(bytes)});
```

In `renderGolden`, directly after `    const built = loaded.mating.build(structuredClone(params));`, insert:

```js
    const keying = statedKeying(loaded.component, loaded.mating.expected(structuredClone(params)));
```

and in the same function replace `      renders.push({params, mode: view.mode, file,` with `      renders.push({params, keying, mode: view.mode, file,`.

Insert this function immediately before the comment line `// Gate 5 and the references gate: lib:<id> resolves through library/sources/index.json to store bytes with that hash.`:

```js
// component_review: append one stamped agent verdict for one judgment to an unreleased version's review.json.
// The verdict cites current golden renders (all of them by default) and, optionally, the lib: sources the
// reviewer compared them with. A review made for other content is replaced: none of its verdicts describe the
// current component.json and mating.mjs. A separate reviewer agent records verdicts, never the component author.
export async function recordComponentVerdict({libraryRoot, storeRoot}, input) {
  const loaded = await editableComponent(libraryRoot, input.component);
  if (!JUDGMENTS.includes(input.judgment)) throw Error('judgment must be one of ' + JUDGMENTS.join(', '));
  if (!['pass', 'fail', 'not_applicable'].includes(input.status)) throw Error('status must be pass, fail or not_applicable');
  const renders = await goldenRenderIssues(loaded);
  if (renders.issues.length) throw Error('Golden renders are not current (' + renders.issues.join('; ') + '); run component_render first');
  const renderFiles = input.renderFiles ?? [...renders.files].sort();
  const unknown = renderFiles.filter(f => !renders.files.has(f));
  if (!renderFiles.length || unknown.length) throw Error('Cite current golden renders; not current: ' + (unknown.join(', ') || 'none given'));
  const sourceIds = input.sourceIds ?? [];
  const sources = await librarySources({libraryRoot, storeRoot}, sourceIds);
  if (sources.issues.length) throw Error(sources.issues.join('; '));
  const verdict = {
    status: input.status, reason: input.reason, reviewer: {type: 'agent', id: input.reviewer, session: input.session},
    renderFiles, ...(sourceIds.length ? {sourceIds} : {}), recordedAt: new Date().toISOString()
  };
  const file = path.join(loaded.dir, 'review.json');
  let review = null;
  try {
    review = await json(file);
  } catch (e) {
    if (e.code !== 'ENOENT') throw Error('review.json is unreadable: ' + e.message);
  }
  const current = review?.componentSha256 === loaded.componentSha256 && review?.matingSha256 === loaded.matingSha256 && review?.judgments && typeof review.judgments === 'object';
  const next = current ? review : {componentSha256: loaded.componentSha256, matingSha256: loaded.matingSha256, judgments: {}};
  const previous = next.judgments[input.judgment];
  next.judgments[input.judgment] = [...(Array.isArray(previous) ? previous : previous ? [previous] : []), verdict];
  await save(file, next);
  return {component: input.component, judgment: input.judgment, verdict, replacedStaleReview: review !== null && !current, pending: JUDGMENTS.filter(name => !next.judgments[name])};
}

```

`editableComponent` already refuses released versions with `<ref> is released; released versions never change, so create a new version`.

- [ ] **Step 8: Run the library tests to verify they pass**

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: `37 store and library tests passed; all components and sources are synthetic.`

- [ ] **Step 9: Write the failing tool test**

In `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`, change `assert.equal(toolDefinitions.length,23);` to `assert.equal(toolDefinitions.length,24);` and `'list').out).tools.length,23);` to `'list').out).tools.length,24);`.

Insert immediately before the final `console.log(passed+' agent-tool and persistence tests passed; ...')` line:

```js
await test('component_review records agent verdicts through the tool, and component_release accepts them', async () => {
  const roots = await createLibrary();
  const component = 'mount-hole@1.0.0';
  await executeTool('component_render', {component}, {roots});
  for (const judgment of ['housingProfile', 'cavity', 'contactShape', 'contactLayout', 'polarization', 'retention', 'matingFace']) {
    const status = ['housingProfile', 'matingFace'].includes(judgment) ? 'pass' : 'not_applicable';
    await executeTool('component_review', {component, judgment, status, reason: 'SYNTHETIC verdict for ' + judgment, reviewer: 'synthetic-reviewer', session: 'synthetic-session-3', sourceIds: ['lib:synthetic-header-drawing']}, {roots});
  }
  const released = await executeTool('component_release', {component}, {roots});
  assert.equal(released.released, true, (released.issues ?? []).join('; '));
  await assert.rejects(executeTool('component_review', {component, judgment: 'matingFace', status: 'pass', reason: 'x', reviewer: 'r', session: 's'}, {roots}), /mount-hole@1\.0\.0 is released; released versions never change/);
  await assert.rejects(executeTool('component_review', {component, judgment: 'matingFace', status: 'pass', reason: 'x', reviewer: 'r'}, {roots}), /Missing required argument: session/);
});
```

- [ ] **Step 10: Run the tool tests to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: no `PASS` lines; the first test fails with `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` `23 !== 24`; exit code 1.

- [ ] **Step 11: Add the component_review tool**

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`, change the first `./library.mjs` import to:

```js
import {renderGolden,releaseComponent,deprecateComponent,libraryImpact,recordComponentVerdict,JUDGMENTS} from './library.mjs';
```

Insert this definition directly before the ` ['component_release',` definition line:

```js
 ['component_review','Record one stamped agent verdict for one judgment of an unreleased library component version, citing its current golden renders; called by a separate reviewer agent, never the component author',{component,judgment:str(JUDGMENTS.join('|')),status:str('pass|fail|not_applicable'),reason:str('What the reviewer compared and what it saw'),reviewer:str('Reviewer agent ID'),session:str('Review session ID'),renderFiles:strings('Golden render files the verdict was made from; default every current golden render'),sourceIds:strings('lib: source IDs the renders were compared with')},['component','judgment','status','reason','reviewer','session']],
```

In `libraryTools`, insert `  component_review: (input, roots) => recordComponentVerdict(roots, input),` directly before the `component_release` entry.

- [ ] **Step 12: Run the tool tests to verify they pass**

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `68 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.`

- [ ] **Step 13: Write the failing build and contract tests**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, insert immediately before the final `console.log(passed + ' generator and build tests passed; ...')` line:

```js
await test('An unmodelled connector is not credited with measured contacts and stays at T0', async () => {
  const roots = resolveRoots(await createLibrary());
  await writeComponent(roots.libraryRoot, 'edge-slot@1.0.0', structuredClone(SEGMENTED_COMPONENTS['edge-slot@1.0.0']));
  await releaseFixtures(roots);
  await releaseFixtures(roots, ['edge-slot@1.0.0']);
  const part = syntheticPart();
  part.instances.push({id: 'SLOT2', component: 'edge-slot@1.0.0', params: {population: 'unknown'}, placement: {positionMm: [50, 0, 60], rotationDeg: 0, side: 'top'}, evidence: structuredClone(part.instances[0].evidence)});
  const job = await reviewedJob(roots, {part});
  const report = await verify(job, roots);
  assert.equal(gateOf(report, 'measured').status, 'pass');
  assert.equal(report.tiers.tiers.interfaces.SLOT2, 'T0');
  const missing = report.tiers.details.SLOT2.missing;
  assert.ok(missing.T1.includes('review.pinCount not passed'), missing.T1.join('; '));
  assert.ok(missing.T1.includes('contract.positions not verified with sources'), missing.T1.join('; '));
  assert.ok(missing.T2.includes('measured.contacts not passed'), missing.T2.join('; '));
});
```

In `skills/pc-part-reconstruction/scripts/check-contract.mjs`, insert immediately before the final `console.log(passed+' connector and evidence guardrail tests passed');` line:

```js
test('Verified segmented layouts must number their segments continuously and hold every position',()=>{
 const [a]=pair(),c=a.interfaces[0].contacts;
 c.layout={rows:null,columns:null,numbering:'segmented',segments:[{firstPosition:1,rows:1,columns:3,numbering:'row_major'},{firstPosition:4,rows:1,columns:1,numbering:'row_major'}],missingPositions:[],status:'verified',sourceIds:['test']};
 assert.deepEqual(validateAsset(a).errors,[]);
 c.layout.segments[1].firstPosition=5;
 assert.match(validateAsset(a).errors.join('; '),/endpoint: layout segments must be numbered continuously from 1/);
 c.layout.segments[1]={firstPosition:4,rows:1,columns:2,numbering:'row_major'};
 assert.match(validateAsset(a).errors.join('; '),/endpoint: layout segments disagree with positions/);
});
```

- [ ] **Step 14: Run both to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected:
- 39 `PASS` lines.
- Then `AssertionError [ERR_ASSERTION]: contract.positions not verified with sources; contract.populated not verified with sources; contract.layout not verified with sources; contract.pin1 not verified with sources`. Here `review.pinCount` was credited from a 0-of-0 contact measurement.
- Exit code 1.

Run: `node skills/pc-part-reconstruction/scripts/check-contract.mjs`
Expected: 23 `PASS` lines, then an `AssertionError` that the input did not match `/endpoint: layout segments must be numbered continuously from 1/`; exit code 1.

- [ ] **Step 15: Report unmodelled contacts as unknown, and validate segmented layouts**

In `skills/pc-part-reconstruction/scripts/build-job.mjs`, in `measureInstances`, replace `    result.contacts = contacts.status;` with:

```js
    // A connector with no modelled contacts has nothing to measure: its contacts are unknown, never passed.
    result.contacts = component.component.matingRole !== 'mount' && expected.populated === 0 ? 'unknown' : contacts.status;
```

`tiered-gates.mjs` credits `measured.contacts` and `review.pinCount` only when `contacts === 'pass'`, and the measured gate reads only issues, so no other change is needed.

In `skills/pc-part-reconstruction/scripts/asset-contract.mjs`, replace

```js
if(c.layout?.status==='verified'){refs(c.layout.sourceIds,i.id+' layout');if(c.layout.rows!==null&&c.layout.columns!==null&&c.layout.rows*c.layout.columns!==c.positions.value)fail(i.id+': grid dimensions disagree with positions');}
```

with:

```js
if(c.layout?.status==='verified'){refs(c.layout.sourceIds,i.id+' layout');if(c.layout.rows!==null&&c.layout.columns!==null&&c.layout.rows*c.layout.columns!==c.positions.value)fail(i.id+': grid dimensions disagree with positions');
  // A segmented layout numbers its segments continuously from 1, and together they hold every position.
  if(Array.isArray(c.layout.segments)){let next=1;for(const s of c.layout.segments){if(s?.firstPosition!==next||!Number.isInteger(s?.rows)||!Number.isInteger(s?.columns)||s.rows<1||s.columns<1){fail(i.id+': layout segments must be numbered continuously from 1');break;}next+=s.rows*s.columns;}if(next-1!==c.positions.value)fail(i.id+': layout segments disagree with positions');}}
```

- [ ] **Step 16: Run every check**

Run the nine checks from Global Constraints.
Expected: 68, 27, 24 (contract), 34 (hook), 37 (library), 15, 16, 40 (build), 10, which is 271 in all.

- [ ] **Step 17: Commit**

```bash
git add .claude/hooks/protect-evidence.mjs .claude/hooks/check-protect-evidence.mjs skills/pc-part-reconstruction/scripts/library.mjs skills/pc-part-reconstruction/scripts/build-job.mjs skills/pc-part-reconstruction/scripts/asset-contract.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/check-library.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs skills/pc-part-reconstruction/scripts/check-build.mjs skills/pc-part-reconstruction/scripts/check-contract.mjs
git commit -m "feat: component_review tool, hook protection for library reviews and sources, keying in golden records, unmodelled contacts never measured"
```

**Task 4 fix round (commit `f58152c`, already applied):**
- The hook resolves a library path against the event's `cwd` and normalises it before matching. The `protectedNames` alternatives are end-anchored.
- `recordComponentVerdict` refuses `not_applicable` wherever release would refuse it:
  - a non-mount may use it only for `cavity` and `retention`
  - a mount may also use it for `contactShape`, `contactLayout` and `polarization`
- Review writes take a fail-fast `review.lock` in the version directory, which is excluded from hashing. A second writer gets `Component review for <ref> is locked; retry`.

It added two hook tests and two library tests. After Task 4 the counts are 68, 27, 24, 36 (hook), 39 (library), 15, 16, 40, 10, which is 275 in all, and every later hook and library count includes them.

### Task 5: Kernel profile helpers ported from `build.js`

The e48523c board was built by `model/build.js` from a few outline and extrusion helpers, in a 900 px registration grid. Phase B ports its geometry into components, and the port is easy to audit only if each component keeps the same numbers as `build.js`. This task adds `library/kernel/profile.mjs`, which ports those helpers. They return geometries, as `geometry.mjs` does, so they leave no parent argument and set no node scale.

The helpers do not care about units:
- An e48523c port builds in registration pixels.
- It then calls `bakeScale(object, PX)` once, with `PX = 305 / 803` mm per px.
- `bakeScale` multiplies every geometry and node position, so node scales stay 1 and the export stays rigid.

`geometry.mjs` is not changed, so its hash stays the same. Every later release records `profile.mjs` in its kernel hashes. After the first real release in Task 19, this file is frozen.

| `build.js` | `profile.mjs` | Returns |
|---|---|---|
| `rect(x, z, w, d)` | `rectangle(x, z, w, d)` | `[x, z]` outline |
| `circ(x, z, r, n = 32)` | `circle(x, z, r, n = 32)` | `[x, z]` outline |
| `round(x, z, w, d, r)` | `roundedRect(x, z, w, d, r)` | `[x, z]` outline, 8 points per corner |
| `solid(p, pts, holes, base, h, side, cap, uv)` | `extrude(outline, holes, base, height, uv = null)` | geometry; group 0 caps, group 1 sides |
| `ring(p, x, z, w, d, r, t, y, h, ma)` | `roundedRing(x, z, w, d, r, t, base, height)` | geometry |
| `box(p, x, y, z, w, h, d, ma)` and a later `.rotation` | `block(x, y, z, w, h, d, rotation = [0, 0, 0])` | geometry, turned about its centre |
| `squarePost(g, p, n, x, z, bottom, top, width)` | `squarePost(x, z, bottom, top, width)` | non-indexed geometry with normals |
| `rod(p, pts, r)` | `rod(points, r)` | one merged geometry |
| `mat(name, color, metalness = 0, roughness = .62)` | `hexMaterial(name, hex, metalness = 0, roughness = 0.62)` | material with the linear colour |
| `bakeStatic(group)` | `bake([[geometry, material], ...])` | one mesh per material, named after it |
| the board group's scale | `bakeScale(object, factor)` | the object, scaled in place |

`cyl` maps to the existing `cylinder({radius, height, segments: 32, center})` in `geometry.mjs`.

**Files:**
- Create: `library/kernel/profile.mjs`
- Test: `skills/pc-part-reconstruction/scripts/check-geometry.mjs`, `skills/pc-part-reconstruction/scripts/check-library.mjs`

**Interfaces:**
- Consumes: `THREE` and `material` from `library/kernel/geometry.mjs`; `mergeGeometries` from the vendored `BufferGeometryUtils.js`.
- Produces, in `library/kernel/profile.mjs`:
  - `rectangle(x, z, w, d)`, `circle(x, z, r, n = 32)`, `roundedRect(x, z, w, d, r)`: each returns `number[2][]`
  - `extrude(outline, holes, base, height, uv = null)`, `roundedRing(x, z, w, d, r, t, base, height)`: each returns `THREE.BufferGeometry`
  - `block(x, y, z, w, h, d, rotation = [0, 0, 0])`, `squarePost(x, z, bottom, top, width)`, `rod(points, r)`: each returns `THREE.BufferGeometry`
  - `hexMaterial(name, hex, metalness = 0, roughness = 0.62)`: returns `THREE.MeshStandardMaterial`
  - `bake(entries: [THREE.BufferGeometry, THREE.Material][])`: returns `THREE.Mesh[]`
  - `bakeScale(object, factor)`: returns the same `object`
- Pinned facts that Phase B relies on:
  - The bounds centre of a `squarePost` is `(x, (bottom + top) / 2, z)`, which is the contact centre that `glb-reader` measures.
  - Outlines keep the sign of `z`.
  - Release records now list the kernel files `['geometry.mjs', 'profile.mjs']`.

- [ ] **Step 1: Write the failing geometry tests**

In `skills/pc-part-reconstruction/scripts/check-geometry.mjs`, add this import directly after the `../../../library/kernel/geometry.mjs` import line:

```js
import {rectangle, circle, roundedRect, extrude, roundedRing, block, squarePost, rod, hexMaterial, bake, bakeScale} from '../../../library/kernel/profile.mjs';
```

Insert these helpers and tests immediately before the final `console.log(passed + ' geometry, export, reader and renderer tests passed; all geometry is synthetic.');` line:

```js
// Axis-aligned bounds of a geometry's vertices, read from its position attribute.
const boundsOf = geometry => {
  const position = geometry.attributes.position, points = [];
  for (let i = 0; i < position.count; i++) points.push([position.getX(i), position.getY(i), position.getZ(i)]);
  return bounds(points);
};
const vertexCount = geometry => (geometry.index ? geometry.index.count : geometry.attributes.position.count);

await test('Profile outlines lie in the XZ plane and extrude up +Y in either winding, with holes, cap and side groups and outline UVs', async () => {
  near(rectangle(1, 2, 4, 6).flat(), [-1, -1, 3, -1, 3, 5, -1, 5]);
  const round32 = circle(0, 0, 2);
  assert.equal(round32.length, 32);
  near(round32[0], [2, 0]);
  near(round32[8], [0, 2]);
  const rounded = roundedRect(5, 5, 10, 6, 1);
  assert.equal(rounded.length, 32);
  near(boundsOf(extrude(rounded, [], 0, 1)).min, [0, 0, 2]);
  near(boundsOf(extrude(rounded, [], 0, 1)).max, [10, 1, 8]);
  // An asymmetric outline keeps the sign of z, and either winding gives the same solid with outward caps.
  const triangle = [[0, 0], [3, 0], [0, 4]];
  for (const outline of [triangle, [...triangle].reverse()]) {
    const solid = extrude(outline, [], 1, 2);
    near(boundsOf(solid).min, [0, 1, 0]);
    near(boundsOf(solid).max, [3, 3, 4]);
    assert.deepEqual(solid.groups.map(g => g.materialIndex), [0, 1]);
    const {position, normal} = solid.attributes;
    for (let i = 0; i < solid.groups[0].count; i++) near([normal.getX(i), normal.getY(i), normal.getZ(i)], [0, position.getY(i) > 2 ? 1 : -1, 0]);
  }
  // A hole leaves no cap triangle inside it.
  const plate = extrude(rectangle(0, 0, 10, 10), [circle(0, 0, 2, 16)], 0, 1), position = plate.attributes.position;
  for (let i = 0; i < plate.groups[0].count; i += 3) {
    const x = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3, z = (position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3;
    assert.ok(Math.hypot(x, z) > 1.9, 'cap triangle inside the hole at ' + [x, z]);
  }
  const wall = roundedRing(0, 0, 10, 8, 2, 1, 0, 3);
  near(boundsOf(wall).min, [-5, 0, -4]);
  near(boundsOf(wall).max, [5, 3, 4]);
  // uv(x, z) receives each vertex's outline point.
  const mapped = extrude(triangle, [], 0, 1, (x, z) => [x / 10, z / 10]);
  for (let i = 0; i < mapped.attributes.position.count; i++) near([mapped.attributes.uv.getX(i), mapped.attributes.uv.getY(i)], [mapped.attributes.position.getX(i) / 10, mapped.attributes.position.getZ(i) / 10]);
});

await test('Square posts, turned blocks and rods keep the bounds centres that contact measurement reads', async () => {
  const post = squarePost(2, -1, 3.9, 10, 1.5);
  assert.equal(post.index, null);
  assert.equal(post.attributes.position.count, 60);
  near(boundsOf(post).min, [1.25, 3.9, -1.75]);
  near(boundsOf(post).max, [2.75, 10, -0.25]);
  near(boundsOf(post).center, [2, 6.95, -1]);
  for (let i = 0; i < 60; i++) if (Math.abs(post.attributes.position.getY(i) - 10) < 1e-9) assert.ok(Math.abs(post.attributes.position.getX(i) - 2) <= 0.75 * 0.49 + 1e-6);
  const turned = block(1, 2, 3, 4, 1, 2, [0, Math.PI / 2, 0]);
  near(boundsOf(turned).min, [0, 1.5, 1]);
  near(boundsOf(turned).max, [2, 2.5, 5]);
  near(boundsOf(block(0, 3, 0, 1, 6, 0.5, [0, 0, 0.16])).center, [0, 3, 0]);
  const bar = rod([[0, 0, 0], [10, 0, 0], [10, 0, 5]], 0.5);
  assert.equal(bar.index, null);
  near([boundsOf(bar).min[0], boundsOf(bar).max[2]], [0, 5]);
  const toSegment = (p, a, b) => {
    const d = b.map((v, i) => v - a[i]), t = Math.max(0, Math.min(1, d.reduce((s, v, i) => s + v * (p[i] - a[i]), 0) / d.reduce((s, v) => s + v * v, 0)));
    const e = p.map((v, i) => v - (a[i] + t * d[i]));
    return Math.hypot(e[0], e[1], e[2]);
  };
  for (let i = 0; i < bar.attributes.position.count; i++) {
    const p = [bar.attributes.position.getX(i), bar.attributes.position.getY(i), bar.attributes.position.getZ(i)];
    assert.ok(Math.min(toSegment(p, [0, 0, 0], [10, 0, 0]), toSegment(p, [10, 0, 0], [10, 0, 5])) <= 0.5 + 1e-6);
  }
});

await test('hexMaterial converts sRGB hex, bake merges one mesh per material, bakeScale scales geometry and positions only', async () => {
  const nylon = hexMaterial('SYNTHETIC nylon', '#27282c'), tin = hexMaterial('SYNTHETIC tin', '#d4d1c6', 0.42, 0.31);
  near(nylon.color.toArray(), new THREE.Color('#27282c').toArray());
  assert.ok(nylon.color.r < 0.03, 'sRGB 0x27 is about 0.02 in linear space');
  assert.deepEqual([nylon.name, nylon.metalness, nylon.roughness, tin.metalness, tin.roughness], ['SYNTHETIC nylon', 0, 0.62, 0.42, 0.31]);
  const entries = [[block(0, 0, 0, 1, 1, 1), nylon], [extrude(rectangle(0, 0, 2, 2), [], 0, 1), tin], [squarePost(0, 0, 0, 2, 0.5), nylon], [cylinder({radius: 1, height: 1}), tin]];
  const baked = bake(entries);
  assert.deepEqual(baked.map(m => m.name), ['SYNTHETIC nylon', 'SYNTHETIC tin']);
  assert.deepEqual(baked.map(m => m.geometry.attributes.position.count), [vertexCount(entries[0][0]) + vertexCount(entries[2][0]), vertexCount(entries[1][0]) + vertexCount(entries[3][0])]);
  for (const m of baked) {
    assert.equal(m.geometry.index, null);
    assert.equal(m.geometry.groups.length, 0);
    assert.ok(m.geometry.attributes.uv && m.geometry.attributes.normal);
  }
  // Built in SYNTHETIC registration units at 0.5 mm per unit; the shared geometry is scaled once per mesh, never twice.
  const shared = block(0, 0, 0, 2, 2, 2);
  const turned = group('turned', [mesh('pin1', shared, tin, {featureType: 'contact', interfaceId: 'J9', contactPosition: 1})], [10, 0, 4]);
  turned.rotation.y = Math.PI / 2;
  const model = bakeScale(group('SYNTHETIC units', [mesh('housing', shared, nylon), turned]), 0.5);
  near(turned.position.toArray(), [5, 0, 2]);
  near(turned.scale.toArray(), [1, 1, 1]);
  near(boundsOf(model.children[0].geometry).max, [0.5, 0.5, 0.5]);
  near(boundsOf(turned.children[0].geometry).max, [0.5, 0.5, 0.5]);
  near(boundsOf(shared).max, [1, 1, 1]);
  near(contactCentres(readGeometry(await exportGlb(model)), 'J9')[0].center, [0.005, 0, 0.002]);
});
```

- [ ] **Step 2: Update the kernel-hash expectation and write the failing library test**

In `skills/pc-part-reconstruction/scripts/check-library.mjs`, in the test 'A candidate releases end to end on agent verdicts alone', replace

```js
  assert.deepEqual(Object.keys(record.kernel), ['geometry.mjs']);
```

with:

```js
  assert.deepEqual(Object.keys(record.kernel), ['geometry.mjs', 'profile.mjs']);
```

Insert this test immediately before the final `console.log(passed + ' store and library tests passed; all components and sources are synthetic.');` line. It pins the porting pattern end to end: a component in registration units, contacts from `squarePost`, and one `bakeScale`.

```js
await test('A component built in registration units with the profile kernel passes the golden test', async () => {
  const {libraryRoot} = await createLibrary();
  // SYNTHETIC: the fan-header fixture rebuilt the way the e48523c ports are, in invented 0.5 mm units.
  const mating = `import {mesh, group} from '../../../kernel/geometry.mjs';
import {roundedRect, extrude, squarePost, hexMaterial, bake, bakeScale} from '../../../kernel/profile.mjs';
const UNIT = 0.5, STEP = 5.08, BOTTOM = -2, TOP = 12;
const nylon = hexMaterial('SYNTHETIC nylon', '#27282c'), tin = hexMaterial('SYNTHETIC tin', '#d4d1c6', 0.42, 0.31);
export function expected() {
  const positions = [1, 2, 3, 4].map(p => ({position: p, mm: [(p - 1) * STEP * UNIT, ((BOTTOM + TOP) / 2) * UNIT, 0]}));
  return {positions, populated: 4, rows: 1, cols: 4, missing: [], numbering: 'row_major', pitchMm: {row: STEP * UNIT, col: STEP * UNIT}, pin1Mm: positions[0].mm,
    outlineMm: {min: [-2.54 * UNIT, BOTTOM * UNIT, -2.54 * UNIT], max: [17.78 * UNIT, TOP * UNIT, 2.54 * UNIT]}};
}
export function build() {
  const housing = bake([[extrude(roundedRect(7.62, 0, 20.32, 5.08, 0.5), [], 0, 5), nylon]]);
  const pins = [1, 2, 3, 4].map(p => mesh('pin' + p, squarePost((p - 1) * STEP, 0, BOTTOM, TOP, 1.28), tin, {featureType: 'contact', contactPosition: p}));
  return {object3d: bakeScale(group('synthetic-unit-header', [...housing, ...pins]), UNIT), contacts: [1, 2, 3, 4], frame: {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]}, keepOut: []};
}
`;
  await writeComponent(libraryRoot, 'fan-header@1.0.0', {component: fixture('fan-header@1.0.0').component, mating});
  const result = await golden(libraryRoot, 'fan-header@1.0.0');
  assert.equal(result.status, 'pass', result.issues.join('; '));
  assert.equal(result.combos.length, 1);
});
```

- [ ] **Step 3: Run both to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-geometry.mjs`
Expected: no `PASS` lines; `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../library/kernel/profile.mjs' imported from .../check-geometry.mjs`; exit code 1.

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: 18 `PASS` lines, then `AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:` with `actual: [ 'geometry.mjs' ]` and `expected: [ 'geometry.mjs', 'profile.mjs' ]`; exit code 1.

- [ ] **Step 4: Write the profile kernel**

Create `library/kernel/profile.mjs`:

```js
// Outline and extrusion helpers for component mating.mjs files and generators, ported from the e48523c
// model/build.js builders. Every helper is unit-agnostic: e48523c ports author in registration pixels and call
// bakeScale(object, PX) once, so the numbers in a component match build.js line for line.
// Outlines are [x, z] point lists in the XZ plane; extrusions rise along +Y from `base`.
// Once any component is released, this file is frozen: release.json records its hash. Put new helpers in a new
// kernel file instead.
import {THREE, material} from './geometry.mjs';
import {mergeGeometries} from '../../vendor/three/examples/jsm/utils/BufferGeometryUtils.js';

// build.js rect: an axis-aligned rectangle of size w x d centred on (x, z).
export function rectangle(x, z, w, d) {
  return [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
}

// build.js circ: a regular n-gon of radius r centred on (x, z), starting on +X.
export function circle(x, z, r, n = 32) {
  return Array.from({length: n}, (_, i) => [x + r * Math.cos((i * 2 * Math.PI) / n), z + r * Math.sin((i * 2 * Math.PI) / n)]);
}

// build.js round: a w x d rectangle centred on (x, z) with corner radius r, 8 points per corner.
export function roundedRect(x, z, w, d, r) {
  const points = [];
  const corners = [[w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, 90], [-w / 2 + r, -d / 2 + r, 180], [w / 2 - r, -d / 2 + r, 270]];
  for (const [cx, cz, start] of corners) {
    for (let i = 0; i <= 7; i++) {
      const t = ((start + (i * 90) / 7) * Math.PI) / 180;
      points.push([x + cx + r * Math.cos(t), z + cz + r * Math.sin(t)]);
    }
  }
  return points;
}

// Twice the signed area of an outline in the (x, z) plane. build.js orients the outline and its holes by it before
// extruding; ExtrudeGeometry would normalise them too, so either winding gives the same solid.
const winding = outline => outline.reduce((sum, [x, z], i) => {
  const [nx, nz] = outline[(i + 1) % outline.length];
  return sum + x * nz - nx * z;
}, 0);
const toPath = (outline, Type) => new Type(outline.map(([x, z]) => new THREE.Vector2(x, -z)));

// build.js solid: extrude an outline with optional holes from y = base to y = base + height.
// Either winding is accepted. Group 0 holds the two caps and group 1 the side walls, so a mesh may use
// [capMaterial, sideMaterial]. uv(x, z) -> [u, v], when given, sets the UV of every vertex from its outline point.
export function extrude(outline, holes, base, height, uv = null) {
  const shape = toPath(winding(outline) > 0 ? outline : [...outline].reverse(), THREE.Shape);
  shape.holes = holes.map(hole => toPath(winding(hole) < 0 ? hole : [...hole].reverse(), THREE.Path));
  const geometry = new THREE.ExtrudeGeometry(shape, {depth: height, bevelEnabled: false, curveSegments: 12});
  if (uv) {
    const position = geometry.attributes.position, uvs = geometry.attributes.uv;
    for (let i = 0; i < position.count; i++) {
      const [u, v] = uv(position.getX(i), -position.getY(i));
      uvs.setXY(i, u, v);
    }
  }
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, base, 0);
  return geometry;
}

// build.js ring: a rounded-rectangle wall of thickness t around (x, z), from base to base + height.
export function roundedRing(x, z, w, d, r, t, base, height) {
  return extrude(roundedRect(x, z, w, d, r), [roundedRect(x, z, w - 2 * t, d - 2 * t, Math.max(0.2, r - t))], base, height);
}

// build.js box, with the rotation build.js set afterwards: a w x h x d box centred on (x, y, z), turned about its
// own centre by the Euler angles [rx, ry, rz] (radians, XYZ order).
export function block(x, y, z, w, h, d, rotation = [0, 0, 0]) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rotation[0], rotation[1], rotation[2])));
  geometry.translate(x, y, z);
  return geometry;
}

// build.js squarePost: a square contact post at (x, z) from y = bottom to y = top, with a straight shaft and a
// swaged tip that narrows to 0.49 of the width over the top 0.8 widths. Its bounds centre is (x, (bottom + top) / 2, z).
export function squarePost(x, z, bottom, top, width) {
  const k = width / 2, vertices = [], indices = [];
  for (const [y, s] of [[bottom, 1], [top - width * 0.8, 1], [top, 0.49]]) {
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) vertices.push(sx * k * s, y, sz * k * s);
  }
  for (let row = 0; row < 2; row++) {
    for (let j = 0; j < 4; j++) {
      const a = row * 4 + j, b = row * 4 + ((j + 1) % 4);
      indices.push(a, a + 4, b, b, a + 4, b + 4);
    }
  }
  indices.push(8, 11, 9, 9, 11, 10, 0, 1, 2, 0, 2, 3);
  const indexed = new THREE.BufferGeometry();
  indexed.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  indexed.setIndex(indices);
  const geometry = indexed.toNonIndexed();
  geometry.computeVertexNormals();
  geometry.translate(x, 0, z);
  return geometry;
}

// build.js rod: a 10-sided round bar of radius r through the points [x, y, z], one cylinder per segment.
export function rod(points, r) {
  const pieces = [];
  for (let i = 1; i < points.length; i++) {
    const a = new THREE.Vector3(...points[i - 1]), b = new THREE.Vector3(...points[i]);
    const direction = b.clone().sub(a);
    const piece = new THREE.CylinderGeometry(r, r, direction.length(), 10);
    piece.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
    piece.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    pieces.push(piece.toNonIndexed());
  }
  return mergeGeometries(pieces, false);
}

// build.js mat: a material from an sRGB hex colour, converted to the linear base colour the kernel stores.
export function hexMaterial(name, hex, metalness = 0, roughness = 0.62) {
  const color = new THREE.Color(hex);
  return material(name, [color.r, color.g, color.b], metalness, roughness);
}

// build.js bakeStatic: merge [geometry, material] pairs into one mesh per material, in first-seen order. The meshes
// are named after their material. Contacts and named features stay separate meshes; do not pass them here.
export function bake(entries) {
  const buckets = new Map();
  for (const [geometry, meshMaterial] of entries) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    flat.clearGroups();
    if (!flat.attributes.normal) flat.computeVertexNormals();
    if (!flat.attributes.uv) flat.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count * 2), 2));
    if (!buckets.has(meshMaterial)) buckets.set(meshMaterial, []);
    buckets.get(meshMaterial).push(flat);
  }
  return [...buckets].map(([meshMaterial, geometries]) => {
    const merged = mergeGeometries(geometries, false);
    if (!merged) throw Error('Geometries for ' + meshMaterial.name + ' could not be merged');
    const node = new THREE.Mesh(merged, meshMaterial);
    node.name = meshMaterial.name;
    return node;
  });
}

// Scale an object built in other units (e48523c registration pixels) into millimetres: every mesh geometry and
// every node position is multiplied by factor, so node scales stay 1 and the export stays rigid. Returns object.
export function bakeScale(object, factor) {
  object.traverse(node => {
    node.position.multiplyScalar(factor);
    if (node.isMesh) node.geometry = node.geometry.clone().scale(factor, factor, factor);
  });
  return object;
}
```

- [ ] **Step 5: Run both to verify they pass**

Run: `node skills/pc-part-reconstruction/scripts/check-geometry.mjs`
Expected: `18 geometry, export, reader and renderer tests passed; all geometry is synthetic.`

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: `40 store and library tests passed; all components and sources are synthetic.`

- [ ] **Step 6: Run every check**

Run the nine checks from Global Constraints.
Expected: 68, 27, 24, 36 (hook), 40 (library), 18 (geometry), 16, 40, 10, which is 279 in all.

- [ ] **Step 7: Commit**

```bash
git add library/kernel/profile.mjs skills/pc-part-reconstruction/scripts/check-geometry.mjs skills/pc-part-reconstruction/scripts/check-library.mjs
git commit -m "feat: kernel profile helpers ported from the e48523c build.js"
```

### Task 6: Photo appearance: homography, UVs and GLB image injection

Decision P4: a registered photo is projected onto the board through UVs, and the original image bytes go into the GLB unchanged. Nothing decodes, warps or masks pixels.

- **Registration.** Each view gives four point pairs, written into `part.json`:
  - each point on the target plane in millimetres
  - the same point in the photo in pixels

  A homography maps one to the other. For e48523c, `scripts/register.py` registered the photos by a scale and an offset on the 900 px grid. That is the affine case of the same mapping.
- **Image injection.** The exported GLB gets its images, one sampler and the textures from a small post-processor that does not use three.js. GLTFExporter has already written the UVs.
- **Bytes.** `part_build` reads the photo bytes through the job receipt, whether it names a store object or a job file. The generator stays pure.

This task textures the board top only, through a view with `target: "top"`. Task 15 adds the body features and the rear shield.

Generator 0.2.0 builds the body by extruding its outline (`generators/shared/body.mjs`). With a top view, the top face carries the material `board-top-photo`, and the bottom face and edges keep `pcb-solder-mask`. Without one, the whole body is solder mask, as in 0.1.0.

**`part.json` `appearance`:**

```json
"appearance": {
  "views": [{
    "id": "top-photo", "source": "front", "target": "top",
    "method": "How the four points were measured, e.g. board corners read from the photo",
    "registration": {"imagePx": [[x, y], [x, y], [x, y], [x, y]], "boardMm": [[x, z], [x, z], [x, z], [x, z]]}
  }]
}
```

**Files:**
- Create: `generators/shared/appearance.mjs`, `generators/shared/glb-images.mjs`, `generators/shared/body.mjs`
- Modify:
  - `generators/shared/part.mjs` (validate `appearance`)
  - `generators/shared/assemble.mjs` (the manifest pins view sources)
  - `generators/motherboard/generate.mjs` (0.2.0)
  - `skills/pc-part-reconstruction/scripts/sources.mjs` (`receiptBytes`)
  - `skills/pc-part-reconstruction/scripts/build-job.mjs` (image bytes for views)
  - `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs` (`syntheticAppearance`, `syntheticImages`)
- Test: `skills/pc-part-reconstruction/scripts/check-build.mjs`

**Interfaces:**
- Consumes:
  - `rectangle` and `extrude` from Task 5's `library/kernel/profile.mjs`
  - `isStoreReceipt` from `evidence-ledger.mjs` (Task 3 fix round)
  - `imageInfo` from `image-info.mjs`
  - store receipts from Task 3
- Produces:
  - **`generators/shared/appearance.mjs`:**
    - `APPEARANCE_TARGETS = ['top']`
    - `homography(from: [x, y][4], to: [u, v][4]): number[9]`, row-major with `h[8] = 1`. It throws `registration needs exactly four point pairs` or `registration <target|image> points must not have three on one line`.
    - `projectPoint(h, [x, y]): [u, v]`
    - `viewUv(registration, {width, height}): (x, z) => [u, v]`, in glTF convention: origin at the image's top-left corner, v down.
  - **`generators/shared/glb-images.mjs`:** `embedImages(glbBytes, [{material, mimeType: 'image/png' | 'image/jpeg', bytes}]): Buffer`
  - **`generators/shared/body.mjs`:** `boardBody({width, depth, thickness, sideMaterial, top: {material, uv} | null}): THREE.Mesh` named `body`
  - **`generate(input)`:** the input gains `images: Map<receiptId, {bytes, mimeType, width, height}>`. `generator.version` is `'0.2.0'`.
  - **`sources.mjs`:** `receiptBytes(root, receipt, {storeRoot}): Promise<Buffer>`
  - **`resolveBuild`:** returns `images` as well.
  - **Fixtures:** `syntheticAppearance()` and `syntheticImages(id = 'front')`.

- [ ] **Step 1: Write the failing homography test**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, add this import directly after the `../../../generators/motherboard/generate.mjs` import line:

```js
import {homography, projectPoint, viewUv} from '../../../generators/shared/appearance.mjs';
```

Insert this test immediately before the final `console.log(passed + ' generator and build tests passed; all parts, components and sources are synthetic.');` line:

```js
await test('A registration homography maps the four board points onto their photo points, and refuses three on one line', async () => {
  // SYNTHETIC: a projective map with a perspective term, sampled at four points and recovered from them.
  const truth = [2, 0.5, 10, -0.3, 1.5, 20, 0.001, 0.002, 1];
  const board = [[0, 0], [100, 0], [100, 80], [0, 80]], photo = board.map(p => projectPoint(truth, p));
  const h = homography(board, photo);
  near(h, truth, 1e-9);
  near(projectPoint(h, [37, 51]), projectPoint(truth, [37, 51]), 1e-9);
  const uv = viewUv({boardMm: board, imagePx: photo}, {width: 400, height: 200});
  near(uv(100, 80), [photo[2][0] / 400, photo[2][1] / 200], 1e-12);
  assert.throws(() => homography([[0, 0], [50, 0], [100, 0], [0, 80]], photo), /registration target points must not have three on one line/);
  assert.throws(() => homography(board, [photo[0], photo[0], photo[2], photo[3]]), /registration image points must not have three on one line/);
  assert.throws(() => homography(board.slice(0, 3), photo.slice(0, 3)), /registration needs exactly four point pairs/);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: no `PASS` lines; `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../generators/shared/appearance.mjs'`; exit code 1.

- [ ] **Step 2: Write the registration module**

Create `generators/shared/appearance.mjs`:

```js
// Photo appearance: a registered photo is projected onto a model surface through UVs, never warped.
// Registration is four point pairs, each a point on the target plane in millimetres and the same point in the
// photo in pixels. The homography between them generalises e48523c scripts/register.py, whose photos were
// registered by a scale and an offset. No three.js: this is plain arithmetic, so the same inputs give the same UVs.

// The surfaces a view may project onto: 'top' is the board top face, in board (x, z) millimetres.
export const APPEARANCE_TARGETS = ['top'];

// Twice the signed area of triangle a, b, c.
const area2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

// Refuse four points with three on one line: no homography maps them, or the mapping would be singular.
function checkSpread(points, label) {
  let extent = 0;
  for (const p of points) for (const q of points) extent = Math.max(extent, Math.hypot(p[0] - q[0], p[1] - q[1]));
  for (const [i, j, k] of [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]]) {
    if (Math.abs(area2(points[i], points[j], points[k])) <= 1e-9 * extent * extent) throw Error('registration ' + label + ' points must not have three on one line');
  }
}

// The 3x3 homography H, row-major with H[8] = 1, that maps each from[i] = [x, y] onto to[i] = [u, v]:
// u = (H0 x + H1 y + H2) / (H6 x + H7 y + 1), v = (H3 x + H4 y + H5) / (H6 x + H7 y + 1).
export function homography(from, to) {
  if (from?.length !== 4 || to?.length !== 4) throw Error('registration needs exactly four point pairs');
  checkSpread(from, 'target');
  checkSpread(to, 'image');
  const rows = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    rows.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  // Gaussian elimination with partial pivoting on the 8 x 9 augmented matrix.
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
    if (Math.abs(rows[pivot][col]) < 1e-12) throw Error('registration points give a singular homography');
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const factor = rows[r][col] / rows[col][col];
      for (let c = col; c < 9; c++) rows[r][c] -= factor * rows[col][c];
    }
  }
  return [...rows.map((row, i) => row[8] / row[i]), 1];
}

// Apply a homography to one point [x, y].
export function projectPoint(h, [x, y]) {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

// UVs for one registered view: (x, z) on the target plane in mm -> [u, v] in glTF convention (origin at the
// image's top-left corner, v down). image is {width, height} in pixels.
export function viewUv(registration, image) {
  const h = homography(registration.boardMm, registration.imagePx);
  return (x, z) => {
    const [px, py] = projectPoint(h, [x, z]);
    return [px / image.width, py / image.height];
  };
}
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `41 generator and build tests passed; all parts, components and sources are synthetic.`

- [ ] **Step 3: Write the failing image-injection test**

In `check-build.mjs`:
- Change the `./glb-reader.mjs` import to `import {readGeometry, bounds, readGlb, readAccessor} from './glb-reader.mjs';`.
- Add these imports directly after the `appearance.mjs` import from Step 1:

```js
import {embedImages} from '../../../generators/shared/glb-images.mjs';
import {exportGlb} from '../../../generators/shared/glb-export.mjs';
import {material, box, mesh, group} from '../../../library/kernel/geometry.mjs';
import {syntheticPng} from './test-fidelity-fixture.mjs';
```

Insert this test immediately before the final `console.log` line:

```js
await test('embedImages adds one image, texture and sampler per distinct image, and refuses materials it cannot texture', async () => {
  const photoMaterial = material('SYNTHETIC photo', [1, 1, 1]), copyMaterial = material('SYNTHETIC photo copy', [1, 1, 1]), plain = material('SYNTHETIC plain', [0.2, 0.2, 0.2]);
  const model = group('SYNTHETIC textured', [mesh('a', box([1, 1, 1]), photoMaterial), mesh('b', box([1, 1, 1], [2, 0, 0]), copyMaterial), mesh('c', box([1, 1, 1], [4, 0, 0]).deleteAttribute('uv'), plain)]);
  const glb = await exportGlb(model), png = syntheticPng(8, 8, 'SYNTHETIC texture');
  const both = [{material: 'SYNTHETIC photo', mimeType: 'image/png', bytes: png}, {material: 'SYNTHETIC photo copy', mimeType: 'image/png', bytes: png}];
  const out = embedImages(glb, both);
  assert.deepEqual(embedImages(glb, both), out);
  const {gltf, bin} = readGlb(out);
  assert.deepEqual([gltf.images.length, gltf.textures.length, gltf.samplers.length], [1, 1, 1]);
  assert.deepEqual(gltf.samplers[0], {magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071});
  assert.deepEqual(gltf.images[0].mimeType, 'image/png');
  const view = gltf.bufferViews[gltf.images[0].bufferView];
  assert.deepEqual(bin.subarray(view.byteOffset, view.byteOffset + view.byteLength), png);
  for (const name of ['SYNTHETIC photo', 'SYNTHETIC photo copy']) assert.deepEqual(gltf.materials.find(m => m.name === name).pbrMetallicRoughness.baseColorTexture, {index: 0});
  assert.equal(gltf.materials.find(m => m.name === 'SYNTHETIC plain').pbrMetallicRoughness.baseColorTexture, undefined);
  const before = readGeometry(glb), after = readGeometry(out);
  assert.deepEqual(after.vertices(after.byName.get('b')), before.vertices(before.byName.get('b')));
  const one = material => [{material, mimeType: 'image/png', bytes: png}];
  assert.throws(() => embedImages(glb, one('SYNTHETIC missing')), /exactly one material named SYNTHETIC missing, not 0/);
  assert.throws(() => embedImages(glb, one('SYNTHETIC plain')), /Every primitive with material SYNTHETIC plain needs TEXCOORD_0/);
  assert.throws(() => embedImages(out, one('SYNTHETIC photo')), /Material SYNTHETIC photo already has a base colour texture/);
  assert.throws(() => embedImages(glb, [...one('SYNTHETIC photo'), ...one('SYNTHETIC photo')]), /Material SYNTHETIC photo is listed twice/);
  assert.throws(() => embedImages(glb, [{material: 'SYNTHETIC photo', mimeType: 'image/jpeg', bytes: png}]), /the bytes are not image\/jpeg/);
  assert.throws(() => embedImages(glb, [{material: 'SYNTHETIC photo', mimeType: 'image/webp', bytes: png}]), /only image\/png and image\/jpeg can be embedded/);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: no `PASS` lines; `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../generators/shared/glb-images.mjs'`; exit code 1.

- [ ] **Step 4: Write the GLB image post-processor**

Create `generators/shared/glb-images.mjs`:

```js
// Inject photo bytes into an exported GLB without three.js. GLTFExporter writes the UVs; this adds the
// images, one sampler and the textures, and points each named material's baseColorTexture at its image.
// The bytes are embedded unchanged (no decoding or re-encoding), and the same inputs give the same output bytes.
import {createHash} from 'node:crypto';

const GLB_MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const MIME_TYPES = ['image/png', 'image/jpeg'];
// Linear filtering with mipmaps, clamped at the edges, so a photo never repeats across the board.
const SAMPLER = {magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071};

const pad = (bytes, fill) => Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4, fill)]);

function splitGlb(bytes) {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== GLB_MAGIC || bytes.readUInt32LE(4) !== 2) throw Error('Not a glTF 2.0 binary');
  const jsonLength = bytes.readUInt32LE(12);
  if (bytes.readUInt32LE(16) !== JSON_CHUNK) throw Error('The first GLB chunk must be JSON');
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8'));
  let bin = Buffer.alloc(0);
  const binStart = 20 + jsonLength;
  if (binStart + 8 <= bytes.length) {
    if (bytes.readUInt32LE(binStart + 4) !== BIN_CHUNK) throw Error('The second GLB chunk must be BIN');
    bin = bytes.subarray(binStart + 8, binStart + 8 + bytes.readUInt32LE(binStart));
  }
  return {gltf, bin};
}

function joinGlb(gltf, bin) {
  const json = pad(Buffer.from(JSON.stringify(gltf)), 0x20), data = pad(bin, 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + json.length + 8 + data.length, 8);
  const chunk = (length, type) => {
    const out = Buffer.alloc(8);
    out.writeUInt32LE(length, 0);
    out.writeUInt32LE(type, 4);
    return out;
  };
  return Buffer.concat([header, chunk(json.length, JSON_CHUNK), json, chunk(data.length, BIN_CHUNK), data]);
}

// textures: [{material, mimeType, bytes}], one entry per material name. Materials that share identical image bytes
// share one image and one texture. Throws for an unknown, repeated or already textured material, for a material
// that no primitive uses or whose primitives have no TEXCOORD_0, and for anything but PNG or JPEG bytes.
export function embedImages(glbBytes, textures) {
  const {gltf, bin} = splitGlb(glbBytes);
  const materials = gltf.materials ?? [];
  const seen = new Set(), byBytes = new Map();
  let data = pad(bin, 0);
  gltf.images = gltf.images ?? [];
  gltf.textures = gltf.textures ?? [];
  gltf.samplers = gltf.samplers ?? [];
  gltf.bufferViews = gltf.bufferViews ?? [];
  let sampler = null;
  for (const {material: name, mimeType, bytes} of textures) {
    if (seen.has(name)) throw Error('Material ' + name + ' is listed twice');
    seen.add(name);
    if (!MIME_TYPES.includes(mimeType)) throw Error('Material ' + name + ': only image/png and image/jpeg can be embedded');
    const png = bytes.length >= 8 && bytes.readUInt32BE(0) === 0x89504e47, jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (mimeType === 'image/png' ? !png : !jpeg) throw Error('Material ' + name + ': the bytes are not ' + mimeType);
    const matches = materials.map((m, i) => (m.name === name ? i : -1)).filter(i => i >= 0);
    if (matches.length !== 1) throw Error('The GLB must have exactly one material named ' + name + ', not ' + matches.length);
    const target = materials[matches[0]];
    if (target.pbrMetallicRoughness?.baseColorTexture) throw Error('Material ' + name + ' already has a base colour texture');
    const primitives = (gltf.meshes ?? []).flatMap(m => m.primitives).filter(p => p.material === matches[0]);
    if (!primitives.length) throw Error('No mesh primitive uses material ' + name);
    if (primitives.some(p => p.attributes.TEXCOORD_0 === undefined)) throw Error('Every primitive with material ' + name + ' needs TEXCOORD_0');
    const key = createHash('sha256').update(bytes).digest('hex');
    if (!byBytes.has(key)) {
      if (sampler === null) sampler = gltf.samplers.push({...SAMPLER}) - 1;
      const bufferView = gltf.bufferViews.push({buffer: 0, byteOffset: data.length, byteLength: bytes.length}) - 1;
      data = pad(Buffer.concat([data, bytes]), 0);
      const image = gltf.images.push({bufferView, mimeType}) - 1;
      byBytes.set(key, gltf.textures.push({sampler, source: image}) - 1);
    }
    target.pbrMetallicRoughness = {...(target.pbrMetallicRoughness ?? {}), baseColorTexture: {index: byBytes.get(key)}};
  }
  for (const key of ['images', 'textures', 'samplers']) if (!gltf[key].length) delete gltf[key];
  if (!gltf.buffers?.length) gltf.buffers = [{byteLength: 0}];
  gltf.buffers[0].byteLength = data.length;
  return joinGlb(gltf, data);
}
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `42 generator and build tests passed; all parts, components and sources are synthetic.`

- [ ] **Step 5: Write the failing appearance-validation test**

In `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs`, insert directly before the comment line `// Load fixture components the way part_build resolves them, for generator unit tests.`:

```js
// A SYNTHETIC top view: the 120 x 100 mm synthetic board registered onto the 32 x 32 px synthetic front photo.
export const syntheticAppearance = () => ({
  views: [{
    id: 'top-photo', source: 'front', target: 'top', method: 'SYNTHETIC: board corners picked in the synthetic front photo',
    registration: {imagePx: [[2, 4], [30, 4], [30, 28], [2, 28]], boardMm: [[0, 0], [120, 0], [120, 100], [0, 100]]}
  }]
});

// The image input part_build passes to a generator for that view: the bytes createBuildJob writes for 'front'.
export const syntheticImages = (id = 'front') => new Map([[id, {bytes: syntheticPng(32, 32, id), mimeType: 'image/png', width: 32, height: 32}]]);
```

In `check-build.mjs`, add `syntheticAppearance, syntheticImages, ` to the `./test-library-fixture.mjs` import list, directly after `SEGMENTED_COMPONENTS, `. Insert this test immediately before the final `console.log` line:

```js
await test('Appearance views need a photo receipt, one view per target, four spread point pairs and a method', async () => {
  const issues = edit => {
    const part = {...syntheticPart(), appearance: syntheticAppearance()};
    edit(part.appearance.views);
    return validatePart(part, {kind: 'motherboard', sources: SYNTHETIC_RECEIPTS, components}).join('; ');
  };
  assert.equal(issues(() => {}), '');
  assert.match(issues(v => (v[0].source = 'manual')), /appearance\.views\[0\] top-photo: source manual must be a manufacturer_photo receipt/);
  assert.match(issues(v => (v[0].source = 'synthetic-missing')), /appearance\.views\[0\] top-photo: cites unknown source receipt synthetic-missing/);
  assert.match(issues(v => (v[0].target = 'bottom')), /target must be one of top/);
  assert.match(issues(v => v.push({...structuredClone(v[0]), id: 'top-photo-2'})), /appearance\.views\[1\] top-photo-2: only one view may project onto top/);
  assert.match(issues(v => v[0].registration.imagePx.pop()), /registration needs four imagePx and four boardMm points/);
  assert.match(issues(v => (v[0].registration.boardMm[1] = [60, 50])), /registration target points must not have three on one line/);
  assert.match(issues(v => delete v[0].method), /method must say how the registration points were measured/);
  assert.match(validatePart({...syntheticPart(), appearance: {}}, {kind: 'motherboard', sources: SYNTHETIC_RECEIPTS, components}).join('; '), /appearance\.views must be a list/);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 42 `PASS` lines, then `AssertionError [ERR_ASSERTION]: The input did not match the regular expression /appearance\.views\[0\] top-photo: source manual must be a manufacturer_photo receipt/. Input: ''`; exit code 1.

- [ ] **Step 6: Validate appearance views**

In `generators/shared/part.mjs`, insert after the two header comment lines:

```js
import {APPEARANCE_TARGETS, homography} from './appearance.mjs';

```

Directly after the line `const positive = v => Number.isFinite(v) && v > 0;`, insert:

```js
const point2 = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);

// appearance.views: [{id, source, target, registration: {imagePx: 4 x [x, y], boardMm: 4 x [x, z]}, method}].
// Each view projects one photo receipt onto one target surface; method says how the points were measured.
function appearanceIssues(appearance, sources) {
  if (appearance === undefined) return [];
  if (!Array.isArray(appearance?.views)) return ['appearance.views must be a list'];
  const issues = [], ids = new Set(), targets = new Set();
  for (const [index, view] of appearance.views.entries()) {
    const where = 'appearance.views[' + index + ']' + (typeof view?.id === 'string' ? ' ' + view.id : '');
    if (typeof view?.id !== 'string' || !INSTANCE_ID.test(view.id)) issues.push(where + ': id must match ' + INSTANCE_ID);
    else if (ids.has(view.id)) issues.push(where + ': duplicate view id');
    ids.add(view?.id);
    if (!APPEARANCE_TARGETS.includes(view?.target)) issues.push(where + ': target must be one of ' + APPEARANCE_TARGETS.join(', '));
    else if (targets.has(view.target)) issues.push(where + ': only one view may project onto ' + view.target);
    targets.add(view?.target);
    const receipt = sources.find(s => s.id === view?.source);
    if (!receipt) issues.push(where + ': cites unknown source receipt ' + view?.source);
    else if (receipt.kind !== 'manufacturer_photo') issues.push(where + ': source ' + receipt.id + ' must be a manufacturer_photo receipt');
    if (typeof view?.method !== 'string' || !view.method.trim()) issues.push(where + ': method must say how the registration points were measured');
    const {imagePx, boardMm} = view?.registration ?? {};
    if (![imagePx, boardMm].every(list => Array.isArray(list) && list.length === 4 && list.every(point2))) {
      issues.push(where + ': registration needs four imagePx and four boardMm points');
      continue;
    }
    try {
      homography(boardMm, imagePx);
    } catch (e) {
      issues.push(where + ': ' + e.message);
    }
  }
  return issues;
}
```

In `validatePart`, directly after `  cited(part.inventory?.sources, 'inventory.sources');`, insert:

```js
  issues.push(...appearanceIssues(part.appearance, sources));
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `43 generator and build tests passed; all parts, components and sources are synthetic.`

- [ ] **Step 7: Write the failing generator test**

In `check-build.mjs`, the existing tests pin version 0.1.0 in two places. In 'The motherboard generator writes five files, with identical bytes on every run', change the version assertion to `assert.deepEqual(generator, {id: 'motherboard', version: '0.2.0'});`. In 'The build manifest pins the generator, part, components, cited sources and every output', change it to `assert.deepEqual(manifest.generator, {id: 'motherboard', version: '0.2.0'});`.

Insert this test immediately before the final `console.log` line:

```js
await test('Generator 0.2.0 textures the board top from the registered photo and pins the photo in the manifest', async () => {
  const part = {...syntheticPart(), appearance: syntheticAppearance()};
  part.appearance.views[0].source = 'rear';
  await assert.rejects(build(part), /Appearance view top-photo needs the image bytes of source rear/);
  const textured = () => generate({part, partSha256: 'f'.repeat(64), sources: SYNTHETIC_RECEIPTS, components, images: syntheticImages('rear')});
  const files = await textured();
  assert.deepEqual((await textured())['model.glb'], files['model.glb']);
  const {gltf, bin} = readGlb(files['model.glb']);
  const view = gltf.bufferViews[gltf.images[0].bufferView];
  assert.deepEqual(bin.subarray(view.byteOffset, view.byteOffset + view.byteLength), syntheticPng(32, 32, 'rear'));
  const body = gltf.meshes[gltf.nodes.find(n => n.name === 'body').mesh].primitives;
  assert.deepEqual(body.map(p => gltf.materials[p.material].name), ['pcb-solder-mask', 'board-top-photo', 'pcb-solder-mask']);
  assert.deepEqual(gltf.materials.find(m => m.name === 'board-top-photo').pbrMetallicRoughness.baseColorTexture, {index: 0});
  // Every top-face vertex lies at y = 0 and takes its UV from the registration: x 0..120 mm -> 2..30 px, z 0..100 mm -> 4..28 px of 32.
  const top = body[1], positions = readAccessor(gltf, bin, top.attributes.POSITION), uvs = readAccessor(gltf, bin, top.attributes.TEXCOORD_0);
  for (const index of readAccessor(gltf, bin, top.indices)) {
    const [x, y, z] = positions[index].map(v => v * 1000);
    near([y], [0], 1e-6);
    near(uvs[index], [(2 + (28 * x) / 120) / 32, (4 + (24 * z) / 100) / 32], 1e-6);
  }
  const {['build-manifest.json']: manifest} = parsed(files);
  assert.deepEqual(manifest.generator, {id: 'motherboard', version: '0.2.0'});
  assert.deepEqual(manifest.sources.map(s => s.id), ['manual', 'front', 'rear', 'side']);
  assert.equal(readGlb((await build())['model.glb']).gltf.images, undefined);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 2 `PASS` lines, then `AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:` with `+   version: '0.1.0'` and `-   version: '0.2.0'`; exit code 1.

- [ ] **Step 8: Write the board body and generator 0.2.0**

Create `generators/shared/body.mjs`:

```js
// Board bodies in the board frame: millimetres, the top surface at y = 0, +Y the board normal.
import {mesh} from '../../library/kernel/geometry.mjs';
import {rectangle, extrude} from '../../library/kernel/profile.mjs';

// The board outline extruded from y = -thickness to y = 0, as one mesh named 'body'.
// With top = {material, uv}, the top face carries that material and the view's UVs; the bottom face and the
// edges keep sideMaterial. extrude() puts both caps in group 0, the bottom cap first, so the group is split.
export function boardBody({width, depth, thickness, sideMaterial, top = null}) {
  const geometry = extrude(rectangle(width / 2, depth / 2, width, depth), [], -thickness, thickness, top?.uv ?? null);
  if (!top) return mesh('body', geometry, sideMaterial);
  const [caps, sides] = geometry.groups, half = caps.count / 2;
  geometry.clearGroups();
  geometry.addGroup(caps.start, half, 1);
  geometry.addGroup(caps.start + half, half, 0);
  geometry.addGroup(sides.start, sides.count, 1);
  return mesh('body', geometry, [top.material, sideMaterial]);
}
```

Replace `generators/motherboard/generate.mjs` with:

```js
// Motherboard generator: a rectangular PCB body plus placed component instances. A registered 'top' photo view
// textures the board top through UVs, and its bytes are embedded in the GLB unchanged.
// Pure: same inputs give the same bytes. part_build resolves components, source receipts and image bytes beforehand.
import {material, group} from '../../library/kernel/geometry.mjs';
import {exportGlb} from '../shared/glb-export.mjs';
import {embedImages} from '../shared/glb-images.mjs';
import {viewUv} from '../shared/appearance.mjs';
import {boardBody} from '../shared/body.mjs';
import {validatePart} from '../shared/part.mjs';
import {assembleInstances, buildManifest, jsonBytes} from '../shared/assemble.mjs';
import {assetId, assetJson, inventoryJson, modelJson} from '../shared/contract.mjs';

export const generator = {id: 'motherboard', version: '0.2.0'};

const solderMask = material('pcb-solder-mask', [0.05, 0.22, 0.12], 0, 0.6);
// The photo supplies the colour, so the base colour is white; roughness follows e48523c build.js mapped().
const topPhoto = material('board-top-photo', [1, 1, 1], 0, 0.69);

// input: {part, partSha256, sources: job receipts, components: Map ref -> resolved component,
//         images: Map receipt ID -> {bytes, mimeType, width, height} for every appearance view source}
// Returns the five output files as bytes, keyed by job-relative name.
export async function generate({part, partSha256, sources, components, images = new Map()}) {
  const issues = validatePart(part, {kind: 'motherboard', sources, components});
  if (issues.length) throw Error('part.json is invalid: ' + issues.join('; '));
  const {width, depth} = part.body.outlineMm;
  const thickness = part.body.thicknessMm.value;
  const view = (part.appearance?.views ?? []).find(v => v.target === 'top');
  const image = view ? images.get(view.source) : null;
  if (view && !image) throw Error('Appearance view ' + view.id + ' needs the image bytes of source ' + view.source);
  const body = boardBody({width, depth, thickness, sideMaterial: solderMask, top: view ? {material: topPhoto, uv: viewUv(view.registration, image)} : null});
  const {layer, instances} = assembleInstances({part, components});
  const glb = await exportGlb(group(assetId(part), [body, layer]));
  const files = {
    'model.glb': view ? embedImages(glb, [{material: topPhoto.name, mimeType: image.mimeType, bytes: image.bytes}]) : glb,
    'asset.json': jsonBytes(assetJson({part, sources, instances})),
    'inventory.json': jsonBytes(inventoryJson(part)),
    'model.json': jsonBytes(modelJson({generator}))
  };
  files['build-manifest.json'] = jsonBytes(buildManifest({generator, partSha256, part, sources, components, files}));
  return files;
}
```

In `generators/shared/assemble.mjs`, in `buildManifest`, directly after the line `  collect(part);`, insert:

```js
  for (const view of part.appearance?.views ?? []) cited.add(view.source);
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `44 generator and build tests passed; all parts, components and sources are synthetic.`

- [ ] **Step 9: Write the failing part_build test**

In `check-build.mjs`:
- Change the `node:fs/promises` import to `import {readFile, writeFile, access, unlink, mkdir, mkdtemp} from 'node:fs/promises';`.
- Add `import {tmpdir} from 'node:os';` directly after it.

Insert this test immediately before the final `console.log` line:

```js
await test('part_build embeds the photo from its receipt, a job file or a store object, and stops when the file changed', async () => {
  const part = {...syntheticPart(), appearance: syntheticAppearance()};
  const job = await createBuildJob(released, {part});
  const embedded = async () => {
    const {gltf, bin} = readGlb(await readFile(path.join(job, 'model.glb')));
    const view = gltf.bufferViews[gltf.images[0].bufferView];
    return bin.subarray(view.byteOffset, view.byteOffset + view.byteLength);
  };
  assert.equal((await runBuild(job, 'SYNTHETIC textured build')).built, true);
  assert.deepEqual(await embedded(), await readFile(path.join(job, 'references', 'synthetic-front.png')));
  const photo = syntheticPng(16, 16, 'SYNTHETIC imported top photo'), file = path.join(await mkdtemp(path.join(tmpdir(), 'pc-photo-import-')), 'top.png');
  await writeFile(file, photo);
  await executeTool('source_import', {job, id: 'top-store', kind: 'manufacturer_photo', path: file, locator: 'SYNTHETIC imported top photo'}, {roots: released});
  const fromStore = structuredClone(part);
  fromStore.appearance.views[0].source = 'top-store';
  await writeFile(path.join(job, 'part.json'), JSON.stringify(fromStore, null, 2) + '\n');
  assert.equal((await runBuild(job, 'SYNTHETIC store photo')).built, true);
  assert.deepEqual(await embedded(), photo);
  await writeFile(path.join(job, 'part.json'), JSON.stringify(part, null, 2) + '\n');
  await writeFile(path.join(job, 'references', 'synthetic-front.png'), syntheticPng(32, 32, 'SYNTHETIC changed front'));
  await assert.rejects(runBuild(job, 'SYNTHETIC changed photo'), /Appearance source front is unreadable: Source front bytes changed since its receipt/);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 44 `PASS` lines, then `Error: Appearance view top-photo needs the image bytes of source front` from `generate.mjs`; exit code 1.

- [ ] **Step 10: Read view images through their receipts in part_build**

In `skills/pc-part-reconstruction/scripts/sources.mjs`, change the `./evidence-ledger.mjs` import to `import {updateWorkflow, isStoreReceipt} from './evidence-ledger.mjs';`. Insert directly before the comment line `// Bytes of a local file to import, checked against the expected hash when one is given.`:

```js
// The bytes a job receipt names: the store object for a store receipt, else the job file, which must still
// match the receipt's hash. The store verifies its objects' hashes on every read.
export async function receiptBytes(root, receipt, {storeRoot}) {
  if (isStoreReceipt(receipt)) return openStore(storeRoot).get(receipt.sha256);
  const bytes = await readFile(await confined(root, receipt.file));
  if (hash(bytes) !== receipt.sha256) throw Error('Source ' + receipt.id + ' bytes changed since its receipt');
  return bytes;
}
```

In `skills/pc-part-reconstruction/scripts/build-job.mjs`, add these imports directly after the `./evidence-ledger.mjs` import:

```js
import {receiptBytes} from './sources.mjs';
import {imageInfo} from './image-info.mjs';
```

In `resolveBuild`, replace the final line `  return {generator, part, partSha256: hash(partBytes), sources: state.sources ?? [], components, libraryIssues};` with:

```js
  // Appearance views project photo receipts; the generator embeds their bytes. An unknown source is left for
  // the generator's part.json validation to report.
  const sources = state.sources ?? [], images = new Map();
  for (const view of Array.isArray(part?.appearance?.views) ? part.appearance.views : []) {
    const receipt = sources.find(s => s.id === view?.source);
    if (!receipt || images.has(receipt.id)) continue;
    let bytes;
    try {
      bytes = await receiptBytes(root, receipt, roots);
    } catch (e) {
      throw Error('Appearance source ' + receipt.id + ' is unreadable: ' + e.message);
    }
    const info = imageInfo(bytes);
    if (!info) throw Error('Appearance source ' + receipt.id + ' is not a PNG or JPEG image');
    images.set(receipt.id, {bytes, mimeType: 'image/' + info.format, width: info.width, height: info.height});
  }
  return {generator, part, partSha256: hash(partBytes), sources, components, libraryIssues, images};
```

In `generateJob`, add `images: resolved.images` to the `generate` input, so the call reads:

```js
  const files = await resolved.generator.generate({part: resolved.part, partSha256: resolved.partSha256, sources: resolved.sources, components: resolved.components, images: resolved.images});
```

The rebuild gate runs `generateJob` too, so it rebuilds with the same image bytes.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `45 generator and build tests passed; all parts, components and sources are synthetic.`

- [ ] **Step 11: Run every check**

Run the nine checks from Global Constraints.
Expected: 68, 27, 24, 36, 40, 18, 16, 45 (build), 10, which is 284 in all.

The import-graph test still passes. `build-job.mjs` now reaches `sources.mjs` and `image-info.mjs`, and neither loads three.js. The viewer tests keep using the untextured synthetic part: in Node, GLTFLoader has no image decoder.

- [ ] **Step 12: Commit**

```bash
git add generators/shared/appearance.mjs generators/shared/glb-images.mjs generators/shared/body.mjs generators/shared/part.mjs generators/shared/assemble.mjs generators/motherboard/generate.mjs skills/pc-part-reconstruction/scripts/sources.mjs skills/pc-part-reconstruction/scripts/build-job.mjs skills/pc-part-reconstruction/scripts/test-library-fixture.mjs skills/pc-part-reconstruction/scripts/check-build.mjs
git commit -m "feat: photo appearance through registered UVs, GLB image injection and generator 0.2.0"
```

### Task 7: Job review tools: `part_render` views, `part_review` and `acceptance_record`

Plan 2 left job verdicts in a hand-written `review.json`, which is what the fixture `reviewTieredJob` writes. Deviation 6 puts job verdicts behind tools, as Task 4 did for components. This task adds three things.

**`part_render` whole-part views.** `views` renders beauty and geometry_only passes of the whole model into `review/views/`:
- a motherboard has three views: `front`, `side` and `rear_io`
- other kinds have `front` and `side`

The cameras are set up like the usual product photos. Every capture, close-up or view, is then listed in `review/renders.json` under the model hash it was rendered from. `part_review` cites only those captures, so a verdict is always made on renders of the current model.

**`part_review`** (`job-review.mjs`) writes stamped agent verdicts into a tiered job's `review.json`, for three targets:
- `instance`: a type, position or orientation verdict for one or more interfaces, on their close-ups.
- `appearance`: one of the five whole-part features. Each call refreshes the six comparisons, each against the photo receipt whose `view` matches.
- `detail`: the node or material that carries markings, surface pattern, small components or material finish. A failing detail withdraws the claim.

The review records the model, contract, inventory and knowledge hashes it was made against. A verdict recorded after any of them has changed starts a new review, so write `knowledge.json` before the review starts.

**`acceptance_record`** (`evidence-ledger.mjs` `recordAcceptance`) stores a job-specific acceptance script's JSON report, with `status` and `summary`. The ledger entry is a `verification` entry with an `acceptance` payload, which holds the report, the script and the cited sources by hash (Deviation 7). Task 18 uses it for the regression against e48523c.

`review/renders.json` is an index, not evidence. The review gate keeps reading `review.json` as before.

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/job-review.mjs`
- Modify:
  - `skills/pc-part-reconstruction/scripts/render.mjs` (`PART_VIEWS`, `partViews`)
  - `skills/pc-part-reconstruction/scripts/build-job.mjs` (`VIEW_VIEWPORT`, `RENDER_INDEX`, `wholePartViews`, `currentRenders`, `partRender` views)
  - `skills/pc-part-reconstruction/scripts/evidence-ledger.mjs` (`recordAcceptance`)
  - `skills/pc-part-reconstruction/scripts/agent-tools.mjs` (`part_render` `views`, and the tools `part_review` and `acceptance_record`)
- Test: `skills/pc-part-reconstruction/scripts/check-build.mjs`, `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`

**Interfaces:**
- Consumes:
  - `INSTANCE_REVIEW_FEATURES` from `tiered-gates.mjs`
  - `effectiveVerdict` from `library.mjs`
  - `readGlb` from `glb-reader.mjs`
  - the appearance gate in `fidelity-gates.mjs`, unchanged: features, comparisons and details
- Produces:
  - **`render.mjs`:**
    - `PART_VIEWS = ['front', 'side', 'rear_io']`
    - `partViews({triangles, views, viewport = [1024, 1024]})`, which returns `[{view, mode: 'beauty' | 'geometry_only', camera, viewport, png}]`
  - **`build-job.mjs`:**
    - `wholePartViews(kind)`
    - `currentRenders(root, modelSha256): Map<renderFile, capture>`
    - `partRender(root, {interfaces?, views?})`, which also writes `review/renders.json` `{modelSha256, captures}`
  - **`job-review.mjs`:** `recordPartVerdict(root, input)`, which returns `{target, feature, verdict, replacedStaleReview, pending: {instances, appearance, details, views}}`
    - `input` is `{target, feature, status: 'pass' | 'fail', reason, reviewer, session, referenceSourceIds, interfaceIds?, renderFiles?, implementedBy?}`
    - It also exports `APPEARANCE_FEATURES`, `DETAIL_KINDS` and `REVIEW_TARGETS`.
  - **`evidence-ledger.mjs`:** `recordAcceptance(root, state, {id, scriptFile, reportFile, sourceIds})`, which returns the ledger entry.
  - **Tools:** `part_review` and `acceptance_record` bring the catalogue to 26 tools. `part_render` gains `views`.

- [ ] **Step 1: Write the failing whole-part view test**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, insert this test immediately before the final `console.log(passed + ' generator and build tests passed; all parts, components and sources are synthetic.');` line:

```js
await test('part_render renders whole-part views and lists every capture under its model hash in review/renders.json', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  const rendered = await executeTool('part_render', {job, views: ['front', 'side', 'rear_io']}, {roots: released});
  assert.deepEqual(rendered.captures.map(c => c.view + '/' + c.mode), ['front/beauty', 'front/geometry_only', 'side/beauty', 'side/geometry_only', 'rear_io/beauty', 'rear_io/geometry_only']);
  for (const c of rendered.captures) {
    const bytes = await readFile(path.join(job, c.renderFile));
    assert.equal(c.framing, 'whole_part');
    assert.equal(hash(bytes), c.renderSha256);
    assert.deepEqual([imageInfo(bytes).width, imageInfo(bytes).height, ...c.renderer.viewport], [1024, 1024, 1024, 1024]);
  }
  assert.equal(new Set(rendered.captures.map(c => c.renderSha256)).size, 6);
  const index = async () => JSON.parse(await readFile(path.join(job, 'review', 'renders.json'), 'utf8'));
  assert.equal((await index()).modelSha256, rendered.modelSha256);
  await executeTool('part_render', {job, interfaces: ['FAN1']}, {roots: released});
  assert.equal((await index()).captures.length, 9);
  const again = await executeTool('part_render', {job, views: ['front']}, {roots: released});
  assert.deepEqual(again.captures.map(c => c.renderSha256), rendered.captures.slice(0, 2).map(c => c.renderSha256));
  assert.equal((await index()).captures.length, 9);
  await assert.rejects(executeTool('part_render', {job, views: ['top']}, {roots: released}), /A motherboard has whole-part views front, side, rear_io, not top/);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 45 `PASS` lines, then `Error: Unknown argument: views`; exit code 1.

- [ ] **Step 2: Render whole-part views and index every capture**

Append to `skills/pc-part-reconstruction/scripts/render.mjs`:

```js
// Whole-part comparison views in the board frame (+Y the top-face normal, the top edge at z = 0, the rear edge at
// x = 0), set up like the usual product photos. 'front' looks straight down on the top face with the top edge at the
// top of the image; 'side' is a perspective three-quarter view from above the rear edge; 'rear_io' looks at the rear
// edge from outside. Each view has a 'beauty' pass in material colours and a colourless 'geometry_only' pass.
export const PART_VIEWS = ['front', 'side', 'rear_io'];
export function partViews({triangles, views, viewport = [1024, 1024]}) {
  if (!triangles.length) throw Error('Nothing to render');
  for (const view of views) if (!PART_VIEWS.includes(view)) throw Error('Unknown whole-part view ' + view + '; use ' + PART_VIEWS.join(', '));
  const points = triangles.flatMap(t => t.vertices);
  const min = [0, 1, 2].map(a => points.reduce((m, p) => Math.min(m, p[a]), Infinity));
  const max = [0, 1, 2].map(a => points.reduce((m, p) => Math.max(m, p[a]), -Infinity));
  const center = [0, 1, 2].map(a => (min[a] + max[a]) / 2);
  const radius = Math.max(1e-9, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2);
  const fit = (direction, cameraUp) => {
    const f = normalize(direction.map(v => -v)), r = normalize(cross(f, cameraUp)), u = cross(r, f);
    const halfWidth = points.reduce((m, p) => Math.max(m, Math.abs(dot(sub(p, center), r))), 0);
    const halfHeight = points.reduce((m, p) => Math.max(m, Math.abs(dot(sub(p, center), u))), 0);
    return Math.max(halfHeight, halfWidth / (viewport[0] / viewport[1])) * 1.05;
  };
  const at = (direction, distance) => center.map((c, a) => c + normalize(direction)[a] * distance);
  const side = [-0.6, 1, 0.15];
  const cameras = {
    front: {projection: 'orthographic', position: at([0, 1, 0], radius * 4), target: center, up: [0, 0, -1], orthographicScale: fit([0, 1, 0], [0, 0, -1])},
    side: {projection: 'perspective', position: at(side, (radius * 1.1) / Math.tan((30 * Math.PI) / 360)), target: center, up: [0, 0, -1], fov: 30},
    rear_io: {projection: 'orthographic', position: at([-1, 0, 0], radius * 4), target: center, up: [0, 1, 0], orthographicScale: fit([-1, 0, 0], [0, 1, 0])}
  };
  return views.flatMap(view => ['beauty', 'geometry_only'].map(mode => {
    const image = renderTriangles({triangles, camera: cameras[view], viewport, uniformColor: mode === 'geometry_only' ? [0.7, 0.7, 0.72] : null});
    return {view, mode, camera: cameras[view], viewport, png: image.png};
  }));
}
```

In `skills/pc-part-reconstruction/scripts/build-job.mjs`, change the `./render.mjs` import to `import {interfaceViews, partViews} from './render.mjs';`. Replace the comment above `partRender` and the whole `partRender` function with:

```js
export const VIEW_VIEWPORT = [1024, 1024];
export const RENDER_INDEX = 'review/renders.json';
// The whole-part views a part's appearance review compares, the same list the appearance gate requires.
export const wholePartViews = kind => (kind === 'motherboard' ? ['front', 'side', 'rear_io'] : ['front', 'side']);

// The captures part_render made from the current model.glb, by render file. part_review cites only these.
export async function currentRenders(root, modelSha256) {
  let index;
  try {
    index = await json(await confined(root, RENDER_INDEX));
  } catch {
    return new Map();
  }
  return new Map(index.modelSha256 === modelSha256 ? index.captures.map(c => [c.renderFile, c]) : []);
}

// part_render: mating_face, oblique and geometry_only close-ups of each interface instance in the current
// model.glb, written to review/closeups/<id>-<mode>.png, and, when views are named, whole-part beauty and
// geometry_only views, written to review/views/<view>-<mode>.png. With views and no interfaces, no close-ups
// are rendered. Every capture is listed in review/renders.json under the model hash it was rendered from.
// Returns capture records for review.json.
export async function partRender(root, {interfaces = null, views = null} = {}) {
  root = path.resolve(root);
  const state = await json(await confined(root, 'workflow.json'));
  if (!state.build?.generator) throw Error('This job has no build.generator; part_render runs only for generated jobs');
  if (state.target !== 'tiered') throw Error('part_render runs only for target tiered');
  let glb;
  try {
    glb = await readFile(await confined(root, 'model.glb'));
  } catch {
    throw Error('model.glb is missing; run part_build first');
  }
  const geometry = readGeometry(glb);
  const available = geometry.nodes.filter(n => n.extras.featureType === 'interface').map(n => n.extras.interfaceId);
  const ids = interfaces ?? (views ? [] : available);
  if (views) for (const view of views) if (!wholePartViews(state.part.kind).includes(view)) throw Error('A ' + state.part.kind + ' has whole-part views ' + wholePartViews(state.part.kind).join(', ') + ', not ' + view);
  for (const id of ids) if (!available.includes(id) || !geometry.byName.has('instance:' + id)) throw Error('model.glb has no interface ' + id);
  await mkdir(await confined(root, 'review/closeups', false), {recursive: true});
  const captures = [];
  for (const id of ids) {
    const triangles = geometry.subtree(geometry.byName.get('instance:' + id)).flatMap(n => geometry.triangles(n)).map(t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))}));
    const normal = transformDirection(geometry.byName.get('interface:' + id).world, [0, 0, 1]);
    for (const view of interfaceViews({triangles, normal, viewport: CLOSEUP_VIEWPORT})) {
      const renderFile = 'review/closeups/' + id + '-' + view.mode + '.png';
      await saveBytes(await confined(root, renderFile, false), view.png);
      captures.push({interfaceId: id, framing: 'interface', mode: view.mode, renderFile, renderSha256: hash(view.png), camera: view.camera, renderer: {...RENDERER, viewport: view.viewport}, interfacePixels: view.interfacePixels});
    }
  }
  if (views?.length) {
    await mkdir(await confined(root, 'review/views', false), {recursive: true});
    const triangles = geometry.nodes.flatMap(n => geometry.triangles(n)).map(t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))}));
    for (const view of partViews({triangles, views, viewport: VIEW_VIEWPORT})) {
      const renderFile = 'review/views/' + view.view + '-' + view.mode + '.png';
      await saveBytes(await confined(root, renderFile, false), view.png);
      captures.push({view: view.view, framing: 'whole_part', mode: view.mode, renderFile, renderSha256: hash(view.png), camera: view.camera, renderer: {...RENDERER, viewport: view.viewport}});
    }
  }
  // Renders of an older model drop out of the index; renders of this model are replaced by file.
  const modelSha256 = hash(glb), kept = [...(await currentRenders(root, modelSha256)).values()].filter(c => !captures.some(n => n.renderFile === c.renderFile));
  await saveBytes(await confined(root, RENDER_INDEX, false), Buffer.from(JSON.stringify({modelSha256, captures: [...kept, ...captures]}, null, 2) + '\n'));
  return {modelSha256, captures};
}
```

In `skills/pc-part-reconstruction/scripts/agent-tools.mjs`, replace the `part_render` definition line with:

```js
 ['part_render','Render mating_face, oblique and geometry_only close-ups of interfaces in the current model.glb into review/closeups/, and whole-part beauty and geometry_only views into review/views/; lists every capture in review/renders.json',{job,interfaces:strings('Interface IDs; default every interface, or none when views are given'),views:strings('Whole-part views: front|side|rear_io (motherboard) or front|side')},['job']],
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `46 generator and build tests passed; all parts, components and sources are synthetic.`

- [ ] **Step 3: Write the failing part_review tests**

Insert these helpers and tests in `check-build.mjs`, immediately before the final `console.log` line:

```js
// knowledge.json for the SYNTHETIC board, written before the review the way an agent would.
const writeKnowledge = async job => {
  const asset = JSON.parse(await readFile(path.join(job, 'asset.json'), 'utf8'));
  await writeFile(path.join(job, 'knowledge.json'), JSON.stringify({assetId: asset.assetId, facts: [{id: 'jhdr1-pins', subject: 'JHDR1', predicate: 'pin_count', value: 10, status: 'verified', sourceIds: ['manual'], conditions: ['SYNTHETIC test only']}]}, null, 2) + '\n');
  return asset;
};
const partReview = (job, input) => executeTool('part_review', {job, status: 'pass', reason: 'SYNTHETIC ' + input.feature + ' compared with the photo', reviewer: 'synthetic-reviewer', session: 'synthetic-session-4', ...input}, {roots: released});

await test('part_review records stamped verdicts on current renders, and the review and appearance gates pass on them alone', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  const ids = ['JHDR1', 'FAN1', 'MH1', 'MH2'];
  await assert.rejects(partReview(job, {target: 'instance', feature: 'type', interfaceIds: ids, referenceSourceIds: ['front']}), /knowledge\.json is missing; run part_build and write knowledge\.json before the review/);
  await writeKnowledge(job);
  await assert.rejects(partReview(job, {target: 'instance', feature: 'type', interfaceIds: ids, referenceSourceIds: ['front']}), /Render review\/closeups\/JHDR1-mating_face\.png is not a part_render capture of the current model\.glb; run part_render/);
  await executeTool('part_render', {job}, {roots: released});
  for (const feature of ['type', 'position', 'orientation']) await partReview(job, {target: 'instance', feature, interfaceIds: ids, referenceSourceIds: ['front']});
  let report = await verify(job);
  assert.equal(gateOf(report, 'review').status, 'pass', gateOf(report, 'review').issues.join('; '));
  assert.match(gateOf(report, 'appearance').issues.join('; '), /Appearance review missing or stale/);
  await assert.rejects(partReview(job, {target: 'appearance', feature: 'silhouette', referenceSourceIds: ['front', 'side', 'rear']}), /Render review\/views\/front-beauty\.png is not a part_render capture/);
  await executeTool('part_render', {job, views: ['front', 'side', 'rear_io']}, {roots: released});
  await assert.rejects(partReview(job, {target: 'appearance', feature: 'silhouette', referenceSourceIds: ['front', 'side']}), /Cite a manufacturer_photo receipt with view rear_io for the rear_io comparison/);
  for (const feature of ['silhouette', 'componentPlacement', 'surfaceDetail', 'materials', 'referenceLikeness']) await partReview(job, {target: 'appearance', feature, referenceSourceIds: ['front', 'side', 'rear']});
  await assert.rejects(partReview(job, {target: 'detail', feature: 'markings', referenceSourceIds: ['front'], implementedBy: 'synthetic-missing'}), /implementedBy must name a node or material in model\.glb; synthetic-missing is neither/);
  let last;
  for (const feature of ['markings', 'surfacePattern', 'smallComponents', 'materialFinish']) last = await partReview(job, {target: 'detail', feature, referenceSourceIds: ['front'], implementedBy: 'body'});
  assert.deepEqual(last.pending, {instances: [], appearance: [], details: [], views: []});
  report = await verify(job);
  for (const id of ['review', 'appearance']) assert.equal(gateOf(report, id).status, 'pass', gateOf(report, id).issues.join('; '));
  const saved = JSON.parse(await readFile(path.join(job, 'review.json'), 'utf8'));
  assert.deepEqual(saved.sockets.find(s => s.interfaceId === 'FAN1').features.type[0].reviewer, {type: 'agent', id: 'synthetic-reviewer', session: 'synthetic-session-4'});
  assert.deepEqual(saved.appearance.comparisons.map(c => c.view + '/' + c.mode + ':' + c.referenceSourceId), ['front/beauty:front', 'front/geometry_only:front', 'side/beauty:side', 'side/geometry_only:side', 'rear_io/beauty:rear', 'rear_io/geometry_only:rear']);
  // A failing detail verdict withdraws the claim, so the appearance gate fails again.
  await partReview(job, {target: 'detail', feature: 'markings', status: 'fail', referenceSourceIds: ['front'], implementedBy: 'body'});
  assert.match(gateOf(await verify(job), 'appearance').issues.join('; '), /Detail missing source or implemented node\/material: markings/);
});

await test('part_review starts a new review when the model changes, and refuses what it cannot record', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  await writeKnowledge(job);
  await executeTool('part_render', {job, interfaces: ['FAN1']}, {roots: released});
  const fan = extra => partReview(job, {target: 'instance', feature: 'type', interfaceIds: ['FAN1'], referenceSourceIds: ['front'], ...extra});
  const first = await fan();
  assert.equal(first.replacedStaleReview, false);
  assert.equal(first.pending.instances.length, 11);
  await assert.rejects(fan({feature: 'pinCount'}), /An instance feature is one of type, position, orientation/);
  await assert.rejects(fan({interfaceIds: ['FAN9']}), /Unknown interface ID: FAN9/);
  await assert.rejects(fan({referenceSourceIds: ['synthetic-missing']}), /Cite the source receipts the renders were compared with; unknown: synthetic-missing/);
  await assert.rejects(fan({interfaceIds: ['FAN1', 'JHDR1'], renderFiles: ['review/closeups/FAN1-oblique.png']}), /renderFiles applies to one interface/);
  await assert.rejects(fan({status: 'not_applicable'}), /status must be pass or fail/);
  await assert.rejects(fan({target: 'skins'}), /target must be one of instance, appearance, detail/);
  await assert.rejects(executeTool('part_review', {job, target: 'instance', feature: 'type', status: 'pass', reason: 'x', reviewer: 'r', referenceSourceIds: ['front']}, {roots: released}), /Missing required argument: session/);
  await writeFile(path.join(job, 'review', 'closeups', 'FAN1-oblique.png'), syntheticPng(8, 8, 'SYNTHETIC changed render'));
  await assert.rejects(fan(), /Render review\/closeups\/FAN1-oblique\.png changed after part_render; run part_render/);
  // A rebuilt model makes the old review stale: the next verdict starts a new one.
  const part = syntheticPart();
  part.instances[1].placement.positionMm = [61, 0, 20];
  await writeFile(path.join(job, 'part.json'), JSON.stringify(part, null, 2) + '\n');
  await runBuild(job, 'SYNTHETIC moved FAN1');
  await executeTool('part_render', {job, interfaces: ['FAN1']}, {roots: released});
  const second = await fan({feature: 'position'});
  assert.equal(second.replacedStaleReview, true);
  const saved = JSON.parse(await readFile(path.join(job, 'review.json'), 'utf8'));
  assert.deepEqual(saved.sockets.map(s => s.interfaceId + ':' + Object.keys(s.features).join(',')), ['FAN1:position']);
});
```

In `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`, change `assert.equal(toolDefinitions.length,24);` to `assert.equal(toolDefinitions.length,25);` and `'list').out).tools.length,24)` to `'list').out).tools.length,25)`.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 46 `PASS` lines, then `AssertionError [ERR_ASSERTION]: The input did not match the regular expression /knowledge\.json is missing; run part_build and write knowledge\.json before the review/. Input: 'Error: Unknown tool: part_review'`; exit code 1.

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: no `PASS` lines; `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` `24 !== 25`; exit code 1.

- [ ] **Step 4: Write job-review.mjs and the part_review tool**

Create `skills/pc-part-reconstruction/scripts/job-review.mjs`:

```js
// part_review: stamped verdicts in a tiered job's review.json, so job verdicts are never hand-written.
// - target 'instance': a type, position or orientation verdict for one or more interfaces, on their part_render
//   close-ups and the source receipts they were compared with.
// - target 'appearance': one whole-part appearance feature, on the part_render views and one photo per view.
// - target 'detail': where the model carries one appearance detail, a GLB node or material, and the photo showing it.
// A review records the model, contract, inventory and knowledge hashes it was made against. A verdict for files
// that have changed since starts a new review: no verdict carries over to inputs it did not judge.
// A separate reviewer agent records verdicts, never the agent that wrote part.json.
import {readFile} from 'node:fs/promises';
import {confined, hash, json, save} from './job-files.mjs';
import {readGlb} from './glb-reader.mjs';
import {effectiveVerdict} from './library.mjs';
import {INSTANCE_REVIEW_FEATURES} from './tiered-gates.mjs';
import {currentRenders, wholePartViews} from './build-job.mjs';

export const APPEARANCE_FEATURES = ['silhouette', 'componentPlacement', 'surfaceDetail', 'materials', 'referenceLikeness'];
export const DETAIL_KINDS = ['markings', 'surfacePattern', 'smallComponents', 'materialFinish'];
export const REVIEW_TARGETS = ['instance', 'appearance', 'detail'];
const CLOSEUP_MODES = ['mating_face', 'oblique', 'geometry_only'];
const VIEW_MODES = ['beauty', 'geometry_only'];

async function bytesOf(root, file, missing) {
  try {
    return await readFile(await confined(root, file));
  } catch {
    throw Error(missing);
  }
}

// The four hashes a review is bound to. Every file must exist: build first and write knowledge.json.
async function reviewedHashes(root, state) {
  const need = 'run part_build and write ' + state.files.knowledge + ' before the review';
  const model = JSON.parse((await bytesOf(root, state.files.model, state.files.model + ' is missing; ' + need)).toString('utf8'));
  const glb = await bytesOf(root, model.glb, model.glb + ' is missing; ' + need);
  const sha = async key => hash(await bytesOf(root, state.files[key], state.files[key] + ' is missing; ' + need));
  return {glb, hashes: {modelSha256: hash(glb), assetSha256: await sha('asset'), inventorySha256: await sha('inventory'), knowledgeSha256: await sha('knowledge')}};
}

// A cited render must be a part_render capture of the current model whose bytes are unchanged.
async function currentCapture(root, renders, file) {
  const capture = renders.get(file);
  if (!capture) throw Error('Render ' + file + ' is not a part_render capture of the current model.glb; run part_render');
  if (hash(await bytesOf(root, file, 'Render ' + file + ' is missing; run part_render')) !== capture.renderSha256) throw Error('Render ' + file + ' changed after part_render; run part_render');
  return capture;
}

const union = (a, b) => [...new Set([...(a ?? []), ...b])].sort();

function pending(review, asset, kind) {
  const instances = [];
  for (const i of asset.interfaces) {
    const socket = review.sockets.find(s => s.interfaceId === i.id);
    for (const feature of INSTANCE_REVIEW_FEATURES) if (effectiveVerdict(socket?.features?.[feature])?.status !== 'pass') instances.push(i.id + '/' + feature);
  }
  const appearance = review.appearance;
  return {
    instances,
    appearance: APPEARANCE_FEATURES.filter(f => appearance?.features?.[f]?.status !== 'pass'),
    details: DETAIL_KINDS.filter(k => !(appearance?.details ?? []).some(d => d.kind === k)),
    views: wholePartViews(kind).flatMap(view => VIEW_MODES.map(mode => view + '/' + mode)).filter(v => !(appearance?.comparisons ?? []).some(c => c.view + '/' + c.mode === v))
  };
}

export async function recordPartVerdict(root, input) {
  const state = await json(await confined(root, 'workflow.json'));
  if (state.target !== 'tiered') throw Error('part_review runs only for target tiered');
  if (!REVIEW_TARGETS.includes(input.target)) throw Error('target must be one of ' + REVIEW_TARGETS.join(', '));
  if (!['pass', 'fail'].includes(input.status)) throw Error('status must be pass or fail');
  const {glb, hashes} = await reviewedHashes(root, state);
  const receipts = new Map((state.sources ?? []).map(s => [s.id, s]));
  const cited = input.referenceSourceIds ?? [];
  const unknown = cited.filter(id => !receipts.has(id));
  if (!cited.length || unknown.length) throw Error('Cite the source receipts the renders were compared with; unknown: ' + (unknown.join(', ') || 'none given'));
  const renders = await currentRenders(root, hashes.modelSha256);
  const verdict = {status: input.status, reason: input.reason, reviewer: {type: 'agent', id: input.reviewer, session: input.session}, recordedAt: new Date().toISOString()};

  const file = await confined(root, state.files.review, false);
  let review = null;
  try {
    review = await json(file);
  } catch (e) {
    if (e.code !== 'ENOENT') throw Error(state.files.review + ' is unreadable: ' + e.message);
  }
  const current = review !== null && Object.entries(hashes).every(([key, value]) => review[key] === value) && Array.isArray(review.sockets);
  const next = current ? review : {...hashes, renderSha256: {}, sockets: [], appearance: null};
  next.renderSha256 = next.renderSha256 ?? {};
  const asset = await json(await confined(root, state.files.asset));

  if (input.target === 'instance') {
    if (!INSTANCE_REVIEW_FEATURES.includes(input.feature)) throw Error('An instance feature is one of ' + INSTANCE_REVIEW_FEATURES.join(', '));
    const ids = input.interfaceIds ?? [];
    if (!ids.length) throw Error('interfaceIds must name the interfaces judged');
    for (const id of ids) if (!asset.interfaces.some(i => i.id === id)) throw Error('Unknown interface ID: ' + id);
    if (input.renderFiles && ids.length !== 1) throw Error('renderFiles applies to one interface; leave it out to cite each interface\'s close-ups');
    for (const id of ids) {
      const files = input.renderFiles ?? CLOSEUP_MODES.map(mode => 'review/closeups/' + id + '-' + mode + '.png');
      for (const f of files) next.renderSha256[f] = (await currentCapture(root, renders, f)).renderSha256;
      let socket = next.sockets.find(s => s.interfaceId === id);
      if (!socket) next.sockets.push((socket = {interfaceId: id, features: {}, renderFiles: [], referenceSourceIds: []}));
      const previous = socket.features[input.feature];
      socket.features[input.feature] = [...(Array.isArray(previous) ? previous : previous ? [previous] : []), verdict];
      socket.renderFiles = union(socket.renderFiles, files);
      socket.referenceSourceIds = union(socket.referenceSourceIds, cited);
    }
  } else {
    const fresh = next.appearance?.modelSha256 === hashes.modelSha256;
    const appearance = (next.appearance = fresh ? next.appearance : {modelSha256: hashes.modelSha256, features: {}, verdicts: {}, comparisons: [], details: []});
    if (input.target === 'appearance') {
      if (!APPEARANCE_FEATURES.includes(input.feature)) throw Error('An appearance feature is one of ' + APPEARANCE_FEATURES.join(', '));
      const comparisons = [];
      for (const view of wholePartViews(state.part.kind)) {
        const photo = cited.find(id => receipts.get(id).kind === 'manufacturer_photo' && receipts.get(id).view === view);
        if (!photo) throw Error('Cite a manufacturer_photo receipt with view ' + view + ' for the ' + view + ' comparison');
        for (const mode of VIEW_MODES) {
          const capture = await currentCapture(root, renders, 'review/views/' + view + '-' + mode + '.png');
          comparisons.push({...capture, referenceSourceId: photo});
        }
      }
      appearance.comparisons = comparisons;
      appearance.verdicts[input.feature] = [...(appearance.verdicts[input.feature] ?? []), verdict];
      appearance.features[input.feature] = effectiveVerdict(appearance.verdicts[input.feature]);
    } else {
      if (!DETAIL_KINDS.includes(input.feature)) throw Error('A detail kind is one of ' + DETAIL_KINDS.join(', '));
      const {gltf} = readGlb(glb);
      const name = input.implementedBy;
      const where = (gltf.nodes ?? []).some(n => n.name === name) ? {nodeName: name} : (gltf.materials ?? []).some(m => m.name === name) ? {materialName: name} : null;
      if (!where) throw Error('implementedBy must name a node or material in model.glb; ' + (name ?? 'none given') + ' is neither');
      appearance.verdicts[input.feature] = [...(appearance.verdicts[input.feature] ?? []), {...verdict, ...where, referenceSourceId: cited[0]}];
      // Only a passing detail counts as implemented; a failing one removes the claim.
      appearance.details = appearance.details.filter(d => d.kind !== input.feature);
      const effective = effectiveVerdict(appearance.verdicts[input.feature]);
      if (effective.status === 'pass') appearance.details.push({kind: input.feature, referenceSourceId: effective.referenceSourceId, ...(effective.nodeName ? {nodeName: effective.nodeName} : {materialName: effective.materialName}), reason: effective.reason, reviewer: effective.reviewer});
    }
  }
  await save(file, next);
  return {target: input.target, feature: input.feature, verdict, replacedStaleReview: review !== null && !current, pending: pending(next, asset, state.part.kind)};
}
```

In `agent-tools.mjs`, add `import {recordPartVerdict} from './job-review.mjs';` directly after the `./sources.mjs` import. Insert this definition directly before the ` ['budget_extend',` definition line:

```js
 ['part_review','Record one stamped agent verdict in a tiered job\'s review.json: an instance feature for one or more interfaces, a whole-part appearance feature, or an appearance detail; called by a separate reviewer agent, never the author of part.json',{job,target:str('instance|appearance|detail'),feature:str('instance: type|position|orientation; appearance: silhouette|componentPlacement|surfaceDetail|materials|referenceLikeness; detail: markings|surfacePattern|smallComponents|materialFinish'),status:str('pass|fail'),reason:str('What the reviewer compared and what it saw'),reviewer:str('Reviewer agent ID'),session:str('Review session ID'),referenceSourceIds:strings('Source receipt IDs the renders were compared with; appearance needs one photo receipt per whole-part view'),interfaceIds:strings('instance: the interfaces judged'),renderFiles:strings('instance, one interface: the close-ups cited; default its three part_render close-ups'),implementedBy:str('detail: the model.glb node or material that carries the detail')},['job','target','feature','status','reason','reviewer','session','referenceSourceIds']],
```

In `executeTool`, directly before the line ` if(name==='budget_extend')return extendBudget(root,args);`, insert:

```js
 if(name==='part_review')return recordPartVerdict(root,args);
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `48 generator and build tests passed; all parts, components and sources are synthetic.`

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `68 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.`

- [ ] **Step 5: Write the failing acceptance_record test**

In `check-agent-tools.mjs`, change both tool counts from 25 to 26. Insert this test immediately before the final `console.log(passed+' agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.');` line:

```js
await test('acceptance_record keeps a script report by hash as a verification entry, and refuses a report without a status', async ({job}) => {
  await writeFile(path.join(job, 'check.mjs'), '// SYNTHETIC acceptance script for software tests\n');
  await writeFile(path.join(job, 'acceptance.json'), JSON.stringify({status: 'pass', summary: 'SYNTHETIC 4 of 4 contacts within 0.05 mm'}));
  const entry = await executeTool('acceptance_record', {job, id: 'synthetic-regression', scriptFile: 'check.mjs', reportFile: 'acceptance.json', sourceIds: ['cad']});
  assert.equal(entry.type, 'verification');
  assert.deepEqual(entry.payload.acceptance, {id: 'synthetic-regression', status: 'pass', summary: 'SYNTHETIC 4 of 4 contacts within 0.05 mm', script: 'check.mjs', report: 'acceptance.json'});
  assert.deepEqual(entry.payload.evidence.artifacts.map(a => a.file), ['check.mjs', 'acceptance.json']);
  assert.equal(entry.payload.evidence.artifacts[1].sha256, hash(await readFile(path.join(job, 'acceptance.json'))));
  assert.equal((await readLedger(job)).at(-1).entryHash, entry.entryHash);
  // An acceptance entry is evidence, not a release: part_release still verifies afresh, and succeeds.
  assert.equal((await executeTool('part_release', {job})).released, true);
  await writeFile(path.join(job, 'acceptance.json'), JSON.stringify({summary: 'SYNTHETIC report without a status'}));
  await assert.rejects(executeTool('acceptance_record', {job, id: 'synthetic-regression-2', scriptFile: 'check.mjs', reportFile: 'acceptance.json', sourceIds: ['cad']}), /The acceptance report needs status pass or fail and a summary/);
  await assert.rejects(executeTool('acceptance_record', {job, id: 'Synthetic Regression', scriptFile: 'check.mjs', reportFile: 'acceptance.json', sourceIds: ['cad']}), /Acceptance id must be lowercase letters, digits and hyphens/);
  await assert.rejects(executeTool('acceptance_record', {job, id: 'synthetic-regression-3', scriptFile: 'check.mjs', reportFile: 'missing.json', sourceIds: ['cad']}), /Acceptance report missing\.json is missing or not JSON/);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: no `PASS` lines; `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` `25 !== 26`; exit code 1.

- [ ] **Step 6: Record acceptance reports in the ledger**

In `skills/pc-part-reconstruction/scripts/evidence-ledger.mjs`, insert directly before the line `export async function extendBudget(root,input){`:

```js
// acceptance_record: the result of a job-specific acceptance script, such as a regression check against an earlier
// model. The script writes a JSON report with status pass|fail and a summary; the ledger keeps the report, the
// script and the cited sources by hash, in a verification entry with an acceptance payload. Anyone can re-run the
// script against the same inputs and compare. It never changes a gate: release still needs part_verify.
export async function recordAcceptance(root, state, input) {
  if (typeof input.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(input.id)) throw Error('Acceptance id must be lowercase letters, digits and hyphens');
  let report;
  try {
    report = await json(await confined(root, input.reportFile));
  } catch (e) {
    throw Error('Acceptance report ' + input.reportFile + ' is missing or not JSON: ' + e.message);
  }
  if (!['pass', 'fail'].includes(report?.status) || typeof report.summary !== 'string' || !report.summary.trim()) throw Error('The acceptance report needs status pass or fail and a summary');
  const evidence = await evidenceFiles(root, state, input.sourceIds, [input.scriptFile, input.reportFile], true);
  const binding = await snapshot(root, state);
  return appendLocked(root, (entries, current) => ({
    type: 'verification',
    data: {
      acceptance: {id: input.id, status: report.status, summary: report.summary, script: input.scriptFile, report: input.reportFile},
      evidence, binding, maxModelRevisions: current.maxModelRevisions, revisionCount: (current.revisions ?? []).length,
      note: 'A job-specific acceptance script; software checks only, no physical certification'
    }
  }));
}
```

In `agent-tools.mjs`:
- Add `recordAcceptance` to the `./evidence-ledger.mjs` import, directly after `recordVerification,`.
- Insert this definition directly before the ` ['budget_extend',` definition line:

```js
 ['acceptance_record','Record a job-specific acceptance script\'s JSON report (status pass|fail, summary) with the script and cited sources by hash, as a verification entry in the evidence ledger',{job,id:str('Acceptance ID, such as regression-e48523c'),scriptFile:str('Job-relative script that produced the report'),reportFile:str('Job-relative JSON report'),sourceIds:strings('Source receipt IDs the script compared against')},['job','id','scriptFile','reportFile','sourceIds']],
```

- In `executeTool`, directly before the line ` if(name==='budget_extend')return extendBudget(root,args);`, insert:

```js
 if(name==='acceptance_record')return recordAcceptance(root,state,args);
```

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `69 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.`

- [ ] **Step 7: Run every check**

Run the nine checks from Global Constraints.
Expected: 69 (agent tools), 27, 24, 36, 40, 18, 16, 48 (build), 10, which is 288 in all.

The import-graph test still passes. `job-review.mjs` reaches `glb-reader`, `library`, `tiered-gates` and `build-job`, and none of them loads three.js.

- [ ] **Step 8: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/job-review.mjs skills/pc-part-reconstruction/scripts/render.mjs skills/pc-part-reconstruction/scripts/build-job.mjs skills/pc-part-reconstruction/scripts/evidence-ledger.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/check-build.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
git commit -m "feat: part_render whole-part views, part_review verdicts on indexed renders, acceptance_record"
```

### Task 8: Import the real library sources

The library gets its first real sources. These are the bytes that e48523c downloaded or wrote, imported into the store with `library_source_import` under permanent `lib:` IDs. The components in Tasks 9–14 cite them, and Task 21 adds the ATX specification. This task changes no code, so it has no RED step. Each step names the exact call and its expected result.

Two of the sources are e48523c's own files:
- every real component dimension comes from `model/build.js` through the registration scale
- the part sizes, rows, columns and missing positions come from `model/registration.json`

Importing them records that provenance (Global Constraints, "Do not invent dimensions"). It also satisfies spec §4 gate 5: every component `source` resolves to a hashed library entry. `references/manual.txt` is not imported, because it is only text extracted from `manual.pdf`.

All nine sources are `restricted`:
- The ASUS manual, its layout page and the three product photos are manufacturer content (decision 7).
- The Molex drawing says "THIS DRAWING CONTAINS INFORMATION THAT IS PROPRIETARY TO MOLEX ELECTRONIC TECHNOLOGIES, LLC AND SHOULD NOT BE USED WITHOUT WRITTEN PERMISSION".
- The AMD file is a saved copy of a press-release web page.
- The two e48523c files state no license, so they count as restricted. They are also derived from the restricted photos.

**Files:**
- Create, through `library_source_import` only:
  - `library/sources/index.json`
  - nine objects under `store/sha256/`
- Configure: the local git LFS filters, through `git lfs install --local --skip-repo`.
- Scratch, outside the repository: `/tmp/asus-e48523c-sources/` and `/tmp/asus-library-requests.json`, both removed in Step 8.

**Interfaces:**
- Consumes:
  - `library_source_import` (Task 3)
  - `librarySources` from `library.mjs`
  - nine e48523c files: seven under `references/`, plus `model/build.js` and `model/registration.json`
- Produces these library sources, which Tasks 9–22 cite:

| ID | e48523c file | Kind | Bytes | Cited for |
|---|---|---|---|---|
| `lib:asus-e25799-manual` | `references/manual.pdf` | `manufacturer_manual` | 2,522,889 | identity, header pinouts and page locators |
| `lib:asus-e25799-layout` | `references/layout.png` | `manufacturer_manual` | 106,975 | the page 15 layout diagram |
| `lib:asus-b650e-max-gaming-wifi-w-front` | `references/front.png` | `manufacturer_photo` | 3,920,684 | top-view shapes and placements |
| `lib:asus-b650e-max-gaming-wifi-w-rear` | `references/rear.png` | `manufacturer_photo` | 1,337,023 | rear I/O shapes |
| `lib:asus-b650e-max-gaming-wifi-w-side` | `references/side.png` | `manufacturer_photo` | 3,379,130 | heights seen in the oblique view |
| `lib:molex-sd-47053-001` | `references/fan-candidate.pdf` | `manufacturer_drawing` | 146,564 | the fan-header candidate, not the installed part |
| `lib:amd-computex-2022-am5` | `references/am5-family.bin` | `press_release` | 53,411 | the AM5 1718-pin LGA count |
| `lib:e48523c-asus-build-js` | `model/build.js` | `reconstruction` | 15,418 | every ported component dimension |
| `lib:e48523c-asus-registration` | `model/registration.json` | `reconstruction` | 77,258 | part sizes, rows, columns and missing positions |

- [ ] **Step 1: Set up the git LFS filters for this clone**

Run: `git lfs install --local --skip-repo`
Expected: `Git LFS initialized.`

Run: `git config --local --get filter.lfs.process`
Expected: `git-lfs filter-process`

Run: `git check-attr filter store/sha256/00/example`
Expected: `store/sha256/00/example: filter: lfs`

Plain `git lfs install --local` fails here with `Hook already exists: pre-push`. The global `core.hooksPath` points at a shared hooks directory, and that directory has its own `pre-push` hook. `--skip-repo` writes only the filter settings into `.git/config`. Leave that hook alone: never run `git lfs update --force`. This plan never pushes, so it does not need the LFS upload hook.

- [ ] **Step 2: Extract the nine files from e48523c into a new, empty directory**

e48523c downloaded most of these bytes from the web, so treat them as untrusted data. Nothing in this task runs or parses them; the tool only hashes and copies them.

```bash
mkdir /tmp/asus-e48523c-sources
O=e48523c:poc/ASUS_B650E_Max_Gaming_Wifi_W
for f in manual.pdf layout.png front.png rear.png side.png fan-candidate.pdf am5-family.bin; do git show "$O/references/$f" > "/tmp/asus-e48523c-sources/$f"; done
git show "$O/model/build.js" > /tmp/asus-e48523c-sources/build.js
git show "$O/model/registration.json" > /tmp/asus-e48523c-sources/registration.json
shasum -a 256 /tmp/asus-e48523c-sources/*
```

`mkdir` fails if the directory already exists. If an earlier attempt at this task left it behind, run `rm -r /tmp/asus-e48523c-sources` and start this step again.

Expected:
```
c1dc08ddd6f19868c96358367de1e8fd26b27a46df920f1daf96d49450a3e969  /tmp/asus-e48523c-sources/am5-family.bin
a203348e861dc72b04cf7c8d3a088ba79c45968d83ba781f1cfc095dfcc6d8fb  /tmp/asus-e48523c-sources/build.js
f4a7517e64a26386e591da55230674c8b43b3628e904d2de76c0fc235a0a9eda  /tmp/asus-e48523c-sources/fan-candidate.pdf
bd23a97a19d5f0e01634ed86b41045ee7a1d51f1a1112ac6170fa2406ad8620f  /tmp/asus-e48523c-sources/front.png
0a94b86aa91831b8ff3b7b138e62867981a14e3a19a5ff02de10ded67ea66e2d  /tmp/asus-e48523c-sources/layout.png
2bfc03aebbb9e259aa79748e19777f80830dc54574078bcef9ac08a94527446c  /tmp/asus-e48523c-sources/manual.pdf
cdf81fb7530ba2687143590a1577c26ad2a730c091a34df95a47b09071cf09de  /tmp/asus-e48523c-sources/rear.png
215d678e54f15e8868566433de76adc3438e7961d2f6a81c803b5f390855c011  /tmp/asus-e48523c-sources/registration.json
7bf278448cc7157aebc78043413ca313bc5434b005b26412df62cb9c03b50911  /tmp/asus-e48523c-sources/side.png
```

The six files that e48523c had receipts for (the manual, the three photos, the Molex drawing and the AMD page) hash exactly as those receipts in its `workflow.json` say.

- [ ] **Step 3: Write the import requests**

Create `/tmp/asus-library-requests.json` with the Write tool:

```json
[
  {
    "id": "asus-e25799-manual",
    "kind": "manufacturer_manual",
    "title": "ASUS B650E MAX GAMING WIFI W user guide, English edition E25799",
    "locator": "E25799 web PDF, 53 pages; PDF page numbers equal the printed page numbers. 1.2 Motherboard layout p. 15; 1.2.1 Layout contents and header pinouts pp. 16-24; 1.2.2 Rear I/O connection p. 25; 1.3 CPU installation p. 27; 1.5 M.2 module installation p. 30",
    "license": "restricted",
    "path": "/tmp/asus-e48523c-sources/manual.pdf",
    "sha256": "2bfc03aebbb9e259aa79748e19777f80830dc54574078bcef9ac08a94527446c",
    "url": "https://dlcdnets.asus.com/pub/ASUS/mb/SocketAM5/B650E_MAX_GAMING_WIFI_W/E25799_B650E_MAX_GAMING_WIFI_W_EM_WEB.pdf"
  },
  {
    "id": "asus-e25799-layout",
    "kind": "manufacturer_manual",
    "title": "ASUS E25799 page 15, 1.2 Motherboard layout, rendered as an image",
    "locator": "The whole PDF page 15 of E25799 rendered at 1072 x 1608 px (e48523c references/layout.png)",
    "license": "restricted",
    "path": "/tmp/asus-e48523c-sources/layout.png",
    "sha256": "0a94b86aa91831b8ff3b7b138e62867981a14e3a19a5ff02de10ded67ea66e2d",
    "url": "https://dlcdnets.asus.com/pub/ASUS/mb/SocketAM5/B650E_MAX_GAMING_WIFI_W/E25799_B650E_MAX_GAMING_WIFI_W_EM_WEB.pdf"
  },
  {
    "id": "asus-b650e-max-gaming-wifi-w-front",
    "kind": "manufacturer_photo",
    "title": "ASUS B650E MAX GAMING WIFI W product image, component side",
    "locator": "ASUS white SKU gallery, component-side orthogonal product image, 2000 x 2000 px PNG",
    "license": "restricted",
    "path": "/tmp/asus-e48523c-sources/front.png",
    "sha256": "bd23a97a19d5f0e01634ed86b41045ee7a1d51f1a1112ac6170fa2406ad8620f",
    "url": "https://dlcdnwebimgs.asus.com/gain/1fccdd14-f858-44fd-86f4-afbf736f4533/w2000"
  },
  {
    "id": "asus-b650e-max-gaming-wifi-w-rear",
    "kind": "manufacturer_photo",
    "title": "ASUS B650E MAX GAMING WIFI W product image, rear I/O face",
    "locator": "ASUS white SKU gallery, rear IO face, 2000 x 2000 px PNG",
    "license": "restricted",
    "path": "/tmp/asus-e48523c-sources/rear.png",
    "sha256": "cdf81fb7530ba2687143590a1577c26ad2a730c091a34df95a47b09071cf09de",
    "url": "https://dlcdnwebimgs.asus.com/gain/91b22242-5257-4dfa-b48b-ac0af7df62df/w2000"
  },
  {
    "id": "asus-b650e-max-gaming-wifi-w-side",
    "kind": "manufacturer_photo",
    "title": "ASUS B650E MAX GAMING WIFI W product image, oblique view",
    "locator": "ASUS white SKU gallery, oblique view, 2000 x 2000 px PNG",
    "license": "restricted",
    "path": "/tmp/asus-e48523c-sources/side.png",
    "sha256": "7bf278448cc7157aebc78043413ca313bc5434b005b26412df62cb9c03b50911",
    "url": "https://dlcdnwebimgs.asus.com/gain/ccc7e2a9-7a07-4d58-97de-0da01147802c/w2000"
  },
  {
    "id": "molex-sd-47053-001",
    "kind": "manufacturer_drawing",
    "title": "Molex SD-47053-001, 4 pin header housing with friction lock (47053-1000)",
    "locator": "Sales drawing SD-47053-001 revision C4, sheet 1 of 1, released 2019-07-11. A generic friction-lock candidate for the fan headers; ASUS does not name the installed supplier part",
    "license": "restricted",
    "path": "/tmp/asus-e48523c-sources/fan-candidate.pdf",
    "sha256": "f4a7517e64a26386e591da55230674c8b43b3628e904d2de76c0fc235a0a9eda",
    "url": "https://www.molex.com/content/dam/molex/molex-dot-com/products/automated/en-us/salesdrawingpdf/470/47053/470531000_sd.pdf"
  },
  {
    "id": "amd-computex-2022-am5",
    "kind": "press_release",
    "title": "AMD Showcases Industry-Leading Gaming, Commercial, and Mainstream PC Technologies at COMPUTEX 2022",
    "locator": "AMD press release of 23 May 2022, saved HTML page; Socket AM5 Platform paragraph: 1718-pin LGA design",
    "license": "restricted",
    "path": "/tmp/asus-e48523c-sources/am5-family.bin",
    "sha256": "c1dc08ddd6f19868c96358367de1e8fd26b27a46df920f1daf96d49450a3e969",
    "url": "https://ir.amd.com/news-events/press-releases/detail/1069/amdshowcases-industry-leading-gaming-commercial-and-mainstream-pc-technologies-at-computex-2022"
  },
  {
    "id": "e48523c-asus-build-js",
    "kind": "reconstruction",
    "title": "e48523c ASUS B650E MAX GAMING WIFI W reconstruction, model/build.js",
    "locator": "git e48523c:poc/ASUS_B650E_Max_Gaming_Wifi_W/model/build.js, the three.js builders in 900 px registration-grid units",
    "license": "restricted",
    "path": "/tmp/asus-e48523c-sources/build.js",
    "sha256": "a203348e861dc72b04cf7c8d3a088ba79c45968d83ba781f1cfc095dfcc6d8fb"
  },
  {
    "id": "e48523c-asus-registration",
    "kind": "reconstruction",
    "title": "e48523c ASUS B650E MAX GAMING WIFI W photo registration, model/registration.json",
    "locator": "git e48523c:poc/ASUS_B650E_Max_Gaming_Wifi_W/model/registration.json, part placements and sizes on the 900 px grid of front.png and rear.png",
    "license": "restricted",
    "path": "/tmp/asus-e48523c-sources/registration.json",
    "sha256": "215d678e54f15e8868566433de76adc3438e7961d2f6a81c803b5f390855c011"
  }
]
```

- [ ] **Step 4: Import the nine sources, one at a time**

Library imports take no lock, so run them in sequence, never in parallel:

```bash
for i in 0 1 2 3 4 5 6 7 8; do node -e "process.stdout.write(JSON.stringify(require('/tmp/asus-library-requests.json')[$i]))" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call library_source_import --input - | grep -E '"(ok|id|bytes)"'; done
```

Expected: nine groups of three lines. The groups follow the table order, with the table's IDs and byte counts. The first group is:
```
  "ok": true,
    "id": "lib:asus-e25799-manual",
    "bytes": 2522889,
```

If a call fails partway through, do not touch `library/sources/index.json`, because the sources already imported are permanent. Fix the cause, then run the loop again with only the remaining indexes in `for i in`.

- [ ] **Step 5: Check the imports**

A repeated import is refused:

Run: `node -e "process.stdout.write(JSON.stringify(require('/tmp/asus-library-requests.json')[0]))" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call library_source_import --input -`
Expected: `{"ok":false,"error":"Library source lib:asus-e25799-manual already exists; library sources are permanent; use a new ID for new content"}`; exit code 1.

Every source resolves to store bytes with its hash:

```bash
node --input-type=module -e "
import {readFile} from 'node:fs/promises';
import {librarySources} from './skills/pc-part-reconstruction/scripts/library.mjs';
import {resolveRoots} from './skills/pc-part-reconstruction/scripts/roots.mjs';
const index = JSON.parse(await readFile('library/sources/index.json', 'utf8'));
const {entries, issues} = await librarySources(resolveRoots(), index.sources.map(s => 'lib:' + s.id));
console.log(index.sources.length, entries.size, issues.length ? issues : 'no issues', [...new Set(index.sources.map(s => s.license))]);
"
```

Expected: `9 9 no issues [ 'restricted' ]`

The store objects are staged as LFS objects:

Run: `git add library/sources/index.json store`, then `git lfs status`
Expected: under `Objects to be committed:`, the line `library/sources/index.json (Git: …)` and nine lines of the form `store/sha256/<xx>/<sha256> (LFS: <7 hex>)`. No store object shows `(Git: …)`.

- [ ] **Step 6: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 40, 18, 16, 48, 10, which is 288 in all, as after Task 7. The checks use temporary roots and never read the repository's library.

- [ ] **Step 7: Commit**

```bash
git add library/sources/index.json store
git commit -m "feat: import the ASUS manual and photos, the Molex fan-header drawing, the AMD AM5 statement and the e48523c reconstruction as library sources"
git lfs ls-files
```

Expected: `git lfs ls-files` lists nine lines of the form `<10 hex> * store/sha256/<xx>/<sha256>`, starting with `0a94b86aa9 * store/sha256/0a/0a94b86aa91831b8ff3b7b138e62867981a14e3a19a5ff02de10ded67ea66e2d`.

- [ ] **Step 8: Remove the scratch files**

Run this as a command of its own. The hook blocks any shell command that names `library/sources/index.json` and also contains `rm`.

```bash
rm -r /tmp/asus-e48523c-sources /tmp/asus-library-requests.json
```

### Task 9: `pin-header`

The first real component: one parametric pin header for the 7 fan headers and the 15 other pin headers, which are 22 interfaces and 143 contacts. It is ported from `build.js` `fan()` and `header()`. This task also sets the conventions that Tasks 10–14 follow.

**Porting conventions (Tasks 9–14):**
- **Files:** each component is `library/components/<id>/1.0.0/component.json` and `mating.mjs`, with `status: "draft"` until its review in Task 19 or 20. `mating.mjs` imports only `../../../kernel/geometry.mjs` and `../../../kernel/profile.mjs`.
- **Units:**
  - Every number is the `build.js` number in registration pixels, or a `registration.json` size.
  - `build()` assembles the object in pixels and calls `bakeScale(object, PX)` once, with `PX = 305 / 803`.
  - `expected()` multiplies the same pixel numbers by `PX`.
  - A size that `registration.json` records per part, and that follows a rule, is written as that rule. For example, an open header is `cols × pitch` wide, and the rule reproduces every recorded value.
- **Contacts:**
  - Each contact is its own mesh `pin<n>`, with `userData {featureType: "contact", contactPosition: n}`.
  - `n` is the position `build.js` gave it in `tag()`. Task 18 compares e48523c contacts position by position, so the numbering must not change.
  - A contact turned about its own centre keeps its bounds centre, which is what the golden test measures.
- **Static pieces:** they are merged into one mesh per material with `bake()`. Named features that a reviewer looks for stay separate meshes, such as `friction-ramp` and `load-plate`.
- **Materials:** the `build.js` names and sRGB colours, through `hexMaterial`. Component meshes do not carry the photo (Deviation 5).
- **Layout:**
  - `expected()` uses the single-grid form only where rows run along +Z and columns along +X from pin 1.
  - Every other layout is segments (Task 2). The pin headers are one of them, because their rows run toward -Z.
  - The outline is the exact vertex bounds, worked out from the same pixel numbers.
- **Mating frame:** `TOP = [-√½, 0, 0, √½]` turns the frame's +Z to the board normal. Ports that face elsewhere say so.
- **Evidence:**
  - `shapeTier: "T1"` and no `dimensions`: no supplier drawing is cited (Deviation 4).
  - `sources` lists the Task 8 `lib:` IDs the port rests on. `provenance` says which builder it came from.
  - Pinouts are per instance, from the manual, in `part.json` (Task 16). Only the pin headers set `pinoutRequired`; the other connectors follow published connector standards that this plan does not cite.
- **Keying:** stated per parameter combination by `expected().keying`, or once in `component.json`. A connector with modelled contacts that states no keying is stated as "none". Task 15 makes the polarization of an unmodelled connector without keying unknown.

Because the check suite stays synthetic, each component is tested with the real tool. `component_release` on a draft is a dry run: it runs all five gates and writes nothing, because the schema gate refuses a draft. The **draft check** in Step 1 prints one line per component with the gate results and issues.

`pin-header` parameters:
- `style`: `fan` is the 4-pin fan header with its friction ramp; `open` and `shrouded` are the plain headers.
- `rows` and `cols`
- `pitchPx`: 6.68 or 5.25 registration pixels, which are 2.537 mm and 1.994 mm.
- `keyPosition`: the position without a pin, or 0 for none.
- `housing`: `ivory` for the `ADD_GEN2` headers, otherwise `graphite`.

The golden combinations are the 11 variants used on the board.

**Files:**
- Create, for each component, `component.json` and `mating.mjs` in:
  - `library/components/pin-header/1.0.0/`

**Interfaces:**
- Consumes: the Task 5 profile kernel, `library/kernel/geometry.mjs`, and the Task 8 library sources.
- Produces these draft components. Task 16 places them with these parameters:

| Component | Parameters | e48523c interfaces |
|---|---|---|
| `pin-header@1.0.0` | `{style: fan, rows: 1, cols: 4, pitchPx: 6.68, keyPosition: 0, housing: graphite}` | the 7 fan headers (`CPU_FAN`, `CPU_OPT`, `AIO_PUMP`, `CHA_FAN1`–`CHA_FAN4`) |
| `pin-header@1.0.0` | `style` open or shrouded; `rows`, `cols`, `pitchPx` and `keyPosition` from `registration.json` `rows`, `cols`, `pitch` and `missing` | the 15 other headers, with `housing: ivory` for `ADD_GEN2_1`–`ADD_GEN2_3` |

- [ ] **Step 1: Run the draft check to see that the components do not exist yet**

```bash
for c in pin-header@1.0.0; do echo "{\"component\":\"$c\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log(r.ok?r.result.component+' '+r.result.gates.map(g=>g.id+':'+g.status).join(' ')+' | '+r.result.issues.join(' | '):'error: '+r.error)})"; done
```

Expected, one line per component:
```
error: Unknown library component pin-header@1.0.0
```

- [ ] **Step 2: Write `pin-header`**

Create `library/components/pin-header/1.0.0/component.json`:

```json
{
  "id": "pin-header",
  "version": "1.0.0",
  "status": "draft",
  "family": "pin header",
  "matingRole": "board_header",
  "gender": "male_pin",
  "pinoutRequired": true,
  "params": {
    "style": {"enum": ["fan", "open", "shrouded"]},
    "rows": {"type": "integer", "min": 1, "max": 2},
    "cols": {"type": "integer", "min": 1, "max": 12},
    "pitchPx": {"enum": [6.68, 5.25]},
    "keyPosition": {"type": "integer", "min": 0, "max": 24},
    "housing": {"enum": ["graphite", "ivory"]}
  },
  "golden": {
    "params": [
      {"style": "fan", "rows": 1, "cols": 4, "pitchPx": 6.68, "keyPosition": 0, "housing": "graphite"},
      {"style": "open", "rows": 1, "cols": 4, "pitchPx": 6.68, "keyPosition": 3, "housing": "ivory"},
      {"style": "open", "rows": 1, "cols": 4, "pitchPx": 6.68, "keyPosition": 2, "housing": "graphite"},
      {"style": "open", "rows": 1, "cols": 2, "pitchPx": 6.68, "keyPosition": 0, "housing": "graphite"},
      {"style": "open", "rows": 2, "cols": 5, "pitchPx": 6.68, "keyPosition": 8, "housing": "graphite"},
      {"style": "open", "rows": 2, "cols": 5, "pitchPx": 6.68, "keyPosition": 10, "housing": "graphite"},
      {"style": "open", "rows": 2, "cols": 7, "pitchPx": 5.25, "keyPosition": 11, "housing": "graphite"},
      {"style": "open", "rows": 2, "cols": 7, "pitchPx": 5.25, "keyPosition": 14, "housing": "graphite"},
      {"style": "shrouded", "rows": 2, "cols": 5, "pitchPx": 6.68, "keyPosition": 9, "housing": "graphite"},
      {"style": "shrouded", "rows": 2, "cols": 5, "pitchPx": 6.68, "keyPosition": 10, "housing": "graphite"},
      {"style": "shrouded", "rows": 2, "cols": 10, "pitchPx": 5.25, "keyPosition": 20, "housing": "graphite"}
    ]
  },
  "keying": null,
  "frame": {"origin": "housing centre on the board top", "insertionAxis": [0, 1, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-front", "lib:asus-b650e-max-gaming-wifi-w-side", "lib:molex-sd-47053-001"],
  "provenance": "Ported from e48523c model/build.js fan() and header() in registration pixels, scaled by 305/803 mm per px. The fan style's ramp was refined against the Molex SD-47053-001 drawing, a generic candidate that ASUS does not name as the installed part. The golden combinations are the 11 header variants on the ASUS B650E MAX GAMING WIFI W."
}
```

Create `library/components/pin-header/1.0.0/mating.mjs`:

```js
// pin-header 1.0.0: the e48523c model/build.js fan() and header() builders, ported line for line. The numbers are
// registration pixels (lib:e48523c-asus-build-js and lib:e48523c-asus-registration); bakeScale turns them into
// millimetres at PX. Shape tier T1: the geometry follows the registered ASUS photos, not a supplier drawing.
// style 'fan' is the 4-pin fan header with its friction ramp; 'open' and 'shrouded' are the plain pin headers.
// Housing sizes follow registration.json: open w = cols * pitch and d = rows * pitch; shrouded adds 8 and 7.
import {THREE, group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial, roundedRect, squarePost} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const ivory = hexMaterial('Ivory nylon', '#eceae6');
const tin = hexMaterial('Contact tin', '#d4d1c6', 0.42, 0.31);
// build.js fan(): the guide group's basis. Its outline lies in the YZ plane and its extrusion runs along +X.
const RAMP_BASIS = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
const RAMP = [[-7.68, 6.5], [-7.68, 19.74], [-4.9, 19.74], [-2.52, 17.45], [-2.52, 16.4], [-5.45, 11.1], [-5.45, 6.5]];

// Every number in px. Positions are numbered column by column (build.js n = j * rows + k + 1), and rows run
// toward -Z from pin 1.
function shape({style, rows, cols, pitchPx, keyPosition}) {
  if (style === 'fan' && (rows !== 1 || cols !== 4 || pitchPx !== 6.68 || keyPosition !== 0)) throw Error('style fan is the 1 x 4 header at pitchPx 6.68 with keyPosition 0');
  if (keyPosition > rows * cols) throw Error('keyPosition ' + keyPosition + ' is outside the ' + rows + ' x ' + cols + ' grid');
  if (style === 'fan') return {pitch: 6.68, x0: -1.5 * 6.68, z0: 0.98, bottom: -8.9, top: 26.3, post: 1.71, outline: {min: [-13.42, -8.9, -7.68], max: [13.42, 26.3, 7.68]}};
  const shrouded = style === 'shrouded';
  const w = cols * pitchPx + (shrouded ? 8 : 0), d = rows * pitchPx + (shrouded ? 7 : 0), h = shrouded ? 18 : 17;
  return {pitch: pitchPx, w, d, x0: (-(cols - 1) / 2) * pitchPx, z0: ((rows - 1) / 2) * pitchPx, bottom: 3.9, top: h, post: shrouded ? 1.35 : 1.55, outline: {min: [-w / 2, 0, -d / 2], max: [w / 2, h, d / 2]}};
}

const keyingOf = ({style, keyPosition}) => {
  if (style === 'fan') return 'friction ramp behind positions 1 to 3';
  if (style === 'shrouded') return 'shroud notch' + (keyPosition ? ', no pin at position ' + keyPosition : '');
  return keyPosition ? 'no pin at position ' + keyPosition : null;
};

export function expected(params) {
  const s = shape(params), {rows, cols, keyPosition} = params;
  const pin1Mm = [s.x0 * PX, ((s.bottom + s.top) / 2) * PX, s.z0 * PX];
  const segment = {firstPosition: 1, rows, cols, numbering: 'column_major', pin1Mm, colStepMm: [s.pitch * PX, 0, 0], rowStepMm: [0, 0, -s.pitch * PX]};
  const positions = [];
  for (let n = 1; n <= rows * cols; n++) {
    if (n === keyPosition) continue;
    const row = (n - 1) % rows, col = Math.floor((n - 1) / rows);
    positions.push({position: n, mm: [pin1Mm[0] + col * s.pitch * PX, pin1Mm[1], pin1Mm[2] - row * s.pitch * PX]});
  }
  return {
    positions, populated: positions.length, missing: keyPosition ? [keyPosition] : [], segments: [segment], keying: keyingOf(params),
    outlineMm: {min: s.outline.min.map(v => v * PX), max: s.outline.max.map(v => v * PX)}
  };
}

export function build(params) {
  const s = shape(params), {style, rows, cols, keyPosition} = params;
  const housing = params.housing === 'ivory' ? ivory : graphite;
  const parts = [], features = [];
  if (style === 'fan') {
    parts.push([extrude(roundedRect(0, 0, 26.84, 15.36, 0.65), [], 0, 6.58), housing]);
    // The asymmetric guide runs behind the first three positions; its end ribs guide a 3-pin plug.
    features.push(mesh('friction-ramp', extrude(RAMP, [], -9.9, 13.55).applyMatrix4(RAMP_BASIS), housing));
  } else {
    parts.push([extrude(roundedRect(0, 0, s.w, s.d, 1), [], 0, 4), housing]);
    if (style === 'shrouded') {
      const t = 1.8;
      parts.push([block(0, 10, -s.d / 2 + t / 2, s.w, 13, t), housing]);
      for (const x of [-1, 1]) {
        parts.push([block((x * (s.w - t)) / 2, 10, 0, t, 13, s.d), housing]);
        parts.push([block(x * (s.w / 4 + 2.8), 10, (s.d - t) / 2, s.w / 2 - 5.6, 13, t), housing]);
      }
    }
  }
  const pins = [];
  for (let j = 0; j < cols; j++) {
    for (let k = 0; k < rows; k++) {
      const n = j * rows + k + 1;
      if (n === keyPosition) continue;
      pins.push(mesh('pin' + n, squarePost(s.x0 + j * s.pitch, s.z0 - k * s.pitch, s.bottom, s.top, s.post), tin, {featureType: 'contact', contactPosition: n}));
    }
  }
  const object3d = bakeScale(group('pin-header', [...bake(parts), ...features, ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}
```

- [ ] **Step 3: Run the draft check again**

```bash
for c in pin-header@1.0.0; do echo "{\"component\":\"$c\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log(r.ok?r.result.component+' '+r.result.gates.map(g=>g.id+':'+g.status).join(' ')+' | '+r.result.issues.join(' | '):'error: '+r.error)})"; done
```

Expected, one line per component, with only the three draft-stage issues:
```
pin-header@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
```

`golden:pass` means that, for every golden parameter combination, the exported GLB matches `expected()`:
- every contact is within 0.01 mm of its cell
- the outline is within 0.01 mm of the vertex bounds
- two builds give identical bytes

`sources:pass` means that every cited `lib:` ID resolves to store bytes with its hash. A golden failure names the combination and the contact or axis; fix the port, not the expectation.

- [ ] **Step 4: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 40, 18, 16, 48, 10, which is 288 in all, as after Task 8. The checks use temporary roots and never load the repository's components.

- [ ] **Step 5: Commit**

```bash
git add library/components/pin-header
git commit -m "feat: pin-header draft component ported from the e48523c fan and header builders"
```

### Task 10: `minifit-power-header`, `sata-receptacle`, `coin-cell-holder`, `usb-type-e-receptacle`

Four board-mounted components, ported from `build.js` `power()`, `sata()` and two branches of `misc()` with the Task 9 conventions.

- `minifit-power-header` derives its housing width from `cols` the way `registration.json` records it: w = cols × 11.05 + 4 px. Each `cols` value has its own aperture pattern, which is also its keying.
- `sata-receptacle` `entry: "side"` applies build.js's `L_key` frame transform to every piece. Its mating frame faces -Z.
- `coin-cell-holder` and `usb-type-e-receptacle` have no modelled contacts: `contacts.modeled` is false and `gender` stays `unknown`, so their contracts say the counts and layout are unknown (Deviation 3).

**Files:**
- Create, for each component, `component.json` and `mating.mjs` in:
  - `library/components/minifit-power-header/1.0.0/`
  - `library/components/sata-receptacle/1.0.0/`
  - `library/components/coin-cell-holder/1.0.0/`
  - `library/components/usb-type-e-receptacle/1.0.0/`

**Interfaces:**
- Consumes: the conventions in Task 9, the Task 5 profile kernel, `library/kernel/geometry.mjs`, and the Task 8 library sources.
- Produces these draft components. Task 16 places them with these parameters:

| Component | Parameters | e48523c interfaces |
|---|---|---|
| `minifit-power-header@1.0.0` | `cols` 4 / 2 / 12 | `CPU_12V_1` / `CPU_12V_2` / `ATX_PWR` |
| `sata-receptacle@1.0.0` | `entry` vertical / side | `SATA6G_1`, `SATA6G_2` / `SATA6G_3`, `SATA6G_4` |
| `coin-cell-holder@1.0.0` | none | `BATTERY_HOLDER` |
| `usb-type-e-receptacle@1.0.0` | none | `U5G_C7` |

- [ ] **Step 1: Run the draft check to see that the components do not exist yet**

```bash
for c in minifit-power-header@1.0.0 sata-receptacle@1.0.0 coin-cell-holder@1.0.0 usb-type-e-receptacle@1.0.0; do echo "{\"component\":\"$c\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log(r.ok?r.result.component+' '+r.result.gates.map(g=>g.id+':'+g.status).join(' ')+' | '+r.result.issues.join(' | '):'error: '+r.error)})"; done
```

Expected, one line per component:
```
error: Unknown library component minifit-power-header@1.0.0
error: Unknown library component sata-receptacle@1.0.0
error: Unknown library component coin-cell-holder@1.0.0
error: Unknown library component usb-type-e-receptacle@1.0.0
```

- [ ] **Step 2: Write `minifit-power-header`**

Create `library/components/minifit-power-header/1.0.0/component.json`:

```json
{
  "id": "minifit-power-header",
  "version": "1.0.0",
  "status": "draft",
  "family": "ATX and EPS power header",
  "matingRole": "board_header",
  "gender": "male_pin",
  "pinoutRequired": false,
  "params": {
    "cols": {"enum": [2, 4, 12]}
  },
  "keying": null,
  "frame": {"origin": "housing centre on the board top", "insertionAxis": [0, 1, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-front", "lib:asus-b650e-max-gaming-wifi-w-side"],
  "provenance": "Ported from e48523c model/build.js power() in registration pixels, scaled by 305/803 mm per px. The aperture patterns were traced from the top-view photo of CPU_12V_2 (cols 2), CPU_12V_1 (cols 4) and ATX_PWR (cols 12)."
}
```

Create `library/components/minifit-power-header/1.0.0/mating.mjs`:

```js
// minifit-power-header 1.0.0: the e48523c model/build.js power() builder, ported line for line in registration
// pixels and scaled by PX. Shape tier T1. cols 2, 4 and 12 are CPU_12V_2, CPU_12V_1 and ATX_PWR; each has its own
// pattern of square (S) and chamfered (D) apertures traced from the top-view photo. The housing width follows
// registration.json: w = cols * 11.05 + 4, d = 25.
import {group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial, rectangle, roundedRect, squarePost} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const recess = hexMaterial('Recess interior', '#16171a');
const tin = hexMaterial('Contact tin', '#d4d1c6', 0.42, 0.31);
const PITCH = 11.05, S = 4.76, D = 25;
const APERTURES = {2: ['SD', 'DS'], 4: ['DSSD', 'SDDS'], 12: ['SDDSSDDSDSSD', 'DSSDDSSDSDDS']};

// Row r runs along +X at z = (r - 0.5) * PITCH; positions are numbered row by row (build.js r * cols + c + 1).
const cell = (cols, r, c) => [(c - (cols - 1) / 2) * PITCH, (r - 0.5) * PITCH];

export function expected({cols}) {
  const w = cols * PITCH + 4, positions = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
    const [x, z] = cell(cols, r, c);
    positions.push({position: r * cols + c + 1, mm: [x * PX, 12.5 * PX, z * PX]});
  }
  return {
    positions, populated: 2 * cols, rows: 2, cols, missing: [], numbering: 'row_major', pitchMm: {row: PITCH * PX, col: PITCH * PX}, pin1Mm: positions[0].mm,
    keying: 'square (S) and chamfered (D) apertures ' + APERTURES[cols].join(' / '),
    outlineMm: {min: [(-w / 2) * PX, 0, (-D / 2) * PX], max: [(w / 2) * PX, 32 * PX, (D / 2 + 2.8) * PX]}
  };
}

export function build({cols}) {
  const w = cols * PITCH + 4, holes = [], pins = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
    const [x, z] = cell(cols, r, c), n = r * cols + c + 1;
    const chamfered = [[-S, -S], [S, -S], [S, S * 0.42], [S * 0.42, S], [-S * 0.42, S], [-S, S * 0.42]].map(([a, b]) => [a + x, b + z]);
    holes.push(APERTURES[cols][r][c] === 'D' ? chamfered : rectangle(x, z, 2 * S, 2 * S));
    pins.push(mesh('pin' + n, squarePost(x, z, 4, 21, 1.75), tin, {featureType: 'contact', contactPosition: n}));
  }
  const parts = [
    [extrude(roundedRect(0, 0, w, D, 1.15), holes, 3, 29), graphite],
    [block(0, 2, 0, w, 4, D), recess],
    [block(0, 24, D / 2 + 1.2, Math.min(15, w * 0.55), 4, 3.2), graphite]
  ];
  const object3d = bakeScale(group('minifit-power-header', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}
```

- [ ] **Step 3: Write `sata-receptacle`**

Create `library/components/sata-receptacle/1.0.0/component.json`:

```json
{
  "id": "sata-receptacle",
  "version": "1.0.0",
  "status": "draft",
  "family": "SATA data receptacle",
  "matingRole": "receptacle",
  "gender": "edge_pad",
  "pinoutRequired": false,
  "params": {
    "entry": {"enum": ["vertical", "side"]}
  },
  "keying": null,
  "frame": {"origin": "housing centre on the board top", "insertionAxis": [0, 1, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-front", "lib:asus-b650e-max-gaming-wifi-w-side"],
  "provenance": "Ported from e48523c model/build.js sata() in registration pixels, scaled by 305/803 mm per px. entry side is SATA6G_3 and SATA6G_4, whose slots face the board edge; entry vertical is SATA6G_1 and SATA6G_2."
}
```

Create `library/components/sata-receptacle/1.0.0/mating.mjs`:

```js
// sata-receptacle 1.0.0: the e48523c model/build.js sata() builder, ported line for line in registration pixels
// and scaled by PX. Shape tier T1. entry 'side' is build.js's sideEntry: the L_key frame is turned -90 degrees
// about X and lifted to (0, 12, 9), so the slot opens toward -Z.
import {THREE, group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial, roundedRect} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const TOWARD_MINUS_Z = [0, 1, 0, 0];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const recess = hexMaterial('Recess interior', '#16171a');
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const SLOT = [[-15, -3], [14, -3], [14, 1], [11, 1], [11, 3], [-15, 3]];
const SIDE = new THREE.Matrix4().compose(new THREE.Vector3(0, 12, 9), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), new THREE.Vector3(1, 1, 1));
const OUTLINE = {vertical: {min: [-20, 0, -8], max: [20, 17, 8]}, side: {min: [-20, 4, -9], max: [20, 20, 9]}};

const inFrame = (entry, [x, y, z]) => (entry === 'side' ? new THREE.Vector3(x, y, z).applyMatrix4(SIDE).toArray() : [x, y, z]);

export function expected({entry}) {
  const positions = [];
  for (let i = 0; i < 7; i++) positions.push({position: i + 1, mm: inFrame(entry, [-11 + i * 3.4, 9, 0.12]).map(v => v * PX)});
  return {
    positions, populated: 7, rows: 1, cols: 7, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 3.4 * PX}, pin1Mm: positions[0].mm,
    keying: 'L-shaped slot', outlineMm: {min: OUTLINE[entry].min.map(v => v * PX), max: OUTLINE[entry].max.map(v => v * PX)}
  };
}

export function build({entry}) {
  const place = geometry => (entry === 'side' ? geometry.applyMatrix4(SIDE) : geometry);
  const parts = [
    [place(extrude(roundedRect(0, 0, 40, 16, 1.6), [SLOT], 0, entry === 'side' ? 18 : 17)), graphite],
    [place(block(0, 1, 0, 38, 2, 14)), recess],
    [place(block(0, 8, -0.9, 25, 10, 1.4)), graphite],
    [place(block(12, 8, 0, 1.5, 10, 3)), graphite]
  ];
  const pins = [];
  for (let i = 0; i < 7; i++) pins.push(mesh('pin' + (i + 1), place(block(-11 + i * 3.4, 9, 0.12, 1.3, 6, 0.5)), gold, {featureType: 'contact', contactPosition: i + 1}));
  const object3d = bakeScale(group('sata-receptacle', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: entry === 'side' ? TOWARD_MINUS_Z : TOP}, keepOut: []};
}
```

- [ ] **Step 4: Write `coin-cell-holder`**

Create `library/components/coin-cell-holder/1.0.0/component.json`:

```json
{
  "id": "coin-cell-holder",
  "version": "1.0.0",
  "status": "draft",
  "family": "coin-cell holder",
  "matingRole": "receptacle",
  "gender": "unknown",
  "pinoutRequired": false,
  "contacts": {"modeled": false},
  "keying": null,
  "frame": {"origin": "holder centre on the board top", "insertionAxis": [0, 1, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-layout", "lib:asus-b650e-max-gaming-wifi-w-front"],
  "provenance": "Ported from the battery branch of e48523c model/build.js misc() in registration pixels, scaled by 305/803 mm per px. The battery contacts are hidden in the photos and not modelled."
}
```

Create `library/components/coin-cell-holder/1.0.0/mating.mjs`:

```js
// coin-cell-holder 1.0.0: the battery branch of the e48523c model/build.js misc() builder, ported line for line in
// registration pixels and scaled by PX. Shape tier T1. Its contacts are not modelled.
import {group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, circle, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: [-29 * PX, 0, -29 * PX], max: [29 * PX, 13 * PX, 29 * PX]}
  };
}

export function build() {
  const parts = [
    [extrude(circle(0, 0, 29), [circle(0, 0, 26)], 0, 10), graphite],
    [block(-25, 9, 0, 4, 8, 13), graphite],
    [block(26, 10, 0, 3.3, 6, 12), nickel]
  ];
  return {object3d: bakeScale(group('coin-cell-holder', bake(parts)), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}
```

- [ ] **Step 5: Write `usb-type-e-receptacle`**

Create `library/components/usb-type-e-receptacle/1.0.0/component.json`:

```json
{
  "id": "usb-type-e-receptacle",
  "version": "1.0.0",
  "status": "draft",
  "family": "USB Type-E front-panel receptacle",
  "matingRole": "receptacle",
  "gender": "unknown",
  "pinoutRequired": false,
  "contacts": {"modeled": false},
  "keying": null,
  "frame": {"origin": "shell centre on the board top", "insertionAxis": [0, 1, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-front"],
  "provenance": "Ported from the default branch of e48523c model/build.js misc(), which drew U5G_C7, in registration pixels scaled by 305/803 mm per px. The manual calls U5G_C7 a USB 5Gbps connector that supports USB Type-C; its contacts are not modelled."
}
```

Create `library/components/usb-type-e-receptacle/1.0.0/mating.mjs`:

```js
// usb-type-e-receptacle 1.0.0: the default branch of the e48523c model/build.js misc() builder, which drew U5G_C7,
// ported line for line in registration pixels and scaled by PX. The 33 x 12 px face is U5G_C7's w and d in
// registration.json. Shape tier T1. Its contacts are not modelled.
import {group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, hexMaterial, roundedRing} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const recess = hexMaterial('Recess interior', '#16171a');
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const W = 33, D = 12;

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: [(-W / 2) * PX, 0, (-D / 2) * PX], max: [(W / 2) * PX, 15 * PX, (D / 2) * PX]}
  };
}

export function build() {
  const parts = [
    [roundedRing(0, 0, W, D, 2.2, 1.8, 0, 15), nickel],
    [block(0, 4, 0, W - 4, 8, D - 4), recess],
    [block(0, 9, 0, W - 7, 6, 2.2), graphite]
  ];
  return {object3d: bakeScale(group('usb-type-e-receptacle', bake(parts)), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}
```

- [ ] **Step 6: Run the draft check again**

```bash
for c in minifit-power-header@1.0.0 sata-receptacle@1.0.0 coin-cell-holder@1.0.0 usb-type-e-receptacle@1.0.0; do echo "{\"component\":\"$c\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log(r.ok?r.result.component+' '+r.result.gates.map(g=>g.id+':'+g.status).join(' ')+' | '+r.result.issues.join(' | '):'error: '+r.error)})"; done
```

Expected, one line per component, with only the three draft-stage issues:
```
minifit-power-header@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
sata-receptacle@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
coin-cell-holder@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
usb-type-e-receptacle@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
```

`golden:pass` means that, for every golden parameter combination, the exported GLB matches `expected()`:
- every contact is within 0.01 mm of its cell
- the outline is within 0.01 mm of the vertex bounds
- two builds give identical bytes

`sources:pass` means that every cited `lib:` ID resolves to store bytes with its hash. A golden failure names the combination and the contact or axis; fix the port, not the expectation.

- [ ] **Step 7: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 40, 18, 16, 48, 10, which is 288 in all, as after Task 8. The checks use temporary roots and never load the repository's components.

- [ ] **Step 8: Commit**

```bash
git add library/components/minifit-power-header library/components/sata-receptacle library/components/coin-cell-holder library/components/usb-type-e-receptacle
git commit -m "feat: power header, SATA, coin-cell and USB Type-E draft components ported from e48523c"
```

### Task 11: `ddr5-udimm-slot`, `pcie-x16-slot`, `m2-key-m-socket`

The edge-card receptacles, ported from `build.js` `dimm()`, `pcie()` and the m2 branch of `misc()` with the Task 9 conventions. These are the layouts that Task 2's segments exist for:

- **DIMM slot:** 2 rows × (67 + 77) contacts around the key notch, as four segments.
- **PCIe x16 slot:** 2 rows × (11 + 71) contacts around the key gap, as four segments. Only `PCIEX16_G5` has modelled contacts (`population: "full"`). e48523c left the other three slots' population unresolved, so they use `population: "unknown"`, which has no layout.
- **M.2 socket:** its contacts are hidden in the photos, so `contacts.modeled` is false. Its mating frame faces -X, where the module enters, and its keying "Key M" comes from the manual.

The DIMM contacts are tilted 0.16 rad about their own centres, as in `build.js`, so their bounds centres stay on the declared cells.

**Files:**
- Create, for each component, `component.json` and `mating.mjs` in:
  - `library/components/ddr5-udimm-slot/1.0.0/`
  - `library/components/pcie-x16-slot/1.0.0/`
  - `library/components/m2-key-m-socket/1.0.0/`

**Interfaces:**
- Consumes: the conventions in Task 9, the Task 5 profile kernel, `library/kernel/geometry.mjs`, and the Task 8 library sources.
- Produces these draft components. Task 16 places them with these parameters:

| Component | Parameters | e48523c interfaces |
|---|---|---|
| `ddr5-udimm-slot@1.0.0` | `housing` graphite / gray | `DIMM_A1`, `DIMM_B1` / `DIMM_A2`, `DIMM_B2` |
| `pcie-x16-slot@1.0.0` | `armor` metal + `population` full / plastic + unknown | `PCIEX16_G5` / `PCIEX16_G3_1`, `PCIEX16_G3_2`, `PCIEX16_G4` |
| `m2-key-m-socket@1.0.0` | none | `M2_1`, `M2_2`, `M2_3` |

- [ ] **Step 1: Run the draft check to see that the components do not exist yet**

```bash
for c in ddr5-udimm-slot@1.0.0 pcie-x16-slot@1.0.0 m2-key-m-socket@1.0.0; do echo "{\"component\":\"$c\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log(r.ok?r.result.component+' '+r.result.gates.map(g=>g.id+':'+g.status).join(' ')+' | '+r.result.issues.join(' | '):'error: '+r.error)})"; done
```

Expected, one line per component:
```
error: Unknown library component ddr5-udimm-slot@1.0.0
error: Unknown library component pcie-x16-slot@1.0.0
error: Unknown library component m2-key-m-socket@1.0.0
```

- [ ] **Step 2: Write `ddr5-udimm-slot`**

Create `library/components/ddr5-udimm-slot/1.0.0/component.json`:

```json
{
  "id": "ddr5-udimm-slot",
  "version": "1.0.0",
  "status": "draft",
  "family": "DDR5 UDIMM slot",
  "matingRole": "edge_card_receptacle",
  "gender": "spring_contact",
  "pinoutRequired": false,
  "params": {
    "housing": {"enum": ["graphite", "gray"]}
  },
  "keying": "key notch after the 67th contact of each row",
  "frame": {"origin": "slot centre on the board top", "insertionAxis": [0, 1, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-e25799-layout", "lib:asus-b650e-max-gaming-wifi-w-front"],
  "provenance": "Ported from e48523c model/build.js dimm() in registration pixels, scaled by 305/803 mm per px. The manual's layout page labels the slots DDR5 DIMM, 64 bit, 288-pin module. housing gray is DIMM_A2 and DIMM_B2."
}
```

Create `library/components/ddr5-udimm-slot/1.0.0/mating.mjs`:

```js
// ddr5-udimm-slot 1.0.0: the e48523c model/build.js dimm() builder, ported line for line in registration pixels and
// scaled by PX. Shape tier T1. Each of the two contact rows has 67 contacts before the key notch and 77 after it,
// so the layout is four segments numbered 1-67, 68-144, 145-211 and 212-288 (build.js row * 144 + i + 1).
import {group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const HOUSING = {graphite: hexMaterial('Graphite nylon', '#27282c'), gray: hexMaterial('Graphite reinforcement', '#55555b')};
const recess = hexMaterial('Recess interior', '#16171a');
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const L = 346;

// Contact i of a row (0..143) in px: 67 before the notch from z = -167, 77 after it from z = -9.
const contactZ = i => (i < 67 ? -167 + (i * 151) / 66 : -9 + ((i - 67) * 176) / 76);
const rowX = row => (row ? 1 : -1) * 3.7;

export function expected() {
  const positions = [], segments = [];
  for (let row = 0; row < 2; row++) {
    segments.push({firstPosition: row * 144 + 1, rows: 1, cols: 67, numbering: 'row_major', pin1Mm: [rowX(row) * PX, 13 * PX, -167 * PX], colStepMm: [0, 0, (151 / 66) * PX], rowStepMm: [0, 0, 0]});
    segments.push({firstPosition: row * 144 + 68, rows: 1, cols: 77, numbering: 'row_major', pin1Mm: [rowX(row) * PX, 13 * PX, -9 * PX], colStepMm: [0, 0, (176 / 76) * PX], rowStepMm: [0, 0, 0]});
    for (let i = 0; i < 144; i++) positions.push({position: row * 144 + i + 1, mm: [rowX(row) * PX, 13 * PX, contactZ(i) * PX]});
  }
  return {positions, populated: 288, missing: [], segments, outlineMm: {min: [-9 * PX, 0, -190 * PX], max: [9 * PX, 27 * PX, 190 * PX]}};
}

export function build({housing}) {
  const ma = HOUSING[housing], parts = [];
  for (const s of [-1, 1]) parts.push([block(s * 5.6, 11, 0, 4.6, 22, L), ma]);
  parts.push([block(0, 4, 0, 12, 8, L), recess], [block(0, 15, -13, 8.2, 16, 3.8), ma]);
  for (const s of [-1, 1]) {
    const z = s * (L / 2 + 7);
    parts.push([extrude([[-9, z - 10], [9, z - 10], [9, z + 5], [6, z + 10], [-6, z + 10], [-9, z + 5]], [], 1, 24), ma]);
    parts.push([block(0, 25, z + s * 3, 14, 4, 14), ma]);
  }
  const pins = [];
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 144; i++) {
      const n = row * 144 + i + 1;
      pins.push(mesh('pin' + n, block(rowX(row), 13, contactZ(i), 1.05, 6.6, 0.72, [0, 0, (row ? 1 : -1) * 0.16]), gold, {featureType: 'contact', contactPosition: n}));
    }
  }
  const object3d = bakeScale(group('ddr5-udimm-slot', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}
```

- [ ] **Step 3: Write `pcie-x16-slot`**

Create `library/components/pcie-x16-slot/1.0.0/component.json`:

```json
{
  "id": "pcie-x16-slot",
  "version": "1.0.0",
  "status": "draft",
  "family": "PCI Express x16 slot",
  "matingRole": "edge_card_receptacle",
  "gender": "spring_contact",
  "pinoutRequired": false,
  "params": {
    "armor": {"enum": ["metal", "plastic"]},
    "population": {"enum": ["full", "unknown"]}
  },
  "golden": {
    "params": [
      {"armor": "metal", "population": "full"},
      {"armor": "plastic", "population": "unknown"}
    ]
  },
  "keying": "key gap after the 11th contact from the bracket end",
  "frame": {"origin": "slot centre line on the board top", "insertionAxis": [0, 1, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-e25799-layout", "lib:asus-b650e-max-gaming-wifi-w-front"],
  "provenance": "Ported from e48523c model/build.js pcie() in registration pixels, scaled by 305/803 mm per px. armor metal with population full is PCIEX16_G5; the other three slots are plastic with their contact population unresolved."
}
```

Create `library/components/pcie-x16-slot/1.0.0/mating.mjs`:

```js
// pcie-x16-slot 1.0.0: the e48523c model/build.js pcie() builder, ported line for line in registration pixels and
// scaled by PX. Shape tier T1. armor 'metal' is the reinforced PCIEX16_G5 housing. population 'full' models its
// 2 x 82 contacts, 11 before the key gap and 71 after it, as four segments numbered 1-11, 12-82, 83-93 and 94-164
// (build.js r * 82 + j + 1). 'unknown' leaves the contacts unmodelled: e48523c did not resolve how the electrically
// short slots below the CPU slot are populated.
import {group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const recess = hexMaterial('Recess interior', '#16171a');
const reinforcement = hexMaterial('Graphite reinforcement', '#55555b');
const ivory = hexMaterial('Ivory nylon', '#eceae6');
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const L = 230, CX = -20, END = CX - L / 2;
const OUTLINE = {min: [-138.5 * PX, 0, -18 * PX], max: [138 * PX, 24 * PX, 18 * PX]};

// Contact j of a row (0..81) in px: 11 before the key gap at 2.7 px pitch, 71 after it at 2.67 px.
const contactX = j => (j < 11 ? END + 3 + j * 2.7 : END + 39 + (j - 11) * 2.67);
const rowZ = r => (r ? 1 : -1) * 3.6;

export function expected({population}) {
  if (population === 'unknown') {
    return {positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null, outlineMm: OUTLINE};
  }
  const positions = [], segments = [];
  for (let r = 0; r < 2; r++) {
    segments.push({firstPosition: r * 82 + 1, rows: 1, cols: 11, numbering: 'row_major', pin1Mm: [(END + 3) * PX, 11 * PX, rowZ(r) * PX], colStepMm: [2.7 * PX, 0, 0], rowStepMm: [0, 0, 0]});
    segments.push({firstPosition: r * 82 + 12, rows: 1, cols: 71, numbering: 'row_major', pin1Mm: [(END + 39) * PX, 11 * PX, rowZ(r) * PX], colStepMm: [2.67 * PX, 0, 0], rowStepMm: [0, 0, 0]});
    for (let j = 0; j < 82; j++) positions.push({position: r * 82 + j + 1, mm: [contactX(j) * PX, 11 * PX, rowZ(r) * PX]});
  }
  return {positions, populated: 164, missing: [], segments, outlineMm: OUTLINE};
}

export function build({armor, population}) {
  const metal = armor === 'metal', parts = [];
  parts.push([block(CX, 3, 0, L + 7, 6, 17), recess]);
  for (const s of [-1, 1]) parts.push([block(CX, 12, s * 6.2, L + 7, 21, 4), metal ? nickel : graphite]);
  for (const x of [END, CX + L / 2, END + 35]) parts.push([block(x, 13, 0, 2.9, 22, 13), metal ? ivory : graphite]);
  // The moulded insulating comb and the pivoting release lever are visible even on electrically short slots.
  for (let j = 0; j < 82; j++) {
    const x = END + 2 + (j * (L - 4)) / 81;
    for (const sign of [-1, 1]) parts.push([block(x, 20, sign * 4.75, 0.9, 4.4, 2.2), graphite]);
  }
  const x = 115;
  parts.push([extrude([[x - 17, -6], [x - 3, -18], [x + 23, -18], [x + 23, 18], [x - 3, 18], [x - 17, 7]], [], 1, 15), graphite]);
  parts.push([block(x + 8, 19, 0, 28, 7, 8), graphite]);
  for (const sign of [-1, 1]) parts.push([block(x + 9, 17, sign * 9, 23, 5, 5, [0, sign * 0.36, 0]), reinforcement]);
  const pins = [];
  if (population === 'full') {
    for (let r = 0; r < 2; r++) {
      for (let j = 0; j < 82; j++) {
        const n = r * 82 + j + 1;
        pins.push(mesh('pin' + n, block(contactX(j), 11, rowZ(r), 1.15, 7, 1.1), gold, {featureType: 'contact', contactPosition: n}));
      }
    }
  }
  const object3d = bakeScale(group('pcie-x16-slot', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}
```

- [ ] **Step 4: Write `m2-key-m-socket`**

Create `library/components/m2-key-m-socket/1.0.0/component.json`:

```json
{
  "id": "m2-key-m-socket",
  "version": "1.0.0",
  "status": "draft",
  "family": "M.2 Key M socket",
  "matingRole": "edge_card_receptacle",
  "gender": "unknown",
  "pinoutRequired": false,
  "contacts": {"modeled": false},
  "keying": null,
  "frame": {"origin": "socket centre on the board top", "insertionAxis": [-1, 0, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-front"],
  "provenance": "Ported from the m2 branch of e48523c model/build.js misc() in registration pixels, scaled by 305/803 mm per px. The manual lists M.2_1, M.2_2 and M.2_3 as Key M slots. The contacts are hidden in the photos and not modelled."
}
```

Create `library/components/m2-key-m-socket/1.0.0/mating.mjs`:

```js
// m2-key-m-socket 1.0.0: the m2 branch of the e48523c model/build.js misc() builder, ported line for line in
// registration pixels and scaled by PX. The socket is 59 px long, registration.json's d for M2_1, M2_2 and M2_3.
// Shape tier T1. A module enters from -X, toward its standoff. The contacts are not modelled.
import {group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
// Mating frame: +Z along -X, where the module enters.
const TOWARD_MINUS_X = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const reinforcement = hexMaterial('Graphite reinforcement', '#55555b');
const D = 59;

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    keying: 'Key M', outlineMm: {min: [-9.5 * PX, 0, (-D / 2) * PX], max: [6.5 * PX, 9.5 * PX, (D / 2) * PX]}
  };
}

export function build() {
  const parts = [[block(0, 4, 0, 13, 8, D), graphite], [block(-5, 8, 0, 6, 3, D), reinforcement]];
  for (const z of [-1, 1]) parts.push([block(-6, 5, z * (D / 2 - 1), 7, 7, 2), graphite]);
  return {object3d: bakeScale(group('m2-key-m-socket', bake(parts)), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}
```

- [ ] **Step 5: Run the draft check again**

```bash
for c in ddr5-udimm-slot@1.0.0 pcie-x16-slot@1.0.0 m2-key-m-socket@1.0.0; do echo "{\"component\":\"$c\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log(r.ok?r.result.component+' '+r.result.gates.map(g=>g.id+':'+g.status).join(' ')+' | '+r.result.issues.join(' | '):'error: '+r.error)})"; done
```

Expected, one line per component, with only the three draft-stage issues:
```
ddr5-udimm-slot@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
pcie-x16-slot@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
m2-key-m-socket@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
```

`golden:pass` means that, for every golden parameter combination, the exported GLB matches `expected()`:
- every contact is within 0.01 mm of its cell
- the outline is within 0.01 mm of the vertex bounds
- two builds give identical bytes

`sources:pass` means that every cited `lib:` ID resolves to store bytes with its hash. A golden failure names the combination and the contact or axis; fix the port, not the expectation.

- [ ] **Step 6: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 40, 18, 16, 48, 10, which is 288 in all, as after Task 8. The checks use temporary roots and never load the repository's components.

- [ ] **Step 7: Commit**

```bash
git add library/components/ddr5-udimm-slot library/components/pcie-x16-slot library/components/m2-key-m-socket
git commit -m "feat: DDR5 UDIMM, PCIe x16 and M.2 Key M draft components with segmented contact layouts"
```

### Task 12: `am5-socket`, `am5-cooler-bracket`, `atx-mount-hole`, `m2-standoff`

The CPU socket and the three contactless mounts, ported from `build.js` `socket()`, `bracket()` and two branches of `misc()` with the Task 9 conventions.

- **`am5-socket`:**
  - Its load plate and seating field stay separate named meshes, `load-plate` and `seating-field`, as in e48523c.
  - Its 1718 LGA contacts are hidden under the load plate, so `contacts.modeled` is false. That is why finding 5 (AM5 pinLayout unknown) stays open.
  - The manual says the CPU fits in one orientation only, and that is the keying the contract states.
  - The lever rod is a 10-sided bar, so its +X and +Y bounds were measured from the geometry and written down to 0.0001 px.
- **`am5-cooler-bracket`, `atx-mount-hole` and `m2-standoff`** are `matingRole: "mount"` with `gender: "unknown"`. The mounting-hole component is only the plated ring; Task 15 cuts the drilled hole into the board body.

**Files:**
- Create, for each component, `component.json` and `mating.mjs` in:
  - `library/components/am5-socket/1.0.0/`
  - `library/components/am5-cooler-bracket/1.0.0/`
  - `library/components/atx-mount-hole/1.0.0/`
  - `library/components/m2-standoff/1.0.0/`

**Interfaces:**
- Consumes: the conventions in Task 9, the Task 5 profile kernel, `library/kernel/geometry.mjs`, and the Task 8 library sources.
- Produces these draft components. Task 16 places them with these parameters:

| Component | Parameters | e48523c interfaces |
|---|---|---|
| `am5-socket@1.0.0` | none | `AM5` |
| `am5-cooler-bracket@1.0.0` | none | `COOLER_BRACKET_1`, `COOLER_BRACKET_2` |
| `atx-mount-hole@1.0.0` | none | `ATX_HOLE_1` to `ATX_HOLE_9` |
| `m2-standoff@1.0.0` | none | `M2_MOUNT_1` to `M2_MOUNT_6` |

- [ ] **Step 1: Run the draft check to see that the components do not exist yet**

```bash
for c in am5-socket@1.0.0 am5-cooler-bracket@1.0.0 atx-mount-hole@1.0.0 m2-standoff@1.0.0; do echo "{\"component\":\"$c\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log(r.ok?r.result.component+' '+r.result.gates.map(g=>g.id+':'+g.status).join(' ')+' | '+r.result.issues.join(' | '):'error: '+r.error)})"; done
```

Expected, one line per component:
```
error: Unknown library component am5-socket@1.0.0
error: Unknown library component am5-cooler-bracket@1.0.0
error: Unknown library component atx-mount-hole@1.0.0
error: Unknown library component m2-standoff@1.0.0
```

- [ ] **Step 2: Write `am5-socket`**

Create `library/components/am5-socket/1.0.0/component.json`:

```json
{
  "id": "am5-socket",
  "version": "1.0.0",
  "status": "draft",
  "family": "AMD Socket AM5 LGA",
  "matingRole": "cpu_socket",
  "gender": "unknown",
  "pinoutRequired": false,
  "contacts": {"modeled": false},
  "keying": null,
  "frame": {"origin": "socket centre on the board top", "insertionAxis": [0, 1, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:amd-computex-2022-am5", "lib:asus-b650e-max-gaming-wifi-w-front", "lib:asus-b650e-max-gaming-wifi-w-side"],
  "provenance": "Ported from e48523c model/build.js socket() in registration pixels, scaled by 305/803 mm per px. AMD states a 1718-pin LGA design; the manual (p. 27) says the CPU fits in one orientation only. The contacts and keys are hidden under the load plate and not modelled."
}
```

Create `library/components/am5-socket/1.0.0/mating.mjs`:

```js
// am5-socket 1.0.0: the e48523c model/build.js socket() builder, ported line for line in registration pixels and
// scaled by PX. The 150 x 201 px base is AM5's w and d in registration.json. Shape tier T1. The 1718 LGA contacts
// are hidden under the load plate in every photo and are not modelled.
import {group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, extrude, hexMaterial, rod, roundedRect} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const recess = hexMaterial('Recess interior', '#16171a');
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const W = 150, D = 201;
const LEVER = [[58, 14, 98], [72, 15, 98], [80, 15, 92], [80, 15, -42], [82, 16, -50], [95, 20, -60], [96, 22, -78]];
// Bounds of the geometry below in px, measured from it; the lever rod sets the +X and +Y limits.
const OUTLINE_PX = {min: [-75, 0, -100.5], max: [98.4092, 24.4809, 100.5]};

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    keying: 'one CPU orientation only; the keys are not modelled', outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}
  };
}

export function build() {
  const opening = roundedRect(0, 0, 104, 107, 10);
  const parts = [[extrude(roundedRect(0, 0, W, D, 5), [], 0, 6), graphite], [rod(LEVER, 2.5), nickel]];
  const features = [
    mesh('load-plate', extrude(roundedRect(0, 0, W - 5, D - 6, 7), [opening], 6, 10), nickel),
    mesh('seating-field', extrude(opening, [], 5.9, 1), recess)
  ];
  return {object3d: bakeScale(group('am5-socket', [...bake(parts), ...features]), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}
```

- [ ] **Step 3: Write `am5-cooler-bracket`**

Create `library/components/am5-cooler-bracket/1.0.0/component.json`:

```json
{
  "id": "am5-cooler-bracket",
  "version": "1.0.0",
  "status": "draft",
  "family": "AM5 cooler retention bracket",
  "matingRole": "mount",
  "gender": "unknown",
  "pinoutRequired": false,
  "keying": null,
  "frame": {"origin": "bracket centre on the board top", "insertionAxis": [0, 1, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-front"],
  "provenance": "Ported from e48523c model/build.js bracket() in registration pixels, scaled by 305/803 mm per px."
}
```

Create `library/components/am5-cooler-bracket/1.0.0/mating.mjs`:

```js
// am5-cooler-bracket 1.0.0: the e48523c model/build.js bracket() builder, ported line for line in registration
// pixels and scaled by PX. The bracket is 171 px long, registration.json's w for COOLER_BRACKET_1 and _2.
// Shape tier T1. A contactless mount: the two metal discs are the cooler screw points.
import {group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, circle, extrude, hexMaterial, roundedRect} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const W = 171;

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: [(-W / 2) * PX, 1 * PX, -15 * PX], max: [(W / 2) * PX, 19 * PX, 15 * PX]}
  };
}

export function build() {
  const parts = [[extrude(roundedRect(0, 0, W, 29, 14), [], 1, 15), graphite], [extrude(roundedRect(0, 0, 19, 30, 3), [], 13, 6), graphite]];
  for (const x of [-71.5, 71.5]) parts.push([extrude(circle(x, 0, 7.5), [], 15, 2.2), nickel]);
  return {object3d: bakeScale(group('am5-cooler-bracket', bake(parts)), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}
```

- [ ] **Step 4: Write `atx-mount-hole`**

Create `library/components/atx-mount-hole/1.0.0/component.json`:

```json
{
  "id": "atx-mount-hole",
  "version": "1.0.0",
  "status": "draft",
  "family": "ATX board mounting hole",
  "matingRole": "mount",
  "gender": "unknown",
  "pinoutRequired": false,
  "keying": null,
  "frame": {"origin": "hole centre on the board top", "insertionAxis": [0, 1, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-layout", "lib:asus-b650e-max-gaming-wifi-w-front"],
  "provenance": "Ported from the hole branch of e48523c model/build.js misc() in registration pixels, scaled by 305/803 mm per px. The drilled hole itself is cut by the motherboard generator's board body."
}
```

Create `library/components/atx-mount-hole/1.0.0/mating.mjs`:

```js
// atx-mount-hole 1.0.0: the hole branch of the e48523c model/build.js misc() builder, ported line for line in
// registration pixels and scaled by PX: a plated ring around the 5.4 px drilled hole, which the board body cuts.
// Shape tier T1. A contactless mount.
import {group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, circle, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const tin = hexMaterial('Contact tin', '#d4d1c6', 0.42, 0.31);

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: [-10 * PX, -0.38 * PX, -10 * PX], max: [10 * PX, 0.22 * PX, 10 * PX]}
  };
}

export function build() {
  const ring = bake([[extrude(circle(0, 0, 10), [circle(0, 0, 5.4)], -0.38, 0.6), tin]]);
  return {object3d: bakeScale(group('atx-mount-hole', ring), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}
```

- [ ] **Step 5: Write `m2-standoff`**

Create `library/components/m2-standoff/1.0.0/component.json`:

```json
{
  "id": "m2-standoff",
  "version": "1.0.0",
  "status": "draft",
  "family": "M.2 mounting point",
  "matingRole": "mount",
  "gender": "unknown",
  "pinoutRequired": false,
  "keying": null,
  "frame": {"origin": "standoff centre on the board top", "insertionAxis": [0, 1, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-e25799-layout", "lib:asus-b650e-max-gaming-wifi-w-front"],
  "provenance": "Ported from the standoff branch of e48523c model/build.js misc() in registration pixels, scaled by 305/803 mm per px. The layout page marks the 2242, 2260, 2280 and 22110 mounting points; the manual's M.2 installation pages show the screws."
}
```

Create `library/components/m2-standoff/1.0.0/mating.mjs`:

```js
// m2-standoff 1.0.0: the standoff branch of the e48523c model/build.js misc() builder, ported line for line in
// registration pixels and scaled by PX. Shape tier T1. A contactless mount for an M.2 module's screw.
import {group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, circle, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: [-6.5 * PX, 0, -6.5 * PX], max: [6.5 * PX, 4 * PX, 6.5 * PX]}
  };
}

export function build() {
  const post = bake([[extrude(circle(0, 0, 6.5), [circle(0, 0, 2.5)], 0, 4), nickel]]);
  return {object3d: bakeScale(group('m2-standoff', post), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}
```

- [ ] **Step 6: Run the draft check again**

```bash
for c in am5-socket@1.0.0 am5-cooler-bracket@1.0.0 atx-mount-hole@1.0.0 m2-standoff@1.0.0; do echo "{\"component\":\"$c\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log(r.ok?r.result.component+' '+r.result.gates.map(g=>g.id+':'+g.status).join(' ')+' | '+r.result.issues.join(' | '):'error: '+r.error)})"; done
```

Expected, one line per component, with only the three draft-stage issues:
```
am5-socket@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
am5-cooler-bracket@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
atx-mount-hole@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
m2-standoff@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
```

`golden:pass` means that, for every golden parameter combination, the exported GLB matches `expected()`:
- every contact is within 0.01 mm of its cell
- the outline is within 0.01 mm of the vertex bounds
- two builds give identical bytes

`sources:pass` means that every cited `lib:` ID resolves to store bytes with its hash. A golden failure names the combination and the contact or axis; fix the port, not the expectation.

- [ ] **Step 7: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 40, 18, 16, 48, 10, which is 288 in all, as after Task 8. The checks use temporary roots and never load the repository's components.

- [ ] **Step 8: Commit**

```bash
git add library/components/am5-socket library/components/am5-cooler-bracket library/components/atx-mount-hole library/components/m2-standoff
git commit -m "feat: AM5 socket, cooler bracket, mounting hole and M.2 standoff draft components ported from e48523c"
```

### Task 13: `usb-a-receptacle`, `usb-c-receptacle`, `displayport-receptacle`, `hdmi-receptacle`

The first four rear I/O receptacles, ported from the branches of `build.js` `rearPort()` with the Task 9 conventions. One convention is new here:

- `build.js` authors a rear port with its face in the XZ plane and the outward normal +Y, and then gives the whole port group the rear I/O basis.
- Each component applies that basis, `REAR_FACE`, to every piece it builds. So at `rotationDeg: 0` the face points along -X, at the board's rear edge, and the mating frame faces -X too.
- `face([x, y, z]) = [-y, -z, x]` is the same basis applied to a point. `expected()` uses it to state the contact cells exactly.
- The face sizes are the ports' `w` and `d` in `registration.json`. Their outlines follow from them: the shell runs 21 px back from the face.

The two-row receptacles (USB-C, DisplayPort, HDMI) number row 0 first and then row 1, as `build.js` did. Their segments run along +Z, because face X maps to board +Z.

**Files:**
- Create, for each component, `component.json` and `mating.mjs` in:
  - `library/components/usb-a-receptacle/1.0.0/`
  - `library/components/usb-c-receptacle/1.0.0/`
  - `library/components/displayport-receptacle/1.0.0/`
  - `library/components/hdmi-receptacle/1.0.0/`

**Interfaces:**
- Consumes: the conventions in Task 9, the Task 5 profile kernel, `library/kernel/geometry.mjs`, and the Task 8 library sources.
- Produces these draft components. Task 16 places them with these parameters:

| Component | Parameters | e48523c interfaces |
|---|---|---|
| `usb-a-receptacle@1.0.0` | `generation` usb2 / usb5g / usb10g | `USB2_1`, `USB2_5` / `USB5_3`, `USB5_4` / `USB10_6`, `USB10_10`, `USB10_11` |
| `usb-c-receptacle@1.0.0` | none | `USB10_C2` |
| `displayport-receptacle@1.0.0` | none | `DISPLAYPORT` |
| `hdmi-receptacle@1.0.0` | none | `HDMI` |

- [ ] **Step 1: Run the draft check to see that the components do not exist yet**

```bash
for c in usb-a-receptacle@1.0.0 usb-c-receptacle@1.0.0 displayport-receptacle@1.0.0 hdmi-receptacle@1.0.0; do echo "{\"component\":\"$c\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log(r.ok?r.result.component+' '+r.result.gates.map(g=>g.id+':'+g.status).join(' ')+' | '+r.result.issues.join(' | '):'error: '+r.error)})"; done
```

Expected, one line per component:
```
error: Unknown library component usb-a-receptacle@1.0.0
error: Unknown library component usb-c-receptacle@1.0.0
error: Unknown library component displayport-receptacle@1.0.0
error: Unknown library component hdmi-receptacle@1.0.0
```

- [ ] **Step 2: Write `usb-a-receptacle`**

Create `library/components/usb-a-receptacle/1.0.0/component.json`:

```json
{
  "id": "usb-a-receptacle",
  "version": "1.0.0",
  "status": "draft",
  "family": "USB Type-A receptacle",
  "matingRole": "receptacle",
  "gender": "female_contact",
  "pinoutRequired": false,
  "params": {
    "generation": {"enum": ["usb2", "usb5g", "usb10g"]}
  },
  "keying": null,
  "frame": {"origin": "face centre on the rear panel", "insertionAxis": [-1, 0, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-rear", "lib:asus-b650e-max-gaming-wifi-w-side"],
  "provenance": "Ported from the usba branch of e48523c model/build.js rearPort() in registration pixels, scaled by 305/803 mm per px. generation usb2 is USB2_1 and USB2_5, usb5g USB5_3 and USB5_4, usb10g USB10_6, USB10_10 and USB10_11; the generations follow the manual rear I/O page."
}
```

Create `library/components/usb-a-receptacle/1.0.0/mating.mjs`:

```js
// usb-a-receptacle 1.0.0: the usba branch of the e48523c model/build.js rearPort() builder, ported line for line in
// registration pixels and scaled by PX. The 35.443 x 16.399 px face is the USB-A ports' w and d in
// registration.json. Shape tier T1. generation usb2 has the four contacts 1-4; usb5g and usb10g add the five
// contacts 5-9 behind them, and take build.js's blue and teal inserts.
// build.js authors a rear port with its face in the XZ plane and the outward normal +Y. REAR_FACE is the e48523c
// rear I/O basis, applied to every piece: face X runs along +Z, the outward normal along -X and face Z along -Y.
import {THREE, group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial, roundedRect} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const REAR_FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0));
const TOWARD_MINUS_X = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
const face = ([x, y, z]) => [-y, -z, x];
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const recess = hexMaterial('Recess interior', '#16171a');
const tin = hexMaterial('Contact tin', '#d4d1c6', 0.42, 0.31);
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const INSERT = {usb2: hexMaterial('Graphite nylon', '#27282c'), usb5g: hexMaterial('Blue USB insert', '#285999'), usb10g: hexMaterial('Teal USB insert', '#18797d')};
const W = 35.443, D = 16.399, TONGUE_Z = -D * 0.22;
// Bounds in px after REAR_FACE: the shell runs 21 px back from the face, which is W x D.
const OUTLINE_PX = {min: [0, -D / 2, -W / 2], max: [21, D / 2, W / 2]};

// Contact centres in px, in the face frame: 1-4 on the front of the tongue, 5-9 deeper in.
function contactsPx(generation) {
  const out = [];
  for (let j = 0; j < 4; j++) out.push({n: j + 1, at: [(j - 1.5) * 4.5, -6, TONGUE_Z + 1.95], size: [1.5, 8, 0.32], material: tin});
  if (generation !== 'usb2') for (let j = 0; j < 5; j++) out.push({n: 5 + j, at: [(j - 2) * 4.1, -11, TONGUE_Z + 2.1], size: [1.05, 3.5, 0.52], material: gold});
  return out;
}

export function expected({generation}) {
  const positions = contactsPx(generation).map(c => ({position: c.n, mm: face(c.at).map(v => v * PX)}));
  const segments = [{firstPosition: 1, rows: 1, cols: 4, numbering: 'row_major', pin1Mm: positions[0].mm, colStepMm: [0, 0, 4.5 * PX], rowStepMm: [0, 0, 0]}];
  if (generation !== 'usb2') segments.push({firstPosition: 5, rows: 1, cols: 5, numbering: 'row_major', pin1Mm: positions[4].mm, colStepMm: [0, 0, 4.1 * PX], rowStepMm: [0, 0, 0]});
  return {positions, populated: positions.length, missing: [], segments, keying: 'off-centre tongue', outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}};
}

export function build({generation}) {
  const turn = geometry => geometry.applyMatrix4(REAR_FACE);
  const hole = roundedRect(0, 0, W - 2.5, D - 2.5, 1.1);
  const parts = [
    [turn(extrude(roundedRect(0, 0, W, D, 1.1), [hole], -20, 20)), nickel],
    [turn(extrude(hole, [], -21, 1)), recess],
    [turn(block(0, -7, TONGUE_Z, W * 0.78, 12, 3.6)), INSERT[generation]]
  ];
  const pins = contactsPx(generation).map(c => mesh('pin' + c.n, turn(block(...c.at, ...c.size)), c.material, {featureType: 'contact', contactPosition: c.n}));
  const object3d = bakeScale(group('usb-a-receptacle', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}
```

- [ ] **Step 3: Write `usb-c-receptacle`**

Create `library/components/usb-c-receptacle/1.0.0/component.json`:

```json
{
  "id": "usb-c-receptacle",
  "version": "1.0.0",
  "status": "draft",
  "family": "USB Type-C receptacle",
  "matingRole": "receptacle",
  "gender": "female_contact",
  "pinoutRequired": false,
  "keying": null,
  "frame": {"origin": "face centre on the rear panel", "insertionAxis": [-1, 0, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-rear", "lib:asus-b650e-max-gaming-wifi-w-side"],
  "provenance": "Ported from the usbc branch of e48523c model/build.js rearPort() in registration pixels, scaled by 305/803 mm per px."
}
```

Create `library/components/usb-c-receptacle/1.0.0/mating.mjs`:

```js
// usb-c-receptacle 1.0.0: the usbc branch of the e48523c model/build.js rearPort() builder, ported line for line in
// registration pixels and scaled by PX. The 25.921 x 11.109 px face is USB10_C2's w and d in registration.json.
// Shape tier T1. Two rows of 12 contacts on the tongue: 1-12 on the +Y side, 13-24 on the -Y side.
// build.js authors a rear port with its face in the XZ plane and the outward normal +Y. REAR_FACE is the e48523c
// rear I/O basis, applied to every piece: face X runs along +Z, the outward normal along -X and face Z along -Y.
import {THREE, group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial, roundedRect} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const REAR_FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0));
const TOWARD_MINUS_X = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
const face = ([x, y, z]) => [-y, -z, x];
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const recess = hexMaterial('Recess interior', '#16171a');
const graphite = hexMaterial('Graphite nylon', '#27282c');
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const W = 25.921, D = 11.109, COUNTS = [12, 12], SPAN = W * 0.69;
// Bounds in px after REAR_FACE: the shell runs 21 px back from the face, which is W x D.
const OUTLINE_PX = {min: [0, -D / 2, -W / 2], max: [21, D / 2, W / 2]};

// Row r has COUNTS[r] contacts spread over SPAN; positions run along row 0, then row 1.
function contactsPx() {
  const out = [];
  let n = 0;
  for (let r = 0; r < 2; r++) for (let i = 0; i < COUNTS[r]; i++) out.push({n: ++n, at: [(i / (COUNTS[r] - 1) - 0.5) * SPAN, -6, (r ? 1 : -1) * 1.01], size: [(SPAN / COUNTS[r]) * 0.48, 8, 0.22]});
  return out;
}

export function expected() {
  const positions = contactsPx().map(c => ({position: c.n, mm: face(c.at).map(v => v * PX)}));
  const segments = COUNTS.map((cols, r) => ({firstPosition: r ? COUNTS[0] + 1 : 1, rows: 1, cols, numbering: 'row_major', pin1Mm: positions[r ? COUNTS[0] : 0].mm, colStepMm: [0, 0, (SPAN / (cols - 1)) * PX], rowStepMm: [0, 0, 0]}));
  return {positions, populated: positions.length, missing: [], segments, keying: null, outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}};
}

export function build() {
  const turn = geometry => geometry.applyMatrix4(REAR_FACE);
  const hole = roundedRect(0, 0, W - 2.5, D - 2.5, (D - 2.5) * 0.49);
  const parts = [
    [turn(extrude(roundedRect(0, 0, W, D, D * 0.49), [hole], -20, 20)), nickel],
    [turn(extrude(hole, [], -21, 1)), recess],
    [turn(block(0, -7, 0, W * 0.78, 12, 1.9)), graphite]
  ];
  const pins = contactsPx().map(c => mesh('pin' + c.n, turn(block(...c.at, ...c.size)), gold, {featureType: 'contact', contactPosition: c.n}));
  const object3d = bakeScale(group('usb-c-receptacle', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}
```

- [ ] **Step 4: Write `displayport-receptacle`**

Create `library/components/displayport-receptacle/1.0.0/component.json`:

```json
{
  "id": "displayport-receptacle",
  "version": "1.0.0",
  "status": "draft",
  "family": "DisplayPort receptacle",
  "matingRole": "receptacle",
  "gender": "female_contact",
  "pinoutRequired": false,
  "keying": null,
  "frame": {"origin": "face centre on the rear panel", "insertionAxis": [-1, 0, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-rear", "lib:asus-b650e-max-gaming-wifi-w-side"],
  "provenance": "Ported from the dp branch of e48523c model/build.js rearPort() in registration pixels, scaled by 305/803 mm per px."
}
```

Create `library/components/displayport-receptacle/1.0.0/mating.mjs`:

```js
// displayport-receptacle 1.0.0: the dp branch of the e48523c model/build.js rearPort() builder, ported line for line in
// registration pixels and scaled by PX. The 44.436 x 15.341 px face is DISPLAYPORT's w and d in registration.json.
// Shape tier T1. Two rows of 10 contacts on the tongue: 1-10 on the +Y side, 11-20 on the -Y side. The face has
// build.js's single chamfered corner.
// build.js authors a rear port with its face in the XZ plane and the outward normal +Y. REAR_FACE is the e48523c
// rear I/O basis, applied to every piece: face X runs along +Z, the outward normal along -X and face Z along -Y.
import {THREE, group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const REAR_FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0));
const TOWARD_MINUS_X = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
const face = ([x, y, z]) => [-y, -z, x];
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const recess = hexMaterial('Recess interior', '#16171a');
const graphite = hexMaterial('Graphite nylon', '#27282c');
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const W = 44.436, D = 15.341, COUNTS = [10, 10], SPAN = W * 0.69;
// build.js faceShape('dp'): a rectangle with one corner chamfered.
const outlineOf = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w * 0.39, h / 2], [-w / 2, h * 0.17]];
// Bounds in px after REAR_FACE: the shell runs 21 px back from the face, which is W x D.
const OUTLINE_PX = {min: [0, -D / 2, -W / 2], max: [21, D / 2, W / 2]};

// Row r has COUNTS[r] contacts spread over SPAN; positions run along row 0, then row 1.
function contactsPx() {
  const out = [];
  let n = 0;
  for (let r = 0; r < 2; r++) for (let i = 0; i < COUNTS[r]; i++) out.push({n: ++n, at: [(i / (COUNTS[r] - 1) - 0.5) * SPAN, -6, (r ? 1 : -1) * 1.01], size: [(SPAN / COUNTS[r]) * 0.48, 8, 0.22]});
  return out;
}

export function expected() {
  const positions = contactsPx().map(c => ({position: c.n, mm: face(c.at).map(v => v * PX)}));
  const segments = COUNTS.map((cols, r) => ({firstPosition: r ? COUNTS[0] + 1 : 1, rows: 1, cols, numbering: 'row_major', pin1Mm: positions[r ? COUNTS[0] : 0].mm, colStepMm: [0, 0, (SPAN / (cols - 1)) * PX], rowStepMm: [0, 0, 0]}));
  return {positions, populated: positions.length, missing: [], segments, keying: 'chamfered corner', outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}};
}

export function build() {
  const turn = geometry => geometry.applyMatrix4(REAR_FACE);
  const hole = outlineOf(W - 2.5, D - 2.5);
  const parts = [
    [turn(extrude(outlineOf(W, D), [hole], -20, 20)), nickel],
    [turn(extrude(hole, [], -21, 1)), recess],
    [turn(block(0, -7, 0, W * 0.78, 12, 1.9)), graphite]
  ];
  const pins = contactsPx().map(c => mesh('pin' + c.n, turn(block(...c.at, ...c.size)), gold, {featureType: 'contact', contactPosition: c.n}));
  const object3d = bakeScale(group('displayport-receptacle', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}
```

- [ ] **Step 5: Write `hdmi-receptacle`**

Create `library/components/hdmi-receptacle/1.0.0/component.json`:

```json
{
  "id": "hdmi-receptacle",
  "version": "1.0.0",
  "status": "draft",
  "family": "HDMI Type A receptacle",
  "matingRole": "receptacle",
  "gender": "female_contact",
  "pinoutRequired": false,
  "keying": null,
  "frame": {"origin": "face centre on the rear panel", "insertionAxis": [-1, 0, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-rear", "lib:asus-b650e-max-gaming-wifi-w-side"],
  "provenance": "Ported from the hdmi branch of e48523c model/build.js rearPort() in registration pixels, scaled by 305/803 mm per px."
}
```

Create `library/components/hdmi-receptacle/1.0.0/mating.mjs`:

```js
// hdmi-receptacle 1.0.0: the hdmi branch of the e48523c model/build.js rearPort() builder, ported line for line in
// registration pixels and scaled by PX. The 41.262 x 16.399 px face is HDMI's w and d in registration.json.
// Shape tier T1. Two rows on the tongue: contacts 1-10 on the +Y side and 11-19 on the -Y side. The face has
// build.js's two chamfered corners.
// build.js authors a rear port with its face in the XZ plane and the outward normal +Y. REAR_FACE is the e48523c
// rear I/O basis, applied to every piece: face X runs along +Z, the outward normal along -X and face Z along -Y.
import {THREE, group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const REAR_FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0));
const TOWARD_MINUS_X = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
const face = ([x, y, z]) => [-y, -z, x];
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const recess = hexMaterial('Recess interior', '#16171a');
const graphite = hexMaterial('Graphite nylon', '#27282c');
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const W = 41.262, D = 16.399, COUNTS = [10, 9], SPAN = W * 0.69;
// build.js faceShape('hdmi'): a rectangle with two corners chamfered.
const outlineOf = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h * 0.15], [w * 0.34, h / 2], [-w * 0.34, h / 2], [-w / 2, h * 0.15]];
// Bounds in px after REAR_FACE: the shell runs 21 px back from the face, which is W x D.
const OUTLINE_PX = {min: [0, -D / 2, -W / 2], max: [21, D / 2, W / 2]};

// Row r has COUNTS[r] contacts spread over SPAN; positions run along row 0, then row 1.
function contactsPx() {
  const out = [];
  let n = 0;
  for (let r = 0; r < 2; r++) for (let i = 0; i < COUNTS[r]; i++) out.push({n: ++n, at: [(i / (COUNTS[r] - 1) - 0.5) * SPAN, -6, (r ? 1 : -1) * 1.01], size: [(SPAN / COUNTS[r]) * 0.48, 8, 0.22]});
  return out;
}

export function expected() {
  const positions = contactsPx().map(c => ({position: c.n, mm: face(c.at).map(v => v * PX)}));
  const segments = COUNTS.map((cols, r) => ({firstPosition: r ? COUNTS[0] + 1 : 1, rows: 1, cols, numbering: 'row_major', pin1Mm: positions[r ? COUNTS[0] : 0].mm, colStepMm: [0, 0, (SPAN / (cols - 1)) * PX], rowStepMm: [0, 0, 0]}));
  return {positions, populated: positions.length, missing: [], segments, keying: 'two chamfered corners', outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}};
}

export function build() {
  const turn = geometry => geometry.applyMatrix4(REAR_FACE);
  const hole = outlineOf(W - 2.5, D - 2.5);
  const parts = [
    [turn(extrude(outlineOf(W, D), [hole], -20, 20)), nickel],
    [turn(extrude(hole, [], -21, 1)), recess],
    [turn(block(0, -7, 0, W * 0.78, 12, 1.9)), graphite]
  ];
  const pins = contactsPx().map(c => mesh('pin' + c.n, turn(block(...c.at, ...c.size)), gold, {featureType: 'contact', contactPosition: c.n}));
  const object3d = bakeScale(group('hdmi-receptacle', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}
```

- [ ] **Step 6: Run the draft check again**

```bash
for c in usb-a-receptacle@1.0.0 usb-c-receptacle@1.0.0 displayport-receptacle@1.0.0 hdmi-receptacle@1.0.0; do echo "{\"component\":\"$c\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log(r.ok?r.result.component+' '+r.result.gates.map(g=>g.id+':'+g.status).join(' ')+' | '+r.result.issues.join(' | '):'error: '+r.error)})"; done
```

Expected, one line per component, with only the three draft-stage issues:
```
usb-a-receptacle@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
usb-c-receptacle@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
displayport-receptacle@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
hdmi-receptacle@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
```

`golden:pass` means that, for every golden parameter combination, the exported GLB matches `expected()`:
- every contact is within 0.01 mm of its cell
- the outline is within 0.01 mm of the vertex bounds
- two builds give identical bytes

`sources:pass` means that every cited `lib:` ID resolves to store bytes with its hash. A golden failure names the combination and the contact or axis; fix the port, not the expectation.

- [ ] **Step 7: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 40, 18, 16, 48, 10, which is 288 in all, as after Task 8. The checks use temporary roots and never load the repository's components.

- [ ] **Step 8: Commit**

```bash
git add library/components/usb-a-receptacle library/components/usb-c-receptacle library/components/displayport-receptacle library/components/hdmi-receptacle
git commit -m "feat: USB-A, USB-C, DisplayPort and HDMI rear I/O draft components ported from e48523c"
```

### Task 14: `rj45-jack`, `q-antenna-connector`, `audio-jack-3p5`, `flashback-button`

The remaining rear I/O parts, ported from `build.js` `rearPort()` with the Task 9 conventions and the `REAR_FACE` basis from Task 13.

- The RJ45 contacts are tilted 0.53 rad about their own centres.
- The antenna and audio jacks have no modelled contacts. The antenna's centre pin is drawn but not tagged, as in e48523c.
- `flashback-button` is a contactless mount (Deviation 8).

After this task the library holds all 20 components, and their golden tests all pass.

**Files:**
- Create, for each component, `component.json` and `mating.mjs` in:
  - `library/components/rj45-jack/1.0.0/`
  - `library/components/q-antenna-connector/1.0.0/`
  - `library/components/audio-jack-3p5/1.0.0/`
  - `library/components/flashback-button/1.0.0/`

**Interfaces:**
- Consumes: the conventions in Task 9, the Task 5 profile kernel, `library/kernel/geometry.mjs`, and the Task 8 library sources.
- Produces these draft components. Task 16 places them with these parameters:

| Component | Parameters | e48523c interfaces |
|---|---|---|
| `rj45-jack@1.0.0` | none | `LAN` |
| `q-antenna-connector@1.0.0` | none | `Q_ANT_A`, `Q_ANT_B` |
| `audio-jack-3p5@1.0.0` | `insulator` line_in / line_out / mic_in | `LINE_IN` / `LINE_OUT` / `MIC_IN` |
| `flashback-button@1.0.0` | none | `BIOS_FLASHBACK` |

- [ ] **Step 1: Run the draft check to see that the components do not exist yet**

```bash
for c in rj45-jack@1.0.0 q-antenna-connector@1.0.0 audio-jack-3p5@1.0.0 flashback-button@1.0.0; do echo "{\"component\":\"$c\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log(r.ok?r.result.component+' '+r.result.gates.map(g=>g.id+':'+g.status).join(' ')+' | '+r.result.issues.join(' | '):'error: '+r.error)})"; done
```

Expected, one line per component:
```
error: Unknown library component rj45-jack@1.0.0
error: Unknown library component q-antenna-connector@1.0.0
error: Unknown library component audio-jack-3p5@1.0.0
error: Unknown library component flashback-button@1.0.0
```

- [ ] **Step 2: Write `rj45-jack`**

Create `library/components/rj45-jack/1.0.0/component.json`:

```json
{
  "id": "rj45-jack",
  "version": "1.0.0",
  "status": "draft",
  "family": "RJ45 (8P8C) Ethernet jack",
  "matingRole": "receptacle",
  "gender": "spring_contact",
  "pinoutRequired": false,
  "keying": null,
  "frame": {"origin": "face centre on the rear panel", "insertionAxis": [-1, 0, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-rear", "lib:asus-b650e-max-gaming-wifi-w-side"],
  "provenance": "Ported from the rj45 branch of e48523c model/build.js rearPort() in registration pixels, scaled by 305/803 mm per px."
}
```

Create `library/components/rj45-jack/1.0.0/mating.mjs`:

```js
// rj45-jack 1.0.0: the rj45 branch of the e48523c model/build.js rearPort() builder, ported line for line in
// registration pixels and scaled by PX. The 41.791 x 28.037 px face is LAN's w and d in registration.json.
// Shape tier T1. Eight spring contacts, tilted 0.53 rad, under the latch opening, and the two LED windows.
// build.js authors a rear port with its face in the XZ plane and the outward normal +Y. REAR_FACE is the e48523c
// rear I/O basis, applied to every piece: face X runs along +Z, the outward normal along -X and face Z along -Y.
import {THREE, group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial, roundedRect} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const REAR_FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0));
const TOWARD_MINUS_X = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
const face = ([x, y, z]) => [-y, -z, x];
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const recess = hexMaterial('Recess interior', '#16171a');
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const linkLed = hexMaterial('Link LED', '#487250');
const activityLed = hexMaterial('Activity LED', '#967444');
const W = 41.791, D = 28.037;
// build.js: the 8P8C opening with its latch slot, in fractions of the face.
const OPENING = [[0, -0.28], [0.19, -0.28], [0.19, -0.16], [0.37, -0.16], [0.37, 0.41], [-0.37, 0.41], [-0.37, -0.16], [-0.19, -0.16], [-0.19, -0.28]].map(([x, z]) => [x * W, z * D]);
// Bounds in px after REAR_FACE: the shell runs 21 px back from the W x D face, and the LED windows stand 1.75 px
// proud of it.
const OUTLINE_PX = {min: [-1.75, -D / 2, -W / 2], max: [21, D / 2, W / 2]};

const contactAt = j => [(j - 3.5) * 2.67, -11, 5];

export function expected() {
  const positions = [];
  for (let j = 0; j < 8; j++) positions.push({position: j + 1, mm: face(contactAt(j)).map(v => v * PX)});
  return {
    positions, populated: 8, missing: [], segments: [{firstPosition: 1, rows: 1, cols: 8, numbering: 'row_major', pin1Mm: positions[0].mm, colStepMm: [0, 0, 2.67 * PX], rowStepMm: [0, 0, 0]}],
    keying: 'latch slot', outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}
  };
}

export function build() {
  const turn = geometry => geometry.applyMatrix4(REAR_FACE);
  const parts = [
    [turn(extrude(roundedRect(0, 0, W, D, 1), [OPENING], -20, 20)), nickel],
    [turn(extrude(OPENING, [], -21, 1)), recess]
  ];
  for (const s of [-1, 1]) parts.push([turn(block(s * W * 0.37, 1, -D * 0.34, 5, 1.5, 3.3)), s < 0 ? linkLed : activityLed]);
  const pins = [];
  for (let j = 0; j < 8; j++) pins.push(mesh('pin' + (j + 1), turn(block(...contactAt(j), 1.05, 12, 0.8, [-0.53, 0, 0])), gold, {featureType: 'contact', contactPosition: j + 1}));
  const object3d = bakeScale(group('rj45-jack', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}
```

- [ ] **Step 3: Write `q-antenna-connector`**

Create `library/components/q-antenna-connector/1.0.0/component.json`:

```json
{
  "id": "q-antenna-connector",
  "version": "1.0.0",
  "status": "draft",
  "family": "ASUS Q-Antenna connector",
  "matingRole": "receptacle",
  "gender": "unknown",
  "pinoutRequired": false,
  "contacts": {"modeled": false},
  "keying": null,
  "frame": {"origin": "face centre on the rear panel", "insertionAxis": [-1, 0, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-rear", "lib:asus-b650e-max-gaming-wifi-w-side"],
  "provenance": "Ported from the antenna branch of e48523c model/build.js rearPort() in registration pixels, scaled by 305/803 mm per px. The centre pin is drawn but its contacts are not modelled."
}
```

Create `library/components/q-antenna-connector/1.0.0/mating.mjs`:

```js
// q-antenna-connector 1.0.0: the antenna branch of the e48523c model/build.js rearPort() builder, ported line for
// line in registration pixels and scaled by PX. The 22.218 px face is Q_ANT_A's and Q_ANT_B's w in
// registration.json. Shape tier T1. The centre pin is drawn but not tagged as a contact: the contacts are not
// modelled.
// build.js authors a rear port with its face in the XZ plane and the outward normal +Y. REAR_FACE is the e48523c
// rear I/O basis, applied to every piece: face X runs along +Z, the outward normal along -X and face Z along -Y.
import {THREE, cylinder, group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, circle, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const REAR_FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0));
const TOWARD_MINUS_X = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const recess = hexMaterial('Recess interior', '#16171a');
const ivory = hexMaterial('Ivory nylon', '#eceae6');
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const R = 22.218 / 2;
// Bounds in px after REAR_FACE: the inner barrel stands 8 px proud of the face and the recess disc ends 10 px
// behind it.
const OUTLINE_PX = {min: [-8, -R, -R], max: [10, R, R]};

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    keying: null, outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}
  };
}

export function build() {
  const turn = geometry => geometry.applyMatrix4(REAR_FACE);
  const parts = [
    [turn(extrude(circle(0, 0, R), [circle(0, 0, R * 0.82)], -9, 11)), nickel],
    [turn(extrude(circle(0, 0, R * 0.83), [circle(0, 0, R * 0.3)], -8, 10)), ivory],
    [turn(cylinder({radius: R * 0.83, height: 2, segments: 32, center: [0, -9, 0]})), recess],
    [turn(extrude(circle(0, 0, R * 0.5), [circle(0, 0, R * 0.26)], 1, 7)), nickel],
    [turn(cylinder({radius: R * 0.11, height: 5, segments: 32, center: [0, 3, 0]})), gold]
  ];
  return {object3d: bakeScale(group('q-antenna-connector', bake(parts)), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}
```

- [ ] **Step 4: Write `audio-jack-3p5`**

Create `library/components/audio-jack-3p5/1.0.0/component.json`:

```json
{
  "id": "audio-jack-3p5",
  "version": "1.0.0",
  "status": "draft",
  "family": "3.5 mm audio jack",
  "matingRole": "receptacle",
  "gender": "unknown",
  "pinoutRequired": false,
  "contacts": {"modeled": false},
  "params": {
    "insulator": {"enum": ["line_in", "line_out", "mic_in"]}
  },
  "keying": null,
  "frame": {"origin": "face centre on the rear panel", "insertionAxis": [-1, 0, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-rear", "lib:asus-b650e-max-gaming-wifi-w-side"],
  "provenance": "Ported from the audio branch of e48523c model/build.js rearPort() in registration pixels, scaled by 305/803 mm per px. The insulator colours are build.js colours for LINE_IN, LINE_OUT and MIC_IN. The contacts are not modelled."
}
```

Create `library/components/audio-jack-3p5/1.0.0/mating.mjs`:

```js
// audio-jack-3p5 1.0.0: the audio branch of the e48523c model/build.js rearPort() builder, ported line for line in
// registration pixels and scaled by PX. The 20.102 px face is the audio jacks' w in registration.json.
// Shape tier T1. insulator picks build.js's colour for LINE_IN, LINE_OUT and MIC_IN. The contacts are not modelled.
// build.js authors a rear port with its face in the XZ plane and the outward normal +Y. REAR_FACE is the e48523c
// rear I/O basis, applied to every piece: face X runs along +Z, the outward normal along -X and face Z along -Y.
import {THREE, cylinder, group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, circle, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const REAR_FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0));
const TOWARD_MINUS_X = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const recess = hexMaterial('Recess interior', '#16171a');
const INSULATOR = {line_in: hexMaterial('Line-in insulator', '#548ac2'), line_out: hexMaterial('Line-out insulator', '#94ae79'), mic_in: hexMaterial('Mic-in insulator', '#c76a67')};
const R = 20.102 / 2;
// Bounds in px after REAR_FACE: the shell stands 2 px proud of the face and the recess disc ends 10 px behind it.
const OUTLINE_PX = {min: [-2, -R, -R], max: [10, R, R]};

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    keying: null, outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}
  };
}

export function build({insulator}) {
  const turn = geometry => geometry.applyMatrix4(REAR_FACE);
  const parts = [
    [turn(extrude(circle(0, 0, R), [circle(0, 0, R * 0.82)], -9, 11)), nickel],
    [turn(extrude(circle(0, 0, R * 0.83), [circle(0, 0, R * 0.5)], -8, 10)), INSULATOR[insulator]],
    [turn(cylinder({radius: R * 0.83, height: 2, segments: 32, center: [0, -9, 0]})), recess]
  ];
  return {object3d: bakeScale(group('audio-jack-3p5', bake(parts)), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}
```

- [ ] **Step 5: Write `flashback-button`**

Create `library/components/flashback-button/1.0.0/component.json`:

```json
{
  "id": "flashback-button",
  "version": "1.0.0",
  "status": "draft",
  "family": "BIOS FlashBack button",
  "matingRole": "mount",
  "gender": "unknown",
  "pinoutRequired": false,
  "keying": null,
  "frame": {"origin": "face centre on the rear panel", "insertionAxis": [-1, 0, 0]},
  "supplierParts": [],
  "mates": [],
  "shapeTier": "T1",
  "sources": ["lib:e48523c-asus-build-js", "lib:e48523c-asus-registration", "lib:asus-e25799-manual", "lib:asus-b650e-max-gaming-wifi-w-rear", "lib:asus-b650e-max-gaming-wifi-w-side"],
  "provenance": "Ported from the button branch of e48523c model/build.js rearPort() in registration pixels, scaled by 305/803 mm per px. A contactless mount, because the role list has no control role."
}
```

Create `library/components/flashback-button/1.0.0/mating.mjs`:

```js
// flashback-button 1.0.0: the button branch of the e48523c model/build.js rearPort() builder, ported line for line
// in registration pixels and scaled by PX. The 16.399 x 10.58 px face is BIOS_FLASHBACK's w and d in
// registration.json. Shape tier T1. A contactless mount: the role list has no control role.
// build.js authors a rear port with its face in the XZ plane and the outward normal +Y. REAR_FACE is the e48523c
// rear I/O basis, applied to every piece: face X runs along +Z, the outward normal along -X and face Z along -Y.
import {THREE, group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial, roundedRect} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const REAR_FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0));
const TOWARD_MINUS_X = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const graphite = hexMaterial('Graphite nylon', '#27282c');
const W = 16.399, D = 10.58;
// Bounds in px after REAR_FACE: the W x D bezel and the cap stand 6 px proud of the panel.
const OUTLINE_PX = {min: [-6, -D / 2, -W / 2], max: [0, D / 2, W / 2]};

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}
  };
}

export function build() {
  const turn = geometry => geometry.applyMatrix4(REAR_FACE);
  const parts = [[turn(extrude(roundedRect(0, 0, W, D, 1.1), [], 0, 3)), nickel], [turn(block(0, 4, 0, W * 0.63, 4, D * 0.63)), graphite]];
  return {object3d: bakeScale(group('flashback-button', bake(parts)), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}
```

- [ ] **Step 6: Run the draft check again**

```bash
for c in rj45-jack@1.0.0 q-antenna-connector@1.0.0 audio-jack-3p5@1.0.0 flashback-button@1.0.0; do echo "{\"component\":\"$c\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s);console.log(r.ok?r.result.component+' '+r.result.gates.map(g=>g.id+':'+g.status).join(' ')+' | '+r.result.issues.join(' | '):'error: '+r.error)})"; done
```

Expected, one line per component, with only the three draft-stage issues:
```
rj45-jack@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
q-antenna-connector@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
audio-jack-3p5@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
flashback-button@1.0.0 schema:fail golden:pass renders:fail judgments:fail sources:pass | status is draft; set it to candidate when the version is ready for release | golden/renders.json is missing; run component_render | review.json is missing; record a verdict for every judgment
```

`golden:pass` means that, for every golden parameter combination, the exported GLB matches `expected()`:
- every contact is within 0.01 mm of its cell
- the outline is within 0.01 mm of the vertex bounds
- two builds give identical bytes

`sources:pass` means that every cited `lib:` ID resolves to store bytes with its hash. A golden failure names the combination and the contact or axis; fix the port, not the expectation.

- [ ] **Step 7: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 40, 18, 16, 48, 10, which is 288 in all, as after Task 8. The checks use temporary roots and never load the repository's components.

- [ ] **Step 8: Commit**

```bash
git add library/components/rj45-jack library/components/q-antenna-connector library/components/audio-jack-3p5 library/components/flashback-button
git commit -m "feat: RJ45, Q-Antenna, audio jack and BIOS FlashBack draft components ported from e48523c"
```

### Task 15: Motherboard generator 0.3.0: board outline, holes, body features and the rear shield

The e48523c `build()` drew more than the interfaces. Generator 0.2.0 has none of it yet:
- **`PCB_Artwork`:** the board outline `round(450, 449.5, 642, 803, 7)`, a rectangle with 7 px corners, extruded from -4.2 px to 0, with the 9 mounting holes `circ(x, z, 5.4)` cut through it.
- **`data.relief`:** 60 raised features from `registration.json`: heatsinks, capacitors, packages, the coin cell and the top of the rear I/O cover. Each is an outline extruded to a height, with the front photo on its top. `IO_VRM`, `Upper_VRM` and `Chipset_Sink` are finned: a shrunken core, a fin every 6 px and a 6 px cap.
- **`Rear_stack_<z>`:** six nickel boxes behind the rear ports.
- **`Rear_IO_Shield`:** a 1.6 px plate in the rear plane with 17 port apertures, textured from the rear photo.

The generator stays generic: it takes every number from `part.json`, and Task 16 converts the e48523c values into it. The new `body` fields are all optional, so existing parts build unchanged:

```json
"body": {
  "outlineMm": {"width": 244, "depth": 305, "cornerRadiusMm": 2.6588, "tier": "T1", "sources": ["..."]},
  "thicknessMm": {"value": 1.5953, "tier": "T0", "sources": ["..."]},
  "holes": {"instances": ["ATX_HOLE_1", "..."], "diameterMm": 4.1021, "method": "...", "sources": ["..."]},
  "features": [
    {"id": "Cap_357_175", "outlineMm": [[x, z], "..."], "baseMm": 0, "heightMm": 4.9377, "material": "can", "method": "...", "sources": ["..."]},
    {"id": "IO_VRM", "outlineMm": [[x, z], "..."], "baseMm": 0, "heightMm": 21.6501, "material": "aluminum", "method": "...", "sources": ["..."],
     "fins": {"pitchMm": 2.2790, "thicknessMm": 1.0255, "capMm": 2.2790, "coreScale": [0.94, 0.91], "coreHeightMm": 21.2702}}
  ],
  "rearShield": {"faceXMm": -5.3209, "thicknessMm": 0.6081, "outlineMm": [[z, -y], "..."],
                 "apertures": [{"id": "USB2_1", "outlineMm": [[z, -y], "..."]}], "method": "...", "sources": ["..."]}
}
```

- **Holes** are drilled at the `(x, z)` of the named instances, so a hole can never drift from its mounting-hole instance, and Task 21's ATX rule only has to check the instances.
- **Feature `material`** is one of `aluminum`, `can`, `epoxy` and `nickel`. The generator gives each its e48523c `build.js` colour.
- **The rear plane:** the shield's outline and apertures, and a `rear` view's `boardMm` points, are board `(z, -y)` in millimetres. Seen from behind the board, z runs right and -y runs down, as in the photo, so a correct registration keeps its point order and passes Task 6's mirror check. These are the local `(x, z)` of the rear I/O basis from Task 13. The shield runs from `x = faceXMm`, its outer face, to `faceXMm + thicknessMm`.
- **Photos:** the top photo textures the board top and every feature top. They use two materials, `board-top-photo` and `feature-top-photo`, which share one embedded image. A `rear` view textures the shield's outer face through `rear-shield-photo`. The Task 6 rule, that UVs interpolated inside a face must stay within 1 px of the registration, applies to every photo face.

Three Task 6 review items are folded in:
- Every view UV must be finite, both where `viewUv` computes it and where `body.mjs` assigns it. The zero-dimension gate in `resolveBuild` already covers the case the review found; this is the defensive half.
- `asset.json` sources list every source `part.json` cites, the view photos embedded in `model.glb` among them (`contract.mjs` built its list from five fields only). The build manifest already collected them; both now use `citedSourceIds`.
- A connector with no modelled contacts and no stated keying gets `polarization` `unknown`, not a verified `none`. On the ASUS board, these are the instances of `coin-cell-holder`, `usb-type-e-receptacle`, `q-antenna-connector` and `audio-jack-3p5`.

This was checked in a scratch copy on 2026-12-08 with the e48523c data and the conversion that Task 16 writes down:
- The 17 apertures neither overlap one another nor leave the shield outline.
- Both registrations are affine: `h6 = h7 = 0`, so the interpolation error is 0 px. Their UVs match e48523c's `atlasUV` mapping to 1e-9, in glTF's v-down convention.
- The body, the 66 features and the shield build in 30 ms. They come to 0.9 MB of GLB, and to 6.2 MB with the two photos embedded.

**Files:**
- Modify:
  - `generators/shared/appearance.mjs`: the `rear` target, finite UVs
  - `generators/shared/body.mjs`: `photoTop`, corners and holes, `featureGroup`, `rearShield`
  - `generators/shared/part.mjs`: `FEATURE_MATERIALS`, `citedSourceIds`, `bodyIssues`, the `rear` target check
  - `generators/shared/contract.mjs`: `modelJson` appearance layers, `citedSourceIds` in `assetJson`, unknown polarization
  - `generators/shared/assemble.mjs`: `buildManifest` uses `citedSourceIds`
  - `generators/motherboard/generate.mjs`: version 0.3.0, features, shield, photo materials
- Test: `skills/pc-part-reconstruction/scripts/check-build.mjs`

**Interfaces:**
- Consumes:
  - from Task 5's `library/kernel/profile.mjs`: `rectangle`, `roundedRect`, `circle`, `extrude`, `bake` and `hexMaterial`
  - from Task 6's `appearance.mjs`: `viewUv` and `interpolationError`
  - from Task 2: the unmodelled-contacts contract
- Produces:
  - **`appearance.mjs`:**
    - `APPEARANCE_TARGETS = ['top', 'rear']`
    - the function that `viewUv` returns throws `Appearance UV at (x, z) is not finite; check the registration and the image size`
  - **`body.mjs`:**
    - `boardBody({width, depth, thickness, cornerRadius = 0, holes = [], sideMaterial, top})`, where `holes` is `[{centerMm: [x, z], diameterMm}]`
    - `featureGroup(features, sideMaterials, photo)`: the group `features`, holding the meshes `feature:<id>` and, for finned features, `feature:<id>:fins`
    - `rearShield(shield, sideMaterial, photo)`: the mesh `rear-shield`
    - a non-finite UV throws `Appearance view <id> gives a non-finite UV on <mesh>; check its registration and image size`
  - **`part.mjs`:**
    - `FEATURE_MATERIALS`
    - `citedSourceIds(part): Set<string>`
    - validation of `outlineMm.cornerRadiusMm`, `holes`, `features` and `rearShield`; a `rear` view needs `body.rearShield`
  - **`contract.mjs`:** `modelJson({generator, appearance})`. The appearance layer lists `body`, then `features` and `rear-shield` when present.
  - **`generate.mjs`:** `generator.version` is `'0.3.0'`. The materials are:
    - photos: `board-top-photo`, `feature-top-photo` and `rear-shield-photo`
    - sides: `machined-aluminum`, `capacitor-sleeve`, `package-encapsulant` and `nickel-plating`
  - Task 16 writes the ASUS body in this form, and Task 17 views it.

The steps are six red-green pairs. The first five add their test immediately before the final `console.log` line, so each new failure shows after the earlier tests' `PASS` lines.

- [ ] **Step 1: Write the failing finite-UV test**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, add this line directly after the line `import {homography, projectPoint, viewUv} from '../../../generators/shared/appearance.mjs';`:

```js
import {boardBody} from '../../../generators/shared/body.mjs';
```

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, insert immediately before the final `console.log(passed + ' generator and build tests passed; all parts, components and sources are synthetic.');` line:

```js
await test('View UVs must be finite wherever they are assigned', async () => {
  const uv = viewUv(syntheticAppearance().views[0].registration, {width: 0, height: 32});
  assert.throws(() => uv(60, 50), /Appearance UV at \(60, 50\) is not finite; check the registration and the image size/);
  const side = material('SYNTHETIC side', [0.1, 0.1, 0.1]), photo = material('SYNTHETIC photo', [1, 1, 1]);
  const top = {material: photo, uv: () => [Number.NaN, 0], viewId: 'top-photo'};
  assert.throws(() => boardBody({width: 120, depth: 100, thickness: 1.6, sideMaterial: side, top}), /Appearance view top-photo gives a non-finite UV on body; check its registration and image size/);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 48 `PASS` lines, then `AssertionError [ERR_ASSERTION]: Missing expected exception.`; exit code 1. `viewUv` returns `[Infinity, ...]` for a zero-width image instead of throwing.

- [ ] **Step 2: Refuse non-finite UVs, and move the photo-face split into `photoTop`**

The top-cap split and the interpolation check from Task 6 move into `photoTop`, so the feature tops and the shield face can share them. `boardBody` keeps its behaviour.

In `generators/shared/appearance.mjs`, replace:

```js
// UVs for one registered view: (x, z) on the target plane in mm -> [u, v] in glTF convention (origin at the
// image's top-left corner, v down). image is {width, height} in pixels.
export function viewUv(registration, image) {
  const h = homography(registration.boardMm, registration.imagePx);
  return (x, z) => {
    const [px, py] = projectPoint(h, [x, z]);
    return [px / image.width, py / image.height];
  };
}
```

with:

```js
// UVs for one registered view: a target-plane point (x, z) in mm -> [u, v] in glTF convention (origin at the
// image's top-left corner, v down). image is {width, height} in pixels. A UV that is not finite is refused.
export function viewUv(registration, image) {
  const h = homography(registration.boardMm, registration.imagePx);
  return (x, z) => {
    const [px, py] = projectPoint(h, [x, z]);
    const uv = [px / image.width, py / image.height];
    if (!uv.every(Number.isFinite)) throw Error('Appearance UV at (' + x + ', ' + z + ') is not finite; check the registration and the image size');
    return uv;
  };
}
```

Replace the whole of `generators/shared/body.mjs` with:

```js
// Board bodies in the board frame: millimetres, the top surface at y = 0, +Y the board normal.
import {mesh} from '../../library/kernel/geometry.mjs';
import {rectangle, extrude} from '../../library/kernel/profile.mjs';
import {interpolationError} from './appearance.mjs';

// One extruded mesh whose top cap may carry a photo. extrude() puts both caps in group 0, the bottom cap first, and
// the side walls in group 1. With photo = {material, uv, viewId, image}, the top cap takes photo.material and the
// bottom cap and sides keep sideMaterial. Every UV must be finite. When the image size is known, the UVs a triangle
// interpolates must stay within 1 px of the registration; a perspective registration would render incorrectly.
function photoTop(name, geometry, sideMaterial, photo) {
  if (!photo) return mesh(name, geometry, sideMaterial);
  for (const value of geometry.attributes.uv.array) {
    if (!Number.isFinite(value)) throw Error('Appearance view ' + photo.viewId + ' gives a non-finite UV on ' + name + '; check its registration and image size');
  }
  const [caps, sides] = geometry.groups, half = caps.count / 2;
  if (photo.image) {
    const err = interpolationError(geometry.attributes.position.array, geometry.attributes.uv.array, geometry.index?.array ?? null, caps.start + half, half, photo.uv, photo.image);
    if (err > 1) throw Error('Appearance view ' + photo.viewId + ' needs perspective: its texture would be off by ' + err.toFixed(1) + ' px inside faces (limit 1 px); register a rectified or orthographic photo');
  }
  geometry.clearGroups();
  geometry.addGroup(caps.start, half, 1);
  geometry.addGroup(caps.start + half, half, 0);
  geometry.addGroup(sides.start, sides.count, 1);
  return mesh(name, geometry, [photo.material, sideMaterial]);
}

// The board outline extruded from y = -thickness to y = 0 as one mesh named 'body'. With top = {material, uv, viewId,
// image}, the top face carries the photo.
export function boardBody({width, depth, thickness, sideMaterial, top = null}) {
  return photoTop('body', extrude(rectangle(width / 2, depth / 2, width, depth), [], -thickness, thickness, top?.uv ?? null), sideMaterial, top);
}
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `49 generator and build tests passed; all parts, components and sources are synthetic.`

- [ ] **Step 3: Write the failing outline and holes test**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, add this line directly after the line `import {boardBody} from '../../../generators/shared/body.mjs';`:

```js
import {roundedRect, circle} from '../../../library/kernel/profile.mjs';
```

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, insert immediately before the final `console.log(passed + ' generator and build tests passed; all parts, components and sources are synthetic.');` line:

```js
// SYNTHETIC body parts for the 120 x 100 mm test board, and helpers for reading them back.
const syntheticHoles = (sources = ['manual']) => ({instances: ['MH1', 'MH2'], diameterMm: 3.2, method: 'SYNTHETIC drill table', sources});
const buildWith = (part, images = new Map()) => generate({part, partSha256: 'f'.repeat(64), sources: SYNTHETIC_RECEIPTS, components, images});
const partIssues = part => validatePart(part, {kind: 'motherboard', sources: SYNTHETIC_RECEIPTS, components}).join('; ');
const boundsMm = (geometry, name) => {
  const box = bounds(geometry.vertices(geometry.byName.get(name)));
  return [...box.min, ...box.max].map(v => v * 1000);
};
const shoelace = points => Math.abs(points.reduce((sum, [x, z], i) => sum + x * points[(i + 1) % points.length][1] - points[(i + 1) % points.length][0] * z, 0)) / 2;
const triangleArea = ([a, b, c]) => {
  const [ux, uz, vx, vz] = [b[0] - a[0], b[2] - a[2], c[0] - a[0], c[2] - a[2]].map(v => v * 1000);
  return Math.abs(ux * vz - uz * vx) / 2;
};

await test('The board outline takes rounded corners and holes drilled at named instances, and refuses holes off the board', async () => {
  const part = syntheticPart();
  part.body.outlineMm.cornerRadiusMm = 3;
  part.body.holes = syntheticHoles();
  assert.equal(partIssues(part), '');
  const geometry = readGeometry((await buildWith(part))['model.glb']);
  near(boundsMm(geometry, 'body'), [0, -1.6, 0, 120, 0, 100], 1e-4);
  // The top face is the rounded outline less two 32-sided holes of radius 1.6 mm, one at each instance's (x, z).
  const body = geometry.byName.get('body');
  const topFace = geometry.triangles(body).filter(t => t.vertices.every(v => Math.abs(v[1]) < 1e-9));
  near([topFace.reduce((sum, t) => sum + triangleArea(t.vertices), 0)], [shoelace(roundedRect(60, 50, 120, 100, 3)) - 2 * shoelace(circle(0, 0, 1.6))], 0.01);
  for (const [x, z] of [[5, 5], [115, 95]]) {
    const distances = geometry.vertices(body).map(v => Math.hypot(v[0] * 1000 - x, v[2] * 1000 - z));
    assert.ok(distances.every(d => d > 1.6 - 1e-4), 'a body vertex lies inside the hole at ' + x + ', ' + z);
    assert.ok(distances.some(d => Math.abs(d - 1.6) < 1e-4), 'no hole wall at ' + x + ', ' + z);
  }
  const issues = edit => {
    const edited = structuredClone(part);
    edit(edited.body);
    return partIssues(edited);
  };
  assert.match(issues(b => (b.outlineMm.cornerRadiusMm = 50)), /body\.outlineMm\.cornerRadiusMm must be at least 0 and less than half the width and the depth/);
  assert.match(issues(b => (b.holes.instances = ['MH9'])), /body\.holes names unknown instance MH9/);
  assert.match(issues(b => (b.holes.instances = ['MH1', 'MH1'])), /body\.holes\.instances must not repeat an instance/);
  assert.match(issues(b => (b.holes.diameterMm = 12)), /body\.holes: the hole at MH1 runs off the board outline/);
  assert.match(issues(b => (b.holes.diameterMm = 0)), /body\.holes\.diameterMm must be positive/);
  assert.match(issues(b => delete b.holes.method), /body\.holes\.method must say how the holes were measured/);
  assert.match(issues(b => (b.holes.sources = [])), /body\.holes\.sources needs at least one source receipt ID/);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 49 `PASS` lines, then `AssertionError [ERR_ASSERTION]: expected 11976.055838498934 but got 11999.99991059303`; exit code 1. The body is still a full 120 x 100 mm rectangle.

- [ ] **Step 4: Validate and build rounded corners and drilled holes**

In `generators/shared/part.mjs`, directly after the line `const point2 = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);`, add:

```js
const outline = (v, min = 3) => Array.isArray(v) && v.length >= min && v.every(point2);
const described = v => typeof v === 'string' && v.trim() !== '';
```

In `generators/shared/part.mjs`, directly before the line `// sources: job receipts [{id, ...}]. components: Map ref -> resolved component ({component, mating, ...}).`, add:

```js
// The optional body parts. cited(list, where) reports a missing or unknown source receipt.
function bodyIssues(body, instances, cited) {
  const issues = [];
  // outlineMm.cornerRadiusMm rounds the four corners.
  const {width, depth, cornerRadiusMm} = body?.outlineMm ?? {};
  if (cornerRadiusMm !== undefined && !(Number.isFinite(cornerRadiusMm) && cornerRadiusMm >= 0 && cornerRadiusMm < Math.min(width, depth) / 2)) {
    issues.push('body.outlineMm.cornerRadiusMm must be at least 0 and less than half the width and the depth');
  }
  // holes: drilled at the (x, z) of named instances, inside the outline.
  const holes = body?.holes;
  if (holes !== undefined) {
    if (!positive(holes?.diameterMm)) issues.push('body.holes.diameterMm must be positive');
    if (!described(holes?.method)) issues.push('body.holes.method must say how the holes were measured');
    cited(holes?.sources, 'body.holes.sources');
    const byId = new Map((Array.isArray(instances) ? instances : []).map(i => [i?.id, i]));
    if (!Array.isArray(holes?.instances) || !holes.instances.length) issues.push('body.holes.instances must name at least one instance');
    else if (new Set(holes.instances).size !== holes.instances.length) issues.push('body.holes.instances must not repeat an instance');
    for (const id of Array.isArray(holes?.instances) ? holes.instances : []) {
      const position = byId.get(id)?.placement?.positionMm;
      if (!finite3(position)) {
        issues.push('body.holes names unknown instance ' + id);
        continue;
      }
      const r = holes.diameterMm / 2;
      if (positive(r) && (position[0] - r < 0 || position[0] + r > width || position[2] - r < 0 || position[2] + r > depth)) issues.push('body.holes: the hole at ' + id + ' runs off the board outline');
    }
  }
  return issues;
}
```

In `generators/shared/part.mjs`, directly before the line `issues.push(...appearanceIssues(part.appearance, sources));`, add:

```js
  issues.push(...bodyIssues(part.body, part.instances, cited));
```

In `generators/shared/body.mjs`, replace `import {rectangle, extrude} from '../../library/kernel/profile.mjs';` with `import {rectangle, roundedRect, circle, extrude} from '../../library/kernel/profile.mjs';`.

In `generators/shared/body.mjs`, replace:

```js
// The board outline extruded from y = -thickness to y = 0 as one mesh named 'body'. With top = {material, uv, viewId,
// image}, the top face carries the photo.
export function boardBody({width, depth, thickness, sideMaterial, top = null}) {
  return photoTop('body', extrude(rectangle(width / 2, depth / 2, width, depth), [], -thickness, thickness, top?.uv ?? null), sideMaterial, top);
}
```

with:

```js
// The board outline, with optional rounded corners and drilled holes, extruded from y = -thickness to y = 0 as one
// mesh named 'body'. holes: [{centerMm: [x, z], diameterMm}], each a 32-sided circle as in e48523c build.js circ().
// With top = {material, uv, viewId, image}, the top face carries the photo.
export function boardBody({width, depth, thickness, cornerRadius = 0, holes = [], sideMaterial, top = null}) {
  const outline = cornerRadius > 0 ? roundedRect(width / 2, depth / 2, width, depth, cornerRadius) : rectangle(width / 2, depth / 2, width, depth);
  const drilled = holes.map(({centerMm: [x, z], diameterMm}) => circle(x, z, diameterMm / 2));
  return photoTop('body', extrude(outline, drilled, -thickness, thickness, top?.uv ?? null), sideMaterial, top);
}
```

In `generators/motherboard/generate.mjs`, replace:

```js
  const {width, depth} = part.body.outlineMm;
  const thickness = part.body.thicknessMm.value;
  const view = (part.appearance?.views ?? []).find(v => v.target === 'top');
  const image = view ? images.get(view.source) : null;
  if (view && !image) throw Error('Appearance view ' + view.id + ' needs the image bytes of source ' + view.source);
  const body = boardBody({width, depth, thickness, sideMaterial: solderMask, top: view ? {material: topPhoto, uv: viewUv(view.registration, image), viewId: view.id, image} : null});
```

with:

```js
  const {width, depth, cornerRadiusMm = 0} = part.body.outlineMm;
  const thickness = part.body.thicknessMm.value;
  const view = (part.appearance?.views ?? []).find(v => v.target === 'top');
  const image = view ? images.get(view.source) : null;
  if (view && !image) throw Error('Appearance view ' + view.id + ' needs the image bytes of source ' + view.source);
  const placed = new Map(part.instances.map(i => [i.id, i.placement.positionMm]));
  const holes = (part.body.holes?.instances ?? []).map(id => ({centerMm: [placed.get(id)[0], placed.get(id)[2]], diameterMm: part.body.holes.diameterMm}));
  const body = boardBody({width, depth, thickness, cornerRadius: cornerRadiusMm, holes, sideMaterial: solderMask, top: view ? {material: topPhoto, uv: viewUv(view.registration, image), viewId: view.id, image} : null});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `50 generator and build tests passed; all parts, components and sources are synthetic.`

- [ ] **Step 5: Write the failing body-features test**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, insert immediately before the final `console.log(passed + ' generator and build tests passed; all parts, components and sources are synthetic.');` line:

```js
const syntheticFeatures = () => [
  {id: 'BLOCK1', outlineMm: [[70, 40], [90, 40], [90, 60], [70, 60]], baseMm: 0, heightMm: 4, material: 'epoxy', method: 'SYNTHETIC outline', sources: ['front']},
  {id: 'SINK1', outlineMm: [[20, 60], [50, 60], [50, 90], [20, 90]], baseMm: 0, heightMm: 10, material: 'aluminum', method: 'SYNTHETIC outline', sources: ['front'],
    fins: {pitchMm: 2, thicknessMm: 0.5, capMm: 3, coreScale: [0.9, 0.8], coreHeightMm: 9}}
];
const materialsOf = (gltf, name) => gltf.meshes[gltf.nodes.find(n => n.name === name).mesh].primitives.map(p => gltf.materials[p.material].name);
const primitive = (gltf, name, index) => gltf.meshes[gltf.nodes.find(n => n.name === name).mesh].primitives[index];

await test('Body features rise from the board with material sides, photo tops and optional fins', async () => {
  const part = {...syntheticPart(), appearance: syntheticAppearance()};
  part.body.features = syntheticFeatures();
  assert.equal(partIssues(part), '');
  const files = await buildWith(part, syntheticImages('front'));
  const {gltf, bin} = readGlb(files['model.glb']);
  const geometry = readGeometry(files['model.glb']);
  near(boundsMm(geometry, 'feature:BLOCK1'), [70, 0, 40, 90, 4, 60], 1e-4);
  near(boundsMm(geometry, 'feature:SINK1'), [20, 7, 60, 50, 10, 90], 1e-4);
  // SINK1's core is its outline scaled by 0.9 and 0.8 about the vertex average (35, 75), 9 mm tall; fins sit at 2, 4 and 6 mm.
  const fins = geometry.vertices(geometry.byName.get('feature:SINK1:fins')).map(v => v.map(c => c * 1000));
  assert.deepEqual([...new Set(fins.map(v => Math.round(v[1] * 1000) / 1000))].sort((a, b) => a - b), [0, 2, 2.5, 4, 4.5, 6, 6.5, 9]);
  const coreTop = bounds(fins.filter(v => Math.abs(v[1] - 9) < 1e-4));
  near([...coreTop.min, ...coreTop.max], [21.5, 9, 63, 48.5, 9, 87], 1e-4);
  assert.deepEqual(materialsOf(gltf, 'feature:BLOCK1'), ['package-encapsulant', 'feature-top-photo', 'package-encapsulant']);
  assert.deepEqual(materialsOf(gltf, 'feature:SINK1:fins'), ['machined-aluminum']);
  // The front photo is embedded once and shared by the board top and the feature tops, which take the same UVs.
  assert.equal(gltf.images.length, 1);
  for (const name of ['board-top-photo', 'feature-top-photo']) assert.deepEqual(gltf.materials.find(m => m.name === name).pbrMetallicRoughness.baseColorTexture, {index: 0});
  const top = primitive(gltf, 'feature:BLOCK1', 1), positions = readAccessor(gltf, bin, top.attributes.POSITION), uvs = readAccessor(gltf, bin, top.attributes.TEXCOORD_0);
  for (const index of readAccessor(gltf, bin, top.indices)) {
    const [x, y, z] = positions[index].map(v => v * 1000);
    near([y], [4], 1e-5);
    near(uvs[index], [(2 + (28 * x) / 120) / 32, (4 + (24 * z) / 100) / 32], 1e-6);
  }
  assert.deepEqual(parsed(files)['model.json'].layers, {appearance: ['body', 'features'], interfaces: ['interfaces']});
  // Without a photo a feature keeps its material on every face.
  const plain = syntheticPart();
  plain.body.features = syntheticFeatures();
  assert.deepEqual(materialsOf(readGlb((await buildWith(plain))['model.glb']).gltf, 'feature:BLOCK1'), ['package-encapsulant']);
  const issues = edit => {
    const edited = structuredClone(part);
    edit(edited.body.features);
    return partIssues(edited);
  };
  assert.match(issues(f => (f[0].material = 'chrome')), /body\.features\[0\] BLOCK1: material must be one of aluminum, can, epoxy, nickel/);
  assert.match(issues(f => (f[1].id = 'BLOCK1')), /body\.features\[1\] BLOCK1: duplicate feature id/);
  assert.match(issues(f => f[0].outlineMm.splice(2)), /body\.features\[0\] BLOCK1: outlineMm needs at least three \[x, z\] points/);
  assert.match(issues(f => (f[0].heightMm = 0)), /body\.features\[0\] BLOCK1: baseMm must be a number and heightMm positive/);
  assert.match(issues(f => (f[1].fins.capMm = 10)), /body\.features\[1\] SINK1: fins need positive pitchMm, thicknessMm below pitchMm, capMm below heightMm/);
  assert.match(issues(f => delete f[0].method), /body\.features\[0\] BLOCK1: method must say how the feature was measured/);
  assert.match(issues(f => (f[0].sources = ['synthetic-missing'])), /body\.features\[0\] BLOCK1\.sources cites unknown source receipt synthetic-missing/);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 50 `PASS` lines, then `TypeError: Cannot read properties of undefined (reading 'mesh')` from `glb-reader.mjs`, because the GLB has no node `feature:BLOCK1`; exit code 1.

- [ ] **Step 6: Validate and build body features**

`generate.mjs` is rewritten here: it collects the appearance nodes and their photo textures in lists, which Step 8 extends with the shield. The version stays 0.2.0 until Step 12.

In `generators/shared/part.mjs`, directly after the line `export const SIDES = ['top', 'bottom'];`, add:

```js
// The side materials a body feature may name; the generator maps each to its e48523c build.js colour.
export const FEATURE_MATERIALS = ['aluminum', 'can', 'epoxy', 'nickel'];
```

In `generators/shared/part.mjs`, directly before the line `// The optional body parts. cited(list, where) reports a missing or unknown source receipt.`, add:

```js
const finsValid = (fins, height) =>
  positive(fins?.pitchMm) && positive(fins?.thicknessMm) && fins.thicknessMm < fins.pitchMm && positive(fins?.capMm) && fins.capMm < height &&
  positive(fins?.coreHeightMm) && fins.coreHeightMm <= height &&
  Array.isArray(fins?.coreScale) && fins.coreScale.length === 2 && fins.coreScale.every(s => Number.isFinite(s) && s > 0 && s <= 1);
```

In `generators/shared/part.mjs`, inside `bodyIssues`, directly before its final `  return issues;`, add:

```js
  // features: raised board features with board (x, z) outlines.
  const features = body?.features;
  if (features !== undefined && !Array.isArray(features)) issues.push('body.features must be a list');
  const featureIds = new Set();
  for (const [index, feature] of (Array.isArray(features) ? features : []).entries()) {
    const where = 'body.features[' + index + ']' + (typeof feature?.id === 'string' ? ' ' + feature.id : '');
    if (typeof feature?.id !== 'string' || !INSTANCE_ID.test(feature.id)) issues.push(where + ': id must match ' + INSTANCE_ID);
    else if (featureIds.has(feature.id)) issues.push(where + ': duplicate feature id');
    featureIds.add(feature?.id);
    if (!outline(feature?.outlineMm)) issues.push(where + ': outlineMm needs at least three [x, z] points');
    if (!Number.isFinite(feature?.baseMm) || !positive(feature?.heightMm)) issues.push(where + ': baseMm must be a number and heightMm positive');
    if (!FEATURE_MATERIALS.includes(feature?.material)) issues.push(where + ': material must be one of ' + FEATURE_MATERIALS.join(', '));
    if (feature?.fins !== undefined && !finsValid(feature.fins, feature.heightMm)) {
      issues.push(where + ': fins need positive pitchMm, thicknessMm below pitchMm, capMm below heightMm, coreHeightMm up to heightMm and coreScale [x, z] in (0, 1]');
    }
    if (!described(feature?.method)) issues.push(where + ': method must say how the feature was measured');
    cited(feature?.sources, where + '.sources');
  }
```

In `generators/shared/body.mjs`, replace `// Board bodies in the board frame:` with `// Board bodies and board-level features in the board frame:`.

In `generators/shared/body.mjs`, replace `import {mesh} from '../../library/kernel/geometry.mjs';` with `import {mesh, group} from '../../library/kernel/geometry.mjs';`.

In `generators/shared/body.mjs`, replace `import {rectangle, roundedRect, circle, extrude} from` with `import {rectangle, roundedRect, circle, extrude, bake} from`.

Append to the end of `generators/shared/body.mjs`:

```js

// Board features: heatsinks, capacitors, packages and the rear I/O stack. Each is its outline extruded from baseMm
// to baseMm + heightMm as mesh 'feature:<id>', with sideMaterials[material] on its sides and the photo on its top
// cap when one is given. A finned feature follows e48523c build.js: mesh 'feature:<id>' is only the top capMm, and
// mesh 'feature:<id>:fins' holds a core (the outline scaled about its vertex average by coreScale, coreHeightMm
// tall) and full-outline fins thicknessMm thick at every pitchMm above the base, below the cap.
export function featureGroup(features, sideMaterials, photo = null) {
  const nodes = [];
  for (const feature of features) {
    const side = sideMaterials[feature.material], outline = feature.outlineMm, name = 'feature:' + feature.id;
    if (!feature.fins) {
      nodes.push(photoTop(name, extrude(outline, [], feature.baseMm, feature.heightMm, photo?.uv ?? null), side, photo));
      continue;
    }
    const {pitchMm, thicknessMm, capMm, coreScale: [sx, sz], coreHeightMm} = feature.fins;
    const cx = outline.reduce((sum, p) => sum + p[0], 0) / outline.length;
    const cz = outline.reduce((sum, p) => sum + p[1], 0) / outline.length;
    const core = outline.map(([x, z]) => [cx + (x - cx) * sx, cz + (z - cz) * sz]);
    const pieces = [[extrude(core, [], feature.baseMm, coreHeightMm), side]];
    for (let k = 1; k * pitchMm < feature.heightMm - capMm - 1e-9; k++) pieces.push([extrude(outline, [], feature.baseMm + k * pitchMm, thicknessMm), side]);
    const [fins] = bake(pieces);
    fins.name = name + ':fins';
    nodes.push(fins, photoTop(name, extrude(outline, [], feature.baseMm + feature.heightMm - capMm, capMm, photo?.uv ?? null), side, photo));
  }
  return group('features', nodes);
}
```

In `generators/shared/contract.mjs`, replace:

```js
export function modelJson({generator}) {
  return {glb: 'model.glb', units: 'metres', layers: {appearance: ['body'], interfaces: ['interfaces']}, formatReport: 'format.json', generator};
}
```

with:

```js
// appearance: the names of the appearance-layer nodes, the board body first.
export function modelJson({generator, appearance = ['body']}) {
  return {glb: 'model.glb', units: 'metres', layers: {appearance, interfaces: ['interfaces']}, formatReport: 'format.json', generator};
}
```

Replace the whole of `generators/motherboard/generate.mjs` with:

```js
// Motherboard generator: the PCB body (outline, corners and drilled holes), raised board features and the placed
// component instances. A registered 'top' photo textures the board top and the feature tops, and its bytes are
// embedded in the GLB unchanged.
// Pure: same inputs give the same bytes. part_build resolves components, source receipts and image bytes beforehand.
import {material, group} from '../../library/kernel/geometry.mjs';
import {hexMaterial} from '../../library/kernel/profile.mjs';
import {exportGlb} from '../shared/glb-export.mjs';
import {embedImages} from '../shared/glb-images.mjs';
import {viewUv} from '../shared/appearance.mjs';
import {boardBody, featureGroup} from '../shared/body.mjs';
import {validatePart} from '../shared/part.mjs';
import {assembleInstances, buildManifest, jsonBytes} from '../shared/assemble.mjs';
import {assetId, assetJson, inventoryJson, modelJson} from '../shared/contract.mjs';

export const generator = {id: 'motherboard', version: '0.2.0'};

const solderMask = material('pcb-solder-mask', [0.05, 0.22, 0.12], 0, 0.6);
// The photos supply the colour, so photo materials are white; metalness and roughness follow e48523c build.js
// mapped(): the board top and the feature tops.
const topPhoto = material('board-top-photo', [1, 1, 1], 0, 0.69);
const featurePhoto = material('feature-top-photo', [1, 1, 1], 0.09, 0.69);
// Feature side materials by part.json name, in the e48523c build.js colours.
const SIDE_MATERIALS = {
  aluminum: hexMaterial('machined-aluminum', '#c7c8ca', 0.43, 0.39),
  can: hexMaterial('capacitor-sleeve', '#999fa4', 0.4, 0.39),
  epoxy: hexMaterial('package-encapsulant', '#414248'),
  nickel: hexMaterial('nickel-plating', '#b7b7ba', 0.48, 0.37)
};

// input: {part, partSha256, sources: job receipts, components: Map ref -> resolved component,
//         images: Map receipt ID -> {bytes, mimeType, width, height} for every appearance view source}
// Returns the five output files as bytes, keyed by job-relative name.
export async function generate({part, partSha256, sources, components, images = new Map()}) {
  const issues = validatePart(part, {kind: 'motherboard', sources, components});
  if (issues.length) throw Error('part.json is invalid: ' + issues.join('; '));
  const photo = (target, photoMaterial) => {
    const view = (part.appearance?.views ?? []).find(v => v.target === target);
    if (!view) return null;
    const image = images.get(view.source);
    if (!image) throw Error('Appearance view ' + view.id + ' needs the image bytes of source ' + view.source);
    return {material: photoMaterial, uv: viewUv(view.registration, image), viewId: view.id, image};
  };
  const top = photo('top', topPhoto);
  const {width, depth, cornerRadiusMm = 0} = part.body.outlineMm;
  const placed = new Map(part.instances.map(i => [i.id, i.placement.positionMm]));
  const holes = (part.body.holes?.instances ?? []).map(id => ({centerMm: [placed.get(id)[0], placed.get(id)[2]], diameterMm: part.body.holes.diameterMm}));
  const nodes = [boardBody({width, depth, thickness: part.body.thicknessMm.value, cornerRadius: cornerRadiusMm, holes, sideMaterial: solderMask, top})];
  const features = part.body.features ?? [];
  if (features.length) nodes.push(featureGroup(features, SIDE_MATERIALS, top && {...top, material: featurePhoto}));
  const {layer, instances} = assembleInstances({part, components});
  const glb = await exportGlb(group(assetId(part), [...nodes, layer]));
  const textures = [];
  const texture = (photoMaterial, image) => textures.push({material: photoMaterial.name, mimeType: image.mimeType, bytes: image.bytes});
  if (top) texture(topPhoto, top.image);
  if (top && features.length) texture(featurePhoto, top.image);
  const files = {
    'model.glb': textures.length ? embedImages(glb, textures) : glb,
    'asset.json': jsonBytes(assetJson({part, sources, instances})),
    'inventory.json': jsonBytes(inventoryJson(part)),
    'model.json': jsonBytes(modelJson({generator, appearance: nodes.map(node => node.name)}))
  };
  files['build-manifest.json'] = jsonBytes(buildManifest({generator, partSha256, part, sources, components, files}));
  return files;
}
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `51 generator and build tests passed; all parts, components and sources are synthetic.`

- [ ] **Step 7: Write the failing rear-shield test**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, insert immediately before the final `console.log(passed + ' generator and build tests passed; all parts, components and sources are synthetic.');` line:

```js
const syntheticShield = (sources = ['rear']) => ({
  faceXMm: -2, thicknessMm: 0.5, outlineMm: [[10, -12], [90, -12], [90, 2], [10, 2]],
  apertures: [{id: 'J1', outlineMm: [[20, -8], [30, -8], [30, -2], [20, -2]]}], method: 'SYNTHETIC shield outline', sources
});
const syntheticRearView = () => ({
  id: 'rear-photo', source: 'rear', target: 'rear', method: 'SYNTHETIC: shield corners picked in the synthetic rear photo',
  registration: {imagePx: [[2, 8], [30, 8], [30, 24], [2, 24]], boardMm: [[10, -12], [90, -12], [90, 2], [10, 2]]}
});

await test('A rear view textures the outer face of the rear I/O shield, which has the port apertures cut through it', async () => {
  const part = {...syntheticPart(), appearance: {views: [syntheticRearView()]}};
  part.body.rearShield = syntheticShield();
  assert.equal(partIssues(part), '');
  const files = await buildWith(part, syntheticImages('rear'));
  const {gltf, bin} = readGlb(files['model.glb']);
  near(boundsMm(readGeometry(files['model.glb']), 'rear-shield'), [-2, -2, 10, -1.5, 12, 90], 1e-4);
  assert.deepEqual(materialsOf(gltf, 'rear-shield'), ['nickel-plating', 'rear-shield-photo', 'nickel-plating']);
  // The outer face lies at x = faceXMm and maps (z, -y) through the registration: z 10..90 -> 2..30 px, -y -12..2 -> 8..24 px of 32.
  const face = primitive(gltf, 'rear-shield', 1), positions = readAccessor(gltf, bin, face.attributes.POSITION), uvs = readAccessor(gltf, bin, face.attributes.TEXCOORD_0);
  const outer = [];
  for (const index of readAccessor(gltf, bin, face.indices)) {
    const [x, y, z] = positions[index].map(v => v * 1000);
    near([x], [-2], 1e-5);
    near(uvs[index], [(2 + (28 * (z - 10)) / 80) / 32, (8 + (16 * (12 - y)) / 14) / 32], 1e-6);
    outer.push([z, -y]);
  }
  // Aperture J1 (z 20..30, -y -8..-2) is open: its corners are on the face and no face vertex lies inside it.
  for (const [s, t] of [[20, -8], [30, -8], [30, -2], [20, -2]]) assert.ok(outer.some(p => Math.hypot(p[0] - s, p[1] - t) < 1e-4), 'aperture corner ' + s + ', ' + t);
  assert.ok(outer.every(([s, t]) => !(s > 20 + 1e-4 && s < 30 - 1e-4 && t > -8 + 1e-4 && t < -2 - 1e-4)));
  assert.deepEqual(parsed(files)['model.json'].layers, {appearance: ['body', 'rear-shield'], interfaces: ['interfaces']});
  // With a top view as well, the front and rear photos are two images.
  const both = {...part, appearance: {views: [...syntheticAppearance().views, syntheticRearView()]}};
  assert.equal(readGlb((await buildWith(both, new Map([...syntheticImages('front'), ...syntheticImages('rear')])))['model.glb']).gltf.images.length, 2);
  // A keystone registration of the rear photo is refused, as for the top photo.
  const keystone = structuredClone(part);
  keystone.appearance.views[0].registration.imagePx = [[14, 8], [18, 8], [30, 24], [2, 24]];
  await assert.rejects(buildWith(keystone, syntheticImages('rear')), /Appearance view rear-photo needs perspective/);
  const issues = edit => {
    const edited = structuredClone(part);
    edit(edited);
    return partIssues(edited);
  };
  assert.match(issues(p => delete p.body.rearShield), /appearance\.views\[0\] rear-photo: target rear needs body\.rearShield/);
  assert.match(issues(p => p.body.rearShield.apertures.push(structuredClone(p.body.rearShield.apertures[0]))), /body\.rearShield\.apertures\[1\] J1: duplicate aperture id/);
  assert.match(issues(p => (p.body.rearShield.thicknessMm = 0)), /body\.rearShield needs a faceXMm, a positive thicknessMm and an outlineMm of at least three \[z, -y\] points/);
  assert.match(issues(p => (p.body.rearShield.sources = ['synthetic-missing'])), /body\.rearShield\.sources cites unknown source receipt synthetic-missing/);
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 51 `PASS` lines, then `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` with `+ 'appearance.views[0] rear-photo: target must be one of top'` and `- ''`; exit code 1.

- [ ] **Step 8: Add the rear target and build the rear shield**

In `generators/shared/appearance.mjs`, replace:

```js
// The surfaces a view may project onto: 'top' is the board top face, in board (x, z) millimetres.
export const APPEARANCE_TARGETS = ['top'];
```

with:

```js
// The surfaces a view may project onto, each with its plane coordinates in millimetres:
// - 'top', the board top face, in board (x, z);
// - 'rear', the outer face of body.rearShield, in board (z, -y). Seen from behind the board, z runs right and -y runs
//   down, as in the photo. These are the local (x, z) of the e48523c rear I/O basis.
export const APPEARANCE_TARGETS = ['top', 'rear'];
```

In `generators/shared/part.mjs`, inside `bodyIssues`, directly before its final `  return issues;`, add:

```js
  // rearShield: the rear I/O plate, with rear-plane (z, -y) outlines.
  const shield = body?.rearShield;
  if (shield !== undefined) {
    if (!Number.isFinite(shield?.faceXMm) || !positive(shield?.thicknessMm) || !outline(shield?.outlineMm)) {
      issues.push('body.rearShield needs a faceXMm, a positive thicknessMm and an outlineMm of at least three [z, -y] points');
    }
    if (!Array.isArray(shield?.apertures)) issues.push('body.rearShield.apertures must be a list');
    const apertureIds = new Set();
    for (const [index, aperture] of (Array.isArray(shield?.apertures) ? shield.apertures : []).entries()) {
      const where = 'body.rearShield.apertures[' + index + ']' + (typeof aperture?.id === 'string' ? ' ' + aperture.id : '');
      if (typeof aperture?.id !== 'string' || !INSTANCE_ID.test(aperture.id)) issues.push(where + ': id must match ' + INSTANCE_ID);
      else if (apertureIds.has(aperture.id)) issues.push(where + ': duplicate aperture id');
      apertureIds.add(aperture?.id);
      if (!outline(aperture?.outlineMm)) issues.push(where + ': outlineMm needs at least three [z, -y] points');
    }
    if (!described(shield?.method)) issues.push('body.rearShield.method must say how the shield was measured');
    cited(shield?.sources, 'body.rearShield.sources');
  }
```

In `generators/shared/part.mjs`, replace `function appearanceIssues(appearance, sources) {` with `function appearanceIssues(appearance, sources, body) {`.

In `generators/shared/part.mjs`, directly after the line `else if (targets.has(view.target)) issues.push(where + ': only one view may project onto ' + view.target);`, add:

```js
    else if (view.target === 'rear' && body?.rearShield === undefined) issues.push(where + ': target rear needs body.rearShield');
```

In `generators/shared/part.mjs`, replace `issues.push(...appearanceIssues(part.appearance, sources));` with `issues.push(...appearanceIssues(part.appearance, sources, part.body));`.

In `generators/shared/body.mjs`, replace `import {mesh, group} from '../../library/kernel/geometry.mjs';` with `import {THREE, mesh, group} from '../../library/kernel/geometry.mjs';`.

In `generators/shared/body.mjs`, directly after the line `import {interpolationError} from './appearance.mjs';`, add:

```js

// The e48523c rear I/O basis: local X runs along board +Z, local Y points out of the board (-X) and local Z points
// down (-Y). An outline in rear-plane (z, -y) coordinates, extruded along local Y, becomes a plate in that plane.
const REAR_FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0));
```

Append to the end of `generators/shared/body.mjs`:

```js

// The rear I/O shield: a plate whose outline and apertures are rear-plane (z, -y) points, from board x = faceXMm
// (its outer face) to faceXMm + thicknessMm. With a rear photo, the outer face carries it. The UV checks run on the
// plate before it is turned into the rear plane, while its vertices still hold (z, -y) in x and z.
export function rearShield(shield, sideMaterial, photo = null) {
  const geometry = extrude(shield.outlineMm, shield.apertures.map(a => a.outlineMm), -shield.thicknessMm, shield.thicknessMm, photo?.uv ?? null);
  const node = photoTop('rear-shield', geometry, sideMaterial, photo);
  geometry.applyMatrix4(REAR_FACE);
  geometry.translate(shield.faceXMm, 0, 0);
  return node;
}
```

In `generators/motherboard/generate.mjs`, replace:

```js
// Motherboard generator: the PCB body (outline, corners and drilled holes), raised board features and the placed
// component instances. A registered 'top' photo textures the board top and the feature tops, and its bytes are
// embedded in the GLB unchanged.
```

with:

```js
// Motherboard generator: the PCB body (outline, corners and drilled holes), raised board features, the rear I/O
// shield and the placed component instances. A registered 'top' photo textures the board top and the feature tops,
// a registered 'rear' photo textures the shield's outer face, and the photo bytes are embedded in the GLB unchanged.
```

In `generators/motherboard/generate.mjs`, replace `import {boardBody, featureGroup} from '../shared/body.mjs';` with `import {boardBody, featureGroup, rearShield} from '../shared/body.mjs';`.

In `generators/motherboard/generate.mjs`, replace:

```js
// mapped(): the board top and the feature tops.
const topPhoto = material('board-top-photo', [1, 1, 1], 0, 0.69);
const featurePhoto = material('feature-top-photo', [1, 1, 1], 0.09, 0.69);
// Feature side materials by part.json name, in the e48523c build.js colours.
```

with:

```js
// mapped(): the board top, the feature tops and the rear shield markings.
const topPhoto = material('board-top-photo', [1, 1, 1], 0, 0.69);
const featurePhoto = material('feature-top-photo', [1, 1, 1], 0.09, 0.69);
const rearPhoto = material('rear-shield-photo', [1, 1, 1], 0.12, 0.69);
// Feature side materials by part.json name, in the e48523c build.js colours. The shield sides are nickel.
```

In `generators/motherboard/generate.mjs`, replace `const top = photo('top', topPhoto);` with `const top = photo('top', topPhoto), rear = photo('rear', rearPhoto);`.

In `generators/motherboard/generate.mjs`, directly after the line `if (features.length) nodes.push(featureGroup(features, SIDE_MATERIALS, top && {...top, material: featurePhoto}));`, add:

```js
  if (part.body.rearShield) nodes.push(rearShield(part.body.rearShield, SIDE_MATERIALS.nickel, rear));
```

In `generators/motherboard/generate.mjs`, directly after the line `if (top && features.length) texture(featurePhoto, top.image);`, add:

```js
  if (rear) texture(rearPhoto, rear.image);
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `52 generator and build tests passed; all parts, components and sources are synthetic.`

- [ ] **Step 9: Write the failing sources and polarization tests**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, insert immediately before the final `console.log(passed + ' generator and build tests passed; all parts, components and sources are synthetic.');` line:

```js
await test('asset.json lists every source the part cites, the photos embedded in model.glb among them', async () => {
  const sourceIds = async (part, images) => JSON.parse((await buildWith(part, images))['asset.json'].toString('utf8')).sources.map(s => s.id).filter(id => !id.startsWith('lib:'));
  assert.deepEqual(await sourceIds(syntheticPart()), ['manual', 'front', 'side']);
  const viewed = {...syntheticPart(), appearance: syntheticAppearance()};
  viewed.appearance.views[0].source = 'rear';
  const featured = syntheticPart(), drilled = syntheticPart(), shielded = syntheticPart();
  featured.body.features = [{...syntheticFeatures()[0], sources: ['rear']}];
  drilled.body.holes = syntheticHoles(['rear']);
  shielded.body.rearShield = syntheticShield(['rear']);
  for (const [part, images] of [[viewed, syntheticImages('rear')], [featured], [drilled], [shielded]]) {
    assert.deepEqual(await sourceIds(part, images), ['manual', 'front', 'rear', 'side']);
  }
});
```

In the test 'Segmented, keyed and unmodelled connectors get matching contracts, and segmented contacts are measured', replace the line

```js
  assert.deepEqual([contract('SLOT2').polarization.code, contract('SOCK1').polarization.code], ['synthetic-key-gap', 'none']);
```

with:

```js
  // SLOT2 states its key gap. SOCK1 models no contacts and states no keying, so its polarization is unknown, not 'none'.
  assert.equal(contract('SLOT2').polarization.code, 'synthetic-key-gap');
  assert.deepEqual(contract('SOCK1').polarization, {code: null, ...unknown});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 37 `PASS` lines, then the segmented-connector test fails with `actual: { code: 'none', status: 'verified', sourceIds: [ 'manual' ] }` and `expected: { code: null, status: 'unknown', sourceIds: [] }`; exit code 1. The new sources test, further down, fails too until Step 10: `asset.json` lacks the `rear` photo.

- [ ] **Step 10: Cite every part source in asset.json, and leave unkeyed unmodelled polarization unknown**

In `generators/shared/part.mjs`, directly after the line `const described = v => typeof v === 'string' && v.trim() !== '';`, add:

```js

// Every source receipt ID part.json cites: each `sources` list anywhere in it, and each appearance view's source.
export function citedSourceIds(part) {
  const cited = new Set();
  const collect = value => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
      if (key === 'sources' && Array.isArray(child)) child.forEach(id => cited.add(id));
      else collect(child);
    }
  };
  collect(part);
  for (const view of part?.appearance?.views ?? []) cited.add(view?.source);
  return cited;
}
```

In `generators/shared/contract.mjs`, directly before the line `const TIERS = ['T0', 'T1', 'T2', 'T3'];`, add:

```js
import {citedSourceIds} from './part.mjs';
```

In `generators/shared/contract.mjs`, directly after the line `const keying = expected.keying !== undefined ? expected.keying : component.keying;`, add:

```js
  // Without modelled contacts or a stated key, nothing shows how the connector is polarized: unknown, not 'none'.
  const polarizationUnknown = mount || (unmodeled && keying == null);
```

In `generators/shared/contract.mjs`, replace:

```js
    polarization: mount ? {code: null, ...unknown()} : {code: keying ?? 'none', status: identity, sourceIds: withLib},
```

with:

```js
    polarization: polarizationUnknown ? {code: null, ...unknown()} : {code: keying ?? 'none', status: identity, sourceIds: withLib},
```

In `generators/shared/contract.mjs`, replace:

```js
export function assetJson({part, sources, instances}) {
  const cited = new Set([
    ...part.body.outlineMm.sources, ...part.body.thicknessMm.sources, ...part.inventory.sources,
    ...part.instances.flatMap(i => [...i.evidence.position.sources, ...i.evidence.identity.sources])
  ]);
```

with:

```js
// asset.json lists every job source the part cites, the photos embedded in model.glb among them, then the library sources.
export function assetJson({part, sources, instances}) {
  const cited = citedSourceIds(part);
```

In `generators/shared/assemble.mjs`, directly after the line `import {createHash} from 'node:crypto';`, add:

```js
import {citedSourceIds} from './part.mjs';
```

In `generators/shared/assemble.mjs`, replace:

```js
  const cited = new Set();
  const collect = value => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
      if (key === 'sources' && Array.isArray(child)) child.forEach(id => cited.add(id));
      else collect(child);
    }
  };
  collect(part);
  for (const view of part.appearance?.views ?? []) cited.add(view.source);
```

with:

```js
  const cited = citedSourceIds(part);
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `53 generator and build tests passed; all parts, components and sources are synthetic.`

- [ ] **Step 11: Write the failing version test**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, change the three places that pin 0.2.0:

- In 'The motherboard generator writes five files, with identical bytes on every run', replace `assert.deepEqual(generator, {id: 'motherboard', version: '0.2.0'});` with `assert.deepEqual(generator, {id: 'motherboard', version: '0.3.0'});`.
- In 'The build manifest pins the generator, part, components, cited sources and every output' and in 'Generator 0.2.0 textures the board top from the registered photo and pins the photo in the manifest', replace `assert.deepEqual(manifest.generator, {id: 'motherboard', version: '0.2.0'});` with `assert.deepEqual(manifest.generator, {id: 'motherboard', version: '0.3.0'});`.
- Rename the second of those tests to 'The generator textures the board top from the registered photo and pins the photo in the manifest'.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 2 `PASS` lines, then `AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:` with `+   version: '0.2.0'` and `-   version: '0.3.0'`; exit code 1.

- [ ] **Step 12: Generator 0.3.0**

In `generators/motherboard/generate.mjs`, replace `export const generator = {id: 'motherboard', version: '0.2.0'};` with `export const generator = {id: 'motherboard', version: '0.3.0'};`.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `53 generator and build tests passed; all parts, components and sources are synthetic.`

- [ ] **Step 13: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 40, 18, 16, 53 (build), 10, which is 293 in all.

The viewer tests keep their untextured synthetic part, and its GLB bytes are unchanged: the defaults (no corner radius, holes, features or shield) build the same body as 0.2.0. The 20 draft components are untouched, so their draft checks from Tasks 9–14 still print `golden:pass`.

- [ ] **Step 14: Commit**

```bash
git add generators/shared/appearance.mjs generators/shared/body.mjs generators/shared/part.mjs generators/shared/contract.mjs generators/shared/assemble.mjs generators/motherboard/generate.mjs skills/pc-part-reconstruction/scripts/check-build.mjs
git commit -m "feat: generator 0.3.0 with board corners, drilled holes, body features, the rear shield and the rear photo view"
```

### Task 16: The ASUS job: init, receipts, `part.json` from e48523c, first build, findings carry-over

This task creates the ASUS job and builds it for the first time:
- `part_init` creates a tiered job at `jobs/motherboard/asus-b650e-max-gaming-wifi-w` (decision P1).
- Ten store-backed receipts give the job its sources. Eight reuse the Task 8 store objects, and two add the e48523c `asset.json` and GLB for the comparisons here and in Task 18.
- A job script, `scripts/part-from-e48523c.mjs`, reads the e48523c registration and the photo headers from those receipts and writes `part.json`. Every number in it is an e48523c value or a registration-grid value times the registration scale (Global Constraints, "Do not invent dimensions").
- `part_build` builds the board with generator 0.3.0 and the 20 draft components. Release stays blocked until Tasks 19–20 release the components.
- The four open e48523c findings go onto the new ledger with `observation_record`, so they count from the first build (decision P2, deviations 1 and 9). All four stay open; two block release and two cap their interfaces below T2.

This task changes no gate-engine code, so it has no RED step. The writer script is checked by its deterministic output (Step 6) and by the comparison with the e48523c contract (Step 8). Task 18 compares the geometry contact by contact. `part_render`, which AGENTS.md runs after `part_build`, is Task 17.

This task was run end to end in a scratch copy on 2026-12-08, with the components and generator exactly as Tasks 9–15 write them, then again from a fresh checkout. Every expected output below is from those runs.

**Files:**
- Modify: `.gitattributes`
- Create through `part_init`: `jobs/motherboard/asus-b650e-max-gaming-wifi-w/workflow.json`
- Create through `source_import`: the ten receipts in that `workflow.json`, and two store objects:
  - `store/sha256/25/256a0a6a4cc47e3d1b15cd1073933c524e1e64102df0218a236535b96f34246a`, the e48523c `asset.json`
  - `store/sha256/eb/eb8c5710e6ad6001bd375d403be856fcbf906fbca7872388c15ead571d8baf9d`, the e48523c `outputs/motherboard.glb`
- Create: `jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/part-from-e48523c.mjs`
- Create, by running that script: `jobs/motherboard/asus-b650e-max-gaming-wifi-w/part.json`
- Create through `part_build`: `model.glb`, `asset.json`, `inventory.json`, `model.json` and `build-manifest.json` in the job
- Create through `observation_record`: the job's evidence ledger, with four entries
- Only if a Khronos validator is available: the job's `format.json`, written by `validate-glb.mjs`
- Scratch, outside the repository: `/tmp/asus-e48523c-job/`, `/tmp/asus-job-receipts.json` and `/tmp/asus-job-findings.json`, all removed in Step 14

**Interfaces:**
- Consumes:
  - `part_init` with `target: "tiered"` and `generator`, `part_build`, `observation_record` and `part_next` (Plan 2)
  - `source_import` and store-backed receipts (Task 3)
  - `roundedRect` and `circle` from `library/kernel/profile.mjs` (Task 5)
  - the `appearance` views (Task 6) and the `body` corners, holes, features, rear shield and `rear` target (Task 15)
  - the 20 draft components (Tasks 9–14)
  - the nine store objects from Task 8
- Produces, for Tasks 17–23:
  - the job, with target `tiered`, generator `motherboard`, required tiers appearance T0 and interfaces T1, and a budget of 3 model revisions with 1 used
  - the receipts below
  - `part.json`:
    - 77 instances on the 20 components, in e48523c order
    - 19 header pinouts
    - 9 drilled holes
    - 66 body features: 60 relief features, 3 of them finned, and 6 rear stacks
    - the rear shield with 17 apertures
    - two appearance views, `top-photo` (source `front`, target `top`) and `rear-photo` (source `rear`, target `rear`)
  - the ledger observations `finding-1` to `finding-4`

| Job receipt | Kind | View | Store object | Bytes | Same bytes as | Cited for |
|---|---|---|---|---|---|---|
| `manual` | `manufacturer_manual` | | `2b/2bfc03ae…` | 2,522,889 | `lib:asus-e25799-manual` | every identity, with its page; the outline; the inventory |
| `front` | `manufacturer_photo` | `front` | `bd/bd23a97a…` | 3,920,684 | `lib:asus-b650e-max-gaming-wifi-w-front` | top-side positions, the relief outlines, the holes, `top-photo` |
| `rear` | `manufacturer_photo` | `rear_io` | `cd/cdf81fb7…` | 1,337,023 | `lib:asus-b650e-max-gaming-wifi-w-rear` | rear-port positions, the rear stacks, the shield, `rear-photo` |
| `side` | `manufacturer_photo` | `side` | `7b/7bf27844…` | 3,379,130 | `lib:asus-b650e-max-gaming-wifi-w-side` | the board thickness and the relief heights |
| `fan-candidate` | `manufacturer_drawing` | | `f4/f4a7517e…` | 146,564 | `lib:molex-sd-47053-001` | `finding-1` |
| `am5-family` | `press_release` | | `c1/c1dc08dd…` | 53,411 | `lib:amd-computex-2022-am5` | `finding-3` |
| `e48523c-build-js` | `reconstruction` | | `a2/a203348e…` | 15,418 | `lib:e48523c-asus-build-js` | the corners, thickness, holes, fins, rear stacks and shield |
| `e48523c-registration` | `reconstruction` | | `21/215d678e…` | 77,258 | `lib:e48523c-asus-registration` | every placement, relief outline, aperture and view registration |
| `e48523c-asset` | `reconstruction` | | `25/256a0a6a…` | 253,869 | new | Step 8, and Task 18's acceptance |
| `e48523c-model` | `reconstruction` | | `eb/eb8c5710…` | 12,081,896 | new | Task 18's regression and acceptance |

`part.json` evidence and the appearance views cite job receipts, so the job needs its own receipts even where the library already holds the bytes. Both point at the same store object, so no bytes are stored twice. The library's `layout.png` is not needed here: the instance identities cite manual pages.

- [ ] **Step 1: Put job GLBs in git LFS**

The ASUS `model.glb` is 12.2 MB because it embeds the two photos, so it must be an LFS object before its first `git add`. The other job files are JSON text and stay in git.

In `.gitattributes`, add a second line, so that the file reads:

```
store/** filter=lfs diff=lfs merge=lfs -text
jobs/**/model.glb filter=lfs diff=lfs merge=lfs -text
```

Run: `git check-attr filter jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb`
Expected: `jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb: filter: lfs`

- [ ] **Step 2: Create the job**

```bash
echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","kind":"motherboard","manufacturer":"ASUS","name":"B650E MAX GAMING WIFI W","target":"tiered","generator":"motherboard"}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_init --input -
```

Expected: `"ok": true`, and `"created"` is the absolute path of `jobs/motherboard/asus-b650e-max-gaming-wifi-w/workflow.json`; exit code 0. e48523c recorded no board revision, so the request has none and `workflow.json` records `revision: null`. `part_init` refuses to overwrite a job, so if an earlier attempt at this task left the directory behind, stop and ask the controller.

Run: `node -e "const w = require('./jobs/motherboard/asus-b650e-max-gaming-wifi-w/workflow.json'); console.log(w.target, w.maxModelRevisions, JSON.stringify(w.build), JSON.stringify(w.requiredTiers))"`
Expected: `tiered 3 {"generator":"motherboard"} {"appearance":"T0","interfaces":"T1"}`

- [ ] **Step 3: Extract the two e48523c files the library does not hold**

e48523c wrote these files, but they derive from downloaded data, so treat them as untrusted. This step only copies and hashes them.

```bash
mkdir /tmp/asus-e48523c-job
O=e48523c:poc/ASUS_B650E_Max_Gaming_Wifi_W
git show "$O/asset.json" > /tmp/asus-e48523c-job/asset.json
git show "$O/outputs/motherboard.glb" > /tmp/asus-e48523c-job/motherboard.glb
shasum -a 256 /tmp/asus-e48523c-job/*
```

`mkdir` fails if the directory already exists. If an earlier attempt left it behind, run `rm -r /tmp/asus-e48523c-job` and start this step again.

Expected:
```
256a0a6a4cc47e3d1b15cd1073933c524e1e64102df0218a236535b96f34246a  /tmp/asus-e48523c-job/asset.json
eb8c5710e6ad6001bd375d403be856fcbf906fbca7872388c15ead571d8baf9d  /tmp/asus-e48523c-job/motherboard.glb
```

- [ ] **Step 4: Write the receipt requests**

Create `/tmp/asus-job-receipts.json` with the Write tool:

```json
[
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "id": "manual",
    "kind": "manufacturer_manual",
    "path": "store/sha256/2b/2bfc03aebbb9e259aa79748e19777f80830dc54574078bcef9ac08a94527446c",
    "sha256": "2bfc03aebbb9e259aa79748e19777f80830dc54574078bcef9ac08a94527446c",
    "locator": "E25799 web PDF, 53 pages; PDF page numbers equal the printed page numbers. Specifications p. 9; 1.2 Motherboard layout p. 15; layout contents and header pinouts pp. 16-24; rear I/O p. 25; CPU installation p. 27; M.2 installation p. 30",
    "url": "https://dlcdnets.asus.com/pub/ASUS/mb/SocketAM5/B650E_MAX_GAMING_WIFI_W/E25799_B650E_MAX_GAMING_WIFI_W_EM_WEB.pdf",
    "license": "restricted",
    "origin": "git e48523c poc/ASUS_B650E_Max_Gaming_Wifi_W/references/manual.pdf, the bytes of lib:asus-e25799-manual"
  },
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "id": "front",
    "kind": "manufacturer_photo",
    "view": "front",
    "path": "store/sha256/bd/bd23a97a19d5f0e01634ed86b41045ee7a1d51f1a1112ac6170fa2406ad8620f",
    "sha256": "bd23a97a19d5f0e01634ed86b41045ee7a1d51f1a1112ac6170fa2406ad8620f",
    "locator": "ASUS white SKU gallery, component-side orthogonal product image, 2000 x 2000 px PNG",
    "url": "https://dlcdnwebimgs.asus.com/gain/1fccdd14-f858-44fd-86f4-afbf736f4533/w2000",
    "license": "restricted",
    "origin": "git e48523c poc/ASUS_B650E_Max_Gaming_Wifi_W/references/front.png, the bytes of lib:asus-b650e-max-gaming-wifi-w-front"
  },
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "id": "rear",
    "kind": "manufacturer_photo",
    "view": "rear_io",
    "path": "store/sha256/cd/cdf81fb7530ba2687143590a1577c26ad2a730c091a34df95a47b09071cf09de",
    "sha256": "cdf81fb7530ba2687143590a1577c26ad2a730c091a34df95a47b09071cf09de",
    "locator": "ASUS white SKU gallery, rear IO face, 2000 x 2000 px PNG",
    "url": "https://dlcdnwebimgs.asus.com/gain/91b22242-5257-4dfa-b48b-ac0af7df62df/w2000",
    "license": "restricted",
    "origin": "git e48523c poc/ASUS_B650E_Max_Gaming_Wifi_W/references/rear.png, the bytes of lib:asus-b650e-max-gaming-wifi-w-rear"
  },
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "id": "side",
    "kind": "manufacturer_photo",
    "view": "side",
    "path": "store/sha256/7b/7bf278448cc7157aebc78043413ca313bc5434b005b26412df62cb9c03b50911",
    "sha256": "7bf278448cc7157aebc78043413ca313bc5434b005b26412df62cb9c03b50911",
    "locator": "ASUS white SKU gallery, oblique view, 2000 x 2000 px PNG",
    "url": "https://dlcdnwebimgs.asus.com/gain/ccc7e2a9-7a07-4d58-97de-0da01147802c/w2000",
    "license": "restricted",
    "origin": "git e48523c poc/ASUS_B650E_Max_Gaming_Wifi_W/references/side.png, the bytes of lib:asus-b650e-max-gaming-wifi-w-side"
  },
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "id": "fan-candidate",
    "kind": "manufacturer_drawing",
    "path": "store/sha256/f4/f4a7517e64a26386e591da55230674c8b43b3628e904d2de76c0fc235a0a9eda",
    "sha256": "f4a7517e64a26386e591da55230674c8b43b3628e904d2de76c0fc235a0a9eda",
    "locator": "Molex SD-47053-001 revision C4, sheet 1; a generic friction-lock candidate only, not the installed part",
    "url": "https://www.molex.com/content/dam/molex/molex-dot-com/products/automated/en-us/salesdrawingpdf/470/47053/470531000_sd.pdf",
    "license": "restricted",
    "origin": "git e48523c poc/ASUS_B650E_Max_Gaming_Wifi_W/references/fan-candidate.pdf, the bytes of lib:molex-sd-47053-001"
  },
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "id": "am5-family",
    "kind": "press_release",
    "path": "store/sha256/c1/c1dc08ddd6f19868c96358367de1e8fd26b27a46df920f1daf96d49450a3e969",
    "sha256": "c1dc08ddd6f19868c96358367de1e8fd26b27a46df920f1daf96d49450a3e969",
    "locator": "AMD press release of 23 May 2022, Socket AM5 Platform paragraph: 1718-pin LGA design",
    "url": "https://ir.amd.com/news-events/press-releases/detail/1069/amdshowcases-industry-leading-gaming-commercial-and-mainstream-pc-technologies-at-computex-2022",
    "license": "restricted",
    "origin": "git e48523c poc/ASUS_B650E_Max_Gaming_Wifi_W/references/am5-family.bin, the bytes of lib:amd-computex-2022-am5"
  },
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "id": "e48523c-build-js",
    "kind": "reconstruction",
    "path": "store/sha256/a2/a203348e861dc72b04cf7c8d3a088ba79c45968d83ba781f1cfc095dfcc6d8fb",
    "sha256": "a203348e861dc72b04cf7c8d3a088ba79c45968d83ba781f1cfc095dfcc6d8fb",
    "locator": "e48523c model/build.js: the board body, relief, rear stack and rear shield builders",
    "license": "restricted",
    "origin": "git e48523c poc/ASUS_B650E_Max_Gaming_Wifi_W/model/build.js, the bytes of lib:e48523c-asus-build-js"
  },
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "id": "e48523c-registration",
    "kind": "reconstruction",
    "path": "store/sha256/21/215d678e54f15e8868566433de76adc3438e7961d2f6a81c803b5f390855c011",
    "sha256": "215d678e54f15e8868566433de76adc3438e7961d2f6a81c803b5f390855c011",
    "locator": "e48523c model/registration.json: 77 parts, 60 relief features, the pcb and rearBox corners on the 900 px grid",
    "license": "restricted",
    "origin": "git e48523c poc/ASUS_B650E_Max_Gaming_Wifi_W/model/registration.json, the bytes of lib:e48523c-asus-registration"
  },
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "id": "e48523c-asset",
    "kind": "reconstruction",
    "path": "/tmp/asus-e48523c-job/asset.json",
    "sha256": "256a0a6a4cc47e3d1b15cd1073933c524e1e64102df0218a236535b96f34246a",
    "locator": "e48523c asset.json, written by scripts/contract.py: 77 interface IDs, their labels and the header pinouts",
    "license": "restricted",
    "origin": "git e48523c poc/ASUS_B650E_Max_Gaming_Wifi_W/asset.json"
  },
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "id": "e48523c-model",
    "kind": "reconstruction",
    "path": "/tmp/asus-e48523c-job/motherboard.glb",
    "sha256": "eb8c5710e6ad6001bd375d403be856fcbf906fbca7872388c15ead571d8baf9d",
    "locator": "e48523c outputs/motherboard.glb: 77 interface nodes and 1,647 tagged contacts, origin at the board centre",
    "license": "restricted",
    "origin": "git e48523c poc/ASUS_B650E_Max_Gaming_Wifi_W/outputs/motherboard.glb"
  }
]
```

- The first eight paths are the Task 8 store objects. `source_import` hashes each one where it is and adds no store object.
- The job IDs are short because `part.json` cites them on every instance. Each `origin` names the e48523c file and the library source with the same bytes.
- All ten are `restricted`, as in Task 8. The e48523c `asset.json` and GLB state no license and derive from the restricted photos.

- [ ] **Step 5: Import the ten receipts, one at a time**

```bash
for i in 0 1 2 3 4 5 6 7 8 9; do node -e "process.stdout.write(JSON.stringify(require('/tmp/asus-job-receipts.json')[$i]))" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call source_import --input - | grep -E '"(ok|id|bytes)"'; done
```

Expected: ten groups of three lines, in the table order, with the table's IDs and byte counts. The first and last groups are:
```
  "ok": true,
    "id": "manual",
    "bytes": 2522889,
```
```
  "ok": true,
    "id": "e48523c-model",
    "bytes": 12081896,
```

If a call fails partway through, the receipts already recorded stay: a second import of the same ID is refused with `Source ID already exists; preserve provenance instead of overwriting`. Fix the cause, then run the loop again with only the remaining indexes in `for i in`.

Run: `git status --short store`
Expected:
```
?? store/sha256/25/
?? store/sha256/eb/
```

- [ ] **Step 6: Write and run the `part.json` writer**

Create `jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/part-from-e48523c.mjs`:

```js
// Writes this job's part.json from the e48523c reconstruction of the ASUS B650E MAX GAMING WIFI W. It reads the job's
// store-backed receipts: e48523c-registration (model/registration.json: placements, sizes and raised features on the
// 900 px grid) and the two photos (their pixel widths). The body numbers quoted below are e48523c model/build.js values,
// and the header pinouts are the scripts/contract.py table. Every grid number is converted with the board group scale
// of build.js: X 244/642 and Y, Z 305/803 mm per px. Run from the repository root:
//   node jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/part-from-e48523c.mjs
// The same receipts give the same part.json bytes.
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {roundedRect, circle} from '../../../../library/kernel/profile.mjs';

const job = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(job, '../../..');
const state = JSON.parse(readFileSync(path.join(job, 'workflow.json'), 'utf8'));
function receiptBytes(id) {
  const receipt = state.sources.find(s => s.id === id);
  if (!receipt?.store) throw Error('No store-backed receipt ' + id);
  const bytes = readFileSync(path.join(repo, 'store', 'sha256', receipt.sha256.slice(0, 2), receipt.sha256));
  if (createHash('sha256').update(bytes).digest('hex') !== receipt.sha256) throw Error('The store bytes of ' + id + ' do not match its receipt');
  return bytes;
}
const reg = JSON.parse(receiptBytes('e48523c-registration').toString('utf8'));

// registration.json pcb is the board outline on the grid; widthMm and lengthMm are the manual's 244 x 305 mm.
const [X0, Z0, X1, Z1] = reg.pcb;
const SX = reg.widthMm / (X1 - X0), PX = reg.lengthMm / (Z1 - Z0);
const r6 = v => Math.round(v * 1e6) / 1e6 + 0;
const board = ([x, z]) => [r6((x - X0) * SX), r6((z - Z0) * PX)];
// The grid spans each photo: image px = grid px x (photo width / 900). The width is read from the PNG header.
const photoScale = id => receiptBytes(id).readUInt32BE(16) / reg.grid;

// register.py rear(): a rear-grid px is K board px. build.js Rear_IO_Shield sits at board px (115, -8, 36) in the
// rear I/O basis, so shield-local (x, z) px is the rear-plane point (z, -y) below, in mm.
const K = 0.529, SHIELD = {x: 115, y: -8, z: 36};
const [RU0, RV0, RU1, RV1] = reg.rearBox;
const rearPlane = ([x, z]) => [r6((SHIELD.z + x - Z0) * PX), r6((-SHIELD.y + z) * PX)];
const rearGrid = ([u, v]) => rearPlane([(u - RU0) * K, (v - RV1) * K]);

// build.js faceShape(): the aperture outline of each rear port kind, w x h px, centred on the face.
function faceShape(kind, w, h) {
  if (kind === 'hdmi') return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h * 0.15], [w * 0.34, h / 2], [-w * 0.34, h / 2], [-w / 2, h * 0.15]];
  if (kind === 'dp') return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w * 0.39, h / 2], [-w / 2, h * 0.17]];
  if (kind === 'rj45') return roundedRect(0, 0, w, h, 1);
  if (kind === 'audio' || kind === 'antenna') return circle(0, 0, w / 2);
  return roundedRect(0, 0, w, h, kind === 'usbc' ? h * 0.49 : 1.1);
}

// The 20 library components by registration kind, with the parameters each e48523c part needs.
const USB_A = id => (id.startsWith('USB2') ? 'usb2' : id.startsWith('USB5') ? 'usb5g' : 'usb10g');
const JACK = {LINE_IN: 'line_in', LINE_OUT: 'line_out', MIC_IN: 'mic_in'};
function componentOf(p) {
  switch (p.kind) {
    case 'fan': return ['pin-header@1.0.0', {style: 'fan', rows: 1, cols: 4, pitchPx: 6.68, keyPosition: 0, housing: 'graphite'}];
    case 'header': return ['pin-header@1.0.0', {style: p.shroud ? 'shrouded' : 'open', rows: p.rows, cols: p.cols, pitchPx: p.pitch, keyPosition: p.missing[0] ?? 0, housing: p.id.startsWith('ADD') ? 'ivory' : 'graphite'}];
    case 'power': return ['minifit-power-header@1.0.0', {cols: p.cols}];
    case 'sata': return ['sata-receptacle@1.0.0', {entry: p.sideEntry ? 'side' : 'vertical'}];
    case 'battery': return ['coin-cell-holder@1.0.0', {}];
    case 'typee': return ['usb-type-e-receptacle@1.0.0', {}];
    case 'dimm': return ['ddr5-udimm-slot@1.0.0', {housing: p.shade ? 'gray' : 'graphite'}];
    case 'pcie': return ['pcie-x16-slot@1.0.0', p.id === 'PCIEX16_G5' ? {armor: 'metal', population: 'full'} : {armor: 'plastic', population: 'unknown'}];
    case 'm2': return ['m2-key-m-socket@1.0.0', {}];
    case 'cpu': return ['am5-socket@1.0.0', {}];
    case 'bracket': return ['am5-cooler-bracket@1.0.0', {}];
    case 'hole': return ['atx-mount-hole@1.0.0', {}];
    case 'standoff': return ['m2-standoff@1.0.0', {}];
    case 'usba': return ['usb-a-receptacle@1.0.0', {generation: USB_A(p.id)}];
    case 'usbc': return ['usb-c-receptacle@1.0.0', {}];
    case 'dp': return ['displayport-receptacle@1.0.0', {}];
    case 'hdmi': return ['hdmi-receptacle@1.0.0', {}];
    case 'rj45': return ['rj45-jack@1.0.0', {}];
    case 'antenna': return ['q-antenna-connector@1.0.0', {}];
    case 'audio': return ['audio-jack-3p5@1.0.0', {insulator: JACK[p.id]}];
    case 'button': return ['flashback-button@1.0.0', {}];
  }
  throw Error('No component for registration kind ' + p.kind);
}

// scripts/contract.py pinouts. Its codes are 'fan' for the fan headers, 'ADD' for ADD_GEN2_*, 'USB2' for the three USB 2.0
// headers, and otherwise the interface ID. null is the key position. Directions follow contract.py: the fan list, else
// GND, Ground and AGND are references and the rest unknown.
const PINOUTS = {
  fan: ['GND', 'FAN PWR', 'FAN IN', 'FAN PWM'],
  ADD: ['+5V', 'Data', null, 'Ground'],
  USB2: ['USB+5V', 'USB+5V', 'USB_P2-', 'USB_P1-', 'USB_P2+', 'USB_P1+', 'GND', 'GND', null, 'NC'],
  F_AUDIO: ['PORT1L', 'AGND', 'PORT1R', 'NC', 'PORT2R', 'SENSE1_RETURN', 'SENSE_SEND', null, 'PORT2L', 'SENSE2_RETURN'],
  COM: ['DCD', 'RXD', 'TXD', 'DTR', 'GND', 'DSR', 'RTS', 'CTS', 'RI', null],
  TPM: ['VCC_TPM', 'TPM_IRQ#', 'TPM_RST#', 'TPM_CS#', 'NC', 'SPI_BIOS_WP#', 'VCC_BIOS', 'GND', 'SPI_BIOS_CS1#', 'SPI_CLK', 'SPI_MISO', 'SPI_MOSI', 'SPI_BIOS_HOLD#', null],
  CHASSIS: ['CHASSIS#', 'GND'], CLRTC: ['+3V_BAT', 'GND'], SPDIF_OUT: ['+5V', null, 'SPDIFOUT', 'GND']
};
const FAN_DIRECTIONS = ['reference', 'output', 'input', 'output'];
function pinoutOf(p) {
  const code = p.kind === 'fan' ? 'fan' : p.id.startsWith('ADD') ? 'ADD' : ['USB_1415', 'USB_E23', 'USB_16E1'].includes(p.id) ? 'USB2' : p.id;
  const functions = PINOUTS[code];
  if (!functions) return null;
  const direction = (f, i) => (p.kind === 'fan' ? FAN_DIRECTIONS[i] : ['GND', 'Ground', 'AGND'].includes(f) ? 'reference' : 'unknown');
  return functions.map((f, i) => (f ? {pos: i + 1, function: f, direction: direction(f, i)} : null)).filter(Boolean);
}

// contract.py marked the mounts' identity estimated, so they stay at T0; every other part is identified in the manual.
const MOUNTS = ['hole', 'bracket', 'standoff'];
const instances = reg.parts.map(p => {
  const [component, params] = componentOf(p);
  const [x, z] = board([p.x, p.z]);
  const photo = p.face ? 'rear' : 'front';
  const where = p.face ? 'face [' + p.face.join(', ') + '] on the 900 px grid of rear.png' : '(' + p.x + ', ' + p.z + ') on the 900 px grid of front.png';
  const instance = {
    id: p.id, label: p.id.replaceAll('_', ' '), component, params,
    placement: {positionMm: [x, r6((p.level ?? 0) * PX), z], rotationDeg: p.face ? 0 : -(p.angle ?? 0) + 0, side: 'top'},
    evidence: {
      position: {tier: 'T0', sources: [photo, 'e48523c-registration'], locator: 'registration.json ' + p.id + ' at ' + where},
      identity: {tier: MOUNTS.includes(p.kind) ? 'T0' : 'T1', sources: ['manual'], locator: 'E25799 p. ' + p.page}
    }
  };
  const pins = pinoutOf(p);
  if (pins) instance.pinout = pins;
  return instance;
});

// build.js PCB_Artwork: round(450, 449.5, 642, 803, 7) from y -4.2 to 0, with circ(p.x, p.z, 5.4) at every hole.
const holes = {
  instances: reg.parts.filter(p => p.kind === 'hole').map(p => p.id), diameterMm: r6(2 * 5.4 * PX),
  method: 'e48523c build.js PCB_Artwork cuts circ(p.x, p.z, 5.4) px at every hole part; 5.4 px x 305/803 mm per px', sources: ['e48523c-build-js', 'front']
};
// build.js data.relief: IO_VRM, Upper_VRM and Chipset_Sink are finned: a core shrunk by 0.94 and 0.91 about the vertex
// average, r.h - 1 px tall; fins 2.7 px thick every 6 px from y = 6 while below r.h - 6; a 6 px cap. The rest are solids.
const FINNED = ['IO_VRM', 'Upper_VRM', 'Chipset_Sink'];
const features = reg.relief.map(r => {
  const feature = {
    id: r.name, outlineMm: r.points.map(board), baseMm: r6(r.base * PX), heightMm: r6(r.h * PX), material: r.mat,
    method: 'e48523c registration.json relief ' + r.name + ': outline registered on front.png, height inferred from the oblique view', sources: ['front', 'side', 'e48523c-registration']
  };
  if (FINNED.includes(r.name)) {
    feature.fins = {pitchMm: r6(6 * PX), thicknessMm: r6(2.7 * PX), capMm: r6(6 * PX), coreScale: [0.94, 0.91], coreHeightMm: r6((r.h - 1) * PX)};
    feature.sources = [...feature.sources, 'e48523c-build-js'];
  }
  return feature;
});
// build.js Rear_stack_<a>: nickel boxes 26 px wide at x 150, from z a to b, height px tall.
for (const [a, b, height] of [[77, 169, 66], [177, 238, 96], [257, 298, 53], [307, 345, 90], [360, 399, 92], [403, 438, 84]]) {
  features.push({
    id: 'Rear_stack_' + a, outlineMm: [[137, a], [163, a], [163, b], [137, b]].map(board), baseMm: 0, heightMm: r6(height * PX), material: 'nickel',
    method: 'e48523c build.js Rear_stack_' + a + ': box(150, ' + height / 2 + ', ' + (a + b) / 2 + ', 26, ' + height + ', ' + (b - a) + ') px', sources: ['rear', 'e48523c-build-js']
  });
}
// build.js Rear_IO_Shield: round(rw / 2, -rh / 2, rw, rh, 1.7) over the rear box, 1.6 px thick along board X, with an
// aperture per face: faceShape(kind, w K + 0.35, h K + 0.35), or for RJ45 round(0, 0, w K + 0.35, h K + 0.35, 1).
const rw = (RU1 - RU0) * K, rh = (RV1 - RV0) * K;
const rearShield = {
  faceXMm: r6((SHIELD.x - X0) * SX), thicknessMm: r6(1.6 * SX), outlineMm: roundedRect(rw / 2, -rh / 2, rw, rh, 1.7).map(rearPlane),
  apertures: reg.parts.filter(p => p.face).map(p => {
    const [u, v, w, h] = p.face;
    return {id: p.id, outlineMm: faceShape(p.kind, w * K + 0.35, h * K + 0.35).map(([x, z]) => rearPlane([(u - RU0) * K + x, (v - RV1) * K + z]))};
  }),
  method: 'e48523c build.js Rear_IO_Shield at board px (115, -8, 36) in the rear I/O basis, over registration.json rearBox, 1.6 px thick', sources: ['rear', 'e48523c-build-js', 'e48523c-registration']
};

// The views register the grid's PCB corners on front.png and its rear box on rear.png, in the same corner order.
const corners = ([a, b, c, d]) => [[a, b], [c, b], [c, d], [a, d]];
const scaled = (points, s) => points.map(([x, y]) => [r6(x * s), r6(y * s)]);
const appearance = {
  views: [
    {
      id: 'top-photo', source: 'front', target: 'top', registration: {imagePx: scaled(corners(reg.pcb), photoScale('front')), boardMm: corners(reg.pcb).map(board)},
      method: 'The PCB corners registration.json pcb [' + reg.pcb.join(', ') + '] on the 900 px grid of front.png, scaled to image px; the board corners in the same order'
    },
    {
      id: 'rear-photo', source: 'rear', target: 'rear', registration: {imagePx: scaled(corners(reg.rearBox), photoScale('rear')), boardMm: corners(reg.rearBox).map(rearGrid)},
      method: 'The rear box registration.json rearBox [' + reg.rearBox.join(', ') + '] on the 900 px grid of rear.png, scaled to image px; the same corners in the rear plane through build.js Rear_IO_Shield'
    }
  ]
};

const part = {
  schemaVersion: '1.0',
  identity: {kind: 'motherboard', manufacturer: 'ASUS', model: 'B650E MAX GAMING WIFI W', revision: null, formFactor: 'ATX'},
  extends: null,
  body: {
    outlineMm: {width: reg.widthMm, depth: reg.lengthMm, cornerRadiusMm: r6(7 * PX), tier: 'T1', sources: ['manual', 'e48523c-build-js']},
    thicknessMm: {value: r6(4.2 * PX), tier: 'T0', sources: ['side', 'e48523c-build-js']},
    holes, features, rearShield
  },
  // e48523c inventory.json was incomplete: concealed M.2 and screw hardware and the battery contacts were not reconciled.
  inventory: {complete: false, sources: ['manual', 'front', 'rear']},
  appearance, instances, facts: []
};
// Two-space JSON with each innermost list of numbers or of IDs on one line.
const text = JSON.stringify(part, null, 2)
  .replace(/\[\s+(-?[\d.e+-]+(?:,\s+-?[\d.e+-]+)*)\s+\]/g, (_, inner) => '[' + inner.split(/,\s+/).join(', ') + ']')
  .replace(/\[\s+("[\w.-]*"(?:,\s+"[\w.-]*")*)\s+\]/g, (_, inner) => '[' + inner.split(/,\s+/).join(', ') + ']');
writeFileSync(path.join(job, 'part.json'), text + '\n');
console.log(JSON.stringify({instances: instances.length, features: features.length, apertures: rearShield.apertures.length, pinouts: instances.filter(i => i.pinout).length}));
```

What the script does:
- **Inputs:** it reads `e48523c-registration` and the two photos through their receipts, checking each store object's hash. It never reads git, `/tmp` or the network.
- **Scale:** `SX` and `PX` come from the registration's own `pcb` corners and its 244 × 305 mm board size, which give 244/642 and 305/803 mm per px. Every millimetre value is rounded to 1e-6 mm, so the output does not depend on the last floating-point digit.
- **The rear plane:** `rearPlane` follows `register.py` `rear()`, where a rear-grid px is 0.529 board px, and `build.js`, which places `Rear_IO_Shield` at board px (115, -8, 36). `faceShape` is the `build.js` aperture outline of each port kind.
- **Components:** `componentOf` maps each registration kind to one of the 20 components with the parameters Tasks 9–14 define. `PINOUTS` is the `contract.py` table.
- **Evidence:** positions are T0, from the photo registration. Identities are T1, from the manual page `contract.py` gives, except for 17 of the 18 mounts, which `contract.py` marked estimated and so stay at T0. The eighteenth, `BIOS_FLASHBACK`, is identified from the manual.
- **Body:** the 7 px corner radius, the 4.2 px thickness, the 9 holes and the 3 finned heatsinks are `build.js` values. The 60 relief outlines and heights are `registration.json` values. The 6 rear stacks and the shield are `build.js` boxes and outlines.
- **Views:** `top-photo` registers the grid's PCB corners on `front.png`, and `rear-photo` registers the rear box on `rear.png`. The grid spans each photo, so a grid px is 2000/900 image px, read from the PNG header.
- **Output:** two-space JSON with each innermost list of numbers or IDs on one line. The same receipts give the same bytes.

Run: `node jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/part-from-e48523c.mjs`
Expected: `{"instances":77,"features":66,"apertures":17,"pinouts":19}`

Run: `shasum -a 256 jobs/motherboard/asus-b650e-max-gaming-wifi-w/part.json && wc -l jobs/motherboard/asus-b650e-max-gaming-wifi-w/part.json`
Expected:
```
5ab49a557694406c6b173800d2de7233fb0fe0e1bbd62fd7ffb9f04e671ad538  jobs/motherboard/asus-b650e-max-gaming-wifi-w/part.json
    4940 jobs/motherboard/asus-b650e-max-gaming-wifi-w/part.json
```

Run the script again, then the `shasum` command again.
Expected: the same hash.

If the hash differs, the script differs from this plan. These spot values show where:

Run: `node -e "const p = require('./jobs/motherboard/asus-b650e-max-gaming-wifi-w/part.json'); console.log(JSON.stringify(p.body.outlineMm), p.body.holes.diameterMm, p.body.rearShield.faceXMm, p.body.rearShield.thicknessMm, JSON.stringify(p.instances[0].placement), JSON.stringify(p.appearance.views[1].registration.boardMm[0]))"`
Expected: `{"width":244,"depth":305,"cornerRadiusMm":2.65878,"tier":"T1","sources":["manual","e48523c-build-js"]} 4.102117 -5.320872 0.6081 {"positionMm":[178.249221,0,4.557908],"rotationDeg":0,"side":"top"} [-4.557908,-44.983132]`

- [ ] **Step 7: Build the board**

```bash
echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","reason":"First build of the ASUS board from part.json, written by scripts/part-from-e48523c.mjs from the e48523c registration, with the 20 draft components"}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_build --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result ?? {}; console.log(o.ok ? JSON.stringify({built: r.built, revision: r.revision, revisionsUsed: r.revisionsUsed, libraryIssues: r.libraryIssues.length, written: r.written}) : o.error)"
```

Expected: `{"built":true,"revision":1,"revisionsUsed":1,"libraryIssues":20,"written":["model.glb","asset.json","inventory.json","model.json","build-manifest.json"]}`

The 20 library issues are `<id>@1.0.0 is draft; only released components can ship`, one per component. The board is built for inspection, and Tasks 19–20 release the components.

Run: `shasum -a 256 jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb && wc -c jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb`
Expected:
```
a536e94f89160e841672b2b0d6b0bfbf33440898647d77b4855191bd7af8737c  jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb
 12221976 jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb
```

This hash holds when Tasks 9–15 match this plan byte for byte. When this plan was written, the committed Tasks 9–11 components did. If it differs, say so in the task report, with the component or generator change that explains it. Step 8 and Task 18 still decide whether the board is right.

Run the same `part_build` command again.
Expected: `{"built":true,"revision":null,"revisionsUsed":1,"libraryIssues":20,"written":[]}`. The same inputs give the same bytes, so nothing is written and no revision is used.

- [ ] **Step 8: Compare the contract with e48523c**

```bash
node --input-type=module -e "
import {readFileSync} from 'node:fs';
import {validateAsset} from './skills/pc-part-reconstruction/scripts/asset-contract.mjs';
const job = 'jobs/motherboard/asus-b650e-max-gaming-wifi-w';
const stored = hash => readFileSync('store/sha256/' + hash.slice(0, 2) + '/' + hash, 'utf8');
const asset = JSON.parse(readFileSync(job + '/asset.json', 'utf8'));
const old = JSON.parse(stored('256a0a6a4cc47e3d1b15cd1073933c524e1e64102df0218a236535b96f34246a'));
const ids = list => JSON.stringify(list.map(i => i.id));
const pins = i => JSON.stringify((i.contacts.pinout.pins ?? []).map(p => [p.position, p.function, p.direction]));
const now = new Map(asset.interfaces.map(i => [i.id, i]));
const polarization = {};
for (const i of asset.interfaces) polarization[i.polarization.status] = (polarization[i.polarization.status] ?? 0) + 1;
console.log(JSON.stringify({
  contractErrors: validateAsset(asset).errors.length,
  interfaces: asset.interfaces.length,
  sameIdsInOrder: ids(asset.interfaces) === ids(old.interfaces),
  modeledContacts: asset.interfaces.reduce((n, i) => n + i.contacts.modeledCount, 0),
  pinoutsThatDiffer: old.interfaces.filter(o => pins(o) !== pins(now.get(o.id))).length,
  polarization
}));
console.log(asset.interfaces.filter(i => i.polarization.status === 'unknown' && i.matingRole !== 'mount').map(i => i.id).join(' '));
"
```

Expected:
```
{"contractErrors":0,"interfaces":77,"sameIdsInOrder":true,"modeledContacts":1647,"pinoutsThatDiffer":0,"polarization":{"verified":52,"unknown":25}}
U5G_C7 BATTERY_HOLDER Q_ANT_A Q_ANT_B LINE_IN LINE_OUT MIC_IN
```

- The 77 IDs, the 1,647 modelled contacts and every pinout equal e48523c's.
- e48523c marked all 77 polarizations `estimated`. Now 52 interfaces take a stated polarization from their components' keying. The other 25 are `unknown`: the 18 mounts, and the 7 connectors listed, which have no modelled contacts and no stated keying (Task 15). They stay gaps until evidence arrives.

- [ ] **Step 9: Carry over the four open e48523c findings**

The e48523c ledger has six entries. Sequences 1 and 2 are verifications. Sequences 3–6 are the observations `finding-3` to `finding-6`, still open when the job was removed. Each is recorded again with its interface, feature, verdict and sources, and its note says where it came from and why the gap is unchanged. The AM5 note drops "The exported field uses the photo.", because `am5-socket@1.0.0` draws no contact field.

Create `/tmp/asus-job-findings.json` with the Write tool:

```json
[
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "interfaceId": "CHA_FAN1",
    "feature": "dimensions",
    "verdict": "unknown",
    "sourceIds": [
      "manual",
      "front",
      "fan-candidate"
    ],
    "note": "Molex SD-47053-001 is a candidate only. Identify the installed header or measure the post, guide, face height and pin-one datum. Carried over from git e48523c old ledger sequence 3 (finding-3); pin-header@1.0.0 reproduces the e48523c fan geometry, so the gap is unchanged."
  },
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "interfaceId": "CHA_FAN2",
    "feature": "orientation",
    "verdict": "defect",
    "sourceIds": [
      "front",
      "manual"
    ],
    "note": "The lower chassis-fan group CHA_FAN2, CHA_FAN3 and CHA_FAN4 needs its guide side reconciled with the lower edge source crops. Keep the shared top-edge pose separate. Carried over from git e48523c old ledger sequence 4 (finding-4); part.json keeps the e48523c rotation 0 for all three."
  },
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "interfaceId": "AM5",
    "feature": "pinLayout",
    "verdict": "unknown",
    "sourceIds": [
      "am5-family",
      "manual",
      "front"
    ],
    "note": "AMD documents 1718 LGA contacts. An exact socket drawing or CAD is needed to place and review individual springs. Carried over from git e48523c old ledger sequence 5 (finding-5); am5-socket@1.0.0 does not model the contacts, so its layout is unknown."
  },
  {
    "job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w",
    "interfaceId": "USB10_6",
    "feature": "retention",
    "verdict": "defect",
    "sourceIds": [
      "rear"
    ],
    "note": "Rear Type-A sockets omit the retention tabs visible in the ASUS rear crop. Capture the installed shell and spring features before asserting cable fit. Carried over from git e48523c old ledger sequence 6 (finding-6); usb-a-receptacle@1.0.0 reproduces the e48523c shell without the tabs."
  }
]
```

```bash
for i in 0 1 2 3; do node -e "process.stdout.write(JSON.stringify(require('/tmp/asus-job-findings.json')[$i]))" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call observation_record --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? [r.sequence, r.payload.id, r.payload.interfaceId, r.payload.feature, r.payload.verdict].join(' ') : o.error)"; done
```

Expected:
```
1 finding-1 CHA_FAN1 dimensions unknown
2 finding-2 CHA_FAN2 orientation defect
3 finding-3 AM5 pinLayout unknown
4 finding-4 USB10_6 retention defect
```

Each entry is bound to the revision 1 files. Run the loop once only: a second run appends four more findings, and the ledger is append-only.

- [ ] **Step 10: Read the gap list**

```bash
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/motherboard/asus-b650e-max-gaming-wifi-w | node -e "const r = JSON.parse(require('fs').readFileSync(0, 'utf8')).result; console.log(r.status, r.totalOpenFindings); for (const g of r.repairQueue) console.log(g.gate, g.status, g.issueCount)"
```

Expected:
```
needs_work 4
inventory fail 1
format unknown 1
review fail 79
knowledge fail 2
appearance fail 16
findings fail 2
library fail 20
tiers fail 155
```

| Gate | Why it fails now | Where it is worked |
|---|---|---|
| `inventory` | the inventory is not reviewed as complete; e48523c left concealed M.2 and screw hardware and the battery contacts unreconciled | Task 22 |
| `format` | no Khronos validator report | Step 11, or Task 22, only with a validator |
| `review` | no inventory, knowledge or instance reviews: 2 + 77 issues | Task 22 |
| `knowledge` | no `knowledge.json` | Task 22 |
| `appearance` | no appearance review | Tasks 17 and 22 |
| `findings` | `finding-2` (orientation, a T0 feature) and `finding-3` (pinLayout, T1) block release | open until new evidence |
| `library` | 20 draft components | Tasks 19–20 |
| `tiers` | the appearance and all 77 interfaces are below their floors until they are reviewed | Tasks 19–22 |

`finding-1` (dimensions) and `finding-4` (retention) are T2 features. They do not block release, but they keep those interfaces below T2.

- [ ] **Step 11: Validate the GLB format, if a validator is available**

```bash
if [ -n "$GLTF_VALIDATOR_PATH" ]; then node skills/pc-part-reconstruction/scripts/validate-glb.mjs jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb jobs/motherboard/asus-b650e-max-gaming-wifi-w/format.json "$GLTF_VALIDATOR_PATH"; else echo 'GLTF_VALIDATOR_PATH is unset; the format gate stays unknown'; fi
```

- **Without a validator:** expected `GLTF_VALIDATOR_PATH is unset; the format gate stays unknown`. Say so in the task report. No validator was available when this plan was written, so this branch is the one that was run.
- **With a validator:** expected `{"errors":0,"warnings":0,"modelSha256":"<the Step 7 hash>"}`; exit code 0. Run Step 10 again: the `format` line is gone. If the validator reports errors or warnings, its exit code is 1. Stop and send the `issueCounts` and `severeMessages` of `format.json` to the controller before committing, because they point at the GLB writer in Tasks 6 and 15.

e48523c's report, `outputs/gltf-validation.json`, came from validator 2.0.0-dev.3.10 with 0 errors and 0 warnings; its three `IMAGE_NPOT_DIMENSIONS` notes were infos. The 2000 px photos embedded here are not powers of two either, so expect the same infos. Task 22 validates again if the GLB changes in Task 20.

- [ ] **Step 12: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 41, 18, 16, 53, 10, which is 294 in all, unchanged from Task 15 after its fix round, which added the `statedKeying` parity test to check-library. The checks use temporary roots and never read the job.

- [ ] **Step 13: Commit**

```bash
git add .gitattributes jobs/motherboard/asus-b650e-max-gaming-wifi-w store
git lfs status
```

Expected, under `Objects to be committed:`:
- `.gitattributes`, the job's JSON files, its ledger, `scripts/part-from-e48523c.mjs` and `workflow.json`, each `(Git: …)`
- `jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb (LFS: a536e94)`
- `store/sha256/25/256a0a6a4cc47e3d1b15cd1073933c524e1e64102df0218a236535b96f34246a (LFS: 256a0a6)` and `store/sha256/eb/eb8c5710e6ad6001bd375d403be856fcbf906fbca7872388c15ead571d8baf9d (LFS: eb8c571)`

```bash
git commit -m "feat: the ASUS job from the e48523c registration: receipts, part.json, the first build and the four carried-over findings"
git lfs ls-files
```

Expected: `git lfs ls-files` lists 12 lines: the nine Task 8 objects, the two new store objects, and `a536e94f89 * jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb`.

- [ ] **Step 14: Remove the scratch files**

Run this as a command of its own:

```bash
rm -r /tmp/asus-e48523c-job /tmp/asus-job-receipts.json /tmp/asus-job-findings.json
```

### Task 17: CHECKPOINT: open the textured board in the viewer

**This is the Phase C checkpoint.** After this task, the user can open the regenerated board in the viewer. The task checks three things:
- the GLB carries the two photos
- the loopback viewer serves the job
- a headless browser shows the textured board

It then hands the user the exact command and URL.

The software renderer behind `part_render` does not sample textures (deviation 5), so a browser is the only way to see the photos on the model. This task changes no repository file and makes no commit. The whole-part renders for the appearance review are part of Task 22, against the final GLB.

Spec §8 has no human sign-off gate. Do not wait for the user's reply: Phase D continues, and any change the user asks for after looking comes back as new work.

This task was run against the Task 16 scratch build on 2026-12-08. It used a scratch server on port 5182, because the user's viewer on 5181 serves the repository, not the scratch copy. The two screenshots showed:
- the ASUS logos on the VRM and chipset heatsinks
- the M.2 heatsink print
- the port labels on the rear shield, with "2.5G" beside the LAN aperture
- the 8 LAN contacts in the side panel

**Files:**
- No repository file changes.
- Scratch, outside the repository: `/tmp/asus-viewer-check/`, removed in Step 5.

**Interfaces:**
- Consumes:
  - the Task 16 job, built at revision 1
  - `viewer/serve.mjs`, which binds 127.0.0.1 only, and `viewer/app.js`
  - the embedded images and photo materials from Tasks 6 and 15
- Produces: the checkpoint report in Step 6. The controller relays it to the user.

- [ ] **Step 1: Check that the GLB carries the two photos**

```bash
node --input-type=module -e "
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const job = 'jobs/motherboard/asus-b650e-max-gaming-wifi-w';
const glb = readFileSync(job + '/model.glb');
const jsonLength = glb.readUInt32LE(12), gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
const bin = glb.subarray(20 + jsonLength + 8);
const receipts = JSON.parse(readFileSync(job + '/workflow.json', 'utf8')).sources;
const sha = id => receipts.find(s => s.id === id).sha256;
const imageSha = image => {
  const view = gltf.bufferViews[image.bufferView], start = view.byteOffset ?? 0;
  return createHash('sha256').update(bin.subarray(start, start + view.byteLength)).digest('hex');
};
const photoOf = name => gltf.textures[gltf.materials.find(m => m.name === name).pbrMetallicRoughness.baseColorTexture.index].source;
console.log(JSON.stringify({
  images: gltf.images.map(i => i.mimeType + ' ' + (imageSha(i) === sha('front') ? 'front' : imageSha(i) === sha('rear') ? 'rear' : 'unknown')),
  boardTop: photoOf('board-top-photo'), featureTop: photoOf('feature-top-photo'), rearShield: photoOf('rear-shield-photo'),
  appearance: gltf.nodes.filter(n => ['body', 'features', 'rear-shield'].includes(n.name)).map(n => n.name)
}));
"
```

Expected: `{"images":["image/png front","image/png rear"],"boardTop":0,"featureTop":0,"rearShield":1,"appearance":["body","features","rear-shield"]}`

Both embedded images are byte for byte the `front` and `rear` receipts. The board top and the feature tops share image 0, and the shield uses image 1.

- [ ] **Step 2: Use the user's viewer on 5181, or start one**

The user may already be running the viewer on 5181. It reads the files from disk on every request, so it serves the new job without a restart. Never stop or signal a server that this task did not start.

Run: `lsof -nP -iTCP:5181 -sTCP:LISTEN`

**If there is no output (exit code 1), 5181 is free.** Start the viewer as a background command, in Claude Code a background Bash call, so it keeps running while you check it. Note that this task started it.

```bash
node viewer/serve.mjs 5181
```

Expected first line: `Viewer listening on http://127.0.0.1:5181/viewer/?job=<repository-relative job path>`. Run the `lsof` command again. Expected: a header line, then one `node` line ending in `TCP 127.0.0.1:5181 (LISTEN)`.

**If a listener is shown, check what it is:**

```bash
P=$(lsof -nP -t -iTCP:5181 -sTCP:LISTEN); ps -o command= -p $P; lsof -a -p $P -d cwd -Fn | sed -n 's/^n//p'; pwd -P
```

- If the command is `node viewer/serve.mjs 5181` and the two directory lines are the same, this is the repository's viewer. Reuse it, and use 5181 in Steps 3 and 4. When this plan was written, the user's own viewer was running this way.
- Otherwise, something else holds 5181. Leave it alone. Start `node viewer/serve.mjs 5182` as a background command, as above, and use 5182 in every later command and in the report.

Whichever server you use binds 127.0.0.1 only and has no host option (Global Constraints, "Viewer"), so nothing beyond this machine can reach it.

- [ ] **Step 3: Check that the viewer serves the job**

```bash
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' 'http://127.0.0.1:5181/viewer/?job=jobs/motherboard/asus-b650e-max-gaming-wifi-w'
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' http://127.0.0.1:5181/jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.json
curl -s http://127.0.0.1:5181/jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb | shasum -a 256
```

Expected:
```
200 text/html; charset=utf-8
200 application/json; charset=utf-8
a536e94f89160e841672b2b0d6b0bfbf33440898647d77b4855191bd7af8737c  -
```

The last line is the `model.glb` hash from Task 16 Step 7. It shows that the server, your own or the user's, serves the committed GLB. If git LFS had left a pointer file in the working tree instead of the GLB, this hash would differ.

- [ ] **Step 4: Look at the textured board in a headless browser**

Skip this step if Google Chrome is not installed at `/Applications/Google Chrome.app`, and say so in the report.

```bash
mkdir /tmp/asus-viewer-check
C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
U='http://127.0.0.1:5181/viewer/?job=jobs/motherboard/asus-b650e-max-gaming-wifi-w'
F=(--headless=new --user-data-dir=/tmp/asus-viewer-check/profile --no-first-run --no-default-browser-check --use-angle=swiftshader --enable-unsafe-swiftshader --window-size=1400,1000 --virtual-time-budget=30000)
"$C" "${F[@]}" --screenshot=/tmp/asus-viewer-check/warm-up.png "$U" 2>/dev/null
"$C" "${F[@]}" --screenshot=/tmp/asus-viewer-check/board.png "$U" 2>/dev/null
"$C" "${F[@]}" --screenshot=/tmp/asus-viewer-check/lan.png "$U&interface=LAN" 2>/dev/null
```

Ignore `warm-up.png`. On the first run in a new profile, Chrome's managed extensions start up, and the page shows `Failed to fetch`. A capture can also be taken before the model has loaded, with the panel still showing `Open /viewer/?job=…`. If `board.png` or `lan.png` shows either message, run the block again without its `mkdir` line, up to three times.

Open both screenshots with the Read tool.
- **`board.png`:**
  - The side panel reads `model.glb · 77 interfaces · metres`.
  - The board is white, with the ASUS logos visible on the heatsinks: the rear I/O VRM heatsink, the upper VRM heatsink and the chipset heatsink.
  - The DIMM slots, PCIe slots and headers are dark component meshes in their places.
- **`lan.png`:**
  - The panel shows Interface `LAN`, Component `rj45-jack@1.0.0`, Mating role `receptacle` and Contacts `8`, followed by eight contact rows.
  - The shield around the aperture carries the rear photo's port labels, with "2.5G" beside the LAN port.

If the photo is missing, or the shield labels sit away from their apertures, stop and report to the controller. The registration or UVs from Tasks 6, 15 or 16 are then wrong, and Task 18 must not start until they are fixed.

- [ ] **Step 5: Stop the viewer if this task started it, and remove the scratch files**

If Step 2 started a server, stop it. In Claude Code, stop its background task; otherwise, `kill` the PID that `lsof` showed for it. Never stop or signal the user's viewer.

Run: `lsof -nP -iTCP:5181 -sTCP:LISTEN`, or with 5182 if you started the server there.
Expected:
- If this task started the server: no output, exit code 1.
- If you reused the user's viewer: the same `node` line as in Step 2, still listening.

Also check that no headless Chrome is left: `pgrep -f asus-viewer-check` prints nothing.

Run this as a command of its own: `rm -r /tmp/asus-viewer-check`

- [ ] **Step 6: Report the checkpoint**

Send the controller this report, filled in from Steps 1–4, for the user:

- **To open the board:** open `http://127.0.0.1:5181/viewer/?job=jobs/motherboard/asus-b650e-max-gaming-wifi-w`.
  - If Step 2 found the user's viewer on 5181, say that it already serves the job, so a reload is enough.
  - Otherwise, give the command too: `node viewer/serve.mjs 5181`, run from `Mega_PC_Assistant/`. It is loopback-only and stops with Ctrl-C.
  - If something else held 5181, give 5182 in both the command and the URL.
- **What to try:**
  - Pick an interface from the list or click a part. The panel shows its component, mating role and contact centres in millimetres.
  - "Isolate" shows only that part; "Geometry only" shows the shapes without materials or photos.
  - Adding `&interface=<ID>` to the URL opens with that interface selected, for example `&interface=PCIEX16_G5`.
- **What the model is now:**
  - Revision 1, built from 20 draft components, so it is not releasable yet.
  - The four e48523c findings are open again on the new ledger. All four stay open; two block release (`CHA_FAN2` orientation and `AM5` pinLayout) and two cap their interfaces below T2 (`CHA_FAN1` dimensions and `USB10_6` retention).
  - The format gate is unknown unless a Khronos validator was available in Task 16.
- **What the screenshots showed:** one line for each of `board.png` and `lan.png`, or "Chrome not available".
- **What comes next:** Phase D continues without waiting:
  - Task 18: the regression acceptance against e48523c
  - Tasks 19–20: the component reviews and releases
  - Task 21: the ATX rule
  - Task 22: the job review and the release attempt

  Changes the user asks for after looking are taken as new work.

- [ ] **Step 7: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 41, 18, 16, 53, 10, which is 294 in all, unchanged.

Run: `git status --short`
Expected: no output. This task changes no file, so there is nothing to commit.

### Task 18: Regression acceptance against e48523c

Decision P3: the regenerated board must keep e48523c's 77 interface IDs and 1,647 tagged contacts, each contact within 0.05 mm of its e48523c position. A job-specific script checks this and writes a report, and `acceptance_record` (Task 7) keeps the report, the script and the two cited e48523c receipts by hash as a ledger verification. The script lives in the job, not in the always-run suite, which stays synthetic.

The script reads the e48523c GLB and contract through the store-backed receipts `e48523c-model` and `e48523c-asset` (Task 16), so the comparison does not depend on git history. It checks:
- **Interface IDs:** the interface nodes of both GLBs, and the interface lists of both contracts.
- **Contacts:** keyed by interface ID and contact position, each centre within the tolerance.
- **Pinouts:** each pinout's positions, functions and directions, from the two contracts.

Rather than trusting a constant, it measures the frame offset from the two board bodies: e48523c `PCB_Artwork` and the generated `body`, their minimum X and Z and their top Y. It also requires e48523c's own counts to be 77 and 1,647, so a wrong reference cannot pass. The acceptance entry changes no gate: release still needs `part_verify` (Task 22).

This was run on the Task 16 scratch build on 2026-12-08:
- The offset is [122, 0, 152.5] mm, and the two boards have the same size.
- All 1,647 contacts on the 45 interfaces with contacts are within 0.05 mm. The worst is 0.0312 mm, at `PCIEX16_G5`, as Global Constraints predicts.
- At 0.03 mm, the 4 contacts above it are all on `PCIEX16_G5`, so the comparison is not vacuous.

**Files:**
- Create: `jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/check-regression.mjs`
- Create, by running it: `jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/regression-e48523c.json`
- Modify through `acceptance_record`: the job's evidence ledger, which gains entry 5, and the `workflow.json` ledger anchor

**Interfaces:**
- Consumes:
  - `receiptBytes(root, receipt, {storeRoot})` from `sources.mjs` (Task 6)
  - `resolveRoots` from `roots.mjs`
  - `readGeometry`, `bounds` and `contactCentres` from `glb-reader.mjs`
  - `acceptance_record` (Task 7)
  - the Task 16 receipts and build
- Produces:
  - **`review/regression-e48523c.json`:** `status`, `summary` and `toleranceMm`, followed by:
    - `inputs`: the four file hashes
    - `frame`: `offsetMm` and `boardSizeDifferenceMm`
    - `interfaces`: the counts, `missing`, `extra` and `contractIdsDiffer`
    - `contacts`: the counts, `missing`, `extra`, `outOfTolerance` and `worst`
    - `pinoutsDiffer`
    - `worstPerInterfaceMm`
  - **Ledger entry 5:** a `verification` with `acceptance.id` `regression-e48523c`. Task 21 moves the nine mounting holes onto their ATX positions, which changes `model.glb`, so it runs the script again and records `regression-e48523c-2`.

- [ ] **Step 1: Write the regression script**

Create `jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/check-regression.mjs`:

```js
// Regression acceptance of this job against the e48523c reconstruction it replaces. It reads the e48523c GLB and
// contract through the job's store-backed receipts e48523c-model and e48523c-asset, and checks:
//   - the same 77 interface IDs, in both GLBs and in both contracts
//   - the same tagged contacts, keyed by interface ID and contact position, each centre within 0.05 mm
//   - the same pinouts: position, function and direction
// e48523c has its origin at the board centre; the generated model has it at the board corner. The offset between
// the frames is measured from the two board bodies (e48523c PCB_Artwork, generated body): their minimum X and Z,
// and their top Y. Both GLBs are in metres; the report is in millimetres, rounded to 1e-4 mm.
// Writes review/regression-e48523c.json with status pass or fail and a summary, for acceptance_record.
// Run from the repository root:
//   node jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/check-regression.mjs [tolerance mm, default 0.05]
// Exit code 0 when the regression passes, 2 when it fails. The report records the tolerance it used.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readGeometry, bounds, contactCentres} from '../../../../skills/pc-part-reconstruction/scripts/glb-reader.mjs';
import {receiptBytes} from '../../../../skills/pc-part-reconstruction/scripts/sources.mjs';
import {resolveRoots} from '../../../../skills/pc-part-reconstruction/scripts/roots.mjs';

const TOLERANCE_MM = process.argv[2] === undefined ? 0.05 : Number(process.argv[2]);
if (!(TOLERANCE_MM > 0)) throw Error('The tolerance must be a positive number of millimetres');
const job = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const state = JSON.parse(readFileSync(path.join(job, 'workflow.json'), 'utf8'));
const {storeRoot} = resolveRoots();
const receipt = async id => {
  const source = state.sources.find(s => s.id === id);
  if (!source) throw Error('No receipt ' + id);
  return receiptBytes(job, source, {storeRoot});
};
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const mm = value => Math.round(value * 1e7) / 1e4 + 0;

const oldGlb = await receipt('e48523c-model'), newGlb = readFileSync(path.join(job, 'model.glb'));
const oldAssetBytes = await receipt('e48523c-asset'), newAssetBytes = readFileSync(path.join(job, 'asset.json'));
const oldAsset = JSON.parse(oldAssetBytes.toString('utf8')), newAsset = JSON.parse(newAssetBytes.toString('utf8'));
const oldGeometry = readGeometry(oldGlb), newGeometry = readGeometry(newGlb);

// The frame offset in metres: where the e48523c board's corner and top surface land in the generated model.
function boardBounds(geometry, name) {
  const node = geometry.byName.get(name);
  if (!node) throw Error('No board body node ' + name);
  return bounds(geometry.subtree(node).flatMap(n => geometry.vertices(n)));
}
const oldBoard = boardBounds(oldGeometry, 'PCB_Artwork'), newBoard = boardBounds(newGeometry, 'body');
const offset = [newBoard.min[0] - oldBoard.min[0], newBoard.max[1] - oldBoard.max[1], newBoard.min[2] - oldBoard.min[2]];
const boardSizeDifferenceMm = [0, 1, 2].map(a => mm(newBoard.max[a] - newBoard.min[a] - (oldBoard.max[a] - oldBoard.min[a])));

// Interface IDs: the interface nodes of each GLB, and the interfaces of each contract, which must list the same IDs.
const glbIds = geometry => geometry.nodes.filter(n => n.extras.featureType === 'interface').map(n => n.extras.interfaceId).sort();
const assetIds = asset => asset.interfaces.map(i => i.id).sort();
const missing = (from, to) => from.filter(id => !to.includes(id));
const ids = {old: glbIds(oldGeometry), new: glbIds(newGeometry)};
const interfaces = {
  oldGlb: ids.old.length, newGlb: ids.new.length,
  missing: missing(ids.old, ids.new), extra: missing(ids.new, ids.old),
  contractIdsDiffer: JSON.stringify(assetIds(oldAsset)) !== JSON.stringify(ids.old) || JSON.stringify(assetIds(newAsset)) !== JSON.stringify(ids.new)
};

// Contacts: each e48523c contact centre, moved by the offset, against the generated contact with the same key.
const keyed = geometry => new Map(contactCentres(geometry).map(c => [c.interfaceId + '/' + c.position, c.center]));
const oldContacts = keyed(oldGeometry), newContacts = keyed(newGeometry);
const distances = [], missingContacts = [];
for (const [key, centre] of oldContacts) {
  const now = newContacts.get(key);
  if (!now) {
    missingContacts.push(key);
    continue;
  }
  distances.push({key, distanceMm: mm(Math.hypot(...[0, 1, 2].map(a => now[a] - (centre[a] + offset[a]))))});
}
const extraContacts = [...newContacts.keys()].filter(key => !oldContacts.has(key));
const worst = distances.reduce((a, b) => (b.distanceMm > a.distanceMm ? b : a), {key: null, distanceMm: 0});
const outOfTolerance = distances.filter(d => d.distanceMm > TOLERANCE_MM);
const worstPerInterface = {};
for (const {key, distanceMm} of distances) {
  const id = key.split('/')[0];
  worstPerInterface[id] = Math.max(worstPerInterface[id] ?? 0, distanceMm);
}

// Pinouts, from the two contracts.
const pins = i => JSON.stringify((i?.contacts?.pinout?.pins ?? []).map(p => [p.position, p.function, p.direction]));
const pinoutsDiffer = oldAsset.interfaces.filter(o => pins(o) !== pins(newAsset.interfaces.find(i => i.id === o.id))).map(o => o.id);

const pass = interfaces.oldGlb === 77 && !interfaces.missing.length && !interfaces.extra.length && !interfaces.contractIdsDiffer
  && oldContacts.size === 1647 && !missingContacts.length && !extraContacts.length && !outOfTolerance.length && !pinoutsDiffer.length;
const summary = interfaces.newGlb + ' of ' + interfaces.oldGlb + ' interface IDs and ' + distances.length + ' of ' + oldContacts.size
  + ' contacts match e48523c; ' + (distances.length - outOfTolerance.length) + ' contacts within ' + TOLERANCE_MM + ' mm, worst '
  + worst.distanceMm + ' mm at ' + worst.key + '; ' + pinoutsDiffer.length + ' pinouts differ';
const report = {
  status: pass ? 'pass' : 'fail', summary, toleranceMm: TOLERANCE_MM,
  inputs: {
    e48523cModel: sha256(oldGlb), e48523cAsset: sha256(oldAssetBytes),
    model: sha256(newGlb), asset: sha256(newAssetBytes)
  },
  frame: {offsetMm: offset.map(mm), boardSizeDifferenceMm},
  interfaces,
  contacts: {old: oldContacts.size, new: newContacts.size, compared: distances.length, missing: missingContacts, extra: extraContacts, outOfTolerance, worst},
  pinoutsDiffer, worstPerInterfaceMm: worstPerInterface
};
mkdirSync(path.join(job, 'review'), {recursive: true});
writeFileSync(path.join(job, 'review', 'regression-e48523c.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({status: report.status, summary}));
process.exitCode = pass ? 0 : 2;
```

- [ ] **Step 2: Check that the script can fail**

Run: `node jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/check-regression.mjs 0.03`
Expected: `{"status":"fail","summary":"77 of 77 interface IDs and 1647 of 1647 contacts match e48523c; 1643 contacts within 0.03 mm, worst 0.0312 mm at PCIEX16_G5/1; 0 pinouts differ"}`; exit code 2.

Run: `node -e "const r = require('./jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/regression-e48523c.json'); console.log(r.toleranceMm, r.contacts.outOfTolerance.map(d => d.key + ' ' + d.distanceMm).join(', '))"`
Expected: `0.03 PCIEX16_G5/1 0.0312, PCIEX16_G5/2 0.0306, PCIEX16_G5/83 0.0312, PCIEX16_G5/84 0.0306`. They are the first two contacts on each side of the slot. Those are the farthest from its origin along board X, where the component's uniform `PX` scale and the board's X scale differ most (Global Constraints, "Registration scale").

Run: `node jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/check-regression.mjs x`
Expected: `Error: The tolerance must be a positive number of millimetres`; exit code 1.

The 0.03 mm run writes a failed report, which Step 3 replaces.

- [ ] **Step 3: Run the regression**

Run: `node jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/check-regression.mjs`
Expected: `{"status":"pass","summary":"77 of 77 interface IDs and 1647 of 1647 contacts match e48523c; 1647 contacts within 0.05 mm, worst 0.0312 mm at PCIEX16_G5/1; 0 pinouts differ"}`; exit code 0.

```bash
node -e "const r = require('./jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/regression-e48523c.json'); console.log(JSON.stringify({frame: r.frame, interfaces: r.interfaces, contacts: {old: r.contacts.old, new: r.contacts.new, compared: r.contacts.compared, outOfTolerance: r.contacts.outOfTolerance.length, worst: r.contacts.worst}, pinoutsDiffer: r.pinoutsDiffer.length, interfacesWithContacts: Object.keys(r.worstPerInterfaceMm).length}))"
shasum -a 256 jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/regression-e48523c.json
```

Expected:
```
{"frame":{"offsetMm":[122,0,152.5],"boardSizeDifferenceMm":[0,0,0]},"interfaces":{"oldGlb":77,"newGlb":77,"missing":[],"extra":[],"contractIdsDiffer":false},"contacts":{"old":1647,"new":1647,"compared":1647,"outOfTolerance":0,"worst":{"key":"PCIEX16_G5/1","distanceMm":0.0312}},"pinoutsDiffer":0,"interfacesWithContacts":45}
f84e7d07468c3ffeb1618be167db5a94b0fd91efa20d0ce6f12dc8370bd28531  jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/regression-e48523c.json
```

The report holds no timestamps, so running the script again gives the same hash. The hash includes the `model.glb` hash. If Task 16 Step 7 reported a different GLB hash, this hash differs too, and the first line decides.

If the status is `fail`, stop and report the `missing`, `extra`, `outOfTolerance` and `pinoutsDiffer` lists to the controller. They name the component or the `part.json` conversion to fix. Do not record a failed regression as this task's result.

- [ ] **Step 4: Record the acceptance**

```bash
echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","id":"regression-e48523c","scriptFile":"scripts/check-regression.mjs","reportFile":"review/regression-e48523c.json","sourceIds":["e48523c-model","e48523c-asset"]}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call acceptance_record --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? JSON.stringify({sequence: r.sequence, type: r.type, acceptance: r.payload.acceptance, sources: r.payload.evidence.sources.map(s => s.id), artifacts: r.payload.evidence.artifacts.map(a => a.file)}) : o.error)"
```

Expected: `{"sequence":5,"type":"verification","acceptance":{"id":"regression-e48523c","status":"pass","summary":"77 of 77 interface IDs and 1647 of 1647 contacts match e48523c; 1647 contacts within 0.05 mm, worst 0.0312 mm at PCIEX16_G5/1; 0 pinouts differ","script":"scripts/check-regression.mjs","report":"review/regression-e48523c.json"},"sources":["e48523c-model","e48523c-asset"],"artifacts":["scripts/check-regression.mjs","review/regression-e48523c.json"]}`

Run it once only: the ledger is append-only, so a second call adds a second entry.

Run the `part_next` command from Task 16 Step 10.
Expected: the same nine lines as there. An acceptance entry is evidence and changes no gate.

- [ ] **Step 5: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 41, 18, 16, 53, 10, which is 294 in all, unchanged.

- [ ] **Step 6: Commit**

```bash
git add jobs/motherboard/asus-b650e-max-gaming-wifi-w
git status --short
```

Expected, in this order: `M` for the job's ledger, `A` for `review/regression-e48523c.json` and `scripts/check-regression.mjs`, and `M` for `workflow.json`.

```bash
git commit -m "feat: regression acceptance of the ASUS job against e48523c: 77 interface IDs, 1647 contacts within 0.05 mm, equal pinouts"
```

### Task 19: Component reviews and releases, part 1: the Tasks 9–11 components

The 20 draft components from Tasks 9–14 must be reviewed and released before the ASUS job can pass its library gate. This task does the eight components of Tasks 9–11, 69 golden renders in all, and Task 20 does the other twelve.

Each component goes through these stages:
1. `component.json` `status` changes from `draft` to `candidate`, which release requires. The component hash leaves out lifecycle fields, so this change makes no render or review stale.
2. `component_render` writes its golden renders.
3. A separate reviewer agent records its seven judgments with `component_review` (decision P9).
4. `component_release` runs the five component gates and releases the version only if they all pass.

Reviewer rules:
- **Independence:** the reviewer is never the agent that wrote the component (Tasks 9–14) or the agent running this task.
- **One reviewer per component:** two agents never review the same component at once. The review lock fails fast, and the second reviewer must retry. Different components may be reviewed in parallel.
- **The verdict decides:** the reviewer's verdict is final (spec §8), and no one edits `review.json` by hand; the hook blocks it.

A component with a failed judgment is not released. It stays a candidate, the job's library gate keeps it as a gap, and Task 22 reports it.
- If the failure is a porting error, where the component differs from e48523c `build.js`, tell the controller. A fix is new work, and after it every judgment is reviewed again.
- If the failure needs new evidence, such as a supplier drawing or a measurement, it stays a gap.
- Never ask for a second review of unchanged content in the hope of a different verdict.

`coin-cell-holder`, `usb-type-e-receptacle` and `m2-key-m-socket` declare `contacts.modeled: false`, so their contracts say the contact count and layout are unknown. The reviewer judges `contactShape` and `contactLayout` against the real part like any other feature. Expect these components to stay candidates.

The steps were checked in the Task 16 scratch copy on 2026-12-08 with prototype verdicts; their outputs are shown below. The real verdicts cannot be predicted, so this task gives the commands and the decision rules, not the outcome.

**Files:**
- Modify: `library/components/<id>/1.0.0/component.json` for the 8 components below: `status` becomes `candidate` (Step 2), and then `released` through `component_release`.
- Create through `component_render`: each component's `golden/` directory, with its PNGs and `renders.json`: 69 PNGs in all.
- Create through `component_review`: each component's `review.json`.
- Create through `component_release`: each released component's `release.json`.
- Scratch, outside the repository: `/tmp/asus-review/` (photo copies, crops and review requests) and `/tmp/asus-review-tools/crops.mjs`, both removed in the last step.

**Interfaces:**
- Consumes:
  - `component_render`, `component_release` and the five component gates (Plan 2)
  - `component_review` and its lock (Task 4)
  - the draft components (Tasks 9–11)
  - the library sources (Task 8)
  - the registration and photo store objects
- Produces:
  - released versions, which never change again, so the hook blocks every later edit inside them
  - the list of components left as candidates, with their failed judgments, for Task 22

| Component | Role | Golden renders | Instances | Manual pages | Photo |
|---|---|---|---|---|---|
| `pin-header` | board_header | 33 | AIO_PUMP, CPU_OPT, CPU_FAN, CHA_FAN1, CHA_FAN2, CHA_FAN3, CHA_FAN4, ADD_GEN2_1, ADD_GEN2_2, ADD_GEN2_3, USB_1415, USB_16E1, USB_E23, F_AUDIO, COM, SPDIF_OUT, CHASSIS, CLRTC, TB_USB4_HEADER, TPM, F_PANEL, U5G_89 | 17, 20–24 | front |
| `minifit-power-header` | board_header | 9 | CPU_12V_1, CPU_12V_2, ATX_PWR | 18 | front |
| `sata-receptacle` | receptacle | 6 | SATA6G_1, SATA6G_2, SATA6G_3, SATA6G_4 | 20 | front |
| `coin-cell-holder` | receptacle | 3 | BATTERY_HOLDER | 15 | front |
| `usb-type-e-receptacle` | receptacle | 3 | U5G_C7 | 20 | front |
| `ddr5-udimm-slot` | edge_card_receptacle | 6 | DIMM_A1, DIMM_A2, DIMM_B1, DIMM_B2 | 16 | front |
| `pcie-x16-slot` | edge_card_receptacle | 6 | PCIEX16_G5, PCIEX16_G3_1, PCIEX16_G3_2, PCIEX16_G4 | 16 | front |
| `m2-key-m-socket` | edge_card_receptacle | 3 | M2_1, M2_2, M2_3 | 19 | front |

- [ ] **Step 1: Prepare the review material**

The photos, manual and drawing are downloaded data. Copy them into a new data directory, and keep the crop script in a separate tools directory:

```bash
mkdir /tmp/asus-review /tmp/asus-review/requests /tmp/asus-review-tools
S=store/sha256
cp $S/2b/2bfc03aebbb9e259aa79748e19777f80830dc54574078bcef9ac08a94527446c /tmp/asus-review/manual.pdf
cp $S/0a/0a94b86aa91831b8ff3b7b138e62867981a14e3a19a5ff02de10ded67ea66e2d /tmp/asus-review/layout.png
cp $S/bd/bd23a97a19d5f0e01634ed86b41045ee7a1d51f1a1112ac6170fa2406ad8620f /tmp/asus-review/front.png
cp $S/cd/cdf81fb7530ba2687143590a1577c26ad2a730c091a34df95a47b09071cf09de /tmp/asus-review/rear.png
cp $S/7b/7bf278448cc7157aebc78043413ca313bc5434b005b26412df62cb9c03b50911 /tmp/asus-review/side.png
cp $S/f4/f4a7517e64a26386e591da55230674c8b43b3628e904d2de76c0fc235a0a9eda /tmp/asus-review/fan-candidate.pdf
```

`mkdir` fails if the directories already exist. If an earlier attempt left them behind, remove them with the last step's command and start again.

Create `/tmp/asus-review-tools/crops.mjs` with the Write tool:

```js
// Review crops of the ASUS product photos, one per instance, for the component reviewers. Each crop is the
// instance's e48523c registration box plus a 10 px margin on the 900 px grid: (x, z) with w along X and d along Z
// on front.png, rotated boxes swapped, or the rear face [u, v, w, h] on rear.png. The box is scaled to image px
// and clipped to the photo, and the crop is enlarged so that its longer side is 480 px. Photos and registration
// are read from the store. macOS sips does the cropping.
// Run from the repository root: node /tmp/asus-review-tools/crops.mjs /tmp/asus-review/crops
import {readFileSync, mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';

const out = process.argv[2];
if (!out) throw Error('Usage: node crops.mjs <output directory>');
mkdirSync(out);
const stored = sha => path.join('store', 'sha256', sha.slice(0, 2), sha);
const registration = JSON.parse(readFileSync(stored('215d678e54f15e8868566433de76adc3438e7961d2f6a81c803b5f390855c011'), 'utf8'));
const photos = {front: stored('bd23a97a19d5f0e01634ed86b41045ee7a1d51f1a1112ac6170fa2406ad8620f'), rear: stored('cdf81fb7530ba2687143590a1577c26ad2a730c091a34df95a47b09071cf09de')};
const IMAGE = 2000, SCALE = IMAGE / registration.grid, MARGIN = 10;

for (const part of registration.parts) {
  const turned = Math.abs(part.angle ?? 0) % 180 === 90;
  const [cx, cy, w, h] = part.face ?? [part.x, part.z, turned ? part.d : part.w, turned ? part.w : part.d];
  const left = Math.max(0, Math.round((cx - w / 2 - MARGIN) * SCALE)), top = Math.max(0, Math.round((cy - h / 2 - MARGIN) * SCALE));
  const right = Math.min(IMAGE, Math.round((cx + w / 2 + MARGIN) * SCALE)), bottom = Math.min(IMAGE, Math.round((cy + h / 2 + MARGIN) * SCALE));
  const file = path.join(out, part.id + '.png');
  execFileSync('sips', ['--cropToHeightWidth', String(bottom - top), String(right - left), '--cropOffset', String(top), String(left), part.face ? photos.rear : photos.front, '--out', file], {stdio: 'ignore'});
  execFileSync('sips', ['-Z', '480', file], {stdio: 'ignore'});
}
console.log(registration.parts.length + ' crops in ' + out);
```

Run: `node /tmp/asus-review-tools/crops.mjs /tmp/asus-review/crops`
Expected: `77 crops in /tmp/asus-review/crops`, in about 7 s. `sips` ships with macOS.

Open `/tmp/asus-review/crops/ATX_PWR.png` with the Read tool as a spot check. It should show the black 24-pin connector, upright, as 12 rows of 2 cells.

- [ ] **Step 2: Mark the components as candidates**

With the Edit tool, in each `library/components/<id>/1.0.0/component.json` below, replace `"status": "draft",` with `"status": "candidate",`: `pin-header`, `minifit-power-header`, `sata-receptacle`, `coin-cell-holder`, `usb-type-e-receptacle`, `ddr5-udimm-slot`, `pcie-x16-slot`, `m2-key-m-socket`.

Run: `node -e "for (const id of process.argv.slice(1)) console.log(id, require('./library/components/' + id + '/1.0.0/component.json').status)" pin-header minifit-power-header sata-receptacle coin-cell-holder usb-type-e-receptacle ddr5-udimm-slot pcie-x16-slot m2-key-m-socket`
Expected:
```
pin-header candidate
minifit-power-header candidate
sata-receptacle candidate
coin-cell-holder candidate
usb-type-e-receptacle candidate
ddr5-udimm-slot candidate
pcie-x16-slot candidate
m2-key-m-socket candidate
```

- [ ] **Step 3: Render the golden views**

```bash
for id in pin-header minifit-power-header sata-receptacle coin-cell-holder usb-type-e-receptacle ddr5-udimm-slot pcie-x16-slot m2-key-m-socket; do echo "{\"component\":\"$id@1.0.0\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_render --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')); console.log(o.ok ? o.result.component + ' ' + o.result.renders.length + ' renders' : o.error)"; done
```

Expected:
```
pin-header@1.0.0 33 renders
minifit-power-header@1.0.0 9 renders
sata-receptacle@1.0.0 6 renders
coin-cell-holder@1.0.0 3 renders
usb-type-e-receptacle@1.0.0 3 renders
ddr5-udimm-slot@1.0.0 6 renders
pcie-x16-slot@1.0.0 6 renders
m2-key-m-socket@1.0.0 3 renders
```

Each component has three renders, `mating_face`, `oblique` and `geometry_only`, for each golden parameter combination, at 256 × 256 px, under `golden/combo-<n>-<mode>.png`.

- [ ] **Step 4: Review each component with a separate agent**

Dispatch one reviewer agent per component, a general-purpose agent, with the brief below. Fill in `<ref>` (`<id>@1.0.0`), `<id>`, `<task>` (`task19`) and, from the table above and the list after the brief, the instances, pages, photo, sources, findings and mount rule.
- Several components may be reviewed at once, but never one component by two agents.
- Wait until every reviewer has reported.
- If you cannot dispatch agents, stop here and send the controller the brief and the component list. Continue with the next step when the reviewers have reported.

The brief:

````markdown
You are reviewing the library component `<ref>` for release. You did not write it. Judge it only from the files below. Record your seven verdicts with the `component_review` tool, and change no file yourself: no edits, no shell writes into the repository.

Working directory: the repository root, `Mega_PC_Assistant/`.

Look at all of these with the Read tool:
- **The golden renders:** `library/components/<id>/1.0.0/golden/renders.json` lists each parameter combination and its three renders, `mating_face`, `oblique` and `geometry_only`. Open every PNG it lists.
- **What the component claims:** `library/components/<id>/1.0.0/component.json`, with its params, keying, shape tier and provenance, and `mating.mjs`, the geometry ported from e48523c `build.js`. Read them to learn what is modelled, not to decide what is right.
- **The product:** the photo crops of every instance that uses this component, `/tmp/asus-review/crops/<instance>.png` for <instances>. The full photos are `/tmp/asus-review/front.png`, `rear.png`, and `side.png`, an oblique view that shows heights.
- **The manual:** `/tmp/asus-review/manual.pdf`, pages <pages> (use the `pages` parameter), and the page 15 layout diagram `/tmp/asus-review/layout.png`.
- **Open job findings on these instances:** <findings>

The seven judgments:
- `housingProfile`: the outer housing shape and proportions.
- `cavity`: the opening, recess or shroud interior.
- `contactShape`: the contact form (posts, springs, fingers, pads) and its gender.
- `contactLayout`: the number of positions, the rows, the pitch, the populated and missing positions, and the numbering against the manual.
- `polarization`: the key, notch, missing pin or guide that fixes the orientation.
- `retention`: latches, friction ramps, retention tabs or screws.
- `matingFace`: the face a mating part meets, its outline and depth, seen from the mating side.

How to decide:
- `pass`: the renders show the feature, and it agrees with the crops and the manual at shape tier T1, the shape that a photo and a manual support. No supplier dimensions are claimed.
- `fail`: the sources show the feature differently, or the component does not model a feature the real part has. Name what is wrong or missing.
- `not_applicable`: only when the real part has no such feature, and only for `cavity` and `retention`<mount_rule>. The tool refuses it elsewhere.
- Every reason names the render files and crops or pages you compared and what you saw, and covers every parameter combination.

Record each judgment once. Write the request with the Write tool to `/tmp/asus-review/requests/<id>-<judgment>.json`, for example:

```json
{"component": "<ref>", "judgment": "housingProfile", "status": "pass", "reason": "…", "reviewer": "component-reviewer-<id>", "session": "plan3-<task>-<id>", "sourceIds": ["lib:asus-b650e-max-gaming-wifi-w-<photo>", "lib:asus-e25799-manual"]}
```

Then run:

```bash
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_review --input /tmp/asus-review/requests/<id>-<judgment>.json
```

- **`sourceIds`:** the `lib:` sources you compared with, from <sources>.
- **Errors:** if the tool answers `Component review for <ref> is locked; retry`, wait a few seconds and run it again. Any other error means the request is wrong; fix the request file, not the repository.

Report back one line per judgment, with its status and a short reason.
````

Fill-ins per component:
- **`pin-header`:**
  - photo: `front`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-front`, `lib:asus-b650e-max-gaming-wifi-w-side`, `lib:molex-sd-47053-001`
  - findings: `finding-1`: CHA_FAN1 dimensions unknown; Molex SD-47053-001 (`/tmp/asus-review/fan-candidate.pdf`) is a candidate only, not the installed part. `finding-2`: CHA_FAN2 orientation defect; that is the instance pose in `part.json`, not this component.
  - mount rule: (nothing)
- **`minifit-power-header`:**
  - photo: `front`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-front`, `lib:asus-b650e-max-gaming-wifi-w-side`
  - findings: none
  - mount rule: (nothing)
- **`sata-receptacle`:**
  - photo: `front`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-front`, `lib:asus-b650e-max-gaming-wifi-w-side`
  - findings: none
  - mount rule: (nothing)
- **`coin-cell-holder`:**
  - photo: `front`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-layout`, `lib:asus-b650e-max-gaming-wifi-w-front`
  - findings: none
  - mount rule: (nothing)
- **`usb-type-e-receptacle`:**
  - photo: `front`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-front`
  - findings: none
  - mount rule: (nothing)
- **`ddr5-udimm-slot`:**
  - photo: `front`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-e25799-layout`, `lib:asus-b650e-max-gaming-wifi-w-front`
  - findings: none
  - mount rule: (nothing)
- **`pcie-x16-slot`:**
  - photo: `front`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-e25799-layout`, `lib:asus-b650e-max-gaming-wifi-w-front`
  - findings: none
  - mount rule: (nothing)
- **`m2-key-m-socket`:**
  - photo: `front`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-front`
  - findings: none
  - mount rule: (nothing)

`<instances>`, `<pages>` and the photo come from the table. Where the mount rule is "(nothing)", drop `<mount_rule>` from the brief.

- [ ] **Step 5: Check that every component has seven verdicts**

Run: `node -e "for (const id of process.argv.slice(1)) { const r = require('./library/components/' + id + '/1.0.0/review.json'); const j = Object.entries(r.judgments).map(([k, v]) => k + ':' + v.at(-1).status); console.log(id, j.length, j.join(' ')); }" pin-header minifit-power-header sata-receptacle coin-cell-holder usb-type-e-receptacle ddr5-udimm-slot pcie-x16-slot m2-key-m-socket`
Expected: one line per component, each with `7` and the seven judgments in the order the reviewer recorded them. A prototype line from the scratch run:
```
atx-mount-hole 7 housingProfile:pass cavity:not_applicable contactShape:not_applicable contactLayout:not_applicable polarization:not_applicable retention:not_applicable matingFace:pass
```

If a component has fewer than seven, send its reviewer back for the missing judgments. Do not record them yourself.

- [ ] **Step 6: Release the components**

```bash
for id in pin-header minifit-power-header sata-receptacle coin-cell-holder usb-type-e-receptacle ddr5-udimm-slot pcie-x16-slot m2-key-m-socket; do echo "{\"component\":\"$id@1.0.0\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? r.component + (r.released ? ' released' : ' not released: ' + r.issues.join('; ')) : o.error)"; done
```

Expected: one line per component.
- A component whose seven verdicts pass, or are allowed `not_applicable`, prints `<id>@1.0.0 released`.
- Any other prints `not released:` and the failing gate issues, and `component_release` exits with code 2. The scratch prototype printed `usb-a-receptacle@1.0.0 not released: retention failed (agent scratch-reviewer): …`.
- If you run the loop again, a released version answers `<id>@1.0.0 is released; released versions never change, so create a new version`. That is expected.

Write down the released and the not-released components, with each failed judgment and its reason, for the task report and for Task 22.

- [ ] **Step 7: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 41, 18, 16, 53, 10, which is 294 in all, unchanged. The checks use synthetic components in temporary roots.

- [ ] **Step 8: Commit**

```bash
git add library/components/pin-header library/components/minifit-power-header library/components/sata-receptacle library/components/coin-cell-holder library/components/usb-type-e-receptacle library/components/ddr5-udimm-slot library/components/pcie-x16-slot library/components/m2-key-m-socket
git commit -m "feat: component reviews and releases for the pin-header to M.2 socket components"
```

Put the released and not-released lists in the task report.

- [ ] **Step 9: Remove the scratch files**

Run this as a command of its own:

```bash
rm -r /tmp/asus-review /tmp/asus-review-tools
```

### Task 20: Component reviews and releases, part 2: the Tasks 12–14 components, then rebuild

This task reviews and releases the twelve components of Tasks 12–14, 48 golden renders in all, in the same way as Task 19. It then rebuilds the ASUS job, so its build manifest pins the released versions.

Each component goes through these stages:
1. `component.json` `status` changes from `draft` to `candidate`, which release requires. The component hash leaves out lifecycle fields, so this change makes no render or review stale.
2. `component_render` writes its golden renders.
3. A separate reviewer agent records its seven judgments with `component_review` (decision P9).
4. `component_release` runs the five component gates and releases the version only if they all pass.

Reviewer rules:
- **Independence:** the reviewer is never the agent that wrote the component (Tasks 9–14) or the agent running this task.
- **One reviewer per component:** two agents never review the same component at once. The review lock fails fast, and the second reviewer must retry. Different components may be reviewed in parallel.
- **The verdict decides:** the reviewer's verdict is final (spec §8), and no one edits `review.json` by hand; the hook blocks it.

A component with a failed judgment is not released. It stays a candidate, the job's library gate keeps it as a gap, and Task 22 reports it.
- If the failure is a porting error, where the component differs from e48523c `build.js`, tell the controller. A fix is new work, and after it every judgment is reviewed again.
- If the failure needs new evidence, such as a supplier drawing or a measurement, it stays a gap.
- Never ask for a second review of unchanged content in the hope of a different verdict.

`am5-socket`, `q-antenna-connector` and `audio-jack-3p5` declare `contacts.modeled: false`, so their contracts say the contact count and layout are unknown. The reviewer judges `contactShape` and `contactLayout` against the real part like any other feature. Expect these components to stay candidates.

The steps were checked in the Task 16 scratch copy on 2026-12-08 with prototype verdicts; their outputs are shown below. The real verdicts cannot be predicted, so this task gives the commands and the decision rules, not the outcome.

**Files:**
- Modify: `library/components/<id>/1.0.0/component.json` for the 12 components below: `status` becomes `candidate` (Step 2), and then `released` through `component_release`.
- Create through `component_render`: each component's `golden/` directory, with its PNGs and `renders.json`: 48 PNGs in all.
- Create through `component_review`: each component's `review.json`.
- Create through `component_release`: each released component's `release.json`.
- Modify through `part_build`: the ASUS job's `build-manifest.json`.
- Scratch, outside the repository: `/tmp/asus-review/` (photo copies, crops and review requests) and `/tmp/asus-review-tools/crops.mjs`, both removed in the last step.

**Interfaces:**
- Consumes:
  - `component_render`, `component_release` and the five component gates (Plan 2)
  - `component_review` and its lock (Task 4)
  - the draft components (Tasks 12–14)
  - the library sources (Task 8)
  - the registration and photo store objects
- Produces:
  - released versions, which never change again, so the hook blocks every later edit inside them
  - the list of components left as candidates, with their failed judgments, for Task 22
  - a rebuilt `build-manifest.json` that pins the released hashes

| Component | Role | Golden renders | Instances | Manual pages | Photo |
|---|---|---|---|---|---|
| `am5-socket` | cpu_socket | 3 | AM5 | 27 | front |
| `am5-cooler-bracket` | mount | 3 | COOLER_BRACKET_1, COOLER_BRACKET_2 | 27 | front |
| `atx-mount-hole` | mount | 3 | ATX_HOLE_1, ATX_HOLE_2, ATX_HOLE_3, ATX_HOLE_4, ATX_HOLE_5, ATX_HOLE_6, ATX_HOLE_7, ATX_HOLE_8, ATX_HOLE_9 | 15 | front |
| `m2-standoff` | mount | 3 | M2_MOUNT_1, M2_MOUNT_2, M2_MOUNT_3, M2_MOUNT_4, M2_MOUNT_5, M2_MOUNT_6 | 30 | front |
| `usb-a-receptacle` | receptacle | 9 | USB2_1, USB2_5, USB5_3, USB5_4, USB10_6, USB10_10, USB10_11 | 25 | rear |
| `usb-c-receptacle` | receptacle | 3 | USB10_C2 | 25 | rear |
| `displayport-receptacle` | receptacle | 3 | DISPLAYPORT | 25 | rear |
| `hdmi-receptacle` | receptacle | 3 | HDMI | 25 | rear |
| `rj45-jack` | receptacle | 3 | LAN | 25 | rear |
| `q-antenna-connector` | receptacle | 3 | Q_ANT_A, Q_ANT_B | 25 | rear |
| `audio-jack-3p5` | receptacle | 9 | LINE_IN, LINE_OUT, MIC_IN | 25 | rear |
| `flashback-button` | mount | 3 | BIOS_FLASHBACK | 25 | rear |

- [ ] **Step 1: Prepare the review material**

The photos, manual and drawing are downloaded data. Copy them into a new data directory, and keep the crop script in a separate tools directory:

```bash
mkdir /tmp/asus-review /tmp/asus-review/requests /tmp/asus-review-tools
S=store/sha256
cp $S/2b/2bfc03aebbb9e259aa79748e19777f80830dc54574078bcef9ac08a94527446c /tmp/asus-review/manual.pdf
cp $S/0a/0a94b86aa91831b8ff3b7b138e62867981a14e3a19a5ff02de10ded67ea66e2d /tmp/asus-review/layout.png
cp $S/bd/bd23a97a19d5f0e01634ed86b41045ee7a1d51f1a1112ac6170fa2406ad8620f /tmp/asus-review/front.png
cp $S/cd/cdf81fb7530ba2687143590a1577c26ad2a730c091a34df95a47b09071cf09de /tmp/asus-review/rear.png
cp $S/7b/7bf278448cc7157aebc78043413ca313bc5434b005b26412df62cb9c03b50911 /tmp/asus-review/side.png
cp $S/f4/f4a7517e64a26386e591da55230674c8b43b3628e904d2de76c0fc235a0a9eda /tmp/asus-review/fan-candidate.pdf
```

`mkdir` fails if the directories already exist. If an earlier attempt left them behind, remove them with the last step's command and start again.

Create `/tmp/asus-review-tools/crops.mjs` with the Write tool:

```js
// Review crops of the ASUS product photos, one per instance, for the component reviewers. Each crop is the
// instance's e48523c registration box plus a 10 px margin on the 900 px grid: (x, z) with w along X and d along Z
// on front.png, rotated boxes swapped, or the rear face [u, v, w, h] on rear.png. The box is scaled to image px
// and clipped to the photo, and the crop is enlarged so that its longer side is 480 px. Photos and registration
// are read from the store. macOS sips does the cropping.
// Run from the repository root: node /tmp/asus-review-tools/crops.mjs /tmp/asus-review/crops
import {readFileSync, mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';

const out = process.argv[2];
if (!out) throw Error('Usage: node crops.mjs <output directory>');
mkdirSync(out);
const stored = sha => path.join('store', 'sha256', sha.slice(0, 2), sha);
const registration = JSON.parse(readFileSync(stored('215d678e54f15e8868566433de76adc3438e7961d2f6a81c803b5f390855c011'), 'utf8'));
const photos = {front: stored('bd23a97a19d5f0e01634ed86b41045ee7a1d51f1a1112ac6170fa2406ad8620f'), rear: stored('cdf81fb7530ba2687143590a1577c26ad2a730c091a34df95a47b09071cf09de')};
const IMAGE = 2000, SCALE = IMAGE / registration.grid, MARGIN = 10;

for (const part of registration.parts) {
  const turned = Math.abs(part.angle ?? 0) % 180 === 90;
  const [cx, cy, w, h] = part.face ?? [part.x, part.z, turned ? part.d : part.w, turned ? part.w : part.d];
  const left = Math.max(0, Math.round((cx - w / 2 - MARGIN) * SCALE)), top = Math.max(0, Math.round((cy - h / 2 - MARGIN) * SCALE));
  const right = Math.min(IMAGE, Math.round((cx + w / 2 + MARGIN) * SCALE)), bottom = Math.min(IMAGE, Math.round((cy + h / 2 + MARGIN) * SCALE));
  const file = path.join(out, part.id + '.png');
  execFileSync('sips', ['--cropToHeightWidth', String(bottom - top), String(right - left), '--cropOffset', String(top), String(left), part.face ? photos.rear : photos.front, '--out', file], {stdio: 'ignore'});
  execFileSync('sips', ['-Z', '480', file], {stdio: 'ignore'});
}
console.log(registration.parts.length + ' crops in ' + out);
```

Run: `node /tmp/asus-review-tools/crops.mjs /tmp/asus-review/crops`
Expected: `77 crops in /tmp/asus-review/crops`, in about 7 s. `sips` ships with macOS.

Open `/tmp/asus-review/crops/ATX_PWR.png` with the Read tool as a spot check. It should show the black 24-pin connector, upright, as 12 rows of 2 cells.

- [ ] **Step 2: Mark the components as candidates**

With the Edit tool, in each `library/components/<id>/1.0.0/component.json` below, replace `"status": "draft",` with `"status": "candidate",`: `am5-socket`, `am5-cooler-bracket`, `atx-mount-hole`, `m2-standoff`, `usb-a-receptacle`, `usb-c-receptacle`, `displayport-receptacle`, `hdmi-receptacle`, `rj45-jack`, `q-antenna-connector`, `audio-jack-3p5`, `flashback-button`.

Run: `node -e "for (const id of process.argv.slice(1)) console.log(id, require('./library/components/' + id + '/1.0.0/component.json').status)" am5-socket am5-cooler-bracket atx-mount-hole m2-standoff usb-a-receptacle usb-c-receptacle displayport-receptacle hdmi-receptacle rj45-jack q-antenna-connector audio-jack-3p5 flashback-button`
Expected:
```
am5-socket candidate
am5-cooler-bracket candidate
atx-mount-hole candidate
m2-standoff candidate
usb-a-receptacle candidate
usb-c-receptacle candidate
displayport-receptacle candidate
hdmi-receptacle candidate
rj45-jack candidate
q-antenna-connector candidate
audio-jack-3p5 candidate
flashback-button candidate
```

- [ ] **Step 3: Render the golden views**

```bash
for id in am5-socket am5-cooler-bracket atx-mount-hole m2-standoff usb-a-receptacle usb-c-receptacle displayport-receptacle hdmi-receptacle rj45-jack q-antenna-connector audio-jack-3p5 flashback-button; do echo "{\"component\":\"$id@1.0.0\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_render --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')); console.log(o.ok ? o.result.component + ' ' + o.result.renders.length + ' renders' : o.error)"; done
```

Expected:
```
am5-socket@1.0.0 3 renders
am5-cooler-bracket@1.0.0 3 renders
atx-mount-hole@1.0.0 3 renders
m2-standoff@1.0.0 3 renders
usb-a-receptacle@1.0.0 9 renders
usb-c-receptacle@1.0.0 3 renders
displayport-receptacle@1.0.0 3 renders
hdmi-receptacle@1.0.0 3 renders
rj45-jack@1.0.0 3 renders
q-antenna-connector@1.0.0 3 renders
audio-jack-3p5@1.0.0 9 renders
flashback-button@1.0.0 3 renders
```

Each component has three renders, `mating_face`, `oblique` and `geometry_only`, for each golden parameter combination, at 256 × 256 px, under `golden/combo-<n>-<mode>.png`.

- [ ] **Step 4: Review each component with a separate agent**

Dispatch one reviewer agent per component, a general-purpose agent, with the brief below. Fill in `<ref>` (`<id>@1.0.0`), `<id>`, `<task>` (`task20`) and, from the table above and the list after the brief, the instances, pages, photo, sources, findings and mount rule.
- Several components may be reviewed at once, but never one component by two agents.
- Wait until every reviewer has reported.
- If you cannot dispatch agents, stop here and send the controller the brief and the component list. Continue with the next step when the reviewers have reported.

The brief:

````markdown
You are reviewing the library component `<ref>` for release. You did not write it. Judge it only from the files below. Record your seven verdicts with the `component_review` tool, and change no file yourself: no edits, no shell writes into the repository.

Working directory: the repository root, `Mega_PC_Assistant/`.

Look at all of these with the Read tool:
- **The golden renders:** `library/components/<id>/1.0.0/golden/renders.json` lists each parameter combination and its three renders, `mating_face`, `oblique` and `geometry_only`. Open every PNG it lists.
- **What the component claims:** `library/components/<id>/1.0.0/component.json`, with its params, keying, shape tier and provenance, and `mating.mjs`, the geometry ported from e48523c `build.js`. Read them to learn what is modelled, not to decide what is right.
- **The product:** the photo crops of every instance that uses this component, `/tmp/asus-review/crops/<instance>.png` for <instances>. The full photos are `/tmp/asus-review/front.png`, `rear.png`, and `side.png`, an oblique view that shows heights.
- **The manual:** `/tmp/asus-review/manual.pdf`, pages <pages> (use the `pages` parameter), and the page 15 layout diagram `/tmp/asus-review/layout.png`.
- **Open job findings on these instances:** <findings>

The seven judgments:
- `housingProfile`: the outer housing shape and proportions.
- `cavity`: the opening, recess or shroud interior.
- `contactShape`: the contact form (posts, springs, fingers, pads) and its gender.
- `contactLayout`: the number of positions, the rows, the pitch, the populated and missing positions, and the numbering against the manual.
- `polarization`: the key, notch, missing pin or guide that fixes the orientation.
- `retention`: latches, friction ramps, retention tabs or screws.
- `matingFace`: the face a mating part meets, its outline and depth, seen from the mating side.

How to decide:
- `pass`: the renders show the feature, and it agrees with the crops and the manual at shape tier T1, the shape that a photo and a manual support. No supplier dimensions are claimed.
- `fail`: the sources show the feature differently, or the component does not model a feature the real part has. Name what is wrong or missing.
- `not_applicable`: only when the real part has no such feature, and only for `cavity` and `retention`<mount_rule>. The tool refuses it elsewhere.
- Every reason names the render files and crops or pages you compared and what you saw, and covers every parameter combination.

Record each judgment once. Write the request with the Write tool to `/tmp/asus-review/requests/<id>-<judgment>.json`, for example:

```json
{"component": "<ref>", "judgment": "housingProfile", "status": "pass", "reason": "…", "reviewer": "component-reviewer-<id>", "session": "plan3-<task>-<id>", "sourceIds": ["lib:asus-b650e-max-gaming-wifi-w-<photo>", "lib:asus-e25799-manual"]}
```

Then run:

```bash
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_review --input /tmp/asus-review/requests/<id>-<judgment>.json
```

- **`sourceIds`:** the `lib:` sources you compared with, from <sources>.
- **Errors:** if the tool answers `Component review for <ref> is locked; retry`, wait a few seconds and run it again. Any other error means the request is wrong; fix the request file, not the repository.

Report back one line per judgment, with its status and a short reason.
````

Fill-ins per component:
- **`am5-socket`:**
  - photo: `front`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:amd-computex-2022-am5`, `lib:asus-b650e-max-gaming-wifi-w-front`, `lib:asus-b650e-max-gaming-wifi-w-side`
  - findings: `finding-3`: AM5 pinLayout unknown. `lib:amd-computex-2022-am5` is the AMD press release of 23 May 2022, which states a 1718-pin LGA design; no socket drawing or CAD is available.
  - mount rule: (nothing)
- **`am5-cooler-bracket`:**
  - photo: `front`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-front`
  - findings: none
  - mount rule: ", and for this mount also `contactShape`, `contactLayout` and `polarization`"
- **`atx-mount-hole`:**
  - photo: `front`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-layout`, `lib:asus-b650e-max-gaming-wifi-w-front`
  - findings: none
  - mount rule: ", and for this mount also `contactShape`, `contactLayout` and `polarization`"
- **`m2-standoff`:**
  - photo: `front`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-e25799-layout`, `lib:asus-b650e-max-gaming-wifi-w-front`
  - findings: none
  - mount rule: ", and for this mount also `contactShape`, `contactLayout` and `polarization`"
- **`usb-a-receptacle`:**
  - photo: `rear`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-rear`, `lib:asus-b650e-max-gaming-wifi-w-side`
  - findings: `finding-4`: USB10_6 retention defect; the rear crop shows retention tabs that the shell omits.
  - mount rule: (nothing)
- **`usb-c-receptacle`:**
  - photo: `rear`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-rear`, `lib:asus-b650e-max-gaming-wifi-w-side`
  - findings: none
  - mount rule: (nothing)
- **`displayport-receptacle`:**
  - photo: `rear`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-rear`, `lib:asus-b650e-max-gaming-wifi-w-side`
  - findings: none
  - mount rule: (nothing)
- **`hdmi-receptacle`:**
  - photo: `rear`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-rear`, `lib:asus-b650e-max-gaming-wifi-w-side`
  - findings: none
  - mount rule: (nothing)
- **`rj45-jack`:**
  - photo: `rear`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-rear`, `lib:asus-b650e-max-gaming-wifi-w-side`
  - findings: none
  - mount rule: (nothing)
- **`q-antenna-connector`:**
  - photo: `rear`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-rear`, `lib:asus-b650e-max-gaming-wifi-w-side`
  - findings: none
  - mount rule: (nothing)
- **`audio-jack-3p5`:**
  - photo: `rear`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-rear`, `lib:asus-b650e-max-gaming-wifi-w-side`
  - findings: none
  - mount rule: (nothing)
- **`flashback-button`:**
  - photo: `rear`
  - sources: `lib:e48523c-asus-build-js`, `lib:e48523c-asus-registration`, `lib:asus-e25799-manual`, `lib:asus-b650e-max-gaming-wifi-w-rear`, `lib:asus-b650e-max-gaming-wifi-w-side`
  - findings: none
  - mount rule: ", and for this mount also `contactShape`, `contactLayout` and `polarization`"

`<instances>`, `<pages>` and the photo come from the table. Where the mount rule is "(nothing)", drop `<mount_rule>` from the brief.

- [ ] **Step 5: Check that every component has seven verdicts**

Run: `node -e "for (const id of process.argv.slice(1)) { const r = require('./library/components/' + id + '/1.0.0/review.json'); const j = Object.entries(r.judgments).map(([k, v]) => k + ':' + v.at(-1).status); console.log(id, j.length, j.join(' ')); }" am5-socket am5-cooler-bracket atx-mount-hole m2-standoff usb-a-receptacle usb-c-receptacle displayport-receptacle hdmi-receptacle rj45-jack q-antenna-connector audio-jack-3p5 flashback-button`
Expected: one line per component, each with `7` and the seven judgments in the order the reviewer recorded them. A prototype line from the scratch run:
```
atx-mount-hole 7 housingProfile:pass cavity:not_applicable contactShape:not_applicable contactLayout:not_applicable polarization:not_applicable retention:not_applicable matingFace:pass
```

If a component has fewer than seven, send its reviewer back for the missing judgments. Do not record them yourself.

- [ ] **Step 6: Release the components**

```bash
for id in am5-socket am5-cooler-bracket atx-mount-hole m2-standoff usb-a-receptacle usb-c-receptacle displayport-receptacle hdmi-receptacle rj45-jack q-antenna-connector audio-jack-3p5 flashback-button; do echo "{\"component\":\"$id@1.0.0\"}" | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call component_release --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? r.component + (r.released ? ' released' : ' not released: ' + r.issues.join('; ')) : o.error)"; done
```

Expected: one line per component.
- A component whose seven verdicts pass, or are allowed `not_applicable`, prints `<id>@1.0.0 released`.
- Any other prints `not released:` and the failing gate issues, and `component_release` exits with code 2. The scratch prototype printed `usb-a-receptacle@1.0.0 not released: retention failed (agent scratch-reviewer): …`.
- If you run the loop again, a released version answers `<id>@1.0.0 is released; released versions never change, so create a new version`. That is expected.

Write down the released and the not-released components, with each failed judgment and its reason, for the task report and for Task 22.

- [ ] **Step 7: Rebuild the board against the released versions**

The job's `build-manifest.json` pins each component's `releaseSha256`, which is `null` until the component is released. Rebuild so it records the releases:

```bash
echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","reason":"Rebuild after the component reviews and releases of Tasks 19 and 20, so the build manifest pins the released versions"}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_build --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result ?? {}; console.log(o.ok ? JSON.stringify({built: r.built, revision: r.revision, revisionsUsed: r.revisionsUsed, libraryIssues: r.libraryIssues.length, written: r.written}) : o.error)"
```

Expected: `{"built":true,"revision":null,"revisionsUsed":1,"libraryIssues":<N>,"written":["build-manifest.json"]}`. N is the number of components, from Tasks 19 and 20 together, that were not released.
- The GLB bytes do not depend on a component's lifecycle, so no model revision is used and the budget stays at 1 of 3. The scratch prototype wrote only `build-manifest.json` after one release.
- If no component was released at all, `written` is `[]`.
- Each remaining library issue names a component that is not released, for example `usb-a-receptacle@1.0.0 is candidate; only released components can ship`.

Run: `shasum -a 256 jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb`
Expected: `a536e94f89160e841672b2b0d6b0bfbf33440898647d77b4855191bd7af8737c`, the Task 16 hash, so the Task 18 regression acceptance still describes this model. If it differs, stop and report to the controller: a component's geometry changed during its review.

Run the `part_next` command from Task 16 Step 10.
Expected: `library fail <N>`, with the same N. The other lines are as in Task 16, apart from `tiers`, which may be lower now that some components pass their judgments.

- [ ] **Step 8: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 41, 18, 16, 53, 10, which is 294 in all, unchanged. The checks use synthetic components in temporary roots.

- [ ] **Step 9: Commit**

```bash
git add library/components/am5-socket library/components/am5-cooler-bracket library/components/atx-mount-hole library/components/m2-standoff library/components/usb-a-receptacle library/components/usb-c-receptacle library/components/displayport-receptacle library/components/hdmi-receptacle library/components/rj45-jack library/components/q-antenna-connector library/components/audio-jack-3p5 library/components/flashback-button jobs/motherboard/asus-b650e-max-gaming-wifi-w
git commit -m "feat: component reviews and releases for the AM5 to flashback-button components, and a rebuild that pins the released versions"
```

Put the released and not-released lists in the task report.

- [ ] **Step 10: Remove the scratch files**

Run this as a command of its own:

```bash
rm -r /tmp/asus-review /tmp/asus-review-tools
```

### Task 21: ATX kind rule

Decision P11 adds the first kind rule (spec §5, "Kind rules"). It is a measured check (spec §7) that takes the ATX board size and mounting-hole positions from a fetched specification, and it grants T2 form-factor placement (spec §3, "form-factor standard position, such as ATX holes … → T2") to the holes it verifies.

**The source.** It is the *ATX Specification, Version 2.2* (Intel Corporation, 2003–2004), as formfactors.org published it at `developer/specs/atx2_2.pdf`. formfactors.org no longer serves it, so the task fetches the Internet Archive's copy of 16 January 2013. That copy is 432,044 bytes with sha256 `f6eac560afb88f08c0631e93837d29917c00be5b4a093a9f0140b03ee11a4e9e`, and it is 26 pages long. It was fetched on 2026-12-08, and the archive's undated URL redirects to this snapshot.
- It is imported once as the library source `lib:atx-specification-2-2`, which the rule cites, and once as the job receipt `atx-spec`, which `part.json` cites. Both come from the same bytes in the store.
- **License: `redistributable`.** The brief says that standards follow their own terms. Paragraph 4 of the specification's "Important Information and Disclaimers" grants "a non-exclusive copyright license … to reproduce this specification for any purpose provided this 'Important Information and Disclaimers' section (paragraphs 1-4) is provided in whole". The store keeps the whole, unmodified PDF, so that condition holds. Library sources are permanent, so this flag is permanent.
- **If the fetch fails** or gives other bytes, there is no authoritative copy, and the rule is skipped (brief item 11). Step 1 says what to report.

**What the rule takes from the specification:**
- **3.1 Board Size, p. 9:** "A full size ATX board is 12" wide by 9.6" deep (305mm x 244mm)". Figure 3 repeats the 12.000 and 9.600 in dimensions.
- **3.2 Mounting Hole Placement, Table 2 and Figure 2, pp. 9–10:** ATX boards use holes A, C, F, G, H, J, K, L and M. Hole B "is not required for ATX designs", so it is not a rule location.
- **Figure 3, p. 12, in inches:** datum hole A is 0.400 from the rear edge and 0.650 from the edge beyond the expansion slots. From A, the holes are at:
  - C 4.900, and B 3.100, along the rear row
  - F (11.100, 0.900)
  - G, H and J at 6.100 toward the front, with H at 4.900 and J at 11.100
  - K, L and M at 8.950, in the same columns

  The figure gives the hole diameter as "10X Ø .156". The rule does not check it.

**The rule:**
- **Frame:** in the motherboard frame the rear edge is the board body's minimum x, and the slot-end edge is its maximum z. The rear I/O end is at the minimum z. A Figure 3 location (u, v) is therefore at `x = rear + 25.4 (0.400 + v)` and `z = slotEnd − 25.4 (0.650 + u)`, where u runs from A toward the rear I/O end and v from the rear edge toward the front.
- **Outline:** the measured body must be 243.84 × 304.8 mm within 0.25 mm. Section 3.1 itself states the size as 305 × 244 mm, which is at most 0.2 mm from the inch values, so a board built to either statement passes. The ASUS body is 244 × 305 mm.
- **Holes:** every instance whose position cites the standard is measured at its interface node. It must sit within 0.01 mm of an ATX location, the frames tolerance, because a form-factor position is the standard's own number. No two instances may sit on one location.
- **What counts as citing the standard:** a job receipt with the same bytes as the rule's library source. The receipt's ID does not matter. A citation from a board whose `identity.formFactor` is not `ATX` fails the gate, whether it comes from the outline or from an instance.
- **Tiers:** a citing instance that the rule verifies keeps its claimed placement tier. One that the rule does not verify counts as T0, and the measured gate fails. Placement claims that cite other sources are unchanged: a board drawing supports up to T3 (spec §3), and checking those needs a drawing check, which is milestone 3 work.

The rule lives in `generators/motherboard/kind-rules.mjs` (spec §5: "Each generator carries kind rules"). `generate.mjs` re-exports it as `kindRules`, and the measured gate in `build-job.mjs` runs it. The generator version stays 0.3.0, because no output byte changes.

**The ASUS job:**
- **Holes:** each of the nine registered holes moves onto the ATX location nearest to it, by 0.07 to 0.29 mm. Its position becomes T2 and cites `atx-spec`, with the photo and the registration kept as the evidence that names the letter.
- **Outline:** `body.outlineMm` becomes T2 and cites `atx-spec` before the manual.
- **Effect:** the drilled holes move with the instances, so `model.glb` changes, and this build is model revision 2 of 3.
- **Tiers:** the holes' achieved tier stays at most T1, because `atx-mount-hole` has shape tier T1 and has no drawing for a T2 version. Their T2 gap changes from "placement T0" to "shape T1".
- **Regression:** the Task 18 regression is run again on the new model and recorded as `regression-e48523c-2`. Moving the holes touches no contact and no interface ID.

This was run in the Task 16 scratch copy on 2026-12-08, at the Task 20 state with the Task 15 fix round applied:
- The fetch gave the hash above.
- All nine holes and the outline pass.
- An identical rebuild records no revision.
- The regression still passes, with its worst contact at 0.0312 mm.

**Files:**
- Create: `generators/motherboard/kind-rules.mjs`
- Modify:
  - `generators/motherboard/generate.mjs`: re-export `kindRules`
  - `skills/pc-part-reconstruction/scripts/build-job.mjs`: `measureKindRules`, run by `buildGates`
  - `skills/pc-part-reconstruction/scripts/tiered-gates.mjs`: a failed kind-rule placement counts as T0
  - `jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/part-from-e48523c.mjs`: the holes on their ATX locations, and the outline citing the specification
- Test: `skills/pc-part-reconstruction/scripts/check-build.mjs`
- Modify through the tools:
  - `library/sources/index.json` and `store/sha256/f6/f6eac560…` (`library_source_import`)
  - the job's `workflow.json`: the `atx-spec` receipt (`source_import`), revision 2 (`part_build`) and the ledger anchor
  - the job's `part.json` (the script), `model.glb`, `asset.json` and `build-manifest.json` (`part_build`)
  - the job's evidence ledger: entry 6 (`acceptance_record`)
  - `review/regression-e48523c.json` (the Task 18 script)
- Scratch, outside the repository: `/tmp/asus-atx/`, holding only the downloaded PDF, and `/tmp/asus-atx-pages/`, holding the rendered pages, both removed in Step 13

**Interfaces:**
- Consumes:
  - `library_source_import` and `source_import` (Task 3)
  - `librarySources` from `library.mjs`
  - `bounds` from `glb-reader.mjs`
  - `interfaceTier` from `tiers.mjs`, unchanged
  - the Task 16 job script, the Task 18 regression script and `acceptance_record` (Task 7)
- Produces:
  - **`kind-rules.mjs`:**
    - constants: `INCH_MM`, `ATX` (`{source, boardIn, datumIn, holesIn}`), `OUTLINE_TOLERANCE_MM = 0.25` and `HOLE_TOLERANCE_MM = 0.01`
    - `atxHoleCentres({rearEdgeMm, slotEdgeMm})`, which returns `{letter: [x, z]}`
    - `measureAtx({outline: {min, max}, claims: [{id, centreMm}]})`, which returns `{issues, verified, holes}`
    - `kindRules = [{id: 'atx', source, scope, applies(part), measure}]`
  - **`generate.mjs`:** exports `kindRules`. A generator without it has no kind rules.
  - **`buildGates`:**
    - `measured[id].placement` is `'pass'` or `'fail'`, for instances that cite a kind rule's standard only
    - the rule's issues join the measured gate, prefixed `kind rule <id>: `
  - **`tieredGates`:** the placement tier is T0 when `measured[id].placement` is `'fail'`
  - **The ASUS job:** `lib:atx-specification-2-2`, the receipt `atx-spec`, revision 2, and ledger entry 6 (`regression-e48523c-2`)

- [ ] **Step 1: Fetch the specification**

Downloaded files are untrusted, so the PDF goes into a new, empty directory, and nothing is run from there.

```bash
mkdir /tmp/asus-atx
curl -sS --fail --max-time 120 -o /tmp/asus-atx/atx2_2.pdf "https://web.archive.org/web/20130116112640id_/http://www.formfactors.org/developer/specs/atx2_2.pdf"
shasum -a 256 /tmp/asus-atx/atx2_2.pdf
wc -c < /tmp/asus-atx/atx2_2.pdf
```

Expected: `f6eac560afb88f08c0631e93837d29917c00be5b4a093a9f0140b03ee11a4e9e  /tmp/asus-atx/atx2_2.pdf`, then `432044`.

If `curl` fails or the hash differs, there is no authoritative copy.
- Report the URL, the error or the hash you got, and the byte count to the controller.
- Remove `/tmp/asus-atx`, and make no other change. Task 21 is then skipped, the holes keep their T0 placement, and Task 22 goes ahead.
- Do not take numbers from any other copy or from memory (spec §16).

- [ ] **Step 2: Check the rule's numbers against the specification**

```bash
mkdir /tmp/asus-atx-pages
pdftoppm -r 300 -f 9 -l 12 -png /tmp/asus-atx/atx2_2.pdf /tmp/asus-atx-pages/p
sips -r 90 /tmp/asus-atx-pages/p-12.png --out /tmp/asus-atx-pages/figure-3.png
sips --cropToHeightWidth 600 1000 --cropOffset 200 780 /tmp/asus-atx-pages/figure-3.png --out /tmp/asus-atx-pages/rear-left.png
sips --cropToHeightWidth 600 1000 --cropOffset 200 1650 /tmp/asus-atx-pages/figure-3.png --out /tmp/asus-atx-pages/rear-right.png
sips --cropToHeightWidth 1300 450 --cropOffset 450 750 /tmp/asus-atx-pages/figure-3.png --out /tmp/asus-atx-pages/left.png
sips --cropToHeightWidth 550 1900 --cropOffset 1450 780 /tmp/asus-atx-pages/figure-3.png --out /tmp/asus-atx-pages/front.png
```

Expected: `p-09.png` to `p-12.png`, `figure-3.png` and the four crops. Page 12 is printed sideways, so `figure-3.png` turns it upright. If `pdftoppm` is missing, open pages 9–12 of the PDF with the Read tool instead.

Open each page and crop with the Read tool, and check:
- **`p-09.png`:** the 3.1 sentence quoted above, and Table 2.
- **`p-10.png`:** the Figure 2 table. The ATX row reads `A, C, F, G, H, J, K, L, M`.
- **`rear-left.png`:** `.400` from the rear edge to `DATUM 0,0`, and the rear-row hole at `3.100`.
- **`rear-right.png`:** the hole below the rear I/O area, `.900` below the datum row.
- **`left.png`:** `6.100`, `8.950` and `9.600`.
- **`front.png`:** `.650`, `4.900`, `11.100` and `12.000`.

These must match the `ATX` constant in Step 4. If any number differs, stop and report it to the controller; the rule must follow the specification.

- [ ] **Step 3: Import the specification as a library source and a job receipt**

```bash
echo '{"id":"atx-specification-2-2","kind":"standard","title":"ATX Specification Version 2.2, Intel Corporation 2003-2004","locator":"Version 2.2, 26 pages: 3.1 Board Size p. 9; 3.2 Mounting Hole Placement, Table 2 p. 9 and Figure 2 p. 10; Figure 3 Sample ATX Layout Diagram p. 12, dimensions in inches from datum hole A","license":"redistributable","path":"/tmp/asus-atx/atx2_2.pdf","sha256":"f6eac560afb88f08c0631e93837d29917c00be5b4a093a9f0140b03ee11a4e9e","url":"https://web.archive.org/web/20130116112640id_/http://www.formfactors.org/developer/specs/atx2_2.pdf"}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call library_source_import --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? JSON.stringify({id: r.id, kind: r.kind, license: r.license, sha256: r.sha256, bytes: r.bytes}) : o.error)"
```

Expected: `{"id":"lib:atx-specification-2-2","kind":"standard","license":"redistributable","sha256":"f6eac560afb88f08c0631e93837d29917c00be5b4a093a9f0140b03ee11a4e9e","bytes":432044}`

```bash
echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","id":"atx-spec","kind":"standard","path":"/tmp/asus-atx/atx2_2.pdf","sha256":"f6eac560afb88f08c0631e93837d29917c00be5b4a093a9f0140b03ee11a4e9e","url":"https://web.archive.org/web/20130116112640id_/http://www.formfactors.org/developer/specs/atx2_2.pdf","locator":"ATX Specification Version 2.2: 3.1 Board Size p. 9; Figure 3 Sample ATX Layout Diagram p. 12, mounting holes in inches from datum hole A","license":"redistributable","origin":"formfactors.org developer/specs/atx2_2.pdf as archived by the Internet Archive on 2013-01-16, the bytes of lib:atx-specification-2-2"}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call source_import --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? JSON.stringify({id: r.id, kind: r.kind, store: r.store, license: r.license, sha256: r.sha256, bytes: r.bytes}) : o.error)"
```

Expected: `{"id":"atx-spec","kind":"standard","store":true,"license":"redistributable","sha256":"f6eac560afb88f08c0631e93837d29917c00be5b4a093a9f0140b03ee11a4e9e","bytes":432044}`

Run each import once only. Library sources and receipt IDs are permanent, so a second call is refused with `already exists`.

- [ ] **Step 4: Write the failing rule test**

In `skills/pc-part-reconstruction/scripts/check-build.mjs`, add this import with the others, after the `../../../generators/motherboard/generate.mjs` import:

```js
import {ATX, atxHoleCentres, measureAtx, kindRules} from '../../../generators/motherboard/kind-rules.mjs';
```

Add this test immediately before the final `console.log` line. The expected centres are computed by hand from Figure 3, so they do not depend on the code under test.

```js
await test('The ATX rule takes the Figure 3 holes from datum A and passes a board built to 3.1 in inches or in millimetres', async () => {
  // Hand-computed from ATX 2.2 Figure 3: datum A is 0.400 in from the rear edge and 0.650 in from the slot-end edge.
  const expected = {A: [10.16, 288.29], C: [10.16, 163.83], F: [33.02, 6.35], G: [165.1, 288.29], H: [165.1, 163.83], J: [165.1, 6.35], K: [237.49, 288.29], L: [237.49, 163.83], M: [237.49, 6.35]};
  const centres = atxHoleCentres({rearEdgeMm: 0, slotEdgeMm: 304.8});
  assert.deepEqual(Object.keys(centres), Object.keys(expected));
  for (const [letter, centre] of Object.entries(expected)) near(centres[letter], centre, 1e-9);
  const board = (width, depth) => ({min: [0, -1.6, 0], max: [width, 0, depth]});
  const on = (holes, letters) => letters.map(letter => ({id: 'MH_' + letter, centreMm: holes[letter]}));
  const letters = Object.keys(expected);
  assert.deepEqual(measureAtx({outline: board(243.84, 304.8), claims: on(centres, letters)}), {issues: [], verified: letters.map(l => 'MH_' + l), holes: Object.fromEntries(letters.map(l => [l, 'MH_' + l]))});
  assert.deepEqual(measureAtx({outline: board(244, 305), claims: on(atxHoleCentres({rearEdgeMm: 0, slotEdgeMm: 305}), ['A', 'M'])}).verified, ['MH_A', 'MH_M']);
  // Bypass attempts: 0.05 mm off its hole, on hole B (no longer used), two on one hole, and a board 4.8 mm short.
  const atx = claims => measureAtx({outline: board(243.84, 304.8), claims});
  assert.deepEqual(atx([{id: 'MH1', centreMm: [centres.A[0] + 0.05, centres.A[1]]}]), {issues: ['MH1 is 0.0500 mm from ATX hole A (tolerance 0.01 mm)'], verified: [], holes: {}});
  assert.deepEqual(atx([{id: 'MH1', centreMm: [10.16, 304.8 - 25.4 * (0.65 + 3.1)]}]).issues, ['MH1 is 45.7200 mm from ATX hole C (tolerance 0.01 mm)']);
  assert.deepEqual(atx([{id: 'MH1', centreMm: centres.M}, {id: 'MH2', centreMm: centres.M}]).issues, ['MH2 and MH1 both sit on ATX hole M']);
  assert.deepEqual(atx([{id: 'MH1', centreMm: null}]).issues, ['MH1 has no interface node to measure']);
  const short = measureAtx({outline: board(243.84, 300), claims: on(atxHoleCentres({rearEdgeMm: 0, slotEdgeMm: 300}), ['A'])});
  assert.deepEqual(short, {issues: ['ATX board depth (z) is 300.0000 mm, expected 304.8 mm (tolerance 0.25 mm)'], verified: [], holes: {A: 'MH_A'}});
  assert.deepEqual(kindRules.map(rule => [rule.id, rule.source]), [['atx', 'lib:atx-specification-2-2']]);
  assert.equal(ATX.source, 'lib:atx-specification-2-2');
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: no `PASS` lines; `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../generators/motherboard/kind-rules.mjs' imported from .../scripts/check-build.mjs`; exit code 1.

- [ ] **Step 5: Write the rule**

Create `generators/motherboard/kind-rules.mjs`:

```js
// Motherboard kind rules (design spec §5 "Kind rules" and §7 "Measured checks"). Form-factor numbers come only from
// a cited standard in library/sources, never from memory. part_build's measured gate runs every rule that applies
// to a part against model.glb (build-job.mjs measureKindRules).
//
// The ATX rule, from lib:atx-specification-2-2, ATX Specification Version 2.2 (Intel, 2003-2004):
//   - 3.1 Board Size, p. 9: "12" wide by 9.6" deep (305mm x 244mm)"; Figure 3, p. 12: 12.000 and 9.600 in.
//   - 3.2 Mounting Hole Placement, Table 2 and Figure 2, pp. 9-10: ATX boards use holes A, C, F, G, H, J, K, L and
//     M. B is "no longer used" for ATX designs, so it is not a rule location.
//   - Figure 3, p. 12, dimensions the holes in inches from datum hole A, which is 0.400 in from the rear edge and
//     0.650 in from the edge beyond the expansion slots. Its u runs from datum A toward the rear I/O end and its v
//     from the rear edge toward the front.
// In the motherboard frame the rear edge is the board body's minimum x and the slot-end edge its maximum z; the rear
// I/O end is at the minimum z. A location (u, v) is at x = rear + 25.4 (0.400 + v), z = slotEnd - 25.4 (0.650 + u).
// The hole diameter (Figure 3: 10X Ø .156) is not checked.
export const INCH_MM = 25.4;
export const ATX = {
  source: 'lib:atx-specification-2-2',
  boardIn: {width: 9.6, depth: 12},
  datumIn: {fromRearEdge: 0.4, fromSlotEdge: 0.65},
  holesIn: {A: [0, 0], C: [4.9, 0], F: [11.1, 0.9], G: [0, 6.1], H: [4.9, 6.1], J: [11.1, 6.1], K: [0, 8.95], L: [4.9, 8.95], M: [11.1, 8.95]}
};
// 3.1 states 12 x 9.6 in as 305 x 244 mm, so a board built to either statement passes: 0.2 mm apart at most.
export const OUTLINE_TOLERANCE_MM = 0.25;
// A form-factor position is the standard's number, so a hole must sit on it, to the frames tolerance.
export const HOLE_TOLERANCE_MM = 0.01;

// Board-frame [x, z] centre, in mm, of every ATX hole location, from the board's rear and slot-end edges.
export function atxHoleCentres({rearEdgeMm, slotEdgeMm}) {
  return Object.fromEntries(Object.entries(ATX.holesIn).map(([letter, [u, v]]) => [letter, [
    rearEdgeMm + INCH_MM * (ATX.datumIn.fromRearEdge + v),
    slotEdgeMm - INCH_MM * (ATX.datumIn.fromSlotEdge + u)
  ]]));
}

// The ATX rule. outline: the measured board body bounds {min, max} in mm. claims: [{id, centreMm: [x, z] | null}],
// the instances whose position evidence cites the ATX specification, measured at their interface nodes.
// Returns {issues, verified: [instance IDs], holes: {letter: instance ID}}. A claim is verified when the outline
// passes and the claim is the first to sit on its ATX location.
export function measureAtx({outline, claims}) {
  const issues = [];
  const measured = {width: outline.max[0] - outline.min[0], depth: outline.max[2] - outline.min[2]};
  for (const [name, axis] of [['width', 'x'], ['depth', 'z']]) {
    const expected = Math.round(INCH_MM * ATX.boardIn[name] * 1e6) / 1e6;
    if (Math.abs(measured[name] - expected) > OUTLINE_TOLERANCE_MM) {
      issues.push('ATX board ' + name + ' (' + axis + ') is ' + measured[name].toFixed(4) + ' mm, expected ' + expected + ' mm (tolerance ' + OUTLINE_TOLERANCE_MM + ' mm)');
    }
  }
  const outlinePassed = !issues.length;
  const centres = Object.entries(atxHoleCentres({rearEdgeMm: outline.min[0], slotEdgeMm: outline.max[2]}));
  const away = (centre, point) => Math.hypot(centre[0] - point[0], centre[1] - point[1]);
  const holes = {}, verified = [];
  for (const claim of claims) {
    if (!claim.centreMm) {
      issues.push(claim.id + ' has no interface node to measure');
      continue;
    }
    const [letter, centre] = centres.reduce((a, b) => (away(b[1], claim.centreMm) < away(a[1], claim.centreMm) ? b : a));
    const offset = away(centre, claim.centreMm);
    if (offset > HOLE_TOLERANCE_MM) issues.push(claim.id + ' is ' + offset.toFixed(4) + ' mm from ATX hole ' + letter + ' (tolerance ' + HOLE_TOLERANCE_MM + ' mm)');
    else if (holes[letter]) issues.push(claim.id + ' and ' + holes[letter] + ' both sit on ATX hole ' + letter);
    else {
      holes[letter] = claim.id;
      if (outlinePassed) verified.push(claim.id);
    }
  }
  return {issues, verified, holes};
}

// scope says which parts a rule covers, for the issue when a part outside it cites the rule's standard.
export const kindRules = [
  {id: 'atx', source: ATX.source, scope: 'boards with identity.formFactor "ATX"', applies: part => part?.identity?.formFactor === 'ATX', measure: measureAtx}
];
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `54 generator and build tests passed; all parts, components and sources are synthetic.`; exit code 0.

- [ ] **Step 6: Write the failing measured-gate tests**

These tests build SYNTHETIC ATX jobs in their own temporary library. A sentence stands in for the specification's bytes: the tests check how claims are found and judged, and Step 4 already checks the numbers. Add them immediately before the final `console.log` line:

```js
// A SYNTHETIC ATX board in its own library: the syntheticPart headers on a 243.84 x 304.8 mm board, MH1 on ATX hole
// A and MH2, on the bottom side, on M. The outline and both mounts cite the job receipt atx, a store copy of the
// library's stand-in for lib:atx-specification-2-2. The stand-in is a sentence, not the specification.
const atxRoots = resolveRoots(await createLibrary());
await releaseFixtures(atxRoots);
const atxStandIn = path.join(path.dirname(atxRoots.libraryRoot), 'atx-stand-in.pdf');
await writeFile(atxStandIn, 'SYNTHETIC stand-in for lib:atx-specification-2-2 in software tests; not the ATX specification');
await executeTool('library_source_import', {id: 'atx-specification-2-2', kind: 'standard', title: 'SYNTHETIC ATX specification stand-in', locator: 'SYNTHETIC Figure 3', license: 'restricted', path: atxStandIn}, {roots: atxRoots});
function atxPart({formFactor = 'ATX', depth = 304.8, offsetMm = 0} = {}) {
  const part = syntheticPart();
  part.identity.formFactor = formFactor;
  Object.assign(part.body.outlineMm, {width: 243.84, depth, tier: 'T2', sources: ['atx', 'manual']});
  const holes = atxHoleCentres({rearEdgeMm: 0, slotEdgeMm: depth});
  const [mh1, mh2] = part.instances.filter(i => i.id.startsWith('MH'));
  mh1.placement.positionMm = [holes.A[0] + offsetMm, 0, holes.A[1]];
  mh2.placement.positionMm = [holes.M[0], -1.6, holes.M[1]];
  for (const mount of [mh1, mh2]) mount.evidence.position = {tier: 'T2', sources: ['atx'], locator: 'SYNTHETIC ATX Figure 3'};
  return part;
}
async function atxJob(part, {roots = atxRoots, file = atxStandIn} = {}) {
  const job = await createBuildJob(roots, {part});
  await executeTool('source_import', {job, id: 'atx', kind: 'standard', path: file, locator: 'SYNTHETIC ATX Figure 3'}, {roots});
  await runBuild(job, 'SYNTHETIC ATX build', roots);
  return job;
}

await test('A position citing the ATX specification counts as T2 only while the measured gate finds it on its ATX hole', async () => {
  const onHoles = await atxJob(atxPart());
  assert.deepEqual((await gatesOf(onHoles, atxRoots)).measured, {
    JHDR1: {contacts: 'pass', frames: 'pass'}, FAN1: {contacts: 'pass', frames: 'pass'},
    MH1: {contacts: 'pass', frames: 'pass', placement: 'pass'}, MH2: {contacts: 'pass', frames: 'pass', placement: 'pass'}
  });
  await reviewTieredJob(onHoles);
  const passing = await verify(onHoles, atxRoots);
  assert.equal(passing.ready, true, JSON.stringify(passing.gates.filter(g => g.status !== 'pass')));
  assert.deepEqual(passing.tiers.tiers.interfaces, {JHDR1: 'T2', FAN1: 'T1', MH1: 'T2', MH2: 'T2'});
  // Bypass attempt: MH1 claims the standard from 0.05 mm away. Its placement counts as T0 and the measured gate fails.
  const off = await atxJob(atxPart({offsetMm: 0.05}));
  await reviewTieredJob(off);
  const failing = await verify(off, atxRoots);
  assert.deepEqual(gateOf(failing, 'measured').issues, ['kind rule atx: MH1 is 0.0500 mm from ATX hole A (tolerance 0.01 mm)']);
  assert.deepEqual(failing.tiers.tiers.interfaces, {JHDR1: 'T2', FAN1: 'T1', MH1: 'T1', MH2: 'T2'});
  assert.match(failing.tiers.details.MH1.missing.T2.join('; '), /instance tier T0 is below T2 \(shape T2, placement T0\)/);
  assert.equal(failing.ready, false);
});

await test('The ATX rule fails a citation from a board that is not ATX, a board of the wrong size and a library without the standard', async () => {
  const measuredIssues = async job => issuesOf(await gatesOf(job, atxRoots), 'measured');
  const outside = what => 'kind rule atx: ' + what + ' cites lib:atx-specification-2-2, but the rule covers only boards with identity.formFactor "ATX"';
  assert.equal(await measuredIssues(await atxJob(atxPart({formFactor: null}))), ['body.outlineMm', 'MH1 position', 'MH2 position'].map(outside).join('; '));
  const short = await atxJob(atxPart({depth: 300}));
  assert.equal(await measuredIssues(short), 'kind rule atx: ATX board depth (z) is 300.0000 mm, expected 304.8 mm (tolerance 0.25 mm)');
  assert.equal((await gatesOf(short, atxRoots)).measured.MH1.placement, 'fail');
  // A receipt is the standard by its bytes, not its name: other bytes under the ID atx make no ATX claim.
  const otherBytes = path.join(path.dirname(atxRoots.libraryRoot), 'not-atx.pdf');
  await writeFile(otherBytes, 'SYNTHETIC document that is not the ATX stand-in');
  const unrelated = await atxJob(atxPart({offsetMm: 0.05}), {file: otherBytes});
  assert.equal(await measuredIssues(unrelated), '');
  assert.equal((await gatesOf(unrelated, atxRoots)).measured.MH1.placement, undefined);
  // The shared test library has no lib:atx-specification-2-2, so an ATX board there cannot be checked.
  const missing = await atxJob(atxPart(), {roots: released});
  assert.equal(issuesOf(await gatesOf(missing), 'measured'), 'kind rule atx: Library source lib:atx-specification-2-2 is not in library/sources/index.json');
});
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 54 `PASS` lines, then `AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal`, because the measured gate has no `placement` results yet; exit code 1.

- [ ] **Step 7: Run the kind rules in the measured gate**

In `generators/motherboard/generate.mjs`, insert after `export const generator = {id: 'motherboard', version: '0.3.0'};`:

```js
// The motherboard kind rules, which part_build's measured gate runs against model.glb. They change no output.
export {kindRules} from './kind-rules.mjs';
```

In `skills/pc-part-reconstruction/scripts/build-job.mjs`, change the `glb-reader.mjs` import to:

```js
import {readGeometry, bounds, contactCentres} from './glb-reader.mjs';
```

At the end of `measureInstances`, replace `  return {issues, byInterface};` with `  return {issues, byInterface, geometry};`. Then insert after the closing brace of `measureInstances`:

```js

// Kind rules, exported by the generator as kindRules (generators/<id>/kind-rules.mjs). A rule runs when it applies to
// the part, or when the board outline or an instance position cites the rule's standard: a job receipt with the
// bytes of the rule's library source. Each citing instance is measured at its interface node, and its placement
// passes only when the rule verifies it. A rule that cannot run fails the measured gate.
async function measureKindRules({resolved, geometry, roots}) {
  const issues = [], placement = {};
  const part = resolved.part;
  for (const rule of resolved.generator.kindRules ?? []) {
    const where = 'kind rule ' + rule.id + ': ';
    const {entries, issues: sourceIssues} = await librarySources(roots, [rule.source]);
    const entry = entries.get(rule.source);
    const standard = new Set(resolved.sources.filter(s => entry && s.sha256 === entry.sha256).map(s => s.id));
    const cites = sources => (sources ?? []).some(id => standard.has(id));
    const citing = part.instances.filter(i => cites(i.evidence?.position?.sources));
    const outlineCites = cites(part.body?.outlineMm?.sources);
    const applies = rule.applies(part);
    if (!applies && !citing.length && !outlineCites) continue;
    for (const instance of citing) placement[instance.id] = 'fail';
    if (!entry) {
      issues.push(...sourceIssues.map(issue => where + issue));
      continue;
    }
    if (!applies) {
      const outside = what => where + what + ' cites ' + rule.source + ', but the rule covers only ' + rule.scope;
      if (outlineCites) issues.push(outside('body.outlineMm'));
      for (const instance of citing) issues.push(outside(instance.id + ' position'));
      continue;
    }
    const body = geometry.byName.get('body');
    if (!body) {
      issues.push(where + 'model.glb has no body node to measure');
      continue;
    }
    const box = bounds(geometry.subtree(body).flatMap(n => geometry.vertices(n)));
    const outline = {min: box.min.map(v => v * 1000), max: box.max.map(v => v * 1000)};
    const claims = citing.map(instance => {
      const node = geometry.byName.get('interface:' + instance.id);
      return {id: instance.id, centreMm: node ? [node.world[12] * 1000, node.world[14] * 1000] : null};
    });
    const result = rule.measure({outline, claims});
    issues.push(...result.issues.map(issue => where + issue));
    for (const id of result.verified) placement[id] = 'pass';
  }
  return {issues, placement};
}
```

In `buildGates`, insert directly after the line that starts `  const measured = bytes['model.glb'] ? measureInstances(`:

```js
  if (measured.geometry) {
    const kind = await measureKindRules({resolved, geometry: measured.geometry, roots});
    measured.issues.push(...kind.issues);
    for (const [id, status] of Object.entries(kind.placement)) measured.byInterface[id].placement = status;
  }
```

In `skills/pc-part-reconstruction/scripts/tiered-gates.mjs`, in `tieredGates`, insert directly after the line that starts `    const passed = passedChecks(`:

```js
    // A position citing a kind rule's standard counts only when the rule verifies it; a failed claim counts as T0.
    const placementTier = build.measured[contract.id]?.placement === 'fail' ? 'T0' : instance?.evidence.position.tier;
```

In the `interfaceTier({...})` call below it, replace `placementTier: instance.evidence.position.tier,` with `placementTier,`.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `56 generator and build tests passed; all parts, components and sources are synthetic.`; exit code 0.

- [ ] **Step 8: Put the ASUS holes on their ATX locations**

Make these edits in `jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/part-from-e48523c.mjs`.

**1. The header comment.** Replace

```js
// of build.js: X 244/642 and Y, Z 305/803 mm per px. Run from the repository root:
```

with

```js
// of build.js: X 244/642 and Y, Z 305/803 mm per px. The nine mounting holes are the exception: each sits on the ATX
// location nearest its registered position, as the motherboard generator's ATX kind rule computes it from the
// atx-spec receipt (ATX Specification 2.2, Figure 3). Run from the repository root:
```

**2. The import.** After `import {roundedRect, circle} from '../../../../library/kernel/profile.mjs';`, add:

```js
import {ATX, atxHoleCentres} from '../../../../generators/motherboard/kind-rules.mjs';
```

**3. The hole lookup.** Insert directly before the comment `// contract.py marked the mounts' identity estimated, so they stay at T0; every other part is identified in the manual.`:

```js
// ATX 2.2 Figure 3 places the holes from datum hole A, 0.400 in from the rear edge (x = 0) and 0.650 in from the
// slot-end edge (z = 305 mm). Each registered hole takes the location nearest to it; all nine are within 0.3 mm.
const ATX_CENTRES = Object.entries(atxHoleCentres({rearEdgeMm: 0, slotEdgeMm: reg.lengthMm}));
function atxHole([x, z]) {
  const away = ([cx, cz]) => Math.hypot(cx - x, cz - z);
  const [letter, centre] = ATX_CENTRES.reduce((a, b) => (away(b[1]) < away(a[1]) ? b : a));
  if (away(centre) > 1) throw Error('No ATX hole within 1 mm of (' + x + ', ' + z + ')');
  return {letter, centre: centre.map(r6), offsetMm: away(centre)};
}

```

**4. The instance positions.** In the `instances` map, replace

```js
  const [x, z] = board([p.x, p.z]);
  const photo = p.face ? 'rear' : 'front';
  const where = p.face ? 'face [' + p.face.join(', ') + '] on the 900 px grid of rear.png' : '(' + p.x + ', ' + p.z + ') on the 900 px grid of front.png';
```

with

```js
  const registered = board([p.x, p.z]);
  const atx = p.kind === 'hole' ? atxHole(registered) : null;
  const [x, z] = atx ? atx.centre : registered;
  const photo = p.face ? 'rear' : 'front';
  const where = p.face ? 'face [' + p.face.join(', ') + '] on the 900 px grid of rear.png' : '(' + p.x + ', ' + p.z + ') on the 900 px grid of front.png';
  const position = atx
    ? {tier: 'T2', sources: ['atx-spec', photo, 'e48523c-registration'], locator: 'ATX 2.2 Figure 3 hole ' + atx.letter + ' at (' + ATX.holesIn[atx.letter].join(', ') + ') in from datum hole A; registration.json ' + p.id + ' at ' + where + ' is ' + atx.offsetMm.toFixed(2) + ' mm from it'}
    : {tier: 'T0', sources: [photo, 'e48523c-registration'], locator: 'registration.json ' + p.id + ' at ' + where};
```

and replace

```js
      position: {tier: 'T0', sources: [photo, 'e48523c-registration'], locator: 'registration.json ' + p.id + ' at ' + where},
```

with

```js
      position,
```

**5. The hole method.** Replace

```js
  method: 'e48523c build.js PCB_Artwork cuts circ(p.x, p.z, 5.4) px at every hole part; 5.4 px x 305/803 mm per px', sources: ['e48523c-build-js', 'front']
```

with

```js
  method: 'Drilled at the ATX_HOLE instances; the diameter is the e48523c build.js PCB_Artwork circ(p.x, p.z, 5.4) px, 5.4 px x 305/803 mm per px', sources: ['e48523c-build-js', 'front']
```

**6. The outline.** Replace

```js
    outlineMm: {width: reg.widthMm, depth: reg.lengthMm, cornerRadiusMm: r6(7 * PX), tier: 'T1', sources: ['manual', 'e48523c-build-js']},
```

with

```js
    outlineMm: {width: reg.widthMm, depth: reg.lengthMm, cornerRadiusMm: r6(7 * PX), tier: 'T2', sources: ['atx-spec', 'manual', 'e48523c-build-js']},
```

Run: `node jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/part-from-e48523c.mjs`
Expected: `{"instances":77,"features":66,"apertures":17,"pinouts":19}`, as in Task 16.

```bash
shasum -a 256 jobs/motherboard/asus-b650e-max-gaming-wifi-w/part.json
node -e "const p = require('./jobs/motherboard/asus-b650e-max-gaming-wifi-w/part.json'); for (const i of p.instances.filter(i => i.id.startsWith('ATX_HOLE'))) console.log(i.id, i.placement.positionMm.join(' '), i.evidence.position.tier, i.evidence.position.locator.match(/hole (\w)/)[1], i.evidence.position.locator.match(/is ([\d.]+) mm/)[1]); console.log(p.body.outlineMm.tier, p.body.outlineMm.sources.join(' '))"
git diff --stat jobs/motherboard/asus-b650e-max-gaming-wifi-w/part.json
```

Expected:
```
0cb0772fe484fc4268c79f6cfd0084239999abbbc1dffd249b3789f9fc69d70b  jobs/motherboard/asus-b650e-max-gaming-wifi-w/part.json
ATX_HOLE_1 33.02 0 6.55 T2 F 0.25
ATX_HOLE_2 165.1 0 6.55 T2 J 0.25
ATX_HOLE_3 237.49 0 6.55 T2 M 0.11
ATX_HOLE_4 10.16 0 164.03 T2 C 0.12
ATX_HOLE_5 165.1 0 164.03 T2 H 0.23
ATX_HOLE_6 237.49 0 164.03 T2 L 0.07
ATX_HOLE_7 10.16 0 288.49 T2 A 0.20
ATX_HOLE_8 165.1 0 288.49 T2 G 0.29
ATX_HOLE_9 237.49 0 288.49 T2 K 0.18
T2 atx-spec manual e48523c-build-js
 .../asus-b650e-max-gaming-wifi-w/part.json         | 78 +++++++++++-----------
 1 file changed, 39 insertions(+), 39 deletions(-)
```

The 39 changed lines are the outline tier and sources, the hole method, and the position, tier, sources and locator of each of the nine holes. The x values are the Step 4 hand values. The z values are 0.2 mm larger, because this board's slot-end edge is at z = 305 rather than 304.8. Every hole is within 0.3 mm of its registered position, less than one 0.38 mm grid pixel. The hash matches only if the Task 16 `part.json` hash did, which was `5ab49a55…`.

- [ ] **Step 9: Build revision 2 and read the rule's result**

```bash
echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","reason":"Task 21: the nine mounting holes on their ATX 2.2 Figure 3 locations, cited from the atx-spec receipt; the outline cites it too"}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_build --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result ?? {}; console.log(o.ok ? JSON.stringify({built: r.built, revision: r.revision, revisionsUsed: r.revisionsUsed, libraryIssues: r.libraryIssues.length, written: r.written}) : o.error)"
shasum -a 256 jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb
```

Expected: `{"built":true,"revision":2,"revisionsUsed":2,"libraryIssues":<N>,"written":["model.glb","asset.json","build-manifest.json"]}`, with the N from Task 20 Step 7, then `c408a2939dd309e48ce44ee2b8e40998c84ea7dae663e3f84133d5963319406e`.
- `inventory.json` and `model.json` do not change.
- A different GLB hash is fine if the `part.json` hash also differed, because the hash follows the inputs.
- Run the same command again with any reason. Expected: `"revision":null` and `"written":[]`, which shows the build is deterministic.

This command reads the gates without writing anything. Unlike `part_verify`, `audit` adds no ledger entry:

```bash
node --input-type=module -e "
import {readFileSync} from 'node:fs';
import {audit} from './skills/pc-part-reconstruction/scripts/workflow.mjs';
import {resolveRoots} from './skills/pc-part-reconstruction/scripts/roots.mjs';
const job = 'jobs/motherboard/asus-b650e-max-gaming-wifi-w';
const report = await audit(job, JSON.parse(readFileSync(job + '/workflow.json', 'utf8')), resolveRoots());
const measured = report.gates.find(g => g.id === 'measured');
console.log('measured', measured.status, measured.issues.length);
for (const [id, d] of Object.entries(report.tiers.details)) if (id.startsWith('ATX_HOLE')) console.log(id, d.missing.T2[0]);
"
```

Expected:
```
measured pass 0
ATX_HOLE_1 instance tier T1 is below T2 (shape T1, placement T2)
```
That second line repeats for `ATX_HOLE_2` to `ATX_HOLE_9`. Before this task, each read `instance tier T0 is below T2 (shape T1, placement T0)`.
- If the measured gate fails with a `kind rule atx:` issue, a hole is not on its location. Stop and report the issue.

Run the `part_next` command from Task 16 Step 10.
Expected: the same lines as at the end of Task 20 Step 7. The measured gate passes, so it is not in the repair queue.

- [ ] **Step 10: Run the regression on revision 2**

```bash
node jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/check-regression.mjs
shasum -a 256 jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/regression-e48523c.json
```

Expected: `{"status":"pass","summary":"77 of 77 interface IDs and 1647 of 1647 contacts match e48523c; 1647 contacts within 0.05 mm, worst 0.0312 mm at PCIEX16_G5/1; 0 pinouts differ"}`, exit code 0, then `31585fabbe8f6beb843a73b84b26c2b82734bc335c53e55d070e53bf6f259365`.
- The summary is the Task 18 summary: the holes carry no contacts, and the board body keeps its bounds.
- The report hash differs from Task 18 because the report records the new `model.glb` and `asset.json` hashes. It follows the Step 9 GLB hash in the same way.
- If the status is `fail`, stop and report it as Task 18 Step 3 says.

```bash
echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","id":"regression-e48523c-2","scriptFile":"scripts/check-regression.mjs","reportFile":"review/regression-e48523c.json","sourceIds":["e48523c-model","e48523c-asset"]}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call acceptance_record --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? JSON.stringify({sequence: r.sequence, type: r.type, acceptance: r.payload.acceptance, revisionCount: r.payload.revisionCount}) : o.error)"
```

Expected: `{"sequence":6,"type":"verification","acceptance":{"id":"regression-e48523c-2","status":"pass","summary":"77 of 77 interface IDs and 1647 of 1647 contacts match e48523c; 1647 contacts within 0.05 mm, worst 0.0312 mm at PCIEX16_G5/1; 0 pinouts differ","script":"scripts/check-regression.mjs","report":"review/regression-e48523c.json"},"revisionCount":2}`

Run it once only. Entry 5 keeps the revision 1 report by hash in the ledger, so the overwritten file loses no history.

- [ ] **Step 11: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 41, 18, 16, 56, 10, which is 297 in all. check-build gains the three tests of Steps 4 and 6.

- [ ] **Step 12: Commit**

Run: `git check-attr filter -- store/sha256/f6/f6eac560afb88f08c0631e93837d29917c00be5b4a093a9f0140b03ee11a4e9e`
Expected: `store/sha256/f6/f6eac560afb88f08c0631e93837d29917c00be5b4a093a9f0140b03ee11a4e9e: filter: lfs`, so the specification goes to LFS.

```bash
git add generators/motherboard skills/pc-part-reconstruction/scripts library/sources/index.json store jobs/motherboard/asus-b650e-max-gaming-wifi-w
git status --short
```

Expected, in this order:
- `M` for `generators/motherboard/generate.mjs`
- `A` for `generators/motherboard/kind-rules.mjs`
- `M` for the job's `asset.json`, `build-manifest.json`, `evidence-ledger.jsonl`, `model.glb`, `part.json`, `review/regression-e48523c.json`, `scripts/part-from-e48523c.mjs` and `workflow.json`
- `M` for `library/sources/index.json`
- `M` for `build-job.mjs`, `check-build.mjs` and `tiered-gates.mjs`
- `A` for `store/sha256/f6/f6eac560…`

```bash
git commit -m "feat: the ATX kind rule from the ATX 2.2 specification, the ASUS mounting holes on their ATX locations at T2 placement, and the regression on revision 2"
git lfs ls-files | wc -l
```

Expected: the commit succeeds, then `13`: the 12 files from Task 16 and the specification.

- [ ] **Step 13: Remove the scratch files**

```bash
rm -r /tmp/asus-atx /tmp/asus-atx-pages
```

### Task 22: The job review, verification and release attempt

This task reviews the regenerated board, verifies it and asks for a release. It does not change the model. In order:
1. It writes `knowledge.json`, the job's source-backed facts.
2. A reviewer agent reconciles the connector inventory with the manual and the photos and checks the facts.
3. `part_render` writes the close-ups and the whole-part views of the final GLB.
4. Reviewer agents record the instance and appearance verdicts with `part_review`.
5. `part_verify` and `part_release` run the gates. Then the task reports the gap list.

The brief expects the release to be refused. The two open findings that block release, `finding-2` (CHA_FAN2 orientation) and `finding-3` (AM5 pinLayout), stay open, and many interfaces cannot reach T1 yet. That is the expected outcome (brief decision 12): the deliverable is a built, reviewed and verified job with an honest gap list. Never force a release:
- Never edit `review.json`, the ledger or `release.json`.
- Never call `budget_extend`.
- Never ask for a second review of unchanged content in the hope of a different verdict.

Review rules:
- **Independence:** every reviewer is a separate agent. It is never the agent running this task, which writes `knowledge.json` and may change `part.json`, and never the authors of Tasks 9–16.
- **The verdict decides:** a reviewer's verdict is final (spec §8). This task resolves no finding: a review verdict is not new evidence, and a finding closes only through `observation_resolve` with new sources.
- **Order:** the review is bound to the hashes of `model.glb`, `asset.json`, `inventory.json` and `knowledge.json`. Finish every change to `part.json`, `inventory.json` and `knowledge.json` (Steps 2–5) before the first `part_review` call (Step 8). A later change makes the review stale. The next `part_review` call would then start a new, empty review, and every verdict would have to be recorded again.
- **No model change:** the GLB stays at revision 2, `c408a2939dd309e48ce44ee2b8e40998c84ea7dae663e3f84133d5963319406e`, so `regression-e48523c-2` (Task 21) still describes it, and no regression run is needed.
  - Setting `inventory.complete` changes only `inventory.json` and `build-manifest.json`, not the GLB.
  - If a failed verdict calls for a model repair, that is new work, with the third and last revision of the budget. Report it; do not make it here.

The flow was checked in the Task 21 scratch copy on 2026-12-08 with prototype verdicts, which were stamped `SCRATCH prototype verdict, not a review`. The commands and their outputs below come from that run. The real verdicts cannot be predicted, so this task gives the commands, the decision rules and the best case, not the outcome.

**Files:**
- Create: `jobs/motherboard/asus-b650e-max-gaming-wifi-w/knowledge.json` (Step 2), copied from e48523c. Step 5 corrects any fact the reviewer finds wrong.
- Create: `jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/inventory-reconciliation.json` (Step 5), the inventory reviewer's result.
- Create through `part_render`: `review/closeups/*.png` (231 files), `review/views/*.png` (6 files) and `review/renders.json`.
- Create through `part_review`: `review.json`.
- Modify through `observation_record`, `part_verify` and `part_release`: `evidence-ledger.jsonl` and the `workflow.json` ledger anchor.
- Create through `part_verify`: `workflow-report.json`, the latest verification (`references/workflow.md`).
- Only if the inventory reviewer finds the inventory complete (Step 5):
  - Modify: `scripts/part-from-e48523c.mjs`, two lines.
  - The script writes `part.json`.
  - `part_build` writes `inventory.json` and `build-manifest.json`.
- Only with a Khronos validator (Step 11): `format.json`.
- Scratch, outside the repository, removed in Step 16:
  - `/tmp/asus-review/`: photo copies, crops, review requests and the inventory result
  - `/tmp/asus-review-tools/crops.mjs`
  - `/tmp/asus-viewer-check/`: the textured screenshots

**Interfaces:**
- Consumes:
  - the Task 21 job at revision 2, with the ATX holes on their T2 placements
  - the releases of Tasks 19–20, and their lists of components left as candidates
  - `part_render` and `part_review` (Task 7)
  - `observation_record`, `part_verify` and `part_release`
  - e48523c `knowledge.json`
  - the loopback viewer (Task 17)
- Produces:
  - a reviewed and verified job
  - the release attempt
  - the gap list for the user (Step 17)

- [ ] **Step 1: Check the starting point**

```bash
shasum -a 256 jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call handoff_export --job jobs/motherboard/asus-b650e-max-gaming-wifi-w | node -e "const r = JSON.parse(require('fs').readFileSync(0, 'utf8')).result; console.log(r.history.entries)"
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/motherboard/asus-b650e-max-gaming-wifi-w | node -e "const r = JSON.parse(require('fs').readFileSync(0, 'utf8')).result; console.log(r.status, r.totalOpenFindings); for (const g of r.repairQueue) console.log(g.gate, g.status, g.issueCount)"
```

Expected:
- the GLB hash `c408a2939dd309e48ce44ee2b8e40998c84ea7dae663e3f84133d5963319406e`
- `6`, the ledger entries: the four findings from Task 16 and the two regression acceptances from Tasks 18 and 21
- the `part_next` lines from the end of Task 21:

```
needs_work 4
inventory fail 1
format unknown 1
review fail 79
knowledge fail 2
appearance fail 16
findings fail 2
library fail <N>
tiers fail <M>
```

N is the number of components that Tasks 19–20 left as candidates; with none, the `library` line is absent. If the GLB hash differs, stop and report to the controller: the model changed after Task 21.

Have the not-released list of Tasks 19–20, with each failed judgment, at hand for the report in Step 17. If you do not have it, ask the controller.

- [ ] **Step 2: Write the knowledge base**

The e48523c job held 14 facts from the manual. Its `assetId` is the new job's `assetId`, and its source ID `manual` names the same bytes, so the file is copied unchanged:

```bash
git show e48523c:poc/ASUS_B650E_Max_Gaming_Wifi_W/knowledge.json > jobs/motherboard/asus-b650e-max-gaming-wifi-w/knowledge.json
shasum -a 256 jobs/motherboard/asus-b650e-max-gaming-wifi-w/knowledge.json
git show e48523c:poc/ASUS_B650E_Max_Gaming_Wifi_W/references/manual.pdf | shasum -a 256
node -e "const j = './jobs/motherboard/asus-b650e-max-gaming-wifi-w/', k = require(j + 'knowledge.json'), a = require(j + 'asset.json'), w = require(j + 'workflow.json'); console.log(k.assetId === a.assetId, k.facts.length, [...new Set(k.facts.flatMap(f => f.sourceIds))].join(','), w.sources.find(s => s.id === 'manual').sha256)"
```

Expected:
```
4c261360c502a1b3d3a56b253f618d81e5da20ab0fa3e9296b4dfa5dd953d5ff  jobs/motherboard/asus-b650e-max-gaming-wifi-w/knowledge.json
2bfc03aebbb9e259aa79748e19777f80830dc54574078bcef9ac08a94527446c  -
true 14 manual 2bfc03aebbb9e259aa79748e19777f80830dc54574078bcef9ac08a94527446c
```

The facts cover:
- the DDR5 memory, its four slots and its maximum capacity
- the AM5 socket and its processor families
- the M.2_1 PCIe mode and the M.2_3 module lengths
- `SATA6G_1` and `SATA6G_2`, which are disabled when either PCIe x16 (G3) slot is used
- the fan header limits and the shared CPU fan control
- the ARGB supply voltage and the CPU power connectors
- the rear USB ports and the audio jacks

Each fact cites a manual page in `locator`. The knowledge gate checks that every fact is sourced and that the `assetId` matches. Run the `part_next` command from Step 1.
Expected: the same lines without `knowledge fail 2`.

- [ ] **Step 3: Prepare the review material**

The photos, manual and drawing are downloaded data. Copy them into a new data directory, and keep the crop script in a separate tools directory:

```bash
mkdir /tmp/asus-review /tmp/asus-review/requests /tmp/asus-review-tools
S=store/sha256
cp $S/2b/2bfc03aebbb9e259aa79748e19777f80830dc54574078bcef9ac08a94527446c /tmp/asus-review/manual.pdf
cp $S/0a/0a94b86aa91831b8ff3b7b138e62867981a14e3a19a5ff02de10ded67ea66e2d /tmp/asus-review/layout.png
cp $S/bd/bd23a97a19d5f0e01634ed86b41045ee7a1d51f1a1112ac6170fa2406ad8620f /tmp/asus-review/front.png
cp $S/cd/cdf81fb7530ba2687143590a1577c26ad2a730c091a34df95a47b09071cf09de /tmp/asus-review/rear.png
cp $S/7b/7bf278448cc7157aebc78043413ca313bc5434b005b26412df62cb9c03b50911 /tmp/asus-review/side.png
cp $S/f4/f4a7517e64a26386e591da55230674c8b43b3628e904d2de76c0fc235a0a9eda /tmp/asus-review/fan-candidate.pdf
```

`mkdir` fails if the directories already exist. If an earlier attempt left them behind, remove them with `rm -r /tmp/asus-review /tmp/asus-review-tools`, run as a command of its own, and start again.

Create `/tmp/asus-review-tools/crops.mjs` with the Write tool:

```js
// Review crops of the ASUS product photos, one per instance, for the job reviewers. Each crop is the
// instance's e48523c registration box plus a 10 px margin on the 900 px grid: (x, z) with w along X and d along Z
// on front.png, rotated boxes swapped, or the rear face [u, v, w, h] on rear.png. The box is scaled to image px
// and clipped to the photo, and the crop is enlarged so that its longer side is 480 px. Photos and registration
// are read from the store. macOS sips does the cropping.
// Run from the repository root: node /tmp/asus-review-tools/crops.mjs /tmp/asus-review/crops
import {readFileSync, mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';

const out = process.argv[2];
if (!out) throw Error('Usage: node crops.mjs <output directory>');
mkdirSync(out);
const stored = sha => path.join('store', 'sha256', sha.slice(0, 2), sha);
const registration = JSON.parse(readFileSync(stored('215d678e54f15e8868566433de76adc3438e7961d2f6a81c803b5f390855c011'), 'utf8'));
const photos = {front: stored('bd23a97a19d5f0e01634ed86b41045ee7a1d51f1a1112ac6170fa2406ad8620f'), rear: stored('cdf81fb7530ba2687143590a1577c26ad2a730c091a34df95a47b09071cf09de')};
const IMAGE = 2000, SCALE = IMAGE / registration.grid, MARGIN = 10;

for (const part of registration.parts) {
  const turned = Math.abs(part.angle ?? 0) % 180 === 90;
  const [cx, cy, w, h] = part.face ?? [part.x, part.z, turned ? part.d : part.w, turned ? part.w : part.d];
  const left = Math.max(0, Math.round((cx - w / 2 - MARGIN) * SCALE)), top = Math.max(0, Math.round((cy - h / 2 - MARGIN) * SCALE));
  const right = Math.min(IMAGE, Math.round((cx + w / 2 + MARGIN) * SCALE)), bottom = Math.min(IMAGE, Math.round((cy + h / 2 + MARGIN) * SCALE));
  const file = path.join(out, part.id + '.png');
  execFileSync('sips', ['--cropToHeightWidth', String(bottom - top), String(right - left), '--cropOffset', String(top), String(left), part.face ? photos.rear : photos.front, '--out', file], {stdio: 'ignore'});
  execFileSync('sips', ['-Z', '480', file], {stdio: 'ignore'});
}
console.log(registration.parts.length + ' crops in ' + out);
```

Run: `node /tmp/asus-review-tools/crops.mjs /tmp/asus-review/crops`
Expected: `77 crops in /tmp/asus-review/crops`, in about 7 s. `sips` ships with macOS.

Open `/tmp/asus-review/crops/ATX_PWR.png` with the Read tool as a spot check. It should show the black 24-pin connector, upright, as 12 rows of 2 cells.

- [ ] **Step 4: Review the inventory and the knowledge base with a separate agent**

Dispatch one general-purpose reviewer agent with this brief. If you cannot dispatch agents, stop here and send the controller the brief. Continue with Step 5 when the reviewer has reported.

````markdown
You are reviewing the connector inventory and the knowledge base of the ASUS B650E MAX GAMING WIFI W board job. You did not write them. Judge them only from the files below. Write your inventory result to one scratch file, `/tmp/asus-review/inventory-reconciliation.json`, and change no file in the repository: no edits, no shell writes.

Working directory: the repository root, `Mega_PC_Assistant/`. The job is `jobs/motherboard/asus-b650e-max-gaming-wifi-w`.

Look at all of these with the Read tool:
- **The inventory:** the job's `inventory.json`, 77 records, one for each modelled interface. The job's `part.json` `instances` give each record's component and parameters.
- **The knowledge base:** the job's `knowledge.json`, 14 facts, each with its manual page in `locator`.
- **The product:** the photos `/tmp/asus-review/front.png`, `rear.png` and `side.png`. The side photo is an oblique view that shows heights.
- **The manual:** `/tmp/asus-review/manual.pdf`. Use the `pages` parameter:
  - pages 8–13: the package contents, the specifications summary and the connectors with shared bandwidth
  - page 15: the layout, also as `/tmp/asus-review/layout.png`
  - pages 16–26: the layout contents and the rear I/O
  - pages 27–34: the CPU, DIMM and M.2 installation, the Q-Antenna and BIOS FlashBack
- **What the previous model left open:** its inventory said: "Concealed M.2/screw hardware and battery contacts require independent reconciliation; rear button is a control, included for inspection."

Part 1, the inventory. List every connector, header, slot, socket, receptacle, button, mounting hole, standoff and bracket that the manual or the photos show, including parts hidden under a heatsink or a cover. Give one item per physical part: a label that covers several parts, such as the audio jacks, gives one item for each. Give each item one status:
- `matched`: an inventory record is this part. Give its ID.
- `not_an_interface`: nothing mates with it, for example an LED, a printed label or a heatsink. Say what it is.
- `missing`: no inventory record is this part. Say what it is and where the sources show it.

Then check the other way. An inventory record that no source shows goes in `unsourced`.

Write the result with the Write tool, as one JSON object with these fields:
- `reviewer`: `"job-reviewer-inventory"`, and `session`: `"plan3-task22-inventory"`
- `sourceIds`: the receipts you used, from `manual`, `front`, `rear` and `side`
- `complete`: `true` only when no item is `missing`, every one of the 77 records is matched, and `unsourced` is empty; otherwise `false`
- `items`: one object per part, such as `{"label": "CPU_FAN", "source": "manual p. 15", "status": "matched", "inventoryId": "CPU_FAN", "reason": "…"}`. `inventoryId` is `null` unless the status is `matched`.
- `unsourced`: one object per record that no source shows, such as `{"inventoryId": "…", "reason": "…"}`

Part 2, the knowledge base. For each fact, open its locator page and check that the subject, predicate, value and conditions say what the page says. Do not add facts.

Report back:
- `complete` and the number of items with each status
- every `missing` and `unsourced` entry, with its reason
- one line per fact: `fact-N ok`, or `fact-N wrong:` and what the page says instead
````

- [ ] **Step 5: Apply the inventory decision and the fact corrections**

Check the reviewer's file:

```bash
node -e "
const r = require('/tmp/asus-review/inventory-reconciliation.json');
const ids = require('./jobs/motherboard/asus-b650e-max-gaming-wifi-w/inventory.json').interfaces.map(i => i.id);
const by = s => r.items.filter(i => i.status === s), matched = new Set(by('matched').map(i => i.inventoryId));
console.log('complete', r.complete, '| items', r.items.length, '| matched', matched.size, '| not_an_interface', by('not_an_interface').length, '| missing', by('missing').length, '| unsourced', r.unsourced.length);
console.log('records not matched:', ids.filter(id => !matched.has(id)).length, '| unknown IDs:', [...matched].filter(id => !ids.includes(id)).join(' ') || 'none');
console.log('consistent', r.complete === (by('missing').length === 0 && r.unsourced.length === 0 && ids.every(id => matched.has(id))));
"
```

Expected: the reviewer's counts, then `unknown IDs: none` and `consistent true`. If the file is missing, an ID is unknown or the result is not consistent, send the reviewer back to fix its file. Do not fix it yourself.

When this plan was written, page 15 also showed an `M.2(WIFI)` socket under the rear I/O cover, and no record is an M.2 Key E socket. So expect `complete false`. The reviewer decides.

Copy the result into the job in either case:

```bash
cp /tmp/asus-review/inventory-reconciliation.json jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/inventory-reconciliation.json
```

**If `complete` is `false`:** change nothing else. The inventory gate keeps failing with `Connector inventory not reviewed as complete`. The `missing` and `unsourced` entries go into the gap list (Step 17). Adding a part, such as an M.2 Key E socket component and its instance, is new work.

**If `complete` is `true`:** in `jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/part-from-e48523c.mjs`, use the Edit tool to replace

```js
  // e48523c inventory.json was incomplete: concealed M.2 and screw hardware and the battery contacts were not reconciled.
  inventory: {complete: false, sources: ['manual', 'front', 'rear']},
```

with

```js
  // The Task 22 inventory review matched every connector, slot, socket, button and mount that the manual and the
  // photos show to these instances: review/inventory-reconciliation.json.
  inventory: {complete: true, sources: ['manual', 'front', 'rear']},
```

Then run:

```bash
node jobs/motherboard/asus-b650e-max-gaming-wifi-w/scripts/part-from-e48523c.mjs
git diff --stat jobs/motherboard/asus-b650e-max-gaming-wifi-w/part.json
echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","reason":"The Task 22 inventory review reconciled every part in the manual and photos with the 77 instances, so inventory.complete is true; the GLB does not change"}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_build --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result ?? {}; console.log(o.ok ? JSON.stringify({built: r.built, revision: r.revision, revisionsUsed: r.revisionsUsed, libraryIssues: r.libraryIssues.length, written: r.written}) : o.error)"
```

Expected:
- `{"instances":77,"features":66,"apertures":17,"pinouts":19}`
- `1 file changed, 1 insertion(+), 1 deletion(-)`, the `complete` line
- `{"built":true,"revision":null,"revisionsUsed":2,"libraryIssues":<N>,"written":["inventory.json","build-manifest.json"]}`

The scratch run printed exactly these, with its own N. The GLB hash is still the Step 1 hash.

**Facts:** for each fact the reviewer reports as wrong, use the Edit tool on the job's `knowledge.json`. Correct its `value` or `conditions` to what the page says, or remove the fact if the page does not support it. Keep its `locator` and `sourceIds`.

Run the `part_next` command from Step 1.
Expected: the Step 2 lines. If the inventory is complete, `inventory fail 1` is gone too.

From here on, change none of `part.json`, `inventory.json` and `knowledge.json` (Review rules, "Order").

- [ ] **Step 6: Render the close-ups and the whole-part views**

```bash
echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w"}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_render --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? r.modelSha256 + ' ' + r.captures.length + ' captures of ' + new Set(r.captures.map(c => c.interfaceId)).size + ' interfaces' : o.error)"
echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","views":["front","side","rear_io"]}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_render --input - | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? r.captures.map(c => c.renderFile).join(' ') : o.error)"
node -e "console.log(require('./jobs/motherboard/asus-b650e-max-gaming-wifi-w/review/renders.json').captures.length)"
```

Expected, in about a second per call:
```
c408a2939dd309e48ce44ee2b8e40998c84ea7dae663e3f84133d5963319406e 231 captures of 77 interfaces
review/views/front-beauty.png review/views/front-geometry_only.png review/views/side-beauty.png review/views/side-geometry_only.png review/views/rear_io-beauty.png review/views/rear_io-geometry_only.png
237
```

- The first call writes `mating_face`, `oblique` and `geometry_only` close-ups at 384 × 384 px for every interface, under `review/closeups/<ID>-<mode>.png`.
- The second writes `beauty` and `geometry_only` views at 1024 × 1024 px under `review/views/`. The index keeps both sets, 237 captures.
- The renders are deterministic, so running the commands again writes the same bytes.

Open `review/views/front-beauty.png` with the Read tool as a spot check. It should show the white board from above, with the rear I/O shield at the left, the DIMM slots at the right and the expansion slots at the bottom, the same way as `/tmp/asus-review/front.png`.

- [ ] **Step 7: Take textured screenshots in the viewer**

The software renderer does not sample textures (deviation 5), so the appearance reviewer also needs the board with its photos. Skip this step if Google Chrome is not installed at `/Applications/Google Chrome.app`, and tell the appearance reviewer in Step 9.

The user may already run the viewer on 5181. Never stop or signal a server that this task did not start.

Run: `lsof -nP -iTCP:5181 -sTCP:LISTEN`

**If there is no output (exit code 1), 5181 is free.** Start `node viewer/serve.mjs 5181` as a background command, in Claude Code a background Bash call. Note that this task started it.
Expected first line: `Viewer listening on http://127.0.0.1:5181/viewer/?job=<repository-relative job path>`.

**If a listener is shown, check what it is:**

```bash
P=$(lsof -nP -t -iTCP:5181 -sTCP:LISTEN); ps -o command= -p $P; lsof -a -p $P -d cwd -Fn | sed -n 's/^n//p'; pwd -P
```

- If the command is `node viewer/serve.mjs 5181` and the two directory lines are the same, it is the repository's viewer. Reuse it.
- Otherwise, leave it alone. Start `node viewer/serve.mjs 5182` as a background command, and use 5182 below.

Either server binds 127.0.0.1 only and has no host option (Global Constraints, "Viewer").

```bash
curl -s http://127.0.0.1:5181/jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb | shasum -a 256
mkdir /tmp/asus-viewer-check
C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
U='http://127.0.0.1:5181/viewer/?job=jobs/motherboard/asus-b650e-max-gaming-wifi-w'
F=(--headless=new --user-data-dir=/tmp/asus-viewer-check/profile --no-first-run --no-default-browser-check --use-angle=swiftshader --enable-unsafe-swiftshader --window-size=1400,1000 --virtual-time-budget=30000)
"$C" "${F[@]}" --screenshot=/tmp/asus-viewer-check/warm-up.png "$U" 2>/dev/null
"$C" "${F[@]}" --screenshot=/tmp/asus-viewer-check/board.png "$U" 2>/dev/null
"$C" "${F[@]}" --screenshot=/tmp/asus-viewer-check/lan.png "$U&interface=LAN" 2>/dev/null
```

Expected: the first line is the Step 1 GLB hash, followed by `  -`.
- Ignore `warm-up.png`. On the first run in a new profile, Chrome's managed extensions start up, and the page shows `Failed to fetch`.
- If `board.png` or `lan.png` shows `Failed to fetch`, or the panel still reads `Open /viewer/?job=…`, run the block again without its `mkdir` line, up to three times.

Open both screenshots with the Read tool:
- `board.png` should show the white board with the ASUS logos on the heatsinks, and the panel should read `model.glb · 77 interfaces · metres`.
- `lan.png` should show the rear shield with its printed port labels, "2.5G" beside the LAN port.

If this task started a server, stop it now: in Claude Code, stop its background task; otherwise `kill` the PID that `lsof` showed. Run the `lsof` command again.
Expected: no output if this task started the server, or the same `node` line if you reused the user's viewer. `pgrep -f asus-viewer-check` prints nothing.

- [ ] **Step 8: Review the interfaces with four separate agents**

Dispatch four general-purpose reviewer agents, one per group below, with the brief that follows. Fill in `<group>`, `<interfaces>`, `<views>`, `<pages>` and `<findings>` from the group list. The other names in angle brackets, such as `<ID>`, `<job>`, `<feature>` and `<n>`, are for the reviewer.
- The groups do not overlap, so the four agents may run at once. The job review lock fails fast, and a reviewer that meets it retries. Never give one interface to two reviewers.
- The appearance reviewer of Step 9 may run at the same time.
- Wait until every reviewer has reported. If you cannot dispatch agents, stop here and send the controller the briefs. Continue with Step 10 when the reviewers have reported.

The brief:

````markdown
You are reviewing where and how the parts sit on the ASUS B650E MAX GAMING WIFI W board model, for these interfaces: <interfaces>. You did not build the model. Judge it only from the files below. Record your verdicts with the `part_review` tool, and change no file in the repository yourself: no edits, no shell writes.

Working directory: the repository root, `Mega_PC_Assistant/`. The job is `jobs/motherboard/asus-b650e-max-gaming-wifi-w`; below, `<job>` stands for it.

Look at all of these with the Read tool:
- **The model, one part at a time:** for each interface, `<job>/review/closeups/<ID>-mating_face.png`, `<ID>-oblique.png` and `<ID>-geometry_only.png`. Each shows that part alone, rendered from `model.glb` in material colours. The renderer does not draw the photo texture.
- **The model, whole:** `<job>/review/views/<view>-beauty.png` and `<view>-geometry_only.png` for <views>.
  - `front` looks down on the board, with the rear I/O at the left and the expansion slots at the bottom, the same way as `front.png`.
  - `rear_io` looks at the rear I/O shield from outside, the same way as `rear.png`.
  - `side` shows the heights.
- **The product:**
  - the crop of each interface, `/tmp/asus-review/crops/<ID>.png`
  - the full photos `/tmp/asus-review/front.png`, `rear.png` and `side.png`, an oblique view that shows heights
- **The manual:** `/tmp/asus-review/manual.pdf`, pages <pages> (use the `pages` parameter), and the page 15 layout diagram, `/tmp/asus-review/layout.png`.
- **What the model claims:** for each interface, run `echo '{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","interfaceId":"<ID>"}' | node skills/pc-part-reconstruction/scripts/agent-tools.mjs call interface_inspect --input -`. It shows the component, the contract and the open findings. Read it to learn what is modelled, not to decide what is right.
- **Open job findings on these interfaces:** <findings>

Judge three features for each interface:
- `type`: the part is the kind of part the sources show at this place. Examples: a 4-pin fan header, a 24-pin power connector, a DDR5 slot, a USB Type-A port or a mounting hole. The contact count and pitch belong to the component reviews, not here.
- `position`: the part sits where the sources show it, relative to the board edges and its neighbours, and under the right label. For example, `CHA_FAN3` is not swapped with `CHA_FAN4`.
- `orientation`: the part faces the way the sources show: its rotation, the side its key, latch or guide faces, and its mating direction, upright or right-angle.

How to decide:
- `pass`: the renders agree with the crops, photos and manual at T0, the level that a photo and a manual support. No dimensions are claimed.
- `fail`: the sources show the feature differently, or they do not show enough to tell. Say which, and name what differs or what is missing.
- Every reason names the renders and the crops or pages you compared, and what you saw.

Record one verdict per interface and feature. Write each request with the Write tool to `/tmp/asus-review/requests/<group>-<feature>-<n>.json`, numbering from 1, for example:

```json
{"job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w", "target": "instance", "feature": "type", "status": "pass", "reason": "…", "reviewer": "job-reviewer-<group>", "session": "plan3-task22-<group>", "referenceSourceIds": ["front", "manual"], "interfaceIds": ["CPU_FAN"]}
```

Then run:

```bash
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_review --input /tmp/asus-review/requests/<group>-<feature>-<n>.json
```

- **`interfaceIds`:** one request may cover several interfaces only when they all have the same status, and the reason says what you saw for each of them. A `fail` always gets a request of its own, for one interface.
- **`referenceSourceIds`:** the job's source receipts that you compared with: `front`, `rear`, `side` or `manual`. The `lib:` IDs in the contract are not accepted here.
- **Errors:**
  - `Job review for … is locked; retry`: another reviewer is recording at the same moment. Wait a few seconds and run it again.
  - Any other error means the request is wrong. Fix the request file, not the repository.

Report back one line per interface with its three statuses, and the reason for every `fail`.
````

The groups:
- **`headers`**, 26 interfaces:
  - interfaces: AIO_PUMP, CPU_OPT, CPU_FAN, CHA_FAN1, CHA_FAN2, CHA_FAN3, CHA_FAN4, ADD_GEN2_1, ADD_GEN2_2, ADD_GEN2_3, USB_1415, USB_16E1, USB_E23, F_AUDIO, COM, SPDIF_OUT, CHASSIS, CLRTC, TB_USB4_HEADER, TPM, F_PANEL, U5G_89, CPU_12V_1, CPU_12V_2, ATX_PWR, U5G_C7
  - views: `front` and `side`
  - pages: 15, 17, 18, 20–24
  - findings:
    - `finding-1`: CHA_FAN1 dimensions unknown. Dimensions are a T2 feature and are not judged here.
    - `finding-2`: CHA_FAN2 orientation defect. The guide side of the lower group CHA_FAN2, CHA_FAN3 and CHA_FAN4 has not been reconciled with the lower-edge crops, and `part.json` keeps rotation 0 for all three. Judge their orientation from the sources yourself; the finding stays open either way.
- **`slots`**, 17 interfaces:
  - interfaces: DIMM_A1, DIMM_A2, DIMM_B1, DIMM_B2, PCIEX16_G5, PCIEX16_G3_1, PCIEX16_G3_2, PCIEX16_G4, M2_1, M2_2, M2_3, SATA6G_1, SATA6G_2, SATA6G_3, SATA6G_4, BATTERY_HOLDER, AM5
  - views: `front` and `side`
  - pages: 15, 16, 19, 20, 27, 28
  - findings: `finding-3`: AM5 pinLayout unknown. Pin layout is a T1 feature and is not judged here.
- **`mounts`**, 17 interfaces:
  - interfaces: ATX_HOLE_1, ATX_HOLE_2, ATX_HOLE_3, ATX_HOLE_4, ATX_HOLE_5, ATX_HOLE_6, ATX_HOLE_7, ATX_HOLE_8, ATX_HOLE_9, COOLER_BRACKET_1, COOLER_BRACKET_2, M2_MOUNT_1, M2_MOUNT_2, M2_MOUNT_3, M2_MOUNT_4, M2_MOUNT_5, M2_MOUNT_6
  - views: `front` and `side`
  - pages: 15, 27, 30–32
  - findings: none. The nine `ATX_HOLE` positions follow the ATX 2.2 specification (Task 21). Judge them against the holes in the photo like any other part.
- **`rear-io`**, 17 interfaces:
  - interfaces: DISPLAYPORT, HDMI, BIOS_FLASHBACK, USB2_1, USB2_5, USB5_3, USB5_4, USB10_6, USB10_10, USB10_11, USB10_C2, LAN, Q_ANT_A, Q_ANT_B, LINE_IN, LINE_OUT, MIC_IN
  - views: `rear_io`, `front` and `side`
  - pages: 25, 26, 33, 34
  - findings: `finding-4`: USB10_6 retention defect. Retention is a T2 feature and is not judged here.

The four groups hold all 77 interfaces once each.

- [ ] **Step 9: Review the appearance with a separate agent**

Dispatch one general-purpose reviewer agent with this brief. If Step 7 was skipped, replace the screenshot bullet with: "No textured screenshots exist. Judge the photo texture as not seen, and say so in your reasons." If you cannot dispatch agents, stop here and send the controller the brief. Continue with Step 10 when the reviewer has reported.

````markdown
You are reviewing the appearance of the ASUS B650E MAX GAMING WIFI W board model as a whole. You did not build it. Judge it only from the files below. Record your verdicts with the `part_review` tool, and change no file in the repository yourself: no edits, no shell writes.

Working directory: the repository root, `Mega_PC_Assistant/`. The job is `jobs/motherboard/asus-b650e-max-gaming-wifi-w`; below, `<job>` stands for it.

Look at all of these with the Read tool:
- **The model as a whole, in material colours:** `<job>/review/views/front-beauty.png`, `front-geometry_only.png`, `side-beauty.png`, `side-geometry_only.png`, `rear_io-beauty.png` and `rear_io-geometry_only.png`. The renderer does not draw the photo texture, so the board top and the shield look plain here.
- **The model with its photo texture, in the viewer:** `/tmp/asus-viewer-check/board.png`, the whole board, and `/tmp/asus-viewer-check/lan.png`, the rear shield around the LAN port.
- **The product:** `/tmp/asus-review/front.png`, `side.png` and `rear.png`.
- **What can carry a detail:** this command lists the model's material names and its board nodes, read from `model.glb`:

  ```bash
  node --input-type=module -e "
  import {readFileSync} from 'node:fs';
  import {readGlb} from './skills/pc-part-reconstruction/scripts/glb-reader.mjs';
  const {gltf} = readGlb(readFileSync('jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb'));
  console.log('materials: ' + [...new Set(gltf.materials.map(m => m.name))].join(', '));
  console.log('board nodes: ' + gltf.nodes.map(n => n.name).filter(n => ['body', 'features', 'rear-shield'].includes(n) || n.startsWith('feature:')).join(', '));
  "
  ```

  The board nodes are:
  - `body`, the board
  - the `features` group: heatsinks (`feature:<name>`, with `:fins` children), capacitors (`feature:Cap_*`) and packages (`feature:Package_*`)
  - `rear-shield`

Judge five whole-part features:
- `silhouette`: the outline and the height profile, against `front.png` and `side.png`: the board shape and cut-outs, and the heights of the heatsinks, shield and slots.
- `componentPlacement`: the slots, sockets, headers, heatsinks and rear ports are where the photos show them, with none missing and none extra.
- `surfaceDetail`: the detail on surfaces, such as the heatsink fins, the capacitors and packages, and the shield's port openings.
- `materials`: the colours and finishes, such as the white board, the black and grey plastics, the aluminium heatsinks and the metal port shells.
- `referenceLikeness`: overall, the model reads as the board in the three photos.

Judge four details. For each, `implementedBy` names the one material or board node in `model.glb` that carries it:
- `markings`: printed labels and logos, such as the silkscreen and the ASUS logos.
- `surfacePattern`: a repeated surface pattern, such as heatsink fins.
- `smallComponents`: small parts on the board, such as capacitors and IC packages.
- `materialFinish`: a surface finish, such as machined aluminium or nickel plating.

How to decide:
- `pass`: the model shows it the way the photos do, at T0.
- `fail`: it differs or is missing. Name what. A failing detail removes the claim.
- Every reason names the renders or screenshots and the photos you compared, and what you saw.

Record each feature and each detail once. Write each request with the Write tool to `/tmp/asus-review/requests/appearance-<feature>.json`, for example:

```json
{"job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w", "target": "appearance", "feature": "silhouette", "status": "pass", "reason": "…", "reviewer": "job-reviewer-appearance", "session": "plan3-task22-appearance", "referenceSourceIds": ["front", "side", "rear"]}
```

```json
{"job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w", "target": "detail", "feature": "markings", "status": "pass", "reason": "…", "reviewer": "job-reviewer-appearance", "session": "plan3-task22-appearance", "referenceSourceIds": ["front"], "implementedBy": "<a material or board node name>"}
```

Then run:

```bash
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_review --input /tmp/asus-review/requests/appearance-<feature>.json
```

- **`referenceSourceIds`:**
  - A whole-part feature cites all three photo receipts: `front`, `side` and `rear`, one for each whole-part view.
  - A detail cites the photo that shows it first; that receipt is recorded as the detail's source.
- **Errors:**
  - `Job review for … is locked; retry`: an interface reviewer is recording at the same moment. Wait a few seconds and run it again.
  - Any other error means the request is wrong. Fix the request file, not the repository.

Report back one line per feature and detail with its status, `implementedBy` for the details, and the reason for every `fail`.
````

- [ ] **Step 10: Check the verdicts, and save each failed one as a finding**

```bash
node -e "
const r = require('./jobs/motherboard/asus-b650e-max-gaming-wifi-w/review.json');
const last = v => (Array.isArray(v) ? v.at(-1) : v)?.status;
const failed = [];
let passed = 0;
for (const s of r.sockets) for (const f of ['type', 'position', 'orientation']) {
  if (last(s.features[f]) === 'pass') passed++;
  else failed.push(s.interfaceId + '/' + f + ' ' + (last(s.features[f]) ?? 'no verdict'));
}
console.log('instances', r.sockets.length, 'verdicts passing', passed, 'of', r.sockets.length * 3);
console.log('appearance', Object.entries(r.appearance?.features ?? {}).map(([k, v]) => k + ':' + v.status).join(' '));
console.log('details', (r.appearance?.details ?? []).map(d => d.kind + ':' + (d.nodeName ?? d.materialName)).join(' '));
for (const f of failed) console.log('not passed', f);
"
```

Expected in the best case:
```
instances 77 verdicts passing 231 of 231
appearance silhouette:pass componentPlacement:pass surfaceDetail:pass materials:pass referenceLikeness:pass
details markings:<name> surfacePattern:<name> smallComponents:<name> materialFinish:<name>
```

Each `<name>` is the reviewer's `implementedBy`, and only passing details are listed. The scratch run printed these lines with its prototype verdicts.

A `not passed … no verdict` line, or an appearance feature or detail that the reviewer did not report, is a gap in the review. Send that reviewer back for the missing verdicts; do not record them yourself. A failed detail is left out of the `details` line, so compare that line with the appearance reviewer's report.

Save each failed instance verdict as a finding, so that it survives the next model revision, which makes the review stale. Skip a failure that an open finding already covers, on the same interface and feature: `CHA_FAN2/orientation` is `finding-2`. For each other `not passed … fail` line, write a request with the Write tool to `/tmp/asus-review/requests/finding-<ID>-<feature>.json`:

```json
{"job": "jobs/motherboard/asus-b650e-max-gaming-wifi-w", "interfaceId": "<ID>", "feature": "<feature>", "verdict": "<defect or unknown>", "note": "Task 22 instance review, <reviewer id> in <session>: <the verdict's reason>", "sourceIds": ["<the receipts the verdict cited>"], "artifactFiles": ["review/closeups/<ID>-mating_face.png", "review/closeups/<ID>-oblique.png", "review/closeups/<ID>-geometry_only.png"]}
```

- `verdict`: `defect` when the reason names a difference; `unknown` when it says the sources do not show enough.
- The verdict's reviewer, session, reason and cited receipts are in `review.json` under `sockets[].features.<feature>` and `sockets[].referenceSourceIds`.

Then run, for each request:

```bash
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call observation_record --input /tmp/asus-review/requests/finding-<ID>-<feature>.json | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? [r.sequence, r.payload.id, r.payload.interfaceId, r.payload.feature, r.payload.verdict].join(' ') : o.error)"
```

Expected: `7 finding-7 <ID> <feature> <verdict>` for the first, then 8, 9 and so on. Below, K is the number of findings saved here, 0 in the best case.

A failed appearance feature or detail names no interface, so it stays in `review.json` and goes into the gap list.

- [ ] **Step 11: Validate the GLB format, if a validator is available**

```bash
if [ -n "$GLTF_VALIDATOR_PATH" ]; then node skills/pc-part-reconstruction/scripts/validate-glb.mjs jobs/motherboard/asus-b650e-max-gaming-wifi-w/model.glb jobs/motherboard/asus-b650e-max-gaming-wifi-w/format.json "$GLTF_VALIDATOR_PATH"; else echo 'GLTF_VALIDATOR_PATH is unset; the format gate stays unknown'; fi
```

- **Without a validator:** expected `GLTF_VALIDATOR_PATH is unset; the format gate stays unknown`. No validator was available when this plan was written.
- **With a validator:** expected `{"errors":0,"warnings":0,"modelSha256":"c408a2939dd309e48ce44ee2b8e40998c84ea7dae663e3f84133d5963319406e"}`, with exit code 0. Expect `IMAGE_NPOT_DIMENSIONS` infos for the 2000 px photos, as in e48523c. If the validator reports errors or warnings, its exit code is 1. Send the `issueCounts` and `severeMessages` of `format.json` to the controller, and leave the file in place: the format gate then fails, and the gap list says why.

- [ ] **Step 12: Read the gap list**

This command reads the gates without writing anything:

```bash
node --input-type=module -e "
import {readFileSync} from 'node:fs';
import {audit} from './skills/pc-part-reconstruction/scripts/workflow.mjs';
import {openFindings} from './skills/pc-part-reconstruction/scripts/evidence-ledger.mjs';
import {FEATURE_TIERS, RELEASE_FLOOR, tierIndex} from './skills/pc-part-reconstruction/scripts/tiers.mjs';
import {resolveRoots} from './skills/pc-part-reconstruction/scripts/roots.mjs';
const job = 'jobs/motherboard/asus-b650e-max-gaming-wifi-w', state = JSON.parse(readFileSync(job + '/workflow.json', 'utf8'));
const report = await audit(job, state, resolveRoots());
for (const g of report.gates) {
  if (g.status === 'pass') continue;
  const listed = !['findings', 'tiers'].includes(g.id) && g.issues.length <= 20;
  console.log('gate', g.id, g.status, g.issues.length + (listed ? ' | ' + g.issues.join(' | ') : ''));
}
for (const f of (await openFindings(job, state, resolveRoots())).open) {
  const tier = FEATURE_TIERS[f.feature];
  console.log(f.id, f.interfaceId + '/' + f.feature, f.verdict, tierIndex(tier) <= tierIndex(RELEASE_FLOOR.interfaces) ? 'blocks release' : 'caps ' + f.interfaceId + ' below ' + tier);
}
const groups = {};
for (const [id, d] of Object.entries(report.tiers.details)) {
  const next = ['T0', 'T1'].find(t => d.missing[t].length);
  const why = d.cappedBy.length ? 'capped by ' + d.cappedBy.join(', ') : next ? 'needs for ' + next + ': ' + d.missing[next][0] : 'needs for T2: ' + d.missing.T2[0];
  (groups[(d.tier ?? 'none') + ' | ' + why] ??= []).push(id);
}
for (const [key, ids] of Object.entries(groups)) console.log(ids.length, key, '|', ids.join(' '));
"
```

Expected in the best case, where Tasks 19–20 released all 20 components, every verdict passed and the inventory stayed incomplete:
```
gate inventory fail 1 | Connector inventory not reviewed as complete
gate format unknown 1 | Matching Khronos glTF validation report required
gate findings fail 2
gate tiers fail 70
finding-1 CHA_FAN1/dimensions unknown caps CHA_FAN1 below T2
finding-2 CHA_FAN2/orientation defect blocks release
finding-3 AM5/pinLayout unknown blocks release
finding-4 USB10_6/retention defect caps USB10_6 below T2
42 T1 | needs for T2: instance tier T0 is below T2 (shape T1, placement T0) | AIO_PUMP CPU_OPT CPU_FAN CHA_FAN1 CHA_FAN3 CHA_FAN4 CPU_12V_1 CPU_12V_2 ATX_PWR ADD_GEN2_1 ADD_GEN2_2 ADD_GEN2_3 USB_1415 USB_16E1 USB_E23 F_AUDIO COM SPDIF_OUT CHASSIS CLRTC TPM DIMM_A1 DIMM_A2 DIMM_B1 DIMM_B2 PCIEX16_G5 SATA6G_1 SATA6G_2 SATA6G_3 SATA6G_4 DISPLAYPORT HDMI BIOS_FLASHBACK USB2_1 USB2_5 USB5_3 USB5_4 USB10_6 USB10_C2 LAN USB10_10 USB10_11
1 none | capped by finding-2 | CHA_FAN2
3 T0 | needs for T1: contract.pinout not verified with sources | TB_USB4_HEADER F_PANEL U5G_89
14 T0 | needs for T1: review.contactGender not passed | U5G_C7 PCIEX16_G3_1 PCIEX16_G3_2 PCIEX16_G4 M2_1 M2_2 M2_3 BATTERY_HOLDER AM5 Q_ANT_A Q_ANT_B LINE_IN LINE_OUT MIC_IN
17 T0 | needs for T1: identity not verified | ATX_HOLE_1 ATX_HOLE_2 ATX_HOLE_3 ATX_HOLE_4 ATX_HOLE_5 ATX_HOLE_6 ATX_HOLE_7 ATX_HOLE_8 ATX_HOLE_9 COOLER_BRACKET_1 COOLER_BRACKET_2 M2_MOUNT_1 M2_MOUNT_2 M2_MOUNT_3 M2_MOUNT_4 M2_MOUNT_5 M2_MOUNT_6
```

This best case was computed in the scratch copy from the real build gates, findings and contracts. It assumed that every component judgment and every verdict passed. The groups mean:
- **42 at T1:** the release floor is met. T2 needs drawn shapes and drawn placements: every component is shape tier T1 (deviation 4), and these placements come from the photo registration, T0.
- **CHA_FAN2, below T0:** `finding-2` is on orientation, a T0 feature, so it caps the interface below T0.
- **3 at T0, pinout:** their components require a pinout, and the contract has none verified with sources.
- **14 at T0, contacts:** these contacts are not modelled (Task 2). Their contracts say the counts and layout are unknown, so the measured contacts check, which gives `review.pinCount`, `review.contactGender` and `review.pinLayout`, cannot pass. `AM5` is also under `finding-3`, which caps it at T0.
- **17 mounts at T0:** a mount reaches T1 with verified identity and a known position. These 17 have T0 identity evidence (Task 16). `BIOS_FLASHBACK` is identified from the manual and is at T1.
- **`finding-1` and `finding-4`:** they do not block release. They cap `CHA_FAN1` and `USB10_6` below T2, which binds once those placements and shapes reach T2.

How the real run differs from the best case:
- **A component left as a candidate** adds `gate library fail <N>` with its name. All its interfaces fall to `none | needs for T0: socket.housingProfile not passed`, because T0 needs the released component's judgments. Tasks 19–20 expected `coin-cell-holder`, `usb-type-e-receptacle`, `m2-key-m-socket`, `am5-socket`, `q-antenna-connector` and `audio-jack-3p5` to stay candidates. If they did, their 11 interfaces move from the 14-line to a `none` line, and the 14-line keeps the three PCIe (G3/G4) slots.
- **A failed instance verdict** adds `gate review fail`, and the interface falls to `none | needs for T0: review.<feature> not passed`. Its finding from Step 10 is listed with the others.
- **A failed appearance feature or detail** adds `gate appearance fail`. T0 needs the appearance gate, so every interface then falls to `none | needs for T0: appearance not passed`.
- **A complete inventory** removes the `inventory` line.
- **`tiers fail 70`:** 35 interfaces below T1, one line each, plus one `needs for` line for each of 34 and the `capped by` line of `CHA_FAN2`. Every other interface below T1 adds two lines.

- [ ] **Step 13: Verify, and ask for the release**

```bash
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_verify --job jobs/motherboard/asus-b650e-max-gaming-wifi-w | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')), r = o.result; console.log(o.ok ? JSON.stringify({ready: r.ready, status: r.status, verificationId: r.verificationId, failing: r.gates.filter(g => g.status !== 'pass').map(g => g.id + ' ' + g.status)}) : o.error)"
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_release --job jobs/motherboard/asus-b650e-max-gaming-wifi-w | node -e "const o = JSON.parse(require('fs').readFileSync(0, 'utf8')); console.log(o.ok ? JSON.stringify(o.result) : o.error)"
```

Expected in the best case:
```
{"ready":false,"status":"needs_work","verificationId":7,"failing":["inventory fail","format unknown","findings fail","tiers fail"]}
{"released":false,"status":"needs_work","next":"Reconcile every header, receptacle, cable end, card edge and mount against manual/images; distinguish housing/contact gender","verificationId":8}
```

- **Verification IDs:** with K findings saved in Step 10, the IDs are 7 + K and 8 + K.
- **`failing`:** the gates that Step 12 listed, in the same order.
- **`next`:** the action of the first failing gate. With a complete inventory, it is the format gate's action, `Run scripts/validate-glb.mjs against the current GLB; attach the report to model.json`.
- **Exit codes:** `part_verify` exits with code 0, and `part_release` exits with code 2, a refused release. The scratch run gave these codes.
- **Ledger and report:** both calls append a hash-bound verification entry to the ledger. `part_verify` also writes `workflow-report.json`.

If every gate passed, `part_release` would print `"released":true` and write `release.json`. That is not expected here. Do not call `part_release` again in this task.

- [ ] **Step 14: Run every check**

Run the nine checks from Global Constraints.
Expected: 69, 27, 24, 36, 41, 18, 16, 56, 10, which is 297 in all, unchanged. The checks use synthetic jobs in temporary roots.

- [ ] **Step 15: Commit**

```bash
git add jobs/motherboard/asus-b650e-max-gaming-wifi-w
git status --short
git commit -m "feat: the ASUS job review, knowledge base, verification and release attempt"
git lfs ls-files | wc -l
```

Expected:
- `git status --short`: every staged line, `A ` or `M `, is a file under `jobs/motherboard/asus-b650e-max-gaming-wifi-w/`:
  - `knowledge.json`, `review.json`, `review/inventory-reconciliation.json`, `review/renders.json`, the 231 close-ups and the 6 views
  - `workflow-report.json`, `evidence-ledger.jsonl` and `workflow.json`
  - with a complete inventory, also `scripts/part-from-e48523c.mjs`, `part.json`, `inventory.json` and `build-manifest.json`
  - with a validator, also `format.json`
- `13`, unchanged since Task 21: the renders are ordinary git files, and only `store/**` and job GLBs go to LFS.

- [ ] **Step 16: Remove the scratch files**

Run this as a command of its own:

```bash
rm -r /tmp/asus-review /tmp/asus-review-tools /tmp/asus-viewer-check
```

If Step 7 was skipped, leave `/tmp/asus-viewer-check` out of the command.

- [ ] **Step 17: Report the gap list**

Send the controller this report, filled in from Steps 1–13, for the user:
- **Result:** the `part_release` line, with the status, the verification IDs and whether a release was written. A refused release with `needs_work` is the expected and acceptable outcome. Name the GLB, unchanged at revision 2 (Step 1 hash), and the regression acceptance that still describes it, `regression-e48523c-2`.
- **What passes:** the gates that are not in Step 12's list, with these counts:
  - the instance verdicts passing out of 231
  - the five appearance features and the four details, with each detail's `implementedBy`
  - the 14 facts, and any that Step 5 corrected or removed
- **What blocks release:**
  1. **Findings:** `finding-2`, CHA_FAN2 orientation, a T0 feature, and `finding-3`, AM5 pinLayout, a T1 feature. Both stay open until new evidence resolves them. Add every finding saved in Step 10, with its reason.
  2. **Tiers:** every Step 12 group below T1, with its count, its interfaces and what it needs:
     - pinouts with sources for the three pinout headers
     - modelled contacts with sources for the unmodelled ones
     - identity evidence for the 17 mounts
     - the released component, for the interfaces of a candidate
  3. **Inventory:** if it is incomplete, every `missing` and `unsourced` entry from `review/inventory-reconciliation.json`, with its reason.
  4. **Format:** unknown without a validator, or the validator's errors.
  5. **Library:** each component left as a candidate in Tasks 19–20, with its failed judgments and their reasons.
  6. **Review and appearance:** each failed verdict, with its reason.
- **What caps without blocking:** `finding-1`, CHA_FAN1 dimensions, and `finding-4`, USB10_6 retention, are T2 features. They do not block release, but they cap CHA_FAN1 and USB10_6 below T2.
- **Toward T2:** every component is shape tier T1, because it is ported from e48523c without supplier drawings (deviation 4). Every placement is T0 registration, except the nine ATX holes, which are T2 placements from the ATX specification (Task 21). T2 needs supplier drawings or calibrated measurements.
- **To look at it:** open `http://127.0.0.1:5181/viewer/?job=jobs/motherboard/asus-b650e-max-gaming-wifi-w`, from `node viewer/serve.mjs 5181` run in `Mega_PC_Assistant/`, or a reload if the user's viewer is running. The viewer is loopback-only.

### Task 23: Documentation

The agent instructions still name the removed `poc/ASUS_B650E_Max_Gaming_Wifi_W` job, and none of them names the five tools that this plan adds: `source_import`, `library_source_import`, `component_review`, `part_review` and `acceptance_record`. This task brings six documents up to date:
- the job path `jobs/motherboard/asus-b650e-max-gaming-wifi-w` (decision P1)
- store-backed receipts, library sources and licenses (Task 3)
- `component_review`, with the hook that protects component reviews and the sources index (Task 4)
- the photo appearance and the job review tools (Tasks 6, 7 and 15)
- contact-grid segments and unmodelled contacts (Task 2)
- the ATX kind rule (Task 21)
- the check counts

A new test in `check-agent-tools.mjs` keeps the instructions honest. Every tool in the catalog must be named in `references/agent-loop.md`, and no instruction file may name the removed job path.

**Files:**
- Test: `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`, one new test.
- Modify: `AGENTS.md` and `PC_ASSET_WORKFLOW.md`.
- Modify: `skills/pc-part-reconstruction/SKILL.md`.
- Modify: `skills/pc-part-reconstruction/references/agent-loop.md`, `workflow.md` and `asset-contract.md`.
- `CLAUDE.md` imports `AGENTS.md` and needs no change.

**Interfaces:**
- Consumes: `toolDefinitions` from `agent-tools.mjs`, 26 tools, and the behaviour of Tasks 1–22 as built.
- Produces: instructions that name every tool and the real job path. Agents start from them, through `AGENTS.md` and `CLAUDE.md`.

The edits were applied to a scratch copy on 2026-12-08, and the nine checks passed there with the counts in Step 10.

- [ ] **Step 1: Write the failing test**

In `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`, use the Edit tool to replace the last line,

```js
console.log(passed+' agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.');
```

with

```js
await test('Every agent tool is named in references/agent-loop.md, and no instruction file names the removed poc ASUS job', async () => {
  const repo = fileURLToPath(new URL('../../../', import.meta.url));
  const read = file => readFile(path.join(repo, file), 'utf8');
  const loop = await read('skills/pc-part-reconstruction/references/agent-loop.md');
  assert.deepEqual(toolDefinitions.map(t => t.name).filter(name => !new RegExp('\\b' + name + '\\b').test(loop)), []);
  const references = ['agent-loop', 'workflow', 'asset-contract', 'appearance-and-interfaces', 'connector-semantics', 'assembly'].map(name => 'skills/pc-part-reconstruction/references/' + name + '.md');
  const stale = [];
  for (const file of ['AGENTS.md', 'CLAUDE.md', 'PC_ASSET_WORKFLOW.md', 'skills/pc-part-reconstruction/SKILL.md', ...references]) {
    if ((await read(file)).includes('poc/ASUS_B650E_Max_Gaming_Wifi_W')) stale.push(file);
  }
  assert.deepEqual(stale, []);
});
console.log(passed+' agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.');
```

`fileURLToPath`, `readFile`, `path` and `toolDefinitions` are already imported at the top of the file.

- [ ] **Step 2: Run the test to see it fail**

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: 69 `PASS` lines, then an `AssertionError` whose `actual` lists the five undocumented tools:

```
  actual: [
    'source_import',
    'part_review',
    'acceptance_record',
    'component_review',
    'library_source_import'
  ],
  expected: [],
```

- [ ] **Step 3: Update `AGENTS.md`**

Make these four replacements with the Edit tool.

**1.** Replace

````text
    node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job poc/ASUS_B650E_Max_Gaming_Wifi_W
````

with

````text
    node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/motherboard/asus-b650e-max-gaming-wifi-w
````

**2.** Replace

````text
The ASUS job was removed on 2026-12-08 and will be regenerated at the same path through the component library and motherboard generator (docs/superpowers/specs/2026-12-07-component-library-registry-design.md); until then part_next on it reports a missing job. The previous model is in git history (e48523c).
````

with

````text
The ASUS job is generated through the component library and the motherboard generator (docs/superpowers/specs/2026-12-07-component-library-registry-design.md). Its earlier hand-built model is in git history (e48523c), and the job's scripts/check-regression.mjs compares the two.
````

**3.** Replace

````text
Components live in library/components/<id>/<version>/ and ship only after component_release; a released version never changes. To look at a model
````

with

````text
Components live in library/components/<id>/<version>/ and ship only after component_release; a released version never changes. A separate reviewer agent, never the author, records the verdicts: component_review for a component version, part_review for a job. Source files go into the store with source_import for a job receipt and library_source_import for a library source. To look at a model
````

**4.** Replace

````text
blocks direct writes to release.json, evidence ledgers, registry review files, the workflow.json ledger anchor and files inside released component versions.
````

with

````text
blocks direct writes to release.json, evidence ledgers, registry review files, library component review.json files, library/sources/index.json, the workflow.json ledger anchor and files inside released component versions.
````

- [ ] **Step 4: Update `PC_ASSET_WORKFLOW.md`**

Make these four replacements with the Edit tool. The last one sets the check counts that Step 10 expects.

**1.** Replace

````text
then repair or request missing measurements. The ASUS board is the first regression job.
````

with

````text
then repair or request missing measurements. The ASUS board, jobs/motherboard/asus-b650e-max-gaming-wifi-w, is the first regression job.
````

**2.** Replace

````text
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job poc/ASUS_B650E_Max_Gaming_Wifi_W
````

with

````text
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/motherboard/asus-b650e-max-gaming-wifi-w
````

**3.** Replace

````text
The ASUS job is being regenerated through the component library; the previous provisional model is in git history (e48523c). See the
````

with

````text
The ASUS job is generated through the component library: part.json, 20 library components and the motherboard generator. Its earlier hand-built model is in git history (e48523c), and the job's scripts/check-regression.mjs compares the two contact by contact. See the
````

**4.** Replace

````text
Current coverage includes 61 tool/persistence, 27 coordinator, 23 connector/evidence, 31 hook, 31 store/library, 15 geometry, 14 tier, 33 build and 10 viewer cases.
````

with

````text
Current coverage includes 70 tool/persistence, 27 coordinator, 24 connector/evidence, 36 hook, 41 store/library, 18 geometry, 16 tier, 56 build and 10 viewer cases.
````

- [ ] **Step 5: Update `SKILL.md`**

In `skills/pc-part-reconstruction/SKILL.md`, make these three replacements with the Edit tool. The third adds a constraint after the one that ends "photo reconstruction remains estimated."

**1.** Replace

````text
- For generated (tiered) jobs, part.json, part_build and library components, read
````

with

````text
- For generated (tiered) jobs, part.json, part_build, library components, reviews and kind rules, read
````

**2.** Replace

````text
In a generated job, change part.json or pin another component version and call part_build; never edit its outputs or call model_revision.
````

with

````text
In a generated job, change part.json or pin another component version and call part_build; never edit its outputs or call model_revision. A separate reviewer agent records the verdicts with component_review or part_review, never the author and never by hand.
````

**3.** Replace

````text
Generic standards remain nominal candidates; photo reconstruction remains estimated.
````

with

````text
Generic standards remain nominal candidates; photo reconstruction remains estimated.
- Enter form-factor numbers, such as the ATX board size and mounting holes, only from a cited standard in library/sources, through a generator kind rule, never from memory. A placement that cites the standard counts only while the measured gate verifies it.
````

- [ ] **Step 6: Update `references/agent-loop.md`**

In `skills/pc-part-reconstruction/references/agent-loop.md`, make these nine replacements with the Edit tool. The component paragraph, line 53 before this task, now names `component_review`.

**1.** Replace

````text
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job poc/ASUS_B650E_Max_Gaming_Wifi_W
````

with

````text
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/motherboard/asus-b650e-max-gaming-wifi-w
````

**2.** Replace

````text
{"job":"poc/ASUS_B650E_Max_Gaming_Wifi_W","interfaceId":"CHA_FAN1"}
````

with

````text
{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","interfaceId":"CHA_FAN1"}
````

**3.** Replace

````text
source_fetch stores downloaded bytes and a receipt. source_attach hashes an existing in-job file. Add matching IDs/locators to asset.sources. observation_record accepts interfaceId, feature, verdict (defect/unknown/supported), note, sourceIds and artifactFiles. Use knowledge_query
````

with

````text
source_fetch stores downloaded bytes and a receipt. source_attach hashes an existing in-job file. source_import copies a local file into the content-addressed store (store/sha256/, tracked with git LFS) and writes a store-backed receipt with file null and store true; given sha256, it refuses different bytes. library_source_import adds a permanent library source to library/sources/index.json in the same way. Every receipt and library source carries license restricted or redistributable: a missing license counts as restricted, a re-import cannot loosen it, and release.json records the most restrictive license among the inputs. Add matching IDs/locators to asset.sources. observation_record accepts interfaceId, feature, verdict (defect/unknown/supported), note, sourceIds and artifactFiles. acceptance_record keeps the JSON report of a job-specific acceptance script, with the script and the cited sources by hash, as a verification entry in the ledger; it changes no gate. Use knowledge_query
````

**4.** Replace

````text
A tiered job is generated. The agent writes part.json: identity, body, inventory and instances.
````

with

````text
A tiered job is generated. The agent writes part.json: identity, body, inventory, appearance and instances.
````

**5.** Replace

````text
part_render writes mating_face, oblique and geometry_only close-ups of each interface to review/closeups/<id>-<mode>.png. The tiered review.json records type, position and orientation verdicts per interface on those renders, with cited sources. Every verdict
````

with

````text
part.json appearance.views registers a manufacturer photo receipt on a target surface with four imagePx and boardMm point pairs and a method saying how they were measured. part_build projects each photo through UVs onto its target, the board top with the body-feature tops or the rear shield, and embeds the image bytes in model.glb. The software renderer behind part_render does not sample textures, so judge the textured look in the viewer.

part_render writes mating_face, oblique and geometry_only close-ups of each interface to review/closeups/<id>-<mode>.png. With views, it writes whole-part beauty and geometry_only views to review/views/<view>-<mode>.png: front, side and rear_io for a motherboard. review/renders.json indexes the captures of the current GLB. A separate reviewer agent, never the author of part.json, records verdicts on those captures with part_review, citing job source receipts:
- target instance: type, position and orientation per interface
- target appearance: silhouette, componentPlacement, surfaceDetail, materials and referenceLikeness, against one manufacturer_photo receipt per view
- target detail: markings, surfacePattern, smallComponents and materialFinish, each naming the GLB node or material that carries it

part_review writes review.json, bound to the hashes of the current model.glb, asset.json, inventory.json and knowledge.json. Write knowledge.json and settle inventory.complete first: a later change makes the review stale, and the next verdict starts a new review. Every verdict
````

**6.** Replace

````text
The measured gate checks contacts and mating frames in the GLB against part.json and the components. Each interface earns
````

with

````text
The measured gate checks contacts and mating frames in the GLB against part.json and the components. It also runs the generator's kind rules (generators/<kind>/kind-rules.mjs), whose numbers come only from a cited standard in library/sources. The motherboard ATX rule, from lib:atx-specification-2-2 (ATX 2.2, section 3.1 and Figure 3), covers a part whose identity.formFactor is ATX:
- The board body must measure 243.84 × 304.8 mm, within 0.25 mm.
- Each instance whose position evidence cites a job receipt with the specification's bytes must sit within 0.01 mm of an ATX hole location (A, C, F, G, H, J, K, L or M), measured from the rear and slot-end edges, one instance per location.
- A claim that fails, or that cites the standard from a part outside the rule, is a measured-gate issue, and its placement counts as T0.

Each interface earns
````

**7.** Replace

````text
component_render writes the golden renders. A reviewer records stamped judgments in review.json: housingProfile, cavity, contactShape, contactLayout, polarization, retention and matingFace. component_release
````

with

````text
component_render writes the golden renders. A separate reviewer agent, never the component's author, records stamped judgments with component_review, citing the current golden renders: housingProfile, cavity, contactShape, contactLayout, polarization, retention and matingFace, each pass or fail. not_applicable is allowed only for cavity and retention, and for a mount also for contactShape, contactLayout and polarization. The hook blocks hand edits to review.json. component_release
````

**8.** Replace

````text
The append-only evidence-ledger.jsonl stores observations, resolutions, verification records and budget extensions.
````

with

````text
The append-only evidence-ledger.jsonl stores observations, resolutions, verification records (part_verify, part_release and acceptance_record) and budget extensions.
````

**9.** Replace

````text
edits that touch its ledger anchor, and writes inside released component versions.
````

with

````text
edits that touch its ledger anchor, library component review.json files (written by component_review), library/sources/index.json (written by library_source_import) and writes inside released component versions.
````

- [ ] **Step 7: Update `references/workflow.md`**

In `skills/pc-part-reconstruction/references/workflow.md`, make these five replacements with the Edit tool. The first replaces the generated-job folder tree, up to and including its closing `~~~`.

**1.** Replace

````text
  part.json                     agent-written identity, body, inventory, pinned instances and evidence
  model.glb                     written by part_build, with asset.json, inventory.json, model.json and build-manifest.json
  format.json                   validator report named by model.json
  knowledge.json, review.json   agent-written; review.json holds stamped instance verdicts
  review/closeups/              part_render close-ups, <interface>-<mode>.png
~~~
````

with

````text
  part.json                     agent-written identity, body, inventory, appearance, pinned instances and evidence
  model.glb                     written by part_build, with asset.json, inventory.json, model.json and build-manifest.json
  format.json                   validator report named by model.json
  knowledge.json                agent-written sourced facts
  review.json                   written by part_review: stamped instance, appearance and detail verdicts
  review/closeups/              part_render close-ups, <interface>-<mode>.png
  review/views/                 part_render whole-part views, <view>-<mode>.png
  review/renders.json           part_render index of the current GLB's captures
  scripts/                      optional job scripts, such as a part.json writer or an acceptance check
~~~

Store-backed sources keep their bytes in store/sha256/<first two hex characters>/<sha256>, tracked with git LFS, not in the job.
````

**2.** Replace

````text
Source receipts contain id, kind, file, url, locator, view, sha256, bytes and retrievedAt. Sources supporting
````

with

````text
Source receipts contain id, kind, file, url, locator, view, sha256, bytes, retrievedAt and license (restricted or redistributable; a missing license counts as restricted). A store-backed receipt from source_import has file null and store true, and its bytes are checked in the store. Sources supporting
````

**3.** Replace

````text
| Measured | Tiered: contacts sit on their component grid and mating frames match part.json placements, measured from the GLB |
````

with

````text
| Measured | Tiered: contacts sit on their component grid and mating frames match part.json placements, measured from the GLB; the generator's kind rules, such as the ATX rule, verify the outline and the positions that cite a form-factor standard |
````

**4.** Replace

````text
The review gate checks stamped type, position and orientation verdicts, appearance
````

with

````text
The review gate checks the stamped type, position and orientation verdicts that part_review records, appearance
````

**5.** Replace

````text
Release rechecks current inputs and records their hashes and the ledger head.
````

with

````text
Release rechecks current inputs and records their hashes, the ledger head and the most restrictive license among the inputs.
````

- [ ] **Step 8: Update `references/asset-contract.md`**

In `skills/pc-part-reconstruction/references/asset-contract.md`, make these two replacements with the Edit tool.

**1.** Replace

````text
Sources: id, kind, title, url or file, locator. Kinds: manufacturer_manual, manufacturer_photo, manufacturer_drawing, manufacturer_cad, standard, physical_measurement, inference. Physical measurements
````

with

````text
Sources: id, kind, title, url or file, locator, and license (restricted or redistributable). Kinds: manufacturer_manual, manufacturer_photo, manufacturer_drawing, manufacturer_cad, standard, physical_measurement, press_release, reconstruction (an earlier model's files, cited for what they show) and inference. A generated asset lists every source that part.json and its pinned components cite: job receipts by their IDs, with sha256 for store-backed ones, and library sources as lib:<id>. Physical measurements
````

**2.** Replace

````text
Contactless mounts declare zero positions and contacts, with electrical contact fields unknown/not applicable. See connector-semantics.md
````

with

````text
Contactless mounts declare zero positions and contacts, with electrical contact fields unknown/not applicable. A layout is either one grid (rows, columns, pitch, pin 1) or numbering "segmented" with segments [{firstPosition, rows, columns, numbering}], numbered continuously across the segments. A component whose contacts.modeled is false gives its non-mount instances unknown positions, populated count, layout, pin 1 and pinout, never a false zero; only such components may use gender unknown without being mounts. See connector-semantics.md
````

- [ ] **Step 9: Run the test to see it pass**

```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs | tail -2
grep -rn 'poc/ASUS_B650E_Max_Gaming_Wifi_W' AGENTS.md CLAUDE.md PC_ASSET_WORKFLOW.md skills/pc-part-reconstruction/SKILL.md skills/pc-part-reconstruction/references
```

Expected:
```
PASS Every agent tool is named in references/agent-loop.md, and no instruction file names the removed poc ASUS job
70 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.
```

The `grep` prints nothing and exits with code 1. The old path still appears in the e48523c `origin` and `locator` fields of the job's receipts and library sources. That is correct: they say where the bytes came from.

Run the command that the instructions now give:

```bash
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/motherboard/asus-b650e-max-gaming-wifi-w | node -e "const r = JSON.parse(require('fs').readFileSync(0, 'utf8')).result; console.log(r.status, r.totalOpenFindings); for (const g of r.repairQueue) console.log(g.gate, g.status, g.issueCount)"
```

Expected: the lines at the end of Task 22, for example `needs_work 4` and then the failing gates of Task 22 Step 12.

- [ ] **Step 10: Run every check**

Run the nine checks from Global Constraints.
Expected: 70, 27, 24, 36, 41, 18, 16, 56, 10, which is 298 in all. `check-agent-tools.mjs` gains the one test from Step 1.

- [ ] **Step 11: Commit**

```bash
git add AGENTS.md PC_ASSET_WORKFLOW.md skills/pc-part-reconstruction/SKILL.md skills/pc-part-reconstruction/references/agent-loop.md skills/pc-part-reconstruction/references/workflow.md skills/pc-part-reconstruction/references/asset-contract.md skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
git commit -m "docs: the ASUS job path, the store, review and acceptance tools and the ATX kind rule in the agent instructions, with a check that every tool is documented"
git status --short
```

Expected: `git status --short` lists none of the seven files. The branch `feat/m1-asus-regeneration` now holds every task's commit and is not pushed (Global Constraints, "Git").
