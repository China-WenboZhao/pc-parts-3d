# Workflow-produced evidence and the improvement loop

Date: 2026-12-09
Status: approved by the user section by section on 2026-12-09.
Builds on `2026-12-07-component-library-registry-design.md`, called "the M1 spec" below.

## 1. Context and goal

After Plan 3, the user inspected the regenerated ASUS board in the viewer and found two defects that every gate had passed:
- **The TPM header is mirrored.** The real board has 7 pins in the left column and 6 in the right. The model has 6 and 7.
- **The SATA receptacles do not look like the real parts.** Each one is modelled as a plain box. The real part has an L-shaped key and a latch at each end.

**Root cause.** The workflow records and checks evidence, but it never produced the facts that matter here:
- **Copied from the old model:** the photo registration, every placement and rotation, which side a key is on, and every component dimension. All of these were made by hand in the earlier e48523c session and imported as receipts.
- **What the regression check proved:** that the port was faithful, including the old mistakes.
- **No mechanical orientation check:** nothing compared where the model puts a key with the photo.
- **Shallow reviews:** a reviewer passed the orientation of 23 headers with one shared reason, and a plain box passed the shape review.

**Goal.**
- The workflow itself produces every fact a model relies on, with tools that record their evidence.
- Independent agents and mechanical gates check those facts.
- Every defect that still gets through becomes a permanent check, so the workflow improves with each job.

The user's success test is a full regeneration of the ASUS board that uses only the workflow, with no trace of the old model.

The workflow cannot promise a perfect job. It can promise three things:
- every claim is backed and checked;
- every unknown is stated as unknown;
- the same mistake never gets through twice.

## 2. Policies (enforced by the tools)

1. **No earlier model counts as evidence.**
   - A source of kind `reconstruction` is refused as evidence for a position, an orientation or a dimension. That applies to a `part.json` instance, a registration point and a component dimension alike.
   - A regeneration may not cite an earlier model at all.
2. **Source order for dimensions.** The order is a supplier drawing or datasheet, then a standard, then a measurement on a registered photo.

   | Source kind | Tier it gives |
   |---|---|
   | `manufacturer_drawing`, `manufacturer_cad`, `standard` | T2 |
   | `physical_measurement`, from `photo_measure` | T1 |

   - A component's shape tier is the lowest tier among its dimensions. The tool computes it, and a stated `shapeTier` that differs is refused.
3. **Independence.** The agent that measures placements, the author, is never the agent that observes landmarks or registration check points, the observer.
   - Each tool records a stamp, `{type, id, session}`, with the role `author` or `observer`.
   - An observer stamp whose id or session matches any author stamp in the job is refused, and the reverse too.
4. **Blind observation.** An observer is given only photo crops, never `part.json`, `asset.json`, renders or overlays. This is a process rule written into the observer brief, and the tools support it. The crop tool needs only a pixel box.
5. **Fresh versions.** Components authored under these rules start at version 2.0.0, so that no version string ever names two different contents in the git history.

## 3. Gridded crops (`photo_crop`)

**Input:**
- `job`
- `sourceId`: a PNG photo receipt. A JPEG is refused with `'photo_crop reads PNG photos only'`.
- `boxPx`: `[x0, y0, x1, y1]` in full-image pixels
- optional `scale`

**What it writes:** `review/crops/<name>.png`, a crop enlarged to at least 480 px on its longer side, with:
- grid lines every N full-image pixels, where N is chosen from 5, 10, 20 and 50 so that the crop shows between 8 and 30 lines;
- labels in full-image pixels along the top and left edges.

**Implementation:**
- Node built-ins only: PNG decoding with `zlib`, and PNG encoding with the encoder `render.mjs` already uses.
- Deterministic, and with no macOS `sips`.

Every marking step uses these crops: registration, placement, landmarks and photo measurement. An agent reads its coordinates off the rulers.

## 4. Photo registration (`photo_register`)

**Input:**
- `job`
- `id`
- `sourceId`: the photo receipt
- `target`: `top` or `rear`
- `points`: at least 4 entries of `{name, imagePx, boardMm, sourceId, locator}`
- the author stamp

**Rules for the points:**
- Each `boardMm` must cite a non-reconstruction source with a locator, for example the board corners from ATX 2.2 §3.1 at 243.84 × 304.8 mm.
- Points that would need perspective, or that are crossed or mirrored, are refused by the existing checks in `generators/shared/appearance.mjs`: `homography`, `checkPointOrientation` and `interpolationError`.

**Cross-check by an independent observer:**
- The observer marks at least two independent check points through `photo_observe` (§6.2). For the top view of an ATX board, these are the centres of all the mounting holes it can see, marked as an unlabelled set.
- The tool maps each expected check point into the photo and matches it with the nearest observation. For an ATX board, the expected points are the holes from the kind rule.
- Limit: `limitPx = max(2, 0.25 mm ÷ mm-per-px)`. The registration is accepted only if every expected point is matched and the root-mean-square error and the largest error are both within that limit.
- Refusal message: `'Registration <id> misses its check points: RMS <a> px, max <b> px at <name> (limit <c> px)'`.
- For the rear view, the check points are at least two shield or aperture corners from a cited source.

**What it writes:** `registrations/<id>.json`, tool-written and hook-protected for tiered jobs. It holds:
- the source sha256, the points and the homography;
- the residuals;
- the cross-check: observer stamp, observed and expected pixels, RMS, maximum and limit;
- `status`.

`part.json` appearance views and placements cite a registration by its id, and the build re-reads the file and checks its hash.

## 5. Placement measurement (`placement_measure`)

**Input:**
- `job`
- `interfaceId`
- `registrationId`
- `cornersPx`: the four corners of the housing, from a gridded crop
- optional `heightMm` from the component's drawing
- the author stamp

**What it writes:** an entry in `measurements/placements.json`, tool-written and hook-protected:
- `centreMm`
- `axisDeg`, the long-axis angle modulo 180°
- `lengthMm` and `widthMm`
- `uncertaintyMm`, the marking uncertainty of 1 px times mm-per-px, combined with the registration RMS
- the method text

**Citing rules:**
- A `part.json` instance cites the measurement with `evidence.position.measurementId`.
- The build checks that the instance position equals `centreMm` within 0.01 mm, and that the rotation equals `axisDeg` or `axisDeg + 180`.
- A position without a measurement is refused unless a kind rule dimensions it. The ATX holes are the example: they cite the standard, at T2.
- Rear I/O parts are measured on the registered rear view, and their depth comes from the component frame.
- A housing rectangle cannot tell 0° from 180°. The landmark gate (§6) decides that, and it also catches gross position errors.

## 6. Landmarks and the landmark gate

### 6.1 Landmarks on components

A landmark is a visibly asymmetric point: `missing_contact:<n>`, `contact:1`, `key`, `latch`, `polarizing_wall` or `notch`.

**Declaring them:**
- A component's `mating.mjs` may export `landmarks(params)`. It returns `[{id, kind, localMm: [x, y, z], view: 'top'|'rear', toleranceMm}]`.
- For components with a contact layout, `library.mjs` also derives `missing_contact` landmarks from the gaps in `expected()`. That covers released 1.0.0 pin headers without changing their files.
- A symmetric part declares none and skips the gate.

### 6.2 Blind observation (`photo_observe`)

**Input:**
- `job`
- `sourceId`
- `subject`, for example `TPM missing_contact:14`, or `mounting-hole` for registration check points
- either `imagePx`, or `hidden` with a reason
- `crop`: the gridded crop it was read from
- the observer stamp

**What it writes:** an entry in `review/observations.json`, tool-written, hook-protected, and bound to the photo's sha256. An observation never mentions a model value.

### 6.3 The gate (`measured.landmarks`)

**What it checks:** for every instance whose component has landmarks in a view with a registration:
1. It places each landmark on the board with the instance's placement.
2. It maps the landmark into the photo with the registration.
3. It compares the result with the observation.
4. The limit is `max(3 px, toleranceMm ÷ mm-per-px)`. `toleranceMm` defaults to half the contact pitch, and to 1 mm when there is no pitch.

**Results:**
- **No observation:** `'<ID> landmark <id> not observed'`. Orientation is then unknown.
- **`hidden`:** the landmark is recorded as unknown with the observer's reason, never as passed.
- **Failure:** the message gives the distance and the limit. The gate also tests the 180° turn about the instance's vertical axis and the mirrored contact numbering, and names whichever one matches. Example: `'TPM missing_contact:14 lands 7.6 px from the observed gap (limit 2.9 px); a 180° turn matches the photo'`.

### 6.4 Tier rule

For an instance whose component declares landmarks, orientation (T0) passes only when both of these hold:
- the landmark gate passes;
- the reviewer's orientation verdict passes. The reviewer still judges the mating direction, upright or right-angle.

### 6.5 Overlay renders

`part_render` gains the mode `overlay`. For each instance and each registered view, it writes `review/overlays/<ID>-<view>.png`: the photo crop with the model's projected contacts, landmarks and outline drawn on top. The overlays are indexed in `renders.json`.

They are for instance reviewers and for the user, and are never given to observers.

## 7. Components from drawings

1. **Dimension table.**
   - **Where it lives:** `component.json` gains `dimensions: {<name>: {valueMm, raw: {value, unit, locator}, sourceId}}`. Each entry is checked with `checkRawMeasurement`.
   - **How `mating.mjs` uses it:** it receives the table as `dims`.
   - **Parameters:** they carry millimetres, or enums whose values are dimension names, never photo-grid units such as `pitchPx`.
2. **Literal lint.** Component validation scans `mating.mjs`, outside comments and strings. It refuses any numeric literal other than 0, 1, 2, -1 and 0.5. `Math` constants are allowed. Message: `'mating.mjs line <n> uses the literal <v>; put the dimension in component.json dimensions with its source'`.
3. **Photo measurement (`photo_measure`).**
   - **Input:** `job`, `registrationId`, `aPx`, `bPx`, `name` and a note.
   - **What it writes:** a measurement record, `measurements/dimensions/<id>.json`. It holds the distance in mm, its uncertainty and the method.
   - **How a component cites it:** the record is imported with `library_source_import` as kind `physical_measurement`. A component then cites the library source, and its tier is T1.
4. **`library_source_import` with a URL.** When `path` is absent and `url` is given, the tool fetches it:
   - HTTPS only;
   - 100 MiB cap, the same limit `source_fetch` uses;
   - the licence defaults to `restricted`.
5. **Variant match.** `component.json` gains `variantObserved: {sourceId, locator, description}`, which is what the photo shows, for example "vertical SATA receptacle, latch at each end". The drawing must be for that variant, and the reviewer judges that under `housingProfile`.
6. **Structured `housingProfile`.**
   - **What the reviewer records:** a `component_review` verdict on `housingProfile` must carry `features: [{name, seenIn: [<sourceId or crop>], modelledAs: <node name in the golden GLB> | null}]`.
   - **Pass rule:** the tool refuses `pass` if any `modelledAs` is null, or names a node that the golden GLB does not contain.
7. **Shape tier** is derived as in §2.2.

## 8. The improvement loop

1. **`escape_record`.**
   - **Ledger entry:** a new append-only entry, type `escape`, with:
     - `id` (`escape-<n>`)
     - `interfaceId` or `componentRef`
     - `feature`
     - `foundBy: {type: human|agent|gate, id}`
     - `description`
     - `rootCause: {step, explanation}`, where `step` is one of `registration`, `placement`, `landmark`, `component-shape`, `component-dimensions`, `inventory`, `knowledge`, `review` or `other`
     - `sourceIds` and `artifactFiles`
   - **Linked finding:** recording an escape also records a linked `observation` defect, so it blocks release and survives revisions.
2. **`escape_close`.**
   - **Input:** `job`, `escapeId`, `prevention: {kind: gate|test|rubric, ref}`, `demonstration: {note, artifactFiles}` and the closing reviewer stamp.
   - **What the tool checks:**
     - a `gate` ref names a gate the audit runs;
     - a `test` ref names a test that exists in a `check-*.mjs` file;
     - a `rubric` ref names an item in the rubric file.
   - **Process rule:** a separate reviewer agent confirms that the prevention would have caught the original defect.
   - **Release:** an open escape blocks release through a new gate, `escapes`.
   - **Fixing the model:** that is separate. The linked finding closes through `observation_resolve` with new evidence.
3. **Review rubric.**
   - **The file:** `skills/pc-part-reconstruction/references/review-rubric.json`, documented in `review-rubric.md`. Each item has `{id, target, feature, appliesWhen, question}`, for example `R-ORIENT-1`: "count the contacts per row and per column in the photo and in the render".
   - **Enforcement:** `part_review` and `component_review` refuse a verdict that does not answer every applicable item in `rubric: {<itemId>: <answer>}`.
   - **Briefs:** reviewer briefs are generated from the rubric.
4. **One part per verdict.** `part_review` refuses an instance verdict that covers more than one interface, when any of them has a component with landmarks or keying.
5. **Human feedback.** The user's observations are recorded as escapes with `foundBy.type: human`, and they override agent verdicts.
6. **Reporting.**
   - `part_next` and `handoff_export` report `escapes: {open, closed}` for each job.
   - The rubric and the escape history make up the list of known failure modes.

## 9. Files and protection

**New tool-written files** in a tiered job:
- `registrations/*.json`
- `measurements/placements.json`
- `measurements/dimensions/*.json`
- `review/observations.json`
- `review/crops/*`
- `review/overlays/*`

**Hook protection:** the hook protects registrations, measurements and observations for tiered jobs in the same way as `review.json`. The hook lists in AGENTS.md and `agent-loop.md` are updated to match.

**Entry types:** escapes are ledger entries.

## 10. Error handling

- Every refusal names the item, the value and the limit, and says what to do next. Examples are in §4, §6.3 and §7.
- A failed registration, measurement or observation writes nothing.
- The gates never throw. A malformed or missing file becomes a gate issue.

## 11. Testing

The always-run suite stays synthetic. Each new tool gets:
- **`photo_crop`:**
  - synthetic PNGs give a deterministic gridded crop;
  - a JPEG is refused.
- **`photo_register`:**
  - a known homography is recovered;
  - a crossed point order is refused;
  - a check point 10 px off fails the cross-check.
- **`placement_measure`:**
  - the centre and the axis are recovered;
  - a placement without a measurement is refused;
  - a placement that does not match its measurement is refused.
- **Landmarks and the gate:**
  - landmarks are derived from the gaps in a synthetic pin header;
  - a synthetic photo of a header with a gap catches a 180° turn and a mirrored numbering, and names the matching alternative;
  - a `hidden` landmark gives unknown.
- **Independence:** an observer stamp that equals the author stamp is refused.
- **Components:**
  - a literal in `mating.mjs` is refused;
  - the shape tier follows the sources;
  - a `housingProfile` pass with an unmodelled feature is refused.
- **Escapes:**
  - an open escape blocks release;
  - a close without a prevention is refused, and so is a close that names a missing test;
  - a rubric answer is required;
  - a batched keyed verdict is refused.
- **The no-earlier-model rule:** a `reconstruction` source cited for a position or a dimension is refused.

The check suite stays at nine scripts. The coverage line in `PC_ASSET_WORKFLOW.md` is updated.

## 12. Delivery

**Plan 4: workflow improvements and a real pilot.**
1. Build §2–§9 in this order:
   1. policies
   2. `photo_crop`
   3. `photo_observe`
   4. `photo_register`
   5. `placement_measure`
   6. landmarks and the gate
   7. overlays
   8. component dimensions, the lint and `photo_measure`
   9. the URL option for `library_source_import`
   10. the structured `housingProfile`
   11. escapes, the rubric and one part per verdict
   12. docs
2. Run the pilot on the current ASUS job, which Plan 5 deletes anyway:
   1. Record the user's TPM and SATA reports as `escape-1` and `escape-2`.
   2. A blind observer records the landmarks of TPM and of CHA_FAN2, CHA_FAN3 and CHA_FAN4. The landmark gate must flag TPM and name the matching alternative.
   3. Register the front photo with `photo_register`, using the ATX hole cross-check. Its agreement with the old registration is reported for information only, never as evidence.
   4. Author `pin-header@2.0.0` and `sata-receptacle@2.0.0` from public supplier drawings, and take them through review to release.
   5. Close `escape-1` with the landmark gate and `escape-2` with the structured `housingProfile`. A separate reviewer confirms each prevention.

**Plan 5: fresh regeneration, using only the workflow.**
- **Delete:**
  - the ASUS job;
  - all 20 1.0.0 components;
  - the `e48523c-*` library sources;
  - the port and regression scripts.
- **Keep:**
  - the manufacturer sources: the manual, layout, photos, Molex drawing and AMD release;
  - the ATX specification.
- **Rebuild, in workflow order:**
  1. the inventory from the manual and the photos, reviewed first and including the six parts Plan 3 missed;
  2. the knowledge base, extracted fresh;
  3. the registrations;
  4. the components from drawings, or failing that from photo measurements;
  5. the placements;
  6. the landmarks;
  7. the build, the reviews and the release attempt.
- **Acceptance:**
  - no evidence anywhere cites a `reconstruction`;
  - every keyed part passes the landmark gate, or is honestly `hidden` or unknown;
  - every component dimension traces to a source;
  - the escape count is reported.
- **Then the user inspects the board in the viewer.** Each defect found becomes an escape, and drives the next round of improvements.

## 13. Out of scope and assumptions

- **Parked Plan 3 follow-ups:** they stay parked unless a step above touches them. Examples are the hook's shell limits and kind-rule hashing.
- **Automatic image analysis:** none, such as pin detection. Observations are made by agents on gridded crops, and the gates check them mechanically.
- **Precision:** the photos are about 2000 px across the board, so about 0.12 mm per pixel. That is enough for landmarks and T0/T1 placements; it is not enough for T2.
- **Formats:** photos are PNG. JPEG support is a later addition if a source needs it.
