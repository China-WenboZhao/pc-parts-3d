# Review rubric

`review-rubric.json` lists the questions a reviewer answers. Each item is `{id, target, feature, appliesWhen, question}`, with an optional `answer`:
- `id`: `R-<NAME>-<n>`, unique and permanent. An escape that a question would have caught names it as its prevention, so never renumber an item. Retire one by leaving it in place, and add new items with new IDs.
- `target` and `feature`: the verdict it belongs to.
  - `instance` with `type`, `position` or `orientation`: a `part_review` instance verdict.
  - `model` with `housing`: a `part_review` verdict on the housing of one job model.
  - `standard` with `dimension`, `contactLayout`, `contactCount`, `drawingSearch` or `polarization`: a `standard_review` judgment on a library standard; every `dimension:<name>` judgment answers the `dimension` items. An outline-only standard has `contactCount` (not for a mount) and `drawingSearch` judgments instead of `contactLayout`.
- `appliesWhen`:
  - `always`;
  - `keyed`: only for a part whose standard has landmarks or states a keying. For an instance this is the keying in its contract, `polarization.code`, or the landmarks of its standard. For a job model, it is its standard with its params. For a standard, it is any param combination.
  - `cited`: only when a dimension of the part cites a source at T2 or better, asked once for each such source. For a job model, these are the job receipts its look dimensions cite at T2, a manufacturer_drawing, manufacturer_cad or standard. role_brief lists them under Sources, with their kind, file and origin URL.
  - `contacts`: only for a standard that models its contacts, never an outline-only one.
- `answer`: `yes_no` when the answer must start with yes or no and say why; a no fails the verdict, so a pass is refused.
- `question`: what the reviewer compares and reports.

R-SOURCE-1, on the housing of a job model, is the `cited` item.

R-COUNT-1 and R-SEARCH-1 judge an outline-only standard, the recorded last resort when no public drawing gives the contacts. R-COUNT-1 asks whether the source outlineOnly.contactCount cites states that count. R-SEARCH-1 asks whether outlineOnly.drawingSearch shows a reasonable attempt and there is evidently no public drawing: the makers and part numbers tried, the URLs fetched, the queries run and why each failed. The reviewer opens the URLs and runs the queries where it can. Both are `yes_no` items read from the record, citing no renders. A no fails that judgment, so standard_release refuses the standard: the author searches again, and writes the standard from the drawing found, or records the search better. The author chooses a source's kind when recording it, and the kind sets the tier of the dimensions citing it, so the reviewer checks it: is a manufacturer_drawing a dimensioned drawing by the part's manufacturer, a manufacturer_cad the manufacturer's CAD model, a standard the published standard?

## How the tools enforce it

`part_review` and `standard_review` take `rubric: {<itemId>: <answer>}`, with every answer in words. A verdict is refused when:
- it leaves an applicable item unanswered: `'Answer rubric item <id>: <question>'`;
- it answers an item that is not in the rubric;
- it answers an item for another target or feature;
- an answer is empty;
- the answer to a `cited` item is not `{<sourceId>: "yes, ..." or "no, ..."}` with exactly one answer for each listed source, each starting with yes or no and saying what the source is;
- the answer to a `yes_no` item does not start with yes or no;
- it passes while a `cited` or `yes_no` answer says no.

A no to R-SOURCE-1 means the source is not what its kind says, so the dimensions citing it have no tier: record the housing as fail. That fail leaves every interface placing the model without socket.housingProfile, so they have no tier, and the tiers gate blocks release. The author then cites a source that is what its kind says, or measures the dimension with photo_measure (T1), and builds again.

An answer to a `keyed` item of the same feature, given for a symmetric part, is kept. The answers are stored with the verdict. `standard_release` and the review gates do not check them again.

## Briefs

role_brief {role: reviewer} puts the items of every pending verdict in the reviewer's brief. To print the items of one verdict yourself, run:

    node skills/pc-part-reconstruction/scripts/rubric.mjs instance orientation
    node skills/pc-part-reconstruction/scripts/rubric.mjs model housing
    node skills/pc-part-reconstruction/scripts/rubric.mjs standard dimension

## One part per verdict

An instance verdict whose interfaces include one with landmarks or a stated keying is refused. Judge each such interface in a verdict of its own; symmetric parts may still share one.
