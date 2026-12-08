# Integrity Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the evidence-integrity gaps found in review. After this plan:
- deleting, truncating or replacing the evidence ledger fails
- unrecorded GLB changes, silent budget raises and removed revisions are detected
- releases can be re-verified
- render files must be real images of their declared size
- Claude Code sessions are blocked from writing tool-owned evidence files directly

**Architecture:** Plan 1 of the three plans for milestone 1 in `docs/superpowers/specs/2026-12-07-component-library-registry-design.md`, covering spec section 9 plus the render-file check from section 7. It changes the existing gate engine in `skills/pc-part-reconstruction/scripts/`:
- the ledger anchor and budget entries live in `evidence-ledger.mjs`
- the gate changes live in `workflow.mjs` and `fidelity-gates.mjs`
- `release_verify` and `budget_extend` are new tools in `agent-tools.mjs`
- a new `image-info.mjs` reads image headers
- a Claude Code PreToolUse hook lives in `.claude/hooks/`

**Tech Stack:** Node 20+ ES modules, Node built-ins only (`node:fs`, `node:crypto`, `node:zlib`, `node:assert`, `node:child_process`). Tests are plain Node scripts in the existing `check-*.mjs` style.

## Global Constraints

- Node 20+, from AGENTS.md: "Use Node 20+".
- No new npm dependencies and no orchestration framework. AGENTS.md: "Keep the host-agent/CLI approach; do not introduce LangGraph or another orchestration framework."
- Keep the CLI contract: JSON `{ok, tool, result}`; exit codes 0 completed, 1 invalid input or tool error, 2 refused or negative result.
- The evidence ledger stays append-only. Never rewrite or delete history to make a test pass.
- New code uses ordinary readable formatting. Change existing one-line code only where the task requires it.
- Do not modify tracked files under `poc/ASUS_B650E_Max_Gaming_Wifi_W/`. Regression checks use a temporary copy.
- Work on branch `feat/integrity-hardening`, never `main`. Commit at the end of each task.
- After tool changes, run all checks. AGENTS.md:
  ```
  node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
  node skills/pc-part-reconstruction/scripts/check-workflow.mjs
  node skills/pc-part-reconstruction/scripts/check-contract.mjs
  ```
  Task 6 adds `node .claude/hooks/check-protect-evidence.mjs`.
- Run every command from the repository root `Mega_PC_Assistant/`.

How the test scripts behave: each `check-*.mjs` runs its tests in order and stops at the first failing assertion with a non-zero exit. New tests go immediately before the file's final `console.log(passed+...)` line, so a new failing test shows up after all existing tests have printed `PASS`.

---

### Task 1: Ledger anchor

A ledger that is missing, shorter than its anchor, or replaced must fail the findings gate (`integrityError`), and new entries must be refused. The anchor is excluded from snapshot hashes so appending doesn't reopen resolutions.

**Files:**
- Modify: `skills/pc-part-reconstruction/scripts/evidence-ledger.mjs` (imports on lines 2–3, `snapshot` on line 20, `appendLocked` on lines 38–47, `findings` on lines 67–68)
- Test: `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`

**Interfaces:**
- Produces, in `evidence-ledger.mjs`:
  - `export function workflowDigest(bytes: Buffer): string`: sha256 of `workflow.json` ignoring its `ledger` field.
  - `export function anchorIssues(entries: LedgerEntry[], state: object): string[]`: empty when there's no anchor or it matches.
- `workflow.json` gains `ledger: {entries: number, head: string}`, written by every ledger append.
- `findings()` throws when `anchorIssues` is non-empty, which `ledgerGate` turns into `integrityError: true`. Task 3 extends this.

- [ ] **Step 1: Create the branch and commit the design docs**

```bash
git checkout -b feat/integrity-hardening
git add docs/superpowers/specs/2026-12-07-component-library-registry-design.md docs/superpowers/plans/2026-12-07-integrity-hardening.md
git commit -m "docs: add component library design and integrity-hardening plan"
```

- [ ] **Step 2: Write the failing tests**

In `check-agent-tools.mjs`, insert before the line `console.log(passed+' agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.');`:

```js
await test('Deleting the evidence ledger cannot clear saved findings',async({job})=>{
 await executeTool('observation_record',defect(job));
 await unlink(path.join(job,'evidence-ledger.jsonl'));
 const state=JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8'));
 const gate=(await audit(job,state)).gates.find(g=>g.id==='findings');
 assert.equal(gate.status,'fail');
 assert.equal(gate.integrityError,true);
 assert.match(gate.issues[0],/deleted or truncated/);
 assert.equal((await executeTool('part_release',{job})).released,false);
});
await test('Truncating the evidence ledger is detected',async({job})=>{
 await executeTool('observation_record',defect(job));
 await executeTool('observation_record',{...defect(job),note:'Second synthetic defect'});
 const file=path.join(job,'evidence-ledger.jsonl'),[first]=(await readFile(file,'utf8')).split('\n');
 await writeFile(file,first+'\n');
 const r=await executeTool('part_next',{job});
 assert.match(r.historyError??'',/deleted or truncated/);
 assert.equal(r.stopModelGeneration,true);
});
await test('New evidence cannot be appended onto a deleted ledger',async({job})=>{
 await executeTool('observation_record',defect(job));
 await unlink(path.join(job,'evidence-ledger.jsonl'));
 await assert.rejects(executeTool('observation_record',defect(job)),/refusing to append/);
});
await test('Jobs without a ledger anchor keep working and gain one on the next entry',async({job})=>{
 await executeTool('observation_record',defect(job));
 const file=path.join(job,'workflow.json'),state=JSON.parse(await readFile(file,'utf8'));
 delete state.ledger;
 await writeFile(file,JSON.stringify(state,null,2)+'\n');
 assert.equal((await executeTool('part_next',{job})).totalOpenFindings,1);
 await executeTool('part_verify',{job});
 assert.equal(JSON.parse(await readFile(file,'utf8')).ledger?.entries,2);
});
// Guard: passes before and after the change. It pins the rule that an anchor may lag the ledger (crash between append and anchor write).
await test('An anchor that lags behind the ledger is tolerated',async({job})=>{
 const first=await executeTool('observation_record',defect(job));
 await executeTool('observation_record',{...defect(job),note:'Second synthetic defect'});
 const file=path.join(job,'workflow.json'),state=JSON.parse(await readFile(file,'utf8'));
 state.ledger={entries:1,head:first.entryHash};
 await writeFile(file,JSON.stringify(state,null,2)+'\n');
 const r=await executeTool('part_next',{job});
 assert.equal(r.historyError,null);
 assert.equal(r.totalOpenFindings,2);
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: 38 `PASS` lines, then an `AssertionError` in "Deleting the evidence ledger cannot clear saved findings". The findings gate is `pass` because no anchor exists yet. Exit code 1.

- [ ] **Step 4: Implement the anchor in `evidence-ledger.mjs`**

Replace lines 2–3:
```js
import {readFile,appendFile,open,unlink} from 'node:fs/promises';
import {confined,hash,json} from './job-files.mjs';
```
with:
```js
import {readFile,appendFile,open,unlink} from 'node:fs/promises';
import {confined,hash,json,save} from './job-files.mjs';
```

Immediately after the line `const ledgerName='evidence-ledger.jsonl';`, add:
```js

// workflow.json carries a tool-maintained anchor ({entries, head}) of the ledger.
// The anchor is excluded from snapshot hashes, so appending evidence never makes other evidence stale.
export function workflowDigest(bytes){
 let state;
 try{state=JSON.parse(bytes.toString('utf8'));}catch{return hash(bytes);}
 if(!state||typeof state!=='object'||!Object.hasOwn(state,'ledger'))return hash(bytes);
 const {ledger,...rest}=state;
 return hash(JSON.stringify(rest,null,2)+'\n');
}

// A ledger may run ahead of its anchor (crash between append and anchor write) but never behind it.
export function anchorIssues(entries,state){
 const anchor=state?.ledger;
 if(anchor==null)return [];
 if(!Number.isInteger(anchor.entries)||anchor.entries<1||typeof anchor.head!=='string')return ['Evidence ledger anchor in workflow.json is malformed'];
 if(entries.length<anchor.entries)return ['Evidence ledger has '+entries.length+' entries but its anchor records '+anchor.entries+'; history was deleted or truncated'];
 if(entries[anchor.entries-1].entryHash!==anchor.head)return ['Evidence ledger entry '+anchor.entries+' does not match its anchor; history was replaced'];
 return [];
}
```

In `snapshot`, replace:
```js
inputs[file]=bytes?hash(bytes):null;
```
with:
```js
inputs[file]=bytes?(file==='workflow.json'?workflowDigest(bytes):hash(bytes)):null;
```

Replace the whole `appendLocked` function (lines 38–47) with:
```js
async function appendLocked(root,build){
 const lockFile=await confined(root,'evidence-ledger.lock',false);let lock;
 try{lock=await open(lockFile,'wx');}catch(e){if(e.code==='EEXIST')throw Error('Evidence ledger is locked; finish the other writer or investigate the interrupted writer');throw e;}
 try{
  const entries=await readLedger(root),stateFile=await confined(root,'workflow.json');
  const integrity=anchorIssues(entries,await json(stateFile));
  if(integrity.length)throw Error(integrity.join('; ')+'; refusing to append');
  const payload=await build(entries);
  const body={sequence:entries.length+1,previousHash:entries.at(-1)?.entryHash??null,type:payload.type,createdAt:new Date().toISOString(),payload:payload.data};
  const entry={...body,entryHash:hash(JSON.stringify(body))};
  const file=await confined(root,ledgerName,false);await appendFile(file,JSON.stringify(entry)+'\n');
  const state=await json(stateFile);state.ledger={entries:entry.sequence,head:entry.entryHash};await save(stateFile,state);
  return entry;
 }finally{await lock.close();await unlink(lockFile);}
}
```

In `findings`, replace:
```js
 const entries=await readLedger(root),binding=await snapshot(root,state),items=[];
```
with:
```js
 const entries=await readLedger(root);
 const integrity=anchorIssues(entries,state);if(integrity.length)throw Error(integrity.join('; '));
 const binding=await snapshot(root,state),items=[];
```

- [ ] **Step 5: Run all checks to verify they pass**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs
```
Expected: `43 agent-tool and persistence tests passed…`, `22 workflow tests passed…`, `23 connector and evidence guardrail tests passed`. Exit code 0. The existing test "Verification history does not make unchanged evidence stale" must still pass; it proves anchor writes don't reopen resolutions.

- [ ] **Step 6: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/evidence-ledger.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
git commit -m "feat: anchor the evidence ledger in workflow.json so deletion and truncation fail"
```

---

### Task 2: Current GLB must be a recorded revision

This is the interim rule until Plan 2's `part_build` and build manifest replace it.

**Files:**
- Modify: `skills/pc-part-reconstruction/scripts/workflow.mjs` (model gate, after line 58)
- Test: `skills/pc-part-reconstruction/scripts/check-workflow.mjs`
- Modify (fixtures): `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`

**Interfaces:**
- Consumes: `state.revisions[].modelSha256`, which `model_revision` already writes.
- Produces: model gate issue `Current GLB is not a recorded model revision; call model_revision with the specific repair`.

- [ ] **Step 1: Write the failing test and update fixtures**

In `check-workflow.mjs`, at the end of `baseline()`, replace:
```js
review=await prepareFidelity(root,state);}
```
with:
```js
review=await prepareFidelity(root,state);state.revisions=[{modelSha256:sha(await readFile(path.join(root,'model.glb')))}];}
```

Insert before the final `console.log(passed+' workflow tests passed; …` line:
```js
await test('An unrecorded GLB fails the model gate',async()=>{
 const r=await audit(root,{...state,revisions:[]});
 assert.ok(r.gates.find(g=>g.id==='model').issues.some(i=>/not a recorded model revision/.test(i)));
});
```

In `check-agent-tools.mjs`, in `fixture()`, replace:
```js
 const state=JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8'));Object.assign(review,await prepareFidelity(job,state));return {job,put,asset,review,state};
```
with:
```js
 const initial=JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8'));Object.assign(review,await prepareFidelity(job,initial));
 await executeTool('model_revision',{job,reason:'Synthetic fixture model'});
 const state=JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8'));return {job,put,asset,review,state};
```

In the test "Contactless mounts do not require electrical pin evidence", replace:
```js
await prepareFidelity(job,JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8')));const r=await executeTool('part_verify',{job});
```
with:
```js
await prepareFidelity(job,JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8')));await executeTool('model_revision',{job,reason:'Synthetic contactless mount model'});const r=await executeTool('part_verify',{job});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-workflow.mjs`
Expected: 22 `PASS` lines, then an `AssertionError` in "An unrecorded GLB fails the model gate". Exit code 1.

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: `43 agent-tool and persistence tests passed…`. The fixture changes are harmless before the gate exists.

- [ ] **Step 3: Implement the gate rule**

In `workflow.mjs`, after the line that ends with `glbHash=hash(b);gltf=parseGlb(b);` (line 58) and before `const names=new Set((gltf.nodes??[]).map(n=>n.name));`, insert:
```js
 if(!(state.revisions??[]).some(r=>r.modelSha256===glbHash))modelIssues.push('Current GLB is not a recorded model revision; call model_revision with the specific repair');
```

- [ ] **Step 4: Run all checks to verify they pass**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs
```
Expected: `43 agent-tool…`, `23 workflow tests passed…`, `23 connector…`. Exit code 0.

- [ ] **Step 5: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/workflow.mjs skills/pc-part-reconstruction/scripts/check-workflow.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
git commit -m "feat: fail the model gate when the current GLB was never recorded as a revision"
```

---

### Task 3: Budget entries and revision history integrity

**Files:**
- Modify: `skills/pc-part-reconstruction/scripts/evidence-ledger.mjs` (`readLedger` types on line 12, `findings`, `recordVerification`; new `budgetIssues`, `extendBudget`)
- Modify: `skills/pc-part-reconstruction/scripts/agent-tools.mjs` (import on line 8, definitions after line 25, dispatch after line 77)
- Test: `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`

**Interfaces:**
- Consumes: `anchorIssues`, `appendLocked`, and the `findings` integrity line from Task 1.
- Produces, in `evidence-ledger.mjs`:
  - `export function budgetIssues(entries: LedgerEntry[], state: object): string[]`
  - `export async function extendBudget(root: string, input: {additional: number, reason: string}): Promise<{extended: true, from: number, to: number, sequence: number, note: string}>`
- New ledger entry type `budget` with payload `{from, to, reason, revisionCount}`.
- Verification payloads gain `maxModelRevisions` and `revisionCount`.
- New tool `budget_extend {job, additional (integer 1–10), reason}`.

- [ ] **Step 1: Write the failing tests**

In `check-agent-tools.mjs`, change the catalog assertion `assert.equal(toolDefinitions.length,13);` to `assert.equal(toolDefinitions.length,14);`.

Insert before the final `console.log(passed+' agent-tool …` line:
```js
await test('A silent revision-budget increase fails integrity',async({job})=>{
 await executeTool('part_verify',{job});
 const file=path.join(job,'workflow.json'),current=JSON.parse(await readFile(file,'utf8'));
 current.maxModelRevisions=5;
 await writeFile(file,JSON.stringify(current,null,2)+'\n');
 const gate=(await audit(job,current)).gates.find(g=>g.id==='findings');
 assert.equal(gate.integrityError,true);
 assert.match(gate.issues[0],/exceeds the logged budget 3/);
});
await test('Removing recorded model revisions fails integrity',async({job})=>{
 await executeTool('part_verify',{job});
 const file=path.join(job,'workflow.json'),current=JSON.parse(await readFile(file,'utf8'));
 current.revisions=[];
 await writeFile(file,JSON.stringify(current,null,2)+'\n');
 const gate=(await audit(job,current)).gates.find(g=>g.id==='findings');
 assert.equal(gate.integrityError,true);
 assert.match(gate.issues.join(' '),/revisions were removed/);
});
await test('A logged budget extension raises the budget without failing integrity',async({job})=>{
 await executeTool('part_verify',{job});
 const r=await executeTool('budget_extend',{job,additional:2,reason:'Synthetic reviewer approved two more attempts'});
 assert.deepEqual([r.from,r.to],[3,5]);
 const current=JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8'));
 assert.equal(current.maxModelRevisions,5);
 assert.equal((await audit(job,current)).gates.find(g=>g.id==='findings').status,'pass');
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: an `AssertionError` in the first test, "Tool catalog exposes JSON schemas with no release override": 13 !== 14. Exit code 1.

- [ ] **Step 3: Implement budget integrity in `evidence-ledger.mjs`**

In `readLedger`, replace:
```js
if(!['observation','resolution','verification'].includes(entry.type))
```
with:
```js
if(!['observation','resolution','verification','budget'].includes(entry.type))
```

After the `anchorIssues` function, add:
```js

// Raise the revision budget only through a logged budget entry, and never remove recorded revisions.
export function budgetIssues(entries,state){
 const issues=[];
 const budgets=entries.filter(e=>e.type==='budget');
 const baseline=entries.find(e=>e.type==='verification'&&Number.isInteger(e.payload?.maxModelRevisions));
 const allowed=budgets.length?budgets.at(-1).payload.to:baseline?.payload.maxModelRevisions;
 if(Number.isInteger(allowed)&&state?.maxModelRevisions>allowed)issues.push('Revision budget '+state.maxModelRevisions+' exceeds the logged budget '+allowed+'; extend it with budget_extend and a reason');
 const logged=entries.map(e=>e.payload?.revisionCount).filter(Number.isInteger);
 const recorded=logged.length?Math.max(...logged):0,current=(state?.revisions??[]).length;
 if(current<recorded)issues.push('Recorded model revisions were removed ('+current+' now, '+recorded+' logged)');
 return issues;
}
```

In `findings`, replace:
```js
 const integrity=anchorIssues(entries,state);if(integrity.length)throw Error(integrity.join('; '));
```
with:
```js
 const integrity=[...anchorIssues(entries,state),...budgetIssues(entries,state)];if(integrity.length)throw Error(integrity.join('; '));
```

In `recordVerification`, replace:
```js
data:{binding,status:report.status,ready:report.ready,
```
with:
```js
data:{binding,status:report.status,ready:report.ready,maxModelRevisions:state.maxModelRevisions,revisionCount:(state.revisions??[]).length,
```

At the end of the file, add:
```js

export async function extendBudget(root,input){
 if(!Number.isInteger(input.additional)||input.additional<1||input.additional>10)throw Error('additional must be an integer from 1 to 10');
 if(typeof input.reason!=='string'||!input.reason.trim())throw Error('Explain why more model revisions are justified');
 const stateFile=await confined(root,'workflow.json');
 const entry=await appendLocked(root,async entries=>{
  const current=await json(stateFile),issues=budgetIssues(entries,current);
  if(issues.length)throw Error(issues.join('; ')+'; repair the budget before extending it');
  return {type:'budget',data:{from:current.maxModelRevisions,to:current.maxModelRevisions+input.additional,reason:input.reason,revisionCount:(current.revisions??[]).length}};
 });
 const current=await json(stateFile);current.maxModelRevisions=entry.payload.to;await save(stateFile,current);
 return {extended:true,from:entry.payload.from,to:entry.payload.to,sequence:entry.sequence,note:'Changing workflow.json reopens existing resolutions; resolve findings after extending'};
}
```

- [ ] **Step 4: Expose the `budget_extend` tool in `agent-tools.mjs`**

Replace line 8:
```js
import {findings,recordObservation,resolveObservation,recordVerification,snapshot} from './evidence-ledger.mjs';
```
with:
```js
import {findings,recordObservation,resolveObservation,recordVerification,snapshot,extendBudget} from './evidence-ledger.mjs';
```

After the definitions line that starts with ` ['model_revision',`, insert:
```js
 ['budget_extend','Record a reasoned revision-budget extension in the evidence ledger; editing maxModelRevisions directly fails integrity',{job,additional:{type:'integer',minimum:1,maximum:10},reason:str('Why more model revisions are justified, such as a reviewer decision or new evidence')},['job','additional','reason']],
```

After the line ` if(name==='model_revision')return runWorkflow('record-revision',root,args);`, insert:
```js
 if(name==='budget_extend')return extendBudget(root,args);
```

- [ ] **Step 5: Run all checks to verify they pass**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs
```
Expected: `46 agent-tool…`, `23 workflow…`, `23 connector…`. Exit code 0.

- [ ] **Step 6: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/evidence-ledger.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
git commit -m "feat: log revision-budget extensions and fail silent budget raises or removed revisions"
```

---

### Task 4: `release_verify` and release freshness in `part_next`

**Files:**
- Modify: `skills/pc-part-reconstruction/scripts/workflow.mjs` (new export before `runWorkflow`)
- Modify: `skills/pc-part-reconstruction/scripts/agent-tools.mjs` (import on line 6, definitions, dispatch, `part_next` return, CLI exit code on line 111)
- Test: `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`

**Interfaces:**
- Consumes: `snapshot`, `readLedger` (already imported in `workflow.mjs`), and Task 1's `workflowDigest`, through `snapshot`.
- Produces, in `workflow.mjs`: `export async function releaseStatus(root: string, state: object): Promise<{present: false} | {present: true, current: boolean, releasedAt?: string, qualityTarget?: string, changedFiles: string[], problems: string[]}>`
- New tool `release_verify {job}`. The CLI exits 2 when `result.current === false`.
- `part_next` result gains `release`, the `releaseStatus` output.

- [ ] **Step 1: Write the failing tests**

In `check-agent-tools.mjs`, change `assert.equal(toolDefinitions.length,14);` to `assert.equal(toolDefinitions.length,15);`.

Insert before the final `console.log(passed+' agent-tool …` line:
```js
await test('Release verification reports no release before one exists',async({job})=>{
 assert.equal((await executeTool('release_verify',{job})).present,false);
});
await test('Release verification confirms an unchanged release',async({job})=>{
 assert.equal((await executeTool('part_release',{job})).released,true);
 const r=await executeTool('release_verify',{job});
 assert.equal(r.current,true);
 assert.deepEqual(r.changedFiles,[]);
});
await test('Later verification does not make a release stale',async({job})=>{
 await executeTool('part_release',{job});
 await executeTool('part_verify',{job});
 assert.equal((await executeTool('release_verify',{job})).current,true);
});
await test('Changed inputs after release are reported as stale',async({job})=>{
 await executeTool('part_release',{job});
 await writeFile(path.join(job,'render.png'),'changed render');
 const r=await executeTool('release_verify',{job});
 assert.equal(r.current,false);
 assert.ok(r.changedFiles.includes('render.png'));
 assert.equal((await executeTool('part_next',{job})).release.current,false);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`
Expected: an `AssertionError` in "Tool catalog exposes JSON schemas with no release override": 14 !== 15. Exit code 1.

- [ ] **Step 3: Implement `releaseStatus` in `workflow.mjs`**

Immediately before the line `export async function runWorkflow(command,jobArg,opts={}){`, insert:
```js
// Re-hash the current inputs against release.json. A release describes only the bytes it recorded.
export async function releaseStatus(root,state){
 let receipt;
 try{receipt=await json(await confined(root,'release.json'));}
 catch(e){if(e.code==='ENOENT')return {present:false};return {present:true,current:false,changedFiles:[],problems:['release.json is unreadable: '+e.message]};}
 const binding=await snapshot(root,state),problems=[];
 const names=new Set([...Object.keys(receipt.inputs??{}),...Object.keys(binding.files)]);
 const changedFiles=[...names].filter(f=>receipt.inputs?.[f]!==binding.files[f]).sort();
 if(binding.sha256!==receipt.inputSha256)problems.push('Inputs changed since release');
 let entries=[];
 try{entries=await readLedger(root);}catch(e){problems.push(e.message);}
 if(receipt.evidenceLedgerHead&&!entries.some(e=>e.entryHash===receipt.evidenceLedgerHead))problems.push('Evidence ledger no longer contains the release head');
 return {present:true,current:problems.length===0,releasedAt:receipt.releasedAt,qualityTarget:receipt.qualityTarget,changedFiles,problems};
}
```

- [ ] **Step 4: Expose the tool in `agent-tools.mjs`**

Replace line 6:
```js
import {audit,runWorkflow} from './workflow.mjs';
```
with:
```js
import {audit,runWorkflow,releaseStatus} from './workflow.mjs';
```

After the definitions line that starts with ` ['part_release',`, insert:
```js
 ['release_verify','Re-hash current inputs against release.json and report whether the release still describes these files',{job},['job']],
```

After the line that starts with ` if(name==='part_release'){`, insert:
```js
 if(name==='release_verify')return releaseStatus(root,state);
```

In the `part_next` return object, replace:
```js
  contractEvidence:{total:asset.interfaces.length*8,unverified:unverified.length,examples:unverified.slice(0,limit).map(c=>({id:c.id,evidenceStatus:c.evidenceStatus,needed:c.needed}))}
```
with:
```js
  contractEvidence:{total:asset.interfaces.length*8,unverified:unverified.length,examples:unverified.slice(0,limit).map(c=>({id:c.id,evidenceStatus:c.evidenceStatus,needed:c.needed}))},
  release:await releaseStatus(root,state)
```

In the CLI block, replace:
```js
if(result?.released===false)process.exitCode=2;
```
with:
```js
if(result?.released===false||result?.current===false)process.exitCode=2;
```

- [ ] **Step 5: Run all checks to verify they pass**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs
```
Expected: `50 agent-tool…`, `23 workflow…`, `23 connector…`. Exit code 0.

- [ ] **Step 6: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/workflow.mjs skills/pc-part-reconstruction/scripts/agent-tools.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
git commit -m "feat: add release_verify and report release freshness in part_next"
```

---

### Task 5: Render files must be real images of the declared size

**Files:**
- Create: `skills/pc-part-reconstruction/scripts/image-info.mjs`
- Modify: `skills/pc-part-reconstruction/scripts/fidelity-gates.mjs` (import on line 2, `capture` hash check on line 13)
- Modify: `skills/pc-part-reconstruction/scripts/workflow.mjs` (imports; socket review render loop on line 79)
- Modify: `skills/pc-part-reconstruction/scripts/test-fidelity-fixture.mjs` (add `syntheticPng`; use it in `cap`)
- Test: `skills/pc-part-reconstruction/scripts/check-workflow.mjs`
- Modify (fixtures): `skills/pc-part-reconstruction/scripts/check-agent-tools.mjs`

**Interfaces:**
- Produces:
  - `image-info.mjs`: `export function imageInfo(bytes: Buffer): {format: 'png'|'jpeg', width: number, height: number} | null`
  - `test-fidelity-fixture.mjs`: `export function syntheticPng(width: number, height: number, label: string): Buffer`, a valid 8-bit grayscale PNG whose `tEXt` chunk holds the label, so different labels give different bytes.
- Gate issues:
  - appearance and socket_geometry: `Fidelity render is not a PNG or JPEG image: <file>` and `Fidelity render is WxH but declares viewport WxH: <file>`
  - review: `Review render is not a PNG or JPEG image: <file>`

- [ ] **Step 1: Add the PNG fixture helper and switch fixtures to real images**

Real PNGs still match their hashes, so these fixture changes don't change any existing test result. `check-workflow.mjs` won't load until Step 4 creates `image-info.mjs`, because this step adds its import.

In `test-fidelity-fixture.mjs`, replace line 2:
```js
import {readFile,writeFile} from 'node:fs/promises';import path from 'node:path';import {hash} from './job-files.mjs';
```
with:
```js
import {readFile,writeFile} from 'node:fs/promises';import path from 'node:path';import {deflateSync} from 'node:zlib';import {hash} from './job-files.mjs';
const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(buf){let c=0xffffffff;for(const b of buf)c=crcTable[(c^b)&0xff]^(c>>>8);return (c^0xffffffff)>>>0;}
function pngChunk(type,data){const out=Buffer.alloc(12+data.length);out.writeUInt32BE(data.length,0);out.write(type,4,'latin1');data.copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,8+data.length)),8+data.length);return out;}
// Valid black 8-bit grayscale PNG of the given size. The label goes in a tEXt chunk so different labels give different bytes.
export function syntheticPng(width,height,label){
 const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=0;
 const pixels=Buffer.alloc((width+1)*height);
 return Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),pngChunk('IHDR',header),pngChunk('tEXt',Buffer.from('Comment\0SYNTHETIC '+label,'latin1')),pngChunk('IDAT',deflateSync(pixels)),pngChunk('IEND',Buffer.alloc(0))]);
}
```

In `prepareFidelity`'s `cap` helper, replace:
```js
b=Buffer.from('SYNTHETIC '+id);
```
with:
```js
b=syntheticPng(512,512,id);
```

In `check-workflow.mjs`, replace line 9:
```js
import {prepareFidelity} from './test-fidelity-fixture.mjs';
```
with:
```js
import {prepareFidelity,syntheticPng} from './test-fidelity-fixture.mjs';
import {imageInfo} from './image-info.mjs';
```

On line 11, replace:
```js
await writeFile(path.join(root,'render.png'),Buffer.from('SYNTHETIC REVIEW IMAGE TEST FIXTURE'));
```
with:
```js
await writeFile(path.join(root,'render.png'),syntheticPng(64,64,'review image'));
```

At the start of `baseline()`, replace:
```js
async function baseline(){await writeFile(path.join(root,'source.step'),source);
```
with:
```js
async function baseline(){await writeFile(path.join(root,'source.step'),source);await writeFile(path.join(root,'render.png'),syntheticPng(64,64,'review image'));
```

In `check-agent-tools.mjs`, change the import line:
```js
import {prepareFidelity} from './test-fidelity-fixture.mjs';
```
to:
```js
import {prepareFidelity,syntheticPng} from './test-fidelity-fixture.mjs';
```

In `fixture()`, replace:
```js
render=Buffer.from('SYNTHETIC review render');
```
with:
```js
render=syntheticPng(64,64,'review render');
```

- [ ] **Step 2: Write the failing tests**

In `check-workflow.mjs`, insert before the final `console.log(passed+' workflow tests passed; …` line:
```js
await test('Image headers report format and pixel size',async()=>{
 assert.deepEqual(imageInfo(syntheticPng(3,2,'header test')),{format:'png',width:3,height:2});
 const jpeg=Buffer.from([0xff,0xd8,0xff,0xe0,0x00,0x04,0x00,0x00,0xff,0xc0,0x00,0x11,0x08,0x01,0xe0,0x02,0x80,0x03,0,0,0,0,0,0,0,0,0,0,0,0,0,0]);
 assert.deepEqual(imageInfo(jpeg),{format:'jpeg',width:640,height:480});
 assert.equal(imageInfo(Buffer.from('SYNTHETIC not an image')),null);
});
await test('Non-image bytes cannot stand in for a fidelity render',async()=>{
 const c=review.appearance.comparisons[0],bytes=Buffer.from('not an image');
 await writeFile(path.join(root,c.renderFile),bytes);c.renderSha256=sha(bytes);await put('review.json',review);
 assert.ok((await audit(root,state)).gates.find(g=>g.id==='appearance').issues.some(i=>/not a PNG or JPEG/.test(i)));
});
await test('Fidelity render size must match the declared viewport',async()=>{
 const c=review.appearance.comparisons[0],bytes=syntheticPng(256,256,'wrong size');
 await writeFile(path.join(root,c.renderFile),bytes);c.renderSha256=sha(bytes);await put('review.json',review);
 assert.ok((await audit(root,state)).gates.find(g=>g.id==='appearance').issues.some(i=>/declares viewport 512x512/.test(i)));
});
await test('Socket review renders must be images',async()=>{
 const bytes=Buffer.from('not an image');
 await writeFile(path.join(root,'render.png'),bytes);review.renderSha256['render.png']=sha(bytes);await put('review.json',review);
 assert.ok((await audit(root,state)).gates.find(g=>g.id==='review').issues.some(i=>/not a PNG or JPEG/.test(i)));
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `node skills/pc-part-reconstruction/scripts/check-workflow.mjs`
Expected: an `ERR_MODULE_NOT_FOUND` for `./image-info.mjs` before any test runs. Exit code 1.

- [ ] **Step 4: Create `image-info.mjs`**

```js
// Reads only image headers. A valid header shows a file is an image of a given size, not what it depicts.
const sofMarkers=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);

export function imageInfo(bytes){
 if(bytes.length>=24&&bytes.readUInt32BE(0)===0x89504e47&&bytes.readUInt32BE(4)===0x0d0a1a0a&&bytes.toString('latin1',12,16)==='IHDR')
  return {format:'png',width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};
 if(bytes.length>=4&&bytes[0]===0xff&&bytes[1]===0xd8){
  let i=2;
  while(i+9<bytes.length){
   if(bytes[i]!==0xff){i++;continue;}
   const marker=bytes[i+1];
   if(marker===0xff){i++;continue;}
   if(marker===0x01||(marker>=0xd0&&marker<=0xd8)){i+=2;continue;}
   if(marker===0xd9||marker===0xda)return null;
   if(sofMarkers.has(marker))return {format:'jpeg',width:bytes.readUInt16BE(i+7),height:bytes.readUInt16BE(i+5)};
   i+=2+bytes.readUInt16BE(i+2);
  }
 }
 return null;
}
```

- [ ] **Step 5: Run the tests to verify the gate tests still fail**

Run: `node skills/pc-part-reconstruction/scripts/check-workflow.mjs`
Expected: 23 `PASS` lines, `PASS Image headers report format and pixel size`, then an `AssertionError` in "Non-image bytes cannot stand in for a fidelity render". Exit code 1.

- [ ] **Step 6: Add the gate checks**

In `fidelity-gates.mjs`, replace line 2:
```js
import {confined,hash} from './job-files.mjs';
```
with:
```js
import {confined,hash} from './job-files.mjs';
import {imageInfo} from './image-info.mjs';
```

In `capture`, replace:
```js
  try{if(hash(await readFile(await confined(root,c.renderFile)))!==c.renderSha256)issues.push('Stale fidelity render: '+c.renderFile);}catch{issues.push('Missing fidelity render: '+c.renderFile);}
```
with:
```js
  let bytes;try{bytes=await readFile(await confined(root,c.renderFile));}catch{issues.push('Missing fidelity render: '+c.renderFile);return;}
  if(hash(bytes)!==c.renderSha256)issues.push('Stale fidelity render: '+c.renderFile);
  const info=imageInfo(bytes),[width,height]=c.renderer.viewport;
  if(!info)issues.push('Fidelity render is not a PNG or JPEG image: '+c.renderFile);
  else if(info.width!==width||info.height!==height)issues.push('Fidelity render is '+info.width+'x'+info.height+' but declares viewport '+width+'x'+height+': '+c.renderFile);
```

In `workflow.mjs`, after the line `import {fidelityGates} from './fidelity-gates.mjs';`, add:
```js
import {imageInfo} from './image-info.mjs';
```

In the socket review render loop (line 79), replace:
```js
if(q.renderSha256?.[f]!==hash(bytes))reviewIssues.push('Review render hash missing or stale: '+f);}
```
with:
```js
if(q.renderSha256?.[f]!==hash(bytes))reviewIssues.push('Review render hash missing or stale: '+f);if(!imageInfo(bytes))reviewIssues.push('Review render is not a PNG or JPEG image: '+f);}
```

- [ ] **Step 7: Run all checks to verify they pass**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs
```
Expected: `50 agent-tool…`, `27 workflow tests passed…`, `23 connector…`. Exit code 0.

- [ ] **Step 8: Commit**

```bash
git add skills/pc-part-reconstruction/scripts/image-info.mjs skills/pc-part-reconstruction/scripts/fidelity-gates.mjs skills/pc-part-reconstruction/scripts/workflow.mjs skills/pc-part-reconstruction/scripts/test-fidelity-fixture.mjs skills/pc-part-reconstruction/scripts/check-workflow.mjs skills/pc-part-reconstruction/scripts/check-agent-tools.mjs
git commit -m "feat: require review renders to be real PNG/JPEG images at their declared size"
```

---

### Task 6: Claude Code hook that protects tool-owned evidence files

The hook blocks agent Edit/Write calls and shell commands that would write `release.json`, `evidence-ledger.jsonl` or `evidence-ledger.lock`, or the future `registry/calibration.jsonl` and `registry/review-policy.json`. It's a guard rail for cooperating agents, not tamper-proofing.

The runner Stop hook from spec section 9 belongs to the registry/runner plan, because it needs the runner's job environment.

**Files:**
- Create: `.claude/hooks/protect-evidence.mjs`
- Create: `.claude/hooks/check-protect-evidence.mjs`
- Create: `.claude/settings.json`

**Interfaces:**
- Produces: `export function decide(event: {tool_name: string, tool_input: object}): {block: boolean, reason?: string}`.
- As a hook process it reads the PreToolUse JSON from stdin. It exits 2 with the reason on stderr to block, or 0 to allow. Malformed input is allowed (exit 0), so a broken event can't stop all tool use.

- [ ] **Step 1: Write the failing tests**

Create `.claude/hooks/check-protect-evidence.mjs`:
```js
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {decide} from './protect-evidence.mjs';
const hook=fileURLToPath(new URL('./protect-evidence.mjs',import.meta.url));
let passed=0;
const test=(name,fn)=>{fn();passed++;console.log('PASS '+name);};
const exitCode=input=>{try{execFileSync(process.execPath,[hook],{input,stdio:['pipe','pipe','pipe']});return 0;}catch(e){return e.status;}};
const bash=command=>decide({tool_name:'Bash',tool_input:{command}}).block;
test('Writing release.json is blocked',()=>assert.equal(decide({tool_name:'Write',tool_input:{file_path:'/repo/jobs/a/release.json'}}).block,true));
test('Editing the evidence ledger is blocked',()=>assert.equal(decide({tool_name:'Edit',tool_input:{file_path:'/repo/poc/A/evidence-ledger.jsonl'}}).block,true));
test('Writing the review policy is blocked',()=>assert.equal(decide({tool_name:'Write',tool_input:{file_path:'/repo/registry/review-policy.json'}}).block,true));
test('Editing ordinary job artifacts is allowed',()=>assert.equal(decide({tool_name:'Edit',tool_input:{file_path:'/repo/poc/A/review.json'}}).block,false));
test('Shell deletion of the ledger is blocked',()=>assert.equal(bash('rm poc/A/evidence-ledger.jsonl'),true));
test('Shell redirection into release.json is blocked',()=>assert.equal(bash('echo {} > jobs/a/release.json'),true));
test('git restore of the ledger is blocked',()=>assert.equal(bash('git restore poc/A/evidence-ledger.jsonl'),true));
test('Reading evidence files is allowed',()=>assert.equal(bash('cat poc/A/release.json && wc -l poc/A/evidence-ledger.jsonl'),false));
test('Running the PC-part tools is allowed',()=>assert.equal(bash('node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_release --job poc/A 2>&1'),false));
test('Hook process exits 2 when blocking',()=>assert.equal(exitCode(JSON.stringify({tool_name:'Bash',tool_input:{command:'rm release.json'}})),2));
test('Hook process exits 0 when allowing',()=>assert.equal(exitCode(JSON.stringify({tool_name:'Bash',tool_input:{command:'ls'}})),0));
test('Malformed hook input does not block',()=>assert.equal(exitCode('not json'),0));
console.log(passed+' evidence-protection hook tests passed');
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: `ERR_MODULE_NOT_FOUND` for `./protect-evidence.mjs`. Exit code 1.

- [ ] **Step 3: Implement the hook**

Create `.claude/hooks/protect-evidence.mjs`:
```js
#!/usr/bin/env node
// PreToolUse hook: stops agent tool calls from writing tool-owned evidence files directly.
// A guard rail for cooperating agents, not tamper-proofing: people and indirect scripts can still write these files.
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const protectedPaths=[
 /(^|[\/\\])release\.json$/,
 /(^|[\/\\])evidence-ledger\.(jsonl|lock)$/,
 /(^|[\/\\])registry[\/\\](calibration\.jsonl|review-policy\.json)$/
];
const protectedNames=/release\.json|evidence-ledger\.(jsonl|lock)|calibration\.jsonl|review-policy\.json/;
const writeTokens=/>|\brm\b|\bmv\b|\bcp\b|\btee\b|\btruncate\b|\bdd\b|\bsed\s+(-\w+\s+)*-\w*i|\bperl\s+-\w*i|writeFile|appendFile|unlink|rmSync|renameSync|copyFile|createWriteStream|\bgit\s+(checkout|restore|rm|mv)\b/;

export function decide(event){
 const tool=event?.tool_name,input=event?.tool_input??{};
 if(['Edit','Write','MultiEdit','NotebookEdit'].includes(tool)){
  const file=String(input.file_path??input.notebook_path??'');
  if(protectedPaths.some(p=>p.test(file)))return {block:true,reason:path.basename(file)+' is written only by the PC-part tools (part_release, observation_record, observation_resolve, part_verify, budget_extend). Use the tool, or ask the user to change it by hand.'};
 }
 if(tool==='Bash'){
  const command=String(input.command??'');
  if(protectedNames.test(command)&&writeTokens.test(command))return {block:true,reason:'This command appears to modify a tool-owned evidence file (release.json, evidence-ledger.jsonl, registry calibration or review policy). Use the PC-part tools instead, or ask the user to run it.'};
 }
 return {block:false};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 let event;
 try{event=JSON.parse(readFileSync(0,'utf8'));}catch{process.exit(0);}
 const result=decide(event);
 if(result.block){process.stderr.write(result.reason+'\n');process.exit(2);}
 process.exit(0);
}
```

Create `.claude/settings.json`:
```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write|MultiEdit|NotebookEdit|Bash",
        "hooks": [
          { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/protect-evidence.mjs\"" }
        ]
      }
    ]
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node .claude/hooks/check-protect-evidence.mjs`
Expected: `12 evidence-protection hook tests passed`. Exit code 0.

Claude Code loads hooks when a session starts. In a new session, run `/hooks` to confirm the PreToolUse entry is listed. Codex does not read `.claude/` hooks.

- [ ] **Step 5: Commit**

```bash
git add .claude/hooks/protect-evidence.mjs .claude/hooks/check-protect-evidence.mjs .claude/settings.json
git commit -m "feat: add a Claude Code hook that blocks direct writes to tool-owned evidence files"
```

---

### Task 7: Documentation and ASUS regression check

**Files:**
- Modify: `skills/pc-part-reconstruction/references/agent-loop.md`
- Modify: `skills/pc-part-reconstruction/references/workflow.md`
- Modify: `skills/pc-part-reconstruction/SKILL.md`
- Modify: `PC_ASSET_WORKFLOW.md`
- Modify: `AGENTS.md`

**Interfaces:**
- Consumes: the tool names and behaviours from Tasks 1–6.

- [ ] **Step 1: Update `references/agent-loop.md`**

Replace:
```
4. After each changed GLB, call model_revision with its specific repair, then part_verify. The default budget is three recorded revisions; identical hashes are rejected. The agent must record revisions; the CLI does not watch the filesystem.
```
with:
```
4. After each changed GLB, call model_revision with its specific repair, then part_verify. The model gate fails while the current GLB is not a recorded revision. The default budget is three recorded revisions; identical hashes are rejected. If a reviewer approves more attempts, call budget_extend with additional and reason. Editing maxModelRevisions or removing revisions by hand fails the integrity check.
```

Replace:
```
5. Resolve findings with observation_resolve after related artifacts/revision records are final.
```
with:
```
5. Resolve findings with observation_resolve after related artifacts/revision records are final. Model revisions, budget extensions and source receipts change workflow.json, which reopens resolutions, so do them first.
```

Replace:
```
6. When all gates pass, call part_release.
```
with:
```
6. When all gates pass, call part_release. Later, release_verify (also shown as release in part_next) reports whether release.json still matches the current files.
```

Replace:
```
The append-only evidence-ledger.jsonl stores observations, resolutions and verification records.
```
with:
```
The append-only evidence-ledger.jsonl stores observations, resolutions, verification records and budget extensions. Each append also writes an anchor ({entries, head}) into workflow.json. A ledger that is missing, shorter than its anchor or replaced fails integrity, and new entries are refused. The anchor is excluded from snapshot hashes, so appending never makes other evidence stale. In Claude Code, a project hook blocks direct writes to release.json and the ledger.
```

- [ ] **Step 2: Update `references/workflow.md`**

Replace:
```
| workflow.json | schemaVersion:1.0; part.kind/manufacturer/model/revision; target:dimensioned or visual_reference; positive integer maxModelRevisions (default 3); files; sources; revisions |
```
with:
```
| workflow.json | schemaVersion:1.0; part.kind/manufacturer/model/revision; target:dimensioned or visual_reference; positive integer maxModelRevisions (default 3); files; sources; revisions; ledger anchor (tool-written) |
```

Replace:
```
| Appearance | Source-like beauty, mapped surface details/materials, disjoint layer ownership and controlled comparisons |
```
with:
```
| Appearance | Source-like beauty, mapped surface details/materials, disjoint layer ownership and controlled comparisons; renders are PNG/JPEG at their declared viewport size |
```

Replace:
```
| Model | Annotation coverage only: mating nodes and per-contact mesh identities/counts valid |
```
with:
```
| Model | Annotation coverage only: mating nodes and per-contact mesh identities/counts valid; the current GLB is a recorded revision |
```

Replace:
```
| Review | Current file/render hashes, applicable feature checks and dimensional comparisons pass |
```
with:
```
| Review | Current file/render hashes, applicable feature checks and dimensional comparisons pass; socket renders are PNG/JPEG images |
```

Replace:
```
| Findings | No unresolved/stale defects or unknowns; history intact |
```
with:
```
| Findings | No unresolved/stale defects or unknowns; history intact and matching its workflow.json anchor; budget raised only through logged extensions; recorded revisions never removed |
```

Replace:
```
Release rechecks current inputs and records their hashes and the ledger head. Consumers must recheck freshness.
```
with:
```
Release rechecks current inputs and records their hashes and the ledger head. Consumers must recheck freshness with release_verify.
```

- [ ] **Step 3: Update `SKILL.md`**

Replace:
```
After each changed GLB, record model_revision.
```
with:
```
After each changed GLB, record model_revision; extend the budget only with budget_extend and check existing releases with release_verify.
```

- [ ] **Step 4: Update `PC_ASSET_WORKFLOW.md`**

Replace this stale paragraph:
```
For the current ASUS job, the contract/model are in poc/ASUS_B650E_Max_Gaming_Wifi_W/3d_model/. The remaining manifests, results and ledger are in that job's root. Existing manual_book/ and view/ references stay in place. See the [folder map and artifact contract](skills/pc-part-reconstruction/references/workflow.md).
```
with:
```
For the current ASUS job, asset.json, the manifests, results and ledger are in the job root; the GLB is in outputs/, its generator code in model/, sources in references/ and renders in review/. See the [folder map and artifact contract](skills/pc-part-reconstruction/references/workflow.md).
```

Replace (note the curly apostrophe in "skill’s"):
```
Run the skill's check-agent-tools.mjs and check-workflow.mjs, plus the skill’s check-contract.mjs after changing tools. Current coverage includes 38 tool/persistence, 22 coordinator and 23 connector/evidence cases.
```
with:
```
Run the skill's check-agent-tools.mjs, check-workflow.mjs and check-contract.mjs, plus .claude/hooks/check-protect-evidence.mjs, after changing tools. Current coverage includes 50 tool/persistence, 27 coordinator, 23 connector/evidence and 12 hook cases.
```

- [ ] **Step 5: Update `AGENTS.md`**

Replace:
```
    node skills/pc-part-reconstruction/scripts/check-contract.mjs
```
with:
```
    node skills/pc-part-reconstruction/scripts/check-contract.mjs
    node .claude/hooks/check-protect-evidence.mjs

In Claude Code, the project hook in .claude/settings.json blocks direct writes to release.json, evidence ledgers and registry review files. Use the tools; raise the revision budget only with budget_extend.
```

- [ ] **Step 6: Run every check**

Run:
```bash
node skills/pc-part-reconstruction/scripts/check-agent-tools.mjs && node skills/pc-part-reconstruction/scripts/check-workflow.mjs && node skills/pc-part-reconstruction/scripts/check-contract.mjs && node .claude/hooks/check-protect-evidence.mjs
```
Expected: `50 agent-tool…`, `27 workflow…`, `23 connector…`, `12 evidence-protection hook tests passed`. Exit code 0.

- [ ] **Step 7: ASUS regression on a temporary copy**

Run:
```bash
T=$(mktemp -d /private/tmp/asus-regression-XXXX) && cp -R poc/ASUS_B650E_Max_Gaming_Wifi_W "$T/job" && echo "$T"
node --input-type=module -e 'import {audit} from "./skills/pc-part-reconstruction/scripts/workflow.mjs";import {readFile} from "node:fs/promises";const job=process.argv[1];const s=JSON.parse(await readFile(job+"/workflow.json","utf8"));const r=await audit(job,s);console.log(r.status,r.gates.map(g=>g.id+":"+g.status+":"+g.issues.length).join(" "))' "$T/job"
```
Expected, identical to the pre-plan baseline:
```
needs_review identity:pass:0 references:pass:0 inventory:fail:1 semantics:pass:0 format:pass:0 model:fail:1 measurements:unknown:387 review:fail:292 knowledge:pass:0 appearance:fail:2 socket_geometry:fail:333 findings:fail:4
```

Then run:
```bash
node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_verify --job "$T/job" > /dev/null
node -e 'const s=require(process.argv[1]+"/workflow.json");console.log(JSON.stringify(s.ledger),s.maxModelRevisions,s.revisions.length)' "$T/job"
```
Expected: `{"entries":8,"head":"<64 hex chars>"} 3 3`.

Re-run the `audit` one-liner on `"$T/job"`. Expected: the same baseline line. The 4 findings stay open and none was reopened by the anchor write.

Then run: `rm -rf "$T"`

- [ ] **Step 8: Commit**

```bash
git add skills/pc-part-reconstruction/references/agent-loop.md skills/pc-part-reconstruction/references/workflow.md skills/pc-part-reconstruction/SKILL.md PC_ASSET_WORKFLOW.md AGENTS.md
git commit -m "docs: describe ledger anchor, budget_extend, release_verify and the evidence hook"
```
