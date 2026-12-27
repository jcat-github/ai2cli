'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { formatSource, formatTarget } = require('../src/dsl/formatter');
const { compileTarget } = require('../src/dsl');
const { parseModuleSource } = require('../src/dsl/parser');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'ai2cli.js');
const EXAMPLE = path.join(ROOT, 'examples', 'modular-counter');

function runCli(args) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    timeout: 120000,
  });
}

function tempCopy(t, prefix = 'ai2cli-fmt-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const project = path.join(dir, 'project');
  fs.cpSync(EXAMPLE, project, { recursive: true });
  return project;
}

const RICH_SOURCE = `/* Module header comment */
import "lib/helpers.ai2"

// Screen comment
screen Demo(
  // Property comment
  Title: "Demo",
  Width: fill,
  Height: wrap
) {
  // Component comment
  VerticalArrangement(Name: "Root", Width: fill, Height: wrap) {
    Label(Name: "L", Text: "hi")
    spacer()
    spacer(8)
    // Nested component comment
    Button(Name: "Go", Text: "Go")
  }
}

// Global comment
var total: number = 0

to add(a: number, b) -> number {
  // Local comment
  local sum = a + b
  let scaled = sum * 2 in scaled + 1
  for each item in [1, 2, 3] {
    if item > 1 {
      break
    } else if item == 0 {
      total = total + 1
    } else {
      total = total + item
    }
  }
  for each key, value in dict{"k": 1} {
    total = total + value
  }
  for i from 1 to 3 step 1 {
    total = total + i
  }
  while total > 100 {
    total = total - 1
  }
  call Storage.StoreValue(tag: "k", valueToStore: total)
  total = any Label(L).Text
  // End of procedure comment
  return total
}

to twice(x) -> x * 2

to typed(x: number) -> number => x * 2

// Event comment
when Screen1.Initialize() {
  raw_xml """<block type="controls_if"/>"""
}

when any Label.Click {
  total = raw_xml """<block type="math_number"/>"""
}

raw_xml """<block type="controls_if"/>"""
// Trailing comment
`;

test('formatter produces idempotent canonical source and preserves comments', () => {
  const once = formatSource(RICH_SOURCE, 'rich.ai2');
  assert.equal(formatSource(once, 'rich.ai2'), once);
  assert.doesNotMatch(once, /[ \t]+$/m);
  assert.match(once, /^\/\* Module header comment \*\/\nimport "lib\/helpers\.ai2"/);
  assert.match(once, /\/\/ Screen comment\nscreen Demo\(/);
  assert.match(once, /\/\/ Property comment\n  Title: "Demo",/);
  assert.match(once, /\/\/ Component comment\n  VerticalArrangement\(/);
  assert.match(once, /\/\/ Nested component comment\n    Button\(/);
  assert.match(once, /\/\/ Global comment\nvar total: number = 0/);
  assert.match(once, /\/\/ Local comment\n  local sum = a \+ b/);
  assert.match(once, /\/\/ End of procedure comment\n  return total/);
  assert.match(once, /\/\/ Event comment\nwhen Screen1\.Initialize\(\)/);
  assert.match(once, /\/\/ Trailing comment\n$/);
  assert.match(once, /spacer\(\)/);
  assert.match(once, /spacer\(8\)/);
  assert.match(once, /call Storage\.StoreValue\(tag: "k", valueToStore: total\)/);
  assert.match(once, /total = any Label\(L\)\.Text/);
  assert.match(once, /raw_xml """<block type="controls_if"\/>"""/);
  assert.doesNotThrow(() => parseModuleSource(once, 'rich.ai2'));
});

test('formatter preserves expression precedence and associativity', () => {
  const rightGrouped = formatSource('to f(a, b, c) -> a - (b - c)\n');
  assert.match(rightGrouped, /-> a - \(b - c\)/);
  assert.equal(rightGrouped, formatSource(rightGrouped));

  const leftGrouped = formatSource('to f(a, b, c) -> a - b - c\n');
  assert.match(leftGrouped, /-> a - b - c/);
  assert.equal(leftGrouped, formatSource(leftGrouped));

  const negativeBase = formatSource('to f() -> (-2) ^ 2\n');
  assert.match(negativeBase, /-> \(-2\) \^ 2/);
  assert.equal(negativeBase, formatSource(negativeBase));

  const powerOperand = formatSource('to f() -> -2 ^ 2\n');
  assert.match(powerOperand, /-> -2 \^ 2/);
  assert.equal(powerOperand, formatSource(powerOperand));

  const rightPower = formatSource('to f() -> 2 ^ 3 ^ 4\n');
  assert.match(rightPower, /-> 2 \^ 3 \^ 4/);
  assert.equal(rightPower, formatSource(rightPower));

  const groupedNot = formatSource('to f(a, b) -> not (a and b)\n');
  assert.match(groupedNot, /-> not \(a and b\)/);
  assert.equal(groupedNot, formatSource(groupedNot));
});

test('formatter keeps arrow dict literals, let expressions, and raw_xml postfix parseable', () => {
  const cases = [
    'to f() -> (dict{"a": 2})\n',
    'to f() -> (let x = 2 in x + 1) * 10\n',
    'to f() -> (raw_xml """<block type="math_number"/>""")[1]\n',
  ];
  for (const source of cases) {
    const formatted = formatSource(source, 'greedy.ai2');
    assert.equal(formatted, source, `unexpected formatting for ${JSON.stringify(source)}`);
    assert.doesNotThrow(() => parseModuleSource(formatted, 'greedy.ai2'));
    assert.equal(formatSource(formatted, 'greedy.ai2'), formatted);
  }
});

test('formatting a project is idempotent and preserves compiled .scm/.bky output', async (t) => {
  const project = tempCopy(t);
  const before = await compileTarget(project);
  assert.equal(before.ok, true, JSON.stringify(before.validation.errors));
  const generatedBefore = new Map();
  for (const screen of before.screens) {
    generatedBefore.set(screen.scmPath, fs.readFileSync(screen.scmPath, 'utf8'));
    generatedBefore.set(screen.bkyPath, fs.readFileSync(screen.bkyPath, 'utf8'));
  }

  const first = formatTarget(project);
  assert.ok(first.files.some((entry) => entry.changed));
  const afterFirst = new Map(
    first.files.map((entry) => [entry.file, fs.readFileSync(entry.file, 'utf8')])
  );

  const second = formatTarget(project);
  assert.ok(second.files.every((entry) => !entry.changed));
  for (const [file, content] of afterFirst) {
    assert.equal(fs.readFileSync(file, 'utf8'), content);
  }

  const after = await compileTarget(project);
  assert.equal(after.ok, true, JSON.stringify(after.validation.errors));
  for (const screen of after.screens) {
    assert.equal(fs.readFileSync(screen.scmPath, 'utf8'), generatedBefore.get(screen.scmPath));
    assert.equal(fs.readFileSync(screen.bkyPath, 'utf8'), generatedBefore.get(screen.bkyPath));
  }
  const logic = fs.readFileSync(
    path.join(project, 'src', 'com', 'example', 'counter', 'Screen1.logic.ai2'),
    'utf8'
  );
  assert.match(logic, /\/\/ Companion module:/);
});

test('CLI fmt --check reports changes, formats, and exits cleanly when formatted', (t) => {
  const project = tempCopy(t);
  const help = runCli(['help', 'fmt']);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /Usage: ai2cli fmt/);
  assert.match(help.stdout, /--check/);

  const checkBefore = runCli(['fmt', project, '--check']);
  assert.equal(checkBefore.status, 1, checkBefore.stderr);
  assert.match(checkBefore.stdout, /Would reformat:/);

  const formatted = runCli(['fmt', project]);
  assert.equal(formatted.status, 0, formatted.stderr);
  assert.match(formatted.stdout, /Formatted \d+ of \d+ \.ai2 file\(s\)/);

  const checkAfter = runCli(['fmt', project, '--check']);
  assert.equal(checkAfter.status, 0, checkAfter.stderr);
  assert.match(checkAfter.stdout, /already formatted/);

  const single = path.join(project, 'src', 'com', 'example', 'counter', 'Screen1.ai2');
  const singleCheck = runCli(['fmt', single, '--check']);
  assert.equal(singleCheck.status, 0, singleCheck.stderr);
  assert.match(singleCheck.stdout, /All 1 \.ai2 file\(s\) already formatted/);
});

test('CLI fmt fails cleanly on invalid .ai2 input without rewriting it', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai2cli-fmt-invalid-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'Broken.ai2');
  const source = 'screen Broken( {\n';
  fs.writeFileSync(file, source, 'utf8');
  const result = runCli(['fmt', file]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Broken\.ai2/);
  assert.equal(fs.readFileSync(file, 'utf8'), source);
});

test('formatter keeps comments between if/else boundaries and trailing statements', () => {
  const source = `to f(x) {
  if x > 2 {
    return 1
  }
  // between first branch and else if
  else if x > 1 {
    return 2
  }
  // between else if and else
  else {
    return 3
  }
  local y = x + 1 // trailing local
  return y // trailing return
}
`;
  const formatted = formatSource(source, 'comments.ai2');
  assert.match(
    formatted,
    /  \}\n  \/\/ between first branch and else if\n  else if x > 1 \{/
  );
  assert.match(formatted, /  \}\n  \/\/ between else if and else\n  else \{/);
  assert.match(formatted, /local y = x \+ 1 \/\/ trailing local\n  return y \/\/ trailing return/);
  assert.doesNotMatch(
    formatted,
    /\/\/ between first branch and else if\n\s+return 2/
  );
  assert.equal(formatSource(formatted, 'comments.ai2'), formatted);
});

test('formatter keeps same-line trailing comments on top-level declarations', () => {
  const source = `var total = 0 // total comment

to bump() -> number {
  return total + 1
} // procedure comment
`;
  const formatted = formatSource(source, 'top-comments.ai2');
  assert.match(formatted, /var total = 0 \/\/ total comment/);
  assert.match(formatted, /\} \/\/ procedure comment/);
  assert.equal(formatSource(formatted, 'top-comments.ai2'), formatted);
});
