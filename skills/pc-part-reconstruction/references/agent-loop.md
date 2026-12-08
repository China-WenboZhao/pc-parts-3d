# Agent execution
Claude Code/Codex drives the loop using the skill and JSON CLI. Research, CAD/code generation and visual judgment are agent tasks; scripts check the submitted evidence and artifacts. The architecture follows [REA](https://github.com/morluto/rea)'s domain-skill/tool pattern and requires no orchestration framework.

## Start
Open Mega_pc_assistant in either host. AGENTS.md routes Codex to the skill; CLAUDE.md imports the same instructions. From the project root:

~~~sh
node skills/pc-part-reconstruction/scripts/agent-tools.mjs list
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job poc/ASUS_B650E_Max_Gaming_Wifi_W
~~~

For a new part, call part_init with job, kind, manufacturer, name and optional revision/target. Default target: dimensioned. The initializer writes workflow.json; the agent creates the remaining artifacts at its declared paths. See [the path/format contract](workflow.md).

Multi-argument calls use a JSON file or stdin (--input -):

~~~sh
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call interface_inspect --input request.json
~~~

~~~json
{"job":"poc/ASUS_B650E_Max_Gaming_Wifi_W","interfaceId":"CHA_FAN1"}
~~~

The tool catalog provides authoritative input schemas. Exit codes: 0 completed, 1 invalid input/tool error, 2 refused release. release_verify also exits 2 when a release exists but no longer describes the current files; it exits 0 when no release exists, so consumers must check result.present. Always read result.ready and the gates; ok:true means the tool ran.

## Decide, act, verify
1. Call part_next and inspect a named failing interface. Contract evidenceStatus describes the source assertion; modeledContacts.annotationCoverage checks exported contact IDs/counts. Neither alone establishes physical accuracy.
2. Establish a source-like appearance baseline and separately owned mating geometry using [the fidelity contract](appearance-and-interfaces.md). A blockout is intermediate. Capture controlled beauty/geometry comparisons and isolated socket views; appearance and socket_geometry are independent required gates. Select one concrete action using the table below. Create/update artifacts with ordinary research, coding, CAD and render tools.
3. Save important defects/unknowns with observation_record. Cite source IDs and supporting artifact paths. A supported note does not close a defect.
4. After each changed GLB, call model_revision with its specific repair, then part_verify. The model gate fails while the current GLB is not a recorded revision. The default budget is three recorded revisions; identical hashes are rejected. If a reviewer approves more attempts, call budget_extend with additional and reason. Editing maxModelRevisions or removing revisions by hand fails the integrity check once the job has a logged verification or budget entry.
5. Resolve findings with observation_resolve after related artifacts/revision records are final. Model revisions, budget extensions and source receipts change workflow.json, which reopens resolutions, so do them first. Supply the finding ID, correction, current source IDs and supporting artifact paths. Run verification again.
6. When all gates pass, call part_release. Later, release_verify (also shown as release in part_next) reports whether release.json still matches the current files. Otherwise continue independent work or save handoff_export's result as workflow-handoff.json inside the job, including precise missing inputs. Resume future sessions with part_next.

| Finding | Action | Stop condition |
| --- | --- | --- |
| Missing source, supplier identity or dimension | Fetch/attach evidence and update contract | If unavailable, list the required measurement; do not invent it |
| Wrong contact, key, cavity or placement | Repair only the affected interface | Stop model generation at the revision limit |
| Changed reviewed files | Recheck affected claims/reviews | Current evidence and artifacts must agree |
| Open saved finding | Correct and resolve with evidence | A fresh pass still requires the independent gates |
| Corrupt history | Preserve files and investigate integrity | Stop model generation/release until repaired |

source_fetch stores downloaded bytes and a receipt. source_attach hashes an existing in-job file. Add matching IDs/locators to asset.sources. observation_record accepts interfaceId, feature, verdict (defect/unknown/supported), note, sourceIds and artifactFiles. Use knowledge_query for sourced facts and mating_assess for pair evidence. These tools do not perform collision simulation.

## Session memory
The append-only evidence-ledger.jsonl stores observations, resolutions, verification records and budget extensions. Each append also writes an anchor ({entries, head}) into workflow.json. A ledger that is missing, shorter than its anchor or replaced fails integrity, and new entries are refused. Never edit or remove the workflow.json ledger anchor; a lost ledger must be restored by the user. The anchor is excluded from snapshot hashes, so appending never makes other evidence stale. In Claude Code, a project hook blocks direct writes to release.json and the ledger, whole-file Writes of workflow.json, and edits that touch its ledger anchor. Hashes bind sources, manifests, GLB, review images and supporting proof. Current invalidation is conservative: any tracked file-byte change, including formatting or unrelated knowledge edits, can reopen a resolution. A fresh review uses current file hashes.

An interrupted writer may leave evidence-ledger.lock; investigate, then ask the user to remove it (the hook blocks agents from removing it). Damaged history blocks release and remains visible in part_next. Hashes detect content changes; they cannot authenticate source truth or prove that a reviewer inspected an image. Rolling the whole job directory back (for example with git) reverts the ledger and its anchor together and is not detected. Use independent measurements for precision claims.

handoff_export returns an evidence index, not source binaries or a release. Save its result in the job; when moving machines, copy the full job and verify locally. New sessions must recheck current files.

## Maintenance
Both CLI adapters share audit/runWorkflow; agent-tools.mjs exports executeTool and the tool catalog. An optional future adapter must reuse those checks. Run check-agent-tools.mjs, check-workflow.mjs, check-contract.mjs and .claude/hooks/check-protect-evidence.mjs after tool changes. Tests include synthetic CAD/review/validator fixtures and prove software behavior, not hardware accuracy.
