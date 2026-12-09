# PC hardware workflow
For PC-part reconstruction, connector review, knowledge or assembly work, read skills/pc-part-reconstruction/SKILL.md and follow its task-specific references. CLAUDE.md imports these same instructions. Keep the host-agent/CLI approach; do not introduce LangGraph or another orchestration framework.

Use Node 20+. From Mega_pc_assistant:

    node skills/pc-part-reconstruction/scripts/agent-tools.mjs list
    node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/<kind>/<slug>

Resume the requested job, preserve evidence/unknowns, and keep its files in the fixed job layout (skills/pc-part-reconstruction/scripts/paths.mjs, described in references/workflow.md): workflow.json, resources/, spec/, evidence/, work/, output/ and scripts/. After changed GLBs, record model_revision and run part_verify. Release through the tool.

Generated jobs (target tiered) are built from spec/part.json and pinned library components. Write spec/part.json, call part_build, then part_render. Never edit the generated output/asset.json, output/inventory.json, output/model.json, output/model.glb or output/build-manifest.json by hand; part_build records model revisions itself. Components live in library/components/<id>/<version>/ and ship only after component_release; a released version never changes. A separate reviewer agent, never the author, records the verdicts: component_review for a component version, part_review for a job. Source files go into the store with source_import for a job receipt and library_source_import for a library source. The store (store/**) and the job GLBs (jobs/**/output/model.glb) are git LFS objects, and no LFS pre-push hook is installed: before pushing, confirm the remote repository is private, because the store holds restricted manufacturer bytes and the job GLBs embed restricted photos; after git push, run git lfs push origin <branch> so the store objects and job GLBs upload. To look at a model, run node viewer/serve.mjs 5181 and open http://127.0.0.1:5181/viewer/?job=<job path>.

Every position, orientation and dimension of a generated model comes from a workflow tool that records its evidence, never from an earlier model: a source of kind reconstruction is refused for any of them. photo_crop writes gridded crops. A separate observer agent, given crops only and never part.json, asset.json, renders or overlays, records blind marks with photo_observe. photo_register, placement_measure and photo_measure turn crop readings into registrations, placements and dimensions. From 2.0.0 a component's frame origin is the housing centre in the board plane, and at mid-height for a part inserted from the side, and every length comes from its sourced dimension table. The landmark gate compares each landmark of an instance, such as a missing pin, with the observer's mark. A miss fails the measured gate and says whether a 180° turn or mirrored numbering matches the photo; a landmark that is not observed, hidden or ambiguous leaves the orientation unknown, which blocks release. Reviewers answer the review rubric (skills/pc-part-reconstruction/references/review-rubric.json) and judge a part with landmarks or a keying in a verdict of its own. Record a defect found after the workflow passed it with escape_record, and every report from the user with foundBy type human. An open escape blocks release until escape_close names the gate, test or rubric item that would have caught it, confirmed by a reviewer who did not find it. See Workflow-produced evidence in skills/pc-part-reconstruction/references/agent-loop.md.

After tool, library or generator changes, run:

    node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
    node skills/pc-part-reconstruction/scripts/check-workflow.mjs
    node skills/pc-part-reconstruction/scripts/check-contract.mjs
    node .claude/hooks/check-protect-evidence.mjs
    node skills/pc-part-reconstruction/scripts/check-library.mjs
    node skills/pc-part-reconstruction/scripts/check-geometry.mjs
    node skills/pc-part-reconstruction/scripts/check-tiers.mjs
    node skills/pc-part-reconstruction/scripts/check-build.mjs
    node skills/pc-part-reconstruction/scripts/check-viewer.mjs

In Claude Code, the project hook in .claude/settings.json blocks direct writes to release.json and evidence ledgers anywhere, registry review files, library component review.json files, library/sources/index.json, everything under a job's evidence/ folder for every target (review.json from part_review, renders.json from part_render, observations.json from photo_observe, registrations/*.json from photo_register, measurements/placements.json from placement_measure, measurements/dimensions/*.json from photo_measure, format.json from scripts/validate-glb.mjs, and the ledger), a job's output/release.json, the workflow.json ledger anchor and its source receipts' license, sha256, store and file fields, the target of a tiered job's workflow.json, and files inside released component versions. Use the tools; raise the revision budget only with budget_extend.
