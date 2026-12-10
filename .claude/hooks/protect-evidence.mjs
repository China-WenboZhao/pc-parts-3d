#!/usr/bin/env node
// PreToolUse hook: blocks direct writes to the fetched manufacturer files, a job's resources/ (jobs/**/resources/**)
// and the library's sources (library/sources/**). Only source_add writes them, recording each file's sha256.
// A guard rail for cooperating agents, not tamper-proofing: it reads shell text, so it does not follow cd, $VAR,
// xargs or what a script writes, and part_build's sources check still compares every file with its sha256.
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
// Commands that write every file they name; cp, rsync, install and ln write only their last word, the destination.
const WRITERS = new Set(['rm', 'rmdir', 'unlink', 'mv', 'tee', 'truncate', 'dd', 'touch', 'chmod', 'chown', 'shred', 'curl', 'wget']);
const DESTINATION_WRITERS = new Set(['cp', 'rsync', 'install', 'ln']);
const INTERPRETERS = new Set(['node', 'python', 'python3', 'perl', 'ruby', 'sh', 'bash', 'zsh']);
const WRITE_CALLS = /writeFile|appendFile|rmSync|unlink|rename|copyFile|createWriteStream|open\([^)]*['"][wa]/;

// The protected paths a shell command writes, as text.
export function shellWrites(command, cwd = process.cwd()) {
  const hits = [];
  for (const words of shellCommands(String(command))) {
    const redirected = words.flatMap((w, i) => (/^&?>/.test(w) && words[i + 1] ? [words[i + 1]] : []));
    hits.push(...redirected.filter(w => isProtected(w, cwd)));
    const plain = words.filter((w, i) => !/^&?>/.test(w) && !/^&?>/.test(words[i - 1] ?? ''));
    let k = 0;
    while (k < plain.length && (PREFIXES.has(plain[k]) || /^[A-Za-z_]\w*=/.test(plain[k]))) k++;
    const name = path.basename(plain[k] ?? ''), args = plain.slice(k + 1);
    // An interpreter's inline script names paths inside its text, so its words are split again at quotes and brackets.
    const pieces = INTERPRETERS.has(name) ? args.join(' ').match(/[^\s'"`<>|;&()=,]+/g) ?? [] : args;
    const named = pieces.filter(w => isProtected(w, cwd));
    if (!named.length) continue;
    const git = name === 'git' && /^(rm|mv|checkout|restore|clean|reset)$/.test(args.find(w => !w.startsWith('-')) ?? '');
    const inPlace = (name === 'sed' || name === 'perl') && args.some(w => /^-\w*i/.test(w) || w === '--in-place');
    const find = name === 'find' && args.some(w => ['-delete', '-exec', '-execdir', '-ok'].includes(w));
    const script = INTERPRETERS.has(name) && WRITE_CALLS.test(args.join(' '));
    if (WRITERS.has(name) || git || inPlace || find || script) hits.push(...named);
    else if (DESTINATION_WRITERS.has(name)) {
      const destination = args.filter(w => !w.startsWith('-')).at(-1);
      if (destination && isProtected(destination, cwd)) hits.push(destination);
    }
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
