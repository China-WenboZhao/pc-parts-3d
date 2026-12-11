# Job and library files
scripts/paths.mjs defines every path below; no other module names one. Paths inside a job are relative to the job.

## A job: jobs/<kind>/<slug>/
~~~text
job.json                         part_init, source_add: the part, the generator, the author id, the sources
resources/<id>.<ext>             source_add: the source bytes (git LFS; the hook blocks direct writes)
spec/                            the author writes these
  part.json                      the inventory, the instances, where each sits
  knowledge.json                 sourced facts
  components/<name>/component.json, model.mjs (optional)   the job models
  connectors/<id>/<version>/standard.json, core.mjs        connectors the library lacks
evidence/                        the tools write these
  crops.json                     photo_crop
  registrations.json             photo_register
  review.json                    part_review
work/                            git-ignored; crops/ (photo_crop, recreated by part_build) and renders/ (part_render)
output/                          git-ignored; part_build: model.glb, asset.json, inventory.json, model.json,
                                 build-manifest.json, report.json
~~~

## job.json
`{schemaVersion: "lite-1", part: {kind, manufacturer, model, revision}, generator, author, sources: [...]}`. Each source is `{id, kind, title?, url, locator, view?, license, sha256, bytes, derivedFrom?: {id, sha256}, file}`; `file` is resources/<id>.<ext>. A source never changes; every reader checks its bytes against `sha256`. Kinds: manufacturer_manual, manufacturer_drawing, manufacturer_cad, manufacturer_photo (PNG or JPEG; the photo tools read PNG), standard, and any other kind that says what the source is. A manual or drawing PNG with `derivedFrom` is a layout drawing. `license` is restricted or redistributable; a page made from a restricted document is restricted.

## spec/part.json
- `schemaVersion: "1.0"`, `identity {kind, manufacturer, model, revision, formFactor}` (formFactor "ATX" applies the ATX kind rule), `extends: null`.
- `body`: `outlineMm {width, depth, cornerRadiusMm?, sources?, locator?}`, `thicknessMm? {value, sources?}` (1.6 mm, estimated, when absent), and optional `holes`, `features` and `rearShield {faceXMm, thicknessMm, outlineMm, apertures, method, sources}`.
- `inventory {complete, sources}`: complete is true once every interface of the part is listed.
- `instances`: `{id, component, params?, at, rotationDeg, side?, manual?, overlaps?, evidence: {identity: {sources, locator}}, pinout?}`.
  - `component` names the job model; `params` override its params for this instance.
  - `at` is where the housing centre sits: `{view, px: [x, y]}`, a point on a registered photo or layout drawing (`view` is its source id or its view, such as front or rear_io), or `{mm: [x, z], source, locator}`, a board position a source gives (a kind rule's lib: ID, a drawing, the manual). part_build sets the height: the part rests on the board. An instance on the rear photo sits flush with `body.rearShield.faceXMm`, else the rear edge.
  - `rotationDeg` turns it about +Y; `side` is top (default) or bottom.
  - `manual {pins?, pin1Side?: +x | -x | +z | -z, locator}`: what the manual shows; part_build compares pins with the connector's contacts and pin1Side with the side of the housing centre the built pin 1 lies on. A field left out checks nothing.
  - `overlaps [<instance id>]`: instances this one may sit over, such as an M.2 card under its heatsink.
- `unplaced`: `{id, component, hidden, evidence: {identity}}` for a part every photo hides and nothing places. It is inventoried, never built, and listed as unknown.
- `appearance.views`: `{id, source, target: top|rear, method}`; part_build projects the photo with its photo_register registration.

The board frame: millimetres, +Y the top-face normal with the top surface at y = 0, the rear edge at x = 0. A top photo maps board (x, z); a rear photo the rear plane (z, -y). The ATX registration points (part_status lists them) are the nine mounting-hole centres on top, and at the rear the I/O shield aperture's inner panel corners, where the flat panel bends into the flange: never the flange's outer edge, about 69 px further out.

## spec/knowledge.json
`{facts: [{id, subject, predicate, value, status, sourceIds, locator, conditions}]}`: what the sources say about the part (support lists, lane sharing, limits), each with its conditions.

## spec/components/<name>/
`component.json`: `{implements: "<id>@<version>", title?, params?, look?, colors?}`. `implements` names a job connector (spec/connectors/<id>) or a library one; an id in both places is an error.
- `look {<name>: {valueMm, sourceId, locator} | {valueMm, unknown: "<why>"}}`: the job's own housing sizes. A size from a manual, drawing or CAD is drawn; from a photo, estimated.
- `colors {<name>: {hex: "#rrggbb", sourceId, locator}}`, each read from a job photo.

`model.mjs` (optional) exports `build({params, dims, look, colors, core})` returning a three.js object: see [connectors.md](connectors.md).

## evidence/
- crops.json `{crops: [{file, sourceId, sourceSha256, boxPx, gridStepPx, scale, sha256, widthPx, heightPx}]}`. A grid line at N is the left or top edge of full-image pixel N.
- registrations.json `{registrations: {<sourceId>: {sourceSha256, target, basis: checked | unchecked | layout_drawing, points, checkPoints?, homography, mmPerPx, residualsPx, check}}}`. `check {method: leave-one-out | check points, residuals, maxPx, limitPx, status}`: each held-out point against the fit of the others; within the limit, max(2 px, 0.25 mm), the registration is checked. Registering a photo again replaces it.
- review.json `{reviews: [{round, by, verdict: ship | fix, issues, modelSha256}]}`, one record per round.

## output/report.json
`{job, modelSha256, inputs, library: {digest, files}, confidence, checks, interfaces, jobConnectors, unknowns, knownIssues}`.
- `inputs` digests job.json, part.json, the registrations, the job models and job connectors, so part_status tells a stale report.
- `library`: the sha256 of each library file the build used (connectors and their sources) and their digest.
- `confidence` counts the labels; `score` is the share of drawn or measured labels.
- Each interface row: `{id, component, connector, origin: job | library, position, shape, housing: model | standard | block, placedOn?, note?, notBuilt?}`. `jobConnectors` lists each job connector with its sources and instances, shape estimated.
- `knownIssues`: each failing check's issues, and the latest review's issues on this model.

Each check is pass, fail or not_assessable, with its issues or reasons. None blocks done.

| Check | What it checks |
|---|---|
| sources | every source's bytes match its sha256; each registration was made from the current bytes; each library source cited |
| connectors | every job model resolves, its connector passes the schema and the lint, its params are valid |
| conformance | each job model built twice gives the same bytes and conforms to its connector: contacts, envelope, origin, mating face; its look and colours cite their evidence |
| contacts | each instance's contacts in model.glb: count, rows, pitch, missing positions, gender tags |
| frames | each interface frame of model.glb and asset.json where the connector and the placement put it |
| manual | `manual.pins` against the contacts, `manual.pin1Side` against the built pin 1 |
| mating | a rear I/O instance faces out of the rear edge, a part inserted from the top faces up from its side, a part inserted from the side faces along the board |
| outline | each footprint inside the board outline (rear I/O may pass the rear edge), no two overlapping unless one lists the other in `overlaps`; an `at` that cannot be read |
| registration | each registration's held-out residuals within the limit |
| kind-rules | the ATX outline and every instance placed on an ATX hole |
| format | the Khronos glTF Validator finds no error or warning |

## library/
- sources/index.json `{sources: [{id, kind, title, url, locator, license, sha256, bytes, file}]}` and sources/<file> (git LFS), cited as `lib:<id>`.
- standards/<id>/<version>/: standard.json and core.mjs ([connectors.md](connectors.md)). Read-only during jobs; library_promote adds a version between batches.
