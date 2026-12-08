# Component library, generators and job registry — design

Date: 2026-12-07
Status: draft for review
Scope: how the PC-part reconstruction workflow scales from one hand-built job (ASUS B650E) to thousands of SKUs across every part kind.

## 1. Context and decisions

Today each job is a craft project. The ASUS job carries its own geometry code (`model/build.js`), contract generator (`scripts/contract.py`), photo registration (`scripts/register.py`), review script (`scripts/review.py`), renderer and a vendored copy of three.js. A second board would copy and edit all of it. The `dimensioned` target needs exact-part drawings for every interface, so most consumer parts could never release. The gates check consistency and freshness, but most visual verdicts are self-reported and assigned per connector kind rather than per instance.

Decisions made while drafting this design:

| Question | Decision |
|---|---|
| Consumers | Interactive 3D builder, assembly animation, fit/clearance checking and compatibility knowledge, all four |
| Scale | Designed for thousands of SKUs. Runs sequentially for now; parallel agent swarms come later without format changes |
| Human review | No human sign-off gate (revised 2026-12-08). The AI reviewer's verdicts decide; the user inspects generated results afterwards and requests changes, which arrive as human verdicts or findings |
| Kinds | All: motherboard, fan, memory, CPU, GPU, PSU, cable, case, plus storage. `cpu` and `storage` are new kinds |
| Geometry source | Hybrid. Mating geometry comes from parametric, testable code; appearance comes from CAD-derived skins or photo textures |
| Orchestration | Plain Node CLI and loop, following AGENTS.md. No LangGraph or other framework |

Goals:
- A new SKU needs data (`part.json` plus sources), not code.
- Each connector family is modelled, tested and reviewed once per version, then reused.
- Parts release at the tier their evidence supports, and consumers filter by tier.
- Every gate either measures something itself or records who made the judgment.
- The AI reviewer decides judgments; its reliability is measured against the user's spot checks.

Non-goals for this design:
- Physics or collision simulation beyond keep-out and envelope checks.
- A public distribution pipeline. License flags are recorded; publishing is separate.
- Building the parallel swarm itself. Leases and locks make it possible later.
- A web UI beyond generated contact sheets and reports.
- An S3 storage backend. Only the interface is defined; local plus git LFS is implemented.

## 2. Architecture

```
library/
  components/<id>/<semver>/   component.json · mating.mjs · skins/ · golden/
  sources/                    standards and supplier drawings, content-addressed
generators/<kind>/generate.mjs
generators/shared/            appearance registration, texturing, export, tagging
jobs/<kind>/<sku>/            part.json, workflow.json, review.json, evidence-ledger.jsonl
                              generated: asset.json, inventory.json, model.glb, build-manifest.json
registry/
  catalog.jsonl               what to build (authoritative)
  index.json                  derived status and usage (never hand-edited)
  calibration.jsonl           paired human/AI verdicts
  review-policy.json          review mode per check type
  run.mjs                     batch runner
store/sha256/<ab>/<hash>      binaries (git LFS now)
skills/pc-part-reconstruction/scripts/   existing gate engine, extended
```

Dependencies flow one way: library ← generators ← jobs ← gates ← registry. Released library versions never change. Jobs pin the exact component and generator versions they use.

## 3. Quality tiers

The job-level `dimensioned` / `visual_reference` target is replaced by tiers recorded per interface and for the part envelope.

| Tier | Meaning | Unlocks |
|---|---|---|
| T0 visual | Looks like the product. Connector type, position and orientation correct | 3D builder |
| T1 semantic | Gender, positions, populated count, layout, pinout and keying verified from a manual or spec | Compatibility knowledge |
| T2 nominal | Mating frame and dimensions from a standard or an identified supplier drawing; measured checks pass | Assembly animation |
| T3 measured | Exact-part dimensions, envelope and keep-out within tolerance | Fit and clearance claims |

### Achieved tier per interface

An interface's achieved tier is the highest tier whose requirements all pass:

- T0: model annotation coverage; appearance gate; socket-geometry `housingProfile`, `matingFace` and `orientation` pass; review `type`, `position` and `orientation` pass.
- T1: T0 plus contract fields `gender`, `positions`, `populated`, `layout`, `pin1` and `polarization` verified with sources; review `contactGender`, `pinCount`, `pinLayout` and `keying` pass; socket-geometry `contactShape`, `contactLayout` and `polarization` pass.
  - `pinout` must also be verified when the component declares `pinoutRequired: true`. That applies to user-wired connectors such as fan, power, front-panel, USB and audio headers.
  - Host interfaces such as CPU sockets, DIMM, PCIe and M.2 slots use `pinoutRequired: false`. For them, T1 means family, generation, keying and contact counts verified, because compatibility follows the standard rather than pin-by-pin wiring.
  - Contactless mounts mark the contact fields not applicable, as the existing obligations already do. Their T1 is identity plus position.
- T2: T1 plus component shape tier ≥ T2, placement evidence ≥ T2, `frame` verified, and the measured checks in section 7 pass.
- T3: T2 plus exact-part critical dimensions within tolerance (today's measurements and dimension review), plus verified envelope and keep-out.

An instance's tier is the lower of the component's shape tier and the tier of its placement evidence:
- photo registration → T0
- form-factor standard position, such as ATX holes or slot pitch → T2
- manufacturer board drawing or calibrated measurement → T3

### Part gates and release

These gates must pass for any release: configuration, identity, references, inventory, semantics (contract validity), format, knowledge, library, rebuild, integrity and findings.

Release floor: every interface at T1 or above, and appearance at T0. A released part whose catalog `requiredTiers` are not yet met is `released` with a recorded `tierGap`, and the runner keeps scheduling it at lower priority.

Findings map onto tiers through their `feature`:

| Feature | Tier |
|---|---|
| type, position, orientation, opening | T0 |
| contactGender, pinCount, pinLayout, keying, pinout, electrical | T1 |
| dimensions, retention | T2 |
| clearance | T3 |

An open finding caps its interface below the finding's tier. T0 and T1 findings therefore block release. T2 and T3 findings lower the achieved tier instead of blocking.

Consumers read achieved tiers from `release.json`. `mating_assess` refuses mechanical or clearance answers below T2 or T3 respectively.

Migration: existing `dimensioned` jobs get `requiredTiers` of T3 everywhere. `visual_reference` jobs get T0 appearance and T1 interfaces.

## 4. Component library

A component is one connector or mount family variant, for example `pc-fan-4pin-header`, `pin-header`, `eps8-receptacle`, `pcie-slot`, `ddr5-udimm-slot`, `am5-socket`, `atx-mount-hole`, `rj45-jack` or `fan-frame`. Versions follow semver and move through draft → candidate → released → deprecated.

### component.json

```json
{ "id": "pc-fan-4pin-header", "version": "1.0.0", "status": "released",
  "matingRole": "board_header", "gender": "male_pin", "pinoutRequired": true,
  "params": { "color": {"enum": ["black", "white"]}, "guide": {"enum": ["left", "right"]} },
  "contacts": { "positions": 4, "layout": {"rows": 1, "cols": 4, "missing": []},
                "pin1": {"localMm": [-3.81, 0, 0]},
                "pinout": [{"pos": 1, "function": "GND", "direction": "reference"}] },
  "keying": "pc-fan-polarized-ramp",
  "dimensions": { "pitch": {"value": 2.54, "toleranceMm": 0.05, "tier": "T2", "source": "lib:molex-47053-dwg"} },
  "frame": { "origin": "pin1 base", "insertionAxis": [0, 1, 0] },
  "keepOut": [],
  "supplierParts": [{"part": "Molex 47053-1000", "source": "lib:molex-47053-dwg"}],
  "mates": [{"component": "pc-fan-4pin-plug", "pinMap": "1:1"},
            {"component": "pc-fan-3pin-plug", "pinMap": "1-3:1-3"}],
  "shapeTier": "T2" }
```

The `pinout` in the example is shortened to one pin. Released components list every populated position.

Parametric families such as `pin-header` (rows, columns, missing positions, shroud) and `pcie-slot` (x1, x4, x16) declare their allowed parameters. Generated semantics such as positions and layout come from those parameters.

### mating.mjs

`export function build(params)` returns `{ object3d, contacts, frame, keepOut }`.
- It is pure: no file system, network, clock or random input.
- Every contact node carries `extras {interfaceId, featureType: "contact", contactPosition}`. The instance ID is applied by the generator.
- `export function expected(params)` returns the values the golden tests measure against: count, grid, pitch, pin-1 location and outline.

### Skins

Skins are optional appearance meshes, for example converted from a supplier's STEP file. A check enforces that a skin:
- shares the component's local frame
- contains no contact-tagged nodes
- stays inside the mating envelope plus a declared margin

### Component release gates

A component version releases when:
1. `component.json` validates, using the same rules as `validateAsset`, applied to each parameter combination.
2. Golden tests pass for every allowed parameter combination: build, export, then measure count, grid, pitch, pin-1 location and outline against `expected()` within tolerance.
3. Golden renders exist (mating face, oblique, geometry-only) and their hashes are recorded.
4. Required judgments are recorded under the review policy in section 8.
5. Every `source` resolves to a hashed entry in `library/sources/`.

### Pair compatibility

`mates` defines compatibility once per component pair, including subset pin maps such as a 3-pin plug on a 4-pin header. `mating_assess` uses the component pair definition plus each instance's achieved tier and electrical ratings, so no evidence needs to be written for each SKU pair.

### Change propagation

- A new component version makes `library_impact` list every job pinned to the old one. Each job moves up explicitly: rebuild, re-verify, record a revision.
- A defect that belongs to the whole family is recorded against the component, not the job.
- Deprecating a version opens a `library` finding on every job that pins it.

## 5. Parts and generators

### part.json

The agent's per-SKU output is data only.

```json
{ "identity": {"kind": "motherboard", "manufacturer": "ASUS", "model": "B650E MAX GAMING WIFI W",
               "revision": null, "formFactor": "ATX"},
  "extends": null,
  "body": { "outline": "ATX", "thicknessMm": {"value": 1.6, "tier": "T0", "sources": ["side"]},
            "features": [{"type": "heatsink", "skin": "lib:asus-vrm-white@1.0.0", "placement": {}}] },
  "appearance": { "views": [{"source": "front", "registration": {"points": [[129, 48], [771, 48]]}}] },
  "instances": [
    { "id": "CHA_FAN1", "component": "pc-fan-4pin-header@1.0.0", "params": {"color": "black"},
      "placement": {"positionMm": [212.4, 0, 18.6], "rotationDeg": 0, "side": "top"},
      "evidence": { "position": {"tier": "T0", "sources": ["front"], "locator": "manual p.17"},
                    "identity": {"tier": "T1", "sources": ["manual"], "locator": "p.21"} } } ],
  "facts": [] }
```

`extends` points to a released base job for variants such as colour versions, and the job overrides only what differs. It requires a cited source showing the layout is identical; a similar appearance alone is not accepted.

### Generator contract

`generators/<kind>/generate.mjs` takes `part.json` plus the library and produces `model.glb`, `asset.json`, `inventory.json` and `build-manifest.json`. It is deterministic: the same inputs give the same bytes.

Agents run it only through the `part_build` tool. That tool records a model revision whenever the output GLB hash changes and enforces the revision budget, replacing the manual `model_revision` call.

In order, the generator:

1. Validates `part.json` against the kind schema.
2. Resolves pinned components. A draft or deprecated component makes the library gate fail.
3. Builds the body.
4. Places each instance.
5. Runs the shared appearance step: photo registration, projection, and masks where skins replace the photo.
6. Tags nodes and exports in metres.

`build-manifest.json` records:
- the generator ID and version
- each component ID, version and content hash
- the `part.json` hash, input source hashes and output hashes

### Kind rules

Each generator carries kind rules, each citing a source in `library/sources/`:
- motherboard outlines and mounting-hole positions by form factor
- fan frame sizes and hole spacing
- ATX and SFX PSU envelopes
- CPU package outlines and contact counts by socket
- GPU slot width and PCIe edge position relative to the bracket
- case motherboard-tray standoff patterns

They run as measured gates (section 7).

### Escape hatch

A shape the library lacks becomes a job-local component under `jobs/<kind>/<sku>/components/`, which is always draft. The library gate fails, so the job cannot release, and the registry flags it for promotion.

### Cables

A cable is two component ends plus a path with a length. Each end is an instance with its own evidence.

## 6. Registry and batch runner

### Catalog

`registry/catalog.jsonl` holds one line per requested SKU:

```json
{"sku": "asus-b650e-max-gaming-wifi-w", "kind": "motherboard", "manufacturer": "ASUS",
 "model": "B650E MAX GAMING WIFI W", "revision": null, "priority": 2,
 "requiredTiers": {"appearance": "T0", "interfaces": "T1", "envelope": "T2"},
 "sourceHints": ["https://example.invalid/manual.pdf"]}
```

The SKU key is the normalized manufacturer + model + revision, and duplicates are rejected.

### Index

`registry_build` scans every job (`workflow.json`, `part.json`, `build-manifest.json`, `release.json`, ledger head and lease) and writes `registry/index.json`. Per job it records:
- status, achieved tiers, tier gap and open findings
- component and generator versions
- whether the release is still current
- run cost: agent turns, wall time and revisions

It also keeps a reverse lookup from each component version to the jobs that use it. The index can always be rebuilt from the jobs.

### Statuses

| Status | Meaning |
|---|---|
| new | In the catalog, no job directory yet |
| needs_work | A gate fails and the agent can fix it |
| needs_evidence | Missing sources or measurements that research may find |
| blocked_on_input | Waiting for a human measurement or decision. The request is recorded |
| budget_exhausted | Revision budget reached while model-dependent gates fail |
| integrity_error | Ledger anchor broken, rebuild hash mismatch, or a stale lock |
| ready | All release gates pass, not yet released |
| released | `release.json` matches current inputs |
| release_stale | `release.json` exists but inputs changed since |

### Tools added to agent-tools.mjs

- `registry_build`
- `registry_report`: counts by kind × status × tier, the gates that block most often, the components causing most findings, reviewer agreement, and cost per kind.
- `registry_next`: order is priority, then release_stale, needs_work, new, then tier-gap jobs. It skips needs_evidence, blocked_on_input, budget_exhausted and integrity_error.
- `job_claim` / `job_unclaim`: writes `jobs/<kind>/<sku>/.lease` with `{owner, claimedAt, expiresAt}`.
- `library_impact`
- `release_verify`
- `part_build`: section 5.
- `review_submit` and `review_record`: section 8.

### Runner

`node registry/run.mjs --max N --agent-cmd "<command>"` is a plain loop:

1. `registry_next`
2. `job_claim`
3. Run one builder session on the job, capped in turns and time.
4. Run one separate reviewer session (section 8).
5. `part_verify`
6. `registry_build`
7. `job_unclaim`

It is sequential now. Parallel runners later are N copies of this loop: leases and per-job ledger locks make that safe. Library changes are done by a separate library-maintainer role, never inside part jobs.

## 7. Measured checks

These are computed by scripts from the GLB, manifest and sources, with no reviewer involved:

- Rebuild: regenerate from `build-manifest.json` inputs; output hashes must match.
- Contacts: count, grid fit, pitch from contact centres, pin-1 location, uniqueness. Partly exists today as annotation coverage.
- Frames: world transform of each interface node equals `frame` and placement.
- Kind rules: outline and envelope, mounting holes, frame size and hole spacing, package outline.
- Skins: frame, no tagged contacts, within envelope.
- Keep-out: no other part geometry inside an interface's keep-out volume; interfaces do not intersect.
- Mesh health: degenerate triangles, triangle and texture budgets per kind.
- Appearance metrics: silhouette overlap and edge alignment between each render and its registered reference, with per-kind thresholds.
- Render files: real PNG or JPEG files whose pixel size matches the declared viewport.

Each new check gets a test that tries to bypass it and asserts the check fails.

## 8. Review and calibration

Every check is one of three kinds:
- **Measured:** section 7.
- **Judgment:** visual decisions, such as housing profile, contact shape, keying appearance and appearance likeness.
- **Evidence claim:** a tier with sources, covered by the existing receipt and hash gates.

### Reviewer identity

Every judgment verdict carries `reviewer: {type: "human" | "agent", id, session}`.
- The builder session cannot review its own job. The runner starts a separate reviewer session whose permissions allow reading the job and calling `review_submit`, which stamps `type: "agent"`.
- Humans record verdicts with `review_record`, which stamps `type: "human"`. Hooks block agent sessions from calling it.
- This stops a cooperating agent from crossing roles. It does not authenticate a person.

### Policy now

Revised 2026-12-08: there is no human sign-off gate. The AI reviewer's verdict decides every judgment, so generation and release never wait for a person. Every verdict still records its reviewer.

The user inspects generated results afterwards from a contact sheet, extended from today's `review/index.html`, per job or per component version, and requests changes:
- A human verdict on the same judgment takes precedence over the agent verdict. A human `fail` fails the gate even when the agent passed it.
- Other corrections arrive as ordinary findings, which reopen or block under the tier rules.

Where both verdicts exist, the pair is appended to `registry/calibration.jsonl`, so the AI reviewer's reliability is measured from the user's spot checks:

```json
{"checkType": "socket.contactShape", "kind": "motherboard", "component": "pc-fan-4pin-header@1.0.0",
 "job": "asus-b650e-max-gaming-wifi-w", "humanVerdict": "fail", "aiVerdict": "pass",
 "measured": null, "date": "2026-12-07"}
```

### Calibration use

- An escaped defect is an AI pass where the human failed. It can raise a check type to `ai_sampled` in `registry/review-policy.json`, which asks the user to spot-check 10% of items plus every item the AI marks `uncertain`. Even then, nothing waits on the user.
- Policy changes and their reasons are appended to the calibration ledger.
- Components are reviewed once per version, so spot checks are best spent on new component versions first.

## 9. Integrity hardening

- **Ledger anchor.** `workflow.json` stores `ledger: {entries, head}`, updated on each append. The snapshot hash excludes this field, so appending does not reopen resolutions. The gate fails if the ledger is missing, shorter than the anchor, or its entry at the anchor position has a different hash. A ledger longer than the anchor is accepted, which covers a crash between appending and updating the anchor.
- **Revisions.** The current GLB must match `build-manifest.json`, and only `part_build` records revisions. Revision count and budget changes are written to the ledger as a new `budget` entry type with a reason. A budget that differs from the logged value fails the integrity gate.
- **Release.** `release_verify` re-hashes inputs against `release.json`. The registry shows `release_stale` when they differ.
- **Hooks for runner sessions.** Claude Code PreToolUse hooks deny agent writes to:
  - `release.json`
  - `evidence-ledger.jsonl`
  - `registry/calibration.jsonl`
  - `registry/review-policy.json`
  - released `library/components/*/*` versions

  This covers both file-edit tools and shell commands. A Stop hook runs `part_verify` at the end of each session.

These controls detect accidents and stop a cooperating agent from crossing boundaries. They are not tamper-proof against someone with write access, and the design does not claim they are.

## 10. Storage

- Binaries (sources, renders, GLBs, skins) are stored once in `store/sha256/<ab>/<hash>` and tracked with git LFS. Jobs reference them through receipts, which already carry `sha256`.
- `store.mjs` exposes `put(bytes) → hash` and `get(hash) → bytes`. A later S3 backend implements the same two calls.
- Sources and anything derived from them, including photo textures, carry `license: "restricted" | "redistributable"`. `release.json` records the most restrictive flag among its inputs.

## 11. Code layout

The gate engine stays in `skills/pc-part-reconstruction/scripts/`. New modules, each with one purpose:

| Module | Purpose |
|---|---|
| `library.mjs` | Resolve, validate and test components; `library_impact` |
| `generators/<kind>/generate.mjs`, `generators/shared/*.mjs` | Part generation |
| `measured-checks.mjs` | Section 7 |
| `tiers.mjs` | Achieved tier per interface and part (section 3) |
| `registry.mjs` | Catalog, index, statuses, leases, next, report |
| `review-policy.mjs` | Policy and calibration |
| `store.mjs` | Content-addressed storage |

New code uses ordinary readable formatting. Existing files are reformatted only where they are being changed anyway.

## 12. ASUS migration (first regression job)

- Collapse its 36 interface families into roughly 20–25 components, mostly by turning the many pin headers into one parametric `pin-header`. Builders come from `model/build.js` and pinouts from the `scripts/contract.py` tables.
- `model/registration.json` becomes `part.json` instances and placements.
- `scripts/register.py` becomes `generators/shared/appearance`.
- Acceptance:
  - The regenerated GLB has the same 77 interface IDs and 1,647 tagged contacts, with each contact's world position within 0.05 mm of the current GLB.
  - Existing ledger history, including the 4 open findings, is preserved.
  - The migration revision is recorded with a logged `budget` entry.

## 13. Error handling

| Condition | Result |
|---|---|
| Missing evidence | needs_evidence, with a measurement request in the job and the registry |
| Waiting on a person | blocked_on_input |
| Draft or deprecated component | Library gate fails and the job cannot release |
| Generator error | needs_work, with the error saved in `workflow-report.json` |
| Rebuild mismatch, broken ledger anchor, stale lock | integrity_error |
| Runner crash | Lease expires and the job returns to the queue |
| Revision budget reached | budget_exhausted. Only a logged `budget` entry extends it |

## 14. Testing

- Synthetic-fixture unit tests per module, following the existing `check-*.mjs` style.
- Golden tests per component version.
- Determinism: generate twice, identical bytes.
- One bypass attempt per new gate, asserting failure.
- End to end: a synthetic fan goes from catalog line to `released` through `run.mjs` with a stub agent command.
- The existing 83 tests keep passing, updated where the tier model replaces `dimensioned` / `visual_reference`.

## 15. Milestones

Each milestone gets its own implementation plan.

1. **Library foundation and motherboard generator.** `library.mjs`, `tiers.mjs`, `measured-checks.mjs` (contacts, frames, rebuild), `store.mjs`, integrity hardening, ASUS migration.
2. **Simple kinds.** Fan, memory and CPU generators, about 10 SKUs each released at T0+T1 under AI review, with user spot checks. Calibration logging starts.
3. **Registry and remaining kinds.** `registry.mjs`, `run.mjs`, reports, then GPU, PSU, case, cable and storage generators, plus kind rules for each.
4. **Calibration and parallel runs.** Use calibration data to target spot checks, then run parallel runners.

## 16. Assumptions

- git LFS is available for the store.
- Headless agent sessions (`claude -p` or Codex equivalents) can run with limited tool permissions and hooks.
- Supplier drawings or STEP files exist for common connector families. Where they don't, components stay at T1 shape tier.
- Form-factor rules are entered only from cited standards in `library/sources/`, never from memory.
