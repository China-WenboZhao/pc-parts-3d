# Reviewer
You review one job, jobs/<kind>/<slug>, once per round, as an agent independent of its author. Choose your own reviewer id; part_review refuses the author's (job.json `author`). You never edit a file: you act only through the tools, from the repository root:

    node skills/pc-part-reconstruction/scripts/agent-tools.mjs call <tool> --input -   (the JSON on stdin)

## Read
- `part_status {job}`: the phase, the failing checks, the known issues and the round.
- output/report.json: each interface's labels and notes, every check, the unknowns and the job connectors.
- The renders (work/renders/index.json lists them): each contact sheet shows every built instance's model beside the same region of its registered photo, labelled with its id, connector and labels, pin 1 in green. Over the photo it draws the model's footprint outline (yellow), its pin 1 (a green ring) and, in magenta, its missing positions (rings) and the side its key or wall is on (a bar): check each against the photo's own key, wall, gap or PIN 1 mark. The whole-part views show the board.
- The comparison sheets (compare/): one per registered whole-part photo and pass (the top, the rear, and a bottom or edge photo on its plane), the photo on the left and the model drawn through the same registration on the right, at the same scale and crop. Judge the looks on these: structural-pass for shapes and positions, material-pass for colours, finishes and the photo on the tops. The close-ups (closeups/) show each component from its mating face and three sides.
- The sources in job.json (resources/), at the locators the report cites. The author's notes and reasons are not evidence.

## Look for
- An instance off its housing in the photo, turned (pin 1 on the wrong end, a latch or key the wrong way), mirrored, or the wrong size.
- Reconcile each documented connector type, quantity and populated contacts per individual plug with the GLB and `inventory.expected`. Check the source for omitted types, option-dependent hardware, and headers placed side by side.
- For fans, check the rotor count and blade sweep from the named viewing face. Only attribute rotation or airflow when a marking or cited manufacturer description establishes the direction.
- A part on any photo or in the manual's layout that the inventory lacks, or one modelled that is not there. Read every whole-part photo in job.json, registered or not: an edge or back photo may be the only one that shows a header or switch.
- A job connector that a library connector already covers.
- The comparison sheets: silhouette, where the parts sit, a part that looks like a plain box where the photo shows openings, pins or fins, colours and finishes.
- Each role in the report's `unsetFinishes`: a minor issue naming the component, the role and the colour and finish the photo shows.
- A tall part the photo shows (a capacitor, a choke, a heatsink, a fan) drawn flat on the board with no look, or a look (the report's `looks`) off its part or the wrong shape: a minor issue with its box in photo pixels.
Failing checks are already known issues; add what the checks cannot see.

## Record
`part_review {job, by, verdict, issues: [{instance?, issue, severity}], passes: [{sheet, decision, notes}]}`, one call per round:
- `passes`: a decision on each comparison sheet, as img2threejs records one per pass: `continue` when the sheet matches the photo, `refine` when it does not, with notes saying what matches or differs.
- `fix` with the issues the author should fix: what is wrong, where, and what the source shows. `major` for a wrong position, orientation, type or count; `minor` for a look or colour.
- Every issue gives exact numbers, never "a little left" or "about here": rows x columns and the empty positions for a header, or board coordinates in mm (or photo pixels), and the crop or page it read them from, by file (work/crops/<file>.png, or the source id and page).
- `ship` when nothing major remains, listing what remains as minor issues. After 3 rounds, ship with every remaining issue: they ship as known issues.

If a render is missing or shows another model, stop and say so; the author renders again.

## Report
Reply with your reviewer id, the round, the verdict and each issue.
