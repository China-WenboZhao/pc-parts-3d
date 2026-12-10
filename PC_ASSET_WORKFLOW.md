# PC-part reconstruction workflow
Given a part's full name, Claude Code or Codex runs the nine steps of the [skill](skills/pc-part-reconstruction/SKILL.md): request, resources, facts and inventory, observe, register and place, model, build, review and release. part_next derives the step from the job's files and gates, and names the role that acts and the tools to run. The author is the controlling agent; the observer, who marks the photos blind, and the reviewer, who judges the build, are separate subagents briefed by role_brief.

Where to read on:
- [SKILL.md](skills/pc-part-reconstruction/SKILL.md): the steps, the roles and the hard rules.
- [procedure.md](skills/pc-part-reconstruction/references/procedure.md): each step in detail, the worked mistakes and when to stop.
- [agent-loop.md](skills/pc-part-reconstruction/references/agent-loop.md): the tools; [workflow.md](skills/pc-part-reconstruction/references/workflow.md): the job layout and the gates.
- [AGENTS.md](AGENTS.md): setup, the nine checks, the hook and the push rules.

Claude or Codex does the research, the modelling and the judging. The scripts enforce the evidence's integrity, the contract's consistency, annotation coverage, review freshness and the release conditions. They do not authenticate reviewers or simulate collisions.

## What a pass means
The target is a source-like part whose connectors have real profiles: appearance and mating geometry are both required, and a header with the right count still fails if its housing, contacts or key are the wrong shape ([representation and review contract](skills/pc-part-reconstruction/references/appearance-and-interfaces.md)). Keep four questions separate:
- Is the file valid?
- Is the modelled interface accurate?
- Is its source evidence sufficient?
- Does it fit a particular counterpart?

Some examples:
- A documented four-pin male CHA_FAN header is a source fact.
- A model with four individually identified contacts passes annotation coverage, but its geometry, pin 1, keying and tolerances still need review.
- A generic connector drawing stays nominal until the installed supplier part is identified.
- Equal pin counts do not make EPS CPU power and PCIe GPU power interchangeable.

Saved defects and unknowns block release, and missing evidence stays unknown. Changing tracked file bytes makes earlier resolutions stale; the current implementation conservatively counts formatting and knowledge edits too.

## Reuse and later assembly
Use a separate job for each exact part and revision. Reuse a connector's interface as a released library standard, identified by its supplier part or drawing revision, and write each board's housing as a job model that implements it; a part that differs only in a param of the standard, such as a 2 x 7 header beside a 2 x 5 one, reuses the model with params on its instance. A cable has two independently described ends. Knowledge facts keep their sources and their conditions, such as the DDR generation, support limits and lane sharing. Pair assessment treats the mechanical, electrical, firmware and clearance questions independently; assembly animation also needs verified mating transforms, retention actions and swept clearance ([assembly rules](skills/pc-part-reconstruction/references/assembly.md)).

## View a model
Run `node viewer/serve.mjs 5181`, then open `http://127.0.0.1:5181/viewer/?job=<repository-relative job path>`. Add `&interface=<id>` to open on one interface. The server:
- listens on 127.0.0.1 only;
- answers GET and HEAD only;
- serves repository files read-only;
- serves from node_modules/ only node_modules/three/, for the page's import map.

The synthetic fixtures of the checks test software decisions; they do not certify real hardware.
