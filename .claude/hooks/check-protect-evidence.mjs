// Tests of the tiny hook: writes to jobs/**/resources/** and library/sources/** are blocked, everything else passes.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {decide} from './protect-evidence.mjs';

const hook = fileURLToPath(new URL('./protect-evidence.mjs', import.meta.url));
const cwd = '/repo';
let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log('PASS ' + name);
};
const edit = (tool, file) => decide({tool_name: tool, cwd, tool_input: {file_path: file}}).block;
const bash = (command, at = cwd) => decide({tool_name: 'Bash', cwd: at, tool_input: {command}}).block;
const exitCode = input => {
  try {
    execFileSync(process.execPath, [hook], {input, stdio: ['pipe', 'pipe', 'pipe']});
    return 0;
  } catch (e) {
    return e.status;
  }
};

test('Edit tools are blocked in a job\'s resources/ and in library/sources/', () => {
  for (const tool of ['Edit', 'Write', 'MultiEdit']) {
    assert.equal(edit(tool, 'jobs/motherboard/a/resources/photo.png'), true);
    assert.equal(edit(tool, '/repo/library/sources/index.json'), true);
    assert.equal(edit(tool, '/repo/library/sources/molex.pdf'), true);
  }
  assert.equal(decide({tool_name: 'NotebookEdit', cwd, tool_input: {notebook_path: 'jobs/a/b/resources/n.ipynb'}}).block, true);
});
test('Edit tools may write every other job and library file', () => {
  for (const file of ['jobs/a/b/job.json', 'jobs/a/b/spec/part.json', 'jobs/a/b/evidence/marks.json', 'library/standards/x/1/core.mjs', 'skills/x/resources/notes.md'])
    assert.equal(edit('Write', file), false, file);
});
test('Paths are resolved against the cwd and matched case-insensitively', () => {
  assert.equal(edit('Write', 'resources/a.png'), false);
  assert.equal(decide({tool_name: 'Write', cwd: '/repo/jobs/a/b', tool_input: {file_path: 'resources/a.png'}}).block, true);
  assert.equal(edit('Write', 'jobs/a/b/x/../Resources/a.png'), true);
  assert.equal(edit('Write', 'Library/Sources/a.pdf'), true);
});
test('Shell writes into protected folders are blocked', () => {
  for (const command of [
    'rm jobs/a/b/resources/photo.png', 'rm -rf library/sources', 'mv jobs/a/b/resources/x.png /tmp/x.png',
    'cp /tmp/x.png jobs/a/b/resources/x.png', 'echo x > library/sources/index.json', 'printf x >> "jobs/a/b/resources/"x.pdf',
    'sed -i "" s/a/b/ library/sources/index.json', 'git rm jobs/a/b/resources/x.png', 'git checkout -- library/sources/a.pdf',
    'curl -o jobs/a/b/resources/x.pdf https://example.com/x.pdf', 'find jobs/a/b/resources -name "*.png" -delete',
    'node -e "require(\'fs\').writeFileSync(\'jobs/a/b/resources/x\', \'\')"', 'sudo touch library/sources/new.pdf',
    'ls && rm jobs/a/b/resources/x.png', 'dd if=/tmp/x of=jobs/a/b/resources/x.pdf', 'find library/sources -name "*.tmp" -exec rm {} \\;',
    'bash -c "rm jobs/a/b/resources/x.png"', 'python3 -c "open(\'library/sources/index.json\', \'w\').write(\'\')"',
    'python3 -c "from pathlib import Path; Path(\'jobs/a/b/resources/x.png\').write_bytes(b\'\')"',
    'node -e "const fs = require(\'fs\'); fs.copyFileSync(\'/tmp/x\', \'jobs/a/b/resources/x\')"', 'wget -O library/sources/x.pdf https://example.com/x.pdf',
    'perl -pi -e s/a/b/ library/sources/index.json'
  ]) assert.equal(bash(command), true, command);
  assert.equal(bash('rm x.png', '/repo/jobs/a/b/resources'), true);
});
test('Read-only commands that name a protected file pass, even when they write elsewhere', () => {
  for (const command of [
    'dd if=jobs/a/b/resources/x.pdf of=/tmp/x.pdf bs=1k', 'find jobs/a/b/resources -name "*.pdf" -exec shasum -a 256 {} \\;',
    'find library/sources -type f -exec cp {} /tmp/out/ \\;', 'bash -c "pdftoppm -png jobs/a/b/resources/manual.pdf /tmp/page"',
    'python3 -c "import fitz; d = fitz.open(\'jobs/a/b/resources/manual.pdf\'); d[0].get_pixmap().save(\'/tmp/p.png\'); open(\'/tmp/t.txt\', \'w\').write(d[0].get_text())"',
    'node -e "const fs = require(\'fs\'); fs.writeFileSync(\'/tmp/x.txt\', fs.readFileSync(\'jobs/a/b/resources/x.pdf\'))"',
    'python3 -c "print(open(\'library/sources/index.json\').read())"', 'curl -o /tmp/x.pdf file:///repo/library/sources/x.pdf',
    'perl -ne "print if /Pin/" jobs/a/b/resources/manual.txt'
  ]) assert.equal(bash(command), false, command);
});
test('Shell reads, copies out and other writes pass', () => {
  for (const command of [
    'ls jobs/a/b/resources', 'shasum -a 256 library/sources/*.pdf', 'cp jobs/a/b/resources/x.pdf /tmp/x.pdf',
    'cat library/sources/index.json 2>/dev/null', 'git add jobs/a/b/resources library/sources', 'git status 2>&1',
    'rm -rf jobs/a/b/work jobs/a/b/output', 'echo x > jobs/a/b/evidence/marks.json', 'git rm jobs/a/b/workflow.json',
    'node skills/pc-part-reconstruction/scripts/agent-tools.mjs call source_add --input - < /tmp/req.json',
    'pdftoppm -png -r 600 jobs/a/b/resources/manual.pdf /tmp/page'
  ]) assert.equal(bash(command), false, command);
});
test('The hook process exits 2 to block and 0 to allow, and fails closed on unreadable input naming a protected folder', () => {
  assert.equal(exitCode(JSON.stringify({tool_name: 'Write', cwd, tool_input: {file_path: 'library/sources/a.pdf'}})), 2);
  assert.equal(exitCode(JSON.stringify({tool_name: 'Bash', cwd, tool_input: {command: 'ls'}})), 0);
  assert.equal(exitCode('not json'), 0);
  assert.equal(exitCode('{"tool_name":"Write","tool_input":{"file_path":"jobs/a/b/resources/x"'), 2);
});
console.log(passed + ' hook tests passed');
