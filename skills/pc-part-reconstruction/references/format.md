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
work/                            git-ignored; crops/ (photo_crop, recreated by part_build) and renders/ (part_render:
                                 views/, compare/, closeups/, sheets/ and index.json)
output/                          git-ignored; part_build: model.glb, asset.json, inventory.json, model.json,
                                 build-manifest.json, report.json
~~~

## job.json
`{schemaVersion: "lite-1", part: {kind, manufacturer, model, revision}, generator, author, sources: [...]}`. Each source is `{id, kind, title?, url, locator, view?, license, sha256, bytes, derivedFrom?: {id, sha256}, file}`; `file` is resources/<id>.<ext>. A source never changes; every reader checks its bytes against `sha256`. Kinds: manufacturer_manual, manufacturer_drawing, manufacturer_cad, manufacturer_photo (PNG or JPEG; the photo tools read PNG), standard, and any other kind that says what the source is. A manual or drawing PNG with `derivedFrom` is a layout drawing. `license` is restricted or redistributable; a page made from a restricted document is restricted.

## spec/part.json
- `schemaVersion: "1.0"`, `identity {kind, manufacturer, model, revision, formFactor}`, `extends: null`. formFactor is ATX, micro-ATX, Mini-ITX or E-ATX (matched without case or punctuation), each with its standard's form-factor rule, or unknown or another name, which has no hole rule: its holes are placed from sources like any part, a position citing a form-factor standard is estimated, and nothing fails.
- `body`: `outlineMm {width, depth, cornerRadiusMm?, points?, sources?, locator?}`, `thicknessMm? {value, sources?}` (1.6 mm, estimated, when absent, and unknown in asset.json), and optional `pcb`, `holes`, `features`, `color`, `rearShield` and `envelopeMm`.
  - `pcb: false`: the part has no printed circuit board (a fan, a battery): no board is drawn, the outline is the part's footprint, and no thickness is assumed. It has no holes.
  - `points [[x, z], ...]`: the board's outline as a polygon, at least three points within width x depth, where it is not a rectangle (a graphics card's finger tab and key notch). Without it the outline is the rectangle, rounded by cornerRadiusMm.
  - `envelopeMm {min: [x, y, z], max: [x, y, z], sources?, locator}`: the whole part's box in the board frame, where the maker gives it (a graphics card's length, height and thickness, its bracket, shroud and backplate included). With it, a relief is checked against the box rather than the board outline, every part must lie within 1.5 mm of the box, and asset.json gives its sizes as envelopeX, envelopeY and envelopeZ.
  - `color {hex: "#rrggbb", sourceId, locator}`: the solder-mask colour, read from a photo; the generator's green otherwise.
  - `rearShield {faceXMm, thicknessMm, outlineMm, apertures, method, sources}`: the rear I/O plate, its outline and each aperture `{id, outlineMm}` in rear-plane (z, -y) points, its face at x = faceXMm; rear I/O instances sit flush with it, and a rear appearance view needs it. Trace each aperture on the rear photo as the shield shows it: where the shield shows between stacked ports, give each port its own aperture, so nothing behind the shield shows through.
- `inventory {complete, sources, expected?}`. Record one expected count per evidenced type for the whole exact part, read independently of the model. Leave an undocumented count unknown. Each entry has `connector` (standard ID without version) or `component`, `count`, optional `contactsEach`, `sources` and `locator`. Use a component for job-specific controls or fittings and for documented variants sharing a standard, such as 24-pin ATX power and 8-pin CPU power. Two separate four-pin headers are a count of two with four contacts each. For a partially populated slot, read contacts from its drawing or visible springs and terminations. Record the electrical lane width separately. Keep documented interfaces in the tally when they are concealed or represented only in a texture. The `complete` flag records the author’s inventory assessment.
- `instances`: `{id, component, params?, at, rotationDeg, side?, photoTop?, manual?, overlaps?, stack?, removable?, cable?, evidence: {identity: {sources, locator}}, pinout?}`.
  - `component` names the job model; `params` override its params for this instance.
  - `photoTop`: true or false, default true for a job connector or relief and false for a library one. The faces of the part a registered photo sees take it through that photo's registration: its upward faces the top photo, its faces toward the bottom or an edge that photo (each with nothing of the part in front of it); the faces no photo sees, the pins and the contacts keep their finishes.
  - A relief needs no `at` or `rotationDeg`: it sits where its outline was traced.
  - `at` is where the housing centre sits. It takes one of three forms:
    - `{view, px: [x, y]}`: a point on a registered photo or layout drawing. `view` is its source id or its view, such as front or rear_io.
    - `{view, box: [[x0, y0], [x1, y1]]}`: two opposite corners of the part on a registered top photo, read at board level, latches and levers included. The part sits at the box's centre, and the outline check compares its built footprint with the box. Give a box wherever the part's edges show; it is the same reading as the centre.
    - `{mm: [x, z], source, locator}`: a board position a source gives (a kind rule's lib: ID, a drawing, the manual). part_build sets the height: the part rests on the board, and a card_edge connector (a card's gold fingers, which the board itself carries) sits on its mid-plane. An instance on the rear photo sits flush with `body.rearShield.faceXMm`, else the rear edge.
  - `rotationDeg` turns it about +Y; `side` is top (default) or bottom.
  - `manual {pins?, pin1Side?: +x | -x | +z | -z, locator}`: what the manual shows; part_build compares pins with the connector's contacts and pin1Side with the side of the housing centre the built pin 1 lies on. pin1Side is read from the source before the rotation is chosen, and its locator names the visual cue it was read from (a wall, key, missing pin, silkscreen triangle or pin label); without one it is not compared. A side across a single row is not compared: it only says where the row sits in its housing, a sub-millimetre offset that a tall post's parallax on a photo flips, so give the end of the row pin 1 is at. A field left out checks nothing.
  - `overlaps [<instance id>]`: instances this one may sit over, such as an M.2 card under its heatsink.
  - `inferredContacts {sources, locator}` on an electrical instance lets the model illustrate concealed contacts when a documented mate establishes their nominal arrangement. Cite the mate and say what the exact-part photos hide. The GLB labels the rendered contacts as estimated. The asset records their modeled count separately from the unknown fitted count, pin 1 and pinout.
  - `stack "<id>"`: ports stacked in one housing (a USB pair over an RJ45) share a stack id and may overlap one another.
  - `removable "<what and when>"`: a part that comes off before a mate goes in (a pick-and-place cap over a socket, a dust cover); it never blocks a mate in the clearance check.
  - `cable "<the lead and where it is laid>"`: a plug on a lead (a fan's or a battery's plug). It is laid where `at` puts it, outside the outline and the envelope if need be, and its position is what `at` gives.
- `unplaced`: `{id, component, hidden, evidence: {identity}}` for a part every photo hides and nothing places. It is inventoried, never built, and listed as unknown.
- `looks`: the parts with no interface that make the part look real, each a box on a registered top photo drawn as a generic solid: `{id, shape, at, height, base?, locator, axis?, fins?, blades?, frame?, finish?, photoTop?, overlaps?, removable?}`.
  - `shape`: block (a chip, a square inductor), choke (rounded corners), cylinder (a capacitor or a cell, always round: its diameter is the box's shorter side across its axis; `axis` y by default, x or z lying down, resting on the board), heatsink (`fins {count, along?: x | z}`, along its longer side by default, on a base plate) or fan (`blades`, at least two; `frame` ring, square or none, ring for a fan with a rim round its blade tips; `mirror: true` sweeps the blades the other way; its blades never take the photo).
  - `at {view, box: [[x0, y0], [x1, y1]]}` or `{view, boxes: [box, ...]}`: two opposite corners of each part on a registered top photo. Several boxes are several parts of one kind, `<id>.1`, `<id>.2` and so on: batch a row of capacitors in one entry.
  - `height` and `base` (above the board, 0 when absent) are look values; `locator` says what the boxes are. With no source for a height, read it off the side or angled photo as a ratio to a width you know (the part's own diameter, a DIMM slot, a 2.54 mm header), and label it unknown with that reading.
  - Its colour is the photo's inside the central 70% of its box (photo-sampled), unless `finish {hex?, finish?, sourceId, locator}` gives a hex; a finish alone (aluminium for a heatsink) takes the sampled colour. Its top takes the top photo unless `photoTop` is false.
  - `report.json` lists these solids under `looks`. Their positions follow the registration and their sizes are estimated. They have no contacts and stay out of the connector inventory and shared library.
  - On a motherboard, use a visible package outline, a recognizable group or an effect on clearance to decide which small parts to model. For example, a row of surface-mount resistors can share one `block` entry with a separate box for each visible body. The board photo carries printed reference designators and indistinct surface detail. For other part types, about 3 mm tall or 8 mm long remains the usual guide for cosmetic geometry.
- `appearance.views`: `{id, source, target: top|rear|bottom|edge-z|edge+z|edge+x, method}`; part_build projects the photo with any saved photo_register registration of it, labelled by its residual; an unregistered view is skipped and listed as unknown. With no top view, the registered top photo (the front one first) is projected onto the board top by default, and each registered bottom or edge photo with no view of its own onto the photoTop parts' faces toward it.

The board frame: millimetres, +Y the top-face normal with the top surface at y = 0, the rear edge at x = 0, the rear I/O end at z = 0. A top photo maps board (x, z); a rear photo the rear plane (z, -y). An edge photo maps its edge, each seen from outside: target edge-z (the z = 0 edge, a graphics card's top edge) board (x, y), edge+z (the z = depth edge) (x, -y), and edge+x (the x = width edge) (z, y); a photo of an edge turned any way registers, as each is unmirrored. A bottom photo (a graphics card's backplate side, target bottom) maps board (x, -z), seen from below. A bottom or edge photo is compared and projected, never placed from: it gets its comparison sheets, each part facing it is compared on it in the contact sheets and the photoTop parts' faces toward it take it, but an `at` or a relief outline read on it is refused, as it cannot give how far a part sits from its plane. A whole-part photo (a source with a `view`, other than `angled`) that no plane registers is listed in part_status's notes, as no sheet compares it. The form factor's registration points (part_status lists them) are its mounting-hole centres on the board on top, and at the rear the I/O shield aperture's inner panel corners, where the flat panel bends into the flange: never the flange's outer edge, about 69 px further out (none for E-ATX, whose standard does not place the aperture).

A rear-photo `at {view, px}` may include `tip: {view, px}` from a registered top photograph. Read that pixel at the housing’s outermost rear tip. It supplies board X while the rear photograph supplies height and lateral position. The position uses the lower confidence of the two registrations. Without a tip measurement the existing shield-plane placement applies.

## spec/knowledge.json
`{facts: [{id, subject, predicate, value, status, sourceIds, locator, conditions}]}`: what the sources say about the part (support lists, lane sharing, limits), each with its conditions.

## spec/components/<name>/
`component.json`: `{implements: "<id>@<version>", title?, params?, dimensions?, look?, finishes?, colors?, relief?}`. `implements` names a job connector (spec/connectors/<id>) or a library one; an id in both places is an error.
- `dimensions {<name>: {valueMm, sourceId, locator}}`: this part's own value of a housing or envelope size in the connector's dimension table, from a job source (its drawing, or a photo read off a crop). The shape is estimated, the report lists it under `overrides`, and the library is unchanged; an override that would move a contact by a micrometre or more is refused and the library value used.
- `look {<name>: {valueMm, sourceId, locator} | {valueMm, unknown: "<why>"}}`: the job's own housing sizes. A size from a manual, drawing or CAD is drawn; from a photo, estimated.
- `finishes {<role>: {hex?: "#rrggbb", finish, sourceId, locator}}`: each surface role's colour, read from a job photo, and its finish: gold, tin, nickel, aluminium, copper, matte-plastic, gloss-plastic or rubber (generators/shared/finishes.mjs maps each to metalness and roughness, the img2threejs material registry's priors). The hex renders as it is on a face toward the camera in any finish, so name the real plating, a dark one too. A metal finish without a hex takes the metal's own colour. A role without a colour takes the albedo part_build samples from the instance's region of its photo for its main role (the first of housing, body, shell, insert it draws; `photoEvidence` in the report), else it is neutral grey; a cavity is near-black. Either way, a role without a finish is listed in the report's `unsetFinishes`.
- `colors {<role>: {hex, sourceId, locator}}`, the earlier form, is read as `finishes` with the hex alone (the finish assumed and listed).
- `relief {outline, height, base?, fins?, overhang?}`, for a job model of a relief connector: `outline` `{view, px: [[x, y], ...]}` traced on a registered photo (measured on a checked registration) or `{mm: [[x, z], ...], source, locator}`; `height` and `base` (the height above the board, 0 when absent) as look values; `fins {pitchMm, thicknessMm}` draws full-outline slabs every pitch down from the top over a core; `overhang {outline, thickness}` a top plate on its own outline, reaching past the body; it may pass the board outline and lie over other parts (an I/O cover over the rear ports, out to the shield), so the outline and overlap checks test only the body.

`model.mjs` (optional) exports `build({params, dims, look, finishes, colors, core})` returning a three.js object: see [connectors.md](connectors.md).

## evidence/
- crops.json `{crops: [{file, sourceId, sourceSha256, boxPx, gridStepPx, scale, sha256, widthPx, heightPx}]}`. A grid line at N is the left or top edge of full-image pixel N.
- registrations.json `{registrations: {<sourceId>: {sourceSha256, target, basis: checked | unchecked | layout_drawing, points, checkPoints?, homography, mmPerPx, residualsPx, check}}}`. `check {method: leave-one-out | check points, residuals, maxPx, limitPx, status}`: each held-out point against the fit of the others; within the limit, max(2 px, 0.25 mm), the registration is checked. Beyond it, or with four points, it is saved unchecked and what is placed on it is estimated, the residual stated. photo_register refuses only fewer than four points, uncited ones, and crossed, mirrored or folding point orders; it reports how far the photo's perspective departs from a flat fit (`interpolationErrorPx`) and never refuses it. Registering a photo again replaces it.
- review.json `{reviews: [{round, by, verdict: ship | fix, issues, passes?, modelSha256}]}`, one record per round; `passes [{sheet, decision: continue | refine, notes}]`, the reviewer's decision on each comparison sheet.

## work/renders/
part_render's renders, in a studio lit from the camera as product photos are (render.mjs `STUDIO`; the viewer uses the same): a face toward the camera shows its photo texture or hex, faces that turn away shade by their finish, and highlights compress as Khronos PBR Neutral does, in sRGB. `views/` the whole-part views, beauty and geometry_only; `compare/<source>-<pass>.png` one sheet per registered whole-part photo and pass (structural-pass in one grey, material-pass in the finishes and photos), the photo cropped to the model on the left and the model drawn through the photo's registration on the right, at the same scale and crop; `closeups/<component>.png` each component's first instance (the mating face, the studio from three sides, a grazing view, the unlit albedo, the geometry); `sheets/` the contact sheets. index.json lists them with the model they show.

## output/report.json
`{job, modelSha256, inputs, library: {digest, files}, confidence, checks, interfaces, jobConnectors, overrides?, appearance?, looks?, unsetFinishes, photoEvidence, unknowns, knownIssues}`.
- `looks [{id, shape, position, size: estimated, lookOnly: true, on, boxMm, baseMm, heightMm, colour: photo-sampled | given | neutral, locator}]`: each built look part.
- `unsetFinishes [{component, role, missing, instances}]`: each role drawn in neutral grey, or with its finish assumed.
- `photoEvidence {<instance>: {sourceId, locator, boxPx, palette, albedo, share, roughnessHint, finishHint, observations}}`: each built instance's region of its photo, after img2threejs extract_pbr_evidence.py: the dominant colour of a k-means palette and a roughness hint from the local contrast and highlights.
- A completed `part_status` includes `reviewIssues.major` and `reviewIssues.minor` for the shipped GLB.
- `inputs` digests job.json, part.json, the registrations, the job models and job connectors, so part_status tells a stale report.
- `library`: the sha256 of each library file the build used (connectors and their sources) and their digest.
- `confidence` counts the labels; `score` is the share of drawn or measured labels.
- Each interface row: `{id, component, connector, origin: job | library, position, shape, housing: model | standard | block, placedOn?, note?, notBuilt?, marks?}`. `marks {missingMm?, pin1Mm?, keySide?, envelopeMm?}`, in the connector frame, are what the contact sheet draws over the photo besides the footprint outline and the pin 1 contact: the missing positions, pin 1's cell when it is one of them (a socket's corner site, ringed in green), and the side the key or wall is on. `jobConnectors` lists each job connector with its sources and instances, shape estimated.
- `overrides`: each job model's `dimensions` override, `{component, connector, dimension, valueMm, libraryMm, sourceId, locator}`. `appearance`: each projected view, `{id, source, target, default?, registration, residualPx, interpolationErrorPx, projectionMode, unseenRegionStrategy, limitations}`.
- `knownIssues`: each failing check's issues, and the latest review's issues on this model.

Each check is pass, fail or not_assessable, with its issues or reasons. None blocks done.

| Check | What it checks |
|---|---|
| sources | every source's bytes match its sha256; each registration was made from the current bytes; each library source cited |
| inventory | compares the exact part's expected counts to the built GLB interfaces and any stated contacts per plug to its tagged contact meshes. Unplaced items are absent from the built count. An incomplete inventory, an unverified source receipt, a missing tally or a built non-mount interface without a tally prevents a pass |
| connectors | every job model resolves, its connector passes the schema and the lint, its params are valid |
| conformance | each job model built twice gives the same bytes and conforms to its connector: contacts, envelope, origin, mating face; its look and colours cite their evidence |
| contacts | each instance's contacts in model.glb: count, rows, pitch, missing positions, gender tags |
| frames | each interface frame of model.glb and asset.json where the connector and the placement put it |
| manual | `manual.pins` against the contacts, `manual.pin1Side` (with a visual cue in its locator, and not across a single row) against the built pin 1 |
| mating | a rear I/O instance faces out of the rear edge, a part inserted from the top faces up from its side, a part inserted from the side faces along the board |
| outline | each footprint inside the board outline, its polygon where `points` gives one (rear I/O may pass the rear edge, a plug on a `cable` lies anywhere; with `envelopeMm`, a relief is checked against the envelope instead, and every part must lie within 1.5 mm of it), no two overlapping unless one lists the other in `overlaps` or both share a `stack`; every overlap in one build; a part placed by its box, each footprint edge within 1.5 mm of the box (it allows for the registration and a tall part's parallax); an `at` that cannot be read; each look part on the board (when it rests on it) and in the envelope, over no instance or other look unless one lists the other in `overlaps`, and a look that cannot be read |
| clearance | the assembled rear openings are sampled from outside through to the first surface of their own connector, including recessed bores. For plug clearance, rays from the centre and corners extend 10 mm out from the mating face and check other instances, reliefs, looks, board features and the rear plate. The PCB and removable parts are excluded, and mounts receive only the rear-opening check where applicable |
| registration | each registration's held-out residuals within the limit |
| kind-rules | form-factor: the board no larger than its form factor (it may be smaller), and every instance placed from the form factor's standard on one of its hole locations on the board, measured from the rear edge and the rear I/O end; slot-pitch: expansion slots of one family (PCIe, PCI) a whole number of 20.32 mm pitches apart, within 1 mm |
| format | the Khronos glTF Validator finds no error or warning |

## library/
- sources/index.json `{sources: [{id, kind, title, url, locator, license, sha256, bytes, file}]}` and sources/<file> (git LFS), cited as `lib:<id>`.
- standards/<id>/<version>/: standard.json and core.mjs ([connectors.md](connectors.md)). Read-only during jobs; library_promote adds a version between batches.
- The form factors' standards: lib:atx-specification-2-2, lib:microatx-specification-1-2, lib:mini-itx-addendum-2-0 and lib:ssi-eeb-2011-1-0-1 (E-ATX); generators/motherboard/kind-rules.mjs cites each number.
