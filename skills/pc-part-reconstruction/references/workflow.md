# Artifact paths, formats and gates
One exact SKU/revision occupies one job directory. workflow.json is its manifest. Stored artifact paths and tool artifact-file arguments are relative to the job directory, including workflow.files, asset.sources, source receipts, model.json and review.json. The manifest’s subfolder does not change the base. Paths resolving outside the job are refused. Exceptions: job and mating_assess.otherJob name job directories; CLI --input names a request file. These accept absolute paths or paths relative to the host working directory.

## Folder contract
~~~text
job/
  workflow.json                 identity, target, paths, source receipts, revisions
  asset.json                    interface/measurement contract (default path)
  inventory.json                complete interface inventory
  knowledge.json                sourced facts and conditions
  model.json                    GLB location, units and format-report location
  review.json                   socket/dimension reviews and current file hashes
  references/                   fetched sources; attached sources may be elsewhere in job
  outputs/model.glb             suggested model output; model.json declares the actual path
  outputs/gltf-validation.json  suggested format-report location
  review/                       suggested render/measurement evidence directory
  evidence-ledger.jsonl         tool-written investigation memory
  workflow-report.json          tool-written latest verification
  workflow-handoff.json         agent saves handoff_export.result here
  release.json                  tool-written receipt, only after all gates pass
~~~

The initializer creates only workflow.json. Its files map defines asset/inventory/knowledge/model/review filenames; the classic init command accepts --asset/--inventory/--knowledge/--model/--review to customize them. Create required subdirectories with ordinary filesystem tools. A job's manifest/receipts are authoritative. Do not relocate existing job files just to match the suggested tree.

A generated (tiered) job holds:
~~~text
job/
  workflow.json                 as above, plus build.generator and requiredTiers
  part.json                     agent-written identity, body, inventory, appearance, pinned instances and evidence
  model.glb                     written by part_build, with asset.json, inventory.json, model.json and build-manifest.json
  format.json                   validator report named by model.json
  knowledge.json                agent-written sourced facts
  review.json                   written by part_review: stamped instance, appearance and detail verdicts
  review/closeups/              part_render close-ups, <interface>-<mode>.png
  review/views/                 part_render whole-part views, <view>-<mode>.png
  review/renders.json           part_render index of the current GLB's captures
  review/crops/                 photo_crop gridded crops, listed in review/crops/index.json
  review/observations.json      written by photo_observe: the observer's blind marks
  review/overlays/              part_render mode overlay, <interface>-<registration>.png
  registrations/<id>.json       written by photo_register; a registration never changes
  measurements/placements.json  written by placement_measure: measured housing placements
  measurements/dimensions/      written by photo_measure, <name>.json; a measurement never changes
  scripts/                      optional job scripts, such as a part.json writer or an acceptance check
~~~

Store-backed sources keep their bytes in store/sha256/<first two hex characters>/<sha256>, tracked with git LFS, not in the job.

See [appearance and interface representations](appearance-and-interfaces.md) for mandatory model.layers and review.appearance/socketGeometry fields. These apply to both accuracy targets; missing fidelity reviews fail.

## Required artifacts
| File | Required content |
| --- | --- |
| workflow.json | schemaVersion:1.0; part.kind/manufacturer/model/revision; target:dimensioned, visual_reference or tiered (tiered adds build.generator and requiredTiers); positive integer maxModelRevisions (default 3); files; sources; revisions; ledger anchor (tool-written) |
| asset.json | [Asset contract](asset-contract.md), including source IDs, per-interface semantics, measurements, datums, evidence states and explicit unknown standalone fit |
| inventory.json | complete:boolean; interfaces:[{id,sourceIds}]; IDs unique and matching the asset |
| model.json | glb:job-relative path; units:metres; formatReport:job-relative path |
| review.json | Current modelSha256, assetSha256, inventorySha256, knowledgeSha256; renderSha256 mapping each render path to its actual SHA-256; sockets; dimensions |
| knowledge.json | assetId; facts:[{id,subject,predicate,value,status,sourceIds,locator,conditions}] |

Source receipts contain id, kind, file, url, locator, view, sha256, bytes, retrievedAt and license (restricted or redistributable; a missing license counts as restricted). A store-backed receipt from source_import has file null and store true, and its bytes are checked in the store. Sources supporting verified claims require current local receipts. Exact manual/CAD plus front/side/rear-I/O views are required for a motherboard unless exact-part CAD supplies the reference. Duplicate image bytes cannot establish different views. Generic supplier drawings do not establish the installed connector identity.

Each socket review contains interfaceId, features, renderFiles and referenceSourceIds. Features: type/contactGender/pinCount/pinLayout/keying/opening/position/orientation, each {status,reason}. Type/position/orientation must pass; connector contact/keying checks must pass. N/A needs a reason and is limited to genuinely inapplicable checks, such as contact fields on a contactless mount. Render real mating faces plus oblique/geometry-only views; hash the saved images.

Dimensional reviews contain {interfaceId,name,modelValueMm,method,sourceIds}. The value must fall within the corresponding source-backed dimension/tolerance. Cite that dimension's reference plus any independent measurement sources. Measure exported geometry/CAD sections independently; copying generator constants is not dimensional validation.

Every contact mesh carries extras {interfaceId,featureType:contact,contactPosition}. Position numbers must be unique, within documented positions and absent from missingPositions. Counts match populated contacts; verified pinouts cover every populated contact. Contactless mounts declare zero positions/contacts. Preserve interface nodeName through export.

Run scripts/validate-glb.mjs MODEL.glb REPORT.json [gltf-validator-package-path] to obtain a hash-bound Khronos report. Format validation and annotation coverage cannot establish shape, scale or physical fit by themselves.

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
| Library | Tiered: every pinned component version is released and intact, and its cited library sources are intact in the store |
| Measured | Tiered: contacts sit on their component grid and mating frames match part.json placements, measured from the GLB; the generator's kind rules, such as the ATX rule, verify the outline and the positions that cite a form-factor standard; a position citing a placement_measure measurement matches it; each landmark lands on its blind photo_observe mark (the landmark gate), and one not observed, hidden or ambiguous is listed as unknown |
| Rebuild | Tiered: regenerating from part.json and the pinned components reproduces the current outputs; a changed output is an integrity error |
| Tiers | Tiered: every interface reaches T1 and appearance reaches T0, the release floor; release.json lists interfaces below requiredTiers in tierGap |

For tiered jobs the measurements gate does not apply. The review gate checks the stamped type, position and orientation verdicts that part_review records, appearance is the only fidelity review, and open findings on T2 and T3 checks lower tiers instead of blocking. part_review records an instance verdict only with answers to the review rubric, and judges an interface with landmarks or a stated keying in a verdict of its own. An interface whose component has landmarks reaches T0 only while the landmark gate passes.

Statuses: ready; needs_work; needs_evidence; needs_review (revision limit or damaged history). Invalid job configuration fails before artifact checks. visual_reference must be an explicitly requested target; its receipt cannot establish assembly readiness. No automatic downgrade is allowed.

Release rechecks current inputs and records their hashes, the ledger head and the most restrictive license among the inputs. A store receipt whose bytes are also a library source counts with the more restrictive of the two licenses. Consumers must recheck freshness with release_verify. It reports changed inputs and lost ledger history only; a defect or unknown recorded after release does not make it report current:false, so also check part_next's findings gate and its escapes counts. Reviews are evidence-backed assertions; scripts cannot authenticate judgments or replace physical metrology. Standalone release is separate from pair compatibility and path/collision verification.

For many jobs, run the classic workflow.mjs batch JOB_LIST.json with an array of job paths relative to that list. It audits jobs independently; the agent performs generation using [the execution loop](agent-loop.md).
