# Agent execution
Claude Code/Codex drives the loop using the skill and JSON CLI. Research, CAD/code generation and visual judgment are agent tasks; scripts check the submitted evidence and artifacts. The architecture follows [REA](https://github.com/morluto/rea)'s domain-skill/tool pattern and requires no orchestration framework.

## Start
Open Mega_pc_assistant in either host. AGENTS.md routes Codex to the skill; CLAUDE.md imports the same instructions. From the project root:

~~~sh
node skills/pc-part-reconstruction/scripts/agent-tools.mjs list
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/motherboard/asus-b650e-max-gaming-wifi-w
~~~

For a new part, call part_init with job, kind, manufacturer, name and optional revision/target. Default target: dimensioned. Target tiered with a generator (a directory under generators/, such as motherboard) creates a generated job; see [generated jobs](#generated-jobs-and-the-component-library). The initializer writes workflow.json; the agent creates the remaining artifacts at its declared paths. See [the path/format contract](workflow.md).

Multi-argument calls use a JSON file or stdin (--input -):

~~~sh
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call interface_inspect --input request.json
~~~

~~~json
{"job":"jobs/motherboard/asus-b650e-max-gaming-wifi-w","interfaceId":"CHA_FAN1"}
~~~

The tool catalog provides authoritative input schemas. Exit codes: 0 completed, 1 invalid input/tool error, 2 refused release. release_verify also exits 2 when a release exists but no longer describes the current files; it exits 0 when no release exists, so consumers must check result.present. Always read result.ready and the gates; ok:true means the tool ran.

## Decide, act, verify
1. Call part_next and inspect a named failing interface. Contract evidenceStatus describes the source assertion; modeledContacts.annotationCoverage checks exported contact IDs/counts. Neither alone establishes physical accuracy.
2. Establish a source-like appearance baseline and separately owned mating geometry using [the fidelity contract](appearance-and-interfaces.md). A blockout is intermediate. Capture controlled beauty/geometry comparisons and isolated socket views; appearance and socket_geometry are independent required gates. Select one concrete action using the table below. Create/update artifacts with ordinary research, coding, CAD and render tools.
3. Save important defects/unknowns with observation_record. Cite source IDs and supporting artifact paths. A supported note does not close a defect.
4. After each changed GLB, call model_revision with its specific repair, then part_verify. The model gate fails while the current GLB is not a recorded revision. The default budget is three recorded revisions; identical hashes are rejected. If a reviewer approves more attempts, call budget_extend with additional and reason. Editing maxModelRevisions or removing revisions by hand fails the integrity check once the job has a logged verification or budget entry.
5. Resolve findings with observation_resolve after related artifacts/revision records are final. Model revisions, budget extensions and source receipts change workflow.json, which reopens resolutions, so do them first. Supply the finding ID, correction, current source IDs and supporting artifact paths. Run verification again.
6. When all gates pass, call part_release. Later, release_verify (also shown as release in part_next) reports whether release.json still matches the current files. Otherwise continue independent work or save handoff_export's result as workflow-handoff.json inside the job, including precise missing inputs. Resume future sessions with part_next.

| Finding | Action | Stop condition |
| --- | --- | --- |
| Missing source, supplier identity or dimension | Fetch/attach evidence and update contract | If unavailable, list the required measurement; do not invent it |
| Wrong contact, key, cavity or placement | Repair only the affected interface | Stop model generation at the revision limit |
| Changed reviewed files | Recheck affected claims/reviews | Current evidence and artifacts must agree |
| Open saved finding | Correct and resolve with evidence | A fresh pass still requires the independent gates |
| Corrupt history | Preserve files and investigate integrity | Stop model generation/release until repaired |

source_fetch stores downloaded bytes and a receipt. source_attach hashes an existing in-job file. source_import copies a local file into the content-addressed store (store/sha256/, tracked with git LFS) and writes a store-backed receipt with file null and store true; given sha256, it refuses different bytes. library_source_import adds a permanent library source to library/sources/index.json in the same way. Both read only a regular file of at most 100 MiB, the source_fetch limit, and refuse a path that passes through a hidden file or directory (such as ~/.ssh, .aws or .env), also through a symlink. Inside the repository only the names below its root count, so a checkout under a dot-directory such as .claude/worktrees can still import its own files, but not its .env. Every receipt and library source carries license restricted or redistributable: a missing license counts as restricted, a re-import cannot loosen it, and release.json records the most restrictive license among the inputs. Add matching IDs/locators to asset.sources. observation_record accepts interfaceId, feature, verdict (defect/unknown/supported), note, sourceIds and artifactFiles. acceptance_record keeps the JSON report of a job-specific acceptance script, with the script and the cited sources by hash, as a verification entry in the ledger; it changes no gate. Use knowledge_query for sourced facts and mating_assess for pair evidence. These tools do not perform collision simulation.

## Generated jobs and the component library
A tiered job is generated. The agent writes part.json: identity, body, inventory, appearance and instances. Each instance pins a library component as id@x.y.z, with its placement and its position and identity evidence, each at a tier from T0 to T3 and citing job source receipts. part_build resolves the pins and runs the job's generator. It writes model.glb, asset.json, inventory.json, model.json and build-manifest.json, and records a model revision when the GLB changes, within the revision budget. Never edit those outputs: the rebuild gate regenerates them and reports any difference, and model_revision refuses generated jobs. part_build does not run the glTF validator; run scripts/validate-glb.mjs when part_next asks.

part.json keeps schemaVersion "1.0", which grows additively: a change adds only new optional fields, such as body.outlineMm.cornerRadiusMm, body.holes, body.features, body.rearShield, appearance and identity.formFactor, and readers ignore fields they do not know. A change that renames a field, changes its meaning or makes it required needs a new schemaVersion.

part_build also builds a job that pins a draft or candidate library component, so the model can be inspected; the library gate then fails and blocks release. It refuses a job-local component (components/ inside the job) by name: promote it to library/components to build.

part.json appearance.views registers a manufacturer photo receipt on a target surface with four imagePx and boardMm point pairs and a method saying how they were measured. part_build projects each photo through UVs onto its target, the board top with the body-feature tops or the rear shield, and embeds the image bytes in model.glb. The software renderer behind part_render does not sample textures, so judge the textured look in the viewer.

part_render writes mating_face, oblique and geometry_only close-ups of each interface to review/closeups/<id>-<mode>.png. With views, it writes whole-part beauty and geometry_only views to review/views/<view>-<mode>.png: front, side and rear_io for a motherboard. review/renders.json indexes the captures of the current GLB. A separate reviewer agent, never the author of part.json, records verdicts on those captures with part_review, citing job source receipts:
- target instance: type, position and orientation per interface
- target appearance: silhouette, componentPlacement, surfaceDetail, materials and referenceLikeness, against one manufacturer_photo receipt per view
- target detail: markings, surfacePattern, smallComponents and materialFinish, each naming the GLB node or material that carries it; the first cited manufacturer_photo receipt is recorded as the photo showing it

part_review writes review.json, bound to the hashes of the current model.glb, asset.json, inventory.json and knowledge.json. Write knowledge.json and settle inventory.complete first: a later change makes the review stale, and the next verdict starts a new review. Every verdict carries reviewer {type: human or agent, id, session}. Agent verdicts satisfy every gate, and the latest human verdict takes precedence. Contact gender, counts, layout and keying come from the measured gate and the pinned component's release judgments instead.

The measured gate checks contacts and mating frames in the GLB against part.json and the components. It also runs the generator's kind rules (generators/<kind>/kind-rules.mjs), whose numbers come only from a cited standard in library/sources. The motherboard ATX rule, from lib:atx-specification-2-2 (ATX 2.2, section 3.1 and Figure 3), covers a part whose identity.formFactor is ATX:
- The board body must measure 243.84 × 304.8 mm, within 0.25 mm.
- Each instance whose position evidence cites a job receipt with the specification's bytes must sit within 0.01 mm of an ATX hole location (A, C, F, G, H, J, K, L or M), measured from the rear and slot-end edges, one instance per location.
- A claim that fails, or that cites the standard from a part outside the rule, is a measured-gate issue, and its placement counts as T0.

Each interface earns a tier from its evidence and passed checks. Release needs the floor, T1 for every interface and T0 for appearance. requiredTiers in workflow.json may set a higher target, which does not block release. Open findings on T0 and T1 checks block release; findings on T2 and T3 checks lower the interface's tier. release.json records tiers, requiredTiers and tierGap, the interfaces released below their required tier.

A component version lives in library/components/<id>/<version>/: component.json (status draft, then candidate), mating.mjs (geometry built with library/kernel), golden/ and review.json. component_render writes the golden renders. A separate reviewer agent, never the component's author, records stamped judgments with component_review, citing the current golden renders: housingProfile, cavity, contactShape, contactLayout, polarization, retention and matingFace, each pass or fail. not_applicable is allowed only for cavity and retention, and for a mount also for contactShape, contactLayout and polarization. While a connector's contacts are not modelled (contacts.modeled false), contactShape and contactLayout cannot pass: record fail, or model the contacts in a new version; component_release applies the same rule to the recorded judgments. The hook blocks hand edits to review.json. component_release runs the schema, golden, render, judgment and source gates and only then marks the version released. A released version never changes; fix it in a new version. component_deprecate marks a released version deprecated, which fails the library gate of every job pinning it; library_impact lists those jobs. An existing release.json still describes its files after a deprecation, so check library_impact before reusing one.

To look at a model, run node viewer/serve.mjs 5181 and open http://127.0.0.1:5181/viewer/?job=<job path>. node skills/pc-part-reconstruction/scripts/demo-library-job.mjs writes a synthetic released job to demo/motherboard/synthetic-board to try it with.

## Workflow-produced evidence
Every fact a generated model relies on comes from a tool that records its evidence, and independent agents and mechanical gates check it (design: docs/superpowers/specs/2026-12-09-workflow-produced-evidence-design.md). Photo coordinates are continuous full-image pixels: pixel (i, j) covers [i, i+1) x [j, j+1).
- photo_crop writes a gridded crop of a PNG photo receipt to review/crops/<source>-<x0>-<y0>-<x1>-<y1>.png and lists it in review/crops/index.json. The crop is enlarged to at least 480 px on its longer side, with grid lines every 5, 10, 20 or 50 full-image pixels and their coordinates along the top and left edges; a line at N marks the left or top edge of pixel N. Read coordinates off the rulers. It needs only a pixel box, so an observer can be given crops and nothing else. JPEG photos are refused.
- photo_observe records one blind observation in review/observations.json: the full-image pixel of a subject, such as "TPM missing_contact:14" or one point of the set "mounting-hole", read off a photo_crop crop of the same photo, or hidden with the reason it cannot be seen. The observer is a separate agent with its own session, given crops only: never part.json, asset.json, renders or overlays. An observer that shares an agent ID or session with an author stamp in the job is refused. Each observation is bound to the photo's sha256 and to its crop's.

## Session memory
The append-only evidence-ledger.jsonl stores observations, resolutions, verification records (part_verify, part_release and acceptance_record) and budget extensions. Each append also writes an anchor ({entries, head}) into workflow.json. A ledger that is missing, shorter than its anchor or replaced fails integrity, and new entries are refused. Never edit or remove the workflow.json ledger anchor; a lost ledger must be restored by the user. The anchor is excluded from snapshot hashes, so appending never makes other evidence stale. In Claude Code, a project hook blocks direct writes to release.json and the ledger, whole-file Writes of workflow.json, edits that touch its ledger anchor, change a source receipt's license, sha256, store or file, change the target or files of a tiered job, or leave it invalid JSON, library component review.json files (written by component_review), library/sources/index.json (written by library_source_import), a tiered job's review.json (written by part_review) and review/renders.json (written by part_render), and writes inside released component versions. A tiered job's files.review must be review.json. A legacy job's review.json stays editable. Shell commands are matched on their text with paths normalised; cd and $VAR are not followed. Hashes bind sources, manifests, GLB, review images and supporting proof. Current invalidation is conservative: any tracked file-byte change, including formatting or unrelated knowledge edits, can reopen a resolution. A fresh review uses current file hashes.

An interrupted writer may leave evidence-ledger.lock; investigate, then ask the user to remove it (the hook blocks agents from removing it). Damaged history blocks release and remains visible in part_next. Hashes detect content changes; they cannot authenticate source truth or prove that a reviewer inspected an image. Rolling the whole job directory back (for example with git) reverts the ledger and its anchor together and is not detected. Use independent measurements for precision claims.

handoff_export returns an evidence index, not source binaries or a release. Save its result in the job; when moving machines, copy the full job and verify locally. New sessions must recheck current files.

## Maintenance
Both CLI adapters share audit/runWorkflow; agent-tools.mjs exports executeTool and the tool catalog. An optional future adapter must reuse those checks. Library tools take their roots from the execution context; the CLI always uses the repository's library/, store/ and jobs/. After tool, library or generator changes, run check-agent-tools.mjs, check-workflow.mjs, check-contract.mjs, check-library.mjs, check-geometry.mjs, check-tiers.mjs, check-build.mjs, check-viewer.mjs and .claude/hooks/check-protect-evidence.mjs. Tests include synthetic CAD/review/validator fixtures and prove software behavior, not hardware accuracy.
