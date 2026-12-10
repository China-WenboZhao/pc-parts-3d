# Artifact paths, formats and gates
One exact SKU/revision occupies one job directory, jobs/<kind>/<slug>. workflow.json is its manifest. Stored artifact paths and tool artifact-file arguments are relative to the job directory, including asset.sources, source receipts, model.json and review.json. Paths resolving outside the job are refused. Exceptions: job and mating_assess.otherJob name job directories; CLI --input names a request file. These accept absolute paths or paths relative to the host working directory.

## Folder contract
Every job has the same layout, defined in scripts/paths.mjs. No other module names a job file, and workflow.json names no paths. The tree notes the step of SKILL.md's procedure that writes each file.
~~~text
jobs/<kind>/<slug>/
  workflow.json                           step 1, tool-managed: identity, target, source receipts, revisions, ledger anchor
  resources/                              step 2: source bytes, one <id>.<ext> per receipt (source_fetch, source_attach, source_import); the hook blocks direct writes
  spec/                                   agent-written
    knowledge.json                        step 3: sourced facts and conditions
    part.json                             step 3 (identity, body, inventory, instances), step 5 (placements and their evidence)
    components/<name>/                    step 3 component.json (implements a library standard; params, look, colors, housingProfile), step 6 model.mjs
  evidence/                               tool-written; the hook blocks direct writes for every target
    observations.json                     step 4, photo_observe: the observer's blind marks
    registrations/<id>.json               step 5, photo_register; a registration never changes
    measurements/placements.json          step 5, placement_measure: measured housing placements
    measurements/dimensions/<name>.json   step 6, photo_measure; a measurement never changes
    crops.json (and .lock)                steps 4-6, photo_crop: each crop's photo, box, scale and sha256
    build.json                            step 7, part_build: every build, its author stamp and the sha256 of each output
    format.json                           step 7, the Khronos glTF Validator report part_build records (scripts/validate-glb.mjs for a hand-built job), named by output/model.json
    renders.json                          step 8, part_render index of the current GLB's captures
    review.json                           step 8, part_review verdicts (tiered); socket/dimension reviews and file hashes
    release.json                          step 9, part_release receipt, only after all gates pass; release_verify re-checks it
    evidence-ledger.jsonl (and .lock)     investigation memory (observation_*, escape_*, part_verify, ...)
  work/                                   regenerable and git-ignored; part_regenerate rebuilds the crops and renders the evidence records
    crops/<source>-<box>.png              steps 4-6, photo_crop gridded crops, recorded in evidence/crops.json
    closeups/<interface>-<mode>.png       step 8, part_render close-ups
    views/<view>-<mode>.png               step 8, part_render whole-part views
    overlays/<interface>-<registration>.png  step 8, part_render mode overlay
    workflow-report.json                  latest verification
    workflow-handoff.json                 the agent saves handoff_export.result here
  output/                                 deliverables, git-ignored; part_regenerate rebuilds them from the last build in evidence/build.json
    model.glb                             step 7, part_build (tiered), with asset.json, inventory.json, model.json and build-manifest.json
  scripts/                                optional job checks, such as an acceptance or regression check
~~~

The initializer creates only workflow.json; the tools create the folders they write. For a dimensioned or visual_reference job the agent writes output/asset.json, output/inventory.json, output/model.json and output/model.glb. No tool writes such a job's evidence/review.json yet, and the hook blocks agent writes under evidence/, so in Claude Code the user writes it.

Sources live beside their users. Every job source is a file in the job's resources/, named by its source ID: resources/<id>.<ext>. The extension comes from the original file name, else from a fetch's content type, else from the bytes' signature (PDF, PNG, JPEG, WebP), else .bin. source_fetch downloads into it, source_import copies a local file into it, and source_attach copies a file already in the job, such as a page rendered into work/, into it (a file already at resources/<id>.<ext> is hashed in place). A file already there with other bytes is refused, never overwritten. workflow.json's receipts are the one index; there is no separate sources list. Library sources live beside library/sources/index.json, at library/sources/<id>.<ext>, the file name each index entry records. Library standards live at library/standards/<id>/<version>/: standard.json, core.mjs, standard.md, renders/ (standard_render) and evidence/ (review.json from standard_review, release.json from standard_release, deprecation.json from standard_deprecate). Source bytes are git LFS objects (.gitattributes): jobs/\*\*/resources/\*\* and library/sources/\*\* except index.json. A job's work/ and output/ are git-ignored (.gitignore), since the tools write them again.

See [appearance and interface representations](appearance-and-interfaces.md) for mandatory model.layers and review.appearance/socketGeometry fields. These apply to both accuracy targets; missing fidelity reviews fail.

## Required artifacts
| File | Required content |
| --- | --- |
| workflow.json | schemaVersion:1.0; part.kind/manufacturer/model/revision; target:dimensioned, visual_reference or tiered (tiered adds build.generator and requiredTiers); positive integer maxModelRevisions (default 3); sources; revisions; ledger anchor (tool-written) |
| asset.json | [Asset contract](asset-contract.md), including source IDs, per-interface semantics, measurements, datums, evidence states and explicit unknown standalone fit |
| inventory.json | complete:boolean; interfaces:[{id,sourceIds}]; IDs unique and matching the asset |
| model.json | glb:output/model.glb; units:metres; formatReport:evidence/format.json |
| review.json | Current modelSha256, assetSha256, inventorySha256, knowledgeSha256; renderSha256 mapping each render path to its actual SHA-256; sockets; dimensions |
| knowledge.json | assetId; facts:[{id,subject,predicate,value,status,sourceIds,locator,conditions}] |

Source receipts contain id, kind, title (when given), file (resources/<id>.<ext>), url, locator, view, sha256, bytes, retrievedAt and license (restricted or redistributable; a missing license counts as restricted); source_import adds origin. Every reader (the references gate, photo_crop, photo_observe, photo_register, part_build, part_render and the evidence ledger) checks the bytes at the receipt's file against its sha256 before use, and a mismatch, a missing file or a receipt naming another path is an error. Sources supporting verified claims require current local receipts. Exact manual/CAD plus front/side/rear-I/O views are required for a motherboard unless exact-part CAD supplies the reference. Duplicate image bytes cannot establish different views. Generic supplier drawings do not establish the installed connector identity.

Each socket review contains interfaceId, features, renderFiles and referenceSourceIds. Features: type/contactGender/pinCount/pinLayout/keying/opening/position/orientation, each {status,reason}. Type/position/orientation must pass; connector contact/keying checks must pass. N/A needs a reason and is limited to genuinely inapplicable checks, such as contact fields on a contactless mount. Render real mating faces plus oblique/geometry-only views; hash the saved images.

Dimensional reviews contain {interfaceId,name,modelValueMm,method,sourceIds}. The value must fall within the corresponding source-backed dimension/tolerance. Cite that dimension's reference plus any independent measurement sources. Measure exported geometry/CAD sections independently; copying generator constants is not dimensional validation.

Every contact mesh carries extras {interfaceId,featureType:contact,contactPosition}. Position numbers must be unique, within documented positions and absent from missingPositions. Counts match populated contacts; verified pinouts cover every populated contact. Contactless mounts declare zero positions/contacts. Preserve interface nodeName through export.

The Khronos glTF Validator is the npm package gltf-validator, an exact-pinned devDependency that `npm ci` installs; nothing fetches it at run time. part_build validates every GLB it writes and records the hash-bound report in evidence/format.json. The format gate reads that report when it names the current GLB, and otherwise validates the current GLB itself, so no step waits for a manual command. For a hand-built job, run scripts/validate-glb.mjs JOB/output/model.glb JOB/evidence/format.json to record the report. Format validation and annotation coverage cannot establish shape, scale or physical fit by themselves.

## Verification results
| Gate | Acceptance |
| --- | --- |
| Identity | Requested manufacturer/model and any known revision match |
| References | Required references exist; cited verified sources have current local hashes |
| Inventory | Complete, unique and reconciled interface IDs with valid citations |
| Semantics | Contract valid; gender/count/layout/pin functions/keying states consistent |
| Format | Current Khronos report has no errors/warnings |
| Appearance | Source-like beauty, mapped surface details/materials, disjoint layer ownership and controlled comparisons; renders are PNG/JPEG at their declared viewport size |
| Socket geometry | Per-interface housing/cavity/contact/key/latch/orientation review with isolated close-ups |
| Model | Annotation coverage only: mating nodes and per-contact mesh identities/counts valid; the current GLB is a recorded revision |
| Measurements | Dimensioned target has verified critical geometry, datums and applicable pin/keying evidence |
| Review | Current file/render hashes, applicable feature checks and dimensional comparisons pass; socket renders are PNG/JPEG images |
| Knowledge | Facts belong to this asset and preserve evidence/conditions; positive fit facts need pair assessment |
| Findings | No unresolved/stale defects or unknowns; history intact and matching its workflow.json anchor; budget raised only through logged extensions; recorded revisions never removed |
| Escapes | No open escape: escape_close has closed every escape_record entry with the gate, test or rubric item that would have caught it |
| Standards | Tiered: every standard a job model implements is released, not deprecated and intact, and the bytes of its cited library sources at library/sources/<id>.<ext> match their index entries |
| Conformance | Tiered: every job model follows the component.json and model.mjs rules and, built twice to the same bytes, conforms to its standard within the standard's toleranceMm: contacts, missing-contact and key landmarks, mating face, envelope, centred origin and a node for every modelled housing feature |
| Measured | Tiered: contacts sit on their standard's grid and mating frames match part.json placements, measured from the GLB; the generator's kind rules, such as the ATX rule, verify the outline and the positions that cite a form-factor standard; a position citing a placement_measure measurement matches it; each landmark lands on its blind photo_observe mark (the landmark gate), and one not observed, hidden or ambiguous is listed as unknown |
| Rebuild | Tiered: regenerating from part.json, the job models and their standards reproduces the current outputs; a changed output is an integrity error |
| Tiers | Tiered: every interface reaches T1 and appearance reaches T0, the release floor; release.json lists interfaces below requiredTiers in tierGap |

For tiered jobs the measurements gate does not apply. The review gate checks the stamped type, position and orientation verdicts that part_review records, and each job model's housing verdict, appearance is the only fidelity review, and open findings on T2 and T3 checks lower tiers instead of blocking. part_review records an instance verdict only with answers to the review rubric, and judges an interface with landmarks or a stated keying in a verdict of its own. An interface whose standard has landmarks reaches T0 only while the landmark gate passes.

Statuses: ready; needs_work; needs_evidence; needs_review (revision limit or damaged history). Invalid job configuration fails before artifact checks. visual_reference must be an explicitly requested target; its receipt cannot establish assembly readiness. No automatic downgrade is allowed.

Release rechecks current inputs and records their hashes, the ledger head and the most restrictive license among the inputs. A receipt whose bytes are also a library source counts with the more restrictive of the two licenses. Consumers must recheck freshness with release_verify. It reports current:false for changed inputs, lost ledger history, and an open escape or open blocking defect recorded after the release, naming them in problems. Reviews are evidence-backed assertions; scripts cannot authenticate judgments or replace physical metrology. Standalone release is separate from pair compatibility and path/collision verification.

For many jobs, run the classic workflow.mjs batch JOB_LIST.json with an array of job paths relative to that list. It audits jobs independently; the agent performs generation using [the execution loop](agent-loop.md).
