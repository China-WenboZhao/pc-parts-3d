# Connectors and job models
A connector is the reusable interface of one connector or mount type, from its maker's drawing or a published standard: standard.json and core.mjs. The library's are in library/standards/<id>/<version>/, cited by `lib:` sources, read-only during jobs. A type the library lacks goes in the job, spec/connectors/<id>/<version>/, citing the job's sources or `lib:` ones; it and its instances are labelled estimated in shape and listed in the report. A job model, spec/components/<name>/, is how one part draws its housing around a connector. Every number in either has a source.

Lookup is the job, then the library; an id in both places is an error. A board-specific part (a debug LED, a switch the manual does not identify) stays a job connector and is never promoted. A real connector type a job had to write may go into the library between batches with `library_promote {job, connector, as?}`, by one agent: it checks the connector, imports the job sources it cites into library/sources/ and rewrites them to `lib:`, refuses an id@version the library has, and lists the done jobs on older versions. Promoted under its own id, the job switches to the library copy: its spec/connectors/<id>/<version> goes and its job models implement the library version. part_status notes a newer library version; it never blocks.

## standard.json
`{id, version, title, family, matingRole, gender, pinoutRequired, pinout?, keying, orientation?, sources, dimensions, params?, combos?, insertionAxis, toleranceMm, outlineOnly?}`
- `id` and `version` match the directory. `matingRole`: board_header, cable_plug, receptacle, edge_card_receptacle, card_edge, cpu_socket, cpu_package, mount, or optical_receptacle (TOSLINK, which mates by light). `gender`: male_pin, female_contact, edge_pad, spring_contact, or unknown for the contactless mount and optical_receptacle.
- `sources`: the IDs it cites. `dimensions {<camelCase>: {valueMm, toleranceMm, source, locator}}`: the dimension table, each value with its source and the place in it.
- `params`: counts and names only, `{enum: [...]}` or `{type: "integer", min, max}`, with `list: true` where an integer param may also be a list of distinct integers (a header's missing positions) and `default`, the value an omitted param takes, so raising a limit with a new param never breaks a job model. Lengths go in the dimension table. Integer params need `combos`, the combinations the self-test covers.
- `insertionAxis`: the unit axis the mate comes from, [0, 1, 0] for a part inserted from the top. `toleranceMm`: how far a job model may depart from the connector.
- `pinout [{pos, function, direction}]` when the source fixes it; `keying` names the polarization, or null.
- `orientation {text, keySide?}`: in a few words, where the key, wall or latch sits relative to pin 1, and `keySide`, the connector-frame side it is on (+x, -x, +z or -z), which the contact sheets mark on the photo. The frame comment in core.mjs says the same.

## core.mjs
Pure functions of `(dims, params)`, in the connector frame: millimetres, the origin at the housing centre in the board plane (at mid-height for a part inserted from the side), +Z of the mating frame along `insertionAxis`.
- `contacts()`: `{positions: [{position, mm}], populated, rows, cols, missing, numbering: row_major | column_major | zigzag, pitchMm, pin1Mm}`, or `segments` for a layout numbered across several grids.
- `envelope()`: `{min, max}` holding every contact and the housing. `matingFace()`: the flat face the mate meets.
- `buildCore()`: the contacts as meshes tagged `{featureType: "contact", contactPosition}`.
- `housing()` (optional): the maker drawing's housing, with no colours, its mating face drawn as a node named `mating-face`. part_build draws it, in the job's housing colour, for a job model with no model.mjs.

core.mjs and model.mjs import only `#shapes/geometry.mjs` and `#shapes/profile.mjs`, use no Date, Math.random, process, fetch or dynamic import, and write only the literals 0, 1, 2 and 0.5: every other number is a dimension (`dims.x`) or a look value, with its source. A colour string is refused in core.mjs; a job's colours come from component.json.

## Outline-only connectors
When no public drawing gives the contacts, after a real search, a connector is outline-only: `outlineOnly {contactCount, source, locator, drawingSearch: [{maker, partNumber, url or query, failed}]}` (a mount has no contactCount). It models no contacts (no contacts() or buildCore()), and gives an envelope and a mating face only if a source does; without them part_build sizes its block from the job model's look width, depth and height. Its shapes are labelled estimated. A drawing found later makes a new version.

## Checks
part_build checks every connector it uses: the schema, the lint, the interface (a centred envelope holding the contacts, a flat mating face) and the job model's conformance. check-library runs the self-test on every library connector (every combination: the functions are pure and keep their contract, the static pinout covers the contacts, buildCore() and housing() conform), and library_promote on the one it copies. Never change a library version a done job used: write the next version.

## Job models
component.json names the connector it `implements`, the `params` its instances share, the `look` sizes and the `colors` read from the photos ([format.md](format.md)). Without model.mjs, part_build draws the default housing: the connector's housing(), else its envelope (or the look box) as a block, with buildCore()'s contacts, or, for a connector without buildCore(), a simple pin at each contacts() position tagged with its position and the connector's gender, so the contacts check measures it either way. A housing() is labelled drawn, a block estimated. Where this part's housing differs from the library's (a taller shroud), give the size in component.json `dimensions` with its source: the shape is estimated and the library is unchanged.

Orientation: read pin 1 on the source first (the wall, key, missing pin, silkscreen triangle or PIN 1 label), then choose the rotationDeg that turns the connector's pin 1 (its orientation text) onto it, and name that cue in `manual.pin1Side`'s locator. The contact sheet draws the model's footprint, its pin 1 in green and its key side and missing positions in magenta on the photo, so a turn shows.

model.mjs exports `build({params, dims, look, colors, core})` and returns a three.js object in the connector frame. It follows the lint above, draws `mating-face`, stays inside the envelope, keeps the origin centred, and includes `core.buildCore(dims, params)` for the contacts. Building twice gives the same bytes. Write one where the housing's shape matters to a mate: latches, ramps, walls, levers, clips.
