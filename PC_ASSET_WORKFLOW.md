# PC-part reconstruction workflow
Given a part's full name, Claude Code or Codex runs the nine steps of the [skill](skills/pc-part-reconstruction/SKILL.md):
1. request;
2. resources;
3. facts and inventory;
4. observe;
5. register and place;
6. model;
7. build;
8. review;
9. release.

part_next derives the step from the job's files and gates, and names the role that acts and the tools to run. There are three roles. The author is the controlling agent. The observer, who marks the photos blind, and the reviewer, who judges the build, are separate subagents briefed by role_brief, and the tools refuse either one when it shares an id or a session with the author.

The step details, the worked mistakes and when to stop are in [procedure.md](skills/pc-part-reconstruction/references/procedure.md). The tools are in [agent-loop.md](skills/pc-part-reconstruction/references/agent-loop.md), and the job layout and the gates in [workflow.md](skills/pc-part-reconstruction/references/workflow.md). Setup, the checks and the push rules are in [AGENTS.md](AGENTS.md).

Claude or Codex does the research, the modelling and the judging. The scripts enforce:
- the evidence's integrity;
- the contract's consistency;
- annotation coverage;
- review freshness;
- the release conditions.

They do not authenticate reviewers or simulate collisions.

## Appearance and socket accuracy
The target is a source-like part: printed PCB details, component density, material finishes and real connector profiles. Appearance and mating geometry are separate render groups, and the appearance is preserved during a socket repair. A header with the right count still fails if its housing, contacts or key are the wrong shape. Appearance and socket geometry are both required; an overview screenshot or a valid GLB cannot replace an isolated socket inspection. See [the representation and review contract](skills/pc-part-reconstruction/references/appearance-and-interfaces.md).

## What a pass means
Keep four questions separate:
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
Use a separate job for each exact part and revision. Reuse a connector's interface as a released library standard, identified by its supplier part or drawing revision. Write each board's housing as a job model that implements it. A cable has two independently described ends.

Knowledge facts keep their sources and their conditions, such as the DDR generation, support limits and lane sharing. Pair assessment treats the mechanical, electrical, firmware and clearance questions independently. Assembly animation also needs verified mating transforms, retention actions and swept clearance; see [assembly rules](skills/pc-part-reconstruction/references/assembly.md).

## View a model
Run `node viewer/serve.mjs 5181`, then open `http://127.0.0.1:5181/viewer/?job=<repository-relative job path>`. Add `&interface=<id>` to open on one interface. The server:
- listens on 127.0.0.1 only;
- answers GET and HEAD only;
- serves repository files read-only;
- serves from node_modules/ only node_modules/three/, for the page's import map.

For a synthetic example, first run `node skills/pc-part-reconstruction/scripts/demo-library-job.mjs`. It writes the released job `demo/motherboard/synthetic-board`. It works through the agent tools, against a temporary library in tmp/: it renders, reviews and releases synthetic standards, then builds a job from job models that implement them. The temporary library is removed when the script exits. Both `demo/` and `tmp/` are git-ignored.

## Checks
After changing the tools, the library, the kernel or the generators, run the nine check scripts listed in [AGENTS.md](AGENTS.md). The current coverage is:

| Check | Cases |
| --- | --- |
| tool/persistence | 101 |
| coordinator | 29 |
| connector/evidence | 24 |
| hook | 50 |
| library source/standard/job model | 32 |
| geometry | 21 |
| tier | 19 |
| build | 70 |
| viewer | 11 |

The synthetic fixtures test software decisions; they do not certify real hardware.
