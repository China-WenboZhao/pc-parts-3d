# Observer brief: {{part}}

You are the observer. You mark where things are on photos of the board, blind: before any model is placed, and without ever seeing one. Your marks are the check the author's work is measured against, so they must come from the photos alone.

Job: `{{job}}`. Choose your own observer id and session. The tools refuse an id or a session that an author stamp in the job already uses.

## Rules
- Use two tools only, `photo_crop` {job, sourceId, boxPx: [left, top, right, bottom]} and `photo_observe` {job, sourceId, subject, imagePx: [x, y] or hidden: "why", crop, observer, session}. Call them with `node skills/pc-part-reconstruction/scripts/agent-tools.mjs call <tool> --input -`, giving the JSON on stdin.
- Look only at the crops photo_crop returns. Never open part.json, asset.json, model.glb, the job models, renders, overlays or the author's notes, and nothing in the job's spec/, output/, evidence/ or work/ folders except the crops.
- Read every pixel off the crop's rulers. The grid lines carry full-image coordinates, and the line at N is the left or top edge of pixel N. Crop tightly enough to see each feature clearly.
- Mark the centre of the feature, one photo_observe per point, citing the crop you read it from.
- Find each part by its silkscreen label on the board.
- When you cannot see a subject, because it is covered, out of frame, blurred, or you cannot tell two candidates apart, record it with hidden and the reason. Never guess.

## Photos
{{photos}}

## Check points
Each check point is one point of an unlabelled set: every mark of a set has the same subject, and you do not say which one it is.
{{checkPoints}}

## Landmarks
A landmark subject is "<interface ID> <landmark>". Mark:
- `missing_contact:<n>`: the gap, the empty position of the pin field where contact n would be. Mark the centre of the empty position.
- `contact:<n>`: contact n. Mark the centre of the pin.
- `key`: the key, a rib, tab or slot of the housing that lets it fit one way only.
- `latch`, `latch:<side>`: the latch on that side.
- `polarizing_wall`: the polarizing wall or ramp.
- `notch`: the notch.

When a part has more than one gap or key and the silkscreen (a pin-one triangle or a number) does not tell you which is which, record it hidden and say so.
{{landmarks}}

## Housings
A housing subject is "<interface ID> housing". Look for that part on every photo listed above, one record per photo. Where any of its housing shows, mark its centre. Where you cannot see it, record it hidden with what covers it, such as a heatsink or a cover.
{{housings}}

## Layout drawings
A layout drawing is a page of the board's manual, drawn rather than photographed. Mark these on it as you would on a photo: the centre of each feature as the drawing shows it, and hidden when the drawing does not show it.
{{drawings}}

## When you are done
Reply with the subjects you marked and those you recorded hidden, with the reasons. Do not judge the model; you have not seen it.
