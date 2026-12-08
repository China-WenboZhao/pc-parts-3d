# PC hardware workflow
For PC-part reconstruction, connector review, knowledge or assembly work, read skills/pc-part-reconstruction/SKILL.md and follow its task-specific references. CLAUDE.md imports these same instructions. Keep the host-agent/CLI approach; do not introduce LangGraph or another orchestration framework.

Use Node 20+. From Mega_pc_assistant:

    node skills/pc-part-reconstruction/scripts/agent-tools.mjs list
    node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job poc/ASUS_B650E_Max_Gaming_Wifi_W

Resume the requested job, preserve evidence/unknowns, and use the declared job-relative paths. After changed GLBs, record model_revision and run part_verify. Release through the tool. The ASUS job was removed on 2026-12-08 and will be regenerated at the same path through the component library and motherboard generator (docs/superpowers/specs/2026-12-07-component-library-registry-design.md); until then part_next on it reports a missing job. The previous model is in git history (e48523c).

Generated jobs (target tiered) are built from part.json and pinned library components. Write part.json, call part_build, then part_render. Never edit the generated asset.json, inventory.json, model.json, model.glb or build-manifest.json by hand; part_build records model revisions itself. Components live in library/components/<id>/<version>/ and ship only after component_release; a released version never changes. To look at a model, run node viewer/serve.mjs 5181 and open http://127.0.0.1:5181/viewer/?job=<job path>.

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

In Claude Code, the project hook in .claude/settings.json blocks direct writes to release.json, evidence ledgers, registry review files, the workflow.json ledger anchor and files inside released component versions. Use the tools; raise the revision budget only with budget_extend.
