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

Push only when the user asks. The public workflow tracks the shared source receipts in library/sources/index.json. Keep the referenced manufacturer files local. Push a checkout or history that tracks restricted files only to a confirmed private remote. For a private LFS archive, run git lfs push after pushing its main branch.

Job files live at jobs/<kind>/<slug> and the workflow repository ignores the entire jobs/ directory. Keep job release history in a local Git repository rooted at jobs/. Set it up once in a fresh checkout.

    git init jobs
    printf '%s\n' '**/work/' '**/output/' > jobs/.gitignore
    git -C jobs add -- .gitignore
    git -C jobs commit -m "Initialize local job releases"

Keep the job repository local. Commit the reviewed job's job.json, resources/, spec/ and evidence/ there.

    git -C jobs add -- <kind>/<slug>
    git -C jobs commit -- <kind>/<slug>

The local commit is the release. Jobs run in parallel and each writes only its own folder. The library is read-only during jobs. Use library_promote between batches, with one agent.
