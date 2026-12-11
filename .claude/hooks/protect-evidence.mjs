#!/usr/bin/env node
// PreToolUse hook: blocks direct writes to the fetched manufacturer files, a job's resources/ (jobs/**/resources/**)
// and the library's sources (library/sources/**). Only source_add writes them, recording each file's sha256.
// It blocks only writes: a command that reads a protected file, even one that writes elsewhere, passes.
// A guard rail for cooperating agents, not tamper-proofing: it reads shell text, so it does not follow cd, $VAR,
// xargs or what a script file writes, and part_build's sources check still compares every file with its sha256.
import {readFileSync, realpathSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const EDIT_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];
const REASON = ': only source_add writes the fetched manufacturer files, a job\'s resources/ and library/sources/. Use the tool, or ask the user to change it.';

// True when the path, resolved against cwd, is a job's resources/ folder or lies in it, or in library/sources/.
export function isProtected(file, cwd = process.cwd()) {
  const parts = path.resolve(cwd, String(file)).toLowerCase().split(/[\\/]+/);
  const jobs = parts.indexOf('jobs');
  if (jobs >= 0 && parts.indexOf('resources', jobs + 1) > jobs) return true;
  return parts.some((part, i) => part === 'library' && parts[i + 1] === 'sources');
}

// The simple commands of shell text: words split at unquoted whitespace, commands at ; & | ( ) ` and newlines, with
// each redirect operator (>, >>, >|, &>) its own word. Quotes are removed. Text matching, not a shell.
export function shellCommands(text) {
  const commands = [[]];
  let word = null, quote = null;
  const end = () => {
    if (word !== null) commands.at(-1).push(word);
    word = null;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === '\\' && quote === '"' && i + 1 < text.length) word += text[++i];
      else word += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      word ??= '';
    } else if (c === '\\' && i + 1 < text.length) word = (word ?? '') + text[++i];
    else if (c === '>') {
      const fd = word !== null && /^\d*$|^&$/.test(word);
      if (!fd) end();
      word = null;
      let op = '>';
      while (text[i + 1] === '>' || text[i + 1] === '|') op += text[++i];
      if (text[i + 1] === '&') {
        i++;
        while (/\d/.test(text[i + 1] ?? '')) i++;
        continue;
      }
      commands.at(-1).push(op);
    } else if (/[;&|()`\n]/.test(c)) {
      end();
      if (commands.at(-1).length) commands.push([]);
    } else if (/\s/.test(c)) end();
    else word = (word ?? '') + c;
  }
  end();
  return commands.filter(words => words.length);
}

const PREFIXES = new Set(['sudo', 'env', 'command', 'builtin', 'nohup', 'time', 'exec', 'nice', 'xargs', 'then', 'do', 'else', '!', '{']);
// Commands that write every file they name; cp, rsync, install and ln write only their last word, the destination;
// dd only its of=, curl and wget only their output. Every other command only reads what it names, so it passes.
const WRITERS = new Set(['rm', 'rmdir', 'unlink', 'mv', 'tee', 'truncate', 'touch', 'chmod', 'chown', 'shred']);
const DESTINATION_WRITERS = new Set(['cp', 'rsync', 'install', 'ln']);
const SHELLS = new Set(['sh', 'bash', 'zsh']), SCRIPTS = new Set(['node', 'python', 'python3', 'perl', 'ruby']);
// The calls of an inline script that write, with the arguments each writes (0 the first, 1 the second), or receiver:
// a method of a path object, such as Path(...).write_bytes(), writes the path it is called on. open() writes only
// in a w, a, x or + mode.
const WRITE_CALLS = [
  {re: /\b(writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream|rm|rmSync|rmdir|rmdirSync|unlink|unlinkSync|truncate|truncateSync|remove|rmtree|save|savefig|mkdir|mkdirSync)\s*\(/g, args: [0]},
  {re: /\b(copyFile|copyFileSync|cpSync|copy|copy2|copyfile|copytree|symlink|symlinkSync)\s*\(/g, args: [1]},
  {re: /\b(rename|renameSync|move)\s*\(/g, args: [0, 1]},
  {re: /\b(open|openSync)\s*\(/g, args: [0], mode: true},
  {re: /\.(write_bytes|write_text|unlink|touch|rmdir|chmod)\s*\(/g, receiver: true}
];
const pieces = text => text.match(/[^\s'"`<>|;&()=,[\]{}+]+/g) ?? [];

// The top-level arguments of a call whose '(' ends at index start: the text of each, split at commas outside
// brackets and quotes, up to its closing ')'.
function callArgs(text, start) {
  const args = [];
  let depth = 0, quote = null, from = start;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === '`') quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) {
      if (depth === 0) {
        args.push(text.slice(from, i));
        return args;
      }
      depth--;
    } else if (c === ',' && depth === 0) {
      args.push(text.slice(from, i));
      from = i + 1;
    }
  }
  args.push(text.slice(from));
  return args;
}

// The protected paths an inline script writes: each write call's written arguments, statement by statement, so a
// script that reads a protected file and writes elsewhere passes.
function scriptWrites(script, cwd) {
  const hits = [];
  for (const statement of script.split(/[;\n]/)) for (const call of WRITE_CALLS) for (const match of statement.matchAll(call.re)) {
    const start = match.index + match[0].length, args = callArgs(statement, start);
    if (call.mode && !/^\s*(mode\s*=\s*)?['"][^'"]*[wax+]/.test(args[1] ?? '')) continue;
    const written = call.receiver ? [statement.slice(0, match.index)] : call.args.map(k => args[k] ?? '');
    hits.push(...written.flatMap(pieces).filter(w => isProtected(w, cwd)));
  }
  return hits;
}

// The protected paths one simple command writes: its name and its arguments, prefixes and redirects removed.
function commandWrites(name, args, cwd) {
  const named = (SCRIPTS.has(name) ? pieces(args.join(' ')) : args).filter(w => isProtected(w, cwd));
  if (SHELLS.has(name)) {
    const c = args.indexOf('-c');
    return c >= 0 && args[c + 1] !== undefined ? shellWrites(args[c + 1], cwd) : [];
  }
  if (SCRIPTS.has(name)) {
    const inPlace = name === 'perl' && args.some(w => /^-\w*i/.test(w));
    return inPlace ? named : scriptWrites(args.join(' '), cwd);
  }
  if (name === 'find') {
    // -delete removes what find finds; -exec and -ok run their command on it, a write only if that command writes.
    const roots = args.slice(0, Math.max(0, args.findIndex(w => w.startsWith('-')))).filter(w => isProtected(w, cwd));
    if (args.includes('-delete')) return roots.length ? roots : named;
    const hits = [];
    for (const [k, w] of args.entries()) {
      if (!['-exec', '-execdir', '-ok', '-okdir'].includes(w)) continue;
      const end = args.findIndex((v, j) => j > k && (v === ';' || v === '+'));
      const words = args.slice(k + 1, end < 0 ? undefined : end).flatMap(v => (v === '{}' ? (roots.length ? roots : ['.']) : [v]));
      hits.push(...commandWrites(path.basename(words[0] ?? ''), words.slice(1), cwd));
    }
    return hits;
  }
  if (name === 'dd') return args.filter(w => w.startsWith('of=')).map(w => w.slice(3)).filter(w => isProtected(w, cwd));
  if (name === 'curl' || name === 'wget') {
    // curl -O and wget without -O write into the current folder.
    const outputs = args.flatMap((w, i) => (['-o', '--output', '--output-document', '-P', '--directory-prefix'].includes(w) || (name === 'wget' && w === '-O') ? [args[i + 1] ?? ''] : /^--(output|output-document|directory-prefix)=/.test(w) ? [w.split('=').slice(1).join('=')] : []));
    const intoCwd = name === 'curl' ? args.some(w => /^-\w*O/.test(w) || w === '--remote-name') : !outputs.length;
    return [...outputs, ...(intoCwd ? ['.'] : [])].filter(w => isProtected(w, cwd));
  }
  if (!named.length) return [];
  if (name === 'git') return /^(rm|mv|checkout|restore|clean|reset)$/.test(args.find(w => !w.startsWith('-')) ?? '') ? named : [];
  if (name === 'sed') return args.some(w => /^-\w*i/.test(w) || w === '--in-place') ? named : [];
  if (WRITERS.has(name)) return named;
  if (DESTINATION_WRITERS.has(name)) {
    const destination = args.filter(w => !w.startsWith('-')).at(-1);
    return destination && isProtected(destination, cwd) ? [destination] : [];
  }
  return [];
}

// The protected paths a shell command writes, as text.
export function shellWrites(command, cwd = process.cwd()) {
  const hits = [];
  for (const words of shellCommands(String(command))) {
    const redirected = words.flatMap((w, i) => (/^&?>/.test(w) && words[i + 1] ? [words[i + 1]] : []));
    hits.push(...redirected.filter(w => isProtected(w, cwd)));
    const plain = words.filter((w, i) => !/^&?>/.test(w) && !/^&?>/.test(words[i - 1] ?? ''));
    let k = 0;
    while (k < plain.length && (PREFIXES.has(plain[k]) || /^[A-Za-z_]\w*=/.test(plain[k]))) k++;
    hits.push(...commandWrites(path.basename(plain[k] ?? ''), plain.slice(k + 1), cwd));
  }
  return [...new Set(hits)];
}

// {block, reason} for one PreToolUse event. A call that cannot be classified is blocked when it names a protected path.
export function decide(event) {
  const tool = event?.tool_name, input = event?.tool_input ?? {}, cwd = event?.cwd ?? process.cwd();
  try {
    if (EDIT_TOOLS.includes(tool)) {
      const file = input.file_path ?? input.notebook_path ?? '';
      return isProtected(file, cwd) ? {block: true, reason: file + REASON} : {block: false};
    }
    if (tool === 'Bash') {
      const hits = shellWrites(input.command ?? '', cwd);
      return hits.length ? {block: true, reason: 'This command writes ' + hits.join(', ') + REASON} : {block: false};
    }
    return {block: false};
  } catch (e) {
    const text = JSON.stringify(input);
    return /resources[\\/]|library[\\/]sources/i.test(text) ? {block: true, reason: 'The hook failed (' + e.message + ') on a call that names a protected folder, so it blocks it.'} : {block: false};
  }
}

const isMain = () => {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};

if (isMain()) {
  let text = '', event = null;
  try {
    text = readFileSync(0, 'utf8');
    event = JSON.parse(text);
  } catch {
    if (/resources[\\/]|library[\\/]sources/i.test(text)) {
      process.stderr.write('The hook could not parse this tool call, which names a protected folder, so it blocks it.\n');
      process.exit(2);
    }
    process.exit(0);
  }
  const result = decide(event);
  if (result.block) {
    process.stderr.write(result.reason + '\n');
    process.exit(2);
  }
  process.exit(0);
}
