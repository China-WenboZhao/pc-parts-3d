# PC hardware workflow
Given a PC part's full name, follow skills/pc-part-reconstruction/SKILL.md. The agent drives the job with its tools, from part_init to done; part_status says what is missing and what to do next. CLAUDE.md imports these instructions. Keep the host-agent/CLI approach; do not introduce LangGraph or another orchestration framework.

Before changing the workflow, read skills/pc-part-reconstruction/PRINCIPLES.md and check the change against it.

Use Node 20.6+. Run `npm ci` once, from the repository root: it installs three.js and the Khronos glTF Validator (gltf-validator, which part_build runs), exactly as package-lock.json pins them. Run every command from the repository root. To resume a job:

    node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_status --job jobs/<kind>/<slug>

After tool, library, shapes or generator changes, run the six checks:

    node skills/pc-part-reconstruction/scripts/check-tools.mjs
    node skills/pc-part-reconstruction/scripts/check-build.mjs
    node skills/pc-part-reconstruction/scripts/check-library.mjs
    node skills/pc-part-reconstruction/scripts/check-geometry.mjs
    node skills/pc-part-reconstruction/scripts/check-viewer.mjs
    node .claude/hooks/check-protect-evidence.mjs

Where the host runs project hooks, the hook in .claude/settings.json (.claude/hooks/protect-evidence.mjs) blocks direct writes to the fetched manufacturer files: a job's resources/ (jobs/**/resources/**) and library/sources/. It reads the Edit and Write tools' paths and the shell's write commands, redirects and copy destinations, and blocks only writes: a command that reads a protected file passes, even when it writes elsewhere. Only source_add writes those folders, recording each file's sha256; a refusal says so. The hook is a guard rail, not tamper-proofing: it reads shell text, so it does not follow cd, variables or what a script writes, and part_build's sources check still compares every file with its sha256. Everything else, evidence/ included, is written by the tools and checked by part_build and part_status.

Push only when the user asks.
1. Before pushing, confirm that the remote repository is private. jobs/**/resources/ and library/sources/ hold restricted manufacturer bytes.
2. Those bytes are git LFS objects, and no LFS pre-push hook is installed. So after `git push`, run `git lfs push origin main`.

A job's work/ and output/ folders are git-ignored: photo_crop and part_render write work/, and part_build writes output/ and recreates every crop evidence/crops.json records. Everything a done job rests on is committed: job.json, resources/, spec/ and evidence/. The commit is the release. Jobs run in parallel: each writes only its own folder and commits with `git commit -- <job path>`. The library (library/standards/, library/sources/) is read-only during jobs; library_promote changes it between batches, by one agent.
