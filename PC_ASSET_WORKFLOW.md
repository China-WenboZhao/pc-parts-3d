# PC-part reconstruction workflow
Given a part's full name, Claude Code or Codex drives the [skill](skills/pc-part-reconstruction/SKILL.md)'s tools: part_status names the job's phase (init, sources, spec, blind, placement, build, review, done) and what to do next. The author is the controlling agent. The reviewer, a separate subagent briefed by [agents/reviewer.md](skills/pc-part-reconstruction/agents/reviewer.md), marks the photos blind and then judges the build.

Where to read on:
- [SKILL.md](skills/pc-part-reconstruction/SKILL.md): the tools, the loop, the labels and the hard rules.
- [format.md](skills/pc-part-reconstruction/references/format.md): the job's and the library's files and the checks; [standards.md](skills/pc-part-reconstruction/references/standards.md): standards and job models; [contract.md](skills/pc-part-reconstruction/references/contract.md): what the contract claims, mating and assembly.
- [AGENTS.md](AGENTS.md): setup, the six checks, the hook and the push rules.

Claude or Codex does the research, the modelling and the judging. The scripts check the sources' bytes, each model against its standard, the placements and landmarks against the photo marks, the file format and the freshness of the verdicts. They do not authenticate reviewers or simulate collisions.

## What a result means
Every interface carries a position label and a shape label: measured, drawn, estimated or unknown. Missing evidence lowers them and is listed in output/report.json; only a failed check or a failing verdict keeps a job from done. Keep four questions separate:
- Is the file valid?
- Is the modelled interface accurate?
- Is its source evidence sufficient?
- Does it fit a particular counterpart?

Some examples:
- A documented four-pin male CHA_FAN header is a source fact.
- A model with four identified contacts still needs its housing, pin 1 and keying reviewed.
- A generic connector drawing stays nominal until the installed supplier part is identified.
- Equal pin counts do not make EPS CPU power and PCIe GPU power interchangeable.

## Reuse and later assembly
Use a separate job for each exact part and revision. Reuse a connector's interface as a library standard, identified by its supplier part or drawing revision, and draw each board's housing as a job model that implements it; a part that differs only in a param of the standard, such as a 2 x 7 header beside a 2 x 5 one, reuses the model with params on its instance. A cable has two independently described ends. Knowledge facts keep their sources and conditions, such as the DDR generation, support limits and lane sharing. Pair assessment treats the mechanical, electrical, firmware and clearance questions independently; assembly also needs verified mating transforms, retention actions and swept clearance ([contract.md](skills/pc-part-reconstruction/references/contract.md)).

## View a model
Run `node viewer/serve.mjs 5181`, then open `http://127.0.0.1:5181/viewer/?job=<repository-relative job path>`. Add `&interface=<id>` to open on one interface. The server:
- listens on 127.0.0.1 only;
- answers GET and HEAD only;
- serves repository files read-only;
- serves from node_modules/ only node_modules/three/, for the page's import map.

The synthetic fixtures of the checks test software decisions; they do not certify real hardware.
