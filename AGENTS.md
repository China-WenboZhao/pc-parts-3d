# PC hardware workflow
For PC-part reconstruction, connector review, knowledge or assembly work, read skills/pc-part-reconstruction/SKILL.md and follow its task-specific references. CLAUDE.md imports these same instructions. Keep the host-agent/CLI approach; do not introduce LangGraph or another orchestration framework.

Use Node 20+. From Mega_pc_assistant:

    node skills/pc-part-reconstruction/scripts/agent-tools.mjs list
    node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/motherboard/asus-b650e-max-gaming-wifi-w

Resume the requested job, preserve evidence/unknowns, and use the declared job-relative paths. After changed GLBs, record model_revision and run part_verify. Release through the tool. The ASUS job is generated through the component library and the motherboard generator (docs/superpowers/specs/2026-12-07-component-library-registry-design.md). Its earlier hand-built model is in git history (e48523c), and the job's scripts/check-regression.mjs compares the two.

Generated jobs (target tiered) are built from part.json and pinned library components. Write part.json, call part_build, then part_render. Never edit the generated asset.json, inventory.json, model.json, model.glb or build-manifest.json by hand; part_build records model revisions itself. Components live in library/components/<id>/<version>/ and ship only after component_release; a released version never changes. A separate reviewer agent, never the author, records the verdicts: component_review for a component version, part_review for a job. Source files go into the store with source_import for a job receipt and library_source_import for a library source. The store (store/**) and the job GLBs (jobs/**/model.glb) are git LFS objects, and no LFS pre-push hook is installed: before pushing, confirm the remote repository is private, because the store holds restricted manufacturer bytes and the job GLBs embed restricted photos; after git push, run git lfs push origin <branch> so the store objects and job GLBs upload. To look at a model, run node viewer/serve.mjs 5181 and open http://127.0.0.1:5181/viewer/?job=<job path>.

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

In Claude Code, the project hook in .claude/settings.json blocks direct writes to release.json, evidence ledgers, registry review files, library component review.json files, library/sources/index.json, a tiered job's review.json (part_review) and review/renders.json (part_render), the workflow.json ledger anchor and its source receipts' license, sha256, store and file fields, the target and files of a tiered job's workflow.json, and files inside released component versions. Use the tools; raise the revision budget only with budget_extend.
