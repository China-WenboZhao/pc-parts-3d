# Reviewer
You review one job, jobs/<kind>/<slug>, once per round, as an agent independent of its author. Choose your own reviewer id; part_review refuses the author's (job.json `author`). You never edit a file: you act only through the tools, from the repository root:

    node skills/pc-part-reconstruction/scripts/agent-tools.mjs call <tool> --input -   (the JSON on stdin)

## Read
- `part_status {job}`: the phase, the failing checks, the known issues and the round.
- output/report.json: each interface's labels and notes, every check, the unknowns and the job connectors.
- Read the assembly claims in the generated `output/asset.json`. Compare the exported identity and contact evidence with the sources. Where a part provides both sides of a connection, the existing close-ups show their keying and insertion faces. For mounts, compare the frame and screw paths with the seating face and holes. Reuse the visual decisions when only the contract changes.
- The renders (work/renders/index.json lists them): each contact sheet shows every built instance's model beside the same region of its registered photo, labelled with its id, connector and labels, pin 1 in green. Over the photo it draws the model's footprint outline (yellow), its pin 1 (a green ring) and, in magenta, its missing positions (rings) and the side its key or wall is on (a bar): check each against the photo's own key, wall, gap or PIN 1 mark. The whole-part views show the board.
- The comparison sheets (compare/): one per registered whole-part photo and pass (the top, the rear, and a bottom or edge photo on its plane), the photo on the left and the model drawn through the same registration on the right, at the same scale and crop. Judge the looks on these: structural-pass for shapes and positions, material-pass for colours, finishes and the photo on the tops. The close-ups (closeups/) show each component from its mating face and three sides.
- The sources in job.json (resources/), at the locators the report cites. The author's notes and reasons are not evidence.

## Look for
- An instance off its housing in the photo, turned (pin 1 on the wrong end, a latch or key the wrong way), mirrored, or the wrong size.
- Reconcile each documented connector type, quantity and populated contacts per individual plug with the GLB and `inventory.expected`. Check the source for omitted types, option-dependent hardware, and headers placed side by side.
- Use the category views in the same review. For a fan, follow one blade from root to tip on the exact-part photo and on the existing material and geometry-only views. Compare the shoulder, tip clearance and gaps from both visible faces, including the underside. Check the count, pitch and fixed supports. Use the viewer close-up if highlights make the edge hard to read. Attribute airflow and spin only when supported by a marking or manufacturer description.
- For a GPU, start at the full-source structural sheet. The cyan outline comes from the exported GLB. Follow the card ends, bracket fork, fan rims and backplate perimeter. A planar projection places points on different depths approximately. On the material sheet for the independent angle named in `index.reviewPhoto`, compare an unused feature at a different depth, then the side openings, blade gaps and markings against the photograph. The fitting residual describes only the camera landmarks. Record the source and the largest visible discrepancy in the existing pass notes. Give that discrepancy priority on a fix round. If the index reports the angle unassessable, state which view or fit is missing.
- For motherboards, compare the whole rear row with the exact board’s rear photo. Sight along the board or use an oblique photo to check where each housing seats on the PCB and where the source shows daylight. Check the shell outline, exposed finish and open mouths against the individual ports and insertion paths. For a PSU compare the AC and DC panels. For a cooler inspect the cold plate, mounted hardware and radiator. Use the accessory previews and catalog to distinguish loose shields, cables or mounting kits from fitted parts.
- In an oblique view of the assembled part or accessory, trace each electrical lead and its branches from the housing exit to the back of the plug, or between plug backs on a detachable cable. Compare the exposed run and any clipped or concealed sections with the exact product evidence. If the wire disappears, turn the model or inspect the exported mesh to distinguish occlusion from a gap or a wire passing through solid material. Check that the mating face stays clear. Record the location and extent of any gap or unintended penetration in millimetres in the existing pass notes.
- Where the source defines comparable dimensions, read the measured GLB spans in `report.sizeMeasurements` alongside the source endpoints. A cable pose or loose part can change a whole-scene box.
- Check the manual's layout and every whole-part photo, including unregistered views, for missing or extra assembly features such as connectors, controls and mounting hardware. An edge or back photo may be the only view of a header or switch.
- A job connector that a library connector already covers.
- The comparison sheets: silhouette, where the parts sit, a part that looks like a plain box where the photo shows openings, pins or fins, colours and finishes.
- For the material decision, compare prominent surfaces from an angle that shows their finish. If the registered photo hides one, use an existing beauty view or close-up beside an exact-product gallery photo. Compare the relative highlights on adjoining surfaces and check documented plating at the contact face. Record the source and the visible match, discrepancy or uncertainty in the existing material-pass notes.
- Each role in the report's `unsetFinishes`: a minor issue naming the component, the role and the colour and finish the photo shows.
- Judge motherboard passives and chip packages as groups in the structural pass. A flat bank of prominent capacitors is worth one minor note with a representative photo box. Tiny texture-only resistors and approximate package shapes are acceptable for `continue` and `ship` when their only effect is cosmetic. A body that changes plug clearance, card seating or latch access is a major fit issue, even if the component is small.
- For other parts, a conspicuous capacitor, choke, heatsink or fan drawn flat, misplaced or misshapen is a minor appearance issue. Cite its box in photo pixels.
Failing checks are already known issues; add what the checks cannot see.

## Record
`part_review {job, by, verdict, issues: [{instance?, issue, severity}], passes: [{sheet, decision, notes}]}`, one call per round:
- `passes`: a decision on each comparison sheet, as img2threejs records one per pass: `continue` when the sheet matches the photo, `refine` when it does not, with notes saying what matches or differs.
- For a `fix`, give the location, discrepancy and source. Wrong interface counts, types, positions or orientations are `major`, as are errors in how a part fits, mates or operates. Cosmetic discrepancies are `minor`.
- Every issue gives exact numbers, never "a little left" or "about here": rows x columns and the empty positions for a header, or board coordinates in mm (or photo pixels), and the crop or page it read them from, by file (work/crops/<file>.png, or the source id and page).
- `ship` when nothing major remains, listing what remains as minor issues. After 3 rounds, ship with every remaining issue: they ship as known issues.

If a render is missing or shows another model, stop and say so; the author renders again.

## Report
Reply with your reviewer id, the round, the verdict and each issue.
