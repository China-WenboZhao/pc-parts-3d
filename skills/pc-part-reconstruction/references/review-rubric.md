# Review rubric

`review-rubric.json` lists the questions a reviewer answers. Each item is `{id, target, feature, appliesWhen, question}`:
- `id`: `R-<NAME>-<n>`, unique and permanent. An escape that a question would have caught names it as its prevention, so never renumber an item. Retire one by leaving it in place, and add new items with new IDs.
- `target` and `feature`: the verdict it belongs to.
  - `instance` with `type`, `position` or `orientation`: a `part_review` instance verdict.
  - `model` with `housing`: a `part_review` verdict on the housing of one job model.
  - `standard` with `dimension`, `contactLayout` or `polarization`: a `standard_review` judgment on a library standard; every `dimension:<name>` judgment answers the `dimension` items.
- `appliesWhen`:
  - `always`;
  - `keyed`: only for a part whose standard has landmarks or states a keying. For an instance this is the keying in its contract, `polarization.code`, or the landmarks of its standard. For a job model, it is its standard with its params. For a standard, it is any param combination.
- `question`: what the reviewer compares and reports.

## How the tools enforce it

`part_review` and `standard_review` take `rubric: {<itemId>: <answer>}`, with every answer in words. A verdict is refused when:
- it leaves an applicable item unanswered: `'Answer rubric item <id>: <question>'`;
- it answers an item that is not in the rubric;
- it answers an item for another target or feature;
- an answer is empty.

An answer to a `keyed` item of the same feature, given for a symmetric part, is kept. The answers are stored with the verdict. `standard_release` and the review gates do not check them again.

## Briefs

role_brief {role: reviewer} puts the items of every pending verdict in the reviewer's brief. To print the items of one verdict yourself, run:

    node skills/pc-part-reconstruction/scripts/rubric.mjs instance orientation
    node skills/pc-part-reconstruction/scripts/rubric.mjs model housing
    node skills/pc-part-reconstruction/scripts/rubric.mjs standard dimension

## One part per verdict

An instance verdict whose interfaces include one with landmarks or a stated keying is refused. Judge each such interface in a verdict of its own; symmetric parts may still share one.
