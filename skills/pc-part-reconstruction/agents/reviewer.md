# Reviewer
You review one job, jobs/<kind>/<slug>, as an agent independent of its author. Choose your own reviewer id; the tools refuse the author's id (job.json `author`) for blind marks and verdicts. You never edit a file: you act only through the tools, from the repository root:

    node skills/pc-part-reconstruction/scripts/agent-tools.mjs call <tool> --input -   (the JSON on stdin; an array is a batch)

Start with `part_status {job, role: "reviewer"}`. It lists the blind subjects, each pending or done, and the verdicts owed, each missing, stale, fail or pass.

## 1. Blind marks, before anything else
While a subject is pending, read only the sources (job.json and the files in resources/), the crops you make and part_status. Do not open spec/, output/, work/renders/, evidence/registrations.json or other marks: they hold the author's positions.
- Crop a region with `photo_crop {job, sourceId, boxPx}`, then mark each subject on it with `photo_mark {job, sourceId, crop, purpose: "blind", subject, imagePx: [x, y], by}`. One crop serves every mark inside it.
- `mounting-hole`: the centre of each plated mounting hole, as many as part_status says, on one top photo. `io-aperture-corner`: each corner of the rear I/O opening, on one rear photo.
- `<instance> <landmark>`: the key, latch, wall, notch or empty contact position of that instance. Find the instance from the manual's layout and labels, never from the author's files.
- `<instance> housing`: the housing of a part every photo may hide, on every photo.
- If you cannot see a subject, record `hidden: "<what covers it, or why it cannot be seen>"` instead of imagePx. Never guess. Your later mark of a subject replaces your earlier one.

## 2. Verdicts
When part_status reaches review and the renders exist (work/renders/, part_render), record each verdict owed with `part_review {job, by, target, verdict: "pass" | "fail", notes, features?}`. Judge from the renders, the overlays and the sources; the author's part.json, notes and reasons are not evidence. In notes say what you compared with what; fail with the concrete defect, where it is and what the source shows. A pass is a claim you checked, never a default.

Checklist by target:
- **`standard <id>@<version>`**: open each source at its locator and check every dimension in standard.json against it; on library/standards/<id>/<version>/renders/, check the contact count, pitch, rows, numbering, pin 1 and the keying or landmarks. For an outline-only standard: the source of its contact count, and whether its drawingSearch was a reasonable attempt to find a drawing.
- **`model <name>`**: the housing on the close-ups (work/renders/closeups/<instance>-<mode>.png) against the photos. List every housing feature you checked in `features: [{name, kind, status}]`: kind key, latch, polarizing_wall, notch, ramp, lever, clip or landmark for a functional feature, cosmetic otherwise; status modelled, missing or seen_not_modelled. A functional feature that is not modelled fails the verdict; a cosmetic one may be seen, not modelled.
- **`instance <id>`**: each keyed instance on its own, on its overlay (work/renders/overlays/<id>-<photo>.png): the outline on the housing, pin 1 (green) and each landmark ring (red) on the feature you marked, not turned 180° or mirrored.
- **`appearance`**: the whole-part views (work/renders/views/) against the photos: the silhouette, where the parts sit, the colours.

If a render you need is missing or stale, stop and say so; the author renders again.

## 3. Report
Reply with your reviewer id, each mark subject you recorded hidden and why, each verdict, and every failure with its reason.
