# PC hardware workflow
Given a PC part's full name, follow skills/pc-part-reconstruction/SKILL.md. It takes the job from the name to its release, and the tools decide each step. CLAUDE.md imports these instructions. Keep the host-agent/CLI approach; do not introduce LangGraph or another orchestration framework.

Use Node 20.6+. Run `npm ci` once, from the repository root: it installs three.js and the Khronos glTF Validator (gltf-validator, which part_build and the format gate run), exactly as package-lock.json pins them. Run every command from the repository root. To resume a job:

    node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_next --job jobs/<kind>/<slug>

After tool, library, shapes or generator changes, run the nine checks:

    node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
    node skills/pc-part-reconstruction/scripts/check-workflow.mjs
    node skills/pc-part-reconstruction/scripts/check-contract.mjs
    node .claude/hooks/check-protect-evidence.mjs
    node skills/pc-part-reconstruction/scripts/check-library.mjs
    node skills/pc-part-reconstruction/scripts/check-geometry.mjs
    node skills/pc-part-reconstruction/scripts/check-tiers.mjs
    node skills/pc-part-reconstruction/scripts/check-build.mjs
    node skills/pc-part-reconstruction/scripts/check-viewer.mjs

In Claude Code, the project hook in .claude/settings.json blocks direct writes to the files the tools write. It covers:
- in a job: everything under resources/ and evidence/, the release record evidence/release.json among it; and, in workflow.json, a whole-file Write, the ledger anchor, the source receipts' license, sha256 and file fields, and a tiered job's target;
- in the library: a standard version's evidence/, every file of a released version, and library/sources/;
- anywhere: a file named release.json, evidence-ledger.jsonl or evidence-ledger.lock.

Each refusal names the tool that writes the file; use that tool. The hook fails closed. Raise the revision budget only with budget_extend.

Push only when the user asks.
1. Before pushing, confirm that the remote repository is private. jobs/**/resources/ and library/sources/ hold restricted manufacturer bytes.
2. Those bytes are git LFS objects, and no LFS pre-push hook is installed. So after `git push`, run `git lfs push origin main`.

Job work/ and output/ folders are git-ignored. The tools regenerate them: photo_crop and part_render write work/, and part_build writes output/. After a fresh clone, part_next names part_regenerate, which rebuilds both from the evidence and checks every file's sha256 against evidence/build.json, evidence/crops.json and evidence/renders.json. So evidence cites a work/ or output/ file only as one of those records lists it; a file saved there by hand is refused. Everything a release rests on is committed: workflow.json, resources/, spec/ and evidence/, the release record evidence/release.json included.
