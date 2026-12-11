# Job and library files
scripts/paths.mjs defines every path below; no other module names one. Paths inside a job are relative to the job.

## A job: jobs/<kind>/<slug>/
~~~text
job.json                         part_init, source_add: the part, the generator, the author id, the sources
resources/<id>.<ext>             source_add: the source bytes (git LFS; the hook blocks direct writes)
spec/                            the author writes these
  part.json                      the inventory, the instances, their placements
  knowledge.json                 sourced facts
  components/<name>/component.json, model.mjs (optional)   the job models
evidence/                        the tools write these
  crops.json                     photo_crop
  marks.json                     photo_mark
  registrations.json             photo_register
  review.json                    part_review, the job's verdicts
work/                            git-ignored; crops/ (photo_crop, recreated by part_build) and renders/ (part_render)
output/                          git-ignored; part_build: model.glb, asset.json, inventory.json, model.json,
                                 build-manifest.json, report.json
~~~

## job.json
`{schemaVersion: "lite-1", part: {kind, manufacturer, model, revision}, generator, author, sources: [...]}`. Each source is `{id, kind, title?, url, locator, view?, license, sha256, bytes, derivedFrom?: {id, sha256}, file}`; `file` is resources/<id>.<ext>. A source never changes; every reader checks its bytes against `sha256`. Kinds: manufacturer_manual, manufacturer_drawing, manufacturer_cad, manufacturer_photo (PNG or JPEG; the photo tools read PNG), standard, and any other kind that says what the source is. A manual or drawing PNG with `derivedFrom` is a layout drawing. `license` is restricted or redistributable; a page made from a restricted document is restricted.

## spec/part.json
- `schemaVersion: "1.0"`, `identity {kind, manufacturer, model, revision, formFactor}` (formFactor "ATX" applies the ATX kind rule), `extends: null`.
- `body`: `outlineMm {width, depth, cornerRadiusMm?, sources?, locator?}`, `thicknessMm? {value, sources?}` (1.6 mm, estimated, when absent), and optional `holes`, `features` and `rearShield`.
- `inventory {complete, sources}`: complete is true once every interface of the part is listed.
- `instances`: `{id, component, params?, placement?, evidence, hidden?, pinout?}`. `component` names the job model; `params` override its params for this instance. `placement {positionMm: [x, y, z], rotationDeg, side: top|bottom}` puts the interface frame origin, the housing centre in the board plane; it is absent until placed. `evidence.identity {sources, locator}` says which part it is; `evidence.position {sources, locator}` cites a drawing or a kind rule's standard (a lib: ID) when no photo places it. `hidden` says what covers it in every photo, so the reviewer looks for its housing on every photo.
- `unplaced`: `{id, component, hidden, evidence: {identity}}` for a part every photo hides and nothing places. It is inventoried, never built, and listed as unknown.
- `appearance.views`: `{id, source, target: top|rear, method}`; part_build takes the registration from the photo's photo_register when the view gives none.

The board frame: millimetres, +Y the top-face normal with the top surface at y = 0, the rear edge at x = 0. A top photo maps board (x, z); a rear photo the rear plane (z, -y).

## spec/knowledge.json
`{facts: [{id, subject, predicate, value, status, sourceIds, locator, conditions}]}`: what the sources say about the part (support lists, lane sharing, limits), each with its conditions.

## spec/components/<name>/
`component.json`: `{implements: "<id>@<version>", title?, params?, look?, colors?, housingProfile?}`.
- `look {<name>: {valueMm, ...}}`: the job's own housing sizes, each citing `mark` (a look mark's id), or `sourceId` and `locator`, or saying `unknown: "<why>"`. A mark's value must lie within its measured distance and uncertainty.
- `colors {<name>: {hex: "#rrggbb", sourceId, locator}}`, each read from a job photo.
- `housingProfile.features [{name, seenIn: [source ids], modelledAs: <node> | null}]`: the housing features seen and the node that draws each.

`model.mjs` (optional) exports `build({params, dims, look, colors, core})` returning a three.js object: see [standards.md](standards.md).

## evidence/
- crops.json `{crops: [{file, sourceId, sourceSha256, boxPx, gridStepPx, scale, sha256, widthPx, heightPx}]}`. A grid line at N is the left or top edge of full-image pixel N.
- marks.json `{marks: [{id: "m-<n>", sourceId, sourceSha256, crop, purpose, subject, imagePx | hidden, by}]}`. A blind mark is one point `[x, y]` or `hidden: "<why>"`; its subject is a kind-rule check point (`mounting-hole`, `io-aperture-corner`), a landmark (`<instance> <landmark id>`) or a hidden housing (`<instance> housing`). The latest blind mark of a subject per reviewer counts; a check point set keeps every mark. A placement mark is an instance's four housing corners in order, a look mark two points.
- registrations.json `{registrations: {<sourceId>: {sourceSha256, target, basis: checked | unchecked | layout_drawing, points, homography, mmPerPx, residualsPx, crossCheck}}}`; registering a photo again replaces it.
- review.json `{verdicts: [{target, by, verdict, notes, features?, why?, modelSha256}]}`; a verdict is stale once model.glb has other bytes.

## output/report.json
`{job, modelSha256, inputs, confidence, checks, interfaces, unknowns}`. `inputs` digests job.json, part.json, the marks, the registrations and the job models, so part_status tells a stale report. `confidence` counts the labels; `score` is the share of drawn or measured labels. Each interface row: `{id, component, standard, position, shape, housing: model | standard | block, frozen, keyed, landmarks?, note?, notBuilt?}`. Each check is pass, fail or not_assessable, with its issues or reasons:

| Check | What it checks |
|---|---|
| sources | every source's bytes match its sha256; each registration was made from the current bytes |
| models | every job model resolves: component.json, its standard, valid params |
| standards | schema and lint; a frozen standard whose files or shapes/ changed fails; an unfrozen one is not assessable |
| conformance | each job model built twice gives the same bytes and conforms to its standard: contacts, landmarks, envelope, origin, mating face; its look and colours cite their evidence |
| contacts, frames | every contact and interface frame of model.glb and asset.json where the standard and the placement put them |
| kind-rules | the ATX outline and every instance placed on an ATX hole |
| placement | each instance placed from a mark sits on the measured centre and long axis |
| landmarks | each landmark lands on the reviewer's blind mark of it, else names whether a 180° turn or mirrored numbering matches |
| format | the Khronos glTF Validator finds no error or warning |

## library/
- sources/index.json `{sources: [{id, kind, title, url, locator, license, sha256, bytes, file}]}` and sources/<file> (git LFS), cited as `lib:<id>`.
- standards/<id>/<version>/: standard.json, core.mjs and standard.md ([standards.md](standards.md)); renders/ (standard_check, git-ignored); review.json `{verdicts: [{by, verdict, notes, filesSha256, job}]}`, the standard verdicts bound to its files; freeze.json `{standard, filesSha256, files, shapes, review}` (standard_freeze).
