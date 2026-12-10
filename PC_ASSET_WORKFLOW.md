# PC-part reconstruction workflow
A repeatable workflow for Claude Code or Codex: collect evidence, describe interfaces, generate an annotated model, check it, then repair or request missing measurements.

## Appearance and socket accuracy
The target is a source-like motherboard, including printed PCB details, component density, material finishes and real connector profiles. Use separate appearance and mating-geometry render groups plus assembly/knowledge data. Preserve appearance during socket repair. A count-correct header still fails if its housing/contact/key shape is wrong. See [the representation and review contract](skills/pc-part-reconstruction/references/appearance-and-interfaces.md). Both appearance and socket_geometry are required gates; overview screenshots and GLB validity cannot substitute for isolated socket inspection.

## The loop
1. Identify the exact manufacturer/model/variant/revision and requested accuracy.
2. Save the manual, clear reference views, drawings/CAD and measurements with source receipts.
3. Inventory every mating interface and mount. Record contact gender, populated pins, absent positions, pin functions, keying, datums and tolerances.
4. Generate the model and source-backed knowledge; for a generated job, write spec/part.json and run part_build. Preserve individual interface/contact IDs. Accept the source-like beauty baseline before targeted connector replacement; recheck appearance after each repair.
5. Inspect socket renders and run coded gates.
6. Route failures: missing evidence → research; geometry defect → targeted repair; changed reviewed files → recheck. Record each GLB revision; default budget: three.
7. Release only when required gates pass. Otherwise save provisional artifacts, open findings and a precise measurement queue.

Claude/Codex does research, geometry generation and visual review. Scripts enforce evidence integrity, contract consistency, annotation coverage, review freshness and release conditions. They do not authenticate reviewers or perform full collision simulation.

## Evidence from the workflow
A generated model takes every position and dimension from a tool that records its evidence: gridded photo crops, blind marks by a separate observer agent, photo registrations checked against the observer's marks, measured placements, library standards whose dimension tables cite their drawings, and job models whose look dimensions cite photo measurements. Every job model is checked against its released standard before release. An earlier model is never a source. The landmark gate checks the orientation of each keyed part against the observer's marks, and reviewers answer the review rubric. A defect found later, by the user or by an agent, is recorded as an escape. It blocks release until it is closed with the gate, test or rubric item that would have caught it. See [workflow-produced evidence](skills/pc-part-reconstruction/references/agent-loop.md#workflow-produced-evidence).

## Start or resume
Open this project in either coding agent. [AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md) route both hosts to the common [skill](skills/pc-part-reconstruction/SKILL.md).

From Mega_pc_assistant, run `npm ci` once first. It installs three.js 0.180.0, exactly as package-lock.json pins it, from the public registry that the repository's .npmrc names:
~~~sh
npm ci
node skills/pc-part-reconstruction/scripts/agent-tools.mjs list
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/<kind>/<slug>
~~~

The tool catalog exposes input schemas. For detailed calls and stopping rules, read [agent execution](skills/pc-part-reconstruction/references/agent-loop.md).

## View a model
Run `node viewer/serve.mjs 5181`, then open `http://127.0.0.1:5181/viewer/?job=<repository-relative job path>`, adding `&interface=<id>` to open on one interface. The server listens on 127.0.0.1 only, answers GET and HEAD only, and serves repository files read-only; from node_modules/ it serves only node_modules/three/, for the page's import map.
For a synthetic example, first run `node skills/pc-part-reconstruction/scripts/demo-library-job.mjs`. It renders, reviews and releases synthetic standards and builds a job from job models that implement them, all through the agent tools, against a temporary library in tmp/, removed when it exits, and writes the released job `demo/motherboard/synthetic-board`. `demo/` and `tmp/` are git-ignored.

## Where files go
Each part has one job directory, jobs/<kind>/<slug>, with a fixed layout that skills/pc-part-reconstruction/scripts/paths.mjs defines: workflow.json at the root, its source files in resources/<id>.<ext> (written only by source_fetch, source_attach and source_import, and named by the receipts in workflow.json; library sources sit likewise in library/sources/), agent-written part.json, knowledge.json and the job models in components/<name>/ in spec/, tool-written evidence in evidence/, regenerable renders, crops and reports in work/, deliverables in output/ and job checks in scripts/. Stored artifact/source/render paths and tool artifact-file arguments are job-relative. Job directories (job/otherJob) and CLI request files (--input) resolve from the host working directory or an absolute path. The evidence ledger lives in evidence/ and the latest verification report in work/; save the returned handoff as work/workflow-handoff.json. output/release.json is written only after successful verification. See the [folder map and artifact contract](skills/pc-part-reconstruction/references/workflow.md).

## What a pass means
Keep four questions separate: is the file valid, is the modeled interface accurate, is its source evidence sufficient, and does it fit a particular counterpart?

A documented four-pin male CHA_FAN header is a source fact. A model with four individually identified contacts passes annotation coverage; geometry, pin 1, keying and tolerances still need review. A generic connector drawing remains nominal until the installed supplier part is identified. Equal counts do not make EPS CPU power and PCIe GPU power interchangeable.

Saved defects and unknowns block release. Changing tracked file bytes makes previous resolutions stale; the current implementation conservatively includes formatting/knowledge edits. Missing evidence stays unknown.

## Reuse and later assembly
Use a separate job per exact part/revision. Reuse a connector's interface as a released library standard, identified by its supplier part or drawing revision, and write each board's housing as a job model that implements it. Cables have two independently described ends.

Knowledge facts retain sources and conditions such as DDR generation, support limits and lane sharing. Pair assessment treats mechanical, electrical, firmware and clearance independently. Assembly animation additionally requires verified mating transforms, retention actions and swept clearance; see [assembly rules](skills/pc-part-reconstruction/references/assembly.md).

## Checks
Run the nine check scripts listed in [AGENTS.md](AGENTS.md) after changing tools, the library, the kernel or generators. Current coverage includes 96 tool/persistence, 29 coordinator, 24 connector/evidence, 50 hook, 32 library source/standard/job model, 21 geometry, 19 tier, 70 build and 11 viewer cases. Synthetic fixtures test software decisions; they do not certify real hardware.
