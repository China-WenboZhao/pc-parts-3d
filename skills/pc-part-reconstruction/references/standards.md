# Standards and job models
A library standard is the reusable interface of one connector or mount, from its maker's drawing or a published standard: library/standards/<id>/<version>/. A job model, spec/components/<name>/, is how one part draws its housing around it. Every number in either has a source.

## standard.json
`{id, version, title, family, matingRole, gender, pinoutRequired, pinout?, keying, sources, dimensions, params?, combos?, insertionAxis, toleranceMm, outlineOnly?}`
- `id` and `version` match the directory. `matingRole`: board_header, cable_plug, receptacle, edge_card_receptacle, card_edge, cpu_socket, cpu_package or mount. `gender`: male_pin, female_contact, edge_pad, spring_contact, or unknown for a contactless mount.
- `sources`: the lib: IDs it cites. `dimensions {<camelCase>: {valueMm, toleranceMm, source, locator}}`: the dimension table, each value with the lib: source and the place in it.
- `params`: counts and names only, `{enum: [...]}` or `{type: "integer", min, max}`; lengths go in the dimension table. Integer params need `combos`, the combinations the self-test and the renders cover.
- `insertionAxis`: the unit axis the mate comes from, [0, 1, 0] for a part inserted from the top. `toleranceMm`: how far a job model may depart from the standard.
- `pinout [{pos, function, direction}]` when the standard fixes it; `keying` names the polarization, or null.

## core.mjs
Pure functions of `(dims, params)`, in the standard frame: millimetres, the origin at the housing centre in the board plane (at mid-height for a part inserted from the side), +Z of the mating frame along `insertionAxis`.
- `contacts()`: `{positions: [{position, mm}], populated, rows, cols, missing, numbering: row_major | column_major | zigzag, pitchMm, pin1Mm}`, or `segments` for a layout numbered across several grids.
- `envelope()`: `{min, max}` holding every contact and the housing. `matingFace()`: the flat face the mate meets.
- `landmarks()` (optional): `[{id, kind: key | latch | polarizing_wall | notch | contact, localMm, view: top | rear, toleranceMm?}]`; an id is its kind or starts with "<kind>:". A position left out of a top-inserted grid becomes `missing_contact:<n>` by itself. The reviewer marks each landmark blind; part_build checks the model's against those marks.
- `buildCore()`: the contacts as meshes tagged `{featureType: "contact", contactPosition}`.
- `housing()` (optional): the maker drawing's housing, with no colours, its mating face drawn as a node named `mating-face` and each key, latch, wall or notch as a node named by its landmark id (":" becomes "-"). part_build draws it, in the job's housing colour, for a job model with no model.mjs.

core.mjs and model.mjs import only `#shapes/geometry.mjs` and `#shapes/profile.mjs`, use no Date, Math.random, process, fetch or dynamic import, and write only the literals 0, 1, 2 and 0.5: every other number is a dimension (`dims.x`) or a look value, with its source. A colour string is refused in core.mjs; a job's colours come from component.json.

## Outline-only standards
When no public drawing gives the contacts, after a real search, a standard is outline-only, a recorded last resort: `outlineOnly {contactCount, source, locator, drawingSearch: [{maker, partNumber, url or query, failed}]}`. It models no contacts (no contacts() or buildCore()), and gives an envelope and a mating face only if a source does; without them part_build sizes its block from the job model's look width, depth and height. Its shapes are labelled estimated. The reviewer judges the count's source and whether the search was reasonable. A drawing found later makes a new version.

## standard.md
What the standard is, where each number comes from and how a job model draws its housing.

## Checking, reviewing and freezing
standard_check runs the schema, the lint and the self-test (every combination: the functions are pure and keep their contract, the static pinout covers the contacts, buildCore() and housing() conform) and writes renders/combo-<n>-<mode>.png. The reviewer judges the standard on those renders and its sources with part_review target `standard <id>@<version>`, recorded in its review.json and bound to its files. standard_freeze then pins every file and the shapes/ modules in freeze.json. Never edit a frozen version: a job using it fails its standards check. Copy standard.json, core.mjs and standard.md into the next version directory and change that.

## Job models
component.json names the standard it `implements`, the `params` its instances share, the `look` sizes, the `colors` read from the photos and the `housingProfile.features` seen ([format.md](format.md)). Without model.mjs, part_build draws the default housing: the standard's housing(), else its envelope (or the look box) as a block with a small block at each key, latch, wall or notch landmark, with buildCore()'s contacts either way. A housing() is labelled drawn, a block estimated.

model.mjs exports `build({params, dims, look, colors, core})` and returns a three.js object in the standard frame. It follows the lint above, draws `mating-face` and a node for each landmark, stays inside the envelope, keeps the origin centred, and includes `core.buildCore(dims, params)` for the contacts. Building twice gives the same bytes. Write one where the housing's shape matters to a mate: latches, ramps, walls, levers, clips.
