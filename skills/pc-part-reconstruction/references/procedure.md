# The procedure, step by step
SKILL.md lists the nine steps. This file covers, for each step:
- what it needs;
- what good output looks like;
- the mistakes to avoid;
- when to stop.

For each tool's inputs and rules, see [agent-loop.md](agent-loop.md). For the job layout and the gates, see [workflow.md](workflow.md).

## How part_next picks the step
scripts/procedure.mjs derives the step from the job's files and the audit's gates, so no agent has to remember where a job stands. It checks in this order:

1. **The pre-checks of steps 2 to 7, from the files.**
   - Step 2: the receipts' bytes are intact and their fields are as the evidence ledger binds them; there is an exact-part document, a photo of every whole-part view, and a PNG photo of every view the observer marks.
   - Step 3: knowledge.json holds sourced facts; part.json matches workflow.json, its inventory is complete, and every instance names a job model whose component.json names a library standard.
   - Step 4: every check point the kind rule counts is accounted for on one photo, its marks plus its hidden records equal to the count (nine mounting holes on an ATX board, else one per mount of the inventory, and the four rear I/O aperture corners on an ATX board; a set with no count needs two marks or a hidden record); every landmark subject is marked or recorded hidden; and the housing of every part part.json records hidden is marked or recorded hidden on every PNG photo the observer can crop, and the check points on every layout drawing.
   - Step 5: every marked view has an accepted registration, and every instance has a placement measured by placement_measure or given by a kind rule. An instance recorded hidden is placed on a registration of a layout drawing, or moved to part.json unplaced.
   - Step 6: every model.mjs exists, and every standard is rendered, reviewed and released.
   - Step 7: output/ is built. Before step 3's check, a file evidence/ records in the git-ignored output/ or work/ that is missing sends the job to part_regenerate.
2. **Then the earliest failing gate.** Each gate sends the job back to a step:
   - configuration: step 1;
   - references: step 2;
   - identity, inventory, semantics and knowledge: step 3;
   - standards and conformance: step 6;
   - model, rebuild, format and measured: step 7.

   An integrity error means stop and investigate.
3. **Then the measured gate's unknowns,** the work still pending. Each sends the job back to the step that settles it:
   - a landmark with no registered photo: step 5;
   - a landmark, or the housing of an unplaced part, not observed: step 4.

   A landmark hidden on every photo, or ambiguous there, is not pending: it is not assessable, so the tiers cap it and the procedure moves on.
4. **Last, the review, then the release.** Step 8 renders, has failures fixed, takes the reviewer's verdicts and closes escapes. Step 9 releases.

## Missing evidence lowers tiers
Missing evidence degrades a job and never blocks it. When the evidence a check needs does not exist, the check is not assessable: the tools record why, cap the interface's tier, list it under unknowns in part_next and release.json, and the procedure moves on.

| Missing evidence | What happens | Cap |
| --- | --- | --- |
| No public drawing of a connector | an outline-only standard, a recorded last resort with its drawingSearch; its contacts are not modelled | T1 |
| A part hidden in every photo | placed from a layout drawing's registration, or left unplaced: inventoried, not modelled | T0, or no tier |
| A view with no check points to mark: the kind rules give none, or the observer recorded them hidden | photo_register accepts it without the blind cross-check; what is measured through it is capped one tier lower | T0 position, T0 dimension |
| A landmark every photo hides, or ambiguous on every photo | the landmark gate does not judge it, and T0 does not ask for it | T0 |
| A look dimension no photo or drawing gives | {valueMm, unknown: "<why>"} in component.json | T1 |

The release floor, T1 for every interface and T0 for appearance, is a report: an interface below it, or below requiredTiers, releases and is listed in tierGap. Only a modelled interface with no tier holds release, since T0 is the work every modelled interface gets. These block: integrity errors; stamp independence; a check that ran and failed, such as a conformance, landmark, placement or registration miss or a format error; open findings and escapes; stale verdicts; and a reviewer's no on a rubric item.

`role` says who acts next. When it is observer or reviewer, call role_brief {job, role} and dispatch a fresh subagent with the brief's `text`. The brief's fixed text is in [agents/observer.md](../agents/observer.md) and [agents/reviewer.md](../agents/reviewer.md); role_brief (scripts/role-brief.mjs) fills in the job's own tasks.

## 1. Request
Call part_init with:
- job: jobs/<kind>/<slug>;
- the kind;
- the manufacturer;
- name: the exact model, with its variant, as the manufacturer prints it;
- the revision, if one is printed;
- target: tiered;
- the generator (for example, motherboard).

A job that already exists is resumed with part_next, never started again.

## 2. Resources
- **Look in the library first.** library/sources/index.json and library/standards/ may already hold the standard for a connector, with its drawing. A `lib:` source is cited as it is.
- **Then fetch the exact part's sources:**
  - the manual (its layout page and its connector tables);
  - the largest product photos, at least front, rear_io and side for a motherboard;
  - any drawings or CAD, and the connector makers' drawings for the standards step 3 writes. Use whatever web search the host provides; with none, build makers' drawing URLs from part numbers, and fetch them with source_fetch or library_source_import. Record each attempt: an outline-only standard lists them in its drawingSearch.
- **A part every photo hides,** such as an M.2 slot under its heatsink, is placed from the manual's layout page. Render that page to PNG in work/ and attach it with source_attach as kind manufacturer_manual (or manufacturer_drawing, for a drawing's page), with the page as its locator and derivedFrom the receipt of the document. That is a layout drawing: a lower-grade source, registered like a photo but not to scale.
- **Use the right tool for each file:**
  - source_fetch for a URL;
  - source_import for a local file;
  - source_attach for a file you made in work/, such as a PNG copy of a JPEG photo, since photo_crop reads only PNG;
  - library_source_import for a standard's own source, such as a connector drawing or the ATX specification.
- **Give the license as the source states it.** If the source does not grant redistribution, the license is restricted.
- **Give the kind the source is.** A manufacturer_drawing, manufacturer_cad or standard gives the dimensions citing it T2, and the reviewer checks each one (R-SOURCE-1). A receipt never changes: the evidence ledger binds its kind, license, sha256 and file, so to correct one, record the bytes again under a new ID.
- **Good output:** every receipt has a locator. Each view comes from a distinct photo of the exact revision.
- **Mistakes:**
  - a photo of another revision or a look-alike board;
  - a reseller's page or a photo recorded as a manufacturer_drawing;
  - one image saved under two views;
  - a JPEG left as the only photo of a view the observer must mark.

## 3. Facts and inventory
- **knowledge.json** holds facts {id, subject, predicate, value, status, sourceIds, locator, conditions}, each read off a cited page. Examples are memory support, lane sharing and header pin counts.
- **part.json** holds:
  - identity: the manufacturer and model as workflow.json has them, and identity.formFactor when the manual states it, such as ATX;
  - body;
  - inventory {complete, sources};
  - one instance per part, {id, component}.

  The id is the silkscreen label, such as CHA_FAN1, TPM or SATA6G_1. Write no placement yet: positions come from measurements in step 5, never from memory or another board.
- **Inventory every part.** That means every connector, header, slot, socket, mount and retention feature. Set inventory.complete only when the manual's layout page is fully listed.
- **A part you expect every photo to hide** gets `hidden`: what covers it, such as "under the M.2 heatsink". The observer then looks for its housing on every photo. One that no layout drawing places goes in part.json `unplaced` instead of instances: {id, component, hidden, evidence: {identity}}, with no placement or params. It is inventoried, not modelled, needs no job model, and releases with no tier, listed under unknowns.
- **Keep the connector semantics apart** ([connector-semantics.md](connector-semantics.md)): contact gender, populated pins, absent positions, keying, pin 1 and pin functions. Two cases have caught errors before: CHA_FAN male pins against the fan cable's female contacts, and EPS8 against PCIe8.
- **component.json, one per job model,** names the standard it implements, "<id>@<version>", and that standard's params. Two instances of the same part share one model. An instance that differs only in a param gives it in part.json, such as "params": {"cols": 7} for a 2 x 7 header placed with a 2 x 5 model; each must be a param the standard declares, with a value it accepts.

  When no standard fits, write the standard now: a new version in library/standards/<id>/<n>/, left unreleased, with standard.json (a dimension table citing `lib:` sources), core.mjs and standard.md, from its sources. Step 6 renders, reviews and releases it.

  When, after a real search, no public drawing gives the contacts, write the standard outline-only, as a recorded last resort. standard.json then holds outlineOnly {contactCount, source, locator}, the count a cited source gives, and drawingSearch [{maker, partNumber, url or query, failed}], each attempt: the maker and part number tried, the URL fetched or the query run, and why it gave no drawing; the schema refuses an outline-only standard without it. core.mjs models no contacts; the envelope, mating face and landmarks are optional. The housing comes from this board's photos, measured with photo_measure. The interface reaches at most T1, and release.json lists it under unknowns, to upgrade when a drawing is found; a later version from a drawing supersedes it in the normal way.

## 4. Observe
The observer is a separate subagent, dispatched with role_brief {role: observer}. It marks two kinds of subject:
- the check points the kind rule counts, such as the nine `mounting-hole`s of an ATX board and, on its rear photo, the four `io-aperture-corner`s, where the I/O shield or cover meets the edge of the rear opening; the brief gives the count, never a position;
- every landmark of every interface, as `<id> <landmark>`, such as `TPM missing_contact:14`, `CHA_FAN2 polarizing_wall` or `pin1`;
- the housing of every part part.json records hidden, as `<id> housing`, on every PNG photo it can crop, and the top-view check points on each layout drawing.

It works before any part is placed or modelled, so nothing can bias it.
- **Good output:**
  - each mark is the centre of the feature, read off the crop's rulers;
  - a feature that cannot be seen is recorded hidden, with a concrete reason, such as "under the M.2 heatsink";
  - every counted hole is marked or recorded hidden on one photo; photo_observe takes no record beyond the count, and photo_register still needs two marks.
- **Mistakes:**
  - showing the observer part.json, an overlay or a render;
  - marking from memory of a similar board;
  - guessing a hidden landmark;
  - reusing the author's id or session, which the tools refuse.

## 5. Register and place
- **Register.** photo_register takes four or more points that a cited source places: for a board, its corners, from the manual's outline or the form-factor standard. Read their pixels off crops. Give the source positions of the check points the observer marked as checkPoints; part_next lists them for an ATX board. The registration is accepted only when the observer's blind marks land on them, and refused when one misses.
  - A rear photo of an ATX board is registered on the rear plane (z, -y), y = 0 on the board's top surface: from the board's rear and slot-end corners on that surface and the aperture's top corners, checked against the four aperture corners of ATX 2.2 3.3.5 and Figure 4.
  - A view with no check points to mark, because the kind rules give none for it or the observer recorded them all hidden, is registered with no checkPoints. It is accepted without the blind cross-check, records basis unchecked, and what is measured through it is capped one tier lower.
  - A layout drawing is registered like a top photo, checked against the observer's marks on it.
- **Place.** For each instance, mark the four housing corners on a crop with placement_measure. Then write placement {positionMm, rotationDeg, side} from the measurement, and cite it as evidence.position.measurementId.
  - A position that a kind rule gives, such as an ATX hole, cites the standard's receipt instead.
  - A rectangle cannot tell 0° from 180°. Choose the turn that agrees with the observer's landmark marks; the landmark gate checks it in step 7.
  - A part the observer recorded hidden on every photo is measured on the layout drawing's registration, at T0; placement_measure refuses the drawing for any other part, and a later mark on a photo fails the placement. With no layout drawing, move it to part.json unplaced.
- **Mistakes:**
  - registering on points the model put there;
  - typing in a position that no measurement gives;
  - placing the centre of the silkscreen label rather than the housing.

## 6. Model
- **Write each job model's model.mjs.** It draws this board's housing around the standard's core, as the photos show it:
  - look dimensions come from photo_measure (T1) or a cited drawing (T2); one no photo or drawing gives is {valueMm, unknown: "<why>"}, at T0 and listed under unknowns;
  - colours come from a photo, with a locator;
  - housingProfile.features names every housing feature you see (keys, latches, walls, ramps) and the node that draws it.
- **Release every standard step 3 wrote.** When a standard turns out wrong, write a new version: library/standards/<id>/<n+1>/, with standard.json (a dimension table citing `lib:` sources), core.mjs and standard.md. To start from an old version, mkdir the new folder, copy those three files into it one by one, and set version in standard.json to <n+1>. Never copy the folder whole: its evidence/ would carry the old release record, and the hook refuses cp -R, -a and rsync of a released version. An outline-only standard is reviewed on its contact count and its drawingSearch too: a no to R-SEARCH-1, a search that was not a reasonable attempt or a drawing that evidently exists, fails it, so it cannot be released; search again (step 2). Then, in order:
  1. the author runs standard_render;
  2. a separate reviewer records every judgment with standard_review, working from role_brief {role: reviewer};
  3. the author runs standard_release.

  A released version never changes.
- **Good output:** the model conforms to its standard, and its housing is this board's part, not a generic box.

## 7. Build
part_build takes your author id and session, records them with the build in evidence/build.json, and runs every automatic gate. It also runs the Khronos glTF Validator, which `npm ci` installs, and records its report in evidence/format.json; the format gate runs the validator again on the current GLB. part_next names the first gate that fails:
- **format:** the validator found errors or warnings in the GLB, or is not installed; fix the job model, or run `npm ci`, then build again.
- **conformance:** fix the job model, then build again.
- **measured:** correct part.json or the model from the measurement. A landmark miss says whether a 180° turn or mirrored numbering matches the photo.

**After a fresh clone,** output/ and work/ are missing, since git ignores them. part_next names part_regenerate before any other step. It rebuilds them from the committed files and checks each one's sha256 against evidence/build.json, evidence/crops.json and evidence/renders.json. A mismatch is reported and not written; investigate it before going on, since the evidence no longer describes what the tools make.

## 8. Review
- **Render.** The author runs part_render three times: close-ups; then `views`, for the whole part; then `mode: overlay`. part_next asks for each one that is missing.
- **Judge.** The reviewer is a separate subagent, dispatched with role_brief {role: reviewer}. With part_review, it records:
  - each instance's type, position and orientation;
  - each job model's housing, with every feature it sees, and for each source its look dimensions cite at T2, whether it is what its kind says (R-SOURCE-1; role_brief lists them under Sources);
  - the appearance and its details.

  A keyed part is judged alone. A no to R-SOURCE-1 fails the housing, so the interfaces placing that model have no tier until the author cites a real drawing or measures the dimension.
- **A fail goes back to the author.** The author fixes the cause (part.json, model.mjs or a new standard version), then runs part_build and part_render. The reviewer then judges again.
- **A defect the user reports is an escape.**
  1. The author records it with escape_record, giving foundBy {type: human, id} and the root-cause step.
  2. The author fixes the cause, then resolves the linked finding with observation_resolve, citing a receipt and a capture part_render listed or a crop photo_crop recorded. A file you saved in work/ yourself is refused: no tool regenerates it, so a fresh clone would reopen the finding.
  3. A reviewer who did not find the escape closes it with escape_close, naming the gate, test or rubric item that catches it. If none exists, add one first: a rubric item, or a test in a check-*.mjs file.

## 9. Release
part_release refuses while any of these holds:
- a gate fails;
- a finding is open;
- an escape is open;
- a verdict is stale.

A tier below the floor or requiredTiers does not hold it. release.json records the tiers, tierGap (each interface below its required tier, achieved null for a part left unplaced) and unknowns (each check that was not assessable, with its reason, and for an outline-only standard "upgrade when a drawing is found"). Later, release_verify says whether the release still describes the files. part_next reports `done: true`.

## Worked examples
### The TPM mirror (escape-1, root cause landmark)
- **What the user reported:** "the real board has 7 pins in the left column and 6 in the right; the model has 6 and 7". The header was mirrored, and nothing compared its missing pin with the photo.
- **What catches it now:**
  - The standard has a missing_contact:<n> landmark.
  - The observer marks `TPM missing_contact:<n>` blind.
  - The landmark gate fails the mirrored model and says that mirrored numbering matches the photo.
  - The reviewer, judging TPM alone, answers R-ORIENT-1 and R-ORIENT-2: it counts the contacts per row and per column, and places the gap.
- **The fix:** correct the standard's numbering in a new version, or the placement's turn, then build again.

### The SATA box (escape-2, root cause component-shape)
- **What the user reported:** the receptacles were "modelled as plain boxes; the real receptacles have an L-shaped key and a latch at each end".
- **What catches it now:**
  - housingProfile.features lists the L key and both latches.
  - The conformance gate wants a node for every modelled feature.
  - The reviewer's housing verdict lists every feature it sees. A pass is refused while a feature has no node.
- **The fix:**
  - model the key and the latches in model.mjs;
  - declare them as landmarks (key, latch:left, latch:right) in a new standard version, so that the observer marks them and the landmark gate checks them.

## When to stop and ask the user
Only these stop the job:
- an integrity error: part_next says to stop and investigate, as for a damaged ledger, a left-behind evidence-ledger lock or a rebuild that does not reproduce the outputs;
- the revision budget is spent; budget_extend needs the user's reason;
- no exact part can be identified from the name.

Missing evidence is not one of them. A dimension with no source that the photos cannot give is recorded unknown, never invented; a part with no manual or photo of some view gets the tiers that evidence allows. Do not ask about what the procedure decides. The reviewer's verdicts decide a release, and the user inspects the result afterwards.
