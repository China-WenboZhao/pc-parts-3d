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
  evidence/                               tool-written; the hook blocks direct writes
    observations.json                     step 4, photo_observe: the observer's blind marks
    registrations/<id>.json               step 5, photo_register; a registration never changes
    measurements/placements.json          step 5, placement_measure: measured housing placements
    measurements/dimensions/<name>.json   step 6, photo_measure; a measurement never changes
    crops.json (and .lock)                steps 4-6, photo_crop: each crop's photo, box, scale and sha256
    build.json                            step 7, part_build: every build, its author stamp and the sha256 of each output
    format.json                           step 7, the Khronos glTF Validator report part_build records, named by output/model.json; the format gate runs the validator itself
    renders.json                          step 8, part_render index of the current GLB's captures
    review.json                           step 8, part_review verdicts and the file hashes they bind
    release.json                          step 9, part_release receipt, only after all gates pass; release_verify re-checks it
    evidence-ledger.jsonl (and .lock)     investigation memory (source_*, observation_*, escape_*, part_release, budget_extend)
  work/                                   regenerable and git-ignored; part_regenerate rebuilds the crops and renders the evidence records
    crops/<source>-<box>.png              steps 4-6, photo_crop gridded crops, recorded in evidence/crops.json
    closeups/<interface>-<mode>.png       step 8, part_render close-ups
    views/<view>-<mode>.png               step 8, part_render whole-part views
    overlays/<interface>-<registration>.png  step 8, part_render mode overlay
  output/                                 deliverables, git-ignored; part_regenerate rebuilds them from the last build in evidence/build.json
    model.glb                             step 7, part_build, with asset.json, inventory.json, model.json and build-manifest.json
  scripts/                                optional job checks, such as a regression check
~~~

The initializer creates only workflow.json; the tools create the folders they write. Evidence cites a work/ file only as evidence/crops.json or evidence/renders.json records it, and an output/ file only as the last build in evidence/build.json wrote it, so a fresh clone regenerates everything a ledger entry cites; a file the author saves in work/ is refused as evidence.

Sources live beside their users. Every job source is a file in the job's resources/, named by its source ID: resources/<id>.<ext>. The extension comes from the original file name, else from a fetch's content type, else from the bytes' signature (PDF, PNG, JPEG, WebP), else .bin. source_fetch downloads into it, source_import copies a local file into it, and source_attach copies a file already in the job, such as a page rendered into work/, into it (a file already at resources/<id>.<ext> is hashed in place). A file already there with other bytes is refused, never overwritten. workflow.json's receipts are the one index; there is no separate sources list. Library sources live beside library/sources/index.json, at library/sources/<id>.<ext>, the file name each index entry records. Library standards live at library/standards/<id>/<version>/: standard.json, core.mjs, standard.md, renders/ (standard_render) and evidence/ (review.json from standard_review, release.json from standard_release, deprecation.json from standard_deprecate). Source bytes are git LFS objects (.gitattributes): jobs/\*\*/resources/\*\* and library/sources/\*\* except index.json. A job's work/ and output/ are git-ignored (.gitignore), since the tools write them again.

See [appearance and interface representations](appearance-and-interfaces.md) for the model.layers and review.appearance fields; a missing appearance review fails.

## Required artifacts
| File | Required content |
| --- | --- |
| workflow.json | schemaVersion:1.0; part.kind/manufacturer/model/revision; target:tiered, the only target; build.generator; requiredTiers; positive integer maxModelRevisions (default 3); sources; revisions; ledger anchor (tool-written) |
| asset.json | [Asset contract](asset-contract.md), including source IDs, per-interface semantics, measurements, datums, evidence states and explicit unknown standalone fit |
| inventory.json | complete:boolean; interfaces:[{id,sourceIds}]; IDs unique and matching the asset |
| model.json | glb:output/model.glb; units:metres; formatReport:evidence/format.json |
| review.json | Current modelSha256, assetSha256, inventorySha256, knowledgeSha256; renderSha256 mapping each render path to its actual SHA-256; sockets, models and appearance (part_review) |
| knowledge.json | assetId; facts:[{id,subject,predicate,value,status,sourceIds,locator,conditions}] |

Source receipts contain id, kind, title (when given), file (resources/<id>.<ext>), url, locator, view, sha256, bytes, retrievedAt and license (restricted or redistributable; a missing license counts as restricted); source_import adds origin. A receipt never changes: the source tool that records it appends a source entry to the evidence ledger binding its id, kind, sha256, license and file, and the references gate refuses a receipt that differs from its binding or has none. A receipt of kind physical_measurement is the job's own photo_measure record, the bytes of evidence/measurements/dimensions/<name>.json, and a record is no other kind. Every reader (the references gate, photo_crop, photo_observe, photo_register, part_build, part_render and the evidence ledger) checks the bytes at the receipt's file against its sha256 before use, and a mismatch, a missing file or a receipt naming another path is an error. Sources supporting verified claims require current local receipts. Exact manual/CAD plus front/side/rear-I/O views are required for a motherboard unless exact-part CAD supplies the reference. Duplicate image bytes cannot establish different views. Generic supplier drawings do not establish the installed connector identity.

Each socket review contains interfaceId, features, renderFiles and referenceSourceIds. Features: type, position and orientation, each a stamped part_review verdict {status, reason, reviewer, rubric}, on part_render close-ups of the current GLB whose hashes review.json binds. Contact gender, counts, layout and keying come from the measured gate and the released standard's review, once the job model conforms.

Every contact mesh carries extras {interfaceId,featureType:contact,contactPosition}. Position numbers must be unique, within documented positions and absent from missingPositions. Counts match populated contacts; verified pinouts cover every populated contact. Contactless mounts declare zero positions/contacts. Preserve interface nodeName through export.

The Khronos glTF Validator is the npm package gltf-validator, an exact-pinned devDependency that `npm ci` installs; nothing fetches it at run time. part_build validates every GLB it writes and records the hash-bound report in evidence/format.json, for the record. The format gate runs the pinned validator on the current GLB itself and never trusts a report on file, so no step waits for a manual command. Format validation and annotation coverage cannot establish shape, scale or physical fit by themselves.

## Verification results
| Gate | Acceptance |
| --- | --- |
| Identity | Requested manufacturer/model and any known revision match |
| References | Required references exist; every receipt's bytes match it, its id, kind, sha256, license, file and any derivedFrom match its binding in the evidence ledger, and a physical_measurement receipt is the job's own photo_measure record; cited verified sources have current local hashes |
| Inventory | Complete, unique and reconciled interface IDs with valid citations |
| Semantics | Contract valid; gender/count/layout/pin functions/keying states consistent |
| Format | The pinned Khronos glTF Validator, run on the current GLB, reports no errors or warnings |
| Appearance | Source-like beauty, mapped surface details/materials, disjoint layer ownership and controlled comparisons; renders are PNG/JPEG at their declared viewport size |
| Model | Annotation coverage only: mating nodes and per-contact mesh identities/counts valid; the current GLB is a recorded revision |
| Review | Current file and render hashes; the stamped type, position and orientation verdicts of every interface pass; renders are PNG/JPEG images; each job model's housing verdict counts toward the tiers |
| Knowledge | Facts belong to this asset and preserve evidence/conditions; positive fit facts need pair assessment |
| Findings | No unresolved/stale defects or unknowns; history intact and matching its workflow.json anchor; budget raised only through logged extensions; recorded revisions never removed |
| Escapes | No open escape: escape_close has closed every escape_record entry with the gate, test or rubric item that would have caught it |
| Standards | Every standard a job model implements is released, not deprecated and intact, and the bytes of its cited library sources at library/sources/<id>.<ext> match their index entries |
| Conformance | Every job model follows the component.json and model.mjs rules and, built twice to the same bytes, conforms to its standard within the standard's toleranceMm, once per variant the instances' params give: contacts, missing-contact and key landmarks, mating face, envelope, centred origin and a node for every modelled housing feature |
| Measured | Contacts sit on their standard's grid and mating frames match part.json placements, measured from the GLB; the generator's kind rules, such as the ATX rule, verify the outline and the positions that cite a form-factor standard; a position citing a placement_measure measurement matches it; each landmark lands on its blind photo_observe mark (the landmark gate); one not observed or with no registered photo is listed as unknown, pending, and one hidden on every photo or ambiguous is not assessable; a placement through a layout drawing holds only while every photo hides the instance |
| Rebuild | Regenerating from part.json, the job models and their standards reproduces the current outputs; a changed output is an integrity error |
| Tiers | Every modelled interface and the appearance reach T0. The floor, T1 for interfaces, and requiredTiers are a report: release.json lists each interface below its required tier in tierGap, and each check that was not assessable, with its reason, in unknowns; a part left unplaced has no tier |

Missing evidence lowers tiers and never blocks. A check whose evidence does not exist is not assessable: no public drawing (an outline-only standard, at most T1), a part every photo hides (placed from a layout drawing at T0, or left unplaced with no tier), a view with no check points to mark (an unchecked registration, whose measurements are capped one tier lower), a landmark every photo hides or that is ambiguous (T0 at most), a look dimension no photo or drawing gives (T1 at most). Each is listed under unknowns in part_next and release.json. Only integrity, stamp independence, a check that ran and failed, open findings and escapes, stale verdicts and a reviewer's no block release.

The review gate checks the stamped type, position and orientation verdicts that part_review records; each job model's housing verdict counts toward the tiers; appearance is the only fidelity review; and open findings on T2 and T3 checks lower tiers instead of blocking. part_review records an instance verdict only with answers to the review rubric, and judges an interface with landmarks or a stated keying in a verdict of its own. An interface whose standard has landmarks reaches T0 only while the landmark gate passes.

Statuses: ready; needs_work; needs_evidence; needs_review (revision limit or damaged history). Invalid job configuration, such as a target other than tiered, fails before artifact checks.

Release rechecks current inputs and records their hashes, the ledger head and the most restrictive license among the inputs. A receipt whose bytes are also a library source counts with the more restrictive of the two licenses. Consumers must recheck freshness with release_verify. It reports current:false for changed inputs, lost ledger history, and an open escape or open blocking defect recorded after the release, naming them in problems. Reviews are evidence-backed assertions; scripts cannot authenticate judgments or replace physical metrology. Standalone release is separate from pair compatibility and path/collision verification.

agent-tools.mjs is the only CLI. To audit several jobs, call part_next on each; the agent works through them with [the execution loop](agent-loop.md).
