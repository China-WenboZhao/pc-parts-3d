# Library Foundation and part_build Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new SKU becomes data: a `part.json` plus pinned, released library components. After this plan:
- `part_build` generates the GLB, `asset.json`, `inventory.json`, `model.json` and `build-manifest.json` deterministically and records model revisions within the budget.
- Measured checks (contacts, frames and rebuild) and quality tiers decide what the part can release at.
- Component versions have their own release gate.
- A local viewer shows any job's model and interfaces.

**Architecture:** This is Plan 2 of the three plans for milestone 1 in `docs/superpowers/specs/2026-12-07-component-library-registry-design.md`. The layers depend in one direction:
1. A content-addressed store.
2. The vendored three.js r180, used only to author and export geometry (`library/kernel/`, `generators/shared/glb-export.mjs`) and in the browser viewer.
3. A GLB reader and a software renderer that do not use three.js, so measured checks never reuse the code that made the geometry.
4. Tier rules and measured checks.
5. The component library: validation, golden tests, renders, stamped judgments and release.
6. Generators, with the shared assembly and a minimal motherboard generator.
7. `part_build` and `part_render`.
8. A new `tiered` workflow target.
9. Hook protection for released component versions.
10. A local viewer.
11. An end-to-end run of the whole loop through agent tools, and a viewable demo job.

The gate engine stays in `skills/pc-part-reconstruction/scripts/`. The library, generators, store and viewer are new top-level directories, as listed in spec section 2.

**Tech Stack:**
- Node 20+ ES modules, using the built-ins `node:fs`, `node:crypto`, `node:zlib`, `node:http`, `node:assert` and `node:child_process`.
- three.js r180 (MIT), vendored under `vendor/three/` from git `e48523c`.
- Tests are plain Node scripts in the existing `check-*.mjs` style.

## Global Constraints

- **Node:** Node 20+. AGENTS.md: "Use Node 20+".
- **Dependencies:** Node built-ins plus the vendored three.js r180 only.
  - three.js is copied byte for byte from git `e48523c` (`poc/ASUS_B650E_Max_Gaming_Wifi_W/viewer/vendor/`) into `vendor/three/`.
  - No npm, no `node_modules` and no package manager.
  - The Khronos glTF validator stays an optional external package, passed by path in `GLTF_VALIDATOR_PATH`, as in `validate-glb.mjs`.
- **Where three.js may appear:**
  - Only `library/kernel/`, `library/components/**/mating.mjs`, `generators/` and `viewer/` import three.js directly.
  - Gate modules that build or export (`library.mjs`, `build-job.mjs`) reach it only through `generators/shared/glb-export.mjs`, a loaded `mating.mjs`, or a generator loaded from `generators/<id>/generate.mjs`.
  - `transform.mjs`, `glb-reader.mjs`, `render.mjs`, `measured-checks.mjs` and `tiers.mjs` must not import it, directly or indirectly.
- **Orchestration:** none added. AGENTS.md: "Keep the host-agent/CLI approach; do not introduce LangGraph or another orchestration framework."
- **CLI contract:** keep JSON `{ok, tool, result}` and the exit codes:
  - 0: completed
  - 1: invalid input or tool error
  - 2: refused release, or a negative or not-current result
- **Ledger and workflow.json:** the evidence ledger stays append-only. `workflow.json` changes go through `updateWorkflow` or `appendLocked` in `evidence-ledger.mjs`.
- **Code style:** new code uses ordinary readable formatting. Change existing one-line code only where the task requires it.
- **No spread min/max over geometry:** never write `Math.min(...array)` or `Math.max(...array)` over vertices, points or triangles. Dense connectors exceed the engine's argument limit, so use loops or `reduce`. Commit `6834ecc` fixed this in `render.mjs` and added a 15th geometry test.
- **No real data:**
  - Do not create jobs under `jobs/` or components under `library/components/` in this plan.
  - Tests use temporary directories, and the demo writes to the git-ignored `demo/`.
  - Every fixture dimension is invented and labelled SYNTHETIC. Never commit real components with dimensions from memory. Spec section 16: "Form-factor rules are entered only from cited standards in `library/sources/`, never from memory."
- **Store:** `.gitattributes` sends `store/**` to git LFS. git-lfs 3.8.0 is installed. Do not run global git config commands, and that includes `git lfs install` without `--local`. This plan commits no store objects.
- **Viewer server security policy (not optional):**
  - `viewer/serve.mjs` listens on `127.0.0.1` only. The address is hard-coded, with no host option and no environment override.
  - The port comes from argv, with default 5181.
  - It serves only files whose realpath is inside the repository root, using realpath plus `startsWith(root + path.sep)`.
  - Anything else gets 404.
  - Only GET and HEAD are allowed; other methods get 405.
  - Never write a `0.0.0.0`, `::` or `--host` bind.
- **Git:** work on branch `feat/m1-library-asus`, which is already checked out, never `main`. Commit at the end of each task with a `feat:`, `fix:` or `docs:` subject.
- **Working directory:** run every command from the repository root, `Mega_PC_Assistant/`.
- **Checks after every task:** run all checks. The list grows as tasks add check files:
  ```
  node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
  node skills/pc-part-reconstruction/scripts/check-workflow.mjs
  node skills/pc-part-reconstruction/scripts/check-contract.mjs
  node .claude/hooks/check-protect-evidence.mjs
  node skills/pc-part-reconstruction/scripts/check-library.mjs    # from Task 1
  node skills/pc-part-reconstruction/scripts/check-geometry.mjs   # from Task 2
  node skills/pc-part-reconstruction/scripts/check-tiers.mjs      # from Task 5
  node skills/pc-part-reconstruction/scripts/check-build.mjs      # from Task 9
  node skills/pc-part-reconstruction/scripts/check-viewer.mjs     # from Task 14
  ```
  The current counts before this plan are 58 (agent tools), 27 (workflow), 23 (contract) and 26 (hook).
  After the whole plan they are 61, 27, 23, 31, 29 (library), 15 (geometry), 14 (tiers), 32 (build) and 10 (viewer), 242 in all.
  After Tasks 1–4 as implemented, including `6834ecc`, `check-library.mjs` has 6 tests and `check-geometry.mjs` has 15.
  Task 6 landed with the review fix `cd686d1` (a missing component release record is reported, not thrown), which added one test. So `check-library.mjs` has 17 tests after Task 6 and 29 after Task 7, and the Task 6 text below includes that fix.

How the test scripts behave:
- Each `check-*.mjs` runs its tests in order and stops at the first failing assertion with a non-zero exit.
- New tests go immediately before the file's final `console.log(passed + ...)` line, so a new failing test shows up after all existing tests have printed `PASS`.
- When a test imports a module that doesn't exist yet, the RED result is `ERR_MODULE_NOT_FOUND` before any `PASS` line.

## Decisions and deviations from the design

### Decisions this plan implements

| # | Decision | Task |
|---|---|---|
| D1' | `mating.mjs` `build(params)` returns `{object3d, contacts, frame, keepOut}`, where `object3d` is a real `THREE.Object3D` authored in millimetres. Export uses three.js `GLTFExporter` (`binary: true`) in Node. Its only browser dependency, `FileReader`, is polyfilled in one module (`generators/shared/three-node.mjs`). Output is in metres: see "Metres" below. Two exports of the same model give identical bytes, which is tested. three.js r180 is vendored from `e48523c`. The bare `'three'` import inside the vendored addons resolves without npm through package self-reference: `vendor/three/package.json` has `name: "three"` and `exports`. | 2 |
| D2' | Geometry helpers are thin wrappers over THREE: `box`, `cylinder` (n-sided prisms included), `merge` (BufferGeometryUtils), `material`, `mesh` and `group`. | 2 |
| D3 | A GLB reader independent of three.js reads JSON and BIN chunks, honours `byteStride`, builds TRS world matrices, and takes contact centres from the actual BIN positions, never from the declared min/max. | 3 |
| D4 | A deterministic software renderer: orthographic and perspective cameras, z-buffer, flat Lambert shading from the material base colour, and a PNG encoder built on `node:zlib` plus crc32. | 4 |
| D5 | The repository layout follows spec section 2. Every function takes explicit roots (`libraryRoot`, `storeRoot`, `jobsRoot`, `generatorsRoot`), and the defaults resolve from the repository root. Agent tools take roots only from `executeTool`'s third `context` argument, which tests and the demo use. Tool input has no root arguments, so the CLI always works on the repository. | 1, 8 |
| D6' | Component judgments live in `review.json` beside `component.json`. Every verdict carries `reviewer: {type: 'human'|'agent', id, session}`, and either type satisfies every gate. The latest human verdict on a judgment takes precedence, so a human `fail` fails even when an agent passed. There is no `requiredReviewer` constant. `review.json` goes stale when `component.json` (hashed without `status` and `deprecation`) or `mating.mjs` changes. | 7 |
| D7 | Parameters are `{enum}` or `{type: 'integer', min, max}`. Golden tests cover `golden.params` when given, otherwise the cartesian product of the enums (integers need an explicit list), capped at 256. | 6 |
| D8 | `component_release` runs five gates (schema, golden, renders, judgments, sources), writes the version's `release.json` and sets `status: released`. `component_deprecate` and `library_impact` are included. | 7, 8 |
| D9 | `part.json` follows spec section 5, with the Plan 2 changes listed below. | 9 |
| D10 | `generate({part, sources, components})` is pure. `part_build` resolves components and source hashes beforehand. | 9 |
| D11 | A `tiered` target is added beside the unchanged `dimensioned` and `visual_reference` targets. | 12 |
| D12 | `part_build` is the only way a build job records model revisions, and it enforces the budget under the ledger lock. | 11 |
| D13 | Measured checks: contacts, frames and rebuild. Each new gate has a bypass test that asserts failure. | 5, 10 |
| D14 | `tiers.mjs` is pure and implements spec section 3. | 5 |
| D15 | `store.mjs` provides `put`, `get`, `has` and `pathFor`. `.gitattributes` sends `store/**` to LFS. | 1 |
| D16 | The hook blocks writes inside a released component version directory. | 13 |
| D17 | Synthetic fixture components are created only in temporary library roots. | 6 |
| D18 | An end-to-end test drives the whole loop through agent tools, from draft components to a released tiered job, and records `part_next` after each step. Then it checks deprecation and tampering. A demo command runs the same loop into the git-ignored `demo/` for the viewer. | 15 |

**Metres.** The 0.001 factor is baked into vertex positions and node translations at export (`toMetres`). The alternative, a scale on a root node, would give every world matrix a 0.001 scale. Then the interface node transforms could no longer be inverted as rigid transforms, could not be compared directly with `asset.json` frames, and the hierarchy would gain a node that is not part of the model. Node scale other than 1 is refused at export, so every exported transform is rotation plus translation.

**Determinism.** three.js assigns random UUIDs to objects, but `GLTFExporter` does not write them. `asset.generator` is the fixed string `THREE.GLTFExporter r180`, and no timestamps are written. The export test asserts that two exports are byte-identical. The rebuild gate re-runs generation and compares output hashes.

**Kernel freezing.** `release.json` for a component records the hash of every file in `library/kernel/` and `THREE.REVISION`. If any of them changes, every released component becomes unusable (library gate failure) until it is re-released as a new version. New helpers therefore go in new kernel files.

### Deviations from the spec

1. **three.js in generation.** The spec does not name a geometry library. Decision D1' makes the vendored three.js r180 a dependency of the kernel, the generators and the viewer. Measured checks and renders deliberately do not use it.
2. **Reviewer rule.** Spec section 1 (the "Human review" row) and section 8 ("Policy now") were revised on 2026-12-08 in `cafd2c4` to say there is no human sign-off gate, and this plan follows the revised text:
   - The AI reviewer decides now, and human review is optional spot checking.
   - Human corrections arrive as human verdicts or as `observation_record` findings.
   - `component_release` can run end to end with agent verdicts only.
   - Calibration logging (`registry/calibration.jsonl`), `review-policy.json` graduation, and the `review_submit`/`review_record` tools are later milestones. Until those tools exist, the reviewer stamp is self-declared in `review.json`: gates check its shape, not who wrote it. Spec section 8 already says the stamp "does not authenticate a person".
3. **The `tiered` target is added instead of replacing the existing targets.**
   - The spec says the `dimensioned` and `visual_reference` targets are replaced by tiers. Plan 2 keeps both unchanged, with their existing tests, and adds `tiered` for generated jobs. Migrating the old targets is later work.
   - For `tiered` jobs:
     - The `measurements` gate is replaced by a `tiers` gate.
     - New `library`, `measured` and `rebuild` gates are added.
     - The per-instance review requires only `type`, `position` and `orientation`, each with a reviewer stamp, plus hashed renders.
     - Spec section 3's T1 review checks `contactGender`, `pinCount`, `pinLayout` and `keying` are satisfied by the measured contact checks plus the pinned component's `contactShape`, `contactLayout` and `polarization` judgments.
     - `socket_geometry` is satisfied by the component's judgments plus the per-instance `orientation` verdict.
     - The tiered `review.json` is `{modelSha256, assetSha256, inventorySha256, knowledgeSha256, renderSha256, sockets: [{interfaceId, features: {type, position, orientation}, renderFiles, referenceSourceIds}], appearance}`. Each feature value is one stamped verdict or a list of them.
     - `part_build` does not run the glTF validator. The `format` gate asks for `validate-glb.mjs`, as for the other targets.
4. **T2 interpretation.** A generic component's frame and dimensions come from a standard or a supplier drawing, so in a job contract they are `nominal`, never `verified` exact-part geometry. T2 therefore accepts a frame that is `nominal` or `verified`. T3 still needs verified exact-part dimensions.
   - Plan 2's measured checks are contacts, frames and rebuild.
   - Kind rules, keep-out, skins, mesh health and appearance metrics (spec section 7) come in later plans. Until then, T2 rests on those three checks.
5. **`part.json` additions.**
   - `body.outlineMm: {width, depth}` with a tier and sources replaces `outline: "ATX"`, because form-factor kind rules are Plan 3.
   - `inventory: {complete: boolean, sources}` is required, because the existing engine's `inventory.json` needs `complete`.
   - Instances may carry a `pinout` override, for parametric `pinoutRequired` components that have no static pinout.
   - `appearance`, `body.features` and `facts` are accepted and ignored.
   - `extends` must be `null`.
6. **Generator inputs and outputs.**
   - Spec section 5 says the generator "takes `part.json` plus the library". Here `generate()` instead receives the part, its hash (`partSha256`), pre-resolved `sources` (receipt hashes) and `components`, so it stays pure.
   - In the GLB, each instance is a group node `instance:<id>` at its placement, holding the component's nodes (renamed `<id>/<name>`) and an empty `interface:<id>` node at the interface frame. That is the `nodeName` in `asset.json`.
   - It produces five files instead of four. `model.json` is added because the existing engine reads the GLB path and layers from it.
7. **`requiredTiers`.** M1 has no catalog, so `requiredTiers` lives in `workflow.json` as `{appearance, interfaces}`. Each value is a tier name not below the release floor, and the default is `{appearance: 'T0', interfaces: 'T1'}`. Per-interface overrides are not supported yet.
8. **Library sources in job contracts.** `asset.json` lists component sources as `lib:<id>`. For `tiered` jobs, the references gate accepts a `lib:` ID when it resolves through `library/sources/index.json` to store bytes with the recorded hash, so it does not need a job receipt.
9. **Component lifecycle.**
   - `component_release` requires `status: "candidate"`. The author moves a version from draft to candidate by editing `component.json`.
   - Deprecation makes every pinning job fail its `library` gate. Spec section 4 says deprecation "opens a library finding on every job"; Plan 2 does not write into other jobs' ledgers, and `library_impact` lists the affected jobs instead.
   - Job-local components under `jobs/<kind>/<sku>/components/<id>/<version>/` are reported as draft and are never loaded or built, because their `mating.mjs` cannot reach `library/kernel/`. `part_build` refuses a part that pins one, naming it: `Cannot build <ref>: it is a job-local component; promote it to library/components to build`.
   - Generate first, inspect after: a part may pin draft or candidate library components. `part_build` still builds them and writes every output, so the model opens in the viewer, and the `library` gate fails, which blocks release. Task 10 tests both cases.
   - A deprecated version keeps its intact release record, so builds that pinned it still regenerate identically. Deprecation fails only the `library` gate, and the tiers that depend on the component's judgments (Task 15).
   - A job's existing `release.json` still describes its files after a deprecation. `release_verify` stays current, and `library_impact` is how consumers find releases built on a deprecated version.
10. **Extra tools.** In addition to the spec section 6 list, Plan 2 adds `component_render`, `component_release`, `component_deprecate` and `part_render`.
11. **Viewer.** Spec section 1 lists as a non-goal "A web UI beyond generated contact sheets and reports". The viewer is a local development tool, restored from `e48523c` and generalised to `?job=<path>[&interface=<id>]`.
    - `serve.mjs` adds hardening beyond the policy:
      - A `Host` header other than `127.0.0.1:<port>` or `localhost:<port>` gets 403, against DNS rebinding.
      - Any path segment that starts with a dot gets 404, raw or percent-encoded. That covers `..`, `.`, `.git` and `.claude`.
      - So does a decoded segment containing `/`, `\` or NUL, and a malformed escape.
    - The panel logic is in a fourth file, `viewer/model-index.js`. It has no DOM code, so `check-viewer.mjs` runs it in Node on a GLB loaded with the vendored `GLTFLoader`.
12. **Task order.** The end-to-end task (15) comes before the documentation task (16), so the documents quote the final test counts.
13. **The measured gate blocks release.** Spec section 3 uses measured checks to decide tiers. In Plan 2 a failing contact or frame check also fails the `measured` gate, which blocks release. A disagreement between the GLB and `part.json` plus its components means the outputs are wrong, or were changed outside `part_build`. It is not weaker evidence, so it is never released at a lower tier.

## File Structure

New top-level files and directories:
- `.gitattributes`: `store/** filter=lfs diff=lfs merge=lfs -text` (Task 1).
- `.gitignore`: `demo/` (Task 15).
- `vendor/three/`: three.js r180 copied from `e48523c`. Contents:
  - `build/three.module.js` and `build/three.core.js`
  - `examples/jsm/{exporters/GLTFExporter.js, loaders/GLTFLoader.js, utils/BufferGeometryUtils.js, controls/OrbitControls.js, environments/RoomEnvironment.js}`
  - `LICENSE`
  - a new `package.json`, which adds the name and self-reference exports (Task 2)
- `library/kernel/geometry.mjs`: thin THREE wrappers for `mating.mjs` files. Frozen once any component is released (Task 2).
- `generators/shared/three-node.mjs`: the one `FileReader` polyfill GLTFExporter needs in Node (Task 2).
- `generators/shared/glb-export.mjs`: converts millimetres to metres and exports a deterministic GLB (Task 2).
- `generators/shared/part.mjs`: `part.json` validation (Task 9).
- `generators/shared/contract.mjs`: builds `asset.json`, `inventory.json` and `model.json` from the part and its components, and maps evidence tiers to contract states (Task 9).
- `generators/shared/assemble.mjs`: instance placement, interface nodes, contact tagging and `build-manifest.json` (Task 9).
- `generators/motherboard/generate.mjs`: the minimal motherboard generator, a PCB body plus placed instances (Task 9).
- `viewer/index.html`, `viewer/app.js`: the browser viewer, `?job=<repo-relative job path>[&interface=<id>]` (Task 14).
- `viewer/model-index.js`: the viewer's panel logic without the DOM: job paths, the interface index and contact descriptions (Task 14).
- `viewer/serve.mjs`: the loopback-only static file server (Task 14).

New modules in `skills/pc-part-reconstruction/scripts/`:
- `store.mjs`: the content-addressed store (Task 1).
- `roots.mjs`: `repoRoot` and default roots (Task 1).
- `transform.mjs`: column-major rigid-transform math (Task 3).
- `glb-reader.mjs`: GLB geometry reader independent of three.js (Task 3).
- `render.mjs`: software renderer and PNG encoder (Task 4).
- `tiers.mjs`: tier rules, pure (Task 5).
- `measured-checks.mjs`: contact grid and outline (Task 5); placement, frames and rebuild (Task 10).
- `library.mjs`: component schema, loading, resolution and golden tests (Task 6); renders, judgments, release, deprecation and impact (Task 7); deprecated versions keep their release hash (Task 15).
- `test-library-fixture.mjs`: synthetic components and a temporary library (Task 6), with helpers added in Tasks 7, 9, 10, 12 (`reviewTieredJob`) and 15 (`runSyntheticLoop`).
- `build-job.mjs`: build resolution, generation and build gates (Task 10); `partBuild` and `partRender` (Task 11).
- `tiered-gates.mjs`: audit gates for `tiered` jobs (Task 12), and guidance for unbuilt ones (Task 15).
- `demo-library-job.mjs`: writes a synthetic demo job under `demo/` for the viewer (Task 15).

New tests:
- `check-library.mjs`: Tasks 1, 6, 7 and 15.
- `check-geometry.mjs`: Tasks 2–4.
- `check-tiers.mjs`: Task 5.
- `check-build.mjs`: Tasks 9–12 and 15.
- `check-viewer.mjs`: Tasks 14 and 15.

Modified:
- `asset-contract.mjs`: export `genders` and `roles` (Task 6).
- `agent-tools.mjs`: component tools (Task 8); `part_build` and `part_render`, plus `model_revision` refusing build jobs (Task 11); roots and `tiered` init options (Task 12).
- `job-files.mjs`: `saveBytes` (Task 11).
- `evidence-ledger.mjs`: the snapshot includes `part.json` and `build-manifest.json` (Task 12).
- `workflow.mjs`: the `tiered` target, the tiered gates, and tiers in `release.json` (Task 12); unbuilt tiered jobs routed to `tieredUnbuilt` (Task 15).
- `check-agent-tools.mjs`: tool counts and new tool tests (Tasks 8 and 11).
- `.claude/hooks/protect-evidence.mjs` and `check-protect-evidence.mjs`: protection for released versions (Task 13).
- Documentation: `PC_ASSET_WORKFLOW.md` (viewer section in Tasks 14 and 15, the rest in Task 16), `AGENTS.md`, `SKILL.md`, `references/agent-loop.md` and `references/workflow.md` (Task 16).

---

### Task 1: Content-addressed store and repository roots

The store keeps binaries once, by hash, at `store/sha256/<ab>/<hash>`, and git LFS tracks them. Every later module takes explicit roots, so tests can point at temporary directories.

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/store.mjs`
- Create: `skills/pc-part-reconstruction/scripts/roots.mjs`
- Create: `.gitattributes`
- Test: `skills/pc-part-reconstruction/scripts/check-library.mjs` (new)

**Interfaces:**
- Consumes: `hash(bytes: Buffer): string` from `job-files.mjs` (sha256 hex).
- Produces, in `store.mjs`:
  - `export function openStore(storeRoot: string): Store`, where `Store` is:
    - `root: string`
    - `pathFor(digest: string): string`. It throws `Store keys are lowercase sha256 hex digests` for anything that isn't 64 lowercase hex characters.
    - `has(digest): Promise<boolean>`
    - `get(digest): Promise<Buffer>`. It throws `Store has no object <digest>`, or `Store object <digest> does not match its hash` when the bytes don't hash to their key.
    - `put(bytes: Buffer): Promise<string>`. It returns the sha256. It is idempotent: an existing object is verified, never overwritten. The write is atomic (temp file plus rename).
- Produces, in `roots.mjs`:
  - `export const repoRoot: string`: the absolute repository root, resolved from `import.meta.url`.
  - `export function resolveRoots(roots?: {libraryRoot?, storeRoot?, jobsRoot?, generatorsRoot?}): {libraryRoot, storeRoot, jobsRoot, generatorsRoot}`: absolute paths. The defaults are `<repoRoot>/library`, `/store`, `/jobs` and `/generators`.

- [ ] **Step 1: Confirm the branch**

Run: `git branch --show-current`
Expected: `feat/m1-library-asus`. If not, stop and ask; do not create branches from `main` yourself.

- [ ] **Step 2: Write the failing test file**

Create `skills/pc-part-reconstruction/scripts/check-library.mjs`:

```js
// Store and component library tests. Every component and source here is synthetic test data in temp directories.
import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {hash} from './job-files.mjs';
import {openStore} from './store.mjs';
import {repoRoot, resolveRoots} from './roots.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const tempStore = async () => openStore(path.join(await mkdtemp(path.join(tmpdir(), 'pc-store-test-')), 'store'));

await test('The store keeps bytes at sha256/<first two hex chars>/<hash>', async () => {
  const store = await tempStore();
  const bytes = Buffer.from('SYNTHETIC store object');
  const digest = await store.put(bytes);
  assert.equal(digest, hash(bytes));
  assert.equal(store.pathFor(digest), path.join(store.root, 'sha256', digest.slice(0, 2), digest));
  assert.deepEqual(await readFile(store.pathFor(digest)), bytes);
  assert.equal(await store.has(digest), true);
  assert.deepEqual(await store.get(digest), bytes);
});

await test('Putting the same bytes twice is idempotent and leaves no temp files', async () => {
  const store = await tempStore();
  const bytes = Buffer.from('SYNTHETIC repeated object');
  assert.equal(await store.put(bytes), await store.put(bytes));
  const digest = hash(bytes);
  assert.deepEqual(await readdir(path.dirname(store.pathFor(digest))), [digest]);
});

await test('A corrupted store object is never returned', async () => {
  const store = await tempStore();
  const digest = await store.put(Buffer.from('SYNTHETIC original'));
  await writeFile(store.pathFor(digest), 'tampered');
  await assert.rejects(store.get(digest), /does not match its hash/);
  await assert.rejects(store.put(Buffer.from('SYNTHETIC original')), /does not match its hash/);
});

await test('Missing objects and malformed keys are refused', async () => {
  const store = await tempStore();
  assert.equal(await store.has('0'.repeat(64)), false);
  await assert.rejects(store.get('0'.repeat(64)), /Store has no object/);
  for (const key of ['../../etc/passwd', 'A'.repeat(64), '0'.repeat(63), null]) assert.throws(() => store.pathFor(key), /lowercase sha256/);
});

await test('Default roots resolve from the repository and can be overridden', async () => {
  assert.deepEqual(resolveRoots(), {
    libraryRoot: path.join(repoRoot, 'library'), storeRoot: path.join(repoRoot, 'store'),
    jobsRoot: path.join(repoRoot, 'jobs'), generatorsRoot: path.join(repoRoot, 'generators')
  });
  assert.equal(resolveRoots({storeRoot: '/tmp/elsewhere'}).storeRoot, path.resolve('/tmp/elsewhere'));
  await readFile(path.join(repoRoot, 'AGENTS.md'));
});

await test('Store objects are tracked by git LFS', async () => {
  const attributes = execFileSync('git', ['check-attr', 'filter', 'diff', 'merge', '--', 'store/sha256/ab/' + 'ab'.repeat(32)], {cwd: repoRoot, encoding: 'utf8'});
  assert.match(attributes, /filter: lfs/);
  assert.match(attributes, /diff: lfs/);
  assert.match(attributes, /merge: lfs/);
});

console.log(passed + ' store and library tests passed; all components and sources are synthetic.');
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/skills/pc-part-reconstruction/scripts/store.mjs' imported from …/check-library.mjs`, no `PASS` lines, and exit code 1.

- [ ] **Step 4: Implement `store.mjs`**

Create `skills/pc-part-reconstruction/scripts/store.mjs`:

```js
// Content-addressed binary store: store/sha256/<first two hex chars>/<sha256>. Tracked with git LFS.
// A later S3 backend implements the same put/get/has calls.
import {readFile, writeFile, rename, rm, mkdir, access} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {hash} from './job-files.mjs';

const validHash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

export function openStore(storeRoot) {
  const pathFor = digest => {
    if (!validHash(digest)) throw Error('Store keys are lowercase sha256 hex digests');
    return path.join(storeRoot, 'sha256', digest.slice(0, 2), digest);
  };

  async function has(digest) {
    try {
      await access(pathFor(digest));
      return true;
    } catch (e) {
      if (e.code === 'ENOENT') return false;
      throw e;
    }
  }

  // Bytes are hashed on read, so a corrupted object is never returned.
  async function get(digest) {
    let bytes;
    try {
      bytes = await readFile(pathFor(digest));
    } catch (e) {
      if (e.code === 'ENOENT') throw Error('Store has no object ' + digest);
      throw e;
    }
    if (hash(bytes) !== digest) throw Error('Store object ' + digest + ' does not match its hash');
    return bytes;
  }

  // Writing is idempotent: an existing object is verified, never overwritten.
  async function put(bytes) {
    const digest = hash(bytes);
    if (await has(digest)) {
      await get(digest);
      return digest;
    }
    const file = pathFor(digest);
    await mkdir(path.dirname(file), {recursive: true});
    const temp = file + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temp, bytes, {flag: 'wx'});
      await rename(temp, file);
    } catch (e) {
      await rm(temp, {force: true});
      throw e;
    }
    return digest;
  }

  return {root: storeRoot, pathFor, has, get, put};
}
```

- [ ] **Step 5: Implement `roots.mjs`**

Create `skills/pc-part-reconstruction/scripts/roots.mjs`:

```js
// Default locations of the library, store, jobs and generators. Every caller can pass its own roots,
// which is how tests use temporary directories.
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const repoRoot = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));

export function resolveRoots(roots = {}) {
  return {
    libraryRoot: path.resolve(roots.libraryRoot ?? path.join(repoRoot, 'library')),
    storeRoot: path.resolve(roots.storeRoot ?? path.join(repoRoot, 'store')),
    jobsRoot: path.resolve(roots.jobsRoot ?? path.join(repoRoot, 'jobs')),
    generatorsRoot: path.resolve(roots.generatorsRoot ?? path.join(repoRoot, 'generators'))
  };
}
```

- [ ] **Step 6: Run the test; the LFS test must still fail**

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: 5 `PASS` lines, then an `AssertionError` in "Store objects are tracked by git LFS", because `filter: unspecified` does not match `/filter: lfs/`. Exit code 1.

- [ ] **Step 7: Add `.gitattributes`**

Create `.gitattributes` at the repository root, with exactly this line:

```
store/** filter=lfs diff=lfs merge=lfs -text
```

Do not run `git lfs install`. Attribute matching works without it, and this plan commits no store objects.

- [ ] **Step 8: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs
```
Expected, as the last line of each script:
- `58 agent-tool and persistence tests passed…`
- `27 workflow tests passed…`
- `23 connector and evidence guardrail tests passed`
- `26 evidence-protection hook tests passed`
- `6 store and library tests passed; all components and sources are synthetic.`

Exit code 0.

- [ ] **Step 9: Commit**

```bash
git add .gitattributes skills/pc-part-reconstruction/scripts/store.mjs skills/pc-part-reconstruction/scripts/roots.mjs skills/pc-part-reconstruction/scripts/check-library.mjs
git commit -m "feat: add the content-addressed store and default repository roots"
```

---

### Task 2: Vendored three.js r180, geometry kernel and Node GLB export

Component `mating.mjs` files author real three.js objects in millimetres. Export runs three.js `GLTFExporter` in Node and writes GLBs in metres, with identical bytes for identical input.

**Files:**
- Create: `vendor/three/` (copied from `e48523c`) and `vendor/three/package.json`
- Create: `library/kernel/geometry.mjs`
- Create: `generators/shared/three-node.mjs`
- Create: `generators/shared/glb-export.mjs`
- Test: `skills/pc-part-reconstruction/scripts/check-geometry.mjs` (new)

**Interfaces:**
- Consumes: `repoRoot` from `roots.mjs` (Task 1), and `parseGlb` and `contactEvidence` from `model-evidence.mjs` (existing).
- Produces, the vendored package:
  - `vendor/three/build/three.module.js`, with `THREE.REVISION === '180'`.
  - Addons under `vendor/three/examples/jsm/`.
  - In Node, the addons' bare `import … from 'three'` resolves to `vendor/three/build/three.module.js` by package self-reference, so the kernel, the exporter and BufferGeometryUtils share one THREE instance.
  - Browsers use the import map `{"three": "/vendor/three/build/three.module.js", "three/addons/": "/vendor/three/examples/jsm/"}` (Task 14).
- Produces, in `library/kernel/geometry.mjs`, all in millimetres with a right-handed, Y-up frame:
  - `export {THREE}`: the vendored namespace.
  - `export function material(name: string, baseColor: [r, g, b], metalness = 0, roughness = 0.8): THREE.MeshStandardMaterial`. `baseColor` is linear, 0..1.
  - `export function box(size: [x, y, z], center = [0, 0, 0]): THREE.BufferGeometry`
  - `export function cylinder({radius, height, segments = 24, axis = 'y' | 'x' | 'z', center = [0, 0, 0]}): THREE.BufferGeometry`. A low `segments` count gives a prism.
  - `export function merge(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry`. It throws `Geometries could not be merged; they must share the same attributes`.
  - `export function mesh(name: string, geometry, material, userData = {}): THREE.Mesh`. `userData` is exported as glTF node `extras`.
  - `export function group(name: string, children = [], position = [0, 0, 0]): THREE.Group`
  - Component files import the kernel as `'../../../kernel/geometry.mjs'` from `library/components/<id>/<version>/mating.mjs`.
- Produces, in `generators/shared/glb-export.mjs`:
  - `export function toMetres(object: THREE.Object3D): THREE.Object3D`: a deep copy with geometry and node positions scaled by 0.001. It throws `Node <name> has a non-unit scale; author sizes in geometry, not node scale`. The input object is not changed.
  - `export async function exportGlb(object: THREE.Object3D): Promise<Buffer>`: a binary glTF 2.0 in metres, with TRS node transforms, deterministic.
  - `export {THREE}`
- Produces, in `generators/shared/three-node.mjs`: a side-effect module that sets `globalThis.FileReader` only when the host has none.

- [ ] **Step 1: Write the failing test file**

Create `skills/pc-part-reconstruction/scripts/check-geometry.mjs`:

```js
// Geometry kernel, GLB export, GLB reader and renderer tests. All geometry here is synthetic.
import assert from 'node:assert/strict';
import {access} from 'node:fs/promises';
import path from 'node:path';
import {repoRoot} from './roots.mjs';
import {parseGlb, contactEvidence} from './model-evidence.mjs';
import {THREE, material, box, cylinder, merge, mesh, group} from '../../../library/kernel/geometry.mjs';
import {exportGlb} from '../../../generators/shared/glb-export.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const near = (actual, expected, tolerance = 1e-6) => {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) <= tolerance, 'expected ' + expected + ' but got ' + actual));
};
const gold = material('synthetic-gold', [0.8, 0.6, 0.2], 1, 0.3);
const black = material('synthetic-black', [0.05, 0.05, 0.05]);

// A SYNTHETIC 1x2 header: a housing and two tagged pins, nested under an offset group.
function syntheticHeader() {
  const pins = [0, 2.54].map((x, index) => mesh('pin' + (index + 1), box([0.64, 6, 0.64], [x, 3, 0]), gold, {featureType: 'contact', interfaceId: 'J1', contactPosition: index + 1}));
  const housing = mesh('housing', box([5.08, 2.5, 2.54], [1.27, 1.25, 0]), black);
  const header = group('interface:J1', [housing, ...pins], [10, 1.6, 20]);
  header.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  return group('board', [header]);
}

await test('Vendored three.js r180 and its addons load without npm', async () => {
  assert.equal(THREE.REVISION, '180');
  for (const addon of ['exporters/GLTFExporter.js', 'loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'controls/OrbitControls.js', 'environments/RoomEnvironment.js']) {
    await import('../../../vendor/three/examples/jsm/' + addon);
  }
  await assert.rejects(access(path.join(repoRoot, 'node_modules')), /ENOENT/);
});

await test('Kernel helpers build boxes, axis cylinders, merged geometry and named nodes', async () => {
  const b = box([2, 4, 6], [1, 2, 3]);
  b.computeBoundingBox();
  near(b.boundingBox.min.toArray(), [0, 0, 0]);
  near(b.boundingBox.max.toArray(), [2, 4, 6]);
  const c = cylinder({radius: 1, height: 10, segments: 8, axis: 'x'});
  c.computeBoundingBox();
  near([c.boundingBox.min.x, c.boundingBox.max.x], [-5, 5]);
  const merged = merge([box([1, 1, 1]), box([1, 1, 1], [3, 0, 0])]);
  assert.equal(merged.attributes.position.count, 48);
  assert.throws(() => merge([box([1, 1, 1]), box([1, 1, 1]).deleteAttribute('uv')]), /could not be merged/);
  const node = mesh('pin1', b, gold, {featureType: 'contact'});
  assert.equal(node.name, 'pin1');
  assert.equal(node.userData.featureType, 'contact');
  assert.equal(gold.name, 'synthetic-gold');
  near(group('g', [node], [1, 2, 3]).position.toArray(), [1, 2, 3]);
});

await test('Exported GLBs are in metres and keep names, extras and materials', async () => {
  const bytes = await exportGlb(syntheticHeader());
  const gltf = parseGlb(bytes);
  const header = gltf.nodes.find(n => n.name === 'interface:J1');
  near(header.translation, [0.01, 0.0016, 0.02]);
  near(header.rotation, [0, Math.SQRT1_2, 0, Math.SQRT1_2]);
  assert.equal(header.scale, undefined);
  const pin = gltf.nodes.find(n => n.name === 'pin2');
  assert.deepEqual(pin.extras, {featureType: 'contact', interfaceId: 'J1', contactPosition: 2});
  const accessor = gltf.accessors[gltf.meshes[pin.mesh].primitives[0].attributes.POSITION];
  near(accessor.min, [0.00222, 0, -0.00032]);
  near(accessor.max, [0.00286, 0.006, 0.00032]);
  const goldMaterial = gltf.materials.find(m => m.name === 'synthetic-gold');
  near(goldMaterial.pbrMetallicRoughness.baseColorFactor, [0.8, 0.6, 0.2, 1]);
  assert.equal(goldMaterial.pbrMetallicRoughness.metallicFactor, 1);
  const evidence = contactEvidence(gltf, {id: 'J1', contacts: {positions: {value: 2}, populated: {value: 2, status: 'verified'}}});
  assert.equal(evidence.annotationCoverage, 'pass');
});

await test('Exporting the same model twice gives identical bytes and leaves the model in millimetres', async () => {
  const model = syntheticHeader();
  const first = await exportGlb(model);
  assert.deepEqual(await exportGlb(model), first);
  assert.deepEqual(await exportGlb(syntheticHeader()), first);
  near(model.children[0].position.toArray(), [10, 1.6, 20]);
});

await test('Node scale is refused so every exported transform stays rigid', async () => {
  const model = syntheticHeader();
  model.children[0].scale.set(2, 2, 2);
  await assert.rejects(exportGlb(model), /non-unit scale/);
});

console.log(passed + ' geometry, export, reader and renderer tests passed; all geometry is synthetic.');
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node skills/pc-part-reconstruction/scripts/check-geometry.mjs`
Expected: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/library/kernel/geometry.mjs' imported from …/check-geometry.mjs`, no `PASS` lines, and exit code 1.

- [ ] **Step 3: Vendor three.js r180 from `e48523c`**

Run:
```bash
mkdir -p vendor/three
git archive e48523c poc/ASUS_B650E_Max_Gaming_Wifi_W/viewer/vendor | tar -x -C vendor/three --strip-components=4
rm vendor/three/examples/jsm/utils/WebGLTextureUtils.js
shasum -a 256 $(find vendor/three -type f | sort)
```
Expected: exactly these eight files, with these hashes. `WebGLTextureUtils.js` is removed because nothing imports it.

| File | sha256 |
|---|---|
| `vendor/three/LICENSE` | `bfe119ea4fd413f5f7ca3fcd63adb0c4a073ed39daa2fe7d3e6b769e21272601` |
| `vendor/three/build/three.core.js` | `eb077d2417f61d3e6d9264c317cabc4ea35769ed6b0ab533067292a550784c20` |
| `vendor/three/build/three.module.js` | `c8211c69345d2e9949dc7a8ac969380497aa0600a5a8ac6a459c8cd02dd9cb8a` |
| `vendor/three/examples/jsm/controls/OrbitControls.js` | `b97879c748170baadeb3fb84cea1ffdf4674e283dc06042f34e2acb95a76042c` |
| `vendor/three/examples/jsm/environments/RoomEnvironment.js` | `c20f0b4677f6128a138d7152b85cbef9091f4f45cdfa05adca04d40c1697c7ae` |
| `vendor/three/examples/jsm/exporters/GLTFExporter.js` | `e7c29444454eb321b39e4c8b3062944f4fd5299a0e7483e9cb8c0594cdec829f` |
| `vendor/three/examples/jsm/loaders/GLTFLoader.js` | `67ac5551fdafa6e349bd80c8f8e5e39c136d6b2fb1ad647db9abb21dc86f9e4a` |
| `vendor/three/examples/jsm/utils/BufferGeometryUtils.js` | `fda7e946b8e0b5ab39b779206589e7a1079a22eb24efb89d7223e03fdfb1f751` |

Then create `vendor/three/package.json`:

```json
{
  "name": "three",
  "version": "0.180.0",
  "description": "Vendored three.js r180 (MIT, see LICENSE). The name and exports let the vendored addons resolve their bare 'three' import by package self-reference, without npm.",
  "type": "module",
  "exports": {
    ".": "./build/three.module.js",
    "./addons/*": "./examples/jsm/*"
  }
}
```

- [ ] **Step 4: Write the geometry kernel**

Create `library/kernel/geometry.mjs`:

```js
// Geometry kernel for component mating.mjs files: thin wrappers over three.js r180 (vendored).
// Authoring units are millimetres in a right-handed, Y-up frame. Export converts to metres.
// Once any component is released, this file is frozen: release.json records its hash and a change makes
// those components unusable. Put new helpers in a new kernel file instead.
import * as THREE from '../../vendor/three/build/three.module.js';
import {mergeGeometries} from '../../vendor/three/examples/jsm/utils/BufferGeometryUtils.js';

export {THREE};

// Linear-space base colour [r, g, b] in 0..1, plus metalness and roughness.
export function material(name, baseColor, metalness = 0, roughness = 0.8) {
  const result = new THREE.MeshStandardMaterial({metalness, roughness});
  result.name = name;
  result.color.setRGB(baseColor[0], baseColor[1], baseColor[2]);
  return result;
}

// Axis-aligned box of size [x, y, z] centred on center.
export function box(size, center = [0, 0, 0]) {
  const geometry = new THREE.BoxGeometry(size[0], size[1], size[2]);
  geometry.translate(center[0], center[1], center[2]);
  return geometry;
}

// Cylinder (or n-sided prism) along axis 'x', 'y' or 'z', centred on center.
export function cylinder({radius, height, segments = 24, axis = 'y', center = [0, 0, 0]}) {
  const geometry = new THREE.CylinderGeometry(radius, radius, height, segments);
  if (axis === 'x') geometry.rotateZ(-Math.PI / 2);
  if (axis === 'z') geometry.rotateX(Math.PI / 2);
  geometry.translate(center[0], center[1], center[2]);
  return geometry;
}

// Merge several geometries into one primitive. All inputs must share the same attributes.
export function merge(geometries) {
  const merged = mergeGeometries(geometries, false);
  if (!merged) throw Error('Geometries could not be merged; they must share the same attributes');
  return merged;
}

// A named mesh node. userData becomes glTF node extras.
export function mesh(name, geometry, meshMaterial, userData = {}) {
  const node = new THREE.Mesh(geometry, meshMaterial);
  node.name = name;
  Object.assign(node.userData, userData);
  return node;
}

// A named group node at an optional position (mm).
export function group(name, children = [], position = [0, 0, 0]) {
  const node = new THREE.Group();
  node.name = name;
  node.position.set(position[0], position[1], position[2]);
  for (const child of children) node.add(child);
  return node;
}
```

- [ ] **Step 5: Write the Node polyfill module**

Create `generators/shared/three-node.mjs`:

```js
// The only browser polyfill the exporter needs in Node: GLTFExporter reads its merged Blob through FileReader.
// Installed once, only when the host has no FileReader of its own.
class NodeFileReader {
  constructor() {
    this.result = null;
    this.error = null;
    this.onload = null;
    this.onloadend = null;
    this.onerror = null;
  }

  readAsArrayBuffer(blob) {
    this.#read(blob, buffer => buffer);
  }

  readAsDataURL(blob) {
    this.#read(blob, buffer => 'data:' + (blob.type || 'application/octet-stream') + ';base64,' + Buffer.from(buffer).toString('base64'));
  }

  #read(blob, convert) {
    blob.arrayBuffer().then(
      buffer => {
        this.result = convert(buffer);
        this.onload?.({target: this});
        this.onloadend?.({target: this});
      },
      error => {
        this.error = error;
        this.onerror?.({target: this});
        this.onloadend?.({target: this});
      }
    );
  }
}

if (typeof globalThis.FileReader === 'undefined') globalThis.FileReader = NodeFileReader;
```

- [ ] **Step 6: Write the metre GLB export**

Create `generators/shared/glb-export.mjs`:

```js
// Exports a three.js object authored in millimetres as a GLB in metres, with GLTFExporter running in Node.
// The 0.001 scale is baked into vertex positions and node translations, so every node transform stays rigid
// (rotation + translation, unit scale) and interface node world transforms are directly comparable to
// asset.json frames. Measured checks read the exported bytes with glb-reader.mjs, not with three.js.
import './three-node.mjs';
import {THREE} from '../../library/kernel/geometry.mjs';
import {GLTFExporter} from '../../vendor/three/examples/jsm/exporters/GLTFExporter.js';

const MM_TO_M = 0.001;

// Deep copy in metres. Geometry is cloned before scaling, so the caller's object is not changed.
export function toMetres(object) {
  const copy = object.clone(true);
  copy.traverse(node => {
    const scale = node.scale;
    if (Math.abs(scale.x - 1) > 1e-12 || Math.abs(scale.y - 1) > 1e-12 || Math.abs(scale.z - 1) > 1e-12) {
      throw Error('Node ' + (node.name || '(unnamed)') + ' has a non-unit scale; author sizes in geometry, not node scale');
    }
    node.position.multiplyScalar(MM_TO_M);
    if (node.isMesh) node.geometry = node.geometry.clone().scale(MM_TO_M, MM_TO_M, MM_TO_M);
  });
  copy.updateMatrixWorld(true);
  return copy;
}

export async function exportGlb(object) {
  const arrayBuffer = await new GLTFExporter().parseAsync(toMetres(object), {binary: true, trs: true, onlyVisible: false});
  return Buffer.from(arrayBuffer);
}

export {THREE};
```

- [ ] **Step 7: Run the test to verify it passes**

Run: `node skills/pc-part-reconstruction/scripts/check-geometry.mjs`
Expected: 5 `PASS` lines, then `5 geometry, export, reader and renderer tests passed; all geometry is synthetic.`, with exit code 0.

One line on stderr is expected. It comes from the deliberate merge-mismatch assertion: `THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index 1. Make sure all geometries have the same number of attributes.`

- [ ] **Step 8: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs
```
Expected: 58, 27, 23, 26, 6 and 5 passed. Exit code 0.

- [ ] **Step 9: Commit**

```bash
git add vendor/three library/kernel/geometry.mjs generators/shared/three-node.mjs generators/shared/glb-export.mjs skills/pc-part-reconstruction/scripts/check-geometry.mjs
git commit -m "feat: vendor three.js r180 and export kernel geometry as metre GLBs in Node"
```

---

### Task 3: Rigid transforms and a GLB geometry reader independent of three.js

Measured checks read the exported bytes back with their own code: world matrices from node TRS, and vertex positions from the BIN chunk.

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/transform.mjs`
- Create: `skills/pc-part-reconstruction/scripts/glb-reader.mjs`
- Test: `skills/pc-part-reconstruction/scripts/check-geometry.mjs`

**Interfaces:**
- Consumes: `exportGlb` and the kernel (Task 2), but only in tests.
- Produces, in `transform.mjs`. Matrices are 16 numbers, column-major as in glTF, and quaternions are `[x, y, z, w]`:
  - `export const IDENTITY: readonly number[]`
  - `export function quatFromAxisAngle(axis: [x, y, z], degrees: number): quat`
  - `export function quatMultiply(a: quat, b: quat): quat`: the Hamilton product. Rotating by the result applies `b` first, then `a`.
  - `export function rotateVector(q: quat, v: [x, y, z]): [x, y, z]`
  - `export function fromTRS(translation = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1]): mat4`
  - `export function multiply(a: mat4, b: mat4): mat4`: computes `a · b`.
  - `export function invertRigid(m: mat4): mat4`: inverts rotation plus translation (no scale).
  - `export function transformPoint(m, p): [x, y, z]` and `export function transformDirection(m, v): [x, y, z]`
  - `export function scaleMatrix(m, factor): mat4`: scales the translation only.
  - `export const distance = (a, b) => number`
- Produces, in `glb-reader.mjs`:
  - `export function readGlb(bytes: Buffer): {gltf: object, bin: Buffer}`. It throws `Invalid GLB header or size`, `Invalid GLB JSON chunk` or `Invalid GLB BIN chunk`.
  - `export function readAccessor(gltf, bin, index): Array<number | number[]>`. It honours `byteStride` and throws `Accessor <i> reads past the BIN chunk`.
  - `export function readGeometry(bytes: Buffer): Geometry`, where:
    - `Geometry = {gltf, nodes: GeometryNode[], byName: Map<string, GeometryNode>, vertices(node): [x, y, z][], triangles(node): Triangle[], subtree(node): GeometryNode[]}`
    - `GeometryNode = {index: number, name: string | null, extras: object, mesh: number | null, children: number[], parent: number | null, world: mat4}`. `world` is in metres.
    - `Triangle = {vertices: [[x, y, z], [x, y, z], [x, y, z]], color: [r, g, b], node: number}`. Vertices are world positions in metres. `color` is the material's `baseColorFactor` RGB.
    - `subtree(node)` lists the node and then its descendants, depth first.
  - `export function bounds(points): {min, max, center} | null`
  - `export function contactCentres(geometry, interfaceId = null): Array<{node, name, interfaceId, position, center: [x, y, z] | null}>`. It returns every node with `extras.featureType === 'contact'`, optionally filtered by `extras.interfaceId`. `center` is the bounds centre, in metres, of the node's world vertices read from BIN.

- [ ] **Step 1: Write the failing tests**

In `check-geometry.mjs`, after the line `import {exportGlb} from '../../../generators/shared/glb-export.mjs';`, add:

```js
import {IDENTITY, quatFromAxisAngle, quatMultiply, rotateVector, fromTRS, multiply, invertRigid, transformPoint, transformDirection, scaleMatrix, distance} from './transform.mjs';
import {readGlb, readAccessor, readGeometry, bounds, contactCentres} from './glb-reader.mjs';
```

Insert before the line `console.log(passed + ' geometry, export, reader and renderer tests passed; all geometry is synthetic.');`:

```js
// Rebuild a GLB with an edited JSON chunk and the original BIN chunk.
function rewriteJson(bytes, edit) {
  const {gltf, bin} = readGlb(bytes);
  edit(gltf);
  const text = Buffer.from(JSON.stringify(gltf));
  const jsonChunk = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const binChunk = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
  const chunkHeader = (length, type) => {
    const out = Buffer.alloc(8);
    out.writeUInt32LE(length, 0);
    out.writeUInt32LE(type, 4);
    return out;
  };
  return Buffer.concat([header, chunkHeader(jsonChunk.length, 0x4e4f534a), jsonChunk, chunkHeader(binChunk.length, 0x004e4942), binChunk]);
}

await test('Rigid transforms compose, invert and rotate consistently', async () => {
  const q = quatFromAxisAngle([0, 1, 0], 90);
  near(rotateVector(q, [1, 0, 0]), [0, 0, -1]);
  near(quatMultiply(q, q), quatFromAxisAngle([0, 1, 0], 180));
  const m = fromTRS([1, 2, 3], quatMultiply(q, quatFromAxisAngle([1, 0, 0], 30)));
  near(multiply(invertRigid(m), m), IDENTITY);
  near(transformPoint(m, [0, 0, 0]), [1, 2, 3]);
  near(transformDirection(m, [0, 0, 1]), rotateVector(quatMultiply(q, quatFromAxisAngle([1, 0, 0], 30)), [0, 0, 1]));
  near(scaleMatrix(fromTRS([1000, 0, 0]), 0.001), fromTRS([1, 0, 0]));
  assert.equal(distance([0, 0, 0], [3, 4, 0]), 5);
});

await test('World matrices read back from the GLB match three.js', async () => {
  const model = syntheticHeader();
  const geometry = readGeometry(await exportGlb(model));
  model.updateMatrixWorld(true);
  const expected = model.getObjectByName('pin2').matrixWorld.clone();
  expected.elements[12] *= 0.001;
  expected.elements[13] *= 0.001;
  expected.elements[14] *= 0.001;
  near(geometry.byName.get('pin2').world, expected.elements, 1e-9);
  assert.equal(geometry.nodes[geometry.byName.get('pin2').parent].name, 'interface:J1');
  assert.deepEqual(geometry.subtree(geometry.byName.get('interface:J1')).map(n => n.name), ['interface:J1', 'housing', 'pin1', 'pin2']);
});

await test('Contact centres come from the BIN data, not the declared accessor bounds', async () => {
  const bytes = await exportGlb(syntheticHeader());
  const honest = contactCentres(readGeometry(bytes), 'J1');
  assert.deepEqual(honest.map(c => c.position), [1, 2]);
  // Pin 2 sits 2.54 mm from pin 1 along local +X; the header is turned 90 degrees about +Y, so that is world -Z.
  near(honest[0].center, [0.01, 0.0046, 0.02]);
  near(honest[1].center, [0.01, 0.0046, 0.02 - 0.00254]);
  const lying = rewriteJson(bytes, gltf => {
    for (const accessor of gltf.accessors) if (accessor.min) {
      accessor.min = [0, 0, 0];
      accessor.max = [1, 1, 1];
    }
  });
  assert.deepEqual(contactCentres(readGeometry(lying), 'J1'), honest);
  assert.equal(contactCentres(readGeometry(bytes), 'J2').length, 0);
});

await test('Interleaved buffer views are read with their byteStride', async () => {
  const bin = Buffer.alloc(2 * 24);
  [[1, 2, 3, 0, 0, 1], [4, 5, 6, 0, 1, 0]].forEach((values, vertex) => values.forEach((v, i) => bin.writeFloatLE(v, vertex * 24 + i * 4)));
  const gltf = {
    bufferViews: [{buffer: 0, byteOffset: 0, byteLength: 48, byteStride: 24}],
    accessors: [{bufferView: 0, byteOffset: 0, componentType: 5126, count: 2, type: 'VEC3'}, {bufferView: 0, byteOffset: 12, componentType: 5126, count: 2, type: 'VEC3'}]
  };
  assert.deepEqual(readAccessor(gltf, bin, 0), [[1, 2, 3], [4, 5, 6]]);
  assert.deepEqual(readAccessor(gltf, bin, 1), [[0, 0, 1], [0, 1, 0]]);
  gltf.accessors[0].count = 3;
  assert.throws(() => readAccessor(gltf, bin, 0), /past the BIN chunk/);
});

await test('Truncated or malformed GLBs are refused', async () => {
  const bytes = await exportGlb(syntheticHeader());
  assert.throws(() => readGlb(bytes.subarray(0, bytes.length - 4)), /Invalid GLB header or size/);
  const badJson = Buffer.from(bytes);
  badJson.writeUInt32LE(0x12345678, 16);
  assert.throws(() => readGlb(badJson), /Invalid GLB JSON chunk/);
  assert.equal(bounds([]), null);
  assert.deepEqual(bounds([[0, 0, 0], [2, 4, 6]]), {min: [0, 0, 0], max: [2, 4, 6], center: [1, 2, 3]});
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node skills/pc-part-reconstruction/scripts/check-geometry.mjs`
Expected: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/scripts/transform.mjs' imported from …/check-geometry.mjs`, no `PASS` lines, and exit code 1.

- [ ] **Step 3: Implement `transform.mjs`**

Create `skills/pc-part-reconstruction/scripts/transform.mjs`:

```js
// Rigid-transform math for measured checks, the GLB reader and the renderer. Independent of three.js on purpose:
// measured checks must not reuse the code that produced the geometry.
// Matrices are 16 numbers in column-major order (glTF convention). Quaternions are [x, y, z, w].

export const IDENTITY = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export function quatFromAxisAngle(axis, degrees) {
  const half = (degrees * Math.PI) / 360;
  const length = Math.hypot(axis[0], axis[1], axis[2]);
  const s = Math.sin(half) / length;
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(half)];
}

export function quatMultiply(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
  ];
}

export function rotateVector(q, v) {
  const [x, y, z, w] = q;
  const ix = w * v[0] + y * v[2] - z * v[1];
  const iy = w * v[1] + z * v[0] - x * v[2];
  const iz = w * v[2] + x * v[1] - y * v[0];
  const iw = -x * v[0] - y * v[1] - z * v[2];
  return [
    ix * w + iw * -x + iy * -z - iz * -y,
    iy * w + iw * -y + iz * -x - ix * -z,
    iz * w + iw * -z + ix * -y - iy * -x
  ];
}

export function fromTRS(translation = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1]) {
  const [x, y, z, w] = rotation;
  const [sx, sy, sz] = scale;
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    translation[0], translation[1], translation[2], 1
  ];
}

export function multiply(a, b) {
  const out = new Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[column * 4 + k];
      out[column * 4 + row] = sum;
    }
  }
  return out;
}

// Inverse of a rotation + translation matrix (no scale): the rotation transposed, and translation -R^T t.
export function invertRigid(m) {
  const column = i => [m[i * 4], m[i * 4 + 1], m[i * 4 + 2]];
  const [c0, c1, c2] = [column(0), column(1), column(2)];
  const t = [m[12], m[13], m[14]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return [
    c0[0], c1[0], c2[0], 0,
    c0[1], c1[1], c2[1], 0,
    c0[2], c1[2], c2[2], 0,
    -dot(c0, t), -dot(c1, t), -dot(c2, t), 1
  ];
}

export function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
  ];
}

export function transformDirection(m, v) {
  return [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2]
  ];
}

export function scaleMatrix(m, factor) {
  return m.map((value, index) => (index >= 12 && index <= 14 ? value * factor : value));
}

export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
```

- [ ] **Step 4: Implement `glb-reader.mjs`**

Create `skills/pc-part-reconstruction/scripts/glb-reader.mjs`:

```js
// Reads geometry back from GLB bytes for measured checks and review renders. Independent of three.js:
// positions come from the BIN chunk itself, never from the declared accessor min/max.
import {IDENTITY, fromTRS, multiply, transformPoint} from './transform.mjs';

const componentTypes = {
  5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2],
  5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4]
};
const componentCounts = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16};

export function readGlb(bytes) {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) {
    throw Error('Invalid GLB header or size');
  }
  const jsonLength = bytes.readUInt32LE(12);
  if (bytes.readUInt32LE(16) !== 0x4e4f534a || 20 + jsonLength > bytes.length) throw Error('Invalid GLB JSON chunk');
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
  let bin = Buffer.alloc(0);
  const binStart = 20 + jsonLength;
  if (binStart + 8 <= bytes.length) {
    const binLength = bytes.readUInt32LE(binStart);
    if (bytes.readUInt32LE(binStart + 4) !== 0x004e4942 || binStart + 8 + binLength > bytes.length) throw Error('Invalid GLB BIN chunk');
    bin = bytes.subarray(binStart + 8, binStart + 8 + binLength);
  }
  return {gltf, bin};
}

// Decode one accessor into an array of tuples (or numbers for SCALAR), honouring byteStride.
export function readAccessor(gltf, bin, index) {
  const accessor = gltf.accessors?.[index];
  if (!accessor) throw Error('Missing accessor ' + index);
  const view = gltf.bufferViews?.[accessor.bufferView];
  if (!view) throw Error('Accessor ' + index + ' has no bufferView');
  const [ArrayType, size] = componentTypes[accessor.componentType] ?? [];
  const count = componentCounts[accessor.type];
  if (!ArrayType || !count) throw Error('Unsupported accessor type in accessor ' + index);
  const stride = view.byteStride ?? size * count;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  if (start + stride * (accessor.count - 1) + size * count > bin.length) throw Error('Accessor ' + index + ' reads past the BIN chunk');
  const data = new DataView(bin.buffer, bin.byteOffset, bin.length);
  const read = {
    5120: o => data.getInt8(o), 5121: o => data.getUint8(o), 5122: o => data.getInt16(o, true),
    5123: o => data.getUint16(o, true), 5125: o => data.getUint32(o, true), 5126: o => data.getFloat32(o, true)
  }[accessor.componentType];
  const values = [];
  for (let i = 0; i < accessor.count; i++) {
    const tuple = [];
    for (let c = 0; c < count; c++) tuple.push(read(start + i * stride + c * size));
    values.push(count === 1 ? tuple[0] : tuple);
  }
  return values;
}

// Geometry view of a GLB: nodes with world matrices in metres, and per-node vertices and triangles.
export function readGeometry(bytes) {
  const {gltf, bin} = readGlb(bytes);
  const gltfNodes = gltf.nodes ?? [];
  const nodes = gltfNodes.map((node, index) => ({
    index, name: node.name ?? null, extras: node.extras ?? {}, mesh: Number.isInteger(node.mesh) ? node.mesh : null,
    children: node.children ?? [], parent: null, world: null
  }));
  for (const node of nodes) for (const child of node.children) nodes[child].parent = node.index;
  const local = node => (gltfNodes[node.index].matrix ?? fromTRS(gltfNodes[node.index].translation, gltfNodes[node.index].rotation, gltfNodes[node.index].scale));
  const world = node => {
    if (!node.world) node.world = node.parent === null ? multiply(IDENTITY, local(node)) : multiply(world(nodes[node.parent]), local(node));
    return node.world;
  };
  nodes.forEach(world);
  const byName = new Map();
  for (const node of nodes) if (node.name !== null && !byName.has(node.name)) byName.set(node.name, node);

  const primitivesOf = node => (node.mesh === null ? [] : gltf.meshes?.[node.mesh]?.primitives ?? []);
  const vertices = node => primitivesOf(node).flatMap(p => readAccessor(gltf, bin, p.attributes.POSITION).map(v => transformPoint(node.world, v)));
  const triangles = node => primitivesOf(node).flatMap(p => {
    const points = readAccessor(gltf, bin, p.attributes.POSITION).map(v => transformPoint(node.world, v));
    const indices = p.indices === undefined ? points.map((_, i) => i) : readAccessor(gltf, bin, p.indices);
    const factor = gltf.materials?.[p.material]?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
    const color = [factor[0], factor[1], factor[2]];
    const result = [];
    for (let i = 0; i + 2 < indices.length; i += 3) result.push({vertices: [points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]], color, node: node.index});
    return result;
  });
  const subtree = root => {
    const found = [];
    const walk = index => {
      found.push(nodes[index]);
      for (const child of nodes[index].children) walk(child);
    };
    walk(root.index);
    return found;
  };
  return {gltf, nodes, byName, vertices, triangles, subtree};
}

// Axis-aligned bounds of a point list.
export function bounds(points) {
  if (!points.length) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let a = 0; a < 3; a++) {
    min[a] = Math.min(min[a], p[a]);
    max[a] = Math.max(max[a], p[a]);
  }
  return {min, max, center: [0, 1, 2].map(a => (min[a] + max[a]) / 2)};
}

// World-space centre (metres) of every contact-tagged mesh, from its vertices in the BIN chunk.
export function contactCentres(geometry, interfaceId = null) {
  return geometry.nodes
    .filter(n => n.extras.featureType === 'contact' && (interfaceId === null || n.extras.interfaceId === interfaceId))
    .map(n => ({node: n.index, name: n.name, interfaceId: n.extras.interfaceId ?? null, position: n.extras.contactPosition, center: bounds(geometry.vertices(n))?.center ?? null}));
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `node skills/pc-part-reconstruction/scripts/check-geometry.mjs`
Expected: 10 `PASS` lines, then `10 geometry, export, reader and renderer tests passed…`, with exit code 0. The merge warning from Task 2 still appears on stderr.

If "Rigid transforms compose, invert and rotate consistently" fails on `multiply(invertRigid(m), m)`, check the inverse: the rotation block must be transposed, and the translation must be `-Rᵀt`.

- [ ] **Step 6: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs
```
Expected: 58, 27, 23, 26, 6 and 10 passed. Exit code 0.

- [ ] **Step 7: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/transform.mjs skills/pc-part-reconstruction/scripts/glb-reader.mjs skills/pc-part-reconstruction/scripts/check-geometry.mjs
git commit -m "feat: read GLB geometry and rigid transforms independently of three.js"
```

---

### Task 4: Deterministic software renderer

Golden renders and instance close-ups are drawn from the GLB bytes by our own rasterizer, so they are reproducible and independent of the browser and of three.js. The PNGs satisfy `image-info.mjs`.

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/render.mjs`
- Test: `skills/pc-part-reconstruction/scripts/check-geometry.mjs`

**Interfaces:**
- Consumes: `readGeometry` (Task 3), and `imageInfo` from `image-info.mjs` (existing), in tests.
- Produces, in `render.mjs`:
  - `export function encodePng(width: number, height: number, rgb: Buffer): Buffer`: an 8-bit RGB PNG with filter 0. `rgb` is `width * height * 3` bytes, row-major from the top.
  - `export function renderTriangles({triangles: Triangle[], camera: Camera, viewport: [width, height], background = [1, 1, 1], uniformColor = null}): {png: Buffer, width, height, foreground: {pixels, minX, minY, maxX, maxY} | null}`
    - `Camera = {projection: 'orthographic' | 'perspective', position: [x, y, z], target: [x, y, z], up: [x, y, z], orthographicScale?: number, fov?: number}`. `orthographicScale` is the half height in scene units; `fov` is the vertical angle in degrees.
    - It throws `Viewport must be two positive integers` or `Camera up must not be parallel to the view direction`.
    - `uniformColor` replaces every triangle colour.
  - `export function interfaceViews({triangles: Triangle[], normal: [x, y, z], viewport = [256, 256]}): Array<{mode, camera, viewport, png, interfacePixels}>`
    - It always returns three views, in the order `mating_face`, `oblique`, `geometry_only`:
      - `mating_face`: orthographic, looking straight down the outward mating normal.
      - `oblique`: perspective three-quarter view, fov 30, with the normal as camera up.
      - `geometry_only`: orthographic side view, drawn in one grey so shape is judged without colour cues.
    - `interfacePixels` is the smaller side, in pixels, of the drawn foreground's bounding box.
    - It throws `Nothing to render`.

- [ ] **Step 1: Write the failing tests**

In `check-geometry.mjs`, after the line `import {access} from 'node:fs/promises';`, add:

```js
import {inflateSync} from 'node:zlib';
```

After the line `import {readGlb, readAccessor, readGeometry, bounds, contactCentres} from './glb-reader.mjs';`, add:

```js
import {encodePng, renderTriangles, interfaceViews} from './render.mjs';
import {imageInfo} from './image-info.mjs';
```

Insert before the line `console.log(passed + ' geometry, export, reader and renderer tests passed; all geometry is synthetic.');`:

```js
// Decode the 8-bit RGB, filter-0 PNGs that encodePng writes.
function decodePng(png) {
  const {width, height} = imageInfo(png);
  const idat = [];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset);
    if (png.toString('latin1', offset + 4, offset + 8) === 'IDAT') idat.push(png.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const pixel = (x, y) => {
    const at = y * (width * 3 + 1) + 1 + x * 3;
    return [raw[at], raw[at + 1], raw[at + 2]];
  };
  return {width, height, pixel};
}
const square = (z, size, color) => [
  {vertices: [[-size, -size, z], [size, -size, z], [size, size, z]], color},
  {vertices: [[-size, -size, z], [size, size, z], [-size, size, z]], color}
];
const front = {projection: 'orthographic', position: [0, 0, 10], target: [0, 0, 0], up: [0, 1, 0], orthographicScale: 2};

await test('PNG output is a real image of the viewport size with the given pixels', async () => {
  const rgb = Buffer.alloc(3 * 2 * 3);
  rgb[0] = 255;
  rgb[17] = 200;
  const png = encodePng(3, 2, rgb);
  assert.deepEqual(imageInfo(png), {format: 'png', width: 3, height: 2});
  const image = decodePng(png);
  assert.deepEqual(image.pixel(0, 0), [255, 0, 0]);
  assert.deepEqual(image.pixel(2, 1), [0, 0, 200]);
});

await test('The z-buffer keeps the nearest surface whatever the draw order', async () => {
  const red = [1, 0, 0], blue = [0, 0, 1];
  for (const camera of [front, {projection: 'perspective', position: [0, 0, 10], target: [0, 0, 0], up: [0, 1, 0], fov: 30}]) {
    for (const triangles of [[...square(1, 1, red), ...square(0, 1.5, blue)], [...square(0, 1.5, blue), ...square(1, 1, red)]]) {
      const image = renderTriangles({triangles, camera, viewport: [64, 64]});
      const [r, g, b] = decodePng(image.png).pixel(32, 32);
      assert.ok(r > 0 && g === 0 && b === 0, camera.projection + ' centre should be red, got ' + [r, g, b]);
    }
  }
});

await test('Renders are deterministic, sized to the viewport, and perspective shrinks distant objects', async () => {
  const triangles = square(0, 1, [0.2, 0.8, 0.2]);
  const first = renderTriangles({triangles, camera: front, viewport: [80, 40]});
  assert.deepEqual(renderTriangles({triangles, camera: front, viewport: [80, 40]}).png, first.png);
  assert.deepEqual(imageInfo(first.png), {format: 'png', width: 80, height: 40});
  const near = renderTriangles({triangles, camera: {projection: 'perspective', position: [0, 0, 5], target: [0, 0, 0], up: [0, 1, 0], fov: 40}, viewport: [64, 64]});
  const far = renderTriangles({triangles, camera: {projection: 'perspective', position: [0, 0, 10], target: [0, 0, 0], up: [0, 1, 0], fov: 40}, viewport: [64, 64]});
  assert.ok(far.foreground.pixels < near.foreground.pixels / 3);
  assert.throws(() => renderTriangles({triangles, camera: {...front, up: [0, 0, 1]}, viewport: [8, 8]}), /parallel/);
  assert.throws(() => renderTriangles({triangles, camera: front, viewport: [0, 8]}), /positive integers/);
  assert.equal(renderTriangles({triangles: [], camera: front, viewport: [8, 8]}).foreground, null);
});

await test('Interface views render the mating face, an oblique view and a colourless geometry view', async () => {
  const geometry = readGeometry(await exportGlb(syntheticHeader()));
  const triangles = geometry.subtree(geometry.byName.get('interface:J1')).flatMap(n => geometry.triangles(n));
  const views = interfaceViews({triangles, normal: [0, 1, 0], viewport: [128, 96]});
  assert.deepEqual(views.map(v => v.mode), ['mating_face', 'oblique', 'geometry_only']);
  for (const view of views) {
    assert.deepEqual(imageInfo(view.png), {format: 'png', width: 128, height: 96});
    assert.deepEqual(view.viewport, [128, 96]);
    assert.ok(view.interfacePixels >= 40, view.mode + ' interface spans only ' + view.interfacePixels + ' pixels');
  }
  const recoloured = interfaceViews({triangles: triangles.map(t => ({...t, color: [1, 0, 0]})), normal: [0, 1, 0], viewport: [128, 96]});
  assert.notDeepEqual(recoloured[0].png, views[0].png);
  assert.deepEqual(recoloured[2].png, views[2].png);
  assert.throws(() => interfaceViews({triangles: [], normal: [0, 1, 0]}), /Nothing to render/);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node skills/pc-part-reconstruction/scripts/check-geometry.mjs`
Expected: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/scripts/render.mjs' imported from …/check-geometry.mjs`, no `PASS` lines, and exit code 1.

- [ ] **Step 3: Implement `render.mjs`**

Create `skills/pc-part-reconstruction/scripts/render.mjs`:

```js
// Deterministic software renderer for review and golden images: orthographic or perspective camera,
// z-buffered triangles, flat Lambert shading from the material base colour, PNG output.
// Bytes are identical for identical input on the same Node build (PNG compression uses node:zlib).
import {deflateSync} from 'node:zlib';

const crcTable = Array.from({length: 256}, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

// 8-bit RGB PNG from a width*height*3 pixel buffer.
export function encodePng(width, height, rgb) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) rgb.copy(raw, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = v => {
  const length = Math.hypot(v[0], v[1], v[2]);
  return length ? [v[0] / length, v[1] / length, v[2] / length] : [0, 0, 0];
};

// camera: {projection: 'orthographic'|'perspective', position, target, up, orthographicScale (half height) | fov (degrees)}
// triangles: [{vertices: [[x,y,z] x3], color: [r,g,b] in 0..1}]
// Returns {png, width, height, foreground: {pixels, minX, minY, maxX, maxY} | null}.
export function renderTriangles({triangles, camera, viewport, background = [1, 1, 1], uniformColor = null}) {
  const [width, height] = viewport;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw Error('Viewport must be two positive integers');
  const forward = normalize(sub(camera.target, camera.position));
  const right = normalize(cross(forward, camera.up));
  const up = cross(right, forward);
  if (!dot(right, right)) throw Error('Camera up must not be parallel to the view direction');
  const aspect = width / height;
  const perspective = camera.projection === 'perspective';
  const tanHalf = perspective ? Math.tan((camera.fov * Math.PI) / 360) : 0;
  const light = normalize([-forward[0] + 0.5 * up[0] + 0.3 * right[0], -forward[1] + 0.5 * up[1] + 0.3 * right[1], -forward[2] + 0.5 * up[2] + 0.3 * right[2]]);
  const depth = new Float64Array(width * height).fill(-Infinity);
  const rgb = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    rgb[i * 3] = Math.round(background[0] * 255);
    rgb[i * 3 + 1] = Math.round(background[1] * 255);
    rgb[i * 3 + 2] = Math.round(background[2] * 255);
  }
  const project = v => {
    const relative = sub(v, camera.position);
    const x = dot(relative, right), y = dot(relative, up), z = dot(relative, forward);
    if (perspective) {
      if (z <= 1e-6) return null;
      return {x: ((x / (z * tanHalf * aspect)) * 0.5 + 0.5) * width, y: (0.5 - (y / (z * tanHalf)) * 0.5) * height, key: 1 / z};
    }
    return {x: ((x / (camera.orthographicScale * aspect)) * 0.5 + 0.5) * width, y: (0.5 - (y / camera.orthographicScale) * 0.5) * height, key: -z};
  };
  for (const triangle of triangles) {
    const [a, b, c] = triangle.vertices.map(project);
    if (!a || !b || !c) continue;
    const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(area) < 1e-12) continue;
    let normal = normalize(cross(sub(triangle.vertices[1], triangle.vertices[0]), sub(triangle.vertices[2], triangle.vertices[0])));
    if (dot(normal, forward) > 0) normal = normal.map(n => -n);
    const shade = 0.3 + 0.7 * Math.max(0, dot(normal, light));
    const base = uniformColor ?? triangle.color;
    const color = base.map(v => Math.round(Math.min(1, Math.max(0, v * shade)) * 255));
    const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))), maxX = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))), maxY = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((b.x - px) * (c.y - py) - (b.y - py) * (c.x - px)) / area;
        const w1 = ((c.x - px) * (a.y - py) - (c.y - py) * (a.x - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const key = w0 * a.key + w1 * b.key + w2 * c.key;
        const index = y * width + x;
        if (key <= depth[index]) continue;
        depth[index] = key;
        rgb[index * 3] = color[0];
        rgb[index * 3 + 1] = color[1];
        rgb[index * 3 + 2] = color[2];
      }
    }
  }
  let pixels = 0, fMinX = width, fMinY = height, fMaxX = -1, fMaxY = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (depth[y * width + x] === -Infinity) continue;
    pixels++;
    fMinX = Math.min(fMinX, x); fMaxX = Math.max(fMaxX, x);
    fMinY = Math.min(fMinY, y); fMaxY = Math.max(fMaxY, y);
  }
  const foreground = pixels ? {pixels, minX: fMinX, minY: fMinY, maxX: fMaxX, maxY: fMaxY} : null;
  return {png: encodePng(width, height, rgb), width, height, foreground};
}

// Three inspection cameras around a set of triangles, given the outward mating normal.
// mating_face looks straight down the normal; oblique is a perspective three-quarter view;
// geometry_only is an orthographic side view rendered in one neutral colour, so shape is judged without colour cues.
export function interfaceViews({triangles, normal, viewport = [256, 256]}) {
  if (!triangles.length) throw Error('Nothing to render');
  const points = triangles.flatMap(t => t.vertices);
  // Loops, not Math.min(...points): dense connectors exceed the engine's argument limit.
  const min = [0, 1, 2].map(a => points.reduce((m, p) => Math.min(m, p[a]), Infinity));
  const max = [0, 1, 2].map(a => points.reduce((m, p) => Math.max(m, p[a]), -Infinity));
  const center = [0, 1, 2].map(a => (min[a] + max[a]) / 2);
  const radius = Math.max(1e-9, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2);
  const n = normalize(normal);
  const inPlaneUp = Math.abs(n[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0];
  const side = normalize(cross(inPlaneUp, n));
  const fit = (direction, cameraUp) => {
    const f = normalize(direction.map(v => -v)), r = normalize(cross(f, cameraUp)), u = cross(r, f);
    const halfWidth = points.reduce((m, p) => Math.max(m, Math.abs(dot(sub(p, center), r))), 0);
    const halfHeight = points.reduce((m, p) => Math.max(m, Math.abs(dot(sub(p, center), u))), 0);
    return Math.max(halfHeight, halfWidth / (viewport[0] / viewport[1])) * 1.15;
  };
  const at = (direction, distance) => center.map((c, a) => c + normalize(direction)[a] * distance);
  const oblique = normalize([0, 1, 2].map(a => 0.7 * n[a] + 0.6 * side[a] - 0.6 * inPlaneUp[a]));
  const cameras = {
    mating_face: {projection: 'orthographic', position: at(n, radius * 4), target: center, up: inPlaneUp, orthographicScale: fit(n, inPlaneUp)},
    oblique: {projection: 'perspective', position: at(oblique, (radius * 1.25) / Math.tan((30 * Math.PI) / 360)), target: center, up: n, fov: 30},
    geometry_only: {projection: 'orthographic', position: at(side, radius * 4), target: center, up: n, orthographicScale: fit(side, n)}
  };
  return Object.entries(cameras).map(([mode, camera]) => {
    const image = renderTriangles({triangles, camera, viewport, uniformColor: mode === 'geometry_only' ? [0.7, 0.7, 0.72] : null});
    const f = image.foreground;
    return {mode, camera, viewport, png: image.png, interfacePixels: f ? Math.min(f.maxX - f.minX + 1, f.maxY - f.minY + 1) : 0};
  });
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node skills/pc-part-reconstruction/scripts/check-geometry.mjs`
Expected: 14 `PASS` lines, then `14 geometry, export, reader and renderer tests passed; all geometry is synthetic.`, with exit code 0.

As implemented, follow-up commit `6834ecc` made `interfaceViews` compute its bounds with `reduce` (the code above already includes this) and added a dense-geometry test. From then on, `check-geometry.mjs` has 15 tests.

- [ ] **Step 5: Look at one render**

Run:
```bash
node --input-type=module -e '
import {writeFile} from "node:fs/promises";
import {box, material, mesh, group} from "./library/kernel/geometry.mjs";
import {exportGlb} from "./generators/shared/glb-export.mjs";
import {readGeometry} from "./skills/pc-part-reconstruction/scripts/glb-reader.mjs";
import {interfaceViews} from "./skills/pc-part-reconstruction/scripts/render.mjs";
const gold = material("g", [0.8, 0.6, 0.2], 1, 0.3), black = material("b", [0.05, 0.05, 0.06]);
const pins = [];
for (let c = 0; c < 5; c++) for (let r = 0; r < 2; r++) pins.push(mesh("p", box([0.64, 6, 0.64], [c * 2.54, 3, r * 2.54]), gold));
const g = readGeometry(await exportGlb(group("x", [mesh("h", box([12.7, 2.5, 5.08], [5.08, 1.25, 1.27]), black), ...pins])));
const views = interfaceViews({triangles: g.nodes.flatMap(n => g.triangles(n)), normal: [0, 1, 0]});
for (const v of views) await writeFile("/tmp/synthetic-" + v.mode + ".png", v.png);
console.log(views.map(v => v.mode + ":" + v.interfacePixels).join(" "));'
```
Expected: `mating_face:90 oblique:165 geometry_only:188`.
- `/tmp/synthetic-mating_face.png` shows a black rectangle with 2 rows of 5 gold squares.
- `/tmp/synthetic-oblique.png` shows the housing in three-quarter view, with the pins standing up.

This is a SYNTHETIC 2×5 shape for the eye check only.

- [ ] **Step 6: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs
```
Expected: 58, 27, 23, 26, 6 and 14 passed. Exit code 0.

- [ ] **Step 7: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/render.mjs skills/pc-part-reconstruction/scripts/check-geometry.mjs
git commit -m "feat: add a deterministic software renderer for golden and review images"
```

---

### Task 5: Quality tiers and contact-grid measurement

Tier rules (spec section 3) are a pure function of which checks passed. The contact-grid and outline measurements compare measured contact centres with a component's `expected()` grid. Both modules are independent of three.js and of the file system.

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/tiers.mjs`
- Create: `skills/pc-part-reconstruction/scripts/measured-checks.mjs` (Task 10 extends it)
- Test: `skills/pc-part-reconstruction/scripts/check-tiers.mjs` (new)

**Interfaces:**
- Consumes: `IDENTITY`, `distance`, `transformPoint`, `fromTRS` and `quatFromAxisAngle` from `transform.mjs` (Task 3).
- Produces, in `tiers.mjs`:
  - `export const TIERS = ['T0', 'T1', 'T2', 'T3']`
  - `export const RELEASE_FLOOR = {appearance: 'T0', interfaces: 'T1'}`
  - `export const tierIndex = (tier) => number` (−1 when not a tier), `export const tierName = (index) => string | null`, `export const isTier = (value) => boolean`
  - `export function requiredTiersIssues(requiredTiers): string[]`: accepts `undefined`, or `{appearance?, interfaces?}`, each a tier at or above the floor.
  - `export const effectiveRequiredTiers = (requiredTiers) => ({appearance, interfaces})`: the floor merged with the given values.
  - `export const FEATURE_TIERS: Record<feature, tier>`: the spec section 3 finding-feature table.
  - `export const REQUIRED_CHECKS = {T0, T1, T1mount, T2, T2mount, T3}`: check-name lists. The check names, used again in Task 12, are:
    - `annotation` and `appearance`
    - `socket.housingProfile`, `socket.matingFace`, `socket.orientation`, `socket.contactShape`, `socket.contactLayout`, `socket.polarization`
    - `review.type`, `review.position`, `review.orientation`, `review.contactGender`, `review.pinCount`, `review.pinLayout`, `review.keying`
    - `measured.contacts`, `measured.frames`, `measured.rebuild`
    - `exact.dimensions`, `exact.envelope`, `exact.keepOut`
  - `export function instanceTier(shapeTier, placementTier): string | null`: the lower of the two.
  - `export function interfaceTier({matingRole, pinoutRequired, shapeTier, placementTier, contract, passed: Set<string>, findings: [{id, feature}]}): {tier: string | null, missing: {T0: string[], T1: string[], T2: string[], T3: string[]}, cappedBy: string[]}`
    - `contract` is the interface's `asset.json` entry.
    - `cappedBy` lists only the findings that actually lowered the tier.
  - `export function partTiers({appearancePassed: boolean, interfaces: Record<id, tier | null>, requiredTiers}): {tiers: {appearance, interfaces}, belowFloor: string[], tierGap: object}`
- Produces, in `measured-checks.mjs`:
  - `export const DEFAULT_TOLERANCE_MM = 0.01`
  - `export function gridIndex(expected, position): {row, col}`: supports `row_major`, `column_major` and `zigzag`. It throws `Unknown numbering <x>`.
  - `export function gridCell(expected, position): [x, y, z]`: the cell centre in the component frame. Columns run along +X and rows along +Z, from `pin1Mm`.
  - `export function measureContactGrid({centres: [{position, center: [x, y, z] mm}], expected, toleranceMm, expectedToFrame = IDENTITY}): {status: 'pass' | 'fail', issues, count, pitchMm: {row, col}}`. `expectedToFrame` maps component-frame cells into the frame the centres are measured in.
  - `export function measureOutline({points: [x, y, z][] mm, expected, toleranceMm}): {status, issues}`. It uses loops, never a `Math.min(...points)` spread.
- `expected(params)`, as returned by every component's `mating.mjs`, is `{positions: [{position, mm: [x, y, z]}], populated, rows, cols, missing: number[], numbering, pitchMm: {row, col}, pin1Mm: [x, y, z] | null, outlineMm: {min, max}}`.

- [ ] **Step 1: Write the failing test file**

Create `skills/pc-part-reconstruction/scripts/check-tiers.mjs`:

```js
// Tier rule and measured-check tests. Every contract, grid and finding here is synthetic.
import assert from 'node:assert/strict';
import {TIERS, RELEASE_FLOOR, REQUIRED_CHECKS, instanceTier, interfaceTier, partTiers, requiredTiersIssues, effectiveRequiredTiers} from './tiers.mjs';
import {gridIndex, gridCell, measureContactGrid, measureOutline} from './measured-checks.mjs';
import {fromTRS, quatFromAxisAngle, transformPoint} from './transform.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const field = value => ({value, status: 'verified', sourceIds: ['synthetic-manual']});
const contract = (overrides = {}) => ({
  identityStatus: 'verified',
  contacts: {gender: field('male_pin'), positions: field(4), populated: field(4), layout: {rows: 1, columns: 4, status: 'verified', sourceIds: ['synthetic-manual']}, pin1: {status: 'verified', sourceIds: ['synthetic-manual']}, pinout: {status: 'verified', sourceIds: ['synthetic-manual']}},
  polarization: {code: 'synthetic-ramp', status: 'verified', sourceIds: ['synthetic-manual']},
  frame: {status: 'nominal', sourceIds: ['lib:synthetic-header-drawing']},
  ...overrides
});
const allChecks = (...groups) => new Set(groups.flatMap(g => REQUIRED_CHECKS[g]));
const header = (overrides = {}) => ({matingRole: 'board_header', pinoutRequired: true, shapeTier: 'T2', placementTier: 'T2', contract: contract(), passed: allChecks('T0', 'T1', 'T2'), findings: [], ...overrides});

await test('Instance tier is the lower of shape and placement tiers', async () => {
  assert.deepEqual(TIERS, ['T0', 'T1', 'T2', 'T3']);
  assert.deepEqual(RELEASE_FLOOR, {appearance: 'T0', interfaces: 'T1'});
  assert.equal(instanceTier('T2', 'T0'), 'T0');
  assert.equal(instanceTier('T3', 'T2'), 'T2');
  assert.equal(instanceTier('T2', undefined), null);
});

await test('A header with every T0-T2 check and T2 evidence reaches T2, and T3 needs exact-part checks', async () => {
  const t2 = interfaceTier(header());
  assert.equal(t2.tier, 'T2');
  assert.deepEqual(t2.missing.T3, ['instance tier T2 is below T3', 'exact.dimensions not passed', 'exact.envelope not passed', 'exact.keepOut not passed']);
  assert.equal(interfaceTier(header({shapeTier: 'T3', placementTier: 'T3', passed: allChecks('T0', 'T1', 'T2', 'T3')})).tier, 'T3');
});

await test('Each missing check lowers the tier to the last complete one', async () => {
  const noKeying = header({passed: new Set([...allChecks('T0', 'T1', 'T2')].filter(c => c !== 'review.keying'))});
  assert.equal(interfaceTier(noKeying).tier, 'T0');
  assert.deepEqual(interfaceTier(noKeying).missing.T1, ['review.keying not passed']);
  const noOrientation = header({passed: new Set([...allChecks('T0', 'T1', 'T2')].filter(c => c !== 'review.orientation'))});
  assert.equal(interfaceTier(noOrientation).tier, null);
  const noRebuild = header({passed: new Set([...allChecks('T0', 'T1', 'T2')].filter(c => c !== 'measured.rebuild'))});
  assert.equal(interfaceTier(noRebuild).tier, 'T1');
});

await test('pinout must be verified for T1 only when the component declares pinoutRequired', async () => {
  const unwired = contract();
  unwired.contacts.pinout = {status: 'unknown', sourceIds: []};
  assert.equal(interfaceTier(header({contract: unwired})).tier, 'T0');
  assert.ok(interfaceTier(header({contract: unwired})).missing.T1.includes('contract.pinout not verified with sources'));
  assert.equal(interfaceTier(header({contract: unwired, pinoutRequired: false})).tier, 'T2');
  const unsourced = contract();
  unsourced.contacts.gender = {value: 'male_pin', status: 'verified', sourceIds: []};
  assert.equal(interfaceTier(header({contract: unsourced})).tier, 'T0');
});

await test('A contactless mount reaches T1 on identity and position, and T2 without contact checks', async () => {
  const mount = {matingRole: 'mount', pinoutRequired: false, shapeTier: 'T2', placementTier: 'T2', contract: {identityStatus: 'verified', frame: {status: 'nominal'}}, findings: []};
  assert.equal(interfaceTier({...mount, passed: allChecks('T0', 'T2mount')}).tier, 'T2');
  assert.equal(interfaceTier({...mount, passed: allChecks('T0')}).tier, 'T1');
  assert.equal(interfaceTier({...mount, passed: allChecks('T0'), contract: {identityStatus: 'estimated', frame: {status: 'nominal'}}}).tier, 'T0');
  assert.equal(interfaceTier({...mount, passed: allChecks('T0'), contract: {identityStatus: 'verified', frame: {status: 'unknown'}}}).tier, 'T0');
});

await test('T2 needs a nominal or verified frame and T2 placement evidence', async () => {
  assert.equal(interfaceTier(header({contract: contract({frame: {status: 'estimated', sourceIds: []}})})).tier, 'T1');
  assert.equal(interfaceTier(header({contract: contract({frame: {status: 'verified', sourceIds: ['s']}})})).tier, 'T2');
  const photoPlaced = interfaceTier(header({placementTier: 'T0'}));
  assert.equal(photoPlaced.tier, 'T1');
  assert.match(photoPlaced.missing.T2[0], /instance tier T0 is below T2/);
});

await test('Open findings cap their interface below the feature tier', async () => {
  assert.equal(interfaceTier(header({findings: [{id: 'f-type', feature: 'type'}]})).tier, null);
  assert.equal(interfaceTier(header({findings: [{id: 'f-pins', feature: 'pinCount'}]})).tier, 'T0');
  const dims = interfaceTier(header({findings: [{id: 'f-dims', feature: 'dimensions'}, {id: 'f-clear', feature: 'clearance'}]}));
  assert.equal(dims.tier, 'T1');
  assert.deepEqual(dims.cappedBy, ['f-dims']);
  assert.equal(interfaceTier(header({findings: [{id: 'f-unknown', feature: 'not-a-feature'}]})).tier, null);
});

await test('Part tiers report the release floor and the gap to requiredTiers', async () => {
  const ok = partTiers({appearancePassed: true, interfaces: {J1: 'T2', MH1: 'T1'}, requiredTiers: {appearance: 'T0', interfaces: 'T2'}});
  assert.deepEqual(ok.tiers, {appearance: 'T0', interfaces: {J1: 'T2', MH1: 'T1'}});
  assert.deepEqual(ok.belowFloor, []);
  assert.deepEqual(ok.tierGap, {interfaces: {MH1: {required: 'T2', achieved: 'T1'}}});
  const low = partTiers({appearancePassed: false, interfaces: {J1: 'T0'}, requiredTiers: effectiveRequiredTiers()});
  assert.deepEqual(low.belowFloor, ['appearance below T0', 'J1 is T0, below the release floor T1']);
  assert.deepEqual(low.tierGap, {appearance: {required: 'T0', achieved: null}, interfaces: {J1: {required: 'T1', achieved: 'T0'}}});
});

await test('requiredTiers accepts only appearance and interfaces at or above the floor', async () => {
  assert.deepEqual(requiredTiersIssues(undefined), []);
  assert.deepEqual(requiredTiersIssues({appearance: 'T0', interfaces: 'T3'}), []);
  assert.deepEqual(requiredTiersIssues({interfaces: 'T0'}), ['requiredTiers.interfaces must be a tier from T1 to T3']);
  assert.deepEqual(requiredTiersIssues({J1: 'T2'}), ['requiredTiers.J1 is not supported; use appearance and interfaces']);
  assert.deepEqual(requiredTiersIssues('T2'), ['requiredTiers must be an object {appearance, interfaces}']);
  assert.deepEqual(effectiveRequiredTiers({interfaces: 'T2'}), {appearance: 'T0', interfaces: 'T2'});
});

// A SYNTHETIC 2x5 column-major grid on an invented 2.54 mm pitch.
const grid = {
  positions: Array.from({length: 10}, (_, i) => ({position: i + 1})), populated: 10, rows: 2, cols: 5, missing: [],
  numbering: 'column_major', pitchMm: {row: 2.54, col: 2.54}, pin1Mm: [0, 3, 0], outlineMm: {min: [-1.27, 0, -1.27], max: [11.43, 6, 3.81]}
};
const centresOf = expected => expected.positions.map(p => ({position: p.position, center: gridCell(expected, p.position)}));

await test('Grid numbering maps positions to rows and columns', async () => {
  assert.deepEqual(gridIndex(grid, 2), {row: 1, col: 0});
  assert.deepEqual(gridIndex(grid, 3), {row: 0, col: 1});
  assert.deepEqual(gridIndex({...grid, numbering: 'row_major'}, 7), {row: 1, col: 1});
  assert.deepEqual(gridIndex({...grid, numbering: 'zigzag'}, 7), {row: 1, col: 3});
  assert.deepEqual(gridCell(grid, 4), [2.54, 3, 2.54]);
  assert.throws(() => gridIndex({...grid, numbering: 'spiral'}, 1), /Unknown numbering/);
});

await test('A correct contact grid passes and reports the measured pitch', async () => {
  const result = measureContactGrid({centres: centresOf(grid), expected: grid, toleranceMm: 0.01});
  assert.equal(result.status, 'pass', result.issues.join('; '));
  assert.equal(result.count, 10);
  assert.ok(Math.abs(result.pitchMm.row - 2.54) < 1e-9 && Math.abs(result.pitchMm.col - 2.54) < 1e-9);
});

await test('Moved, swapped, duplicate, missing and extra contacts all fail', async () => {
  const check = centres => measureContactGrid({centres, expected: grid, toleranceMm: 0.01});
  const moved = centresOf(grid);
  moved[4].center = [moved[4].center[0] + 0.05, moved[4].center[1], moved[4].center[2]];
  assert.match(check(moved).issues.join('; '), /Contact 5 is 0\.0500 mm from its grid cell/);
  const swapped = centresOf(grid);
  [swapped[0].position, swapped[1].position] = [2, 1];
  assert.match(check(swapped).issues.join('; '), /Pin 1 is not at its expected location/);
  const duplicate = centresOf(grid);
  duplicate[1].position = 1;
  assert.match(check(duplicate).issues.join('; '), /Duplicate contact position 1/);
  assert.match(check(centresOf(grid).slice(1)).issues.join('; '), /Measured 9 contacts, expected 10.*No contact for populated position 1/);
  const stacked = centresOf(grid);
  stacked.push({position: 11, center: stacked[0].center});
  assert.match(check(stacked).issues.join('; '), /Contact position 11 is not a populated position/);
  const scaled = centresOf(grid).map(c => ({...c, center: c.center.map(v => v * 1.01)}));
  assert.match(check(scaled).issues.join('; '), /Measured col pitch 2\.5654 mm, expected 2\.54 mm/);
});

await test('Contacts measured in another frame pass only with the right frame transform', async () => {
  const toFrame = fromTRS([100, 1.6, 50], quatFromAxisAngle([0, 1, 0], 90));
  const centres = centresOf(grid).map(c => ({...c, center: transformPoint(toFrame, c.center)}));
  assert.equal(measureContactGrid({centres, expected: grid, toleranceMm: 0.01, expectedToFrame: toFrame}).status, 'pass');
  assert.equal(measureContactGrid({centres, expected: grid, toleranceMm: 0.01}).status, 'fail');
});

await test('Outline bounds are compared with the declared outline', async () => {
  const points = [[-1.27, 0, -1.27], [11.43, 6, 3.81]];
  assert.equal(measureOutline({points, expected: grid, toleranceMm: 0.01}).status, 'pass');
  const result = measureOutline({points: [[-1.27, 0, -1.27], [11.43, 7, 3.81]], expected: grid, toleranceMm: 0.01});
  assert.deepEqual(result.issues, ['Outline axis y is 0.0000..7.0000 mm, expected 0..6 mm']);
  assert.deepEqual(measureOutline({points: [], expected: grid, toleranceMm: 0.01}).issues, ['No vertices to measure']);
  // SYNTHETIC: 200,000 points, more than a spread call can pass as arguments.
  const dense = Array.from({length: 200000}, (_, i) => [-1.27 + (i % 2) * 12.7, (i % 3) * 3, -1.27 + (i % 2) * 5.08]);
  assert.equal(measureOutline({points: dense, expected: grid, toleranceMm: 0.01}).status, 'pass');
});

console.log(passed + ' tier and measured-check tests passed; all fixtures are synthetic.');
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node skills/pc-part-reconstruction/scripts/check-tiers.mjs`
Expected: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/scripts/tiers.mjs' imported from …/check-tiers.mjs`, no `PASS` lines, and exit code 1.

- [ ] **Step 3: Implement `tiers.mjs`**

Create `skills/pc-part-reconstruction/scripts/tiers.mjs`:

```js
// Quality tiers (design spec section 3). Pure functions: the caller supplies which checks passed.
export const TIERS = ['T0', 'T1', 'T2', 'T3'];
export const RELEASE_FLOOR = {appearance: 'T0', interfaces: 'T1'};

// Tier index: -1 means no tier achieved.
export const tierIndex = tier => TIERS.indexOf(tier);
export const tierName = index => (index >= 0 ? TIERS[index] : null);
export const isTier = value => TIERS.includes(value);

// workflow.json requiredTiers: {appearance, interfaces}, each a tier at or above the release floor.
export function requiredTiersIssues(requiredTiers) {
  if (requiredTiers === undefined) return [];
  if (!requiredTiers || typeof requiredTiers !== 'object' || Array.isArray(requiredTiers)) return ['requiredTiers must be an object {appearance, interfaces}'];
  const issues = [];
  for (const key of Object.keys(requiredTiers)) if (!(key in RELEASE_FLOOR)) issues.push('requiredTiers.' + key + ' is not supported; use appearance and interfaces');
  for (const [key, floor] of Object.entries(RELEASE_FLOOR)) {
    const value = requiredTiers[key] ?? floor;
    if (!isTier(value) || tierIndex(value) < tierIndex(floor)) issues.push('requiredTiers.' + key + ' must be a tier from ' + floor + ' to T3');
  }
  return issues;
}

export const effectiveRequiredTiers = requiredTiers => ({...RELEASE_FLOOR, ...(requiredTiers ?? {})});

// A finding on a feature caps its interface below that feature's tier.
export const FEATURE_TIERS = {
  type: 'T0', position: 'T0', orientation: 'T0', opening: 'T0',
  contactGender: 'T1', pinCount: 'T1', pinLayout: 'T1', keying: 'T1', pinout: 'T1', electrical: 'T1',
  dimensions: 'T2', retention: 'T2',
  clearance: 'T3'
};

// Checks each tier needs, by name. The caller reports passed check names in a Set.
export const REQUIRED_CHECKS = {
  T0: ['annotation', 'appearance', 'socket.housingProfile', 'socket.matingFace', 'socket.orientation', 'review.type', 'review.position', 'review.orientation'],
  T1: ['review.contactGender', 'review.pinCount', 'review.pinLayout', 'review.keying', 'socket.contactShape', 'socket.contactLayout', 'socket.polarization'],
  T1mount: [],
  T2: ['measured.contacts', 'measured.frames', 'measured.rebuild'],
  T2mount: ['measured.frames', 'measured.rebuild'],
  T3: ['exact.dimensions', 'exact.envelope', 'exact.keepOut']
};

// The lower of the component's shape tier and the placement evidence tier.
export function instanceTier(shapeTier, placementTier) {
  return tierName(Math.min(tierIndex(shapeTier), tierIndex(placementTier)));
}

const verified = field => field?.status === 'verified' && Array.isArray(field.sourceIds) && field.sourceIds.length > 0;

// Contract fields T1 needs verified with sources. pinout only when the component declares pinoutRequired.
function contractGaps(contract, pinoutRequired) {
  const c = contract?.contacts ?? {};
  const fields = {gender: c.gender, positions: c.positions, populated: c.populated, layout: c.layout, pin1: c.pin1, polarization: contract?.polarization};
  if (pinoutRequired) fields.pinout = c.pinout;
  return Object.entries(fields).filter(([, field]) => !verified(field)).map(([name]) => 'contract.' + name + ' not verified with sources');
}

// input: {matingRole, pinoutRequired, shapeTier, placementTier, contract (asset.json interface), passed: Set<string>, findings: [{id, feature}]}
// Returns {tier, missing: {T0: [...], T1: [...], T2: [...], T3: [...]}, cappedBy: [finding ids]}.
export function interfaceTier(input) {
  const mount = input.matingRole === 'mount';
  const passed = input.passed ?? new Set();
  const lacking = names => names.filter(name => !passed.has(name)).map(name => name + ' not passed');
  const placementGeometry = instanceTier(input.shapeTier, input.placementTier);
  const frameStatus = input.contract?.frame?.status;
  const missing = {T0: lacking(REQUIRED_CHECKS.T0), T1: [], T2: [], T3: []};
  if (mount) {
    // Contactless mounts: T1 is identity plus position.
    if (input.contract?.identityStatus !== 'verified') missing.T1.push('identity not verified');
    if (!frameStatus || frameStatus === 'unknown') missing.T1.push('position unknown');
  } else {
    missing.T1.push(...lacking(REQUIRED_CHECKS.T1), ...contractGaps(input.contract, input.pinoutRequired));
  }
  if (tierIndex(placementGeometry) < 2) missing.T2.push('instance tier ' + (placementGeometry ?? 'none') + ' is below T2 (shape ' + input.shapeTier + ', placement ' + input.placementTier + ')');
  if (!['nominal', 'verified'].includes(frameStatus)) missing.T2.push('frame is ' + (frameStatus ?? 'missing') + ', not nominal or verified');
  missing.T2.push(...lacking(mount ? REQUIRED_CHECKS.T2mount : REQUIRED_CHECKS.T2));
  if (tierIndex(placementGeometry) < 3) missing.T3.push('instance tier ' + (placementGeometry ?? 'none') + ' is below T3');
  missing.T3.push(...lacking(REQUIRED_CHECKS.T3));
  let uncapped = -1;
  for (const tier of TIERS) {
    if (missing[tier].length) break;
    uncapped = tierIndex(tier);
  }
  const caps = (input.findings ?? []).map(f => ({id: f.id, cap: tierIndex(FEATURE_TIERS[f.feature] ?? 'T0') - 1}));
  const achieved = Math.min(uncapped, ...caps.map(c => c.cap));
  const cappedBy = caps.filter(c => c.cap < uncapped).map(c => c.id);
  return {tier: tierName(achieved), missing, cappedBy};
}

// Part-level summary: achieved tiers, release floor and gap against the job's requiredTiers.
export function partTiers({appearancePassed, interfaces, requiredTiers}) {
  const appearance = appearancePassed ? 'T0' : null;
  const belowFloor = [];
  if (tierIndex(appearance) < tierIndex(RELEASE_FLOOR.appearance)) belowFloor.push('appearance below ' + RELEASE_FLOOR.appearance);
  for (const [id, tier] of Object.entries(interfaces)) if (tierIndex(tier) < tierIndex(RELEASE_FLOOR.interfaces)) belowFloor.push(id + ' is ' + (tier ?? 'below T0') + ', below the release floor ' + RELEASE_FLOOR.interfaces);
  const tierGap = {};
  if (requiredTiers?.appearance && tierIndex(appearance) < tierIndex(requiredTiers.appearance)) tierGap.appearance = {required: requiredTiers.appearance, achieved: appearance};
  for (const [id, tier] of Object.entries(interfaces)) {
    if (requiredTiers?.interfaces && tierIndex(tier) < tierIndex(requiredTiers.interfaces)) {
      tierGap.interfaces ??= {};
      tierGap.interfaces[id] = {required: requiredTiers.interfaces, achieved: tier};
    }
  }
  return {tiers: {appearance, interfaces}, belowFloor, tierGap};
}
```

Run: `node skills/pc-part-reconstruction/scripts/check-tiers.mjs`
Expected: `ERR_MODULE_NOT_FOUND` for `…/scripts/measured-checks.mjs`, and exit code 1.

- [ ] **Step 4: Implement `measured-checks.mjs`**

Create `skills/pc-part-reconstruction/scripts/measured-checks.mjs`:

```js
// Measured checks (design spec section 7): computed from exported GLB bytes and declared inputs, with no reviewer.
import {IDENTITY, distance, transformPoint} from './transform.mjs';

export const DEFAULT_TOLERANCE_MM = 0.01;

// Row and column of a contact position under the declared numbering. Pin 1 is always row 0, column 0.
export function gridIndex(expected, position) {
  const i = position - 1;
  if (expected.numbering === 'row_major') return {row: Math.floor(i / expected.cols), col: i % expected.cols};
  if (expected.numbering === 'column_major') return {row: i % expected.rows, col: Math.floor(i / expected.rows)};
  if (expected.numbering === 'zigzag') {
    const row = Math.floor(i / expected.cols), k = i % expected.cols;
    return {row, col: row % 2 === 0 ? k : expected.cols - 1 - k};
  }
  throw Error('Unknown numbering ' + expected.numbering);
}

// Grid cell centre in the component frame: columns advance along +X, rows along +Z, from pin 1.
export function gridCell(expected, position) {
  const {row, col} = gridIndex(expected, position);
  return [expected.pin1Mm[0] + col * expected.pitchMm.col, expected.pin1Mm[1], expected.pin1Mm[2] + row * expected.pitchMm.row];
}

const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
};

// Pitch measured from centres of grid-adjacent contacts.
function measuredPitch(byPosition, expected) {
  const cells = new Map();
  for (const [position, centre] of byPosition) {
    const {row, col} = gridIndex(expected, position);
    cells.set(row + ',' + col, centre);
  }
  const along = (dr, dc) => {
    const gaps = [];
    for (const [key, centre] of cells) {
      const [row, col] = key.split(',').map(Number);
      const next = cells.get(row + dr + ',' + (col + dc));
      if (next) gaps.push(distance(centre, next));
    }
    return median(gaps);
  };
  return {row: along(1, 0), col: along(0, 1)};
}

// centres: [{position, center: [x,y,z] mm}] in the frame named by expectedToFrame (identity: component frame).
// Checks count, numbering, each contact against its grid cell, pin 1, uniqueness and pitch.
export function measureContactGrid({centres, expected, toleranceMm, expectedToFrame = IDENTITY}) {
  const issues = [];
  const populated = new Set(expected.positions.map(p => p.position));
  if (centres.length !== expected.populated) issues.push('Measured ' + centres.length + ' contacts, expected ' + expected.populated);
  const byPosition = new Map();
  for (const c of centres) {
    if (!Number.isInteger(c.position) || !populated.has(c.position)) {
      issues.push('Contact position ' + c.position + ' is not a populated position');
      continue;
    }
    if (byPosition.has(c.position)) {
      issues.push('Duplicate contact position ' + c.position);
      continue;
    }
    if (!c.center) {
      issues.push('Contact ' + c.position + ' has no vertices');
      continue;
    }
    byPosition.set(c.position, c.center);
    const error = distance(c.center, transformPoint(expectedToFrame, gridCell(expected, c.position)));
    if (error > toleranceMm) issues.push('Contact ' + c.position + ' is ' + error.toFixed(4) + ' mm from its grid cell (tolerance ' + toleranceMm + ' mm)');
  }
  for (const position of populated) if (!byPosition.has(position)) issues.push('No contact for populated position ' + position);
  const placed = [...byPosition.entries()];
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
    if (distance(placed[i][1], placed[j][1]) <= toleranceMm) issues.push('Contacts ' + placed[i][0] + ' and ' + placed[j][0] + ' occupy the same place');
  }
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

// Bounds of the exported vertices against the declared outline.
export function measureOutline({points, expected, toleranceMm}) {
  if (!points.length) return {status: 'fail', issues: ['No vertices to measure']};
  // Loops, not Math.min(...points): dense components exceed the engine's argument limit.
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of points) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], p[axis]);
      max[axis] = Math.max(max[axis], p[axis]);
    }
  }
  const issues = [];
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(min[axis] - expected.outlineMm.min[axis]) > toleranceMm || Math.abs(max[axis] - expected.outlineMm.max[axis]) > toleranceMm) {
      issues.push('Outline axis ' + 'xyz'[axis] + ' is ' + min[axis].toFixed(4) + '..' + max[axis].toFixed(4) + ' mm, expected ' + expected.outlineMm.min[axis] + '..' + expected.outlineMm.max[axis] + ' mm');
    }
  }
  return {status: issues.length ? 'fail' : 'pass', issues};
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `node skills/pc-part-reconstruction/scripts/check-tiers.mjs`
Expected: 14 `PASS` lines, then `14 tier and measured-check tests passed; all fixtures are synthetic.`, with exit code 0.

- [ ] **Step 6: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs && node skills/pc-part-reconstruction/scripts/check-tiers.mjs
```
Expected: 58, 27, 23, 26, 6, 15 and 14 passed. Exit code 0.

- [ ] **Step 7: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/tiers.mjs skills/pc-part-reconstruction/scripts/measured-checks.mjs skills/pc-part-reconstruction/scripts/check-tiers.mjs
git commit -m "feat: add tier rules and contact-grid measurement"
```

---

### Task 6: Component schema, loading, resolution and golden tests

A component version is a directory `library/components/<id>/<version>/` holding `component.json` and `mating.mjs`. This task validates both, loads the module, decides whether a version may ship, and runs golden tests: for every golden parameter combination it builds, exports, reads the GLB back, measures it against `expected()`, and builds again to prove the bytes are identical. All fixtures are SYNTHETIC components created in temporary library roots.

**Files:**
- Modify: `skills/pc-part-reconstruction/scripts/asset-contract.mjs` (lines 7–8)
- Create: `skills/pc-part-reconstruction/scripts/library.mjs` (Task 7 extends it)
- Create: `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs` (Tasks 7 and 9 extend it)
- Test: `skills/pc-part-reconstruction/scripts/check-library.mjs`

**Interfaces:**
- Consumes:
  - `hash` and `json` from `job-files.mjs`.
  - `openStore` (Task 1), and `repoRoot` (Task 1, used by the fixture).
  - `exportGlb` and `THREE` from `generators/shared/glb-export.mjs` (Task 2).
  - `readGeometry` and `contactCentres` (Task 3).
  - `TIERS`, `isTier` and `tierIndex` (Task 5).
  - `DEFAULT_TOLERANCE_MM`, `gridCell`, `measureContactGrid` and `measureOutline` (Task 5).
- Produces, in `asset-contract.mjs`: `export const genders` and `export const roles` (the existing Sets, now exported).
- The `component.json` format:
  - `{id, version, status: 'draft' | 'candidate' | 'released' | 'deprecated', family, matingRole, gender, pinoutRequired: boolean, shapeTier: 'T0'..'T3'}`
  - `params?: {name: {enum: [...]} | {type: 'integer', min, max}}`
  - `golden?: {params: [{...}]}`
  - `contacts?: {pinout: [{pos, function, direction: 'input' | 'output' | 'reference' | 'bidirectional'}]}`
  - `keying: string | null`
  - `dimensions?: {name: {value, toleranceMm, tier, source: 'lib:<id>'}}`
  - `frame: {origin, insertionAxis}`, `supplierParts: [{part, source}]`, `mates: []`
  - Every `source` or `sources` entry is a `lib:<id>` reference.
- The `mating.mjs` contract:
  - It may import only `../../../kernel/*.mjs`.
  - `export function build(params)` returns `{object3d: THREE.Object3D (mm), contacts: number[], frame: {positionMm: [x, y, z], quaternion: [x, y, z, w]}, keepOut: [{minMm, maxMm}]}`. Contact meshes carry `userData {featureType: 'contact', contactPosition}`.
  - The component frame's +Z axis, after `frame.quaternion`, is the outward mating normal.
  - `export function expected(params)` returns the Task 5 `expected` shape.
- Produces, in `library.mjs`:
  - `export const MAX_PARAM_COMBOS = 256`, `STATUSES`, `NUMBERINGS`, `PIN_DIRECTIONS`
  - `export function parseRef(ref): {id, version}`. It throws `Component reference must look like id@1.2.3: <ref>`.
  - `export function canonicalJson(value): string`: object keys sorted at every level.
  - `export function componentDigest(component): string`: sha256 of the canonical JSON without `status` and `deprecation`.
  - `export function componentSources(component): Set<string>`
  - `export function validateParams(component, params): string[]`
  - `export function paramCombos(component): object[]`: `golden.params` when present, otherwise the cartesian product of the enums. It throws for integer params without a list, and when there are more than 256 combinations.
  - `export function validateComponent(component, {id, version}): string[]`
  - `export function scanMatingSource(text): string[]`: an import allowlist plus forbidden tokens (`import(`, `require(`, `process`, `Date`, `Math.random`, `fetch(`, `globalThis`, `performance`). This is a lint. Purity is proven by the double build.
  - `export function validateExpected(expected, label): string[]`
  - `export async function loadComponent(dir): {dir, component, mating, matingSource, componentSha256, matingSha256}`. The module URL carries `?sha256=<mating hash>`, so changed code is never served from the module cache.
  - `export async function listFiles(dir): string[]`: relative paths with `/`, sorted.
  - `export async function kernelHashes(libraryRoot): {file: sha256}`
  - `export async function releaseRecordIssues(loaded, libraryRoot): string[]`
  - `export async function resolveComponent({libraryRoot, jobRoot = null}, ref): Resolved`, where:
    - `Resolved = {...loaded, ref, id, version, origin: 'library' | 'job', releaseSha256: string | null, usable: boolean, issues: string[]}`
    - Job-local components under `<jobRoot>/components/<id>/<version>/` are reported with `mating: null` and `usable: false`, and are never loaded.
    - It throws `Unknown component <ref>`, or `<ref> exists both in the library and in the job; remove one`.
  - `export const contactTolerance = (component) => number`: `dimensions.pitch.toleranceMm`, else `DEFAULT_TOLERANCE_MM`.
  - `export async function goldenTest(loaded): {status: 'pass' | 'fail', issues: string[], combos: [{params, glbSha256}]}`
- Produces, in `test-library-fixture.mjs`:
  - `SYNTHETIC_SOURCE`
  - `FIXTURE_COMPONENTS: {'pin-header@1.0.0' | 'fan-header@1.0.0' | 'mount-hole@1.0.0': {component, mating: string}}`
  - `writeComponent(libraryRoot, ref, {component, mating}): Promise<dir>`
  - `createLibrary(): Promise<{root, libraryRoot, storeRoot, jobsRoot}>`. The temporary `library/kernel` is a symlink to the repository kernel, so component imports resolve to the one vendored three.js.

- [ ] **Step 1: Write the failing tests**

In `check-library.mjs`, after the line `import {repoRoot, resolveRoots} from './roots.mjs';`, add:

```js
import {parseRef, canonicalJson, componentDigest, componentSources, validateParams, paramCombos, validateComponent, scanMatingSource, validateExpected, loadComponent, resolveComponent, goldenTest, MAX_PARAM_COMBOS} from './library.mjs';
import {FIXTURE_COMPONENTS, createLibrary, writeComponent} from './test-library-fixture.mjs';
import {THREE} from '../../../library/kernel/geometry.mjs';
```

Insert before the line `console.log(passed + ' store and library tests passed; all components and sources are synthetic.');`:

```js
const fixture = ref => structuredClone(FIXTURE_COMPONENTS[ref]);
const componentDir = (libraryRoot, ref) => path.join(libraryRoot, 'components', ...ref.split('@'));
const golden = async (libraryRoot, ref) => goldenTest(await loadComponent(componentDir(libraryRoot, ref)));

await test('Component references, canonical JSON and the content digest', async () => {
  assert.deepEqual(parseRef('pin-header@1.0.0'), {id: 'pin-header', version: '1.0.0'});
  for (const bad of ['pin-header', 'Pin@1.0.0', 'pin-header@1.0', '../x@1.0.0', null]) assert.throws(() => parseRef(bad), /id@1\.2\.3/);
  assert.equal(canonicalJson({b: 1, a: [{d: 2, c: 3}]}), '{"a":[{"c":3,"d":2}],"b":1}');
  const component = fixture('pin-header@1.0.0').component;
  const digest = componentDigest(component);
  assert.equal(componentDigest({...component, status: 'released'}), digest);
  assert.equal(componentDigest({...component, status: 'deprecated', deprecation: {reason: 'x'}}), digest);
  assert.notEqual(componentDigest({...component, shapeTier: 'T1'}), digest);
  assert.deepEqual([...componentSources(fixture('fan-header@1.0.0').component)], ['lib:synthetic-header-drawing']);
});

await test('The synthetic fixture components validate', async () => {
  for (const [ref, definition] of Object.entries(FIXTURE_COMPONENTS)) assert.deepEqual(validateComponent(definition.component, parseRef(ref)), [], ref);
});

await test('Malformed component.json files are refused', async () => {
  const where = {id: 'pin-header', version: '1.0.0'};
  const issues = edit => {
    const component = fixture('pin-header@1.0.0').component;
    edit(component);
    return validateComponent(component, where).join('; ');
  };
  assert.match(issues(c => (c.version = '1.0.1')), /must match its directory/);
  assert.match(issues(c => (c.status = 'approved')), /status must be one of/);
  assert.match(issues(c => (c.matingRole = 'unknown')), /matingRole must be a known role/);
  assert.match(issues(c => (c.gender = 'unknown')), /Contact gender must be known/);
  assert.match(issues(c => (c.params.rows = {min: 1})), /param rows must be/);
  assert.match(issues(c => (c.shapeTier = 'T9')), /shapeTier must be one of/);
  assert.match(issues(c => (c.dimensions.pitch.tier = 'T1')), /dimension pitch is T1, below shapeTier T2/);
  assert.match(issues(c => (c.dimensions = {})), /shapeTier T2 needs sourced dimensions/);
  assert.match(issues(c => (c.dimensions.pitch.source = 'job-manual')), /must be a lib: ID/);
  assert.match(issues(c => (c.contacts = {pinout: [{pos: 1, function: 'gnd', direction: 'sideways'}]})), /needs a function and a direction/);
  const mount = fixture('mount-hole@1.0.0').component;
  mount.gender = 'male_pin';
  assert.match(validateComponent(mount, {id: 'mount-hole', version: '1.0.0'}).join('; '), /Contactless mounts use gender unknown/);
  const fan = fixture('fan-header@1.0.0').component;
  delete fan.contacts;
  assert.match(validateComponent(fan, {id: 'fan-header', version: '1.0.0'}).join('; '), /needs a static contacts\.pinout/);
});

await test('Golden combinations come from golden.params or the enum product, within the cap', async () => {
  const header = fixture('pin-header@1.0.0').component;
  assert.deepEqual(paramCombos(header), [{rows: 1, cols: 4}, {rows: 2, cols: 5}]);
  assert.deepEqual(validateParams(header, {rows: 3, cols: 0, shroud: true}), ['Unknown param shroud', 'Param rows must be one of 1, 2', 'Param cols must be an integer from 1 to 20']);
  assert.throws(() => paramCombos({...header, golden: {params: [{rows: 3, cols: 1}]}}), /golden\.params .*must be one of/);
  assert.throws(() => paramCombos({...header, golden: undefined}), /Integer params \(cols\) need an explicit golden\.params list/);
  assert.deepEqual(paramCombos({params: {color: {enum: ['black', 'white']}, guide: {enum: ['left', 'right']}}}), [
    {color: 'black', guide: 'left'}, {color: 'black', guide: 'right'}, {color: 'white', guide: 'left'}, {color: 'white', guide: 'right'}
  ]);
  const wide = Object.fromEntries(Array.from({length: 9}, (_, i) => ['p' + i, {enum: [0, 1]}]));
  assert.equal(MAX_PARAM_COMBOS, 256);
  assert.throws(() => paramCombos({params: wide}), /More than 256 param combinations/);
  assert.deepEqual(paramCombos({}), [{}]);
});

await test('mating.mjs may import only the kernel and must not use clocks, randomness, I/O or the process', async () => {
  assert.deepEqual(scanMatingSource(fixture('pin-header@1.0.0').mating), []);
  assert.match(scanMatingSource("import {readFileSync} from 'node:fs';").join(), /may import only/);
  assert.match(scanMatingSource("import x from '../../../kernel/../../skills/x.mjs';").join(), /may import only/);
  assert.match(scanMatingSource("import '../../other/geometry.mjs';").join(), /may import only/);
  for (const [text, what] of [['const t = Date.now();', 'Date'], ['const r = Math.random();', 'Math.random'], ["const m = await import('node:fs');", 'dynamic import'], ['process.exit(1);', 'process'], ['globalThis.x = 1;', 'globalThis']]) {
    assert.match(scanMatingSource(text).join(), new RegExp('it uses ' + what.replace('.', '\\.')));
  }
});

await test('expected() must describe a consistent grid', async () => {
  const {expected} = await import('data:text/javascript,' + encodeURIComponent(fixture('pin-header@1.0.0').mating.replace(/^import .*$/m, 'const box=()=>{},material=()=>{},mesh=()=>{},group=()=>{};')));
  const good = expected({rows: 2, cols: 3});
  assert.deepEqual(validateExpected(good, 'x'), []);
  assert.match(validateExpected({...good, populated: 5}, 'x').join(), /populated 5 differs from 6 positions/);
  const moved = structuredClone(good);
  moved.positions[1].mm[0] += 0.5;
  assert.match(validateExpected(moved, 'x').join(), /position 2 is not at its column_major grid cell/);
  assert.match(validateExpected({...good, missing: [1]}, 'x').join(), /not missing/);
  assert.match(validateExpected({...good, numbering: 'spiral'}, 'x').join(), /numbering must be one of/);
});

await test('Golden tests pass for every synthetic fixture and parameter combination', async () => {
  const {libraryRoot} = await createLibrary();
  for (const ref of Object.keys(FIXTURE_COMPONENTS)) {
    const result = await golden(libraryRoot, ref);
    assert.equal(result.status, 'pass', result.issues.join('; '));
    assert.equal(result.combos.length, ref === 'pin-header@1.0.0' ? 2 : 1);
    for (const combo of result.combos) assert.match(combo.glbSha256, /^[0-9a-f]{64}$/);
  }
  const loaded = await loadComponent(componentDir(libraryRoot, 'pin-header@1.0.0'));
  assert.ok(loaded.mating.build({rows: 1, cols: 2}).object3d instanceof THREE.Object3D, 'components must share the repository three.js instance');
});

await test('Golden tests catch moved pins, wrong outlines, impure builds and pinout gaps', async () => {
  const {libraryRoot} = await createLibrary();
  const variant = async (ref, edit) => {
    const definition = fixture(ref);
    edit(definition);
    await writeComponent(libraryRoot, ref, definition);
    return (await golden(libraryRoot, ref)).issues.join('; ');
  };
  assert.match(await variant('pin-header@1.0.0', d => (d.mating = d.mating.replace("box([0.64, 6, 0.64], p.mm)", "box([0.64, 6, 0.64], [p.mm[0] + (p.position === 3 ? 0.05 : 0), p.mm[1], p.mm[2]])"))), /Contact 3 is 0\.0500 mm from its grid cell/);
  assert.match(await variant('fan-header@1.0.0', d => (d.mating = d.mating.replace('max: [8.89, 6, 2.27]', 'max: [8.89, 6, 3]'))), /Outline axis z/);
  assert.match(await variant('fan-header@1.0.0', d => (d.mating = d.mating.replace('export function build() {', 'let builds = 0;\nexport function build() {\n  builds++;').replace('box([10.16, 4, 1], [3.81, 2, 1.77])', 'box([10.16, 4, builds], [3.81, 2, 1.77])'))), /building twice gave different GLB bytes/);
  assert.match(await variant('fan-header@1.0.0', d => d.component.contacts.pinout.pop()), /static pinout must cover exactly the populated positions/);
  assert.match(await variant('fan-header@1.0.0', d => (d.mating = d.mating.replace('contacts: [1, 2, 3, 4]', 'contacts: [1, 2, 3]'))), /build\(\) contacts differ from expected\(\) positions/);
  assert.match(await variant('mount-hole@1.0.0', d => (d.mating = d.mating.replace('keepOut: []', 'keepOut: [{minMm: [0, 0]}]'))), /keepOut must be/);
});

await test('Only released library components are usable; job-local components are always draft', async () => {
  const {root, libraryRoot} = await createLibrary();
  const candidate = await resolveComponent({libraryRoot}, 'pin-header@1.0.0');
  assert.equal(candidate.origin, 'library');
  assert.equal(candidate.usable, false);
  assert.deepEqual(candidate.issues, ['pin-header@1.0.0 is candidate; only released components can ship']);
  await assert.rejects(resolveComponent({libraryRoot}, 'pin-header@9.9.9'), /Unknown component pin-header@9\.9\.9/);
  const jobRoot = path.join(root, 'job');
  await writeComponent(jobRoot, 'local-header@0.1.0', {...fixture('fan-header@1.0.0'), component: {...fixture('fan-header@1.0.0').component, id: 'local-header', version: '0.1.0'}});
  const local = await resolveComponent({libraryRoot, jobRoot}, 'local-header@0.1.0');
  assert.equal(local.origin, 'job');
  assert.equal(local.usable, false);
  assert.equal(local.mating, null);
  assert.match(local.issues.join(), /job-local component, which is always draft/);
  await writeComponent(jobRoot, 'pin-header@1.0.0', fixture('pin-header@1.0.0'));
  await assert.rejects(resolveComponent({libraryRoot, jobRoot}, 'pin-header@1.0.0'), /exists both in the library and in the job/);
});

await test('A changed mating.mjs is loaded fresh, not from the module cache', async () => {
  const {libraryRoot} = await createLibrary();
  const dir = componentDir(libraryRoot, 'fan-header@1.0.0');
  const first = await loadComponent(dir);
  await writeFile(path.join(dir, 'mating.mjs'), fixture('fan-header@1.0.0').mating.replace('populated: 4', 'populated: 3'));
  const second = await loadComponent(dir);
  assert.notEqual(second.matingSha256, first.matingSha256);
  assert.equal(second.mating.expected().populated, 3);
  assert.equal(first.mating.expected().populated, 4);
});

await test('A missing release.json for a released component reports issues instead of throwing', async () => {
  const {root, libraryRoot} = await createLibrary();
  const ref = 'missing-release@1.0.0';
  const released = fixture('fan-header@1.0.0');
  released.component = {...released.component, id: 'missing-release', version: '1.0.0', status: 'released'};
  const dir = await writeComponent(libraryRoot, ref, released);
  // Do NOT write release.json, so it's missing
  const resolved = await resolveComponent({libraryRoot}, ref);
  assert.equal(resolved.usable, false);
  assert.match(resolved.issues.join('; '), /release\.json is missing or unreadable/);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/scripts/library.mjs' imported from …/check-library.mjs`, no `PASS` lines, and exit code 1.

- [ ] **Step 3: Export the contract's gender and role sets**

In `asset-contract.mjs`, replace lines 7–8:
```js
const genders=new Set(['male_pin','female_contact','edge_pad','spring_contact','unknown']);
const roles=new Set(['board_header','cable_plug','receptacle','edge_card_receptacle','card_edge','cpu_socket','cpu_package','mount','unknown']);
```
with:
```js
export const genders=new Set(['male_pin','female_contact','edge_pad','spring_contact','unknown']);
export const roles=new Set(['board_header','cable_plug','receptacle','edge_card_receptacle','card_edge','cpu_socket','cpu_package','mount','unknown']);
```

- [ ] **Step 4: Implement `library.mjs`**

Create `skills/pc-part-reconstruction/scripts/library.mjs`:

```js
// Component library: load, validate, golden-test, resolve and release component versions.
// library/components/<id>/<version>/ holds component.json, mating.mjs, golden/ renders, review.json and,
// once released, release.json. Released versions never change.
import {readFile, readdir, access} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {hash, json} from './job-files.mjs';
import {genders, roles} from './asset-contract.mjs';
import {TIERS, isTier, tierIndex} from './tiers.mjs';
import {readGeometry, contactCentres} from './glb-reader.mjs';
import {DEFAULT_TOLERANCE_MM, gridCell, measureContactGrid, measureOutline} from './measured-checks.mjs';
import {exportGlb, THREE} from '../../../generators/shared/glb-export.mjs';

export const MAX_PARAM_COMBOS = 256;
export const STATUSES = ['draft', 'candidate', 'released', 'deprecated'];
export const NUMBERINGS = ['row_major', 'column_major', 'zigzag'];
export const PIN_DIRECTIONS = ['input', 'output', 'reference', 'bidirectional'];

const finite3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const exists = async file => access(file).then(() => true, () => false);

export function parseRef(ref) {
  const match = /^([a-z0-9][a-z0-9-]*)@(\d+\.\d+\.\d+)$/.exec(typeof ref === 'string' ? ref : '');
  if (!match) throw Error('Component reference must look like id@1.2.3: ' + ref);
  return {id: match[1], version: match[2]};
}

// JSON with object keys sorted at every level, so hashes ignore key order and formatting.
export function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  return JSON.stringify(value);
}

// componentSha256 excludes the lifecycle fields, so releasing or deprecating does not make reviews stale.
export function componentDigest(component) {
  const {status, deprecation, ...content} = component;
  return hash(canonicalJson(content));
}

// Every string under a "source" key or inside a "sources" array, anywhere in the component.
export function componentSources(value, found = new Set()) {
  if (Array.isArray(value)) value.forEach(v => componentSources(v, found));
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (key === 'source' && typeof child === 'string') found.add(child);
      else if (key === 'sources' && Array.isArray(child)) child.filter(s => typeof s === 'string').forEach(s => found.add(s));
      else componentSources(child, found);
    }
  }
  return found;
}

export function validateParams(component, params) {
  const declared = component.params ?? {};
  if (!params || typeof params !== 'object' || Array.isArray(params)) return ['params must be an object'];
  const issues = [];
  for (const key of Object.keys(params)) if (!(key in declared)) issues.push('Unknown param ' + key);
  for (const [key, spec] of Object.entries(declared)) {
    const value = params[key];
    if (value === undefined) issues.push('Missing param ' + key);
    else if (spec.enum && !spec.enum.includes(value)) issues.push('Param ' + key + ' must be one of ' + spec.enum.join(', '));
    else if (spec.type === 'integer' && (!Number.isInteger(value) || value < spec.min || value > spec.max)) issues.push('Param ' + key + ' must be an integer from ' + spec.min + ' to ' + spec.max);
  }
  return issues;
}

// Golden test combinations: golden.params when given, else the cartesian product of enum params.
export function paramCombos(component) {
  const declared = component.params ?? {};
  if (Array.isArray(component.golden?.params)) {
    if (!component.golden.params.length) throw Error('golden.params must list at least one combination');
    for (const params of component.golden.params) {
      const issues = validateParams(component, params);
      if (issues.length) throw Error('golden.params ' + JSON.stringify(params) + ': ' + issues.join('; '));
    }
    return component.golden.params.map(p => structuredClone(p));
  }
  const names = Object.keys(declared).sort();
  const integers = names.filter(n => !declared[n].enum);
  if (integers.length) throw Error('Integer params (' + integers.join(', ') + ') need an explicit golden.params list');
  let combos = [{}];
  for (const name of names) {
    combos = combos.flatMap(c => declared[name].enum.map(value => ({...c, [name]: value})));
    if (combos.length > MAX_PARAM_COMBOS) throw Error('More than ' + MAX_PARAM_COMBOS + ' param combinations; list golden.params explicitly');
  }
  return combos;
}

// Static component.json rules. where = {id, version} from the directory path.
export function validateComponent(component, where) {
  const issues = [];
  if (!component || typeof component !== 'object') return ['component.json must be an object'];
  if (component.id !== where.id || component.version !== where.version) issues.push('component.json id/version must match its directory ' + where.id + '@' + where.version);
  if (!/^\d+\.\d+\.\d+$/.test(component.version ?? '')) issues.push('version must be semver major.minor.patch');
  if (!STATUSES.includes(component.status)) issues.push('status must be one of ' + STATUSES.join(', '));
  if (typeof component.family !== 'string' || !component.family) issues.push('family is required');
  if (!roles.has(component.matingRole) || component.matingRole === 'unknown') issues.push('matingRole must be a known role other than unknown');
  const mount = component.matingRole === 'mount';
  if (!genders.has(component.gender)) issues.push('gender must be one of ' + [...genders].join(', '));
  else if (mount !== (component.gender === 'unknown')) issues.push(mount ? 'Contactless mounts use gender unknown' : 'Contact gender must be known');
  if (typeof component.pinoutRequired !== 'boolean') issues.push('pinoutRequired must be true or false');
  for (const [name, spec] of Object.entries(component.params ?? {})) {
    const enumOk = Array.isArray(spec?.enum) && spec.enum.length > 0 && new Set(spec.enum).size === spec.enum.length;
    const intOk = spec?.type === 'integer' && Number.isInteger(spec.min) && Number.isInteger(spec.max) && spec.min <= spec.max;
    if (!enumOk && !intOk) issues.push('param ' + name + ' must be {enum: [...]} or {type: "integer", min, max}');
  }
  const pinout = component.contacts?.pinout;
  if (pinout !== undefined) {
    if (!Array.isArray(pinout) || !pinout.length) issues.push('contacts.pinout must be a non-empty array when present');
    else {
      const seen = new Set();
      for (const pin of pinout) {
        if (!Number.isInteger(pin?.pos) || pin.pos < 1 || seen.has(pin.pos)) issues.push('pinout positions must be unique integers from 1');
        seen.add(pin?.pos);
        if (typeof pin?.function !== 'string' || !pin.function || !PIN_DIRECTIONS.includes(pin?.direction)) issues.push('pinout pin ' + pin?.pos + ' needs a function and a direction (' + PIN_DIRECTIONS.join(', ') + ')');
      }
    }
  }
  if (component.pinoutRequired === true && pinout === undefined && !Object.keys(component.params ?? {}).length) issues.push('pinoutRequired without params needs a static contacts.pinout');
  if (!isTier(component.shapeTier)) issues.push('shapeTier must be one of ' + TIERS.join(', '));
  for (const [name, d] of Object.entries(component.dimensions ?? {})) {
    if (!(Number.isFinite(d?.value) && d.value > 0) || !(Number.isFinite(d?.toleranceMm) && d.toleranceMm >= 0) || !isTier(d?.tier) || typeof d?.source !== 'string') {
      issues.push('dimension ' + name + ' needs value > 0, toleranceMm >= 0, tier and source');
    } else if (tierIndex(component.shapeTier) >= 2 && tierIndex(d.tier) < tierIndex(component.shapeTier)) {
      issues.push('dimension ' + name + ' is ' + d.tier + ', below shapeTier ' + component.shapeTier);
    }
  }
  if (tierIndex(component.shapeTier) >= 2 && !Object.keys(component.dimensions ?? {}).length) issues.push('shapeTier ' + component.shapeTier + ' needs sourced dimensions');
  for (const source of componentSources(component)) if (!source.startsWith('lib:')) issues.push('Component source ' + source + ' must be a lib: ID from library/sources/index.json');
  return issues;
}

// mating.mjs may import only the library kernel and must not reach for clocks, randomness, I/O or the process.
export function scanMatingSource(text) {
  const issues = [];
  for (const match of text.matchAll(/\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g)) {
    const specifier = match[1] ?? match[2];
    if (!/^\.\.\/\.\.\/\.\.\/kernel\/[\w.-]+\.mjs$/.test(specifier)) issues.push('mating.mjs may import only ../../../kernel/*.mjs, not ' + specifier);
  }
  const forbidden = [[/\bimport\s*\(/, 'dynamic import'], [/\brequire\s*\(/, 'require'], [/\bprocess\b/, 'process'], [/\bDate\b/, 'Date'], [/Math\.random/, 'Math.random'], [/\bfetch\s*\(/, 'fetch'], [/\bglobalThis\b/, 'globalThis'], [/\bperformance\b/, 'performance']];
  for (const [pattern, what] of forbidden) if (pattern.test(text)) issues.push('mating.mjs must be pure; it uses ' + what);
  return issues;
}

// expected(params) must describe a consistent grid: every populated position at its cell, counts that add up.
export function validateExpected(expected, label) {
  const issues = [], fail = message => issues.push(label + ': ' + message);
  if (!expected || typeof expected !== 'object') return [label + ': expected() must return an object'];
  const {positions, populated, rows, cols, missing, numbering, pitchMm, pin1Mm, outlineMm} = expected;
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 0 || cols < 0) fail('rows and cols must be non-negative integers');
  if (!NUMBERINGS.includes(numbering)) fail('numbering must be one of ' + NUMBERINGS.join(', '));
  if (!Number.isFinite(pitchMm?.row) || !Number.isFinite(pitchMm?.col) || pitchMm.row < 0 || pitchMm.col < 0) fail('pitchMm needs finite row and col');
  if (!Array.isArray(positions) || positions.some(p => !Number.isInteger(p?.position) || !finite3(p?.mm))) fail('positions must be [{position, mm: [x, y, z]}]');
  if (!Array.isArray(missing) || missing.some(p => !Number.isInteger(p)) || new Set(missing).size !== missing.length) fail('missing must be unique integers');
  if (!finite3(outlineMm?.min) || !finite3(outlineMm?.max) || outlineMm.min.some((v, a) => v > outlineMm.max[a])) fail('outlineMm needs min <= max');
  if (issues.length) return issues;
  const total = rows * cols, numbers = positions.map(p => p.position);
  if (populated !== positions.length) fail('populated ' + populated + ' differs from ' + positions.length + ' positions');
  if (new Set(numbers).size !== numbers.length) fail('duplicate positions');
  if (numbers.some(p => p < 1 || p > total || missing.includes(p))) fail('positions must be 1..rows*cols and not missing');
  if (missing.some(p => p < 1 || p > total)) fail('missing positions must be 1..rows*cols');
  if (positions.length + missing.length !== total) fail('populated plus missing must equal rows*cols');
  if (positions.length) {
    if (!finite3(pin1Mm)) fail('pin1Mm is required when contacts are populated');
    else {
      for (const p of positions) {
        const cell = gridCell(expected, p.position);
        if (Math.hypot(cell[0] - p.mm[0], cell[1] - p.mm[1], cell[2] - p.mm[2]) > 1e-6) fail('position ' + p.position + ' is not at its ' + numbering + ' grid cell');
      }
    }
  }
  return issues;
}

export async function loadComponent(dir) {
  const component = await json(path.join(dir, 'component.json'));
  const matingFile = path.join(dir, 'mating.mjs');
  const matingBytes = await readFile(matingFile);
  const matingSha256 = hash(matingBytes);
  // The content hash in the URL makes a changed mating.mjs load fresh instead of from the module cache.
  const mating = await import(pathToFileURL(matingFile).href + '?sha256=' + matingSha256);
  if (typeof mating.build !== 'function' || typeof mating.expected !== 'function') throw Error(matingFile + ' must export build(params) and expected(params)');
  return {dir, component, mating, matingSource: matingBytes.toString('utf8'), componentSha256: componentDigest(component), matingSha256};
}

// Relative paths (with /) of every file under dir, sorted.
export async function listFiles(dir, prefix = '') {
  const out = [];
  const entries = (await readdir(path.join(dir, prefix), {withFileTypes: true})).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const relative = prefix ? prefix + '/' + entry.name : entry.name;
    if (entry.isDirectory()) out.push(...await listFiles(dir, relative));
    else out.push(relative);
  }
  return out;
}

export async function kernelHashes(libraryRoot) {
  const dir = path.join(libraryRoot, 'kernel'), out = {};
  for (const file of (await listFiles(dir)).filter(f => f.endsWith('.mjs'))) out[file] = hash(await readFile(path.join(dir, file)));
  return out;
}

// Problems that make a released version unusable: changed files, changed content, changed kernel or three.js.
export async function releaseRecordIssues(loaded, libraryRoot) {
  let record;
  try {
    record = await json(path.join(loaded.dir, 'release.json'));
  } catch {
    return ['release.json is missing or unreadable'];
  }
  const issues = [];
  if (record.componentSha256 !== loaded.componentSha256) issues.push('component.json changed since release');
  const files = (await listFiles(loaded.dir)).filter(f => f !== 'component.json' && f !== 'release.json');
  for (const file of files) if (record.files?.[file] !== hash(await readFile(path.join(loaded.dir, file)))) issues.push(file + ' changed or was added since release');
  for (const file of Object.keys(record.files ?? {})) if (!files.includes(file)) issues.push(file + ' was removed since release');
  if (canonicalJson(record.kernel) !== canonicalJson(await kernelHashes(libraryRoot))) issues.push('library/kernel changed since release; release a new component version');
  if (record.threeRevision !== THREE.REVISION) issues.push('three.js r' + THREE.REVISION + ' differs from r' + record.threeRevision + ' used at release');
  return issues;
}

// Find id@version in the job (escape hatch, always draft) or the library, and say whether it may ship.
// Job-local components are reported but not loaded: their code runs only after promotion into the library.
export async function resolveComponent({libraryRoot, jobRoot = null}, ref) {
  const {id, version} = parseRef(ref);
  const libraryDir = path.join(libraryRoot, 'components', id, version);
  const jobDir = jobRoot ? path.join(jobRoot, 'components', id, version) : null;
  const inLibrary = await exists(path.join(libraryDir, 'component.json'));
  const inJob = jobDir ? await exists(path.join(jobDir, 'component.json')) : false;
  if (inLibrary && inJob) throw Error(ref + ' exists both in the library and in the job; remove one');
  if (!inLibrary && !inJob) throw Error('Unknown component ' + ref);
  if (inJob) {
    const component = await json(path.join(jobDir, 'component.json'));
    return {
      dir: jobDir, component, mating: null, ref, id, version, origin: 'job', releaseSha256: null, usable: false,
      componentSha256: componentDigest(component), matingSha256: null,
      issues: [ref + ' is a job-local component, which is always draft; promote it to library/components and release it']
    };
  }
  const loaded = await loadComponent(libraryDir);
  const issues = validateComponent(loaded.component, {id, version}).map(i => ref + ': ' + i);
  let releaseSha256 = null;
  if (loaded.component.status !== 'released') issues.push(ref + ' is ' + loaded.component.status + '; only released components can ship');
  else {
    const releaseIssues = await releaseRecordIssues(loaded, libraryRoot);
    issues.push(...releaseIssues.map(i => ref + ': ' + i));
    if (!releaseIssues.length) releaseSha256 = hash(await readFile(path.join(loaded.dir, 'release.json')));
  }
  return {...loaded, ref, id, version, origin: 'library', releaseSha256, usable: issues.length === 0, issues};
}

function builtIssues(built, label) {
  if (!built?.object3d?.isObject3D) return [label + ': build() must return {object3d: THREE.Object3D, contacts, frame, keepOut}'];
  const issues = [];
  if (!Array.isArray(built.contacts) || built.contacts.some(p => !Number.isInteger(p))) issues.push(label + ': contacts must be a list of populated position numbers');
  const q = built.frame?.quaternion;
  if (!finite3(built.frame?.positionMm) || !Array.isArray(q) || q.length !== 4 || !q.every(Number.isFinite) || Math.abs(Math.hypot(...q) - 1) > 1e-6) issues.push(label + ': frame needs positionMm [3] and a unit quaternion [x, y, z, w]');
  if (!Array.isArray(built.keepOut) || built.keepOut.some(v => !finite3(v?.minMm) || !finite3(v?.maxMm))) issues.push(label + ': keepOut must be [{minMm, maxMm}]');
  return issues;
}

export const contactTolerance = component => component.dimensions?.pitch?.toleranceMm ?? DEFAULT_TOLERANCE_MM;

// Gate 2: for every param combination, build, export, read the GLB back and measure it against expected(),
// then build again and require identical bytes.
export async function goldenTest(loaded) {
  const {component, mating} = loaded, ref = component.id + '@' + component.version, issues = [], combos = [];
  let list;
  try {
    list = paramCombos(component);
  } catch (e) {
    return {status: 'fail', issues: [ref + ': ' + e.message], combos};
  }
  for (const params of list) {
    const label = ref + ' ' + JSON.stringify(params);
    let expected, built, again;
    try {
      expected = mating.expected(structuredClone(params));
      built = mating.build(structuredClone(params));
    } catch (e) {
      issues.push(label + ': ' + e.message);
      continue;
    }
    const shape = [...validateExpected(expected, label), ...builtIssues(built, label)];
    if (shape.length) {
      issues.push(...shape);
      continue;
    }
    const positions = expected.positions.map(p => p.position).sort((a, b) => a - b);
    if (canonicalJson([...built.contacts].sort((a, b) => a - b)) !== canonicalJson(positions)) issues.push(label + ': build() contacts differ from expected() positions');
    const tagged = [];
    built.object3d.traverse(node => {
      if (node.userData?.featureType === 'contact') tagged.push(node);
    });
    if (tagged.some(node => !node.isMesh)) issues.push(label + ': every contact-tagged node must be a mesh');
    if (component.pinoutRequired && component.contacts?.pinout) {
      const pins = component.contacts.pinout.map(p => p.pos).sort((a, b) => a - b);
      if (canonicalJson(pins) !== canonicalJson(positions)) issues.push(label + ': static pinout must cover exactly the populated positions');
    }
    const bytes = await exportGlb(built.object3d);
    const geometry = readGeometry(bytes);
    const mm = v => v.map(x => x * 1000);
    const centres = contactCentres(geometry).map(c => ({position: c.position, center: c.center && mm(c.center)}));
    const grid = measureContactGrid({centres, expected, toleranceMm: contactTolerance(component)});
    issues.push(...grid.issues.map(i => label + ': ' + i));
    const outline = measureOutline({points: geometry.nodes.flatMap(n => geometry.vertices(n)).map(mm), expected, toleranceMm: contactTolerance(component)});
    issues.push(...outline.issues.map(i => label + ': ' + i));
    try {
      again = await exportGlb(mating.build(structuredClone(params)).object3d);
    } catch (e) {
      issues.push(label + ': second build failed: ' + e.message);
      continue;
    }
    if (!again.equals(bytes)) issues.push(label + ': building twice gave different GLB bytes; build() is not pure');
    if (canonicalJson(mating.expected(structuredClone(params))) !== canonicalJson(expected)) issues.push(label + ': expected() is not pure');
    combos.push({params, glbSha256: hash(bytes)});
  }
  return {status: issues.length ? 'fail' : 'pass', issues, combos};
}
```

- [ ] **Step 5: Write the synthetic library fixture**

Create `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs`:

```js
// Synthetic library fixtures for tests. Every dimension here is invented for software tests and labelled
// SYNTHETIC; none describes real hardware, and none of it is written into the repository's library/.
import {mkdtemp, mkdir, writeFile, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {repoRoot} from './roots.mjs';
import {openStore} from './store.mjs';

export const SYNTHETIC_SOURCE = {id: 'synthetic-header-drawing', kind: 'manufacturer_drawing', title: 'SYNTHETIC header drawing (test fixture, not real hardware)', locator: 'Synthetic sheet 1', license: 'redistributable'};
const lib = 'lib:' + SYNTHETIC_SOURCE.id;

const header = `import {box, material, mesh, group} from '../../../kernel/geometry.mjs';
// SYNTHETIC test component: invented 2.54 mm grid, not a real connector.
const PITCH = 2.54;
const pinMaterial = material('synthetic-pin', [0.85, 0.65, 0.2], 1, 0.35);
const housingMaterial = material('synthetic-housing', [0.05, 0.05, 0.06], 0, 0.8);
`;

export const FIXTURE_COMPONENTS = {
  'pin-header@1.0.0': {
    component: {
      id: 'pin-header', version: '1.0.0', status: 'candidate', family: 'synthetic-pin-header', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: true,
      params: {rows: {enum: [1, 2]}, cols: {type: 'integer', min: 1, max: 20}},
      golden: {params: [{rows: 1, cols: 4}, {rows: 2, cols: 5}]},
      keying: null,
      dimensions: {pitch: {value: 2.54, toleranceMm: 0.01, tier: 'T2', source: lib}},
      frame: {origin: 'pin 1 base', insertionAxis: [0, 1, 0]},
      supplierParts: [], mates: [], shapeTier: 'T2'
    },
    mating: header + `
export function expected({rows, cols}) {
  const positions = [];
  for (let p = 1; p <= rows * cols; p++) positions.push({position: p, mm: [Math.floor((p - 1) / rows) * PITCH, 3, ((p - 1) % rows) * PITCH]});
  return {positions, populated: rows * cols, rows, cols, missing: [], numbering: 'column_major', pitchMm: {row: PITCH, col: PITCH}, pin1Mm: [0, 3, 0],
    outlineMm: {min: [-PITCH / 2, 0, -PITCH / 2], max: [(cols - 0.5) * PITCH, 6, (rows - 0.5) * PITCH]}};
}

export function build(params) {
  const e = expected(params);
  const housing = mesh('housing', box([params.cols * PITCH, 2.5, params.rows * PITCH], [((params.cols - 1) * PITCH) / 2, 1.25, ((params.rows - 1) * PITCH) / 2]), housingMaterial);
  const pins = e.positions.map(p => mesh('pin' + p.position, box([0.64, 6, 0.64], p.mm), pinMaterial, {featureType: 'contact', contactPosition: p.position}));
  return {object3d: group('pin-header', [housing, ...pins]), contacts: e.positions.map(p => p.position), frame: {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]}, keepOut: []};
}
`
  },
  'fan-header@1.0.0': {
    component: {
      id: 'fan-header', version: '1.0.0', status: 'candidate', family: 'synthetic-fan-4pin', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: true,
      contacts: {pinout: [{pos: 1, function: 'ground', direction: 'reference'}, {pos: 2, function: 'fan_power', direction: 'output'}, {pos: 3, function: 'tach', direction: 'input'}, {pos: 4, function: 'pwm', direction: 'output'}]},
      keying: 'synthetic-ramp',
      dimensions: {pitch: {value: 2.54, toleranceMm: 0.01, tier: 'T2', source: lib}},
      frame: {origin: 'pin 1 base', insertionAxis: [0, 1, 0]},
      supplierParts: [{part: 'SYNTHETIC-4PIN', source: lib}], mates: [], shapeTier: 'T2'
    },
    mating: header + `
export function expected() {
  const positions = [1, 2, 3, 4].map(p => ({position: p, mm: [(p - 1) * PITCH, 3, 0]}));
  return {positions, populated: 4, rows: 1, cols: 4, missing: [], numbering: 'row_major', pitchMm: {row: PITCH, col: PITCH}, pin1Mm: [0, 3, 0],
    outlineMm: {min: [-1.27, 0, -1.27], max: [8.89, 6, 2.27]}};
}

export function build() {
  const e = expected();
  const housing = mesh('housing', box([10.16, 2.5, 2.54], [3.81, 1.25, 0]), housingMaterial);
  const ramp = mesh('polarizing-ramp', box([10.16, 4, 1], [3.81, 2, 1.77]), housingMaterial);
  const pins = e.positions.map(p => mesh('pin' + p.position, box([0.64, 6, 0.64], p.mm), pinMaterial, {featureType: 'contact', contactPosition: p.position}));
  return {object3d: group('fan-header', [housing, ramp, ...pins]), contacts: [1, 2, 3, 4], frame: {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]}, keepOut: []};
}
`
  },
  'mount-hole@1.0.0': {
    component: {
      id: 'mount-hole', version: '1.0.0', status: 'candidate', family: 'synthetic-mount-hole', matingRole: 'mount', gender: 'unknown', pinoutRequired: false,
      keying: null,
      dimensions: {padDiameter: {value: 6, toleranceMm: 0.05, tier: 'T2', source: lib}},
      frame: {origin: 'pad centre', insertionAxis: [0, 1, 0]},
      supplierParts: [], mates: [], shapeTier: 'T2'
    },
    mating: `import {cylinder, material, mesh, group} from '../../../kernel/geometry.mjs';
// SYNTHETIC test component: an invented plated pad, not a real mounting hole.
const padMaterial = material('synthetic-pad', [0.8, 0.8, 0.75], 1, 0.4);

export function expected() {
  return {positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: [-3, 0, -3], max: [3, 0.1, 3]}};
}

export function build() {
  const pad = mesh('pad', cylinder({radius: 3, height: 0.1, segments: 24, center: [0, 0.05, 0]}), padMaterial);
  return {object3d: group('mount-hole', [pad]), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]}, keepOut: []};
}
`
  }
};

export async function writeComponent(libraryRoot, ref, {component, mating}) {
  const [id, version] = ref.split('@');
  const dir = path.join(libraryRoot, 'components', id, version);
  await mkdir(dir, {recursive: true});
  await writeFile(path.join(dir, 'component.json'), JSON.stringify(component, null, 2) + '\n');
  await writeFile(path.join(dir, 'mating.mjs'), mating);
  return dir;
}

// A temporary library, store and jobs root holding the synthetic candidate components.
// The kernel is a symlink to the repository kernel, so component imports resolve to the same three.js module.
export async function createLibrary() {
  const root = await mkdtemp(path.join(tmpdir(), 'pc-library-test-'));
  const libraryRoot = path.join(root, 'library'), storeRoot = path.join(root, 'store'), jobsRoot = path.join(root, 'jobs');
  await mkdir(path.join(libraryRoot, 'sources'), {recursive: true});
  await mkdir(jobsRoot, {recursive: true});
  await symlink(path.join(repoRoot, 'library', 'kernel'), path.join(libraryRoot, 'kernel'), 'dir');
  const sha256 = await openStore(storeRoot).put(Buffer.from('SYNTHETIC header drawing for software tests; not real hardware'));
  await writeFile(path.join(libraryRoot, 'sources', 'index.json'), JSON.stringify({sources: [{...SYNTHETIC_SOURCE, sha256}]}, null, 2) + '\n');
  for (const [ref, definition] of Object.entries(FIXTURE_COMPONENTS)) await writeComponent(libraryRoot, ref, structuredClone(definition));
  return {root, libraryRoot, storeRoot, jobsRoot};
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: 17 `PASS` lines, then `17 store and library tests passed; all components and sources are synthetic.`, with exit code 0.

- [ ] **Step 7: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs && node skills/pc-part-reconstruction/scripts/check-tiers.mjs
```
Expected: 58, 27, 23, 26, 17, 15 and 14 passed. Exit code 0.

- [ ] **Step 8: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/asset-contract.mjs skills/pc-part-reconstruction/scripts/library.mjs skills/pc-part-reconstruction/scripts/test-library-fixture.mjs skills/pc-part-reconstruction/scripts/check-library.mjs
git commit -m "feat: validate, resolve and golden-test library component versions"
```

---

### Task 7: Golden renders, stamped judgments and component release

`component_release` (Task 8) needs the rest of the component gate:
- golden renders from the exported GLB
- stamped judgments in `review.json`
- library sources that resolve to intact store bytes
- the release record

Agent verdicts satisfy every judgment, and the latest human verdict on a judgment takes precedence. There is no human sign-off gate.

**Files:**
- Modify: `skills/pc-part-reconstruction/scripts/library.mjs` (the import lines 4 and 7, and an appended section)
- Modify: `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs` (imports, and appended helpers)
- Test: `skills/pc-part-reconstruction/scripts/check-library.mjs`

**Interfaces:**
- Consumes:
  - Task 6's `library.mjs` part.
  - `save` from `job-files.mjs`.
  - `openStore` (Task 1), `rotateVector` (Task 3), `interfaceViews` (Task 4), and `imageInfo` (existing).
- The `review.json` format, beside `component.json`:
  - `{componentSha256, matingSha256, judgments: {<name>: Verdict | Verdict[]}}`
  - `Verdict = {status: 'pass' | 'fail' | 'not_applicable', reason: string, reviewer: {type: 'human' | 'agent', id, session}, renderFiles: ['golden/<file>.png', ...]}`
  - The judgment names are `housingProfile`, `cavity`, `contactShape`, `contactLayout`, `polarization`, `retention` and `matingFace`.
  - `cavity` and `retention` may be `not_applicable`, and so may `contactShape`, `contactLayout` and `polarization` on mounts.
- Golden files:
  - `golden/combo-<n>-<mode>.png`, with `mode` one of `mating_face`, `oblique`, `geometry_only`, at a 256×256 viewport.
  - `golden/renders.json` = `{componentSha256, matingSha256, renders: [{params, mode, file, sha256, viewport, camera, interfacePixels}]}`
- A component's `release.json`:
  - `{schemaVersion: '1.0', component, releasedAt, componentSha256, matingSha256}`
  - `files: {relative path: sha256}`, covering every file except `component.json` and `release.json`
  - `kernel: {file: sha256}`, `threeRevision`, `golden: [{params, glbSha256}]`
  - `sources: [{id, sha256, license}]`
- Library sources:
  - `library/sources/index.json` = `{sources: [{id, kind, title, locator, sha256, license: 'restricted' | 'redistributable'}]}`
  - A component cites a source as `lib:<id>`.
- Produces, in `library.mjs`:
  - `export const RENDER_MODES`, `GOLDEN_VIEWPORT = [256, 256]`, `JUDGMENTS`
  - `export async function renderGolden({libraryRoot}, ref): {component, file: 'golden/renders.json', renders}`. It throws `<ref> is released; released versions never change, so create a new version`.
  - `export async function goldenRenderIssues(loaded): {issues: string[], files: Set<string>}`
  - `export function effectiveVerdict(value): Verdict | null`: the latest human verdict, else the latest verdict.
  - `export function verdictStampIssues(value, label): string[]`
  - `export async function judgmentIssues(loaded, goldenFiles: Set<string>): string[]`
  - `export async function librarySources({libraryRoot, storeRoot}, ids: string[]): {entries: Map<'lib:<id>', indexEntry>, issues: string[]}`
  - `export async function releaseComponent({libraryRoot, storeRoot}, ref)`:
    - It returns `{released: true, component, gates, release}`, or `{released: false, component, gates, issues}`.
    - `gates` are `[{id, status, issues}]` with ids `schema`, `golden`, `renders`, `judgments`, `sources`, in that order.
    - It requires `status: 'candidate'`.
  - `export async function deprecateComponent({libraryRoot}, ref, reason): {deprecated: true, component, reason}`. Only a released version can be deprecated.
  - `export async function libraryImpact({jobsRoot}, ref): {component, pinned: [{job, componentSha256}], otherVersions: [{job, ref}]}`. It scans `jobsRoot/<kind>/<sku>/build-manifest.json`.
- Produces, in `test-library-fixture.mjs`:
  - `AGENT_REVIEWER` and `HUMAN_REVIEWER`
  - `approveComponent(libraryRoot, ref, {reviewer = AGENT_REVIEWER, overrides = {}} = {}): Promise<review>`
  - `releaseFixtures({libraryRoot, storeRoot}, refs = all): Promise<void>`: renders, approves with the agent reviewer, and releases. It throws when a release is refused.

- [ ] **Step 1: Write the failing tests**

In `check-library.mjs`, replace line 3:
```js
import {mkdtemp, readFile, writeFile, readdir} from 'node:fs/promises';
```
with:
```js
import {mkdtemp, readFile, writeFile, readdir, mkdir} from 'node:fs/promises';
```

After the line `import {THREE} from '../../../library/kernel/geometry.mjs';`, add:

```js
import {renderGolden, effectiveVerdict, releaseComponent, deprecateComponent, libraryImpact} from './library.mjs';
import {approveComponent, releaseFixtures, AGENT_REVIEWER, HUMAN_REVIEWER} from './test-library-fixture.mjs';
import {imageInfo} from './image-info.mjs';
```

Insert before the line `console.log(passed + ' store and library tests passed; all components and sources are synthetic.');`:

```js
const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
const gateOf = (result, id) => result.gates.find(g => g.id === id);

await test('Golden renders cover every combination and mode, deterministically', async () => {
  const {libraryRoot} = await createLibrary();
  const first = await renderGolden({libraryRoot}, 'pin-header@1.0.0');
  assert.equal(first.renders.length, 6);
  assert.deepEqual(first.renders.map(r => r.file), ['golden/combo-0-mating_face.png', 'golden/combo-0-oblique.png', 'golden/combo-0-geometry_only.png', 'golden/combo-1-mating_face.png', 'golden/combo-1-oblique.png', 'golden/combo-1-geometry_only.png']);
  const dir = componentDir(libraryRoot, 'pin-header@1.0.0');
  for (const r of first.renders) {
    const bytes = await readFile(path.join(dir, r.file));
    assert.equal(hash(bytes), r.sha256);
    assert.deepEqual(imageInfo(bytes), {format: 'png', width: 256, height: 256});
    assert.ok(r.interfacePixels > 40);
  }
  const again = await renderGolden({libraryRoot}, 'pin-header@1.0.0');
  assert.deepEqual(again.renders.map(r => r.sha256), first.renders.map(r => r.sha256));
  assert.equal((await readJson(path.join(dir, 'golden', 'renders.json'))).componentSha256, componentDigest(fixture('pin-header@1.0.0').component));
});

await test('A candidate releases end to end on agent verdicts alone', async () => {
  const {libraryRoot, storeRoot} = await createLibrary();
  const refused = await releaseComponent({libraryRoot, storeRoot}, 'fan-header@1.0.0');
  assert.equal(refused.released, false);
  assert.deepEqual(refused.gates.map(g => g.id + ':' + g.status), ['schema:pass', 'golden:pass', 'renders:fail', 'judgments:fail', 'sources:pass']);
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  await approveComponent(libraryRoot, 'fan-header@1.0.0', {reviewer: AGENT_REVIEWER});
  const result = await releaseComponent({libraryRoot, storeRoot}, 'fan-header@1.0.0');
  assert.equal(result.released, true, (result.issues ?? []).join('; '));
  const dir = componentDir(libraryRoot, 'fan-header@1.0.0');
  const record = await readJson(path.join(dir, 'release.json'));
  assert.deepEqual(Object.keys(record.files).sort(), ['golden/combo-0-geometry_only.png', 'golden/combo-0-mating_face.png', 'golden/combo-0-oblique.png', 'golden/renders.json', 'mating.mjs', 'review.json']);
  assert.deepEqual(Object.keys(record.kernel), ['geometry.mjs']);
  assert.equal(record.threeRevision, '180');
  assert.equal(record.golden.length, 1);
  assert.deepEqual(record.sources.map(s => s.id + ':' + s.license), ['lib:synthetic-header-drawing:redistributable']);
  assert.equal((await readJson(path.join(dir, 'component.json'))).status, 'released');
  const resolved = await resolveComponent({libraryRoot}, 'fan-header@1.0.0');
  assert.equal(resolved.usable, true, resolved.issues.join('; '));
  assert.equal(resolved.releaseSha256, hash(await readFile(path.join(dir, 'release.json'))));
});

await test('Only candidates can be released, and released versions never change', async () => {
  const {libraryRoot, storeRoot} = await createLibrary();
  const draft = fixture('mount-hole@1.0.0');
  draft.component.status = 'draft';
  await writeComponent(libraryRoot, 'mount-hole@1.0.0', draft);
  await renderGolden({libraryRoot}, 'mount-hole@1.0.0');
  await approveComponent(libraryRoot, 'mount-hole@1.0.0');
  assert.match((await releaseComponent({libraryRoot, storeRoot}, 'mount-hole@1.0.0')).issues.join(), /status is draft; set it to candidate/);
  await releaseFixtures({libraryRoot, storeRoot}, ['pin-header@1.0.0']);
  await assert.rejects(renderGolden({libraryRoot}, 'pin-header@1.0.0'), /is released; released versions never change/);
  await assert.rejects(releaseComponent({libraryRoot, storeRoot}, 'pin-header@1.0.0'), /is released/);
  const dir = componentDir(libraryRoot, 'pin-header@1.0.0');
  await writeFile(path.join(dir, 'golden', 'combo-0-oblique.png'), 'tampered');
  await writeFile(path.join(dir, 'notes.txt'), 'added after release');
  const issues = (await resolveComponent({libraryRoot}, 'pin-header@1.0.0')).issues.join('; ');
  assert.match(issues, /golden\/combo-0-oblique\.png changed or was added since release/);
  assert.match(issues, /notes\.txt changed or was added since release/);
});

await test('A changed kernel or three.js revision makes released versions unusable', async () => {
  const {libraryRoot, storeRoot} = await createLibrary();
  await releaseFixtures({libraryRoot, storeRoot}, ['fan-header@1.0.0']);
  const file = path.join(componentDir(libraryRoot, 'fan-header@1.0.0'), 'release.json');
  const record = await readJson(file);
  await writeFile(file, JSON.stringify({...record, kernel: {'geometry.mjs': '0'.repeat(64)}, threeRevision: '179'}, null, 2) + '\n');
  const issues = (await resolveComponent({libraryRoot}, 'fan-header@1.0.0')).issues.join('; ');
  assert.match(issues, /library\/kernel changed since release/);
  assert.match(issues, /three\.js r180 differs from r179/);
});

await test('The latest human verdict takes precedence over agent verdicts', async () => {
  const pass = reviewer => ({status: 'pass', reason: 'SYNTHETIC looks right', reviewer, renderFiles: ['golden/combo-0-mating_face.png']});
  const fail = reviewer => ({status: 'fail', reason: 'SYNTHETIC ramp is on the wrong side', reviewer, renderFiles: ['golden/combo-0-mating_face.png']});
  assert.equal(effectiveVerdict([pass(AGENT_REVIEWER), fail(HUMAN_REVIEWER)]).status, 'fail');
  assert.equal(effectiveVerdict([fail(HUMAN_REVIEWER), pass(AGENT_REVIEWER)]).status, 'fail');
  assert.equal(effectiveVerdict([fail(AGENT_REVIEWER), pass(HUMAN_REVIEWER), fail(AGENT_REVIEWER)]).status, 'pass');
  assert.equal(effectiveVerdict([pass(AGENT_REVIEWER), fail(AGENT_REVIEWER)]).status, 'fail');
  assert.equal(effectiveVerdict(undefined), null);
  const {libraryRoot, storeRoot} = await createLibrary();
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  await approveComponent(libraryRoot, 'fan-header@1.0.0', {overrides: {polarization: [pass(AGENT_REVIEWER), fail(HUMAN_REVIEWER)]}});
  const result = await releaseComponent({libraryRoot, storeRoot}, 'fan-header@1.0.0');
  assert.equal(result.released, false);
  assert.deepEqual(gateOf(result, 'judgments').issues, ['polarization failed (human synthetic-user): SYNTHETIC ramp is on the wrong side']);
});

await test('Every verdict needs a reviewer stamp, a reason and cited golden renders', async () => {
  const {libraryRoot, storeRoot} = await createLibrary();
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  const files = ['golden/combo-0-mating_face.png'];
  await approveComponent(libraryRoot, 'fan-header@1.0.0', {overrides: {
    housingProfile: {status: 'pass', reason: 'SYNTHETIC', renderFiles: files},
    matingFace: {status: 'pass', reason: 'SYNTHETIC', reviewer: {type: 'robot', id: 'x', session: 'y'}, renderFiles: files},
    contactShape: {status: 'pass', reason: 'SYNTHETIC', reviewer: {type: 'agent', id: 'x'}, renderFiles: files},
    contactLayout: {status: 'pass', reason: ' ', reviewer: AGENT_REVIEWER, renderFiles: files},
    polarization: {status: 'pass', reason: 'SYNTHETIC', reviewer: AGENT_REVIEWER, renderFiles: ['golden/not-a-golden-render.png']}
  }});
  const issues = gateOf(await releaseComponent({libraryRoot, storeRoot}, 'fan-header@1.0.0'), 'judgments').issues;
  assert.deepEqual(issues, [
    'housingProfile: each verdict needs reviewer {type: human|agent, id, session}',
    'contactShape: each verdict needs reviewer {type: human|agent, id, session}',
    'contactLayout: each verdict needs status pass|fail|not_applicable and a reason',
    'polarization: cite the golden renders the verdict was made from',
    'matingFace: each verdict needs reviewer {type: human|agent, id, session}'
  ]);
});

await test('Only cavity and retention may be not applicable, plus contact judgments on mounts', async () => {
  const {libraryRoot, storeRoot} = await createLibrary();
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  await approveComponent(libraryRoot, 'fan-header@1.0.0', {overrides: {contactShape: {status: 'not_applicable', reason: 'SYNTHETIC', reviewer: AGENT_REVIEWER, renderFiles: ['golden/combo-0-oblique.png']}}});
  assert.deepEqual(gateOf(await releaseComponent({libraryRoot, storeRoot}, 'fan-header@1.0.0'), 'judgments').issues, ['contactShape cannot be not_applicable for this component']);
  await releaseFixtures({libraryRoot, storeRoot}, ['mount-hole@1.0.0']);
});

await test('Review and renders go stale when component.json or mating.mjs change', async () => {
  const {libraryRoot, storeRoot} = await createLibrary();
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  await approveComponent(libraryRoot, 'fan-header@1.0.0');
  const changed = fixture('fan-header@1.0.0');
  changed.component.keying = 'synthetic-ramp-v2';
  await writeComponent(libraryRoot, 'fan-header@1.0.0', changed);
  const result = await releaseComponent({libraryRoot, storeRoot}, 'fan-header@1.0.0');
  assert.match(gateOf(result, 'renders').issues.join(), /Golden renders are stale/);
  assert.match(gateOf(result, 'judgments').issues.join(), /review\.json is stale/);
});

await test('Tampered golden renders fail the renders gate', async () => {
  const {libraryRoot, storeRoot} = await createLibrary();
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  await approveComponent(libraryRoot, 'fan-header@1.0.0');
  const dir = componentDir(libraryRoot, 'fan-header@1.0.0');
  await writeFile(path.join(dir, 'golden', 'combo-0-oblique.png'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  const record = await readJson(path.join(dir, 'golden', 'renders.json'));
  record.renders[0].viewport = [512, 512];
  await writeFile(path.join(dir, 'golden', 'renders.json'), JSON.stringify(record));
  const issues = gateOf(await releaseComponent({libraryRoot, storeRoot}, 'fan-header@1.0.0'), 'renders').issues;
  assert.deepEqual(issues, [
    'Golden render golden/combo-0-mating_face.png is 256x256 but declares 512,512',
    'Golden render hash differs: golden/combo-0-oblique.png',
    'Golden render is not a PNG: golden/combo-0-oblique.png'
  ]);
});

await test('Component sources must resolve through the sources index to intact store bytes', async () => {
  const {libraryRoot, storeRoot} = await createLibrary();
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  await approveComponent(libraryRoot, 'fan-header@1.0.0');
  const index = await readJson(path.join(libraryRoot, 'sources', 'index.json'));
  await writeFile(openStore(storeRoot).pathFor(index.sources[0].sha256), 'tampered');
  assert.match(gateOf(await releaseComponent({libraryRoot, storeRoot}, 'fan-header@1.0.0'), 'sources').issues.join(), /Library source lib:synthetic-header-drawing: Store object .* does not match its hash/);
  await writeFile(path.join(libraryRoot, 'sources', 'index.json'), JSON.stringify({sources: []}));
  assert.deepEqual(gateOf(await releaseComponent({libraryRoot, storeRoot}, 'fan-header@1.0.0'), 'sources').issues, ['Library source lib:synthetic-header-drawing is not in library/sources/index.json']);
});

await test('Deprecating a released version makes it unusable and keeps its content hash', async () => {
  const {libraryRoot, storeRoot} = await createLibrary();
  await assert.rejects(deprecateComponent({libraryRoot}, 'fan-header@1.0.0', 'SYNTHETIC'), /Only a released version can be deprecated/);
  await releaseFixtures({libraryRoot, storeRoot}, ['fan-header@1.0.0']);
  await assert.rejects(deprecateComponent({libraryRoot}, 'fan-header@1.0.0', ' '), /Explain why/);
  const before = await resolveComponent({libraryRoot}, 'fan-header@1.0.0');
  assert.deepEqual(await deprecateComponent({libraryRoot}, 'fan-header@1.0.0', 'SYNTHETIC ramp moved in 1.0.1'), {deprecated: true, component: 'fan-header@1.0.0', reason: 'SYNTHETIC ramp moved in 1.0.1'});
  const after = await resolveComponent({libraryRoot}, 'fan-header@1.0.0');
  assert.equal(after.componentSha256, before.componentSha256);
  assert.equal(after.usable, false);
  assert.deepEqual(after.issues, ['fan-header@1.0.0 is deprecated; only released components can ship']);
});

await test('library_impact lists jobs pinning a version and jobs on other versions', async () => {
  const {jobsRoot} = await createLibrary();
  const pin = async (job, components) => {
    await mkdir(path.join(jobsRoot, job), {recursive: true});
    await writeFile(path.join(jobsRoot, job, 'build-manifest.json'), JSON.stringify({components}));
  };
  await pin('motherboard/board-a', [{ref: 'fan-header@1.0.0', componentSha256: 'a'.repeat(64)}, {ref: 'mount-hole@1.0.0', componentSha256: 'b'.repeat(64)}]);
  await pin('motherboard/board-b', [{ref: 'fan-header@0.9.0', componentSha256: 'c'.repeat(64)}]);
  await pin('fan/fan-c', [{ref: 'pin-header@1.0.0', componentSha256: 'd'.repeat(64)}]);
  await mkdir(path.join(jobsRoot, 'motherboard', 'no-manifest'), {recursive: true});
  assert.deepEqual(await libraryImpact({jobsRoot}, 'fan-header@1.0.0'), {
    component: 'fan-header@1.0.0',
    pinned: [{job: 'motherboard/board-a', componentSha256: 'a'.repeat(64)}],
    otherVersions: [{job: 'motherboard/board-b', ref: 'fan-header@0.9.0'}]
  });
});
```

- [ ] **Step 2: Add the approval and release helpers to the fixture**

In `test-library-fixture.mjs`, replace line 3:
```js
import {mkdtemp, mkdir, writeFile, symlink} from 'node:fs/promises';
```
with:
```js
import {mkdtemp, mkdir, writeFile, symlink, readFile} from 'node:fs/promises';
```

After the line `import {openStore} from './store.mjs';`, add:

```js
import {hash, json} from './job-files.mjs';
import {JUDGMENTS, componentDigest, renderGolden, releaseComponent} from './library.mjs';
```

Append to the end of the file:

```js
export const AGENT_REVIEWER = {type: 'agent', id: 'synthetic-reviewer', session: 'synthetic-session-1'};
export const HUMAN_REVIEWER = {type: 'human', id: 'synthetic-user', session: 'synthetic-spot-check-1'};

// Write review.json with one stamped verdict per judgment, citing every golden render of the current content.
// overrides: {judgmentName: verdict | verdict[]} replaces the default passing verdict.
export async function approveComponent(libraryRoot, ref, {reviewer = AGENT_REVIEWER, overrides = {}} = {}) {
  const [id, version] = ref.split('@');
  const dir = path.join(libraryRoot, 'components', id, version);
  const component = await json(path.join(dir, 'component.json'));
  const renders = await json(path.join(dir, 'golden', 'renders.json'));
  const mount = component.matingRole === 'mount';
  const notApplicable = mount ? ['cavity', 'retention', 'contactShape', 'contactLayout', 'polarization'] : ['cavity', 'retention'];
  const judgments = {};
  for (const name of JUDGMENTS) {
    judgments[name] = overrides[name] ?? {
      status: notApplicable.includes(name) ? 'not_applicable' : 'pass',
      reason: 'SYNTHETIC test verdict for ' + name,
      reviewer,
      renderFiles: renders.renders.map(r => r.file)
    };
  }
  const review = {componentSha256: componentDigest(component), matingSha256: hash(await readFile(path.join(dir, 'mating.mjs'))), judgments};
  await writeFile(path.join(dir, 'review.json'), JSON.stringify(review, null, 2) + '\n');
  return review;
}

// Render, approve (agent verdicts) and release synthetic components; throws when a release is refused.
export async function releaseFixtures({libraryRoot, storeRoot}, refs = Object.keys(FIXTURE_COMPONENTS)) {
  for (const ref of refs) {
    await renderGolden({libraryRoot}, ref);
    await approveComponent(libraryRoot, ref);
    const result = await releaseComponent({libraryRoot, storeRoot}, ref);
    if (!result.released) throw Error(ref + ' was not released: ' + result.issues.join('; '));
  }
}
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: `SyntaxError: The requested module './library.mjs' does not provide an export named 'JUDGMENTS'` (or `'renderGolden'`), no `PASS` lines, and exit code 1.

- [ ] **Step 4: Extend `library.mjs`**

In `library.mjs`, replace line 4:
```js
import {readFile, readdir, access} from 'node:fs/promises';
```
with:
```js
import {readFile, readdir, access, mkdir, writeFile} from 'node:fs/promises';
```

Replace line 7:
```js
import {hash, json} from './job-files.mjs';
```
with:
```js
import {hash, json, save} from './job-files.mjs';
import {openStore} from './store.mjs';
import {imageInfo} from './image-info.mjs';
import {rotateVector} from './transform.mjs';
import {interfaceViews} from './render.mjs';
```

Append to the end of the file:

```js
export const RENDER_MODES = ['mating_face', 'oblique', 'geometry_only'];
export const GOLDEN_VIEWPORT = [256, 256];
export const JUDGMENTS = ['housingProfile', 'cavity', 'contactShape', 'contactLayout', 'polarization', 'retention', 'matingFace'];
const MAY_BE_NOT_APPLICABLE = ['cavity', 'retention'];
const MOUNT_NOT_APPLICABLE = ['contactShape', 'contactLayout', 'polarization'];

const versionDir = (libraryRoot, ref) => {
  const {id, version} = parseRef(ref);
  return path.join(libraryRoot, 'components', id, version);
};

async function editableComponent(libraryRoot, ref) {
  const dir = versionDir(libraryRoot, ref);
  if (!await exists(path.join(dir, 'component.json'))) throw Error('Unknown library component ' + ref);
  if (await exists(path.join(dir, 'release.json'))) throw Error(ref + ' is released; released versions never change, so create a new version');
  return loadComponent(dir);
}

// Render mating_face, oblique and geometry_only for every golden combination from the exported GLB,
// write golden/combo-<n>-<mode>.png and golden/renders.json, and return the render records.
export async function renderGolden({libraryRoot}, ref) {
  const loaded = await editableComponent(libraryRoot, ref);
  const renders = [];
  await mkdir(path.join(loaded.dir, 'golden'), {recursive: true});
  for (const [index, params] of paramCombos(loaded.component).entries()) {
    const built = loaded.mating.build(structuredClone(params));
    const geometry = readGeometry(await exportGlb(built.object3d));
    const triangles = geometry.nodes.flatMap(n => geometry.triangles(n)).map(t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))}));
    for (const view of interfaceViews({triangles, normal: rotateVector(built.frame.quaternion, [0, 0, 1]), viewport: GOLDEN_VIEWPORT})) {
      const file = 'golden/combo-' + index + '-' + view.mode + '.png';
      await writeFile(path.join(loaded.dir, file), view.png);
      renders.push({params, mode: view.mode, file, sha256: hash(view.png), viewport: view.viewport, camera: view.camera, interfacePixels: view.interfacePixels});
    }
  }
  const record = {componentSha256: loaded.componentSha256, matingSha256: loaded.matingSha256, renders};
  await save(path.join(loaded.dir, 'golden', 'renders.json'), record);
  return {component: ref, file: 'golden/renders.json', renders};
}

// Gate 3: every combination has all three renders, as PNGs of the recorded size and hash, for the current content.
export async function goldenRenderIssues(loaded) {
  let record;
  try {
    record = await json(path.join(loaded.dir, 'golden', 'renders.json'));
  } catch {
    return {issues: ['golden/renders.json is missing; run component_render'], files: new Set()};
  }
  const issues = [], files = new Set();
  if (record.componentSha256 !== loaded.componentSha256 || record.matingSha256 !== loaded.matingSha256) issues.push('Golden renders are stale; run component_render again');
  for (const params of paramCombos(loaded.component)) {
    for (const mode of RENDER_MODES) {
      const entry = (record.renders ?? []).find(r => r.mode === mode && canonicalJson(r.params) === canonicalJson(params));
      if (!entry) {
        issues.push('Missing ' + mode + ' golden render for ' + JSON.stringify(params));
        continue;
      }
      if (typeof entry.file !== 'string' || !/^golden\/[\w.-]+\.png$/.test(entry.file)) {
        issues.push('Golden render path must be golden/<name>.png: ' + entry.file);
        continue;
      }
      let bytes;
      try {
        bytes = await readFile(path.join(loaded.dir, entry.file));
      } catch {
        issues.push('Missing golden render file ' + entry.file);
        continue;
      }
      const info = imageInfo(bytes);
      if (hash(bytes) !== entry.sha256) issues.push('Golden render hash differs: ' + entry.file);
      if (info?.format !== 'png') issues.push('Golden render is not a PNG: ' + entry.file);
      else if (info.width !== entry.viewport?.[0] || info.height !== entry.viewport?.[1]) issues.push('Golden render ' + entry.file + ' is ' + info.width + 'x' + info.height + ' but declares ' + entry.viewport);
      files.add(entry.file);
    }
  }
  return {issues, files};
}

// A judgment is one verdict or a list of verdicts. Any reviewer type satisfies a gate, but the latest human
// verdict takes precedence over agent verdicts.
export function effectiveVerdict(value) {
  const verdicts = Array.isArray(value) ? value : value ? [value] : [];
  return verdicts.findLast(v => v?.reviewer?.type === 'human') ?? verdicts.at(-1) ?? null;
}

export function verdictStampIssues(value, label) {
  const verdicts = Array.isArray(value) ? value : value ? [value] : [];
  if (!verdicts.length) return [label + ': no verdict'];
  const issues = [];
  for (const v of verdicts) {
    if (!['pass', 'fail', 'not_applicable'].includes(v?.status) || typeof v?.reason !== 'string' || !v.reason.trim()) issues.push(label + ': each verdict needs status pass|fail|not_applicable and a reason');
    const r = v?.reviewer;
    if (!['human', 'agent'].includes(r?.type) || typeof r?.id !== 'string' || !r.id.trim() || typeof r?.session !== 'string' || !r.session.trim()) issues.push(label + ': each verdict needs reviewer {type: human|agent, id, session}');
  }
  return issues;
}

// Gate 4: every judgment is stamped, not stale, and passes (or is justifiably not applicable) against golden renders.
export async function judgmentIssues(loaded, goldenFiles) {
  let review;
  try {
    review = await json(path.join(loaded.dir, 'review.json'));
  } catch {
    return ['review.json is missing; record a verdict for every judgment'];
  }
  const issues = [];
  if (review.componentSha256 !== loaded.componentSha256 || review.matingSha256 !== loaded.matingSha256) issues.push('review.json is stale: component.json or mating.mjs changed after review');
  const mount = loaded.component.matingRole === 'mount';
  for (const name of JUDGMENTS) {
    const value = review.judgments?.[name];
    const stamps = verdictStampIssues(value, name);
    if (stamps.length) {
      issues.push(...stamps);
      continue;
    }
    const verdict = effectiveVerdict(value);
    const naAllowed = MAY_BE_NOT_APPLICABLE.includes(name) || (mount && MOUNT_NOT_APPLICABLE.includes(name));
    if (verdict.status === 'fail') issues.push(name + ' failed (' + verdict.reviewer.type + ' ' + verdict.reviewer.id + '): ' + verdict.reason);
    else if (verdict.status === 'not_applicable' && !naAllowed) issues.push(name + ' cannot be not_applicable for this component');
    if (!Array.isArray(verdict.renderFiles) || !verdict.renderFiles.length || verdict.renderFiles.some(f => !goldenFiles.has(f))) issues.push(name + ': cite the golden renders the verdict was made from');
  }
  return issues;
}

// Gate 5 and the references gate: lib:<id> resolves through library/sources/index.json to store bytes with that hash.
export async function librarySources({libraryRoot, storeRoot}, ids) {
  const entries = new Map(), issues = [];
  let index = {sources: []};
  try {
    index = await json(path.join(libraryRoot, 'sources', 'index.json'));
  } catch {
    if (ids.length) issues.push('library/sources/index.json is missing or unreadable');
  }
  const store = openStore(storeRoot);
  for (const id of ids) {
    const entry = id.startsWith('lib:') ? (index.sources ?? []).find(s => s.id === id.slice(4)) : null;
    if (!entry) {
      issues.push('Library source ' + id + ' is not in library/sources/index.json');
      continue;
    }
    if (!entry.kind || !entry.title || !entry.locator || !['restricted', 'redistributable'].includes(entry.license)) {
      issues.push('Library source ' + id + ' needs kind, title, locator and license restricted|redistributable');
      continue;
    }
    try {
      await store.get(entry.sha256);
      entries.set(id, entry);
    } catch (e) {
      issues.push('Library source ' + id + ': ' + e.message);
    }
  }
  return {entries, issues};
}

// Run the five component gates and, when all pass, write release.json and mark the version released.
export async function releaseComponent({libraryRoot, storeRoot}, ref) {
  const loaded = await editableComponent(libraryRoot, ref);
  const gate = (id, issues) => ({id, status: issues.length ? 'fail' : 'pass', issues});
  const schema = [...validateComponent(loaded.component, parseRef(ref)), ...scanMatingSource(loaded.matingSource)];
  if (loaded.component.status !== 'candidate') schema.push('status is ' + loaded.component.status + '; set it to candidate when the version is ready for release');
  const golden = await goldenTest(loaded);
  const renders = await goldenRenderIssues(loaded);
  const sources = await librarySources({libraryRoot, storeRoot}, [...componentSources(loaded.component)]);
  const gates = [gate('schema', schema), gate('golden', golden.issues), gate('renders', renders.issues), gate('judgments', await judgmentIssues(loaded, renders.files)), gate('sources', sources.issues)];
  if (gates.some(g => g.status === 'fail')) return {released: false, component: ref, gates, issues: gates.flatMap(g => g.issues)};
  await save(path.join(loaded.dir, 'component.json'), {...loaded.component, status: 'released'});
  const files = {};
  for (const file of (await listFiles(loaded.dir)).filter(f => f !== 'component.json' && f !== 'release.json')) files[file] = hash(await readFile(path.join(loaded.dir, file)));
  const record = {
    schemaVersion: '1.0', component: ref, releasedAt: new Date().toISOString(),
    componentSha256: loaded.componentSha256, matingSha256: loaded.matingSha256,
    files, kernel: await kernelHashes(libraryRoot), threeRevision: THREE.REVISION,
    golden: golden.combos, sources: [...sources.entries].map(([id, entry]) => ({id, sha256: entry.sha256, license: entry.license}))
  };
  await save(path.join(loaded.dir, 'release.json'), record);
  return {released: true, component: ref, gates, release: record};
}

// Deprecation is a status change on a released version; every job pinning it then fails its library gate.
export async function deprecateComponent({libraryRoot}, ref, reason) {
  if (typeof reason !== 'string' || !reason.trim()) throw Error('Explain why the version is deprecated');
  const dir = versionDir(libraryRoot, ref);
  const component = await json(path.join(dir, 'component.json'));
  if (component.status !== 'released' || !await exists(path.join(dir, 'release.json'))) throw Error('Only a released version can be deprecated; ' + ref + ' is ' + component.status);
  await save(path.join(dir, 'component.json'), {...component, status: 'deprecated', deprecation: {reason}});
  return {deprecated: true, component: ref, reason};
}

// Jobs under jobsRoot/<kind>/<sku>/ whose build-manifest.json pins this component, exactly or at another version.
export async function libraryImpact({jobsRoot}, ref) {
  const {id} = parseRef(ref);
  const pinned = [], otherVersions = [];
  const dirs = async dir => (await readdir(dir, {withFileTypes: true}).catch(() => [])).filter(e => e.isDirectory()).map(e => path.join(dir, e.name)).sort();
  for (const kindDir of await dirs(jobsRoot)) {
    for (const jobDir of await dirs(kindDir)) {
      let manifest;
      try {
        manifest = await json(path.join(jobDir, 'build-manifest.json'));
      } catch {
        continue;
      }
      const job = path.relative(jobsRoot, jobDir).split(path.sep).join('/');
      for (const c of manifest.components ?? []) {
        if (c.ref === ref) pinned.push({job, componentSha256: c.componentSha256});
        else if (c.ref?.startsWith(id + '@')) otherVersions.push({job, ref: c.ref});
      }
    }
  }
  return {component: ref, pinned, otherVersions};
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: 29 `PASS` lines, then `29 store and library tests passed; all components and sources are synthetic.`, with exit code 0.

The test "A candidate releases end to end on agent verdicts alone" proves an agent can release a component without any human verdict. "The latest human verdict takes precedence over agent verdicts" proves that a human `fail` wins over an earlier agent `pass`.

- [ ] **Step 6: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs && node skills/pc-part-reconstruction/scripts/check-tiers.mjs
```
Expected: 58, 27, 23, 26, 29, 15 and 14 passed. Exit code 0.

- [ ] **Step 7: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/library.mjs skills/pc-part-reconstruction/scripts/test-library-fixture.mjs skills/pc-part-reconstruction/scripts/check-library.mjs
git commit -m "feat: release component versions through golden renders, stamped judgments and sources"
```

---

### Task 8: Component tools in the agent CLI

The four library tools act on a component version, so they take `component` instead of `job`. Their directories come from a third `context` argument to `executeTool`, never from tool input. In-process callers (tests and the Task 15 demo) pass temporary roots. The CLI passes nothing, so it always acts on the repository's `library/`, `store/` and `jobs/`.

**Files:**
- Modify: `skills/pc-part-reconstruction/scripts/agent-tools.mjs` (lines 9, 12, 28–29 and 71–72)
- Test: `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs` (lines 12, 32 and 172, and new tests)

**Interfaces:**
- Consumes:
  - `renderGolden`, `releaseComponent`, `deprecateComponent` and `libraryImpact` (Task 7).
  - `resolveRoots` (Task 1).
  - `createLibrary` and `approveComponent` from the fixture (Tasks 6 and 7).
- Produces, in `agent-tools.mjs`:
  - `export async function executeTool(name, input, context = {})`.
    - `context.roots` is `{libraryRoot?, storeRoot?, jobsRoot?, generatorsRoot?}` and goes through `resolveRoots`, so a missing root falls back to the repository directory.
    - Tasks 11 and 12 use the same `roots` for the job tools.
  - Four tool definitions:
    - `component_render {component}` returns the `renderGolden` result.
    - `component_release {component}` returns the `releaseComponent` result. A refusal is `released: false`, which the existing CLI rule turns into exit code 2.
    - `component_deprecate {component, reason}` returns the `deprecateComponent` result.
    - `library_impact {component}` returns the `libraryImpact` result.
  - The tool count goes from 15 to 19.

- [ ] **Step 1: Write the failing tests**

In `check-agent-tools.mjs`, line 32, replace `assert.equal(toolDefinitions.length,15);` with `assert.equal(toolDefinitions.length,19);`.

In line 172, replace `assert.equal(JSON.parse(run('agent-tools.mjs','list').out).tools.length,15)` with `assert.equal(JSON.parse(run('agent-tools.mjs','list').out).tools.length,19)`.

After line 12, `import {findings,readLedger,recordVerification} from './evidence-ledger.mjs';`, add:

```js
import {createLibrary,approveComponent} from './test-library-fixture.mjs';
```

Insert before the line `console.log(passed+' agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.');`:

```js
await test('Component tools render, release, deprecate and report impact with agent verdicts only', async () => {
  const roots = await createLibrary();
  const component = 'fan-header@1.0.0';
  const rendered = await executeTool('component_render', {component}, {roots});
  assert.equal(rendered.renders.length, 3);
  await approveComponent(roots.libraryRoot, component);
  const released = await executeTool('component_release', {component}, {roots});
  assert.equal(released.released, true, (released.issues ?? []).join('; '));
  assert.deepEqual(released.gates.map(g => g.status), ['pass', 'pass', 'pass', 'pass', 'pass']);
  assert.deepEqual(await executeTool('library_impact', {component}, {roots}), {component, pinned: [], otherVersions: []});
  assert.equal((await executeTool('component_deprecate', {component, reason: 'SYNTHETIC superseded'}, {roots})).deprecated, true);
});

await test('A refused component release returns released false, and the CLI reports tool errors with exit 1', async () => {
  const roots = await createLibrary();
  await executeTool('component_render', {component: 'pin-header@1.0.0'}, {roots});
  const refused = await executeTool('component_release', {component: 'pin-header@1.0.0'}, {roots});
  assert.equal(refused.released, false);
  assert.equal(refused.gates.find(g => g.id === 'judgments').status, 'fail');
  const call = (tool, input) => {
    try {
      return {status: 0, out: JSON.parse(execFileSync(process.execPath, [cli, 'call', tool, '--input', '-'], {input: JSON.stringify(input), encoding: 'utf8', stdio: 'pipe'}))};
    } catch (e) {
      return {status: e.status, out: JSON.parse(e.stdout)};
    }
  };
  const malformed = call('component_render', {component: 'pin-header'});
  assert.equal(malformed.status, 1);
  assert.match(malformed.out.error, /id@1\.2\.3/);
  const unknown = call('component_release', {component: 'synthetic-missing@1.0.0'});
  assert.equal(unknown.status, 1);
  assert.match(unknown.out.error, /Unknown library component synthetic-missing@1\.0\.0/);
});

await test('Library tools take no job or root arguments', async () => {
  await assert.rejects(executeTool('library_impact', {component: 'fan-header@1.0.0', job: '/tmp'}), /Unknown argument: job/);
  await assert.rejects(executeTool('component_release', {component: 'fan-header@1.0.0', libraryRoot: '/tmp'}), /Unknown argument: libraryRoot/);
  await assert.rejects(executeTool('component_deprecate', {component: 'fan-header@1.0.0'}), /Missing required argument: reason/);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` with `15 !== 19`, no `PASS` lines, and exit code 1.

- [ ] **Step 3: Add the component tools**

In `agent-tools.mjs`, after line 9, `import {parseGlb,contactEvidence} from './model-evidence.mjs';`, add:

```js
import {renderGolden,releaseComponent,deprecateComponent,libraryImpact} from './library.mjs';
import {resolveRoots} from './roots.mjs';
```

After line 12, `const job=str('Directory containing workflow.json; one exact SKU/revision per job');`, add:

```js
const component=str('Library component reference id@major.minor.patch');
```

Replace lines 28–29:
```js
 ['handoff_export','Return a portable evidence index and investigation state; hashes are not proof of truth',{job},['job']]
];
```
with:
```js
 ['handoff_export','Return a portable evidence index and investigation state; hashes are not proof of truth',{job},['job']],
 ['component_render','Render golden mating_face, oblique and geometry_only PNGs for every golden parameter combination of an unreleased library component version',{component},['component']],
 ['component_release','Run the component gates (schema, golden, renders, judgments, sources); only when all pass, write the version release record and mark it released',{component},['component']],
 ['component_deprecate','Mark a released component version deprecated; every job pinning it then fails its library gate',{component,reason:str('Why this version must no longer be used')},['component','reason']],
 ['library_impact','List jobs whose build-manifest.json pins this component version, and jobs pinning other versions of it',{component},['component']]
];
```

Replace lines 71–72:
```js
export async function executeTool(name,input){
 const tool=toolDefinitions.find(t=>t.name===name);if(!tool)throw Error('Unknown tool: '+name);validateInput(tool,input);
```
with:
```js
// Library tools act on a component version, not on a job directory.
const libraryTools = {
  component_render: (input, roots) => renderGolden(roots, input.component),
  component_release: (input, roots) => releaseComponent(roots, input.component),
  component_deprecate: (input, roots) => deprecateComponent(roots, input.component, input.reason),
  library_impact: (input, roots) => libraryImpact(roots, input.component)
};
// context.roots replaces the repository's library, store, jobs and generators directories. Only in-process
// callers (tests and the demo script) pass it; the CLI always uses the repository directories.
export async function executeTool(name,input,context={}){
 const tool=toolDefinitions.find(t=>t.name===name);if(!tool)throw Error('Unknown tool: '+name);validateInput(tool,input);
 const roots=resolveRoots(context.roots);
 if(libraryTools[name])return libraryTools[name](input,roots);
```

The CLI block at the end of the file is unchanged. It calls `executeTool(name, input)` with no context, and it already exits 2 when a result has `released: false`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: 61 `PASS` lines, then `61 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.`, with exit code 0.

- [ ] **Step 5: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs && node skills/pc-part-reconstruction/scripts/check-tiers.mjs
```
Expected: 61, 27, 23, 26, 29, 15 and 14 passed. Exit code 0.

- [ ] **Step 6: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
git commit -m "feat: expose component render, release, deprecate and impact as agent tools"
```

---

### Task 9: Shared generator assembly and the minimal motherboard generator

A generator turns `part.json` plus resolved components into the five job files. It is pure: it never reads the file system, and the same input gives the same bytes. `part_build` (Tasks 10 and 11) does the resolving. The motherboard generator here is deliberately minimal: a rectangular PCB body plus the placed instances. Kind rules and appearance come in Plan 3.

**Files:**
- Create: `generators/shared/part.mjs`
- Create: `generators/shared/assemble.mjs`
- Create: `generators/shared/contract.mjs`
- Create: `generators/motherboard/generate.mjs`
- Modify: `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs` (line 9, and appended fixtures)
- Test: `skills/pc-part-reconstruction/scripts/check-build.mjs` (new)

**Interfaces:**
- Consumes:
  - `THREE`, `group`, `box`, `material` and `mesh` from `library/kernel/geometry.mjs`, and `exportGlb` (Task 2).
  - `readGeometry` and `bounds` (Task 3), used by the test.
  - `loadComponent`, `componentSources` (Task 6) and `librarySources` (Task 7), used by the fixture.
  - `validateAsset` (`asset-contract.mjs`) and `contactEvidence` (`model-evidence.mjs`), both existing, used by the test.
- The `part.json` format for Plan 2:
  - `{schemaVersion: '1.0', identity: {kind, manufacturer, model, revision?, formFactor?}, extends: null}`
  - `body: {outlineMm: {width, depth, tier, sources}, thicknessMm: {value, tier, sources}}`
  - `inventory: {complete: boolean, sources}`
  - `instances: [{id, component: 'id@x.y.z', params?, label?, placement: {positionMm: [x, y, z], rotationDeg, side: 'top' | 'bottom'}, evidence: {position: {tier, sources, locator}, identity: {tier, sources, locator}}, pinout?: [{pos, function, direction}]}]`
  - `appearance`, `body.features` and `facts` are accepted and ignored.
  - Every `sources` list holds job source receipt IDs.
  - Board frame: millimetres, +Y is the top-side board normal, the top surface is `y = 0`, and the origin is a board corner.
- A resolved component, as generators receive it in the `components` map:
  - `{component, mating, componentSha256, matingSha256, releaseSha256, sources: [{id: 'lib:<id>', kind, title, locator, sha256, license}]}`
- The generator module contract, for every `generators/<kind>/generate.mjs`:
  - `export const generator = {id, version}`
  - `export async function generate({part, partSha256, sources, components}): Promise<{'model.glb', 'asset.json', 'inventory.json', 'model.json', 'build-manifest.json': Buffer}>`
  - `sources` are the job's source receipts from `workflow.json`: `[{id, kind, file, locator, url, view, sha256}]`.
  - It throws `part.json is invalid: <issues>`.
- Produces, in `generators/shared/part.mjs`:
  - `export const SIDES = ['top', 'bottom']`
  - `export function validatePart(part, {kind, sources, components}): string[]`
- Produces, in `generators/shared/assemble.mjs`:
  - `export function placementQuaternion(placement): THREE.Quaternion`: a turn about +Y, then a 180-degree flip about +X for the bottom side.
  - `export function assembleInstances({part, components}): {layer, instances}`
    - `layer` is the group `interfaces`.
    - Each instance is a group `instance:<id>` holding the built component, with its nodes renamed `<id>/<name>`, and an empty node `interface:<id>` at the mating frame. Its `extras` are `{featureType: 'interface', interfaceId, component, matingRole}`.
    - Contact meshes gain `extras.interfaceId`.
    - `instances` are `[{instance, resolved, params, built, expected, worldFrame: {positionMm, quaternion, outwardNormal}}]`.
  - `export const jsonBytes = (value) => Buffer`: pretty JSON with a final newline.
  - `export function buildManifest({generator, partSha256, part, sources, components, files})`, which returns `build-manifest.json`:
    - `{schemaVersion: '1.0', generator, part: {file: 'part.json', sha256}}`
    - `components: [{ref, componentSha256, matingSha256, releaseSha256}]`, sorted by ref
    - `sources: [{id, sha256}]`: the job receipts that `part.json` cites
    - `threeRevision`, and `outputs: {name: sha256}` for the other four files
- Produces, in `generators/shared/contract.mjs`:
  - `export function assetId(part): string`
  - `export function assetJson({part, sources, instances})`
  - `export function inventoryJson(part)`: `{complete, sourceIds, interfaces: [{id, component, sourceIds}]}`
  - `export function modelJson({generator})`: `{glb: 'model.glb', units: 'metres', layers: {appearance: ['body'], interfaces: ['interfaces']}, formatReport: 'format.json', generator}`
  - It throws `<id>: pinout must cover exactly the populated positions <list>`.
- How evidence tiers map to contract states:
  - Identity evidence at T1 or above is `verified`; T0 is `estimated`.
  - Frames and geometry are `nominal` when `min(shapeTier, position tier)` is at least T2, and `estimated` otherwise. They are never `verified`, because a generic component is not exact-part geometry (Deviation 4).
  - Library sources appear in `asset.json` as `{id: 'lib:<id>', url: 'lib:<id>', scope: 'generic_candidate', sha256, license}`.
- Produces, in `test-library-fixture.mjs`:
  - `SYNTHETIC_RECEIPTS`: four receipts (`manual`, `front`, `rear`, `side`) with placeholder hashes.
  - `syntheticPart()`: a 120 × 100 mm board with JHDR1 (a 2×5 `pin-header` with a pinout override), FAN1 (a `fan-header` placed at T0 from a photo), MH1 and the bottom-side MH2 (`mount-hole`).
  - `fixtureComponents({libraryRoot, storeRoot}, refs = all): Promise<Map<ref, resolved>>`: loads fixture components with their library sources and `releaseSha256: null`, for generator unit tests.

- [ ] **Step 1: Write the failing test file**

Create `skills/pc-part-reconstruction/scripts/check-build.mjs`:

```js
// Generator, build and part_build tests. Every part, component and source here is synthetic.
import assert from 'node:assert/strict';
import {validateAsset} from './asset-contract.mjs';
import {contactEvidence} from './model-evidence.mjs';
import {readGeometry, bounds} from './glb-reader.mjs';
import {createLibrary, fixtureComponents, syntheticPart, SYNTHETIC_RECEIPTS} from './test-library-fixture.mjs';
import {validatePart} from '../../../generators/shared/part.mjs';
import {placementQuaternion} from '../../../generators/shared/assemble.mjs';
import {generate, generator} from '../../../generators/motherboard/generate.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const near = (actual, expected, tolerance = 1e-9) => {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) <= tolerance, 'expected ' + expected + ' but got ' + actual));
};
const parsed = files => Object.fromEntries(Object.entries(files).filter(([name]) => name.endsWith('.json')).map(([name, bytes]) => [name, JSON.parse(bytes.toString('utf8'))]));
const roots = await createLibrary();
const components = await fixtureComponents(roots);
const build = (part = syntheticPart()) => generate({part, partSha256: 'f'.repeat(64), sources: SYNTHETIC_RECEIPTS, components});

await test('A valid synthetic part passes validation', async () => {
  assert.deepEqual(validatePart(syntheticPart(), {kind: 'motherboard', sources: SYNTHETIC_RECEIPTS, components}), []);
});

await test('Malformed part.json files are refused before anything is built', async () => {
  const issues = edit => {
    const part = syntheticPart();
    edit(part);
    return validatePart(part, {kind: 'motherboard', sources: SYNTHETIC_RECEIPTS, components}).join('; ');
  };
  assert.match(issues(p => (p.identity.kind = 'fan')), /identity\.kind must be motherboard/);
  assert.match(issues(p => (p.extends = 'jobs/motherboard/base')), /extends is not supported yet/);
  assert.match(issues(p => (p.body.outlineMm.width = 0)), /positive width and depth/);
  assert.match(issues(p => (p.body.thicknessMm.sources = ['unknown-photo'])), /cites unknown source receipt unknown-photo/);
  assert.match(issues(p => delete p.inventory), /inventory\.complete must be true or false/);
  assert.match(issues(p => (p.instances[1].id = 'JHDR1')), /duplicate instance id/);
  assert.match(issues(p => (p.instances[1].id = '../x')), /id must match/);
  assert.match(issues(p => (p.instances[1].component = 'fan-header@2.0.0')), /component fan-header@2\.0\.0 was not resolved/);
  assert.match(issues(p => (p.instances[1].placement.side = 'left')), /side top\|bottom/);
  assert.match(issues(p => (p.instances[1].evidence.position.tier = 'T5')), /evidence\.position\.tier must be one of/);
  assert.match(issues(p => (p.instances[1].pinout = [{pos: 1, function: 'ground', direction: 'reference'}])), /pinout override is only for pinoutRequired components without a static pinout/);
  assert.equal(syntheticPart().instances.length, 4);
  await assert.rejects(build({...syntheticPart(), schemaVersion: '2.0'}), /part\.json is invalid: part\.json schemaVersion must be 1\.0/);
});

await test('The motherboard generator writes five files, with identical bytes on every run', async () => {
  const first = await build();
  assert.deepEqual(Object.keys(first), ['model.glb', 'asset.json', 'inventory.json', 'model.json', 'build-manifest.json']);
  const again = await build();
  for (const name of Object.keys(first)) assert.deepEqual(again[name], first[name], name + ' differs between runs');
  assert.deepEqual(generator, {id: 'motherboard', version: '0.1.0'});
});

await test('The generated contract validates and every interface has its tagged contacts', async () => {
  const files = await build();
  const {['asset.json']: asset} = parsed(files);
  const result = validateAsset(asset);
  assert.equal(result.valid, true, result.errors.join('; '));
  const geometry = readGeometry(files['model.glb']);
  for (const i of asset.interfaces) {
    assert.ok(geometry.byName.has(i.nodeName), i.nodeName);
    const evidence = contactEvidence(geometry.gltf, i);
    assert.deepEqual(evidence.issues, [], i.id);
  }
  assert.deepEqual(asset.interfaces.map(i => i.id + ':' + i.contacts.populated.value), ['JHDR1:10', 'FAN1:4', 'MH1:0', 'MH2:0']);
});

await test('Evidence tiers map to contract states, and generic component geometry is never verified', async () => {
  const {['asset.json']: asset} = parsed(await build());
  const byId = Object.fromEntries(asset.interfaces.map(i => [i.id, i]));
  assert.equal(byId.JHDR1.identityStatus, 'verified');
  assert.deepEqual(byId.JHDR1.contacts.gender, {value: 'male_pin', status: 'verified', sourceIds: ['manual', 'lib:synthetic-header-drawing']});
  assert.equal(byId.JHDR1.contacts.pinout.status, 'verified');
  assert.deepEqual(byId.JHDR1.contacts.pinout.sourceIds, ['manual']);
  assert.equal(byId.JHDR1.frame.status, 'nominal');
  assert.equal(byId.JHDR1.geometry.status, 'nominal');
  assert.equal(byId.FAN1.frame.status, 'estimated');
  assert.deepEqual(byId.FAN1.frame.sourceIds, ['front']);
  assert.equal(byId.FAN1.polarization.code, 'synthetic-ramp');
  assert.equal(byId.MH1.contacts.gender.value, 'unknown');
  for (const i of asset.interfaces) {
    assert.notEqual(i.frame.status, 'verified');
    assert.notEqual(i.geometry.status, 'verified');
  }
  const lib = asset.sources.find(s => s.id === 'lib:synthetic-header-drawing');
  assert.equal(lib.scope, 'generic_candidate');
  assert.equal(lib.license, 'redistributable');
  assert.deepEqual(asset.sources.map(s => s.id), ['manual', 'front', 'side', 'lib:synthetic-header-drawing']);
});

await test('Instances sit at their placement, and bottom-side parts face down', async () => {
  const files = await build();
  const {['asset.json']: asset} = parsed(files);
  const byId = Object.fromEntries(asset.interfaces.map(i => [i.id, i]));
  near(byId.MH1.frame.positionMm, [5, 0, 5]);
  near(byId.MH1.insertion.outwardNormal, [0, 1, 0]);
  near(byId.MH2.frame.positionMm, [115, -1.6, 95]);
  near(byId.MH2.insertion.outwardNormal, [0, -1, 0]);
  near(byId.JHDR1.frame.positionMm, [20, 0, 15]);
  near(placementQuaternion({rotationDeg: 90, side: 'top'}).toArray(), [0, Math.SQRT1_2, 0, Math.SQRT1_2]);
  const geometry = readGeometry(files['model.glb']);
  const pin2 = geometry.nodes.find(n => n.extras.interfaceId === 'JHDR1' && n.extras.contactPosition === 2);
  assert.equal(pin2.name, 'JHDR1/pin2');
  const body = bounds(geometry.vertices(geometry.byName.get('body')));
  near([...body.min, ...body.max], [0, -0.0016, 0, 0.12, 0, 0.1], 1e-7);
});

await test('The build manifest pins the generator, part, components, cited sources and every output', async () => {
  const files = await build();
  const {['build-manifest.json']: manifest, ['model.json']: model, ['inventory.json']: inventory} = parsed(files);
  assert.deepEqual(manifest.generator, {id: 'motherboard', version: '0.1.0'});
  assert.deepEqual(manifest.part, {file: 'part.json', sha256: 'f'.repeat(64)});
  assert.deepEqual(manifest.components.map(c => c.ref), ['fan-header@1.0.0', 'mount-hole@1.0.0', 'pin-header@1.0.0']);
  assert.equal(manifest.components[0].componentSha256, components.get('fan-header@1.0.0').componentSha256);
  assert.deepEqual(manifest.sources.map(s => s.id), ['manual', 'front', 'side']);
  assert.deepEqual(Object.keys(manifest.outputs), ['model.glb', 'asset.json', 'inventory.json', 'model.json']);
  assert.equal(manifest.threeRevision, '180');
  assert.deepEqual(model.layers, {appearance: ['body'], interfaces: ['interfaces']});
  assert.equal(model.units, 'metres');
  assert.equal(inventory.complete, true);
  assert.deepEqual(inventory.interfaces.map(i => i.id), ['JHDR1', 'FAN1', 'MH1', 'MH2']);
});

await test('A pinout override must cover exactly the populated positions', async () => {
  const part = syntheticPart();
  part.instances[0].pinout.pop();
  await assert.rejects(build(part), /JHDR1: pinout must cover exactly the populated positions 1,2,3,4,5,6,7,8,9,10/);
});

console.log(passed + ' generator and build tests passed; all parts, components and sources are synthetic.');
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/generators/shared/part.mjs' imported from …/check-build.mjs`, no `PASS` lines, and exit code 1.

- [ ] **Step 3: Add the synthetic part and receipts to the fixture**

In `test-library-fixture.mjs`, replace line 9:
```js
import {JUDGMENTS, componentDigest, renderGolden, releaseComponent} from './library.mjs';
```
with:
```js
import {JUDGMENTS, componentDigest, renderGolden, releaseComponent, loadComponent, librarySources, componentSources} from './library.mjs';
```

Append to the end of the file:

```js
// SYNTHETIC job source receipts, in the shape part_build passes to generators. The hashes are placeholders;
// end-to-end tests attach real files instead.
export const SYNTHETIC_RECEIPTS = [
  {id: 'manual', kind: 'manufacturer_manual', file: 'references/synthetic-manual.pdf', locator: 'SYNTHETIC manual p.1', url: null, view: null, sha256: '1'.repeat(64)},
  {id: 'front', kind: 'manufacturer_photo', file: 'references/synthetic-front.png', locator: 'SYNTHETIC front photo', url: null, view: 'front', sha256: '2'.repeat(64)},
  {id: 'rear', kind: 'manufacturer_photo', file: 'references/synthetic-rear.png', locator: 'SYNTHETIC rear I/O photo', url: null, view: 'rear_io', sha256: '3'.repeat(64)},
  {id: 'side', kind: 'manufacturer_photo', file: 'references/synthetic-side.png', locator: 'SYNTHETIC side photo', url: null, view: 'side', sha256: '4'.repeat(64)}
];

// A SYNTHETIC motherboard: a parametric 2x5 header, a fixed 4-pin header placed from a photo (T0 position),
// and two contactless mounts, one on the bottom side. Every number is invented for software tests.
export function syntheticPart() {
  const evidence = positionTier => ({
    position: {tier: positionTier, sources: [positionTier === 'T0' ? 'front' : 'manual'], locator: positionTier === 'T0' ? 'SYNTHETIC front photo' : 'SYNTHETIC board drawing p.2'},
    identity: {tier: 'T1', sources: ['manual'], locator: 'SYNTHETIC connector table p.3'}
  });
  return {
    schemaVersion: '1.0',
    identity: {kind: 'motherboard', manufacturer: 'SYNTHETIC', model: 'SYNTHETIC test board', revision: null, formFactor: null},
    extends: null,
    body: {outlineMm: {width: 120, depth: 100, tier: 'T1', sources: ['manual']}, thicknessMm: {value: 1.6, tier: 'T0', sources: ['side']}},
    inventory: {complete: true, sources: ['manual']},
    instances: [
      {
        id: 'JHDR1', component: 'pin-header@1.0.0', params: {rows: 2, cols: 5},
        placement: {positionMm: [20, 0, 15], rotationDeg: 90, side: 'top'}, evidence: evidence('T2'),
        pinout: Array.from({length: 10}, (_, i) => ({pos: i + 1, function: i % 2 ? 'synthetic_signal_' + (i + 1) : 'ground', direction: i % 2 ? 'bidirectional' : 'reference'}))
      },
      {id: 'FAN1', component: 'fan-header@1.0.0', params: {}, placement: {positionMm: [60, 0, 20], rotationDeg: 0, side: 'top'}, evidence: evidence('T0')},
      {id: 'MH1', component: 'mount-hole@1.0.0', params: {}, placement: {positionMm: [5, 0, 5], rotationDeg: 0, side: 'top'}, evidence: evidence('T2')},
      {id: 'MH2', component: 'mount-hole@1.0.0', params: {}, placement: {positionMm: [115, -1.6, 95], rotationDeg: 0, side: 'bottom'}, evidence: evidence('T2')}
    ],
    facts: []
  };
}

// Load fixture components the way part_build resolves them, for generator unit tests.
export async function fixtureComponents({libraryRoot, storeRoot}, refs = Object.keys(FIXTURE_COMPONENTS)) {
  const components = new Map();
  for (const ref of refs) {
    const [id, version] = ref.split('@');
    const loaded = await loadComponent(path.join(libraryRoot, 'components', id, version));
    const {entries} = await librarySources({libraryRoot, storeRoot}, [...componentSources(loaded.component)]);
    components.set(ref, {...loaded, ref, releaseSha256: null, sources: [...entries].map(([sourceId, entry]) => ({...entry, id: sourceId}))});
  }
  return components;
}
```

- [ ] **Step 4: Implement `part.json` validation**

Create `generators/shared/part.mjs`:

```js
// part.json structure shared by every generator. Parameter values are checked against each component's
// declared params by part_build (library.mjs validateParams) before the generator runs.
export const SIDES = ['top', 'bottom'];
const TIERS = ['T0', 'T1', 'T2', 'T3'];
const INSTANCE_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

const finite3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const positive = v => Number.isFinite(v) && v > 0;

// sources: job receipts [{id, ...}]. components: Map ref -> resolved component ({component, mating, ...}).
export function validatePart(part, {kind, sources, components}) {
  const issues = [];
  const receiptIds = new Set(sources.map(s => s.id));
  const cited = (list, where) => {
    if (!Array.isArray(list) || !list.length) issues.push(where + ' needs at least one source receipt ID');
    else for (const id of list) if (!receiptIds.has(id)) issues.push(where + ' cites unknown source receipt ' + id);
  };
  const evidence = (value, where) => {
    if (!TIERS.includes(value?.tier)) issues.push(where + '.tier must be one of ' + TIERS.join(', '));
    cited(value?.sources, where + '.sources');
  };
  if (!part || typeof part !== 'object') return ['part.json must be an object'];
  if (part.schemaVersion !== '1.0') issues.push('part.json schemaVersion must be 1.0');
  if (part.identity?.kind !== kind) issues.push('identity.kind must be ' + kind);
  for (const key of ['manufacturer', 'model']) if (typeof part.identity?.[key] !== 'string' || !part.identity[key].trim()) issues.push('identity.' + key + ' is required');
  if (part.extends != null) issues.push('extends is not supported yet; it must be null');
  const outline = part.body?.outlineMm;
  if (!positive(outline?.width) || !positive(outline?.depth)) issues.push('body.outlineMm needs positive width and depth');
  evidence(outline, 'body.outlineMm');
  if (!positive(part.body?.thicknessMm?.value)) issues.push('body.thicknessMm.value must be positive');
  evidence(part.body?.thicknessMm, 'body.thicknessMm');
  if (typeof part.inventory?.complete !== 'boolean') issues.push('inventory.complete must be true or false');
  cited(part.inventory?.sources, 'inventory.sources');
  if (!Array.isArray(part.instances) || !part.instances.length) return [...issues, 'instances must list at least one placed component'];
  const ids = new Set();
  for (const [index, instance] of part.instances.entries()) {
    const where = 'instances[' + index + ']' + (instance?.id ? ' ' + instance.id : '');
    if (typeof instance?.id !== 'string' || !INSTANCE_ID.test(instance.id)) issues.push(where + ': id must match ' + INSTANCE_ID);
    else if (ids.has(instance.id)) issues.push(where + ': duplicate instance id');
    ids.add(instance?.id);
    const resolved = components.get(instance?.component);
    if (!resolved) issues.push(where + ': component ' + instance?.component + ' was not resolved');
    if (instance?.params !== undefined && (typeof instance.params !== 'object' || instance.params === null || Array.isArray(instance.params))) issues.push(where + ': params must be an object');
    const placement = instance?.placement;
    if (!finite3(placement?.positionMm) || !Number.isFinite(placement?.rotationDeg) || !SIDES.includes(placement?.side)) issues.push(where + ': placement needs positionMm [x, y, z], rotationDeg and side top|bottom');
    evidence(instance?.evidence?.position, where + ' evidence.position');
    evidence(instance?.evidence?.identity, where + ' evidence.identity');
    for (const key of ['position', 'identity']) if (typeof instance?.evidence?.[key]?.locator !== 'string' || !instance.evidence[key].locator.trim()) issues.push(where + ' evidence.' + key + '.locator is required');
    if (instance?.pinout !== undefined) {
      if (resolved && (!resolved.component.pinoutRequired || resolved.component.contacts?.pinout)) issues.push(where + ': a pinout override is only for pinoutRequired components without a static pinout');
      const pins = Array.isArray(instance.pinout) ? instance.pinout : [];
      if (!pins.length || pins.some(p => !Number.isInteger(p?.pos) || typeof p?.function !== 'string' || !p.function || typeof p?.direction !== 'string' || !p.direction)) issues.push(where + ': pinout entries need pos, function and direction');
      if (new Set(pins.map(p => p?.pos)).size !== pins.length) issues.push(where + ': pinout positions must be unique');
    }
  }
  return issues;
}
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `ERR_MODULE_NOT_FOUND` for `…/generators/shared/assemble.mjs`, and exit code 1.

- [ ] **Step 5: Implement assembly and the build manifest**

Create `generators/shared/assemble.mjs`:

```js
// Places component instances on a part, tags their contacts and records the build manifest.
// Board frame: millimetres, +Y is the board normal on the top side, the top surface is y = 0.
import {THREE, group} from '../../library/kernel/geometry.mjs';
import {createHash} from 'node:crypto';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Top-side parts turn about +Y. Bottom-side parts are first flipped 180 degrees about +X, so their +Y faces down.
export function placementQuaternion(placement) {
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(placement.rotationDeg));
  if (placement.side === 'bottom') turn.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI));
  return turn;
}

// Prefix every node name with the instance ID and tag contact meshes with interfaceId.
function tagInstance(object, id) {
  object.traverse(node => {
    node.name = id + '/' + (node.name || node.type.toLowerCase());
    if (node.userData?.featureType === 'contact') node.userData.interfaceId = id;
  });
}

// Build every instance. Each becomes a group 'instance:<id>' at its placement, holding the component geometry
// and an empty node 'interface:<id>' at the component's mating frame. Returns the 'interfaces' layer node
// and, per instance, what the contract needs: expected grid, built frame and the world mating frame in mm.
export function assembleInstances({part, components}) {
  const layer = group('interfaces');
  const instances = [];
  for (const instance of part.instances) {
    const resolved = components.get(instance.component);
    const params = instance.params ?? {};
    const built = resolved.mating.build(structuredClone(params));
    const expected = resolved.mating.expected(structuredClone(params));
    tagInstance(built.object3d, instance.id);
    const placed = new THREE.Group();
    placed.name = 'instance:' + instance.id;
    placed.position.fromArray(instance.placement.positionMm);
    placed.quaternion.copy(placementQuaternion(instance.placement));
    const frame = new THREE.Object3D();
    frame.name = 'interface:' + instance.id;
    frame.position.fromArray(built.frame.positionMm);
    frame.quaternion.fromArray(built.frame.quaternion);
    frame.userData = {featureType: 'interface', interfaceId: instance.id, component: instance.component, matingRole: resolved.component.matingRole};
    placed.add(built.object3d, frame);
    layer.add(placed);
    layer.updateMatrixWorld(true);
    const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
    frame.matrixWorld.decompose(position, quaternion, scale);
    const outwardNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion).normalize();
    instances.push({instance, resolved, params, built, expected, worldFrame: {positionMm: position.toArray(), quaternion: quaternion.toArray(), outwardNormal: outwardNormal.toArray()}});
  }
  return {layer, instances};
}

export const jsonBytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

// build-manifest.json: generator, part hash, pinned components, cited source hashes and every output hash.
export function buildManifest({generator, partSha256, part, sources, components, files}) {
  const cited = new Set();
  const collect = value => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
      if (key === 'sources' && Array.isArray(child)) child.forEach(id => cited.add(id));
      else collect(child);
    }
  };
  collect(part);
  return {
    schemaVersion: '1.0',
    generator,
    part: {file: 'part.json', sha256: partSha256},
    components: [...new Set(part.instances.map(i => i.component))].sort().map(ref => {
      const c = components.get(ref);
      return {ref, componentSha256: c.componentSha256, matingSha256: c.matingSha256, releaseSha256: c.releaseSha256};
    }),
    sources: sources.filter(s => cited.has(s.id)).map(s => ({id: s.id, sha256: s.sha256})),
    threeRevision: THREE.REVISION,
    outputs: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, sha256(bytes)]))
  };
}
```

- [ ] **Step 6: Implement the contract files**

Create `generators/shared/contract.mjs`:

```js
// Generated contract files: asset.json, inventory.json and model.json, from part.json, the pinned components
// and the assembled instances. Evidence tiers map to contract states deliberately:
//   identity evidence T1 or above (with job sources)  -> verified; T0 -> estimated
//   component geometry and frames from a standard or supplier drawing (instance tier T2+) -> nominal, never
//   verified: a generic component definition is not exact-part geometry. Below T2 -> estimated.
const TIERS = ['T0', 'T1', 'T2', 'T3'];
const tierIndex = tier => TIERS.indexOf(tier);
const identityState = tier => (tierIndex(tier) >= 1 ? 'verified' : 'estimated');
const geometryState = (shapeTier, placementTier) => (Math.min(tierIndex(shapeTier), tierIndex(placementTier)) >= 2 ? 'nominal' : 'estimated');

export function assetId(part) {
  return (part.identity.manufacturer + '-' + part.identity.model).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// lib: sources become contract sources with url 'lib:<id>', marked generic so they never count as exact-part evidence.
function librarySource(entry) {
  return {id: entry.id, kind: entry.kind, title: entry.title, locator: entry.locator, url: entry.id, scope: 'generic_candidate', sha256: entry.sha256, license: entry.license};
}

function pinoutOf({instance, resolved, expected}, status, sourceIds) {
  const pins = instance.pinout ?? (resolved.component.contacts?.pinout ?? []).map(p => ({pos: p.pos, function: p.function, direction: p.direction}));
  if (!pins.length) return {status: 'unknown', sourceIds: [], pins: []};
  const populated = expected.positions.map(p => p.position).sort((a, b) => a - b);
  const listed = pins.map(p => p.pos).sort((a, b) => a - b);
  if (JSON.stringify(listed) !== JSON.stringify(populated)) throw Error(instance.id + ': pinout must cover exactly the populated positions ' + populated.join(','));
  const pinSources = instance.pinout ? instance.evidence.identity.sources : sourceIds;
  return {status, sourceIds: pinSources, pins: pins.map(p => ({position: p.pos, function: p.function, direction: p.direction, sourceIds: pinSources}))};
}

function interfaceContract(placed) {
  const {instance, resolved, expected, worldFrame} = placed;
  const component = resolved.component;
  const mount = component.matingRole === 'mount';
  const libIds = resolved.sources.map(s => s.id);
  const identitySources = instance.evidence.identity.sources;
  const positionSources = instance.evidence.position.sources;
  const identity = identityState(instance.evidence.identity.tier);
  const geometry = geometryState(component.shapeTier, instance.evidence.position.tier);
  const withLib = [...identitySources, ...libIds];
  const geometrySources = geometry === 'nominal' ? [...positionSources, ...libIds] : positionSources;
  const total = expected.rows * expected.cols;
  const counted = value => ({value, status: identity, sourceIds: withLib});
  return {
    id: instance.id,
    nodeName: 'interface:' + instance.id,
    label: instance.label ?? component.family,
    family: component.family,
    component: instance.component,
    matingRole: component.matingRole,
    identityStatus: identity,
    sourceIds: identitySources,
    contacts: {
      gender: mount ? {value: 'unknown', status: 'unknown', sourceIds: []} : counted(component.gender),
      positions: counted(total),
      populated: counted(expected.populated),
      layout: {rows: expected.rows, columns: expected.cols, missingPositions: expected.missing, numbering: expected.numbering, status: identity, sourceIds: withLib},
      modeledCount: expected.populated,
      pin1: mount ? {status: 'unknown', sourceIds: []} : {localMm: expected.pin1Mm, status: identity, sourceIds: withLib},
      pinout: mount ? {status: 'unknown', sourceIds: [], pins: []} : pinoutOf(placed, identity, withLib)
    },
    polarization: mount ? {code: null, status: 'unknown', sourceIds: []} : {code: component.keying ?? 'none', status: identity, sourceIds: withLib},
    electrical: {},
    geometry: {
      status: geometry, complete: false, sourceIds: geometrySources, omittedFeatures: [],
      criticalDimensions: Object.entries(component.dimensions ?? {}).map(([name, d]) => ({name, value: d.value, unit: 'mm', status: geometry, toleranceMm: d.toleranceMm, sourceIds: geometry === 'nominal' ? [d.source] : positionSources}))
    },
    frame: {positionMm: worldFrame.positionMm, quaternion: worldFrame.quaternion, status: geometry, sourceIds: geometrySources},
    insertion: {outwardNormal: worldFrame.outwardNormal, status: geometry, sourceIds: geometrySources},
    keepOut: {status: 'unknown', sourceIds: [], volumes: []},
    checks: []
  };
}

export function assetJson({part, sources, instances}) {
  const cited = new Set([
    ...part.body.outlineMm.sources, ...part.body.thicknessMm.sources, ...part.inventory.sources,
    ...part.instances.flatMap(i => [...i.evidence.position.sources, ...i.evidence.identity.sources])
  ]);
  const jobSources = sources.filter(s => cited.has(s.id)).map(s => ({id: s.id, kind: s.kind, file: s.file, locator: s.locator, ...(s.url ? {url: s.url} : {}), ...(s.view ? {view: s.view} : {})}));
  const libSources = new Map();
  for (const placed of instances) for (const entry of placed.resolved.sources) libSources.set(entry.id, librarySource(entry));
  const body = part.body;
  const bodyState = tier => (tierIndex(tier) >= 2 ? 'nominal' : 'estimated');
  return {
    schemaVersion: '1.0',
    assetId: assetId(part),
    identity: {manufacturer: part.identity.manufacturer, model: part.identity.model, revision: part.identity.revision ?? null},
    coordinateFrame: {units: 'mm', handedness: 'right', up: '+Y board normal', origin: 'board corner, top surface'},
    sources: [...jobSources, ...[...libSources.values()].sort((a, b) => a.id.localeCompare(b.id))],
    dimensions: {
      width: {value: body.outlineMm.width, unit: 'mm', status: bodyState(body.outlineMm.tier), sourceIds: body.outlineMm.sources},
      depth: {value: body.outlineMm.depth, unit: 'mm', status: bodyState(body.outlineMm.tier), sourceIds: body.outlineMm.sources},
      thickness: {value: body.thicknessMm.value, unit: 'mm', status: bodyState(body.thicknessMm.tier), sourceIds: body.thicknessMm.sources}
    },
    interfaces: instances.map(interfaceContract),
    claims: {mechanicalFit: 'unknown', assemblyReady: false}
  };
}

export function inventoryJson(part) {
  return {complete: part.inventory.complete, sourceIds: part.inventory.sources, interfaces: part.instances.map(i => ({id: i.id, component: i.component, sourceIds: i.evidence.identity.sources}))};
}

export function modelJson({generator}) {
  return {glb: 'model.glb', units: 'metres', layers: {appearance: ['body'], interfaces: ['interfaces']}, formatReport: 'format.json', generator};
}
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `ERR_MODULE_NOT_FOUND` for `…/generators/motherboard/generate.mjs`, and exit code 1.

- [ ] **Step 7: Implement the motherboard generator**

Create `generators/motherboard/generate.mjs`:

```js
// Minimal motherboard generator: a rectangular PCB body plus placed component instances. No appearance yet.
// Pure: same inputs give the same bytes. part_build resolves components and source receipts beforehand.
import {box, material, mesh, group} from '../../library/kernel/geometry.mjs';
import {exportGlb} from '../shared/glb-export.mjs';
import {validatePart} from '../shared/part.mjs';
import {assembleInstances, buildManifest, jsonBytes} from '../shared/assemble.mjs';
import {assetId, assetJson, inventoryJson, modelJson} from '../shared/contract.mjs';

export const generator = {id: 'motherboard', version: '0.1.0'};

const solderMask = material('pcb-solder-mask', [0.05, 0.22, 0.12], 0, 0.6);

// input: {part, partSha256, sources: job receipts, components: Map ref -> resolved component}
// Returns the five output files as bytes, keyed by job-relative name.
export async function generate({part, partSha256, sources, components}) {
  const issues = validatePart(part, {kind: 'motherboard', sources, components});
  if (issues.length) throw Error('part.json is invalid: ' + issues.join('; '));
  const {width, depth} = part.body.outlineMm;
  const thickness = part.body.thicknessMm.value;
  const body = mesh('body', box([width, thickness, depth], [width / 2, -thickness / 2, depth / 2]), solderMask);
  const {layer, instances} = assembleInstances({part, components});
  const files = {
    'model.glb': await exportGlb(group(assetId(part), [body, layer])),
    'asset.json': jsonBytes(assetJson({part, sources, instances})),
    'inventory.json': jsonBytes(inventoryJson(part)),
    'model.json': jsonBytes(modelJson({generator}))
  };
  files['build-manifest.json'] = jsonBytes(buildManifest({generator, partSha256, part, sources, components, files}));
  return files;
}
```

- [ ] **Step 8: Run the test to verify it passes**

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 8 `PASS` lines, then `8 generator and build tests passed; all parts, components and sources are synthetic.`, with exit code 0.

- [ ] **Step 9: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs && node skills/pc-part-reconstruction/scripts/check-tiers.mjs && node skills/pc-part-reconstruction/scripts/check-build.mjs
```
Expected: 61, 27, 23, 26, 29, 15, 14 and 8 passed. Exit code 0.

- [ ] **Step 10: Commit**

```bash
git add generators/shared/part.mjs generators/shared/assemble.mjs generators/shared/contract.mjs generators/motherboard/generate.mjs skills/pc-part-reconstruction/scripts/test-library-fixture.mjs skills/pc-part-reconstruction/scripts/check-build.mjs
git commit -m "feat: generate a synthetic motherboard from part.json and pinned components"
```

---

### Task 10: Build resolution and the library, measured and rebuild gates

This task resolves a job's `part.json` against the library, runs the generator named in `workflow.json`, and checks the outputs on disk with three gates:
- **library**: every pinned component is a usable released version with intact sources.
- **measured**: contacts and frames are measured from `model.glb` and `asset.json` against each component's `expected()` and the part's placements.
- **rebuild**: regenerating gives the bytes on disk, and every output matches `build-manifest.json`.

The user's workflow is generate first, inspect after:
- A part may pin draft or candidate library components. They are built, so the model opens in the viewer, and the library gate fails, which blocks release.
- A part that pins a job-local component is refused by name, because job-local `mating.mjs` files cannot reach the kernel.

Every new gate has a bypass test that asserts failure: a moved contact, a rotated interface node, an edited `asset.json` frame, and a `part.json` changed without a rebuild.

**Files:**
- Modify: `skills/pc-part-reconstruction/scripts/measured-checks.mjs` (line 2, and an appended section)
- Create: `skills/pc-part-reconstruction/scripts/build-job.mjs` (Task 11 extends it)
- Modify: `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs` (imports, and appended helpers)
- Test: `skills/pc-part-reconstruction/scripts/check-build.mjs`

**Interfaces:**
- Consumes:
  - `fromTRS`, `multiply`, `quatFromAxisAngle`, `quatMultiply`, `scaleMatrix` and `distance` (Task 3).
  - `readGeometry` and `contactCentres` (Task 3).
  - `measureContactGrid` and `DEFAULT_TOLERANCE_MM` (Task 5).
  - `resolveComponent`, `componentSources`, `validateParams` and `contactTolerance` (Task 6), and `librarySources` (Task 7).
  - The generator module contract (Task 9).
  - `hash` and `confined` (`job-files.mjs`), `runWorkflow` (`workflow.mjs`), `updateWorkflow` (`evidence-ledger.mjs`) and `syntheticPng` (`test-fidelity-fixture.mjs`), all existing.
- A new `workflow.json` field for generated jobs: `build: {generator: '<id>'}`, which names `generators/<id>/generate.mjs`. Task 12 has `part_init` write it. Until then, the fixture sets it through `updateWorkflow`.
- Produces, in `measured-checks.mjs`:
  - `export const AXIS_TOLERANCE = 1e-5`
  - `export function placementMatrix(placement): mat4`: the board-frame placement, written independently of the generator's `placementQuaternion`. A test proves that the two agree.
  - `export function interfaceFrameMatrix(placement, frame): mat4`: the placement times the component frame.
  - `export function compareFrames(actual, expected, toleranceMm, label): string[]`. The messages are:
    - `<label> is <d> mm from its expected position (tolerance <t> mm)`
    - `<label> is rotated away from its expected orientation`
  - `export function rebuildIssues({rebuilt, current, manifestOutputs}): {issues: string[], tampered: boolean}`
- Produces, in `build-job.mjs`:
  - `export const PART_FILE = 'part.json'` and `export const BUILD_OUTPUTS = ['model.glb', 'asset.json', 'inventory.json', 'model.json', 'build-manifest.json']`
  - `export async function loadGenerator(generatorsRoot, id): module`
  - `export async function resolveBuild(root, state, roots): {generator, part, partSha256, sources, components, libraryIssues}`. It throws:
    - `Cannot build <ref>: it is a job-local component; promote it to library/components to build`
    - `Unknown component <ref>`
    - `part.json is missing or unreadable: …`
    - `part.json is not valid JSON: …`
    - `part.json params are invalid: <id>: <issue>; …`
    - `workflow.json build.generator must name a generator directory`
  - `export async function generateJob(root, state, roots): {files: {name: Buffer}, resolved}`
  - `export async function buildGates(root, state, roots): {gates, measured, resolved}`. It never throws.
    - `gates` is `[{id: 'library' | 'measured' | 'rebuild', status, issues, integrityError?}]`. `integrityError: true` is set on the rebuild gate when an output no longer matches `build-manifest.json`.
    - `measured` is `{<instance id>: {contacts: 'pass' | 'fail', frames: 'pass' | 'fail'}}`. Task 12 uses it for tiers.
    - When the build cannot run, all three gates fail with the reason.
  - `roots` is a resolved `{libraryRoot, storeRoot, jobsRoot, generatorsRoot}` from `resolveRoots`.
- Produces, in `test-library-fixture.mjs`:
  - `createBuildJob({jobsRoot}, {part = syntheticPart()} = {}): Promise<job dir>`. The job sits under `jobsRoot/motherboard/`, is initialised through `runWorkflow`, has the four synthetic receipts attached, and has `part.json` and `build.generator` set.
  - `rewriteGlb(bytes, edit: (gltf) => void): Buffer`: replaces the JSON chunk and keeps the BIN chunk.

- [ ] **Step 1: Write the failing tests**

In `check-build.mjs`, after line 2, `import assert from 'node:assert/strict';`, add:

```js
import {readFile, writeFile, access, unlink} from 'node:fs/promises';
import path from 'node:path';
```

Replace line 6:
```js
import {createLibrary, fixtureComponents, syntheticPart, SYNTHETIC_RECEIPTS} from './test-library-fixture.mjs';
```
with:
```js
import {createLibrary, fixtureComponents, syntheticPart, SYNTHETIC_RECEIPTS, FIXTURE_COMPONENTS, releaseFixtures, createBuildJob, rewriteGlb, writeComponent} from './test-library-fixture.mjs';
```

After the line `import {generate, generator} from '../../../generators/motherboard/generate.mjs';`, add:

```js
import {resolveRoots} from './roots.mjs';
import {deprecateComponent} from './library.mjs';
import {BUILD_OUTPUTS, buildGates, generateJob} from './build-job.mjs';
import {placementMatrix} from './measured-checks.mjs';
import {fromTRS, quatFromAxisAngle, quatMultiply} from './transform.mjs';
```

Insert before the line `console.log(passed + ' generator and build tests passed; all parts, components and sources are synthetic.');`:

```js
const released = resolveRoots(await createLibrary());
await releaseFixtures(released);
const stateOf = async job => JSON.parse(await readFile(path.join(job, 'workflow.json'), 'utf8'));
const writeOutputs = async (job, files) => {
  for (const [name, bytes] of Object.entries(files)) await writeFile(path.join(job, name), bytes);
};
const gatesOf = async (job, roots = released) => buildGates(job, await stateOf(job), roots);
const statuses = result => result.gates.map(g => g.id + ':' + g.status);
const issuesOf = (result, id) => result.gates.find(g => g.id === id).issues.join('; ');
// A job built and written the way part_build will write it (Task 11).
const builtJob = async (roots = released, options) => {
  const job = await createBuildJob(roots, options);
  await writeOutputs(job, (await generateJob(job, await stateOf(job), roots)).files);
  return job;
};
const editGlb = async (job, edit) => {
  const file = path.join(job, 'model.glb');
  await writeFile(file, rewriteGlb(await readFile(file), edit));
};

await test('The measured placement agrees with the generator placement for every side and rotation', async () => {
  for (const side of ['top', 'bottom']) for (const rotationDeg of [0, 33, 90, 180, 270]) {
    const placement = {positionMm: [1, 2, 3], rotationDeg, side};
    near(placementMatrix(placement), fromTRS([1, 2, 3], placementQuaternion(placement).toArray()), 1e-12);
  }
});

await test('A built job with released components passes its library, measured and rebuild gates', async () => {
  const job = await createBuildJob(released);
  const {files} = await generateJob(job, await stateOf(job), released);
  assert.deepEqual(Object.keys(files), BUILD_OUTPUTS);
  await writeOutputs(job, files);
  const result = await gatesOf(job);
  assert.deepEqual(statuses(result), ['library:pass', 'measured:pass', 'rebuild:pass'], JSON.stringify(result.gates));
  const both = {contacts: 'pass', frames: 'pass'};
  assert.deepEqual(result.measured, {JHDR1: both, FAN1: both, MH1: both, MH2: both});
  const manifest = JSON.parse(files['build-manifest.json']);
  assert.ok(manifest.components.every(c => /^[0-9a-f]{64}$/.test(c.releaseSha256)));
  assert.deepEqual(manifest.sources.map(s => s.id), ['manual', 'front', 'side']);
});

await test('A part may pin a candidate component: it builds and writes outputs, and only the library gate fails', async () => {
  const partial = resolveRoots(await createLibrary());
  await releaseFixtures(partial, ['fan-header@1.0.0', 'mount-hole@1.0.0']);
  const job = await builtJob(partial);
  for (const name of BUILD_OUTPUTS) await access(path.join(job, name));
  const manifest = JSON.parse(await readFile(path.join(job, 'build-manifest.json'), 'utf8'));
  assert.equal(manifest.components.find(c => c.ref === 'pin-header@1.0.0').releaseSha256, null);
  const result = await gatesOf(job, partial);
  assert.deepEqual(statuses(result), ['library:fail', 'measured:pass', 'rebuild:pass']);
  assert.equal(issuesOf(result, 'library'), 'pin-header@1.0.0 is candidate; only released components can ship');
  await deprecateComponent(partial, 'fan-header@1.0.0', 'SYNTHETIC superseded');
  assert.match(issuesOf(await gatesOf(job, partial), 'library'), /fan-header@1\.0\.0 is deprecated; only released components can ship/);
});

await test('A job-local component is refused by name, and every build gate reports why', async () => {
  const part = syntheticPart();
  part.instances[1].component = 'local-fan@1.0.0';
  const job = await createBuildJob(released, {part});
  const local = structuredClone(FIXTURE_COMPONENTS['fan-header@1.0.0']);
  local.component = {...local.component, id: 'local-fan', status: 'draft'};
  await writeComponent(job, 'local-fan@1.0.0', local);
  const refusal = /Cannot build local-fan@1\.0\.0: it is a job-local component; promote it to library\/components to build/;
  await assert.rejects(generateJob(job, await stateOf(job), released), refusal);
  const result = await gatesOf(job);
  assert.deepEqual(statuses(result), ['library:fail', 'measured:fail', 'rebuild:fail']);
  for (const gate of result.gates) assert.match(gate.issues[0], refusal);
});

await test('Moving a contact in model.glb fails the measured gate and is an integrity error', async () => {
  const job = await builtJob();
  await editGlb(job, gltf => {
    const pin = gltf.nodes.find(n => n.name === 'JHDR1/pin3');
    pin.translation = (pin.translation ?? [0, 0, 0]).map((v, axis) => (axis === 0 ? v + 0.0005 : v));
  });
  const result = await gatesOf(job);
  assert.deepEqual(statuses(result), ['library:pass', 'measured:fail', 'rebuild:fail']);
  assert.match(issuesOf(result, 'measured'), /JHDR1 contacts: Contact 3 is 0\.5000 mm from its grid cell/);
  assert.deepEqual(result.measured.JHDR1, {contacts: 'fail', frames: 'pass'});
  assert.equal(result.gates[2].integrityError, true);
  assert.match(issuesOf(result, 'rebuild'), /model\.glb does not match its hash in build-manifest\.json; it was changed outside part_build/);
});

await test('A rotated interface node or a moved asset.json frame fails the frames check', async () => {
  const job = await builtJob();
  const glb = await readFile(path.join(job, 'model.glb'));
  await editGlb(job, gltf => {
    const node = gltf.nodes.find(n => n.name === 'interface:FAN1');
    node.rotation = quatMultiply(node.rotation ?? [0, 0, 0, 1], quatFromAxisAngle([0, 1, 0], 1));
  });
  let result = await gatesOf(job);
  assert.match(issuesOf(result, 'measured'), /FAN1 frame: interface:FAN1 is rotated away from its expected orientation/);
  assert.deepEqual(result.measured.FAN1, {contacts: 'pass', frames: 'fail'});
  await writeFile(path.join(job, 'model.glb'), glb);
  const asset = JSON.parse(await readFile(path.join(job, 'asset.json'), 'utf8'));
  asset.interfaces.find(i => i.id === 'FAN1').frame.positionMm[0] += 1;
  await writeFile(path.join(job, 'asset.json'), JSON.stringify(asset, null, 2) + '\n');
  result = await gatesOf(job);
  assert.equal(issuesOf(result, 'measured'), 'FAN1 frame: asset.json frame is 1.0000 mm from its expected position (tolerance 0.01 mm)');
  assert.equal(result.gates[2].integrityError, true);
  assert.match(issuesOf(result, 'rebuild'), /asset\.json does not match its hash in build-manifest\.json/);
});

await test('Editing part.json without part_build fails only the rebuild gate, as stale rather than tampered', async () => {
  const job = await builtJob();
  const part = JSON.parse(await readFile(path.join(job, 'part.json'), 'utf8'));
  part.instances[1].label = 'SYNTHETIC relabelled fan header';
  await writeFile(path.join(job, 'part.json'), JSON.stringify(part, null, 2) + '\n');
  const result = await gatesOf(job);
  assert.deepEqual(statuses(result), ['library:pass', 'measured:pass', 'rebuild:fail']);
  assert.equal(result.gates[2].integrityError, undefined);
  const issues = result.gates[2].issues;
  assert.equal(issues[0], 'part.json changed after the last part_build; run part_build');
  assert.ok(issues.includes('Regenerating asset.json gives different bytes than the current file; run part_build'), issues.join('; '));
});

await test('Missing outputs, a bad generator name and invalid params are reported by the gates, never thrown', async () => {
  const job = await builtJob();
  await unlink(path.join(job, 'model.glb'));
  let result = await gatesOf(job);
  assert.equal(issuesOf(result, 'measured'), 'model.glb is missing; run part_build');
  assert.match(issuesOf(result, 'rebuild'), /model\.glb is missing; run part_build/);
  const state = await stateOf(job);
  result = await buildGates(job, {...state, build: {generator: '../motherboard'}}, released);
  assert.deepEqual(result.gates.map(g => g.issues[0]), Array(3).fill('workflow.json build.generator must name a generator directory'));
  const part = JSON.parse(await readFile(path.join(job, 'part.json'), 'utf8'));
  part.instances[0].params = {rows: 3, cols: 5};
  await writeFile(path.join(job, 'part.json'), JSON.stringify(part, null, 2) + '\n');
  await assert.rejects(generateJob(job, state, released), /part\.json params are invalid: JHDR1: Param rows must be one of 1, 2/);
  assert.match(issuesOf(await gatesOf(job), 'library'), /part\.json params are invalid/);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/scripts/build-job.mjs' imported from …/check-build.mjs`, no `PASS` lines, and exit code 1.

- [ ] **Step 3: Add the build-job fixture helpers**

In `test-library-fixture.mjs`, after line 9 (the `./library.mjs` import), add:

```js
import {runWorkflow} from './workflow.mjs';
import {updateWorkflow} from './evidence-ledger.mjs';
import {syntheticPng} from './test-fidelity-fixture.mjs';
```

Append to the end of the file:

```js
// Bytes for each SYNTHETIC receipt: a text stand-in for the manual and labelled synthetic PNGs for the photos.
const receiptBytes = receipt => (receipt.kind === 'manufacturer_photo' ? syntheticPng(32, 32, receipt.id) : Buffer.from('SYNTHETIC ' + receipt.id + ' for software tests; not real hardware'));

// A SYNTHETIC build job under jobsRoot/motherboard/: initialised and with its receipts attached through the
// workflow, part.json written, and workflow.json build.generator set. Nothing is built yet.
export async function createBuildJob({jobsRoot}, {part = syntheticPart()} = {}) {
  await mkdir(path.join(jobsRoot, 'motherboard'), {recursive: true});
  const job = await mkdtemp(path.join(jobsRoot, 'motherboard', 'synthetic-board-'));
  await runWorkflow('init', job, {kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC test board'});
  await mkdir(path.join(job, 'references'));
  for (const receipt of SYNTHETIC_RECEIPTS) {
    await writeFile(path.join(job, receipt.file), receiptBytes(receipt));
    await runWorkflow('attach-source', job, {id: receipt.id, kind: receipt.kind, file: receipt.file, locator: receipt.locator, view: receipt.view ?? undefined});
  }
  await writeFile(path.join(job, 'part.json'), JSON.stringify(part, null, 2) + '\n');
  await updateWorkflow(job, state => {
    state.build = {generator: 'motherboard'};
  });
  return job;
}

// Replace the JSON chunk of a GLB and keep its BIN chunk, for tamper tests.
export function rewriteGlb(bytes, edit) {
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8'));
  edit(gltf);
  let text = Buffer.from(JSON.stringify(gltf));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const rest = bytes.subarray(20 + jsonLength);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + text.length + rest.length, 8);
  header.writeUInt32LE(text.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([header, text, rest]);
}
```

- [ ] **Step 4: Add placement, frame and rebuild checks**

In `measured-checks.mjs`, replace line 2:
```js
import {IDENTITY, distance, transformPoint} from './transform.mjs';
```
with:
```js
import {IDENTITY, distance, fromTRS, multiply, quatFromAxisAngle, quatMultiply, transformPoint} from './transform.mjs';
```

Append to the end of the file:

```js
// Rotation tolerance for frame checks: the largest allowed difference between unit axis vectors
// (about 0.0006 degrees), above the float32 rounding of GLB transforms.
export const AXIS_TOLERANCE = 1e-5;

// Placement of an instance in the board frame (mm). Top-side parts turn about +Y; bottom-side parts are
// flipped 180 degrees about +X first. Generators place parts the same way, with their own code.
export function placementMatrix(placement) {
  let rotation = quatFromAxisAngle([0, 1, 0], placement.rotationDeg);
  if (placement.side === 'bottom') rotation = quatMultiply(rotation, quatFromAxisAngle([1, 0, 0], 180));
  return fromTRS(placement.positionMm, rotation);
}

// Expected board-frame transform of an interface node: the placement, then the component's mating frame.
export function interfaceFrameMatrix(placement, frame) {
  return multiply(placementMatrix(placement), fromTRS(frame.positionMm, frame.quaternion));
}

// Compare two rigid transforms in mm: origins within toleranceMm, rotation axes within AXIS_TOLERANCE.
export function compareFrames(actual, expected, toleranceMm, label) {
  const issues = [];
  const offset = distance([actual[12], actual[13], actual[14]], [expected[12], expected[13], expected[14]]);
  if (offset > toleranceMm) issues.push(label + ' is ' + offset.toFixed(4) + ' mm from its expected position (tolerance ' + toleranceMm + ' mm)');
  for (let column = 0; column < 3; column++) {
    const axis = m => [m[column * 4], m[column * 4 + 1], m[column * 4 + 2]];
    if (distance(axis(actual), axis(expected)) > AXIS_TOLERANCE) {
      issues.push(label + ' is rotated away from its expected orientation');
      break;
    }
  }
  return issues;
}

// Rebuild check. rebuilt and current map output names to sha256 (current null when the file is missing);
// manifestOutputs is build-manifest.json "outputs", or null when there is no readable manifest.
// tampered is true when an output on disk no longer matches the manifest part_build wrote with it.
export function rebuildIssues({rebuilt, current, manifestOutputs}) {
  const issues = [];
  let tampered = false;
  for (const [name, digest] of Object.entries(rebuilt)) {
    if (!current[name]) {
      issues.push(name + ' is missing; run part_build');
      continue;
    }
    if (name !== 'build-manifest.json' && manifestOutputs && manifestOutputs[name] !== current[name]) {
      tampered = true;
      issues.push(name + ' does not match its hash in build-manifest.json; it was changed outside part_build');
    }
    if (current[name] !== digest) issues.push('Regenerating ' + name + ' gives different bytes than the current file; run part_build');
  }
  return {issues, tampered};
}
```

How the rebuild gate tells the two kinds of failure apart:
- **Stale:** the outputs match `build-manifest.json` but not a fresh generation. Something they depend on changed: `part.json`, a component or a generator. The fix is `part_build`.
- **Tampered:** an output no longer matches the manifest that `part_build` wrote with it, so it was edited by hand. This sets `integrityError`, which Task 12 routes to `needs_review`.

- [ ] **Step 5: Implement `build-job.mjs`**

Create `skills/pc-part-reconstruction/scripts/build-job.mjs`:

```js
// Generated jobs: resolve part.json against the library, run the job's generator, and check the outputs on disk.
// A part may pin draft or candidate library components. They are built, so the model can be inspected, but the
// library gate fails, which blocks release. Job-local components are never built.
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {hash, confined} from './job-files.mjs';
import {resolveComponent, componentSources, librarySources, validateParams, contactTolerance} from './library.mjs';
import {readGeometry, contactCentres} from './glb-reader.mjs';
import {fromTRS, scaleMatrix} from './transform.mjs';
import {DEFAULT_TOLERANCE_MM, measureContactGrid, placementMatrix, interfaceFrameMatrix, compareFrames, rebuildIssues} from './measured-checks.mjs';

export const PART_FILE = 'part.json';
export const BUILD_OUTPUTS = ['model.glb', 'asset.json', 'inventory.json', 'model.json', 'build-manifest.json'];
const GENERATOR_ID = /^[a-z0-9][a-z0-9-]*$/;

// generators/<id>/generate.mjs must export generator {id, version} and generate(input).
export async function loadGenerator(generatorsRoot, id) {
  if (typeof id !== 'string' || !GENERATOR_ID.test(id)) throw Error('workflow.json build.generator must name a generator directory');
  const file = path.join(generatorsRoot, id, 'generate.mjs');
  let module;
  try {
    module = await import(pathToFileURL(file).href);
  } catch (e) {
    throw Error('Cannot load generator ' + id + ': ' + e.message);
  }
  if (module.generator?.id !== id || typeof module.generate !== 'function') throw Error('Generator ' + id + ' must export generator {id: "' + id + '", version} and generate()');
  return module;
}

// Everything a generator needs, resolved from the job and the library. Throws when the build cannot run.
// Problems that only block release (a component that is not released, a stale release record, a missing
// library source) are returned as libraryIssues.
export async function resolveBuild(root, state, roots) {
  const generator = await loadGenerator(roots.generatorsRoot, state.build?.generator);
  let partBytes;
  try {
    partBytes = await readFile(await confined(root, PART_FILE));
  } catch (e) {
    throw Error('part.json is missing or unreadable: ' + e.message);
  }
  let part;
  try {
    part = JSON.parse(partBytes.toString('utf8'));
  } catch (e) {
    throw Error('part.json is not valid JSON: ' + e.message);
  }
  const instances = Array.isArray(part?.instances) ? part.instances : [];
  const refs = [...new Set(instances.map(i => i?.component).filter(ref => typeof ref === 'string'))].sort();
  const components = new Map();
  const libraryIssues = [];
  for (const ref of refs) {
    const resolved = await resolveComponent({libraryRoot: roots.libraryRoot, jobRoot: root}, ref);
    if (resolved.origin === 'job') throw Error('Cannot build ' + ref + ': it is a job-local component; promote it to library/components to build');
    const sources = await librarySources(roots, [...componentSources(resolved.component)]);
    libraryIssues.push(...resolved.issues, ...sources.issues.map(issue => ref + ': ' + issue));
    components.set(ref, {...resolved, sources: [...sources.entries].map(([id, entry]) => ({...entry, id}))});
  }
  const paramIssues = [];
  for (const instance of instances) {
    const resolved = components.get(instance?.component);
    if (resolved) paramIssues.push(...validateParams(resolved.component, instance.params ?? {}).map(issue => instance.id + ': ' + issue));
  }
  if (paramIssues.length) throw Error('part.json params are invalid: ' + paramIssues.join('; '));
  return {generator, part, partSha256: hash(partBytes), sources: state.sources ?? [], components, libraryIssues};
}

// Run the generator. Returns the output bytes by name, and the resolution they came from.
export async function generateJob(root, state, roots) {
  const resolved = await resolveBuild(root, state, roots);
  const files = await resolved.generator.generate({part: resolved.part, partSha256: resolved.partSha256, sources: resolved.sources, components: resolved.components});
  const names = Object.keys(files ?? {}).sort();
  if (JSON.stringify(names) !== JSON.stringify([...BUILD_OUTPUTS].sort())) throw Error('Generator ' + resolved.generator.generator.id + ' must return exactly ' + BUILD_OUTPUTS.join(', '));
  return {files, resolved};
}

async function currentBytes(root, name) {
  try {
    return await readFile(await confined(root, name));
  } catch {
    return null;
  }
}

const parseJson = bytes => {
  try {
    return bytes ? JSON.parse(bytes.toString('utf8')) : null;
  } catch {
    return null;
  }
};

// Contacts and frames for every instance, measured from model.glb and asset.json on disk.
function measureInstances({resolved, glb, asset}) {
  const issues = [];
  const byInterface = {};
  let geometry = null;
  try {
    geometry = readGeometry(glb);
  } catch (e) {
    issues.push('model.glb cannot be read: ' + e.message);
  }
  const contract = new Map((asset?.interfaces ?? []).map(i => [i.id, i]));
  for (const instance of resolved.part.instances) {
    const component = resolved.components.get(instance.component);
    const params = instance.params ?? {};
    const expected = component.mating.expected(structuredClone(params));
    const built = component.mating.build(structuredClone(params));
    const result = {contacts: 'fail', frames: 'fail'};
    byInterface[instance.id] = result;
    if (!geometry) continue;
    const centres = contactCentres(geometry, instance.id).map(c => ({...c, center: c.center && c.center.map(v => v * 1000)}));
    const contacts = measureContactGrid({centres, expected, toleranceMm: contactTolerance(component.component), expectedToFrame: placementMatrix(instance.placement)});
    issues.push(...contacts.issues.map(issue => instance.id + ' contacts: ' + issue));
    result.contacts = contacts.status;
    const expectedFrame = interfaceFrameMatrix(instance.placement, built.frame);
    const frameIssues = [];
    const node = geometry.byName.get('interface:' + instance.id);
    if (!node) frameIssues.push('model.glb has no node interface:' + instance.id);
    else frameIssues.push(...compareFrames(scaleMatrix(node.world, 1000), expectedFrame, DEFAULT_TOLERANCE_MM, 'interface:' + instance.id));
    const declared = contract.get(instance.id)?.frame;
    if (!declared?.positionMm || !declared?.quaternion) frameIssues.push('asset.json has no frame for ' + instance.id);
    else frameIssues.push(...compareFrames(fromTRS(declared.positionMm, declared.quaternion), expectedFrame, DEFAULT_TOLERANCE_MM, 'asset.json frame'));
    issues.push(...frameIssues.map(issue => instance.id + ' frame: ' + issue));
    result.frames = frameIssues.length ? 'fail' : 'pass';
  }
  return {issues, byInterface};
}

// The library, measured and rebuild gates of a generated job. Never throws: when the build cannot run, all
// three gates fail with the reason. The rebuild gate marks integrityError when an output no longer matches
// build-manifest.json, which means it was changed outside part_build.
export async function buildGates(root, state, roots) {
  let generated;
  try {
    generated = await generateJob(root, state, roots);
  } catch (e) {
    const fail = id => ({id, status: 'fail', issues: [e.message]});
    return {gates: [fail('library'), fail('measured'), fail('rebuild')], measured: {}, resolved: null};
  }
  const {files, resolved} = generated;
  const current = {};
  const bytes = {};
  for (const name of BUILD_OUTPUTS) {
    bytes[name] = await currentBytes(root, name);
    current[name] = bytes[name] ? hash(bytes[name]) : null;
  }
  const manifest = parseJson(bytes['build-manifest.json']);
  const rebuilt = Object.fromEntries(BUILD_OUTPUTS.map(name => [name, hash(files[name])]));
  const rebuild = rebuildIssues({rebuilt, current, manifestOutputs: manifest?.outputs ?? null});
  if (manifest && manifest.part?.sha256 !== resolved.partSha256) rebuild.issues.unshift('part.json changed after the last part_build; run part_build');
  const measured = bytes['model.glb'] ? measureInstances({resolved, glb: bytes['model.glb'], asset: parseJson(bytes['asset.json'])}) : {issues: ['model.glb is missing; run part_build'], byInterface: {}};
  const gate = (id, issues, extra = {}) => ({id, status: issues.length ? 'fail' : 'pass', issues, ...extra});
  return {
    gates: [
      gate('library', resolved.libraryIssues),
      gate('measured', measured.issues),
      gate('rebuild', rebuild.issues, rebuild.tampered ? {integrityError: true} : {})
    ],
    measured: measured.byInterface,
    resolved
  };
}
```

`loadGenerator` uses a plain dynamic import. Each CLI call is a fresh process, and generators are repository code, not job data.

- [ ] **Step 6: Run the test to verify it passes**

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 16 `PASS` lines, then `16 generator and build tests passed; all parts, components and sources are synthetic.`, with exit code 0.

The tests that check the generate-first workflow:
- "A part may pin a candidate component: it builds and writes outputs, and only the library gate fails"
- "A job-local component is refused by name, and every build gate reports why"

- [ ] **Step 7: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs && node skills/pc-part-reconstruction/scripts/check-tiers.mjs && node skills/pc-part-reconstruction/scripts/check-build.mjs
```
Expected: 61, 27, 23, 26, 29, 15, 14 and 16 passed. Exit code 0.

- [ ] **Step 8: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/measured-checks.mjs skills/pc-part-reconstruction/scripts/build-job.mjs skills/pc-part-reconstruction/scripts/test-library-fixture.mjs skills/pc-part-reconstruction/scripts/check-build.mjs
git commit -m "feat: resolve part builds and gate them on library, measured and rebuild checks"
```

---

### Task 11: `part_build` and `part_render` tools

`part_build` is the only way a generated job records model revisions:
- It generates, then, under the job lock, writes the changed outputs.
- It records a revision when the GLB is new.
- A new GLB needs revision budget. Without it the build is refused and nothing is written.
- A GLB that is already recorded writes outputs without a new revision. That covers an identical rebuild, a revert, or a `part.json` change that only affects the contract.

`part_render` renders the close-ups that the per-instance review (Task 12) cites. `model_revision` refuses generated jobs.

**Files:**
- Modify: `skills/pc-part-reconstruction/scripts/job-files.mjs` (lines 9–16)
- Modify: `skills/pc-part-reconstruction/scripts/build-job.mjs` (imports, and an appended section)
- Modify: `skills/pc-part-reconstruction/scripts/workflow.mjs` (after line 131)
- Modify: `skills/pc-part-reconstruction/scripts/agent-tools.mjs` (after lines 11, 27 and 96)
- Test: `skills/pc-part-reconstruction/scripts/check-build.mjs` and `check-agent-tools.mjs` (tool counts)

**Interfaces:**
- Consumes:
  - `generateJob`, `BUILD_OUTPUTS` and `PART_FILE` (Task 10), and the module's own `currentBytes` helper.
  - `interfaceViews` (Task 4), and `readGeometry` and `transformDirection` (Task 3).
  - `updateWorkflow` (`evidence-ledger.mjs`), and `extendBudget` through the existing `budget_extend` tool.
- Produces, in `job-files.mjs`:
  - `export async function saveBytes(file, bytes)`: writes a temp file, then renames it over the target.
  - `save` is now `saveBytes` of the pretty JSON. Its behaviour is unchanged.
- Produces, in `build-job.mjs`:
  - `export async function partBuild(root, roots, {reason}): {built: true, written: string[], revision: number | null, modelSha256, revisionsUsed, maxModelRevisions, libraryIssues, next}`
    - The revision record is `{modelSha256, assetSha256, buildManifestSha256, reason, recordedAt}`.
    - It throws:
      - `Revision budget exhausted (<n> of <max>); nothing was written. …`
      - `This job has no build.generator; …`
      - `part.json changed during part_build; run part_build again`
      - every `resolveBuild` error, for example the job-local refusal
  - `export const CLOSEUP_VIEWPORT = [384, 384]` and `export const RENDERER = {name, colorSpace, toneMapping, lighting, exposure}`
  - `export async function partRender(root, {interfaces = null} = {}): {modelSha256, captures}`
    - `captures` are `[{interfaceId, framing: 'interface', mode, renderFile: 'review/closeups/<id>-<mode>.png', renderSha256, camera, renderer: {...RENDERER, viewport}, interfacePixels}]`.
    - It renders the `instance:<id>` subtree, looking along the `interface:<id>` node's +Z axis.
- Produces, in `agent-tools.mjs`:
  - `part_build {job, reason}` and `part_render {job, interfaces?: string[]}`.
  - The tool count goes from 19 to 21.
  - `part_build` uses `context.roots` (Task 8).
- `model_revision` on a job with `build` throws `This job is generated; part_build records its model revisions`.

- [ ] **Step 1: Write the failing tests**

In `check-agent-tools.mjs`, line 33, replace `assert.equal(toolDefinitions.length,19);` with `assert.equal(toolDefinitions.length,21);`.

In line 173, replace `assert.equal(JSON.parse(run('agent-tools.mjs','list').out).tools.length,19)` with `assert.equal(JSON.parse(run('agent-tools.mjs','list').out).tools.length,21)`.

In `check-build.mjs`, after line 4, `import path from 'node:path';`, add:

```js
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
```

After the line `import {fromTRS, quatFromAxisAngle, quatMultiply} from './transform.mjs';`, add:

```js
import {executeTool} from './agent-tools.mjs';
import {hash} from './job-files.mjs';
import {imageInfo} from './image-info.mjs';
import {updateWorkflow} from './evidence-ledger.mjs';
```

Insert before the line `console.log(passed + ' generator and build tests passed; all parts, components and sources are synthetic.');`:

```js
const runBuild = (job, reason = 'SYNTHETIC build', roots = released) => executeTool('part_build', {job, reason}, {roots});
const hashOf = async (job, name) => hash(await readFile(path.join(job, name)));
const movePart = async (job, id, dx) => {
  const part = JSON.parse(await readFile(path.join(job, 'part.json'), 'utf8'));
  part.instances.find(i => i.id === id).placement.positionMm[0] += dx;
  await writeFile(path.join(job, 'part.json'), JSON.stringify(part, null, 2) + '\n');
};

await test('part_build writes the outputs and records one model revision; an identical rebuild records none', async () => {
  const job = await createBuildJob(released);
  const first = await runBuild(job, 'SYNTHETIC first build');
  assert.equal(first.built, true);
  assert.deepEqual(first.written, BUILD_OUTPUTS);
  assert.equal(first.revision, 1);
  assert.deepEqual(first.libraryIssues, []);
  const [revision] = (await stateOf(job)).revisions;
  assert.equal(revision.modelSha256, await hashOf(job, 'model.glb'));
  assert.equal(revision.buildManifestSha256, await hashOf(job, 'build-manifest.json'));
  assert.equal(revision.reason, 'SYNTHETIC first build');
  const again = await runBuild(job);
  assert.deepEqual([again.written, again.revision], [[], null]);
  assert.equal((await stateOf(job)).revisions.length, 1);
  assert.deepEqual(statuses(await gatesOf(job)), ['library:pass', 'measured:pass', 'rebuild:pass']);
});

await test('A part.json change that leaves the GLB unchanged writes outputs without a revision', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  const part = JSON.parse(await readFile(path.join(job, 'part.json'), 'utf8'));
  part.instances[1].label = 'SYNTHETIC relabelled fan header';
  await writeFile(path.join(job, 'part.json'), JSON.stringify(part, null, 2) + '\n');
  const result = await runBuild(job);
  assert.deepEqual(result.written, ['asset.json', 'build-manifest.json']);
  assert.equal(result.revision, null);
  assert.deepEqual(statuses(await gatesOf(job)), ['library:pass', 'measured:pass', 'rebuild:pass']);
});

await test('A new GLB needs revision budget; when it is exhausted nothing is written until budget_extend', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  await movePart(job, 'FAN1', 1);
  assert.equal((await runBuild(job)).revision, 2);
  await movePart(job, 'FAN1', 1);
  assert.equal((await runBuild(job)).revision, 3);
  const before = await hashOf(job, 'model.glb');
  await movePart(job, 'FAN1', 1);
  await assert.rejects(runBuild(job), /Revision budget exhausted \(3 of 3\); nothing was written/);
  assert.equal(await hashOf(job, 'model.glb'), before);
  assert.equal((await stateOf(job)).revisions.length, 3);
  assert.match(issuesOf(await gatesOf(job), 'rebuild'), /part\.json changed after the last part_build/);
  await executeTool('budget_extend', {job, additional: 1, reason: 'SYNTHETIC reviewer asked for one more placement fix'});
  const extended = await runBuild(job);
  assert.equal(extended.revision, 4);
  assert.notEqual(await hashOf(job, 'model.glb'), before);
});

await test('part_build builds a candidate pin for inspection and says why release stays blocked', async () => {
  const partial = resolveRoots(await createLibrary());
  await releaseFixtures(partial, ['fan-header@1.0.0', 'mount-hole@1.0.0']);
  const job = await createBuildJob(partial);
  const result = await runBuild(job, 'SYNTHETIC inspect a candidate', partial);
  assert.deepEqual(result.written, BUILD_OUTPUTS);
  assert.deepEqual(result.libraryIssues, ['pin-header@1.0.0 is candidate; only released components can ship']);
  assert.match(result.next, /^Built for inspection; release stays blocked/);
});

await test('part_render writes three deterministic close-ups per interface with renderer metadata', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  const {modelSha256, captures} = await executeTool('part_render', {job});
  assert.equal(modelSha256, await hashOf(job, 'model.glb'));
  assert.deepEqual(captures.map(c => c.interfaceId + ':' + c.mode).slice(0, 3), ['JHDR1:mating_face', 'JHDR1:oblique', 'JHDR1:geometry_only']);
  assert.equal(captures.length, 12);
  for (const c of captures) {
    assert.equal(await hashOf(job, c.renderFile), c.renderSha256);
    assert.deepEqual(imageInfo(await readFile(path.join(job, c.renderFile))), {format: 'png', width: 384, height: 384});
    assert.deepEqual(c.renderer.viewport, [384, 384]);
    assert.equal(c.framing, 'interface');
  }
  assert.ok(captures.find(c => c.interfaceId === 'JHDR1' && c.mode === 'mating_face').interfacePixels >= 128);
  const again = await executeTool('part_render', {job, interfaces: ['FAN1']});
  assert.deepEqual(again.captures, captures.filter(c => c.interfaceId === 'FAN1'));
  await assert.rejects(executeTool('part_render', {job, interfaces: ['NOPE']}), /model\.glb has no interface NOPE/);
});

await test('model_revision refuses generated jobs, and part_build refuses jobs without a generator', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  await assert.rejects(executeTool('model_revision', {job, reason: 'SYNTHETIC manual revision'}), /This job is generated; part_build records its model revisions/);
  await updateWorkflow(job, state => {
    delete state.build;
  });
  await assert.rejects(runBuild(job), /This job has no build\.generator; part_build runs only for generated jobs/);
});

await test('The CLI refuses a job-local component with exit 1, naming it', async () => {
  const part = syntheticPart();
  part.instances[1].component = 'local-fan@1.0.0';
  const job = await createBuildJob(released, {part});
  const local = structuredClone(FIXTURE_COMPONENTS['fan-header@1.0.0']);
  local.component = {...local.component, id: 'local-fan', status: 'draft'};
  await writeComponent(job, 'local-fan@1.0.0', local);
  const cli = fileURLToPath(new URL('./agent-tools.mjs', import.meta.url));
  let status = 0, out = '';
  try {
    execFileSync(process.execPath, [cli, 'call', 'part_build', '--input', '-'], {input: JSON.stringify({job, reason: 'SYNTHETIC'}), encoding: 'utf8', stdio: 'pipe'});
  } catch (e) {
    status = e.status;
    out = e.stdout;
  }
  assert.equal(status, 1);
  assert.equal(JSON.parse(out).error, 'Cannot build local-fan@1.0.0: it is a job-local component; promote it to library/components to build');
  for (const name of BUILD_OUTPUTS) await assert.rejects(access(path.join(job, name)));
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: the 16 existing `PASS` lines, then `Error: Unknown tool: part_build`, and exit code 1.

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` with `19 !== 21`, no `PASS` lines, and exit code 1.

- [ ] **Step 3: Add `saveBytes`**

In `job-files.mjs`, replace lines 9–16:
```js
// Write a sibling temp file, then rename it over the target, so readers never see a half-written file.
export async function save(file,value){
 const temp=file+'.'+randomUUID()+'.tmp';
 try{
  await writeFile(temp,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
  await rename(temp,file);
 }catch(e){await rm(temp,{force:true});throw e;}
}
```
with:
```js
// Write a sibling temp file, then rename it over the target, so readers never see a half-written file.
export async function saveBytes(file,bytes){
 const temp=file+'.'+randomUUID()+'.tmp';
 try{
  await writeFile(temp,bytes,{flag:'wx'});
  await rename(temp,file);
 }catch(e){await rm(temp,{force:true});throw e;}
}
export const save=(file,value)=>saveBytes(file,JSON.stringify(value,null,2)+'\n');
```

- [ ] **Step 4: Implement `partBuild` and `partRender`**

In `build-job.mjs`, make these replacements:
- `import {readFile} from 'node:fs/promises';` becomes `import {readFile, mkdir} from 'node:fs/promises';`
- `import {hash, confined} from './job-files.mjs';` becomes `import {hash, json, confined, saveBytes} from './job-files.mjs';`
- `import {fromTRS, scaleMatrix} from './transform.mjs';` becomes `import {fromTRS, scaleMatrix, transformDirection} from './transform.mjs';`

After the `./measured-checks.mjs` import line, add:

```js
import {interfaceViews} from './render.mjs';
import {updateWorkflow} from './evidence-ledger.mjs';
```

Append to the end of the file:

```js
// part_build: generate, then, under the job lock, write the changed outputs and record a model revision when
// the GLB is new. A new GLB needs revision budget; without it the build is refused and nothing is written.
// A GLB already recorded (an identical rebuild, or a revert) writes outputs without a new revision.
export async function partBuild(root, roots, {reason}) {
  root = path.resolve(root);
  const state = await json(await confined(root, 'workflow.json'));
  if (!state.build?.generator) throw Error('This job has no build.generator; part_build runs only for generated jobs');
  const {files, resolved} = await generateJob(root, state, roots);
  const modelSha256 = hash(files['model.glb']);
  return updateWorkflow(root, async current => {
    // Generation ran unlocked; refuse if part.json changed meanwhile, so outputs always match their manifest.
    if (hash(await readFile(await confined(root, PART_FILE))) !== resolved.partSha256) throw Error('part.json changed during part_build; run part_build again');
    const isNew = !current.revisions.some(r => r.modelSha256 === modelSha256);
    if (isNew && current.revisions.length >= current.maxModelRevisions) {
      throw Error('Revision budget exhausted (' + current.revisions.length + ' of ' + current.maxModelRevisions + '); nothing was written. Acquire evidence, request review, or call budget_extend with a reason');
    }
    const written = [];
    for (const name of BUILD_OUTPUTS) {
      const before = await currentBytes(root, name);
      if (before && hash(before) === hash(files[name])) continue;
      await saveBytes(await confined(root, name, false), files[name]);
      written.push(name);
    }
    let revision = null;
    if (isNew) {
      current.revisions.push({modelSha256, assetSha256: hash(files['asset.json']), buildManifestSha256: hash(files['build-manifest.json']), reason, recordedAt: new Date().toISOString()});
      revision = current.revisions.length;
    }
    return {
      built: true, written, revision, modelSha256,
      revisionsUsed: current.revisions.length, maxModelRevisions: current.maxModelRevisions,
      libraryIssues: resolved.libraryIssues,
      next: resolved.libraryIssues.length
        ? 'Built for inspection; release stays blocked until every pinned component is released: ' + resolved.libraryIssues.join('; ')
        : 'Run part_render for interface close-ups, then part_next'
    };
  });
}

export const CLOSEUP_VIEWPORT = [384, 384];
export const RENDERER = {name: 'pc-part-reconstruction software renderer', colorSpace: 'srgb', toneMapping: 'none', lighting: 'flat Lambert, 0.3 ambient, one light above and right of the camera', exposure: 1};

// part_render: mating_face, oblique and geometry_only close-ups of each interface instance in the current
// model.glb, written to review/closeups/<id>-<mode>.png. Returns capture records for review.json.
export async function partRender(root, {interfaces = null} = {}) {
  root = path.resolve(root);
  const state = await json(await confined(root, 'workflow.json'));
  if (!state.build?.generator) throw Error('This job has no build.generator; part_render runs only for generated jobs');
  let glb;
  try {
    glb = await readFile(await confined(root, 'model.glb'));
  } catch {
    throw Error('model.glb is missing; run part_build first');
  }
  const geometry = readGeometry(glb);
  const available = geometry.nodes.filter(n => n.extras.featureType === 'interface').map(n => n.extras.interfaceId);
  const ids = interfaces ?? available;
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
  return {modelSha256: hash(glb), captures};
}
```

- [ ] **Step 5: Refuse `model_revision` on generated jobs**

In `workflow.mjs`, after line 131, ` const state=await json(await confined(root,'workflow.json'));`, add:

```js
 if(command==='record-revision'&&state.build)throw Error('This job is generated; part_build records its model revisions');
```

The guard runs before the audit, so the old CLI's `record-revision` is refused too.

- [ ] **Step 6: Add the tools**

In `agent-tools.mjs`, after line 11, `import {resolveRoots} from './roots.mjs';`, add:

```js
import {partBuild,partRender} from './build-job.mjs';
```

After line 27, the `['model_revision', …]` definition, add:

```js
 ['part_build','Generate a build job from part.json and pinned library components; writes the outputs and records a model revision when the GLB changes, within the budget',{job,reason:str('What changed in part.json or the library, and why')},['job','reason']],
 ['part_render','Render mating_face, oblique and geometry_only close-ups of interfaces in the current model.glb into review/closeups/',{job,interfaces:strings('Interface IDs; default every interface')},['job']],
```

After line 96, ` if(name==='model_revision')return runWorkflow('record-revision',root,args);`, add:

```js
 if(name==='part_build')return partBuild(root,roots,args);
 if(name==='part_render')return partRender(root,args);
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 23 `PASS` lines, then `23 generator and build tests passed; all parts, components and sources are synthetic.`, with exit code 0.

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `61 agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.`, with exit code 0.

- [ ] **Step 8: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs && node skills/pc-part-reconstruction/scripts/check-tiers.mjs && node skills/pc-part-reconstruction/scripts/check-build.mjs
```
Expected: 61, 27, 23, 26, 29, 15, 14 and 23 passed. Exit code 0.

- [ ] **Step 9: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/job-files.mjs skills/pc-part-reconstruction/scripts/build-job.mjs skills/pc-part-reconstruction/scripts/workflow.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/check-build.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
git commit -m "feat: add part_build and part_render, and keep generated revisions inside the budget"
```

---

### Task 12: The `tiered` workflow target

Generated jobs get a third target, `tiered`, beside the unchanged `dimensioned` and `visual_reference` (Deviation 3). The existing audit keeps its gates and calls `tiered-gates.mjs` at five fixed points:
- **configuration:** tiered jobs need `build.generator`, the generated file names, and `requiredTiers` at or above the floor.
- **references:** `lib:` sources count as receipts while their store bytes match the hash that `part_build` recorded.
- **review:** a per-instance review of `type`, `position` and `orientation` replaces the socket review. Each verdict carries a reviewer stamp, cites renders and sources, and an agent verdict is enough. Contact gender, counts, layout and keying come from measured contacts plus the pinned component's judgments. `socket_geometry` is dropped for tiered jobs, because the component's judgments plus the instance `orientation` verdict cover it.
- **findings:** open T0 and T1 findings block release. Open T2 and T3 findings only cap the interface's tier (spec section 3).
- **build and tiers:** the library, measured and rebuild gates (Task 10), and a `tiers` gate that holds the release floor (every interface T1 or above, appearance T0).

A released tiered job's `release.json` records the achieved tiers, `tierGap` and `requiredTiers`. The release snapshot also binds `part.json` and `build-manifest.json`.

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/tiered-gates.mjs`
- Modify: `skills/pc-part-reconstruction/scripts/workflow.mjs` (imports, lines 16, 28–29, 40, 73–76, 83, 89–93, 119, 127, 130, 149 and 162)
- Modify: `skills/pc-part-reconstruction/scripts/evidence-ledger.mjs` (after line 56)
- Modify: `skills/pc-part-reconstruction/scripts/agent-tools.mjs` (lines 18, 80, 95, 105, 106 and 115)
- Modify: `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs` (imports, `createBuildJob`, and an appended helper)
- Test: `skills/pc-part-reconstruction/scripts/check-build.mjs`

**Interfaces:**
- Consumes:
  - `buildGates` and `loadGenerator` (Task 10), and `partRender` (Task 11).
  - `interfaceTier`, `partTiers`, `requiredTiersIssues`, `effectiveRequiredTiers`, `FEATURE_TIERS`, `RELEASE_FLOOR` and `tierIndex` (Task 5).
  - `JUDGMENTS`, `effectiveVerdict` and `verdictStampIssues` (Task 7), and `librarySources` (Task 7).
  - `findings` (`evidence-ledger.mjs`) and `contactEvidence` (`model-evidence.mjs`), both existing.
- The `workflow.json` additions for `target: 'tiered'`:
  - `build: {generator}`
  - `requiredTiers: {appearance, interfaces}`. `part_init` writes the floor, `{appearance: 'T0', interfaces: 'T1'}`.
  - `files.asset`, `files.inventory` and `files.model` must be `asset.json`, `inventory.json` and `model.json`.
- The `review.json` format for a tiered job:
  - `{modelSha256, assetSha256, inventorySha256, knowledgeSha256, renderSha256: {file: sha256}}`
  - `sockets: [{interfaceId, features: {type, position, orientation: Verdict | Verdict[]}, renderFiles, referenceSourceIds}]`. `Verdict` is the Task 7 shape, with a reviewer stamp.
  - `appearance`: the existing fidelity appearance review, unchanged.
- Produces, in `tiered-gates.mjs`:
  - `export const INSTANCE_REVIEW_FEATURES = ['type', 'position', 'orientation']`
  - `export function tieredConfigurationIssues(state): string[]`
  - `export async function tieredInit(state, opts, roots)`: mutates `state`. It throws:
    - `Target tiered needs --generator, such as motherboard`
    - `Cannot load generator <id>: …`
    - `Target tiered writes its own <file>; do not pass <key>`
  - `export async function libraryReceiptIds(roots, asset): {ids: Set<'lib:<id>'>, issues}`
  - `export async function tieredReviewGate({root, asset, assetSha, review, receiptIds, glbHash, inventorySha, knowledgeSha}): gate`, with id `review`.
  - `export async function tieredFindingsGate(root, state): gate`, with id `findings` and an extra `capping: string[]`.
  - `export async function tieredGates({root, state, roots, asset, review, gltf, glbHash, assetSha, gates}): {gates: [library, measured, rebuild, tiers], tiers}`
    - `tiers` is `{tiers: {appearance, interfaces: {id: tier | null}}, belowFloor, tierGap, requiredTiers, details: {id: {tier, missing, cappedBy}}}`.
- Changes in `workflow.mjs`:
  - `export async function audit(root, state, roots = resolveRoots())`
  - `export async function runWorkflow(command, jobArg, opts = {}, roots = resolveRoots())`
  - `init` accepts `opts.generator` for `target: 'tiered'`.
  - For a tiered job, the audit report gains `tiers`.
  - `status` is `needs_review` when any gate has `integrityError` (findings or rebuild), and `next` is that gate's action.
- Changes in `agent-tools.mjs`:
  - `part_init` gains `generator`.
  - `part_init`, `part_verify`, `part_release` and `part_next` pass `context.roots` through.
- Produces, in `test-library-fixture.mjs`:
  - `createBuildJob(roots, {part})` now initialises a tiered job. Its first argument is the full roots, not only `{jobsRoot}`.
  - `reviewTieredJob(job, {reviewer = AGENT_REVIEWER, overrides = {}} = {}): Promise<review>`. `overrides` is keyed `'<interfaceId>/<feature>'`.
- How the checks a tier needs (Task 5 check names) are passed for a tiered job:
  - `annotation`: the interface node exists and `contactEvidence` finds no issues.
  - `appearance`: the appearance gate passes.
  - `socket.housingProfile`, `socket.matingFace`, `socket.contactShape`, `socket.contactLayout` and `socket.polarization`: the pinned component is usable and its effective judgment is `pass` or `not_applicable`.
  - `review.type`, `review.position` and `review.orientation`: a fresh, stamped instance verdict of `pass`. `socket.orientation` follows `review.orientation`.
  - `review.pinCount`: `measured.contacts` passes.
  - `review.contactGender`: `measured.contacts` plus `contactShape`.
  - `review.pinLayout`: `measured.contacts` plus `contactLayout`.
  - `review.keying`: `polarization`.
  - `measured.contacts`, `measured.frames` and `measured.rebuild`: Task 10.
  - `exact.*`: never passed in Plan 2.

- [ ] **Step 1: Write the failing tests**

In `check-build.mjs`, replace line 10, the `./test-library-fixture.mjs` import, with:

```js
import {createLibrary, fixtureComponents, syntheticPart, SYNTHETIC_RECEIPTS, FIXTURE_COMPONENTS, releaseFixtures, createBuildJob, rewriteGlb, writeComponent, reviewTieredJob, AGENT_REVIEWER, HUMAN_REVIEWER} from './test-library-fixture.mjs';
```

After the line `import {updateWorkflow} from './evidence-ledger.mjs';`, add:

```js
import {audit, runWorkflow} from './workflow.mjs';
import {openStore} from './store.mjs';
```

Insert before the line `console.log(passed + ' generator and build tests passed; all parts, components and sources are synthetic.');`:

```js
const verify = (job, roots = released) => executeTool('part_verify', {job}, {roots});
const gateOf = (report, id) => report.gates.find(g => g.id === id);
const reviewedJob = async (roots = released, options = {}) => {
  const job = await createBuildJob(roots, options);
  await runBuild(job, 'SYNTHETIC first build', roots);
  await reviewTieredJob(job, options);
  return job;
};

await test('part_init creates a tiered job with its generator and the release floor; bad options are refused', async () => {
  const init = (job, extra) => executeTool('part_init', {job, kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC init board', ...extra}, {roots: released});
  const job = path.join(released.jobsRoot, 'motherboard', 'synthetic-init');
  await init(job, {target: 'tiered', generator: 'motherboard'});
  const state = await stateOf(job);
  assert.deepEqual([state.target, state.build, state.requiredTiers], ['tiered', {generator: 'motherboard'}, {appearance: 'T0', interfaces: 'T1'}]);
  const other = name => path.join(released.jobsRoot, 'motherboard', name);
  await assert.rejects(init(other('a'), {target: 'tiered'}), /Target tiered needs --generator/);
  await assert.rejects(init(other('b'), {target: 'tiered', generator: 'synthetic-missing'}), /Cannot load generator synthetic-missing/);
  // The old workflow CLI accepts custom artifact paths; tiered jobs refuse them.
  await assert.rejects(runWorkflow('init', other('c'), {kind: 'motherboard', name: 'SYNTHETIC', target: 'tiered', generator: 'motherboard', asset: 'other.json'}, released), /Target tiered writes its own asset\.json/);
  await assert.rejects(init(other('d'), {generator: 'motherboard'}), /--generator is only for target tiered/);
});

await test('Tiered configuration needs a generator, generated file names and requiredTiers at or above the floor', async () => {
  const job = await createBuildJob(released);
  const state = await stateOf(job);
  const config = async edited => (await audit(job, edited, released)).gates[0];
  assert.match((await config({...state, requiredTiers: {appearance: 'T0', interfaces: 'T0'}})).issues.join('; '), /requiredTiers\.interfaces must be a tier from T1 to T3/);
  assert.match((await config({...state, build: undefined})).issues.join('; '), /Target tiered needs build\.generator/);
  assert.match((await config({...state, files: {...state.files, asset: 'other.json'}})).issues.join('; '), /files\.asset must be asset\.json/);
});

await test('A reviewed tiered job releases on agent verdicts alone, with achieved tiers and its tier gap', async () => {
  const job = await reviewedJob();
  const report = await verify(job);
  assert.equal(report.ready, true, JSON.stringify(report.gates.filter(g => g.status !== 'pass')));
  assert.deepEqual(report.gates.map(g => g.id), ['identity', 'references', 'inventory', 'semantics', 'format', 'model', 'review', 'knowledge', 'appearance', 'findings', 'library', 'measured', 'rebuild', 'tiers']);
  assert.deepEqual(report.tiers.tiers, {appearance: 'T0', interfaces: {JHDR1: 'T2', FAN1: 'T1', MH1: 'T2', MH2: 'T2'}});
  assert.match(report.tiers.details.FAN1.missing.T2.join('; '), /instance tier T0 is below T2/);
  await updateWorkflow(job, state => {
    state.requiredTiers = {appearance: 'T0', interfaces: 'T2'};
  });
  const released1 = await executeTool('part_release', {job}, {roots: released});
  assert.equal(released1.released, true, JSON.stringify(released1));
  const receipt = JSON.parse(await readFile(path.join(job, 'release.json'), 'utf8'));
  assert.equal(receipt.qualityTarget, 'tiered');
  assert.deepEqual(receipt.tiers.interfaces, {JHDR1: 'T2', FAN1: 'T1', MH1: 'T2', MH2: 'T2'});
  assert.deepEqual(receipt.tierGap, {interfaces: {FAN1: {required: 'T2', achieved: 'T1'}}});
  assert.deepEqual(receipt.requiredTiers, {appearance: 'T0', interfaces: 'T2'});
  for (const file of ['part.json', 'build-manifest.json', 'model.glb']) assert.ok(receipt.inputs[file], file + ' is bound by the release');
});

await test('The instance review needs stamped verdicts, and a later human fail overrides an agent pass', async () => {
  const unstamped = {status: 'pass', reason: 'SYNTHETIC unstamped verdict'};
  const humanFail = [{status: 'pass', reason: 'SYNTHETIC agent pass', reviewer: AGENT_REVIEWER}, {status: 'fail', reason: 'SYNTHETIC header sits 2 mm too far left', reviewer: HUMAN_REVIEWER}];
  const job = await reviewedJob(released, {overrides: {'JHDR1/orientation': unstamped, 'FAN1/position': humanFail}});
  const report = await verify(job);
  assert.equal(report.ready, false);
  const review = gateOf(report, 'review').issues.join('; ');
  assert.match(review, /JHDR1\/orientation: each verdict needs reviewer/);
  assert.match(review, /FAN1: position not passed/);
  assert.equal(report.tiers.tiers.interfaces.JHDR1, null);
  assert.match(gateOf(report, 'tiers').issues.join('; '), /JHDR1 needs for T0: socket\.orientation not passed; review\.orientation not passed; FAN1 needs for T0: review\.position not passed/);
});

await test('A candidate pin builds and reviews, but the library and tiers gates block release', async () => {
  const partial = resolveRoots(await createLibrary());
  await releaseFixtures(partial, ['fan-header@1.0.0', 'mount-hole@1.0.0']);
  const job = await reviewedJob(partial);
  const report = await verify(job, partial);
  assert.deepEqual(report.gates.filter(g => g.status !== 'pass').map(g => g.id), ['library', 'tiers']);
  assert.equal(report.status, 'needs_work');
  assert.match(gateOf(report, 'tiers').issues.join('; '), /JHDR1 needs for T0: socket\.housingProfile not passed; socket\.matingFace not passed/);
  assert.equal((await executeTool('part_release', {job}, {roots: partial})).released, false);
});

await test('An open T2 finding lowers the tier without blocking; an open T1 finding blocks release', async () => {
  const job = await reviewedJob();
  await executeTool('observation_record', {job, interfaceId: 'JHDR1', feature: 'dimensions', verdict: 'defect', note: 'SYNTHETIC housing 0.2 mm too long'});
  let report = await verify(job);
  assert.equal(report.ready, true, JSON.stringify(report.gates.filter(g => g.status !== 'pass')));
  assert.equal(report.tiers.tiers.interfaces.JHDR1, 'T1');
  assert.deepEqual(report.tiers.details.JHDR1.cappedBy, ['finding-1']);
  assert.match(gateOf(report, 'findings').capping[0], /finding-1: JHDR1\/dimensions caps the tier/);
  await executeTool('observation_record', {job, interfaceId: 'FAN1', feature: 'keying', verdict: 'defect', note: 'SYNTHETIC ramp on the wrong side'});
  report = await verify(job);
  assert.equal(report.ready, false);
  assert.match(gateOf(report, 'findings').issues.join('; '), /FAN1\/keying defect/);
  assert.equal(report.tiers.tiers.interfaces.FAN1, 'T0');
});

await test('A hand-edited generated output needs review, and changed part.json makes a release stale', async () => {
  const job = await reviewedJob();
  assert.equal((await executeTool('part_release', {job}, {roots: released})).released, true);
  const part = await readFile(path.join(job, 'part.json'), 'utf8');
  await writeFile(path.join(job, 'part.json'), part + '\n');
  const stale = await executeTool('release_verify', {job});
  assert.equal(stale.current, false);
  assert.ok(stale.changedFiles.includes('part.json'), stale.changedFiles.join(', '));
  await writeFile(path.join(job, 'part.json'), part);
  const inventory = JSON.parse(await readFile(path.join(job, 'inventory.json'), 'utf8'));
  inventory.interfaces.pop();
  await writeFile(path.join(job, 'inventory.json'), JSON.stringify(inventory, null, 2) + '\n');
  const report = await verify(job);
  assert.equal(report.status, 'needs_review');
  assert.equal(gateOf(report, 'rebuild').integrityError, true);
  assert.equal(report.next, 'Run part_build; never edit generated outputs by hand');
});

await test('Library sources count as receipts only while their store bytes are intact', async () => {
  const fresh = resolveRoots(await createLibrary());
  await releaseFixtures(fresh);
  const job = await reviewedJob(fresh);
  assert.equal((await verify(job, fresh)).ready, true);
  const [source] = JSON.parse(await readFile(path.join(fresh.libraryRoot, 'sources', 'index.json'), 'utf8')).sources;
  await writeFile(openStore(fresh.storeRoot).pathFor(source.sha256), 'SYNTHETIC corrupted bytes');
  const report = await verify(job, fresh);
  assert.match(gateOf(report, 'references').issues.join('; '), /Library source lib:synthetic-header-drawing/);
  assert.match(gateOf(report, 'library').issues.join('; '), /lib:synthetic-header-drawing/);
  assert.equal(report.ready, false);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: `SyntaxError: The requested module './test-library-fixture.mjs' does not provide an export named 'reviewTieredJob'`, no `PASS` lines, and exit code 1.

- [ ] **Step 3: Implement `tiered-gates.mjs`**

Create `skills/pc-part-reconstruction/scripts/tiered-gates.mjs`:

```js
// Audit pieces for target "tiered": generated jobs whose interfaces earn quality tiers (design spec section 3).
// workflow.mjs calls these at fixed points of its audit; the dimensioned and visual_reference targets never do.
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {confined, hash, json} from './job-files.mjs';
import {imageInfo} from './image-info.mjs';
import {contactEvidence} from './model-evidence.mjs';
import {findings} from './evidence-ledger.mjs';
import {JUDGMENTS, effectiveVerdict, verdictStampIssues, librarySources} from './library.mjs';
import {buildGates, loadGenerator} from './build-job.mjs';
import {FEATURE_TIERS, RELEASE_FLOOR, effectiveRequiredTiers, interfaceTier, partTiers, requiredTiersIssues, tierIndex} from './tiers.mjs';

const GENERATED_FILES = {asset: 'asset.json', inventory: 'inventory.json', model: 'model.json'};
const GENERATOR_ID = /^[a-z0-9][a-z0-9-]*$/;
export const INSTANCE_REVIEW_FEATURES = ['type', 'position', 'orientation'];

export function tieredConfigurationIssues(state) {
  const issues = [];
  if (typeof state?.build?.generator !== 'string' || !GENERATOR_ID.test(state.build.generator)) issues.push('Target tiered needs build.generator naming a directory under generators/');
  issues.push(...requiredTiersIssues(state?.requiredTiers));
  for (const [key, file] of Object.entries(GENERATED_FILES)) if (state?.files?.[key] !== file) issues.push('Target tiered writes ' + file + '; files.' + key + ' must be ' + file);
  return issues;
}

// part_init for target tiered: the generator must load, and the job starts at the release floor.
export async function tieredInit(state, opts, roots) {
  if (!opts.generator) throw Error('Target tiered needs --generator, such as motherboard');
  for (const key of Object.keys(GENERATED_FILES)) if (opts[key]) throw Error('Target tiered writes its own ' + GENERATED_FILES[key] + '; do not pass ' + key);
  await loadGenerator(roots.generatorsRoot, opts.generator);
  state.build = {generator: opts.generator};
  state.requiredTiers = {...RELEASE_FLOOR};
}

// Library sources cited by asset.json (lib:<id>) count as receipts when they resolve to intact store bytes
// with the hash part_build recorded.
export async function libraryReceiptIds(roots, asset) {
  const cited = asset.sources.filter(s => typeof s.id === 'string' && s.id.startsWith('lib:'));
  const {entries, issues} = await librarySources(roots, cited.map(s => s.id));
  const ids = new Set();
  for (const source of cited) {
    const entry = entries.get(source.id);
    if (!entry) continue;
    if (entry.sha256 !== source.sha256) issues.push('Library source ' + source.id + ' changed after part_build; run part_build');
    else ids.add(source.id);
  }
  return {ids, issues};
}

// The per-instance review: type, position and orientation, each with a stamped verdict, on hashed renders and
// cited sources. Contact gender, counts, layout and keying come from measured checks and component judgments.
export async function tieredReviewGate({root, asset, assetSha, review, receiptIds, glbHash, inventorySha, knowledgeSha}) {
  const issues = [];
  if (review?.knowledgeSha256 !== knowledgeSha || review?.inventorySha256 !== inventorySha) issues.push('Inventory/knowledge review missing or stale');
  if (!review || review.modelSha256 !== glbHash || review.assetSha256 !== assetSha) issues.push('Review missing or stale after model/contract changes');
  for (const i of asset.interfaces) {
    const socket = review?.sockets?.find(s => s.interfaceId === i.id);
    if (!socket) {
      issues.push('No instance review: ' + i.id);
      continue;
    }
    for (const feature of INSTANCE_REVIEW_FEATURES) {
      const value = socket.features?.[feature];
      const stamps = verdictStampIssues(value, i.id + '/' + feature);
      if (stamps.length) issues.push(...stamps);
      else if (effectiveVerdict(value).status !== 'pass') issues.push(i.id + ': ' + feature + ' not passed');
    }
    if (!socket.renderFiles?.length || !socket.referenceSourceIds?.length) issues.push('Missing visual evidence: ' + i.id);
    for (const id of socket.referenceSourceIds ?? []) if (!receiptIds.has(id)) issues.push('Unknown/changed instance review source: ' + id);
    for (const file of socket.renderFiles ?? []) {
      try {
        const bytes = await readFile(await confined(root, file));
        if (review.renderSha256?.[file] !== hash(bytes)) issues.push('Review render hash missing or stale: ' + file);
        if (!imageInfo(bytes)) issues.push('Review render is not a PNG or JPEG image: ' + file);
      } catch {
        issues.push('Missing review render: ' + file);
      }
    }
  }
  return {id: 'review', status: issues.length ? 'fail' : 'pass', issues, action: 'Run part_render, compare each interface close-up with cited sources, and record stamped type, position and orientation verdicts'};
}

// Findings for tiered jobs: open T0 and T1 findings block release; open T2 and T3 findings only cap tiers.
export async function tieredFindingsGate(root, state) {
  try {
    const memory = await findings(root, state);
    const open = memory.items.filter(i => i.blocking);
    const blocking = open.filter(i => tierIndex(FEATURE_TIERS[i.feature] ?? 'T0') <= tierIndex(RELEASE_FLOOR.interfaces));
    return {
      id: 'findings', status: blocking.length ? 'fail' : 'pass',
      issues: blocking.map(i => i.id + ': ' + i.interfaceId + '/' + i.feature + ' ' + i.verdict + ' — ' + i.note + (i.resolution ? ' (resolution stale)' : '')),
      capping: open.filter(i => !blocking.includes(i)).map(i => i.id + ': ' + i.interfaceId + '/' + i.feature + ' caps the tier'),
      action: 'Correct or gather evidence for each saved finding, then resolve it with cited sources and current artifacts; re-run verification'
    };
  } catch (e) {
    return {id: 'findings', status: 'fail', integrityError: true, issues: [e.message], action: 'Repair invalid/missing evidence or ledger integrity; do not discard investigation history to force release; never edit or remove the workflow.json ledger anchor; a lost ledger must be restored by the user'};
  }
}

// Judgments of a pinned component that pass or are justifiably not applicable. Only usable (released,
// intact) versions count: their judgments were gated at release.
async function componentJudgments(resolved) {
  const passed = new Set();
  if (!resolved?.usable) return passed;
  let review;
  try {
    review = await json(path.join(resolved.dir, 'review.json'));
  } catch {
    return passed;
  }
  for (const name of JUDGMENTS) if (['pass', 'not_applicable'].includes(effectiveVerdict(review.judgments?.[name])?.status)) passed.add(name);
  return passed;
}

// Check names (tiers.mjs REQUIRED_CHECKS) that passed for one interface.
function passedChecks({contract, gltf, appearancePassed, judged, socket, reviewFresh, measured, rebuildPassed}) {
  const passed = new Set();
  if (gltf && (gltf.nodes ?? []).some(n => n.name === contract.nodeName) && !contactEvidence(gltf, contract).issues.length) passed.add('annotation');
  if (appearancePassed) passed.add('appearance');
  for (const name of ['housingProfile', 'matingFace', 'contactShape', 'contactLayout', 'polarization']) if (judged.has(name)) passed.add('socket.' + name);
  for (const feature of INSTANCE_REVIEW_FEATURES) if (reviewFresh && effectiveVerdict(socket?.features?.[feature])?.status === 'pass' && !verdictStampIssues(socket.features[feature], feature).length) passed.add('review.' + feature);
  if (passed.has('review.orientation')) passed.add('socket.orientation');
  if (measured?.contacts === 'pass') {
    passed.add('measured.contacts');
    passed.add('review.pinCount');
    if (judged.has('contactShape')) passed.add('review.contactGender');
    if (judged.has('contactLayout')) passed.add('review.pinLayout');
  }
  if (judged.has('polarization')) passed.add('review.keying');
  if (measured?.frames === 'pass') passed.add('measured.frames');
  if (rebuildPassed) passed.add('measured.rebuild');
  return passed;
}

// The build gates (library, measured, rebuild) plus the tiers gate, which holds the release floor.
export async function tieredGates({root, state, roots, asset, review, gltf, glbHash, assetSha, gates}) {
  const build = await buildGates(root, state, roots);
  const rebuildPassed = build.gates.find(g => g.id === 'rebuild').status === 'pass';
  const appearancePassed = gates.find(g => g.id === 'appearance')?.status === 'pass';
  const reviewFresh = review?.modelSha256 === glbHash && review?.assetSha256 === assetSha;
  let open = [];
  try {
    open = (await findings(root, state)).items.filter(i => i.blocking);
  } catch {
    // The findings gate already reports ledger integrity errors.
  }
  const instances = new Map((build.resolved?.part.instances ?? []).map(i => [i.id, i]));
  const details = {};
  for (const contract of asset.interfaces) {
    const instance = instances.get(contract.id);
    const resolved = build.resolved?.components.get(instance?.component);
    const judged = await componentJudgments(resolved);
    const passed = passedChecks({contract, gltf, appearancePassed, judged, socket: review?.sockets?.find(s => s.interfaceId === contract.id), reviewFresh, measured: build.measured[contract.id], rebuildPassed});
    details[contract.id] = resolved
      ? interfaceTier({matingRole: resolved.component.matingRole, pinoutRequired: resolved.component.pinoutRequired, shapeTier: resolved.component.shapeTier, placementTier: instance.evidence.position.tier, contract, passed, findings: open.filter(f => f.interfaceId === contract.id)})
      : {tier: null, missing: {T0: ['interface is not a part.json instance that part_build can resolve'], T1: [], T2: [], T3: []}, cappedBy: []};
  }
  const requiredTiers = effectiveRequiredTiers(state.requiredTiers);
  const summary = partTiers({appearancePassed, interfaces: Object.fromEntries(Object.entries(details).map(([id, d]) => [id, d.tier])), requiredTiers});
  const issues = [...summary.belowFloor];
  for (const [id, d] of Object.entries(details)) {
    if (tierIndex(d.tier) >= tierIndex(RELEASE_FLOOR.interfaces)) continue;
    const next = ['T0', 'T1'].find(t => d.missing[t].length);
    if (next) issues.push(id + ' needs for ' + next + ': ' + d.missing[next].join('; '));
    if (d.cappedBy.length) issues.push(id + ' is capped by ' + d.cappedBy.join(', '));
  }
  const tiersGate = {id: 'tiers', status: issues.length ? 'fail' : 'pass', issues, action: 'Raise every interface to T1 and appearance to T0: pass the instance review, release pinned components, and verify identity with sources'};
  return {gates: [...build.gates.map(g => ({...g, action: buildActions[g.id]})), tiersGate], tiers: {...summary, requiredTiers, details}};
}

const buildActions = {
  library: 'Release every pinned component version (component_release), or pin released versions in part.json, then part_build',
  measured: 'Regenerate with part_build; a measured mismatch in a fresh build is a generator or component defect',
  rebuild: 'Run part_build; never edit generated outputs by hand'
};
```

- [ ] **Step 4: Call the tiered gates from the audit**

In `workflow.mjs`, after line 10, `import {imageInfo} from './image-info.mjs';`, add:

```js
import {resolveRoots} from './roots.mjs';
import {tieredConfigurationIssues,tieredInit,libraryReceiptIds,tieredReviewGate,tieredFindingsGate,tieredGates} from './tiered-gates.mjs';
```

Replace line 16:
```js
 if(!['dimensioned','visual_reference'].includes(state?.target))issues.push('Unsupported quality target');
```
with:
```js
 if(!['dimensioned','visual_reference','tiered'].includes(state?.target))issues.push('Unsupported quality target');
 else if(state.target==='tiered')issues.push(...tieredConfigurationIssues(state));
```

Replace `export async function audit(root,state){` with `export async function audit(root,state,roots=resolveRoots()){`. After the next line, which begins ` const config=configurationIssues(state);`, add:

```js
 const tiered=state.target==='tiered';
```

Replace the line that begins ` for(const id of new Set([...verifiedSourceIds(a),`:
```js
 for(const id of new Set([...verifiedSourceIds(a),...verifiedSourceIds(knowledge?.value)]))if(!receiptIds.has(id))referenceIssues.push('Verified claim lacks a current local source receipt: '+id);
```
with:
```js
 const library=tiered?await libraryReceiptIds(roots,a):{ids:new Set(),issues:[]};referenceIssues.push(...library.issues);
 for(const id of new Set([...verifiedSourceIds(a),...verifiedSourceIds(knowledge?.value)]))if(!receiptIds.has(id)&&!library.ids.has(id))referenceIssues.push('Verified claim lacks a current local source receipt: '+id);
```

Replace the line ` const targetVisual=state.target==='visual_reference';` with ` const targetVisual=state.target!=='dimensioned';`. "Visual target" now means "exact-part precision is not required", so tiered jobs never report `needs_evidence` for missing exact dimensions.

At the start of the next line, which begins ` add('measurements',`, insert `if(!tiered)`, so the line begins ` if(!tiered)add('measurements',`.

After the line ` const q=review?.value,reviewIssues=[];`, add:

```js
 if(tiered)gates.push(await tieredReviewGate({root,asset:a,assetSha:asset.sha,review:q,receiptIds,glbHash,inventorySha:inventory?.sha,knowledgeSha:knowledge?.sha}));else{
```

After the line that begins ` add('review',reviewIssues.length?'fail':'pass',reviewIssues,`, add a line holding only ` }`. That closes the `else` block, so the existing socket review runs only for the other targets.

Replace these two lines:
```js
 gates.push(...await fidelityGates(root,a,model?.value,review?.value,gltf,receiptIds,glbHash,state.part.kind));
 const savedFindings=await ledgerGate(root,state);gates.push(savedFindings);
```
with:
```js
 gates.push(...(await fidelityGates(root,a,model?.value,review?.value,gltf,receiptIds,glbHash,state.part.kind)).filter(g=>!tiered||g.id==='appearance'));
 const savedFindings=tiered?await tieredFindingsGate(root,state):await ledgerGate(root,state);gates.push(savedFindings);
 const tiering=tiered?await tieredGates({root,state,roots,asset:a,review:q,gltf,glbHash,assetSha:asset.sha,gates}):null;if(tiering)gates.push(...tiering.gates);
```

In the line that begins ` const attempts=(state.revisions??[]).length,`, replace `['model','review','appearance','socket_geometry'].includes(g.id)&&g.status!=='pass');` with `['model','review','appearance','socket_geometry','measured'].includes(g.id)&&g.status!=='pass'),integrityGate=gates.find(g=>g.integrityError);`.

In the line that begins ` return {ready,status:ready?'ready':`, make two replacements:
- `savedFindings.integrityError?'needs_review':` becomes `integrityGate?'needs_review':`
- `maxModelRevisions:state.maxModelRevisions,next:savedFindings.integrityError?savedFindings.action:` becomes `maxModelRevisions:state.maxModelRevisions,...(tiering?{tiers:tiering.tiers}:{}),next:integrityGate?integrityGate.action:`

- [ ] **Step 5: Thread roots through the commands and record tiers at release**

In `workflow.mjs`:
- Replace `export async function runWorkflow(command,jobArg,opts={}){` with `export async function runWorkflow(command,jobArg,opts={},roots=resolveRoots()){`.
- Replace the `init` target check:
  ```js
    if(!['dimensioned','visual_reference'].includes(state.target))throw Error('Target must be dimensioned or visual_reference; no automatic downgrade');
  ```
  with:
  ```js
    if(!['dimensioned','visual_reference','tiered'].includes(state.target))throw Error('Target must be dimensioned, visual_reference or tiered; no automatic downgrade');
    if(state.target==='tiered')await tieredInit(state,opts,roots);else if(opts.generator)throw Error('--generator is only for target tiered');
  ```
- In the `batch` line, replace `a=await audit(r,s);` with `a=await audit(r,s,roots);`.
- Replace ` const report=await audit(root,state);` with ` const report=await audit(root,state,roots);`.
- In the `release` line, replace `files:state.files,note:state.target==='dimensioned'?'Declared evidence and review gates passed; no universal fit claim':'Visual reference only; estimated geometry is not assembly-ready'}` with:
  ```js
  files:state.files,...(report.tiers?{tiers:report.tiers.tiers,tierGap:report.tiers.tierGap,requiredTiers:report.tiers.requiredTiers}:{}),note:state.target==='dimensioned'?'Declared evidence and review gates passed; no universal fit claim':state.target==='tiered'?'Achieved tiers per interface; generic component geometry is nominal, not exact-part; no fit claim below T3':'Visual reference only; estimated geometry is not assembly-ready'}
  ```

In `evidence-ledger.mjs`, after line 56, ` for(const source of state.sources??[])await add(source.file);`, add:

```js
 if(state.build){await add('part.json');await add('build-manifest.json');}
```

- [ ] **Step 6: Pass roots and the generator option through the agent tools**

In `agent-tools.mjs`, line 18 (the `part_init` definition), replace `revision:str('Exact revision if known'),target:str('dimensioned or visual_reference; default dimensioned')}` with:

```js
revision:str('Exact revision if known'),target:str('dimensioned, visual_reference or tiered; default dimensioned'),generator:str('For target tiered: generator directory under generators/, such as motherboard')}
```

Then make these replacements:
- Line 80: `async function verified(root,state){const before=await snapshot(root,state);const report=await audit(root,state);` becomes `async function verified(root,state,roots){const before=await snapshot(root,state);const report=await audit(root,state,roots);`
- Line 95: ` if(name==='part_init')return runWorkflow('init',root,args);` becomes ` if(name==='part_init')return runWorkflow('init',root,args,roots);`
- Line 105: ` if(name==='part_verify')return verified(root,state);` becomes ` if(name==='part_verify')return verified(root,state,roots);`
- Line 106:
  - `const report=await verified(root,state);` becomes `const report=await verified(root,state,roots);`
  - `return runWorkflow('release',root);` becomes `return runWorkflow('release',root,{},roots);`
- Line 115: ` const report=await audit(root,state),memory=` becomes ` const report=await audit(root,state,roots),memory=`

- [ ] **Step 7: Make fixture build jobs tiered and add the agent review helper**

In `test-library-fixture.mjs`:
- Replace `import {repoRoot} from './roots.mjs';` with `import {repoRoot, resolveRoots} from './roots.mjs';`.
- Replace `import {updateWorkflow} from './evidence-ledger.mjs';` with `import {partRender} from './build-job.mjs';`.

Replace the `createBuildJob` function:
```js
// A SYNTHETIC build job under jobsRoot/motherboard/: initialised and with its receipts attached through the
// workflow, part.json written, and workflow.json build.generator set. Nothing is built yet.
export async function createBuildJob({jobsRoot}, {part = syntheticPart()} = {}) {
  await mkdir(path.join(jobsRoot, 'motherboard'), {recursive: true});
  const job = await mkdtemp(path.join(jobsRoot, 'motherboard', 'synthetic-board-'));
  await runWorkflow('init', job, {kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC test board'});
  await mkdir(path.join(job, 'references'));
  for (const receipt of SYNTHETIC_RECEIPTS) {
    await writeFile(path.join(job, receipt.file), receiptBytes(receipt));
    await runWorkflow('attach-source', job, {id: receipt.id, kind: receipt.kind, file: receipt.file, locator: receipt.locator, view: receipt.view ?? undefined});
  }
  await writeFile(path.join(job, 'part.json'), JSON.stringify(part, null, 2) + '\n');
  await updateWorkflow(job, state => {
    state.build = {generator: 'motherboard'};
  });
  return job;
}
```
with:
```js
// A SYNTHETIC tiered build job under jobsRoot/motherboard/: initialised with the motherboard generator, its
// receipts attached through the workflow, and part.json written. Nothing is built yet.
export async function createBuildJob(roots, {part = syntheticPart()} = {}) {
  const {jobsRoot} = roots;
  await mkdir(path.join(jobsRoot, 'motherboard'), {recursive: true});
  const job = await mkdtemp(path.join(jobsRoot, 'motherboard', 'synthetic-board-'));
  await runWorkflow('init', job, {kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC test board', target: 'tiered', generator: 'motherboard'}, resolveRoots(roots));
  await mkdir(path.join(job, 'references'));
  for (const receipt of SYNTHETIC_RECEIPTS) {
    await writeFile(path.join(job, receipt.file), receiptBytes(receipt));
    await runWorkflow('attach-source', job, {id: receipt.id, kind: receipt.kind, file: receipt.file, locator: receipt.locator, view: receipt.view ?? undefined});
  }
  await writeFile(path.join(job, 'part.json'), JSON.stringify(part, null, 2) + '\n');
  return job;
}
```

Append to the end of the file:

```js
// Review a built SYNTHETIC tiered job the way an agent would: part_render close-ups, a source-backed fact,
// a MOCK validator report, synthetic whole-part comparisons, and stamped type/position/orientation verdicts.
// overrides: {'<interfaceId>/<feature>': Verdict | Verdict[]} replaces single verdicts.
export async function reviewTieredJob(job, {reviewer = AGENT_REVIEWER, overrides = {}} = {}) {
  const read = async file => JSON.parse(await readFile(path.join(job, file), 'utf8'));
  const sha = async file => hash(await readFile(path.join(job, file)));
  const asset = await read('asset.json');
  const modelSha256 = await sha('model.glb');
  await writeFile(path.join(job, 'knowledge.json'), JSON.stringify({assetId: asset.assetId, facts: [{id: 'jhdr1-pins', subject: 'JHDR1', predicate: 'pin_count', value: 10, status: 'verified', sourceIds: ['manual'], conditions: ['SYNTHETIC test only']}]}, null, 2) + '\n');
  await writeFile(path.join(job, 'format.json'), JSON.stringify({tool: 'Khronos glTF Validator', errors: 0, warnings: 0, modelSha256, note: 'MOCK SYNTHETIC TEST'}, null, 2) + '\n');
  const {captures} = await partRender(job);
  const renderSha256 = Object.fromEntries(captures.map(c => [c.renderFile, c.renderSha256]));
  const verdict = what => ({status: 'pass', reason: 'SYNTHETIC ' + what + ' matches the cited photo', reviewer});
  const sockets = asset.interfaces.map(i => ({
    interfaceId: i.id,
    features: Object.fromEntries(['type', 'position', 'orientation'].map(f => [f, overrides[i.id + '/' + f] ?? verdict(i.id + ' ' + f)])),
    renderFiles: captures.filter(c => c.interfaceId === i.id).map(c => c.renderFile),
    referenceSourceIds: ['front']
  }));
  const comparisons = [];
  for (const view of ['front', 'side', 'rear_io']) for (const mode of ['beauty', 'geometry_only']) {
    const renderFile = 'review/appearance-' + view + '-' + mode + '.png', bytes = syntheticPng(512, 512, view + ' ' + mode);
    await writeFile(path.join(job, renderFile), bytes);
    comparisons.push({view, mode, framing: 'whole_part', renderFile, renderSha256: hash(bytes), referenceSourceId: 'front', camera: {position: [60, 200, 50], target: [60, 0, 50], projection: 'perspective', fov: 40}, renderer: {viewport: [512, 512], colorSpace: 'srgb', toneMapping: 'none', exposure: 1, lighting: 'synthetic-test'}});
  }
  const features = Object.fromEntries(['silhouette', 'componentPlacement', 'surfaceDetail', 'materials', 'referenceLikeness'].map(f => [f, {status: 'pass', reason: 'SYNTHETIC fixture assertion'}]));
  const appearance = {modelSha256, features, comparisons, details: ['markings', 'surfacePattern', 'smallComponents', 'materialFinish'].map(kind => ({kind, referenceSourceId: 'front', nodeName: 'body'}))};
  const review = {modelSha256, assetSha256: await sha('asset.json'), inventorySha256: await sha('inventory.json'), knowledgeSha256: await sha('knowledge.json'), renderSha256, sockets, appearance};
  await writeFile(path.join(job, 'review.json'), JSON.stringify(review, null, 2) + '\n');
  return review;
}
```

The helper writes the MOCK validator report and the synthetic whole-part comparisons that the existing appearance gate requires. Beauty renders are out of scope for Plan 2, so a real job meets the appearance floor only once Plan 3's renders exist, or once an agent attaches comparison renders some other way.

- [ ] **Step 8: Run the test to verify it passes**

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 31 `PASS` lines, then `31 generator and build tests passed; all parts, components and sources are synthetic.`, with exit code 0.

These tests check the design rules:
- "A reviewed tiered job releases on agent verdicts alone, with achieved tiers and its tier gap" shows that no human sign-off gate exists.
- "The instance review needs stamped verdicts, and a later human fail overrides an agent pass" shows human precedence.
- "A candidate pin builds and reviews, but the library and tiers gates block release" shows the generate-first workflow.

- [ ] **Step 9: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs && node skills/pc-part-reconstruction/scripts/check-tiers.mjs && node skills/pc-part-reconstruction/scripts/check-build.mjs
```
Expected: 61, 27, 23, 26, 29, 15, 14 and 31 passed. Exit code 0. The `dimensioned` and `visual_reference` tests in `check-workflow.mjs` and `check-agent-tools.mjs` are unchanged and still pass.

- [ ] **Step 10: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/tiered-gates.mjs skills/pc-part-reconstruction/scripts/workflow.mjs skills/pc-part-reconstruction/scripts/evidence-ledger.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/test-library-fixture.mjs skills/pc-part-reconstruction/scripts/check-build.mjs
git commit -m "feat: add the tiered target with instance review, tier caps and the release floor"
```

---

### Task 13: Hook protection for released component versions

A released version, meaning `library/components/<id>/<version>/` holding `release.json`, never changes. `releaseRecordIssues` (Task 6) already detects any change, because `release.json` hashes every file. The hook adds a guard rail for cooperating agents, so they fail fast instead of breaking every pinning job:
- An `Edit`, `Write`, `MultiEdit` or `NotebookEdit` of a file inside a released version is blocked.
- A shell write into a released version is blocked.
- Reading a released version is allowed, and so is `cp -R` of it into a new version directory, which is how a fix starts.

Relative paths resolve against the hook event's `cwd`.

**Files:**
- Modify: `.claude/hooks/protect-evidence.mjs` (lines 4, 35–38, 41 and 44)
- Test: `.claude/hooks/check-protect-evidence.mjs` (line 3, and new tests)

**Interfaces:**
- Consumes: the hook's existing `harmlessRedirects` and `redirectTarget` patterns.
- Produces, in `protect-evidence.mjs`:
  - `decide(event)` now reads `event.cwd`, falling back to `process.cwd()`.
  - The block reason for a released version is `<id>@<version> is released; released component versions never change. Copy the version to a new version directory, change that, and release it with component_release.`
- The `component_*` tools write through Node, not through agent file tools, so the hook never blocks them.

- [ ] **Step 1: Write the failing tests**

In `check-protect-evidence.mjs`, replace line 3, `import {mkdtempSync,symlinkSync} from 'node:fs';`, with `import {mkdtempSync,symlinkSync,mkdirSync,writeFileSync} from 'node:fs';`.

Insert before the line `console.log(passed+' evidence-protection hook tests passed');`:

```js
// A temporary repository with one released and one unreleased SYNTHETIC component version.
const repo=mkdtempSync(path.join(tmpdir(),'pc-hook-library-'));
const released=path.join(repo,'library','components','synthetic-header','1.0.0');
const draft=path.join(repo,'library','components','synthetic-header','1.1.0');
mkdirSync(released,{recursive:true});
mkdirSync(draft,{recursive:true});
writeFileSync(path.join(released,'release.json'),'{}');
const inRepo=(tool,tool_input)=>decide({tool_name:tool,cwd:repo,tool_input}).block;
const bashInRepo=command=>inRepo('Bash',{command});

test('Edits and new files inside a released component version are blocked',()=>{
 assert.equal(inRepo('Edit',{file_path:path.join(released,'mating.mjs'),old_string:'a',new_string:'b'}),true);
 assert.equal(inRepo('Write',{file_path:path.join(released,'golden','combo-0-oblique.png'),content:'x'}),true);
 assert.equal(inRepo('Write',{file_path:'library/components/synthetic-header/1.0.0/component.json',content:'{}'}),true);
 assert.match(decide({tool_name:'Edit',cwd:repo,tool_input:{file_path:path.join(released,'review.json')}}).reason,/synthetic-header@1\.0\.0 is released; released component versions never change/);
});
test('Editing an unreleased component version is allowed',()=>{
 assert.equal(inRepo('Edit',{file_path:path.join(draft,'mating.mjs'),old_string:'a',new_string:'b'}),false);
 assert.equal(inRepo('Write',{file_path:'library/components/synthetic-header/1.1.0/component.json',content:'{}'}),false);
});
test('Shell writes into a released component version are blocked',()=>{
 assert.equal(bashInRepo('sed -i "" s/2.54/2.50/ library/components/synthetic-header/1.0.0/mating.mjs'),true);
 assert.equal(bashInRepo('echo x > library/components/synthetic-header/1.0.0/notes.txt'),true);
 assert.equal(bashInRepo('rm -r '+released),true);
 assert.equal(bashInRepo('cp /tmp/x.png library/components/synthetic-header/1.0.0/golden/'),true);
});
test('Reading a released version and copying it to a new version are allowed',()=>{
 assert.equal(bashInRepo('cat library/components/synthetic-header/1.0.0/mating.mjs'),false);
 assert.equal(bashInRepo('cp -R library/components/synthetic-header/1.0.0 library/components/synthetic-header/1.2.0'),false);
 assert.equal(bashInRepo('sed -i "" s/a/b/ library/components/synthetic-header/1.1.0/mating.mjs'),false);
});
test('A released version is recognised from the hook process with the event cwd',()=>{
 const event=JSON.stringify({tool_name:'Edit',cwd:repo,tool_input:{file_path:'library/components/synthetic-header/1.0.0/mating.mjs'}});
 assert.equal(exitCode(event),2);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: the 26 existing `PASS` lines, then `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` with `false !== true`, and exit code 1.

- [ ] **Step 3: Block writes inside released versions**

In `protect-evidence.mjs`, replace line 4, `import {readFileSync,realpathSync} from 'node:fs';`, with `import {readFileSync,realpathSync,existsSync} from 'node:fs';`.

Between line 35, the closing `}` of `shellWritesEvidence`, and `export function decide(event){`, add:

```js
// A released component version, library/components/<id>/<version>/ holding release.json, never changes:
// fixes go into a new version directory. release.json in the library already matches protectedPaths.
const versionDirectory=/((?:[^\s'"<>|;&()]*[\/\\])?library[\/\\]components[\/\\][^\/\\\s'"<>|;&()]+[\/\\][^\/\\\s'"<>|;&()]+)/g;
// Like writeTokens, without cp: copying a released version is how a new version starts, so cp blocks only
// when its destination is inside a released version.
const versionWriteTokens=/\brm\b|\bmv\b|\btee\b|\btruncate\b|\bdd\b|\bsed\s+(-\w+\s+)*-\w*i|\bperl\s+-\w*i|writeFile|appendFile|unlink|rmSync|renameSync|copyFile|createWriteStream|\bgit\s+(checkout|restore|rm|mv)\b/;

// Released versions (id@version) named in text, with relative paths resolved against cwd.
function releasedVersions(text,cwd){
 const found=new Set();
 for(const m of String(text).matchAll(versionDirectory)){
  const dir=path.resolve(cwd,m[1].replace(/["']/g,''));
  if(existsSync(path.join(dir,'release.json')))found.add(path.basename(path.dirname(dir))+'@'+path.basename(dir));
 }
 return [...found];
}

function shellWritesReleased(command,cwd){
 if(!/library[\/\\]components[\/\\]/.test(command))return [];
 const text=command.replace(harmlessRedirects,' ');
 const hits=new Set();
 for(const m of text.matchAll(redirectTarget))for(const ref of releasedVersions(m[1],cwd))hits.add(ref);
 for(const segment of text.split(/&&|\|\||[;|]/)){
  const words=segment.trim().split(/\s+/);
  if(words[0]==='cp')for(const ref of releasedVersions(words.at(-1),cwd))hits.add(ref);
 }
 if(versionWriteTokens.test(text))for(const ref of releasedVersions(text,cwd))hits.add(ref);
 return [...hits];
}

const releasedReason=refs=>refs.join(', ')+(refs.length>1?' are':' is')+' released; released component versions never change. Copy the version to a new version directory, change that, and release it with component_release.';
```

In `decide`, replace ` const tool=event?.tool_name,input=event?.tool_input??{};` with:

```js
 const tool=event?.tool_name,input=event?.tool_input??{},cwd=typeof event?.cwd==='string'?event.cwd:process.cwd();
```

Before the line `  if(workflowFile.test(file))return workflowDecision(tool,input);`, add:

```js
  const releasedFile=releasedVersions(file,cwd);if(releasedFile.length)return {block:true,reason:releasedReason(releasedFile)};
```

Before the final ` return {block:false};` of `decide`, add:

```js
 if(tool==='Bash'){const refs=shellWritesReleased(String(input.command??''),cwd);if(refs.length)return {block:true,reason:releasedReason(refs)};}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: 31 `PASS` lines, then `31 evidence-protection hook tests passed`, with exit code 0.

- [ ] **Step 5: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs && node skills/pc-part-reconstruction/scripts/check-tiers.mjs && node skills/pc-part-reconstruction/scripts/check-build.mjs
```
Expected: 61, 27, 23, 31, 29, 15, 14 and 31 passed. Exit code 0.

- [ ] **Step 6: Commit**

```bash
git add .claude/hooks/protect-evidence.mjs .claude/hooks/check-protect-evidence.mjs
git commit -m "feat: block direct writes inside released component versions"
```

---

### Task 14: Local model viewer

A browser viewer for any job, ported from the ASUS viewer in `e48523c` and generalised:
- `?job=<repository-relative job path>` names the job. The viewer reads `<job>/model.json` for the GLB.
- It orbits the model, lists interfaces from node extras, and shows the selected interface's ID, component, mating role, contact count, and each contact's position and centre in millimetres.
- Isolate hides everything outside the selected `instance:<id>` group. Geometry only swaps every material for one clay material.
- `&interface=<id>` opens on one interface.

The panel logic lives in `viewer/model-index.js`, which has no DOM code, so `check-viewer.mjs` runs it in Node on a GLB loaded with the vendored `GLTFLoader`. Its contact centres are checked against `contactCentres`, the measure the measured gate uses.

`viewer/serve.mjs` follows the builder-security exposure rule as policy:
- It listens on `127.0.0.1`, hard-coded. It has no host option, and a `host` passed to `startViewer` is ignored. The port comes from argv, with a default of 5181.
- It serves only regular files whose real path is inside the repository root, using `realpath` and `startsWith(root + sep)`.
- Any path segment that starts with a dot is refused before the file system is touched. That covers `..`, `.`, `.git` and `.claude`, raw or percent-encoded.
- A decoded segment that contains `/`, `\` or NUL is also refused.
- Everything refused gets 404. Methods other than GET and HEAD get 405.
- A `Host` header that is not `127.0.0.1:<port>` or `localhost:<port>` gets 403, which stops DNS rebinding.

**Files:**
- Create: `viewer/serve.mjs`
- Create: `viewer/model-index.js`
- Create: `viewer/index.html`
- Create: `viewer/app.js`
- Modify: `PC_ASSET_WORKFLOW.md` (a new section before `## Where files go`)
- Test: `skills/pc-part-reconstruction/scripts/check-viewer.mjs` (new)

**Interfaces:**
- Consumes:
  - The vendored three.js r180 (Task 1): `vendor/three/build/three.module.js`, plus `controls/OrbitControls.js`, `environments/RoomEnvironment.js`, `loaders/GLTFLoader.js` and `utils/BufferGeometryUtils.js` under `vendor/three/examples/jsm/`.
  - The node extras written by `assembleInstances` (Task 9):
    - The `interface:<id>` node carries `{featureType: 'interface', interfaceId, component, matingRole}`, and its parent is the `instance:<id>` group.
    - Contact meshes carry `{featureType: 'contact', interfaceId, contactPosition}`.
  - `model.json` from `modelJson` (Task 9): `{glb: 'model.glb', units: 'metres', ...}`.
  - Used by the test: `generate` (Task 9); `createLibrary`, `fixtureComponents`, `syntheticPart` and `SYNTHETIC_RECEIPTS` from the fixture; `readGeometry` and `contactCentres` (Task 3).
- Produces, in `viewer/serve.mjs`:
  - `export const HOST = '127.0.0.1'` and `export const DEFAULT_PORT = 5181`
  - `export async function createViewerServer({root = <repository root>} = {}): http.Server`, not yet listening.
  - `export async function startViewer({port = DEFAULT_PORT, root} = {}): http.Server`, listening on `HOST`. Port 0 picks a free port. It throws `Port must be an integer from 0 to 65535`.
  - Command line: `node viewer/serve.mjs [port]` prints `Viewer listening on http://127.0.0.1:<port>/viewer/?job=<repository-relative job path>`.
  - `/` and `/viewer/` serve `viewer/index.html`.
- Produces, in `viewer/model-index.js` (it imports `../vendor/three/build/three.module.js`, the same URL as the import map's `three`, so the page has one three.js instance):
  - `export function jobPath(value): string | null`: the normalised repository-relative path. A trailing `/` is dropped. It returns null for a leading `/`, `\`, `:`, an empty segment or a dot-prefixed segment.
  - `export const href = relative => string`: `/` plus each segment percent-encoded.
  - `export function indexInterfaces(root): Map<id, {node, instance, contacts}>`: ordered by ID, with contacts ordered by `contactPosition`.
  - `export function interfaceAt(object, interfaces): string | null`: the interface whose instance group holds `object`.
  - `export function describeInterface(id, entry): {id, component, matingRole, contactCount, contacts: [{position, centreMm: [x, y, z]}]}`
- The page URL is `/viewer/?job=<path>[&interface=<id>]`.

- [ ] **Step 1: Write the failing test**

Create `skills/pc-part-reconstruction/scripts/check-viewer.mjs`:

```js
// Viewer tests: the loopback-only file server, the page's module graph and the interface panel data.
// Every model here is generated from synthetic fixture components.
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp, mkdir, writeFile, readFile, symlink, access} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {HOST, DEFAULT_PORT, startViewer} from '../../../viewer/serve.mjs';
import {jobPath, href, indexInterfaces, interfaceAt, describeInterface} from '../../../viewer/model-index.js';
import {GLTFLoader} from '../../../vendor/three/examples/jsm/loaders/GLTFLoader.js';
import {createLibrary, fixtureComponents, syntheticPart, SYNTHETIC_RECEIPTS} from './test-library-fixture.mjs';
import {generate} from '../../../generators/motherboard/generate.mjs';
import {readGeometry, contactCentres} from './glb-reader.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const repository = fileURLToPath(new URL('../../../', import.meta.url));
const viewerFile = name => path.join(repository, 'viewer', name);
const exists = file => access(file).then(() => true, () => false);

// A raw request: the target goes on the wire unchanged, so '..' and percent escapes reach the server as written.
const request = (port, target, {method = 'GET', headers = {}} = {}) => new Promise((resolve, reject) => {
  const req = http.request({host: HOST, port, path: target, method, headers, agent: false}, res => {
    const chunks = [];
    res.on('data', chunk => chunks.push(chunk)).on('end', () => resolve({status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks)}));
  });
  req.on('error', reject).end();
});
const withViewer = async (options, fn) => {
  const server = await startViewer({port: 0, ...options});
  try {
    return await fn(server.address().port, server);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
};

const roots = await createLibrary();
const files = await generate({part: syntheticPart(), partSha256: 'f'.repeat(64), sources: SYNTHETIC_RECEIPTS, components: await fixtureComponents(roots)});

// A served root with a job, a hidden directory, an in-root symlink and two symlinks that leave the root.
// secret.txt sits next to the root, where '/../secret.txt' would land without the containment check.
const base = await mkdtemp(path.join(tmpdir(), 'viewer-check-'));
const root = path.join(base, 'root'), outside = path.join(base, 'outside');
const job = path.join(root, 'demo', 'motherboard', 'synthetic-board');
await mkdir(job, {recursive: true});
await mkdir(path.join(root, '.git'));
await mkdir(outside);
for (const name of ['model.glb', 'model.json']) await writeFile(path.join(job, name), files[name]);
await writeFile(path.join(base, 'secret.txt'), 'SYNTHETIC secret next to the root');
await writeFile(path.join(outside, 'secret.txt'), 'SYNTHETIC secret outside the root');
await writeFile(path.join(root, '.git', 'config'), '[core]\n');
await writeFile(path.join(root, 'demo', '.hidden'), 'hidden');
await symlink(path.join(job, 'model.json'), path.join(root, 'inside-link.json'));
await symlink(path.join(outside, 'secret.txt'), path.join(root, 'outside-link.txt'));
await symlink(outside, path.join(root, 'outside-dir'));

await test('The viewer listens on 127.0.0.1 only, ignores a host option and has no wildcard bind in its source', async () => {
  assert.equal(HOST, '127.0.0.1');
  assert.equal(DEFAULT_PORT, 5181);
  await withViewer({host: '192.0.2.1'}, async (port, server) => {
    assert.equal(server.address().address, '127.0.0.1');
    assert.equal(server.address().family, 'IPv4');
    assert.ok(port > 0);
  });
  const source = await readFile(viewerFile('serve.mjs'), 'utf8');
  assert.doesNotMatch(source, /0\.0\.0\.0|::|--host|process\.env/);
  assert.match(source, /\.listen\(port, HOST, resolve\)/);
  await assert.rejects(startViewer({port: 70000}), /Port must be an integer from 0 to 65535/);
});

await test('node viewer/serve.mjs <port> prints a loopback URL', async () => {
  const child = spawn(process.execPath, [viewerFile('serve.mjs'), '0'], {stdio: ['ignore', 'pipe', 'pipe']});
  try {
    const line = await new Promise((resolve, reject) => {
      let text = '';
      child.stdout.on('data', chunk => {
        text += chunk;
        if (text.includes('\n')) resolve(text.split('\n')[0]);
      });
      child.once('exit', code => reject(Error('serve.mjs exited with ' + code)));
    });
    assert.match(line, /^Viewer listening on http:\/\/127\.0\.0\.1:\d+\/viewer\/\?job=<repository-relative job path>$/);
    const port = Number(line.match(/:(\d+)\//)[1]);
    assert.equal((await request(port, '/viewer/')).status, 200);
  } finally {
    child.kill();
  }
});

await test('The page, its scripts and vendored three.js are served from the repository, and HEAD has no body', async () => {
  await withViewer({}, async port => {
    for (const target of ['/', '/viewer/', '/viewer/index.html', '/viewer/?job=demo/motherboard/synthetic-board']) {
      const page = await request(port, target);
      assert.equal(page.status, 200, target);
      assert.equal(page.headers['content-type'], 'text/html; charset=utf-8');
      assert.match(page.body.toString('utf8'), /<script type="importmap">/);
    }
    for (const target of ['/viewer/app.js', '/viewer/model-index.js', '/vendor/three/build/three.module.js', '/vendor/three/examples/jsm/loaders/GLTFLoader.js']) {
      const script = await request(port, target);
      assert.equal(script.status, 200, target);
      assert.equal(script.headers['content-type'], 'text/javascript; charset=utf-8');
      assert.equal(script.headers['x-content-type-options'], 'nosniff');
    }
    const head = await request(port, '/viewer/index.html', {method: 'HEAD'});
    assert.equal(head.status, 200);
    assert.equal(head.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(head.body.length, 0);
  });
});

await test('A job model.json and GLB are served byte for byte, and so is a symlink that stays inside the root', async () => {
  await withViewer({root}, async port => {
    const glb = await request(port, '/demo/motherboard/synthetic-board/model.glb');
    assert.equal(glb.status, 200);
    assert.equal(glb.headers['content-type'], 'model/gltf-binary');
    assert.ok(glb.body.equals(files['model.glb']));
    const descriptor = await request(port, '/demo/motherboard/synthetic-board/model.json');
    assert.equal(descriptor.headers['content-type'], 'application/json; charset=utf-8');
    assert.equal(JSON.parse(descriptor.body.toString('utf8')).glb, 'model.glb');
    assert.ok((await request(port, '/inside-link.json')).body.equals(files['model.json']));
  });
});

await test('Traversal, encoded traversal, dot segments, bad escapes, directories and symlinks out of the root get 404', async () => {
  await withViewer({root}, async port => {
    const targets = ['/../secret.txt', '/demo/../../secret.txt', '/%2e%2e/secret.txt', '/demo/%2E%2E/%2e%2e/secret.txt', '/demo/..%2f..%2fsecret.txt', '/%2fsecret.txt', '/demo%5c..%5c..%5csecret.txt',
      '/.git/config', '/demo/.hidden', '/./demo/motherboard/synthetic-board/model.json', '/outside-link.txt', '/outside-dir/secret.txt', '/demo/%E0%A4%A', '/demo/%00', '/demo/', '/demo/missing.glb'];
    for (const target of targets) {
      const response = await request(port, target);
      assert.equal(response.status, 404, target);
      assert.ok(!response.body.toString('utf8').includes('SYNTHETIC secret'), target);
    }
  });
});

await test('Only GET and HEAD are allowed, and a foreign Host header is refused', async () => {
  await withViewer({root}, async port => {
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
      const response = await request(port, '/demo/motherboard/synthetic-board/model.json', {method});
      assert.equal(response.status, 405, method);
      assert.equal(response.headers.allow, 'GET, HEAD');
    }
    assert.equal((await request(port, '/demo/motherboard/synthetic-board/model.json', {headers: {Host: 'attacker.example:' + port}})).status, 403);
    assert.equal((await request(port, '/demo/motherboard/synthetic-board/model.json', {headers: {Host: '127.0.0.1:' + (port + 1)}})).status, 403);
    assert.equal((await request(port, '/demo/motherboard/synthetic-board/model.json', {headers: {Host: 'localhost:' + port}})).status, 200);
  });
});

await test('The import map resolves every module the page loads to a vendored file, with one three.js instance', async () => {
  const page = await readFile(viewerFile('index.html'), 'utf8');
  const imports = JSON.parse(page.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  assert.deepEqual(imports, {three: '/vendor/three/build/three.module.js', 'three/addons/': '/vendor/three/examples/jsm/'});
  assert.match(page, /<script type="module" src="\.\/app\.js"><\/script>/);
  const resolve = (specifier, fromUrl) => {
    if (specifier === 'three') return imports.three;
    if (specifier.startsWith('three/addons/')) return imports['three/addons/'] + specifier.slice('three/addons/'.length);
    return new URL(specifier, 'http://viewer.test' + fromUrl).pathname;
  };
  const seen = new Set();
  const visit = async url => {
    if (seen.has(url)) return;
    seen.add(url);
    const file = path.join(repository, url);
    assert.ok(await exists(file), url);
    if (url === imports.three) return;
    for (const [, specifier] of (await readFile(file, 'utf8')).matchAll(/^\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]/gm)) await visit(resolve(specifier, url));
  };
  await visit('/viewer/app.js');
  assert.ok(['/viewer/model-index.js', '/vendor/three/examples/jsm/controls/OrbitControls.js', '/vendor/three/examples/jsm/environments/RoomEnvironment.js', '/vendor/three/examples/jsm/loaders/GLTFLoader.js', '/vendor/three/examples/jsm/utils/BufferGeometryUtils.js'].every(url => seen.has(url)));
  assert.deepEqual([...seen].filter(url => url.endsWith('three.module.js')), [imports.three]);
});

await test('The interface panel lists each interface with its contacts, matching the GLB the gates measure', async () => {
  const bytes = files['model.glb'];
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const interfaces = indexInterfaces(gltf.scene);
  assert.deepEqual([...interfaces.keys()], ['FAN1', 'JHDR1', 'MH1', 'MH2']);
  const header = describeInterface('JHDR1', interfaces.get('JHDR1'));
  assert.deepEqual({...header, contacts: undefined}, {id: 'JHDR1', component: 'pin-header@1.0.0', matingRole: 'board_header', contactCount: 10, contacts: undefined});
  const measured = contactCentres(readGeometry(bytes), 'JHDR1').sort((a, b) => a.position - b.position);
  assert.deepEqual(header.contacts.map(c => c.position), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  header.contacts.forEach((c, i) => c.centreMm.forEach((v, axis) => assert.ok(Math.abs(v - measured[i].center[axis] * 1000) < 1e-6, 'JHDR1 contact ' + c.position)));
  assert.equal(describeInterface('FAN1', interfaces.get('FAN1')).contactCount, 4);
  assert.deepEqual(describeInterface('MH1', interfaces.get('MH1')), {id: 'MH1', component: 'mount-hole@1.0.0', matingRole: 'mount', contactCount: 0, contacts: []});
  assert.equal(interfaceAt(interfaces.get('JHDR1').contacts[3], interfaces), 'JHDR1');
  assert.equal(interfaceAt(gltf.scene, interfaces), null);
});

await test('Viewer job paths are repository-relative, and their URLs are percent-encoded per segment', async () => {
  assert.equal(jobPath('demo/motherboard/synthetic-board/'), 'demo/motherboard/synthetic-board');
  for (const value of ['', ' ', '/etc/passwd', '../secret', 'demo/../secret', 'demo/./x', 'demo/.git', 'demo//x', 'C:\\jobs', 'http://example.com/x', 'a\\b', null, 42]) assert.equal(jobPath(value), null, String(value));
  assert.equal(href('demo/a b/model#1.glb'), '/demo/a%20b/model%231.glb');
});

console.log(passed + ' viewer tests passed; every model is generated from synthetic components.');
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node skills/pc-part-reconstruction/scripts/check-viewer.mjs`
Expected: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '<repo>/viewer/serve.mjs' imported from <repo>/skills/pc-part-reconstruction/scripts/check-viewer.mjs`, and exit code 1.

- [ ] **Step 3: Write the server**

Create `viewer/serve.mjs`:

```js
#!/usr/bin/env node
// Local viewer server: serves repository files to a browser on this machine only.
// Policy: listens on 127.0.0.1 (hard-coded, no host option), GET and HEAD only, and serves only regular files
// whose real path is inside the repository root. Everything else gets 404. It also refuses foreign Host
// headers (DNS rebinding) and any path segment that starts with a dot (.., ., .git, .claude).
// Usage: node viewer/serve.mjs [port], default 5181, then open http://127.0.0.1:<port>/viewer/?job=<job path>
import http from 'node:http';
import {createReadStream} from 'node:fs';
import {realpath, stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const HOST = '127.0.0.1';
export const DEFAULT_PORT = 5181;
const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg'
};

// The decoded path segments of a raw request target, or null when it must not be served.
function segmentsOf(target) {
  if (typeof target !== 'string' || !target.startsWith('/')) return null;
  const segments = [];
  for (const part of target.split(/[?#]/)[0].split('/').slice(1)) {
    let segment;
    try {
      segment = decodeURIComponent(part);
    } catch {
      return null;
    }
    if (segment.startsWith('.') || /[\\/\0]/.test(segment)) return null;
    segments.push(segment);
  }
  return segments;
}

// An HTTP server for files under root. Tests pass their own root; the command line serves the repository.
export async function createViewerServer({root = repositoryRoot} = {}) {
  const realRoot = await realpath(root);
  const server = http.createServer(async (req, res) => {
    const refuse = (status, headers = {}) => {
      res.writeHead(status, {'Content-Type': 'text/plain; charset=utf-8', ...headers});
      res.end(req.method === 'HEAD' ? undefined : String(status));
    };
    const port = server.address()?.port;
    if (req.headers.host !== HOST + ':' + port && req.headers.host !== 'localhost:' + port) return refuse(403);
    if (req.method !== 'GET' && req.method !== 'HEAD') return refuse(405, {Allow: 'GET, HEAD'});
    const segments = segmentsOf(req.url);
    if (!segments) return refuse(404);
    const relative = segments.join('/');
    const wanted = relative === '' || relative === 'viewer/' ? 'viewer/index.html' : relative;
    let file;
    try {
      file = await realpath(path.join(realRoot, wanted));
      if (!file.startsWith(realRoot + path.sep) || !(await stat(file)).isFile()) return refuse(404);
    } catch {
      return refuse(404);
    }
    res.writeHead(200, {'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff'});
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
  return server;
}

// Listen on 127.0.0.1 only. Port 0 picks a free port, which tests use.
export async function startViewer({port = DEFAULT_PORT, root} = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Port must be an integer from 0 to 65535');
  const server = await createViewerServer({root});
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, HOST, resolve));
  return server;
}

const isMain = process.argv[1] && (await realpath(process.argv[1]).catch(() => null)) === (await realpath(fileURLToPath(import.meta.url)));
if (isMain) {
  const server = await startViewer({port: process.argv[2] === undefined ? DEFAULT_PORT : Number(process.argv[2])});
  const {address, port} = server.address();
  console.log('Viewer listening on http://' + address + ':' + port + '/viewer/?job=<repository-relative job path>');
}
```

- [ ] **Step 4: Write the panel logic**

Create `viewer/model-index.js`:

```js
// What the viewer shows, kept free of the DOM so check-viewer.mjs can run it in Node on a loaded GLB.
// The relative import is the same URL as the page's import map entry for 'three', so both share one module.
import * as THREE from '../vendor/three/build/three.module.js';

// A job path is repository-relative: no leading slash, scheme, backslash or empty segment, and no segment
// that starts with a dot. Returns the normalised path, or null. The server enforces the same rule.
export function jobPath(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\/+$/, '');
  const segments = trimmed.split('/');
  if (!trimmed || trimmed.startsWith('/') || /[\\:]/.test(trimmed) || segments.some(s => !s || s.startsWith('.'))) return null;
  return trimmed;
}

// The server URL of a repository-relative path.
export const href = relative => '/' + relative.split('/').map(encodeURIComponent).join('/');

// Interfaces from node extras: 'interface:<id>' carries featureType 'interface', its parent is the
// 'instance:<id>' group, and contact meshes carry featureType 'contact', interfaceId and contactPosition.
// Returns a Map ordered by interface ID; each entry's contacts are ordered by contactPosition.
export function indexInterfaces(root) {
  root.updateMatrixWorld(true);
  const found = new Map();
  root.traverse(o => {
    if (o.userData?.featureType === 'interface') found.set(o.userData.interfaceId, {node: o, instance: o.parent ?? o, contacts: []});
  });
  root.traverse(o => {
    if (o.userData?.featureType === 'contact') found.get(o.userData.interfaceId)?.contacts.push(o);
  });
  const interfaces = new Map([...found.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  for (const entry of interfaces.values()) entry.contacts.sort((a, b) => a.userData.contactPosition - b.userData.contactPosition);
  return interfaces;
}

// The interface whose instance group holds a clicked object, or null.
export function interfaceAt(object, interfaces) {
  for (let o = object; o; o = o.parent) {
    for (const [id, entry] of interfaces) if (entry.instance === o) return id;
  }
  return null;
}

// What the side panel shows for one interface. Contact centres are world vertex-bounds centres in millimetres,
// the same measure the measured gate uses.
export function describeInterface(id, entry) {
  return {
    id,
    component: entry.node.userData.component ?? 'unknown',
    matingRole: entry.node.userData.matingRole ?? 'unknown',
    contactCount: entry.contacts.length,
    contacts: entry.contacts.map(c => ({
      position: c.userData.contactPosition,
      centreMm: new THREE.Box3().setFromObject(c, true).getCenter(new THREE.Vector3()).multiplyScalar(1000).toArray()
    }))
  };
}
```

- [ ] **Step 5: Write the page**

Create `viewer/index.html`:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="icon" href="data:,">
  <title>PC part model viewer</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #eaedef; color: #1e272c; font: 14px 'Segoe UI', Arial, sans-serif; }
    main { display: grid; grid-template-columns: minmax(0, 1fr) 320px; height: 100dvh; }
    #stage { position: relative; min-width: 0; overflow: hidden; background: radial-gradient(ellipse at 45% 40%, #fafbfc, #d4dadd); }
    canvas { display: block; width: 100%; height: 100%; touch-action: none; }
    #note { position: absolute; bottom: 15px; left: 18px; color: #506168; pointer-events: none; }
    aside { background: #fff; padding: 24px 22px; overflow: auto; border-left: 1px solid #d7dddf; }
    small { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #5d696e; }
    h1 { font-size: 21px; line-height: 1.15; margin: 8px 0 12px; word-break: break-word; }
    label { display: block; font-weight: 600; margin: 18px 0 8px; }
    select, button { font: inherit; }
    select { width: 100%; padding: 8px; background: #fff; border: 1px solid #b7c1c5; border-radius: 5px; }
    button { border: 1px solid #b6c0c5; background: #fff; color: #253239; border-radius: 5px; padding: 7px 10px; cursor: pointer; }
    button:hover, button[aria-pressed=true] { background: #dae7e8; }
    #controls { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
    dt { font-size: 12px; color: #59696f; margin-top: 10px; }
    dd { margin: 2px 0; }
    #contacts { max-height: 260px; overflow: auto; font: 12px ui-monospace, Menlo, monospace; white-space: pre; }
    #status { color: #485d63; }
    @media (max-width: 720px) { main { display: flex; flex-direction: column; } #stage { min-height: 58dvh; } aside { border: 0; } }
  </style>
  <script type="importmap">
    {"imports": {"three": "/vendor/three/build/three.module.js", "three/addons/": "/vendor/three/examples/jsm/"}}
  </script>
</head>
<body>
  <main>
    <section id="stage">
      <canvas aria-label="Interactive part model"></canvas>
      <span id="note">Drag to orbit · Scroll to zoom · Click a part to select its interface</span>
    </section>
    <aside>
      <small>Model viewer</small>
      <h1 id="title">No job selected</h1>
      <p id="status" role="status">Open /viewer/?job=&lt;repository-relative job path&gt;</p>
      <div id="controls">
        <button id="whole">Whole part</button>
        <button id="isolate" aria-pressed="false" disabled>Isolate</button>
        <button id="geometry" aria-pressed="false">Geometry only</button>
      </div>
      <label for="interfaces">Interface</label>
      <select id="interfaces"><option value="">Whole part</option></select>
      <dl id="info"></dl>
      <div id="contacts"></div>
    </aside>
  </main>
  <script type="module" src="./app.js"></script>
</body>
</html>
```

Create `viewer/app.js`:

```js
// Browser viewer for any job: /viewer/?job=<repository-relative job path>[&interface=<id>]. Reads <job>/model.json
// for the GLB, lists interfaces from node extras and shows each interface's contacts. Uses the vendored three.js r180.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {jobPath, href, indexInterfaces, interfaceAt, describeInterface} from './model-index.js';

const $ = selector => document.querySelector(selector);
const stage = $('#stage'), canvas = $('canvas'), status = $('#status');

const renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.0005, 20);
const controls = new OrbitControls(camera, canvas);
const environment = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(environment, 0.04).texture;
pmrem.dispose();
environment.dispose();
scene.add(new THREE.HemisphereLight(0xffffff, 0xb6c1c9, 0.9));
const key = new THREE.DirectionalLight(0xfffaf0, 1.1);
key.position.set(-0.3, 0.8, -0.25);
scene.add(key);

let model = null, interfaces = new Map(), selected = '', isolated = false, geometryOnly = false;
const originals = new Map();
const clay = new THREE.MeshStandardMaterial({color: 0xa8a9ac, roughness: 0.8, metalness: 0});

const draw = () => renderer.render(scene, camera);
controls.addEventListener('change', draw);
function resize() {
  renderer.setSize(stage.clientWidth, stage.clientHeight, false);
  camera.aspect = stage.clientWidth / Math.max(stage.clientHeight, 1);
  camera.updateProjectionMatrix();
  draw();
}
new ResizeObserver(resize).observe(stage);

// Orbit around an object, far enough back to fit its bounding sphere. Models are in metres.
function frame(object) {
  const sphere = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere());
  const distance = Math.max(sphere.radius, 0.002) / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.1;
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(new THREE.Vector3(-0.6, 0.9, 0.7).normalize(), distance);
  camera.near = distance / 1000;
  camera.far = distance * 100;
  camera.updateProjectionMatrix();
  controls.update();
  draw();
}

function isInside(object, ancestor) {
  for (let o = object; o; o = o.parent) if (o === ancestor) return true;
  return false;
}

function applyVisibility() {
  const keep = isolated && selected ? interfaces.get(selected).instance : null;
  model.traverse(o => {
    if (o.isMesh) o.visible = !keep || isInside(o, keep);
  });
  draw();
}

function setGeometryOnly(flag) {
  geometryOnly = flag;
  model.traverse(o => {
    if (o.isMesh) o.material = flag ? clay : originals.get(o);
  });
  $('#geometry').setAttribute('aria-pressed', String(flag));
  draw();
}

function setIsolated(flag) {
  isolated = flag && !!selected;
  $('#isolate').setAttribute('aria-pressed', String(isolated));
  applyVisibility();
}

// The side panel: interface ID, component, mating role, contact count, then each contact's position and centre.
function show(description) {
  const info = $('#info');
  info.replaceChildren();
  for (const [term, value] of [['Interface', description.id], ['Component', description.component], ['Mating role', String(description.matingRole).replaceAll('_', ' ')], ['Contacts', String(description.contactCount)]]) {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = term;
    dd.textContent = value;
    info.append(dt, dd);
  }
  const rows = description.contacts.map(c => String(c.position).padStart(4) + '  ' + c.centreMm.map(v => v.toFixed(2).padStart(9)).join(' '));
  $('#contacts').textContent = rows.length ? ' pos       x mm      y mm      z mm\n' + rows.join('\n') : '';
}

function select(id) {
  selected = interfaces.has(id) ? id : '';
  $('#interfaces').value = selected;
  $('#isolate').disabled = !selected;
  if (!selected) {
    isolated = false;
    $('#isolate').setAttribute('aria-pressed', 'false');
    $('#info').replaceChildren();
    $('#contacts').textContent = '';
    applyVisibility();
    return frame(model);
  }
  show(describeInterface(selected, interfaces.get(selected)));
  applyVisibility();
  frame(interfaces.get(selected).instance);
}

async function start() {
  const query = new URLSearchParams(location.search), job = jobPath(query.get('job'));
  if (!job) throw Error('Open /viewer/?job=<repository-relative job path>, for example demo/motherboard/synthetic-board');
  $('#title').textContent = job;
  const response = await fetch(href(job + '/model.json'));
  if (!response.ok) throw Error('Cannot read ' + job + '/model.json (HTTP ' + response.status + ')');
  const descriptor = await response.json();
  const glb = jobPath(job + '/' + descriptor.glb);
  if (!glb) throw Error('model.json glb must be a job-relative path');
  model = (await new GLTFLoader().loadAsync(href(glb))).scene;
  scene.add(model);
  interfaces = indexInterfaces(model);
  model.traverse(o => {
    if (o.isMesh) originals.set(o, o.material);
  });
  for (const id of interfaces.keys()) $('#interfaces').add(new Option(id, id));
  $('#interfaces').onchange = () => select($('#interfaces').value);
  $('#whole').onclick = () => select('');
  $('#isolate').onclick = () => setIsolated(!isolated);
  $('#geometry').onclick = () => setGeometryOnly(!geometryOnly);
  let down = [0, 0];
  canvas.onpointerdown = e => {
    down = [e.clientX, e.clientY];
  };
  canvas.onpointerup = e => {
    if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
    const box = canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - box.x) / box.width) * 2 - 1, -((e.clientY - box.y) / box.height) * 2 + 1), camera);
    const id = interfaceAt(ray.intersectObject(model, true).find(h => h.object.visible)?.object, interfaces);
    if (id) select(id);
  };
  resize();
  select(query.get('interface') ?? '');
  status.textContent = descriptor.glb + ' · ' + interfaces.size + ' interfaces · ' + (descriptor.units ?? 'unknown units');
}

start().catch(e => {
  status.textContent = e.message;
  console.error(e);
});
```

- [ ] **Step 6: Document the viewer**

In `PC_ASSET_WORKFLOW.md`, insert before the line `## Where files go`:

```markdown
## View a model
Run `node viewer/serve.mjs 5181`, then open `http://127.0.0.1:5181/viewer/?job=<repository-relative job path>`, adding `&interface=<id>` to open on one interface. The server listens on 127.0.0.1 only and serves repository files read-only.

```

- [ ] **Step 7: Run the test to verify it passes**

Run: `node skills/pc-part-reconstruction/scripts/check-viewer.mjs`
Expected: 9 `PASS` lines, then `9 viewer tests passed; every model is generated from synthetic components.`, with exit code 0.

- [ ] **Step 8: Check the page and sweep for wildcard binds**

Generate any synthetic model into a scratch job under the repository, for example with the Task 15 demo command once that exists. Then run `node viewer/serve.mjs 5181`, open `http://127.0.0.1:5181/viewer/?job=<that job>&interface=JHDR1`, and confirm three things: the header and its ten pins are framed, the panel lists contacts 1 to 10 with centres in millimetres, and Isolate and Geometry only both work. Stop the server afterwards.

Run: `grep -rnE "0\.0\.0\.0|'::'|\"::\"|--host" viewer skills .claude generators library`
Expected: exactly one line, the `check-viewer.mjs` assertion that forbids them:
`skills/pc-part-reconstruction/scripts/check-viewer.mjs:73:  assert.doesNotMatch(source, /0\.0\.0\.0|::|--host|process\.env/);`

- [ ] **Step 9: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs && node skills/pc-part-reconstruction/scripts/check-tiers.mjs && node skills/pc-part-reconstruction/scripts/check-build.mjs && node skills/pc-part-reconstruction/scripts/check-viewer.mjs
```
Expected: 61, 27, 23, 31, 29, 15, 14, 31 and 9 passed. Exit code 0.

- [ ] **Step 10: Commit**

```bash
git add viewer/serve.mjs viewer/model-index.js viewer/index.html viewer/app.js skills/pc-part-reconstruction/scripts/check-viewer.mjs PC_ASSET_WORKFLOW.md
git commit -m "feat: add a loopback-only model viewer that lists interfaces and their contacts"
```

---

### Task 15: End-to-end library loop and a viewable demo job

One test drives the whole M1 loop through agent tools, the way an agent runs it:
1. Each synthetic component is taken through `component_render`, agent verdicts and `component_release`.
2. A job goes through `part_init` (tiered), `source_attach` for each receipt, a written `part.json`, `part_build`, `part_render` plus review, `part_verify` and `part_release`.
3. After release it calls `release_verify` and `library_impact`, then `component_deprecate`, then hand-edits the GLB.
4. It records `part_next` after each job step, so the guidance an agent follows is part of the contract.

Writing the test exposed two defects, fixed here:
- **Unbuilt tiered jobs got the wrong guidance.** Before `part_build`, `part_next` said `Identify exact model/revision and write asset.json using the contract`. In a tiered job `asset.json` is generated, so the guidance is now to write `part.json`, then to run `part_build`.
- **Deprecation also failed the rebuild gate.** `resolveComponent` read the release record only for `released` versions, so a deprecated version resolved with `releaseSha256: null`. The regenerated `build-manifest.json` then differed, and the rebuild gate told the agent to run `part_build`. A deprecated version keeps its intact release record. Its `componentSha256` excludes `status` and `deprecation`. So it now keeps `releaseSha256` too, and deprecation fails only the library gate, plus the tiers it feeds.

`demo-library-job.mjs` runs the same loop with a temporary library and writes the released job to `demo/motherboard/synthetic-board`, which is git-ignored, for the viewer. It never overwrites an existing demo job.

**Files:**
- Modify: `skills/pc-part-reconstruction/scripts/library.mjs` (line 249)
- Modify: `skills/pc-part-reconstruction/scripts/tiered-gates.mjs` (line 10, and a new function before line 134)
- Modify: `skills/pc-part-reconstruction/scripts/workflow.mjs` (lines 12 and 37)
- Modify: `skills/pc-part-reconstruction/scripts/test-library-fixture.mjs` (line 11, and an appended helper)
- Create: `skills/pc-part-reconstruction/scripts/demo-library-job.mjs`
- Create: `.gitignore`
- Modify: `PC_ASSET_WORKFLOW.md` (the `## View a model` section from Task 14)
- Test: `skills/pc-part-reconstruction/scripts/check-library.mjs` (line 391)
- Test: `skills/pc-part-reconstruction/scripts/check-build.mjs` (lines 10 and 201–202, and a new test)
- Test: `skills/pc-part-reconstruction/scripts/check-viewer.mjs` (line 6, and a new test)

**Interfaces:**
- Consumes:
  - The agent tools through `executeTool(name, input, {roots})`: `component_render`, `component_release`, `component_deprecate`, `library_impact`, `part_init`, `source_attach`, `part_next`, `part_build`, `part_verify`, `part_release` and `release_verify` (Tasks 8, 11 and 12).
  - From the fixture: `approveComponent`, `reviewTieredJob`, `syntheticPart`, `SYNTHETIC_RECEIPTS` and `FIXTURE_COMPONENTS`.
  - `PART_FILE` (Task 10) and `confined` (`job-files.mjs`).
  - `startViewer`, `href` and `indexInterfaces` (Task 14).
- Produces, in `tiered-gates.mjs`:
  - `export async function tieredUnbuilt(root): {ready: false, status, gates: [identity], next, independentWork}`
    - Without `part.json`: status `needs_evidence`, next `Write part.json from cited sources: identity, body, inventory, and instances pinned to library components with placement evidence; then run part_build`.
    - With `part.json`: status `needs_work`, next `Run part_build to generate asset.json, model.glb and the other outputs from part.json`.
- In `workflow.mjs`, `audit` returns `tieredUnbuilt(root)` for a tiered job without `asset.json`. Other targets are unchanged.
- In `library.mjs`, `resolveComponent` checks the release record of `released` and `deprecated` versions. A deprecated version with an intact record keeps its `releaseSha256`, is still `usable: false`, and has the single issue `<ref> is deprecated; only released components can ship`.
- Produces, in `test-library-fixture.mjs`:
  - `export async function runSyntheticLoop(roots, job): {components: [{ref, renders, release}], build, verify, release, steps: [{step, status, next}]}`
  - The steps are `attached`, `part.json`, `built` and `reviewed`.
- Produces `demo-library-job.mjs`:
  - `export const DEMO_JOB = 'demo/motherboard/synthetic-board'`
  - Command line: `node skills/pc-part-reconstruction/scripts/demo-library-job.mjs [root]`, where root defaults to the repository.
  - It prints `Released SYNTHETIC demo job demo/motherboard/synthetic-board with interfaces JHDR1, FAN1, MH1, MH2` and `View it: node viewer/serve.mjs 5181, then open http://127.0.0.1:5181/viewer/?job=demo/motherboard/synthetic-board`.
  - If the job exists, it exits 1 with `demo/motherboard/synthetic-board already exists under <root>; remove that directory to regenerate it`.

- [ ] **Step 1: Write the failing tests and the loop helper**

In `test-library-fixture.mjs`, replace line 11, `import {partRender} from './build-job.mjs';`, with:

```js
import {partRender} from './build-job.mjs';
import {executeTool} from './agent-tools.mjs';
```

Append to the end of `test-library-fixture.mjs`:

```js
// The whole SYNTHETIC library loop through agent tools, the way an agent runs it. Every fixture component is
// rendered, reviewed with agent verdicts and released. Then a tiered job at `job` is initialised, its receipts
// are attached, part.json is written, and the job is built, reviewed, verified and released.
// steps records part_next after each job step. The demo job and the end-to-end test both use this.
export async function runSyntheticLoop(roots, job) {
  const call = (name, input) => executeTool(name, input, {roots});
  const steps = [];
  const next = async step => {
    const result = await call('part_next', {job});
    steps.push({step, status: result.status, next: result.next});
  };
  const components = [];
  for (const ref of Object.keys(FIXTURE_COMPONENTS)) {
    const rendered = await call('component_render', {component: ref});
    await approveComponent(roots.libraryRoot, ref);
    components.push({ref, renders: rendered.renders.length, release: await call('component_release', {component: ref})});
  }
  await call('part_init', {job, kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC test board', target: 'tiered', generator: 'motherboard'});
  await mkdir(path.join(job, 'references'));
  for (const receipt of SYNTHETIC_RECEIPTS) {
    await writeFile(path.join(job, receipt.file), receiptBytes(receipt));
    await call('source_attach', {job, id: receipt.id, kind: receipt.kind, file: receipt.file, locator: receipt.locator, ...(receipt.view ? {view: receipt.view} : {})});
  }
  await next('attached');
  await writeFile(path.join(job, 'part.json'), JSON.stringify(syntheticPart(), null, 2) + '\n');
  await next('part.json');
  const build = await call('part_build', {job, reason: 'SYNTHETIC first build'});
  await next('built');
  await reviewTieredJob(job);
  await next('reviewed');
  const verify = await call('part_verify', {job});
  const release = await call('part_release', {job});
  return {components, build, verify, release, steps};
}
```

In `check-library.mjs`, after line 391, `  assert.equal(after.componentSha256, before.componentSha256);`, add:

```js
  assert.equal(after.releaseSha256, before.releaseSha256);
```

In `check-build.mjs`:
- In line 10, the fixture import, replace `reviewTieredJob, AGENT_REVIEWER` with `reviewTieredJob, runSyntheticLoop, AGENT_REVIEWER`.
- Replace lines 201–202, from `  await deprecateComponent(partial, 'fan-header@1.0.0', 'SYNTHETIC superseded');` to the `assert.match` line that follows it, with:

```js
  await deprecateComponent(partial, 'fan-header@1.0.0', 'SYNTHETIC superseded');
  const deprecated = await gatesOf(job, partial);
  assert.deepEqual(statuses(deprecated), ['library:fail', 'measured:pass', 'rebuild:pass']);
  assert.match(issuesOf(deprecated, 'library'), /fan-header@1\.0\.0 is deprecated; only released components can ship/);
```

Insert before the line `console.log(passed + ' generator and build tests passed; all parts, components and sources are synthetic.');`:

```js
await test('The whole loop runs through agent tools, and its release still reports deprecation and tampering', async () => {
  const roots = resolveRoots(await createLibrary());
  const job = path.join(roots.jobsRoot, 'motherboard', 'synthetic-loop');
  const call = (name, input) => executeTool(name, input, {roots});
  const loop = await runSyntheticLoop(roots, job);
  assert.deepEqual(loop.components.map(c => [c.ref, c.renders, c.release.released]), [['pin-header@1.0.0', 6, true], ['fan-header@1.0.0', 3, true], ['mount-hole@1.0.0', 3, true]]);
  assert.deepEqual(loop.steps, [
    {step: 'attached', status: 'needs_evidence', next: 'Write part.json from cited sources: identity, body, inventory, and instances pinned to library components with placement evidence; then run part_build'},
    {step: 'part.json', status: 'needs_work', next: 'Run part_build to generate asset.json, model.glb and the other outputs from part.json'},
    {step: 'built', status: 'needs_work', next: 'Run scripts/validate-glb.mjs against the current GLB; attach the report to model.json'},
    {step: 'reviewed', status: 'ready', next: 'Package verified artifacts'}
  ]);
  assert.deepEqual([loop.build.revision, loop.build.next], [1, 'Run part_render for interface close-ups, then part_next']);
  assert.equal(loop.verify.ready, true);
  assert.equal(loop.release.released, true, JSON.stringify(loop.release));
  assert.deepEqual(loop.release.tiers.interfaces, {JHDR1: 'T2', FAN1: 'T1', MH1: 'T2', MH2: 'T2'});
  assert.equal((await call('release_verify', {job})).current, true);
  assert.deepEqual((await call('library_impact', {component: 'fan-header@1.0.0'})).pinned.map(p => p.job), ['motherboard/synthetic-loop']);

  // Deprecation blocks the next release through the library gate; the existing release still describes its files.
  await call('component_deprecate', {component: 'fan-header@1.0.0', reason: 'SYNTHETIC ramp on the wrong side'});
  const deprecated = await call('part_verify', {job});
  assert.deepEqual(deprecated.gates.filter(g => g.status !== 'pass').map(g => g.id), ['library', 'tiers']);
  assert.equal((await call('part_release', {job})).released, false);
  assert.equal((await call('release_verify', {job})).current, true);

  // A contact moved by hand makes the release stale and is an integrity error.
  await editGlb(job, gltf => {
    const pin = gltf.nodes.find(n => n.name === 'JHDR1/pin3');
    pin.translation = (pin.translation ?? [0, 0, 0]).map((v, axis) => (axis === 0 ? v + 0.0005 : v));
  });
  const stale = await call('release_verify', {job});
  assert.deepEqual([stale.current, stale.changedFiles], [false, ['model.glb']]);
  const tampered = await call('part_verify', {job});
  assert.equal(tampered.status, 'needs_review');
  assert.equal(tampered.next, 'Run part_build; never edit generated outputs by hand');
  assert.match(tampered.gates.find(g => g.id === 'measured').issues.join('; '), /JHDR1 contacts: Contact 3 is 0\.5000 mm from its grid cell/);
});
```

In `check-viewer.mjs`, replace line 6, `import {spawn} from 'node:child_process';`, with `import {spawn, execFileSync} from 'node:child_process';`. Then insert before the line `console.log(passed + ' viewer tests passed; every model is generated from synthetic components.');`:

```js
await test('The demo command releases a synthetic job that the viewer serves, and it never overwrites one', async () => {
  const demoRoot = await mkdtemp(path.join(tmpdir(), 'viewer-demo-'));
  const script = path.join(repository, 'skills', 'pc-part-reconstruction', 'scripts', 'demo-library-job.mjs');
  const out = execFileSync(process.execPath, [script, demoRoot], {encoding: 'utf8'});
  assert.match(out, /^Released SYNTHETIC demo job demo\/motherboard\/synthetic-board with interfaces JHDR1, FAN1, MH1, MH2$/m);
  assert.match(out, /^View it: node viewer\/serve\.mjs 5181, then open http:\/\/127\.0\.0\.1:5181\/viewer\/\?job=demo\/motherboard\/synthetic-board$/m);
  await withViewer({root: demoRoot}, async port => {
    const descriptor = JSON.parse((await request(port, '/demo/motherboard/synthetic-board/model.json')).body.toString('utf8'));
    const glb = await request(port, href('demo/motherboard/synthetic-board/' + descriptor.glb));
    assert.equal(glb.status, 200);
    const gltf = await new GLTFLoader().parseAsync(glb.body.buffer.slice(glb.body.byteOffset, glb.body.byteOffset + glb.body.byteLength), '');
    assert.deepEqual([...indexInterfaces(gltf.scene).keys()], ['FAN1', 'JHDR1', 'MH1', 'MH2']);
  });
  let status = 0, stderr = '';
  try {
    execFileSync(process.execPath, [script, demoRoot], {encoding: 'utf8', stdio: 'pipe'});
  } catch (e) {
    status = e.status;
    stderr = e.stderr;
  }
  assert.equal(status, 1);
  assert.match(stderr, /^demo\/motherboard\/synthetic-board already exists under .+; remove that directory to regenerate it$/m);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: 27 `PASS` lines, then `AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:` with `+ null` and `- '<64 hex>'`, and exit code 1.

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 10 `PASS` lines, then `AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:` with `actual: [ 'library:fail', 'measured:pass', 'rebuild:fail' ]`, and exit code 1.

Run: `node skills/pc-part-reconstruction/scripts/check-viewer.mjs`
Expected: 9 `PASS` lines, then `Error: Command failed:` with `Cannot find module '<repo>/skills/pc-part-reconstruction/scripts/demo-library-job.mjs'`, and exit code 1.

- [ ] **Step 3: Keep the release record of deprecated versions**

In `library.mjs` `resolveComponent`, replace line 249, `  else {`, which follows the `only released components can ship` line, with:

```js
  if (['released', 'deprecated'].includes(loaded.component.status)) {
```

Run: `node skills/pc-part-reconstruction/scripts/check-library.mjs`
Expected: `29 store and library tests passed; all components and sources are synthetic.`

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 31 `PASS` lines, then `AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:`. The diff shows `+     next: 'Identify exact model/revision and write asset.json using the contract'` for the `attached` and `part.json` steps. Exit code 1.

- [ ] **Step 4: Route unbuilt tiered jobs to part.json and part_build**

In `tiered-gates.mjs`, replace line 10, `import {buildGates, loadGenerator} from './build-job.mjs';`, with `import {PART_FILE, buildGates, loadGenerator} from './build-job.mjs';`.

Before line 134, `// The build gates (library, measured, rebuild) plus the tiers gate, which holds the release floor.`, add:

```js
// The audit of a tiered job with no asset.json yet: write part.json first, then part_build generates the rest.
export async function tieredUnbuilt(root) {
  const written = await confined(root, PART_FILE).then(() => true, () => false);
  const action = written
    ? 'Run part_build to generate asset.json, model.glb and the other outputs from part.json'
    : 'Write part.json from cited sources: identity, body, inventory, and instances pinned to library components with placement evidence; then run part_build';
  return {
    ready: false,
    status: written ? 'needs_work' : 'needs_evidence',
    gates: [{id: 'identity', status: 'unknown', issues: [written ? 'Not built yet: part_build generates asset.json from part.json' : 'part.json is missing'], action}],
    next: action,
    independentWork: written ? [] : ['Gather the manufacturer manual, front, rear I/O and side references, and the drawings that place each component']
  };
}
```

In `workflow.mjs`, in line 12, the `tiered-gates.mjs` import, replace `tieredFindingsGate,tieredGates}` with `tieredFindingsGate,tieredGates,tieredUnbuilt}`. Then insert before line 37, ` if(!asset){add('identity','unknown',['Asset contract is missing'],...`:

```js
 if(!asset&&tiered)return tieredUnbuilt(root);
```

Run: `node skills/pc-part-reconstruction/scripts/check-build.mjs`
Expected: 32 `PASS` lines, then `32 generator and build tests passed; all parts, components and sources are synthetic.`, with exit code 0.

- [ ] **Step 5: Write the demo command and ignore its output**

Create `skills/pc-part-reconstruction/scripts/demo-library-job.mjs`:

```js
#!/usr/bin/env node
// Writes a SYNTHETIC released tiered job to demo/motherboard/synthetic-board, for the viewer. It runs the whole
// library loop through agent tools against a temporary library and store. Nothing here describes real hardware.
// demo/ is git-ignored. Usage: node skills/pc-part-reconstruction/scripts/demo-library-job.mjs [root]
// root defaults to the repository; tests pass a temporary directory.
import {access} from 'node:fs/promises';
import path from 'node:path';
import {repoRoot, resolveRoots} from './roots.mjs';
import {createLibrary, runSyntheticLoop} from './test-library-fixture.mjs';

export const DEMO_JOB = 'demo/motherboard/synthetic-board';

const root = path.resolve(process.argv[2] ?? repoRoot);
const job = path.join(root, DEMO_JOB);
if (await access(job).then(() => true, () => false)) {
  console.error(DEMO_JOB + ' already exists under ' + root + '; remove that directory to regenerate it');
  process.exit(1);
}
const library = await createLibrary();
const loop = await runSyntheticLoop(resolveRoots({...library, jobsRoot: path.join(root, 'demo')}), job);
if (!loop.release.released) {
  console.error('The demo job did not release: ' + loop.release.next);
  process.exit(1);
}
console.log('Released SYNTHETIC demo job ' + DEMO_JOB + ' with interfaces ' + Object.keys(loop.release.tiers.interfaces).join(', '));
console.log('Its library is temporary (' + library.root + '), so part_verify from the CLI fails the gates that read the library; the files are for viewing.');
console.log('View it: node viewer/serve.mjs 5181, then open http://127.0.0.1:5181/viewer/?job=' + DEMO_JOB);
```

Create `.gitignore`:

```
demo/
```

In `PC_ASSET_WORKFLOW.md`, after the line that ends `The server listens on 127.0.0.1 only and serves repository files read-only.`, add:

```markdown
For a synthetic example, first run `node skills/pc-part-reconstruction/scripts/demo-library-job.mjs`. It runs the whole library loop through the agent tools against a temporary library and writes the released job `demo/motherboard/synthetic-board`. `demo/` is git-ignored.
```

Run: `node skills/pc-part-reconstruction/scripts/check-viewer.mjs`
Expected: 10 `PASS` lines, then `10 viewer tests passed; every model is generated from synthetic components.`, with exit code 0.

- [ ] **Step 6: Run the demo and open it**

Run: `node skills/pc-part-reconstruction/scripts/demo-library-job.mjs`
Expected: three lines, `Released SYNTHETIC demo job demo/motherboard/synthetic-board with interfaces JHDR1, FAN1, MH1, MH2`, `Its library is temporary (<tmp>), ...` and `View it: node viewer/serve.mjs 5181, then open http://127.0.0.1:5181/viewer/?job=demo/motherboard/synthetic-board`. Exit code 0.

Run: `git check-ignore -v demo/motherboard/synthetic-board/model.glb`
Expected: `.gitignore:1:demo/	demo/motherboard/synthetic-board/model.glb`

Run: `git status --short`
Expected: no `demo/` entries.

Run `node viewer/serve.mjs 5181`, then open `http://127.0.0.1:5181/viewer/?job=demo/motherboard/synthetic-board&interface=FAN1`. Confirm that the four-pin header is framed and that the panel lists contacts 1 to 4 at x = 60.00, 62.54, 65.08 and 67.62 mm. Then do the Task 14 Step 8 checks of Isolate and Geometry only, and stop the server.

- [ ] **Step 7: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs && node skills/pc-part-reconstruction/scripts/check-tiers.mjs && node skills/pc-part-reconstruction/scripts/check-build.mjs && node skills/pc-part-reconstruction/scripts/check-viewer.mjs
```
Expected: 61, 27, 23, 31, 29, 15, 14, 32 and 10 passed. Exit code 0.

- [ ] **Step 8: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/library.mjs skills/pc-part-reconstruction/scripts/tiered-gates.mjs skills/pc-part-reconstruction/scripts/workflow.mjs skills/pc-part-reconstruction/scripts/test-library-fixture.mjs skills/pc-part-reconstruction/scripts/demo-library-job.mjs skills/pc-part-reconstruction/scripts/check-library.mjs skills/pc-part-reconstruction/scripts/check-build.mjs skills/pc-part-reconstruction/scripts/check-viewer.mjs .gitignore PC_ASSET_WORKFLOW.md
git commit -m "feat: run the whole library loop end to end, guide unbuilt tiered jobs and add a viewable demo job"
```

---

### Task 16: Documentation of generated jobs, the library, the viewer and the checks

The routing docs still describe only hand-authored jobs and list four checks. This task does five things:
- It teaches generated jobs and the component lifecycle in the agent loop.
- It adds the tiered files and gates to the path and gate reference.
- It routes `SKILL.md` and `AGENTS.md` to them.
- It lists all nine checks with their counts.

No code changes, so the counts stay at their Task 15 values.

**Files:**
- Modify: `AGENTS.md` (lines 11–16 and 18)
- Modify: `skills/pc-part-reconstruction/SKILL.md` (lines 11, 17 and 29)
- Modify: `skills/pc-part-reconstruction/references/agent-loop.md` (lines 12, 44, 45 and 52)
- Modify: `skills/pc-part-reconstruction/references/workflow.md` (lines 23, 30 and 61)
- Modify: `PC_ASSET_WORKFLOW.md` (step 4 of `## The loop`, and the paragraph under `## Checks`)

**Interfaces:**
- Consumes the behaviour of Tasks 6–15 as documented in their Interfaces sections. Tool names, gate IDs, file names, the release floor and the tierGap semantics must match them.
- Produces no code. The `#generated-jobs-and-the-component-library` anchor in `agent-loop.md` is linked from `SKILL.md`.

- [ ] **Step 1: Route AGENTS.md to generated jobs and list every check**

In `AGENTS.md`, replace lines 11–16, from `After tool changes, run:` to `    node .claude/hooks/check-protect-evidence.mjs`, with:

```text
Generated jobs (target tiered) are built from part.json and pinned library components. Write part.json, call part_build, then part_render. Never edit the generated asset.json, inventory.json, model.json, model.glb or build-manifest.json by hand; part_build records model revisions itself. Components live in library/components/<id>/<version>/ and ship only after component_release; a released version never changes. To look at a model, run node viewer/serve.mjs 5181 and open http://127.0.0.1:5181/viewer/?job=<job path>.

After tool, library or generator changes, run:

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

In line 18, replace `registry review files and the workflow.json ledger anchor.` with `registry review files, the workflow.json ledger anchor and files inside released component versions.`

- [ ] **Step 2: Route SKILL.md**

In `skills/pc-part-reconstruction/SKILL.md`, after line 11, which starts `- To execute or resume a job, read [the agent loop]`, add:

```markdown
- For generated (tiered) jobs, part.json, part_build and library components, read [generated jobs](references/agent-loop.md#generated-jobs-and-the-component-library).
```

At the end of line 17, after `Save a handoff when independent progress is exhausted.`, add ` In a generated job, change part.json or pin another component version and call part_build; never edit its outputs or call model_revision.`

Replace line 29, `Use validated connector models when available. Repeated family-level defects should repair the shared connector profile and trigger checks of affected jobs. Continue useful ...`, keeping its last sentence, with:

```markdown
Use released library components when available. Repair a repeated family-level defect in a new version of the shared component, then use library_impact to find the affected jobs and rebuild them. Continue useful provisional geometry/knowledge work while precise evidence is missing, with estimates labeled.
```

- [ ] **Step 3: Document generated jobs in the agent loop**

In `skills/pc-part-reconstruction/references/agent-loop.md`:
- In line 12, replace `Default target: dimensioned. ` with `Default target: dimensioned. Target tiered with a generator (a directory under generators/, such as motherboard) creates a generated job; see [generated jobs](#generated-jobs-and-the-component-library). `
- In line 45, replace `and edits that touch its ledger anchor.` with `edits that touch its ledger anchor, and writes inside released component versions.`
- In line 52, replace `Run check-agent-tools.mjs, check-workflow.mjs, check-contract.mjs and .claude/hooks/check-protect-evidence.mjs after tool changes.` with `Library tools take their roots from the execution context; the CLI always uses the repository's library/, store/ and jobs/. After tool, library or generator changes, run check-agent-tools.mjs, check-workflow.mjs, check-contract.mjs, check-library.mjs, check-geometry.mjs, check-tiers.mjs, check-build.mjs, check-viewer.mjs and .claude/hooks/check-protect-evidence.mjs.`
- Before line 44, `## Session memory`, insert:

```markdown
## Generated jobs and the component library
A tiered job is generated. The agent writes part.json: identity, body, inventory and instances. Each instance pins a library component as id@x.y.z, with its placement and its position and identity evidence, each at a tier from T0 to T3 and citing job source receipts. part_build resolves the pins and runs the job's generator. It writes model.glb, asset.json, inventory.json, model.json and build-manifest.json, and records a model revision when the GLB changes, within the revision budget. Never edit those outputs: the rebuild gate regenerates them and reports any difference, and model_revision refuses generated jobs. part_build does not run the glTF validator; run scripts/validate-glb.mjs when part_next asks.

part_build also builds a job that pins a draft or candidate library component, so the model can be inspected; the library gate then fails and blocks release. It refuses a job-local component (components/ inside the job) by name: promote it to library/components to build.

part_render writes mating_face, oblique and geometry_only close-ups of each interface to review/closeups/<id>-<mode>.png. The tiered review.json records type, position and orientation verdicts per interface on those renders, with cited sources. Every verdict carries reviewer {type: human or agent, id, session}. Agent verdicts satisfy every gate, and the latest human verdict takes precedence. Contact gender, counts, layout and keying come from the measured gate and the pinned component's release judgments instead.

The measured gate checks contacts and mating frames in the GLB against part.json and the components. Each interface earns a tier from its evidence and passed checks. Release needs the floor, T1 for every interface and T0 for appearance. requiredTiers in workflow.json may set a higher target, which does not block release. Open findings on T0 and T1 checks block release; findings on T2 and T3 checks lower the interface's tier. release.json records tiers, requiredTiers and tierGap, the interfaces released below their required tier.

A component version lives in library/components/<id>/<version>/: component.json (status draft, then candidate), mating.mjs (geometry built with library/kernel), golden/ and review.json. component_render writes the golden renders. A reviewer records stamped judgments in review.json: housingProfile, cavity, contactShape, contactLayout, polarization, retention and matingFace. component_release runs the schema, golden, render, judgment and source gates and only then marks the version released. A released version never changes; fix it in a new version. component_deprecate marks a released version deprecated, which fails the library gate of every job pinning it; library_impact lists those jobs. An existing release.json still describes its files after a deprecation, so check library_impact before reusing one.

To look at a model, run node viewer/serve.mjs 5181 and open http://127.0.0.1:5181/viewer/?job=<job path>. node skills/pc-part-reconstruction/scripts/demo-library-job.mjs writes a synthetic released job to demo/motherboard/synthetic-board to try it with.
```

- [ ] **Step 4: Add the tiered files and gates to the path and gate reference**

In `skills/pc-part-reconstruction/references/workflow.md`, after line 23, which ends `Do not relocate existing job files just to match the suggested tree.`, insert:

````markdown
A generated (tiered) job holds:
~~~text
job/
  workflow.json                 as above, plus build.generator and requiredTiers
  part.json                     agent-written identity, body, inventory, pinned instances and evidence
  model.glb                     written by part_build, with asset.json, inventory.json, model.json and build-manifest.json
  format.json                   validator report named by model.json
  knowledge.json, review.json   agent-written; review.json holds stamped instance verdicts
  review/closeups/              part_render close-ups, <interface>-<mode>.png
~~~
````

In line 30 of the original file, the `workflow.json` row of the required-artifacts table, replace `target:dimensioned or visual_reference;` with `target:dimensioned, visual_reference or tiered (tiered adds build.generator and requiredTiers);`.

After line 61 of the original file, the `| Findings |` row, insert:

```markdown
| Library | Tiered: every pinned component version is released and intact, and its cited library sources are intact in the store |
| Measured | Tiered: contacts sit on their component grid and mating frames match part.json placements, measured from the GLB |
| Rebuild | Tiered: regenerating from part.json and the pinned components reproduces the current outputs; a changed output is an integrity error |
| Tiers | Tiered: every interface reaches T1 and appearance reaches T0, the release floor; release.json lists interfaces below requiredTiers in tierGap |

For tiered jobs the measurements gate does not apply. The review gate checks stamped type, position and orientation verdicts, appearance is the only fidelity review, and open findings on T2 and T3 checks lower tiers instead of blocking.
```

- [ ] **Step 5: Update the overview and the check counts**

In `PC_ASSET_WORKFLOW.md`, in step 4 of `## The loop`, replace `4. Generate the model and source-backed knowledge. ` with `4. Generate the model and source-backed knowledge; for a generated job, write part.json and run part_build. `

Replace the paragraph under `## Checks`, which starts `Run the skill’s check-agent-tools.mjs`, with:

```markdown
Run the nine check scripts listed in [AGENTS.md](AGENTS.md) after changing tools, the library or generators. Current coverage includes 61 tool/persistence, 27 coordinator, 23 connector/evidence, 31 hook, 29 store/library, 15 geometry, 14 tier, 32 build and 10 viewer cases. Synthetic fixtures test software decisions; they do not certify real hardware.
```

- [ ] **Step 6: Check the docs against the code**

Run: `grep -rn "After tool changes, run\|58 tool\|26 hook\|validated connector models" AGENTS.md PC_ASSET_WORKFLOW.md skills/pc-part-reconstruction`
Expected: no output.

Run: `grep -c "generated-jobs-and-the-component-library" skills/pc-part-reconstruction/SKILL.md skills/pc-part-reconstruction/references/agent-loop.md`
Expected: two lines, one per file, each ending in `:1`. The section heading `## Generated jobs and the component library` is the anchor's target.

Read the new `agent-loop.md` section next to these sources, and confirm every tool name, file name, gate ID and judgment name in it exists there:
- the `toolDefinitions` in `agent-tools.mjs`
- `BUILD_OUTPUTS` in `build-job.mjs`
- `JUDGMENTS` in `library.mjs`
- `RELEASE_FLOOR` in `tiers.mjs`

- [ ] **Step 7: Run all checks**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs && node skills/pc-part-reconstruction/scripts/check-library.mjs && node skills/pc-part-reconstruction/scripts/check-geometry.mjs && node skills/pc-part-reconstruction/scripts/check-tiers.mjs && node skills/pc-part-reconstruction/scripts/check-build.mjs && node skills/pc-part-reconstruction/scripts/check-viewer.mjs
```
Expected: 61, 27, 23, 31, 29, 15, 14, 32 and 10 passed, 242 in all. Exit code 0.

- [ ] **Step 8: Commit**

```bash
git add AGENTS.md PC_ASSET_WORKFLOW.md skills/pc-part-reconstruction/SKILL.md skills/pc-part-reconstruction/references/agent-loop.md skills/pc-part-reconstruction/references/workflow.md
git commit -m "docs: document generated jobs, the component library, the viewer and all nine checks"
```

---

## Spec coverage

| Spec section | Covered by | Not in this plan |
|---|---|---|
| 1 Decisions, including the 2026-12-08 reviewer revision | Deviation 2; Tasks 7, 8 and 12 (stamped verdicts, agent-runnable releases) | Calibration (section 8, a later milestone) |
| 2 Architecture and one-way dependencies | Tasks 1, 2, 6, 9 and 14; the three.js boundary in Global Constraints | `registry/` (milestone 3) |
| 3 Quality tiers, part gates and release floor | Tasks 5 and 12; deviations 3, 4, 7 and 13 | Per-interface `requiredTiers` overrides |
| 4 Component library, release gates and change propagation | Tasks 6, 7, 8, 13 and 15 | Skins; `mates` pair definitions in `mating_assess` (`mates` is validated and stored only) |
| 5 Parts, generator contract and escape hatch | Tasks 9, 10 and 11; deviations 5, 6 and 9 | Kind rules, `extends` and appearance registration (Plan 3); cables |
| 6 Tools | Tasks 8 and 11; deviation 10 | Registry tools and `run.mjs` (milestone 3) |
| 7 Measured checks: rebuild, contacts, frames, render files | Tasks 4, 5, 10 and 11, each with a bypass test | Kind rules, skins, keep-out, mesh health, appearance metrics |
| 9 Integrity hardening | Plan 1 (`2026-12-07-integrity-hardening.md`); Task 13 adds released-version protection | |
| 10 Storage | Task 1 (`put`, `get`, `has`, `pathFor`, LFS attributes); component `release.json` records source licenses (Task 7) | A job `release.json` recording the most restrictive license among its inputs, because job receipts carry no license yet |
| 11 Code layout | File Structure above | |
| 12 ASUS migration | | Plan 3 of milestone 1 |
| 13 Error handling | Library gate on draft, candidate or deprecated pins (Tasks 10 and 15); generator errors reported by gates, never thrown (Task 10); rebuild mismatch as an integrity error, and budget exhaustion (Task 11) | Registry statuses `integrity_error` and `budget_exhausted` are milestone 3; jobs report `needs_review` with `integrityError` |
| 14 Testing | Per-module checks, golden tests (Task 7), determinism (Tasks 2 and 9), bypass tests (Tasks 10 and 13), the end-to-end loop (Task 15) | The `run.mjs` end-to-end test (milestone 3) |
