'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { parseScm } = require('../src/scm');
const { compileTarget, tokenize } = require('../src/dsl');
const { loadScaffoldMetadata } = require('../src/scaffold');
const { preflightBkyXml, MUTATION_REQUIRED_BLOCKS } = require('../src/harness');
const { readZip } = require('../src/zip');

const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'ai2cli.js');
const EXAMPLE = path.join(ROOT, 'examples', 'modular-counter');
const COMPONENTS = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'vendor', 'appinventor', 'simple_components.json'), 'utf8')
);
const BY_NAME = new Map(COMPONENTS.map((component) => [component.name, component]));

function runCli(args) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    timeout: 120000,
  });
}

function tempDir(t, prefix = 'ai2cli-dsl-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function makeProject(t, options = {}) {
  const dir = tempDir(t, options.prefix || 'ai2cli-dsl-proj-');
  const packagePath = ['com', 'example', 'demo'];
  const screenDir = path.join(dir, 'src', ...packagePath);
  fs.mkdirSync(screenDir, { recursive: true });
  fs.mkdirSync(path.join(dir, 'youngandroidproject'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'youngandroidproject', 'project.properties'),
    [
      'main=com.example.demo.Screen1',
      `name=${options.name || 'Dsl Demo'}`,
      'source=../src',
      'assets=../assets',
      'build=../build',
      '',
    ].join('\n')
  );
  return { dir, screenDir };
}

function writeFile(dir, rel, content) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, 'utf8');
  return file;
}

function collectComponents(component, out = []) {
  if (!component || typeof component !== 'object') {
    return out;
  }
  out.push(component);
  for (const child of component.$Components || []) {
    collectComponents(child, out);
  }
  return out;
}

test('compile merges imports and Screen1.*.ai2 companions and emits valid UI + blocks', (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
import "lib/math.ai2"

var seed = 5

screen Screen1(Title: "Kitchen Sink", BackgroundColor: "#FF112233") {
  VerticalArrangement(Name: "Root", Width: -2, Height: -2) {
    Label(Name: "Display", Text: "start", FontSize: 18)
    spacer(8)
    Button(Name: "Btn1", Text: "Go")
    spacer(8)
    Button(Name: "Btn2", Text: "Reset")
    TinyDB(Name: "Store")
    Web(Name: "Web1")
  }
}
`
  );
  writeFile(
    screenDir,
    'lib/math.ai2',
    'to double(x) -> x * 2\n'
  );
  writeFile(
    screenDir,
    'Screen1.logic.ai2',
    `
var total = 0

to add(a, b) -> a + b

to compute(x) {
  return add(x, 2)
}

to reset() {
  total = seed
  Display.Text = join("Total: ", total)
  call Store.StoreValue("total", total)
}

raw_xml """<block type="global_declaration" id="raw_global"><field name="NAME">rawText</field><value name="VALUE"><block type="text"><field name="TEXT">raw-top</field></block></value></block>"""

when Screen1.Initialize {
  total = seed
  call Store.StoreValue("total", total)
}

when Btn1.Click {
  total = compute(double(total))
  if Display.Text == "0" {
    Display.Text = "zero"
  } else if total != 0 and total < 100 {
    Display.Text = join("T: ", total)
  } else {
    Display.Text = "other"
  }
  for each item in [1, 2, 3] {
    total = total + item
  }
  while total > 20 {
    total = total - 2
  }
  total = (total + 1) * 2 - 4 / 2 + 3 ^ 2
  if not (total > 100 or total < 0) {
    Display.Text = join("ok ", total)
  }
  total = add(total, 1)
  raw_xml """<block type="component_set_get" id="raw_display"><mutation component_type="Label" set_or_get="set" property_name="Text" is_generic="false" instance_name="Display" /><field name="COMPONENT_SELECTOR">Display</field><field name="PROP">Text</field><value name="VALUE"><block type="lexical_variable_get" id="raw_get"><field name="VAR">global rawText</field></block></value></block>"""
  call Store.StoreValue("total", total)
}

when Btn2.Click {
  reset()
}

when Web1.GotText(url, responseCode, responseType, responseContent) {
  if responseContent == "ok" {
    Display.Text = url
  } else if responseCode >= 400 {
    Display.Text = "err"
  } else {
    Display.Text = "wait"
  }
}
`
  );

  const compiled = runCli(['compile', dir, '--strict']);
  assert.equal(compiled.status, 0, compiled.stderr + compiled.stdout);
  assert.match(compiled.stdout, /Compiled 1 screen\(s\)/);
  assert.match(compiled.stdout, /Validation OK/);
  assert.match(compiled.stdout, /Lint OK/);
  assert.match(compiled.stdout, /Screen1\.logic\.ai2/);
  assert.match(compiled.stdout, /lib\/math\.ai2/);

  const scmPath = path.join(screenDir, 'Screen1.scm');
  const bkyPath = path.join(screenDir, 'Screen1.bky');
  assert.ok(fs.existsSync(scmPath));
  assert.ok(fs.existsSync(bkyPath));

  const parsed = parseScm(fs.readFileSync(scmPath, 'utf8'));
  const metadata = loadScaffoldMetadata();
  assert.equal(parsed.formName, 'Screen1');
  assert.equal(String(parsed.formObject.YaVersion), String(metadata.yaVersion));
  assert.equal(String(parsed.formObject.Properties.$Version), String(metadata.formVersion));
  assert.equal(parsed.formObject.Properties.Title, 'Kitchen Sink');
  assert.equal(parsed.formObject.Properties.BackgroundColor, '&HFF112233');

  const components = collectComponents(parsed.formObject.Properties);
  const byComponentName = new Map(components.map((component) => [component.$Name, component]));
  assert.equal(byComponentName.get('Root').$Type, 'VerticalArrangement');
  assert.equal(byComponentName.get('Display').$Type, 'Label');
  assert.equal(byComponentName.get('Btn1').$Type, 'Button');
  assert.equal(byComponentName.get('Btn2').$Type, 'Button');
  assert.equal(byComponentName.get('Store').$Type, 'TinyDB');
  assert.equal(byComponentName.get('Web1').$Type, 'Web');

  const spacers = components.filter((component) => /^Spacer\d+$/.test(component.$Name));
  assert.equal(spacers.length, 2);
  for (const spacer of spacers) {
    assert.equal(spacer.$Type, 'Label');
    assert.equal(spacer.Text, '');
    assert.equal(spacer.Height, '8');
  }

  const uuids = components.map((component) => String(component.Uuid));
  assert.equal(new Set(uuids).size, uuids.length, 'all component Uuids must be unique');
  for (const component of components) {
    const descriptor = BY_NAME.get(component.$Type);
    assert.ok(descriptor, `missing descriptor for ${component.$Type}`);
    assert.equal(
      String(component.$Version),
      String(descriptor.version),
      `${component.$Name} must use vendored $Version`
    );
  }

  const bky = fs.readFileSync(bkyPath, 'utf8');
  for (const needle of [
    'type="component_event"',
    'component_type="Button"',
    'event_name="Click"',
    'event_name="GotText"',
    'type="global_declaration"',
    'type="procedures_defreturn"',
    'type="procedures_defnoreturn"',
    'type="procedures_callreturn"',
    'type="procedures_callnoreturn"',
    'type="text_compare"',
    'type="logic_compare"',
    'type="math_compare"',
    'type="math_add"',
    'type="math_subtract"',
    'type="math_multiply"',
    'type="math_division"',
    'type="math_power"',
    'type="logic_operation"',
    'type="logic_negate"',
    'type="text_join"',
    'type="controls_if"',
    'elseif="1"',
    'else="1"',
    'type="controls_forEach"',
    'type="controls_while"',
    'type="component_method"',
    'type="component_set_get"',
    'type="lists_create_with"',
    'raw_global',
    'raw_display',
    'x="',
    'y="',
  ]) {
    assert.ok(bky.includes(needle), `compiled .bky is missing ${needle}`);
  }
  // text comparison must use text_compare, not logic_compare; the string
  // literal operand only appears inside text_compare.
  assert.match(bky, /<field name="OP">EQUAL<\/field>/);
  assert.match(bky, /<field name="OP">NEQ<\/field>/);

  const validated = runCli(['validate', dir]);
  assert.equal(validated.status, 0, validated.stderr + validated.stdout);
  assert.match(validated.stdout, /Validation OK/);

  const linted = runCli(['lint', dir, '--strict']);
  assert.equal(linted.status, 0, linted.stderr + linted.stdout);
  assert.match(linted.stdout, /Lint OK/);

  const generated = runCli(['generate-yail', dir]);
  assert.equal(generated.status, 0, generated.stderr + generated.stdout);
  assert.match(generated.stdout, /Generated/);
  const yail = fs.readFileSync(path.join(screenDir, 'Screen1.yail'), 'utf8');
  assert.match(yail, /\(define-event Btn1 Click\(\)/);
  assert.match(yail, /\(define-event Web1 GotText\(/);
  assert.match(yail, /\(def \(p\$add /);
  assert.match(yail, /\(def \(p\$compute /);
  assert.match(yail, /\(def \(p\$double /);
});

test('compile targets hosted YaVersion by default and supports an explicit override', (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    'screen Screen1() { Label(Name: "Display", Text: "hello") }\n'
  );

  const compiled = runCli(['compile', dir, '--strict']);
  assert.equal(compiled.status, 0, compiled.stderr + compiled.stdout);
  const scmPath = path.join(screenDir, 'Screen1.scm');
  let parsed = parseScm(fs.readFileSync(scmPath, 'utf8'));
  assert.equal(String(parsed.formObject.YaVersion), '239');

  const overridden = runCli(['compile', dir, '--strict', '--ya-version', '240']);
  assert.equal(overridden.status, 0, overridden.stderr + overridden.stdout);
  parsed = parseScm(fs.readFileSync(scmPath, 'utf8'));
  assert.equal(String(parsed.formObject.YaVersion), '240');

  const tooNew = runCli(['compile', dir, '--strict', '--ya-version', '241']);
  assert.notEqual(tooNew.status, 0);
  assert.match(tooNew.stderr, /Unsupported YaVersion 241/);

  const defaultAgain = runCli(['compile', dir, '--strict']);
  assert.equal(defaultAgain.status, 0, defaultAgain.stderr + defaultAgain.stdout);
  const outPath = path.join(dir, 'compat.aia');
  const exported = runCli(['export', dir, '--out', outPath]);
  assert.equal(exported.status, 0, exported.stderr + exported.stdout);
  const entries = new Map(
    readZip(fs.readFileSync(outPath))
      .filter((entry) => !entry.isDirectory)
      .map((entry) => [entry.name, entry.data])
  );
  const exportedScm = parseScm(entries.get('src/com/example/demo/Screen1.scm').toString('utf8'));
  assert.equal(String(exportedScm.formObject.YaVersion), '239');
});

test('auto-merges Screen1.*.ai2 companions for a single file target', (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Button(Name: "Btn1", Text: "Click")
}
`
  );
  writeFile(
    screenDir,
    'Screen1.logic.ai2',
    `
to hello() {
  Btn1.Text = "done"
}

when Btn1.Click {
  hello()
}
`
  );
  const target = path.join(screenDir, 'Screen1.ai2');
  const result = runCli(['compile', target, '--strict']);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.match(result.stdout, /Validation OK/);
  assert.match(result.stdout, /Lint OK/);
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  assert.match(bky, /event_name="Click"/);
  assert.match(bky, /<field name="NAME">hello<\/field>/);
  assert.ok(fs.existsSync(path.join(screenDir, 'Screen1.scm')));
  assert.ok(fs.existsSync(path.join(screenDir, 'Screen1.bky')));
  assert.ok(!fs.existsSync(path.join(dir, 'Screen1.scm')));
});

test('detects circular imports and reports the import cycle', (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
import "a.ai2"
screen Screen1() { Label(Name: "L", Text: "x") }
`
  );
  writeFile(screenDir, 'a.ai2', 'import "b.ai2"\nvar x = 1\n');
  writeFile(screenDir, 'b.ai2', 'import "a.ai2"\nvar y = 2\n');
  const result = runCli(['compile', dir]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Circular import detected/);
  assert.match(result.stderr, /a\.ai2 -> .*b\.ai2 -> .*a\.ai2/);
  assert.ok(!fs.existsSync(path.join(screenDir, 'Screen1.scm')));
});

test('rejects duplicate globals, procedures, events, and component names cleanly', async (t) => {
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(screenDir, 'Screen1.ai2', 'screen Screen1() { Label(Name: "L", Text: "x") }\nvar dup = 1\n');
    writeFile(screenDir, 'Screen1.more.ai2', 'var dup = 2\n');
    await assert.rejects(() => compileTarget(dir), /Duplicate global "dup"/);
  }
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      'screen Screen1() { Label(Name: "L", Text: "x") }\nto helper() { L.Text = "a" }\n'
    );
    writeFile(screenDir, 'Screen1.more.ai2', 'to helper() { L.Text = "b" }\n');
    await assert.rejects(() => compileTarget(dir), /Duplicate procedure "helper"/);
  }
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      'screen Screen1() { Button(Name: "B", Text: "x") }\nwhen B.Click { B.Text = "a" }\n'
    );
    writeFile(screenDir, 'Screen1.more.ai2', 'when B.Click { B.Text = "b" }\n');
    await assert.rejects(() => compileTarget(dir), /Duplicate event handler for "B\.Click"/);
  }
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      'screen Screen1() { Label(Name: "L", Text: "a") Label(Name: "L", Text: "b") }\n'
    );
    await assert.rejects(() => compileTarget(dir), /Duplicate component name "L"/);
  }
});

test('emits native local declarations and let expressions with lexical scopes', async (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "Display", Text: "")
}
var count = 1
var items = [1, 2]
to bump(v) -> v + 1
to compute(x) -> let y = bump(x) in y * 2
to nested(x) -> let a = x + 1 in let b = a * 2 in b + 1
to computeWithBody(x) {
  Display.Text = "before"
  local inner = x + 1
  Display.Text = "after"
  return inner
}
when Screen1.Initialize {
  local temp = bump(count)
  Display.Text = join(compute(temp), nested(temp))
  for i from 1 to 2 step 1 {
    local loopValue = bump(i)
    count = count + loopValue
  }
  if true {
    local temp = 99
    count = count + temp
  }
  count = count + bump(temp)
  items = mapList(items, "x", let y = x + 1 in y * 2)
  Display.Text = join(computeWithBody(count))
}
`
  );

  const result = await compileTarget(dir);
  assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  const count = (pattern) => (bky.match(new RegExp(pattern, 'g')) || []).length;

  assert.ok(count('type="local_declaration_statement"') >= 3);
  assert.ok(count('type="local_declaration_expression"') >= 2);
  assert.match(
    bky,
    /type="local_declaration_statement"[^>]*>\s*<mutation[^>]*>\s*<localname name="temp"\s*\/>\s*<\/mutation>\s*<field name="VAR0">temp<\/field>/
  );
  assert.match(
    bky,
    /type="local_declaration_expression"[^>]*>\s*<mutation[^>]*>\s*<localname name="y"\s*\/>\s*<\/mutation>\s*<field name="VAR0">y<\/field>/
  );
  assert.match(bky, /<field name="VAR">temp<\/field>/);
  assert.match(bky, /<field name="VAR">loopValue<\/field>/);
  assert.match(bky, /<field name="VAR">y<\/field>/);
  assert.doesNotMatch(bky, /<field name="VAR">global temp<\/field>/);
  assert.doesNotMatch(bky, /<field name="VAR">global loopValue<\/field>/);
  assert.doesNotMatch(bky, /<field name="VAR">global y<\/field>/);
  assert.ok(
    count('type="controls_do_then_return"') >= 2,
    'statements before locals and final returns should use controls_do_then_return'
  );
});

test('rejects duplicate, conflicting, reserved, and builtin local names', async (t) => {
  const cases = [
    {
      label: 'duplicate locals in one block',
      source: 'when Screen1.Initialize { local x = 1; local x = 2; L.Text = join(x) }',
      pattern: /Duplicate local variable "x" in the same scope/,
    },
    {
      label: 'local conflicts with procedure parameter',
      source: 'to f(x) { local x = 1; L.Text = join(x) }',
      pattern: /Local variable "x" conflicts with a parameter or loop variable in the same scope/,
    },
    {
      label: 'local conflicts with loop variable',
      source: 'when Screen1.Initialize { for each x in [1] { local x = 2; L.Text = join(x) } }',
      pattern: /Local variable "x" conflicts with a parameter or loop variable in the same scope/,
    },
    {
      label: 'local keyword name',
      source: 'when Screen1.Initialize { local true = 1; L.Text = join(true) }',
      pattern: /Local variable name "true" is reserved/,
    },
    {
      label: 'local builtin name',
      source: 'when Screen1.Initialize { local length = 1; L.Text = join(length) }',
      pattern: /Local variable name "length" is reserved/,
    },
    {
      label: 'let builtin name',
      source: 'when Screen1.Initialize { L.Text = join(let join = 1 in join) }',
      pattern: /Local variable name "join" is reserved/,
    },
  ];
  for (const item of cases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() {
  Label(Name: "L", Text: "")
}
${item.source}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        assert.match(err.message, /Screen1\.ai2:\d+:\d+/, item.label);
        return true;
      },
      item.label
    );
  }
});

test('compile syncs app-level project.properties from explicit .ai2 screen properties', (t) => {
  const { dir, screenDir } = makeProject(t);
  const propertiesPath = path.join(dir, 'youngandroidproject', 'project.properties');
  fs.appendFileSync(propertiesPath, 'theme=Classic\n', 'utf8');
  writeFile(dir, 'assets/icon.png', 'icon');
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1(
  Theme: "AppTheme",
  Sizing: "Fixed",
  ActionBar: true,
  PrimaryColor: "#FF123456",
  PrimaryColorDark: "#FF111111",
  AccentColor: "#FFABCDEF",
  Icon: "icon.png",
  AppName: "Synced App",
  VersionCode: 2,
  VersionName: "2.5",
  AndroidMinSdk: 21,
  DefaultFileScope: "Shared"
) {
  Label(Name: "L", Text: "hello")
}
`
  );

  const result = runCli(['compile', dir, '--strict']);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const properties = fs.readFileSync(propertiesPath, 'utf8');
  for (const line of [
    'theme=AppTheme',
    'sizing=Fixed',
    'actionbar=true',
    'color.primary=#123456',
    'color.primary.dark=#111111',
    'color.accent=#ABCDEF',
    'icon=icon.png',
    'aname=Synced App',
    'versioncode=2',
    'versionname=2.5',
    'androidminsdk=21',
    'defaultfilescope=Shared',
  ]) {
    assert.match(properties, new RegExp(`^${line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
  }

  const validated = runCli(['validate', dir]);
  assert.equal(validated.status, 0, validated.stderr + validated.stdout);
});

test('validate rejects a screen Theme that disagrees with project.properties theme', (t) => {
  const { dir, screenDir } = makeProject(t);
  const propertiesPath = path.join(dir, 'youngandroidproject', 'project.properties');
  fs.appendFileSync(propertiesPath, 'theme=Classic\n', 'utf8');
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1(Theme: "AppTheme") {
  Label(Name: "L", Text: "hello")
}
`
  );
  const compiled = runCli(['compile', dir, '--strict']);
  assert.equal(compiled.status, 0, compiled.stderr + compiled.stdout);
  fs.writeFileSync(
    propertiesPath,
    fs.readFileSync(propertiesPath, 'utf8').replace(/^theme=AppTheme$/m, 'theme=Classic'),
    'utf8'
  );

  const validated = runCli(['validate', dir]);
  assert.notEqual(validated.status, 0);
  assert.match(
    validated.stderr + validated.stdout,
    /screen Theme "AppTheme" does not match project\.properties theme "Classic"/
  );
});

test('validate rejects app-level color and sizing mismatches on the main screen', (t) => {
  const { dir, screenDir } = makeProject(t);
  const propertiesPath = path.join(dir, 'youngandroidproject', 'project.properties');
  fs.appendFileSync(propertiesPath, 'theme=Classic\n', 'utf8');
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1(
  Theme: "AppTheme",
  Sizing: "Fixed",
  PrimaryColor: "#FF123456"
) {
  Label(Name: "L", Text: "hello")
}
`
  );
  const compiled = runCli(['compile', dir, '--strict']);
  assert.equal(compiled.status, 0, compiled.stderr + compiled.stdout);
  const mismatched = fs
    .readFileSync(propertiesPath, 'utf8')
    .replace(/^color\.primary=.*$/m, 'color.primary=#000000')
    .replace(/^sizing=.*$/m, 'sizing=Responsive');
  fs.writeFileSync(propertiesPath, mismatched, 'utf8');

  const validated = runCli(['validate', dir]);
  assert.notEqual(validated.status, 0);
  const output = validated.stderr + validated.stdout;
  assert.match(output, /screen Sizing "Fixed" does not match project\.properties sizing "Responsive"/);
  assert.match(
    output,
    /screen PrimaryColor "&HFF123456" does not match project\.properties color\.primary "#000000"/
  );
});

test('compile rejects conflicting Theme values across screens', (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1(Theme: "AppTheme") {
  Label(Name: "L", Text: "one")
}
`
  );
  writeFile(
    screenDir,
    'Screen2.ai2',
    `
screen Screen2(Theme: "Classic") {
  Label(Name: "L2", Text: "two")
}
`
  );

  const result = runCli(['compile', dir]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /Conflicting screen Theme values/);
});

test('hydrates external component descriptors for $Version, events, and methods', (t) => {
  const { dir, screenDir } = makeProject(t);
  const extDir = path.join(dir, 'assets', 'external_comps', 'com.example.synth');
  fs.mkdirSync(extDir, { recursive: true });
  fs.writeFileSync(
    path.join(extDir, 'components.json'),
    JSON.stringify([
      {
        name: 'SyntheticExt',
        type: 'com.example.synth.SyntheticExt',
        version: '7',
        external: 'true',
        properties: [{ name: 'Label', editorType: 'string', defaultValue: '' }],
        blockProperties: [{ name: 'Label', rw: 'read-write', type: 'text' }],
        events: [{ name: 'OnPing', params: [{ name: 'message', type: 'text' }] }],
        methods: [{ name: 'Notify', params: [{ name: 'message', type: 'text' }] }],
      },
    ])
  );
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "L", Text: "")
  SyntheticExt(Name: "Ext", Label: "hello")
}

when Ext.OnPing(msg) {
  call Ext.Notify(msg)
  L.Text = msg
}
`
  );
  const result = runCli(['compile', dir, '--strict']);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const parsed = parseScm(fs.readFileSync(path.join(screenDir, 'Screen1.scm'), 'utf8'));
  const ext = collectComponents(parsed.formObject.Properties).find(
    (component) => component.$Name === 'Ext'
  );
  assert.equal(ext.$Type, 'SyntheticExt');
  assert.equal(String(ext.$Version), '7');
  assert.equal(ext.Label, 'hello');
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  assert.match(bky, /component_type="SyntheticExt"/);
  assert.match(bky, /method_name="Notify"/);
  assert.match(bky, /event_name="OnPing"/);
});

test('examples/modular-counter compiles and validates cleanly', (t) => {
  const dir = tempDir(t, 'ai2cli-dsl-example-');
  fs.cpSync(EXAMPLE, dir, { recursive: true });
  const screenDir = path.join(dir, 'src', 'com', 'example', 'counter');
  for (const name of ['Screen1.scm', 'Screen1.bky', 'Screen1.yail']) {
    fs.rmSync(path.join(screenDir, name), { force: true });
  }
  const compiled = runCli(['compile', dir, '--strict']);
  assert.equal(compiled.status, 0, compiled.stderr + compiled.stdout);
  assert.match(compiled.stdout, /Validation OK/);
  assert.match(compiled.stdout, /Lint OK/);
  assert.match(compiled.stdout, /Screen1\.logic\.ai2/);
  assert.match(compiled.stdout, /lib\/helpers\.ai2/);

  const validated = runCli(['validate', dir]);
  assert.equal(validated.status, 0, validated.stderr + validated.stdout);
  const linted = runCli(['lint', dir, '--strict']);
  assert.equal(linted.status, 0, linted.stderr + linted.stdout);
  const generated = runCli(['generate-yail', dir]);
  assert.equal(generated.status, 0, generated.stderr + generated.stdout);
});

test('direct .ai2 targets work for validate, lint, tree, and describe without mutating the project', (t) => {
  const { dir, screenDir } = makeProject(t);
  const ai2 = writeFile(
    screenDir,
    'Screen1.ai2',
    'screen Screen1(Title: "Direct .ai2") { Label(Name: "L", Text: "Hello") }\nwhen Screen1.Initialize { L.Text = "Ready" }\n'
  );
  const scmPath = path.join(screenDir, 'Screen1.scm');
  const bkyPath = path.join(screenDir, 'Screen1.bky');
  const propertiesPath = path.join(dir, 'youngandroidproject', 'project.properties');
  const propertiesBefore = fs.readFileSync(propertiesPath, 'utf8');

  const validated = runCli(['validate', ai2, '--strict']);
  assert.equal(validated.status, 0, validated.stderr + validated.stdout);
  assert.match(validated.stdout, /Validation OK: .*Screen1\.ai2/);

  const linted = runCli(['lint', ai2, '--strict']);
  assert.equal(linted.status, 0, linted.stderr + linted.stdout);
  assert.match(linted.stdout, /Lint OK: .*Screen1\.ai2/);

  const tree = runCli(['tree', ai2, '--summary']);
  assert.equal(tree.status, 0, tree.stderr + tree.stdout);
  assert.match(tree.stdout, /^Screen1:/m);

  const described = runCli(['describe', ai2]);
  assert.equal(described.status, 0, described.stderr + described.stdout);
  assert.match(described.stdout, /Available components \(\d+\):/);
  const button = runCli(['describe', 'Button', '--root', ai2, '--dsl']);
  assert.equal(button.status, 0, button.stderr + button.stdout);
  assert.match(button.stdout, /^Button\s+\$Version \d+$/m);

  assert.equal(fs.existsSync(scmPath), false, 'read-only commands must not write .scm');
  assert.equal(fs.existsSync(bkyPath), false, 'read-only commands must not write .bky');
  assert.equal(fs.readFileSync(propertiesPath, 'utf8'), propertiesBefore);
  assert.deepEqual(fs.readdirSync(screenDir), ['Screen1.ai2']);

  const broken = writeFile(screenDir, 'Broken.ai2', 'screen Broken( {\n');
  const failed = runCli(['validate', broken]);
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /Broken\.ai2/);
  assert.equal(fs.existsSync(path.join(screenDir, 'Broken.scm')), false);
});

test('converts colors and literals correctly between .scm and .bky', (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1(BackgroundColor: rgb(10, 20, 30)) {
  Label(Name: "L", Text: "Hello", TextColor: #FF0000)
  Button(Name: "B", Text: "Go", Enabled: true, Width: -2)
  TinyDB(Name: "DB")
}
var flag = true
var amount = 3

to greet() {
  L.Text = "ok"
}

when Screen1.Initialize {
  L.TextColor = #FF0000
  L.BackgroundColor = #80112233
  B.TextColor = &HFF112233
  L.Text = "plain"
  L.BackgroundColor = rgb(0, 255, 0)
  flag = false
  amount = amount + 1
  B.Width = 100
  L.Visible = true
  greet()
}

when B.Click {
  L.Text = "click"
}
`
  );

  const result = runCli(['compile', dir, '--strict']);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.match(result.stdout, /Validation OK/);
  assert.match(result.stdout, /Lint OK/);

  const parsed = parseScm(fs.readFileSync(path.join(screenDir, 'Screen1.scm'), 'utf8'));
  assert.equal(parsed.formObject.Properties.BackgroundColor, '&HFF0A141E');
  const components = collectComponents(parsed.formObject.Properties);
  const label = components.find((c) => c.$Name === 'L');
  const button = components.find((c) => c.$Name === 'B');
  assert.equal(label.TextColor, '&HFFFF0000');
  assert.equal(button.Enabled, 'True');
  assert.equal(button.Width, '-2');

  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  assert.match(bky, /<block type="color_red"/);
  assert.match(bky, /<block type="color_make_color"/);
  assert.match(bky, /<block type="logic_boolean"[\s\S]*?<field name="BOOL">TRUE<\/field>/);
  assert.match(bky, /<block type="logic_boolean"[\s\S]*?<field name="BOOL">FALSE<\/field>/);
  const signedAlpha = String(parseInt('80112233', 16) - 0x100000000);
  const signedHex = String(parseInt('FF112233', 16) - 0x100000000);
  assert.ok(bky.includes(`<field name="NUM">${signedAlpha}</field>`));
  assert.ok(bky.includes(`<field name="NUM">${signedHex}</field>`));
  assert.ok(bky.includes('<field name="NUM">100</field>'));

  const validated = runCli(['validate', dir]);
  assert.equal(validated.status, 0, validated.stderr + validated.stdout);
  const linted = runCli(['lint', dir, '--strict']);
  assert.equal(linted.status, 0, linted.stderr + linted.stdout);
  const generated = runCli(['generate-yail', dir]);
  assert.equal(generated.status, 0, generated.stderr + generated.stdout);
});

test('coerces quoted color, boolean, and numeric values in logic property assignments', (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "L", Text: "Hello")
}
when Screen1.Initialize {
  L.TextColor = "#FF38BDF8"
  L.TextColor = "rgb(56, 189, 248)"
  L.Visible = "true"
  L.FontSize = "18"
  any Label(L).TextColor = "#FFFF0000"
}
`
  );

  const result = runCli(['compile', dir, '--strict']);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  const signedAccent = String(parseInt('FF38BDF8', 16) - 0x100000000);
  assert.ok(bky.includes(`<field name="NUM">${signedAccent}</field>`));
  assert.ok(bky.includes('<field name="BOOL">TRUE</field>'));
  assert.ok(bky.includes('<field name="NUM">18</field>'));
  assert.ok(bky.includes('<block type="color_red"'));
  assert.equal(bky.includes('<field name="TEXT">#FF38BDF8</field>'), false);
  assert.equal(bky.includes('<field name="TEXT">rgb(56, 189, 248)</field>'), false);

  const validated = runCli(['validate', dir]);
  assert.equal(validated.status, 0, validated.stderr + validated.stdout);
  const generated = runCli(['generate-yail', dir]);
  assert.equal(generated.status, 0, generated.stderr + generated.stdout);
});

test('rejects invalid quoted property values in logic assignments', async (t) => {
  const cases = [
    {
      label: 'invalid color string',
      body: 'L.TextColor = "not-a-color"',
      pattern: /Property "TextColor" expects a color value/,
    },
    {
      label: 'invalid boolean string',
      body: 'L.Visible = "maybe"',
      pattern: /Property "Visible" expects a boolean value/,
    },
    {
      label: 'invalid numeric string',
      body: 'L.FontSize = "wide"',
      pattern: /Property "FontSize" expects a numeric value/,
    },
    {
      label: 'invalid logic width',
      body: 'L.Width = -50',
      pattern: /invalid Width -50/,
    },
    {
      label: 'invalid logic height zero',
      body: 'L.Height = 0',
      pattern: /invalid Height 0/,
    },
    {
      label: 'invalid logic fractional width',
      body: 'L.Width = 1.5',
      pattern: /Width must be an integer/,
    },
    {
      label: 'quoted logic width keyword',
      body: 'L.Width = "fill"',
      pattern: /Property "Width" expects a numeric value/,
    },
  ];
  for (const item of cases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() {
  Label(Name: "L", Text: "Hello")
}
when Screen1.Initialize {
  ${item.body}
}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        return true;
      },
      item.label
    );
  }
});

test('reports 1-based index, scoping, call-context, and duplicate-property errors', async (t) => {
  const cases = [
    {
      label: 'list index 0',
      dsl: `
screen Screen1() { Label(Name: "L", Text: "x") }
var items = [1, 2]
when Screen1.Initialize {
  L.Text = join(items[0])
}
`,
      pattern: /index 0 is invalid: App Inventor list\/string positions are 1-based/,
    },
    {
      label: 'negative list index',
      dsl: `
screen Screen1() { Label(Name: "L", Text: "x") }
var items = [1, 2]
when Screen1.Initialize {
  L.Text = join(items[-1])
}
`,
      pattern: /index -1 is invalid: App Inventor list\/string positions are 1-based/,
    },
    {
      label: 'text segment start 0',
      dsl: `
screen Screen1() { Label(Name: "L", Text: "x") }
when Screen1.Initialize {
  L.Text = segment("hello", 0, 2)
}
`,
      pattern: /Text segment start index 0 is invalid: App Inventor list\/string positions are 1-based/,
    },
    {
      label: 'replaceItem index 0',
      dsl: `
screen Screen1() { Label(Name: "L", Text: "x") }
var items = [1, 2]
when Screen1.Initialize {
  replaceItem(items, 0, 5)
}
`,
      pattern: /List index 0 is invalid: App Inventor list\/string positions are 1-based/,
    },
    {
      label: 'undeclared variable',
      dsl: `
screen Screen1() { Label(Name: "L", Text: "x") }
when Screen1.Initialize {
  L.Text = missingVariable
}
`,
      pattern: /Unknown variable or component "missingVariable"/,
    },
    {
      label: 'void component method in expression',
      dsl: `
screen Screen1() {
  Label(Name: "L", Text: "x")
  TinyDB(Name: "DB")
}
when Screen1.Initialize {
  L.Text = call DB.StoreValue("k", 1)
}
`,
      pattern: /Method "StoreValue" on "DB" does not return a value/,
    },
    {
      label: 'noreturn procedure in expression',
      dsl: `
screen Screen1() { Label(Name: "L", Text: "x") }
to act() {
  L.Text = "a"
}
when Screen1.Initialize {
  L.Text = act()
}
when L.Click { }
`,
      pattern: /Procedure "act" does not return a value/,
    },
    {
      label: 'duplicate property key',
      dsl: `
screen Screen1() {
  Label(Name: "L", Text: "a", Name: "L2")
}
`,
      pattern: /Duplicate property "Name"/,
    },
  ];

  for (const item of cases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(screenDir, 'Screen1.ai2', item.dsl);
    await assert.rejects(() => compileTarget(dir), item.pattern, item.label);
  }
});

test('supports nested/non-visible components, instance arguments, generic any blocks, and new block categories', (t) => {
  const { dir, screenDir } = makeProject(t);
  const dsl = `
screen Screen1(Title: "Full") {
  VerticalArrangement(Name: "Root", Width: -2, Height: -2) {
    Label(Name: "Display", Text: "start")
    spacer(8)
    Button(Name: "Btn", Text: "Go")
    Canvas(Name: "Canvas1", Width: 300, Height: 300) {
      Ball(Name: "Ball1", Radius: 10)
      Ball(Name: "Ball2", Radius: 10)
    }
    Map(Name: "Map1", Width: 300, Height: 300) {
      Marker(Name: "Marker1", Latitude: 1, Longitude: 2)
    }
    Chart(Name: "Chart1", Width: 300, Height: 300) {
      ChartData2D(Name: "Data1")
      Trendline(Name: "Trend1", ChartData: "Data1")
    }
  }
  Clock(Name: "Clock1")
  TinyDB(Name: "DB1")
  Notifier(Name: "Notifier1")
  Web(Name: "Web1")
  Player(Name: "Player1")
  Sound(Name: "Sound1")
  LocationSensor(Name: "Loc1")
  Camera(Name: "Cam1")
  File(Name: "File1")
  Spreadsheet(Name: "Sheet1")
}

var items = [1, 2, 3]
var dictionary = dict{"a": 1, "b": 2}
var temp = 0

to compute(x) {
  temp = x + 1
  return temp
}

to noop() {
  Display.Text = "noop"
}

when Screen1.Initialize {
  temp = compute(1)
  temp = DB1.GetValue("k", 0)
  dictionary.set("c", 3)
  dictionary.remove("b")
  temp = dictionary.keys()
  temp = dictionary.values()
  temp = dictionary.hasKey("a")
  items = copyList(items)
  addItems(items, 4, 5)
  replaceItem(items, 1, 9)
  removeItem(items, 2)
  insertItem(items, 1, 7)
  appendList(items, [10, 11])
  temp = length(items)
  temp = isInList(9, items)
  temp = listToCsvRow(items)
  temp = listFromCsvRow("a,b")
  temp = listToCsvTable([[1, 2]])
  temp = listFromCsvTable("1,2")
  temp = split("a,b,c", ",")
  temp = splitAtFirst("a,b,c", ",")
  temp = splitAtAny("a,b,c", [",", ";"])
  temp = splitAtSpaces("a b c")
  temp = contains("hello", "ell")
  temp = containsAny("hello", ["x", "ell"])
  temp = containsAll("hello", ["h", "o"])
  temp = startsAt("hello", "ll")
  temp = replaceAll("hello", "l", "x")
  temp = segment("hello", 2, 3)
  temp = upcase("hello")
  temp = downcase("HELLO")
  temp = titlecase("hello world")
  temp = trim("  hi  ")
  temp = length("hello")
  temp = isEmpty("")
  temp = isEmpty([])
  temp = sqrt(9)
  temp = abs(-2)
  temp = round(1.6)
  temp = floor(1.9)
  temp = ceil(1.1)
  temp = sin(0)
  temp = cos(0)
  temp = tan(0)
  temp = asin(0)
  temp = acos(1)
  temp = atan(1)
  temp = atan2(1, 1)
  temp = min(1, 2, 3)
  temp = max(items)
  temp = modulo(7, 3)
  temp = randomInt(1, 10)
  temp = randomFloat()
  temp = formatDecimal(3.14159, 2)
  temp = isNumber("3")
  randomSetSeed(1)
  temp = Ball1.CollidingWith(Ball2)
  temp = any Label(Display).Text
  any Label(Display).Text = "generic"
  call any Notifier(Notifier1).ShowAlert("hi")
  for i from 1 to 3 step 1 {
    Display.Text = join(i)
  }
  for each item in items {
    Display.Text = join(item)
  }
  while length(items) > 0 {
    removeItem(items, 1)
    break
  }
  if Display.Text == "x" {
    Display.Text = "yes"
  } else if items[1] < 2 {
    noop()
  } else {
    Display.Text = "no"
  }
  closeScreenWithValue(1)
}

when Btn.Click {
  temp = getStartValue()
  temp = getPlainStartText()
  Display.Text = join(dictionary.get("a", 0), items[2])
  temp = compute(2)
  compute(2)
  DB1.GetValue("k", 0)
  closeScreenWithPlainText("bye")
}

when Notifier1.TextInputCanceled {
  openScreen("Screen2")
}
when Notifier1.ChoosingCanceled {
  closeScreen()
}
when Notifier1.AfterTextInput(response) {
  openScreenWithValue("Screen2", 42)
}
when Notifier1.AfterChoosing(choice) {
  closeApplication()
}
`;
  writeFile(screenDir, 'Screen1.ai2', dsl);

  const compiled = runCli(['compile', dir, '--strict']);
  assert.equal(compiled.status, 0, compiled.stderr + compiled.stdout);
  assert.match(compiled.stdout, /Validation OK/);
  assert.match(compiled.stdout, /Lint OK/);

  const parsed = parseScm(fs.readFileSync(path.join(screenDir, 'Screen1.scm'), 'utf8'));
  const components = collectComponents(parsed.formObject.Properties);
  const byName = new Map(components.map((c) => [c.$Name, c]));
  assert.ok(byName.get('Root').$Components.some((c) => c.$Name === 'Canvas1'));
  assert.deepEqual(
    byName.get('Canvas1').$Components.map((c) => c.$Name),
    ['Ball1', 'Ball2']
  );
  assert.deepEqual(byName.get('Map1').$Components.map((c) => c.$Name), ['Marker1']);
  assert.deepEqual(
    byName.get('Chart1').$Components.map((c) => c.$Name),
    ['Data1', 'Trend1']
  );
  for (const hidden of ['Clock1', 'DB1', 'Notifier1', 'Web1', 'Player1', 'Sound1', 'Loc1', 'Cam1', 'File1', 'Sheet1']) {
    assert.ok(byName.has(hidden), `missing non-visible component ${hidden}`);
    assert.ok(byName.get('Root').$Components.every((c) => c.$Name !== hidden));
  }

  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  for (const type of [
    'controls_forRange',
    'controls_forEach',
    'controls_break',
    'controls_openAnotherScreen',
    'controls_openAnotherScreenWithStartValue',
    'controls_getStartValue',
    'controls_getPlainStartText',
    'controls_closeScreen',
    'controls_closeScreenWithValue',
    'controls_closeScreenWithPlainText',
    'controls_closeApplication',
    'controls_eval_but_ignore',
    'controls_do_then_return',
    'lists_select_item',
    'lists_add_items',
    'lists_replace_item',
    'lists_remove_item',
    'lists_insert_item',
    'lists_append_list',
    'lists_copy',
    'lists_length',
    'lists_is_in',
    'lists_to_csv_row',
    'lists_to_csv_table',
    'lists_from_csv_row',
    'lists_from_csv_table',
    'dictionaries_create_with',
    'type="pair"',
    'dictionaries_lookup',
    'dictionaries_set_pair',
    'dictionaries_delete_pair',
    'dictionaries_getters',
    'dictionaries_is_key_in',
    'text_split',
    'text_contains',
    'text_starts_at',
    'text_replace_all',
    'text_segment',
    'text_changeCase',
    'text_trim',
    'text_length',
    'text_isEmpty',
    'math_single',
    'math_trig',
    'math_divide',
    'math_atan2',
    'math_on_list2',
    'math_random_int',
    'math_random_float',
    'math_format_as_decimal',
    'math_is_a_number',
    'math_random_set_seed',
    'component_component_block',
    'is_generic="true"',
    'event_name="TextInputCanceled"',
    'event_name="AfterChoosing"',
  ]) {
    assert.ok(
      type.includes('=') ? bky.includes(type) : bky.includes(`type="${type}"`),
      `compiled .bky is missing ${type}`
    );
  }
  assert.match(bky, /instance_name="Ball2"/);
  assert.match(bky, /text_compare/);

  const validated = runCli(['validate', dir]);
  assert.equal(validated.status, 0, validated.stderr + validated.stdout);
  const linted = runCli(['lint', dir, '--strict']);
  assert.equal(linted.status, 0, linted.stderr + linted.stdout);
  const generated = runCli(['generate-yail', dir]);
  assert.equal(generated.status, 0, generated.stderr + generated.stdout);
});

test('escapes XML characters in text fields and literals', (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "L", Text: "")
}
var textValue = "a&<>\\"'z"

when Screen1.Initialize {
  L.Text = textValue
  if L.Text == "<&>\\"'&" {
    L.Text = "quoted"
  }
}
`
  );
  const result = runCli(['compile', dir, '--strict']);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  assert.ok(bky.includes('a&amp;&lt;&gt;&quot;&apos;z'));
  assert.ok(bky.includes('&lt;&amp;&gt;&quot;&apos;&amp;'));
  const validated = runCli(['validate', dir]);
  assert.equal(validated.status, 0, validated.stderr + validated.stdout);
  const generated = runCli(['generate-yail', dir]);
  assert.equal(generated.status, 0, generated.stderr + generated.stdout);
});

test('compiles all 107 built-in components with vendored versions', (t) => {
  const { dir, screenDir } = makeProject(t);
  const names = COMPONENTS.map((c) => c.name).filter((name) => name !== 'Form');
  writeFile(
    screenDir,
    'Screen1.ai2',
    `screen Screen1() {\n${names.map((name) => `  ${name}(Name: "${name}1")`).join('\n')}\n}\n`
  );
  const result = runCli(['compile', dir, '--strict']);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.match(result.stdout, /Validation OK/);
  assert.match(result.stdout, /Lint OK/);

  const parsed = parseScm(fs.readFileSync(path.join(screenDir, 'Screen1.scm'), 'utf8'));
  const components = collectComponents(parsed.formObject.Properties);
  assert.equal(components.length, COMPONENTS.length);
  const descriptors = new Map(COMPONENTS.map((c) => [c.name, c]));
  const uuids = new Set();
  for (const component of components) {
    const descriptor = descriptors.get(component.$Type);
    assert.ok(descriptor, `unknown component type ${component.$Type}`);
    assert.equal(String(component.$Version), String(descriptor.version));
    uuids.add(String(component.Uuid));
  }
  assert.equal(uuids.size, components.length);
});

test('reverse uses the VALUE input and generates YAIL with the operand', (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "L", Text: "")
}
when Screen1.Initialize {
  L.Text = reverse("abc")
}
`
  );
  const compiled = runCli(['compile', dir, '--strict']);
  assert.equal(compiled.status, 0, compiled.stderr + compiled.stdout);
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  assert.match(
    bky,
    /<block type="text_reverse"[\s\S]*?<value name="VALUE">[\s\S]*?<field name="TEXT">abc<\/field>/
  );
  assert.ok(!bky.includes('<value name="TEXT">'));

  const generated = runCli(['generate-yail', dir]);
  assert.equal(generated.status, 0, generated.stderr + generated.stdout);
  const yail = fs.readFileSync(path.join(screenDir, 'Screen1.yail'), 'utf8');
  assert.match(yail, /string-reverse[^\n]*"abc"/);
});

test('validates SCM property types and applies documented coercions', async (t) => {
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1(Title: "Props", BackgroundColor: -65536) {
  Label(Name: "L", Text: "x", TextColor: "#112233", Visible: "FALSE", FontSize: "14")
  Button(Name: "B", Enabled: "true", Width: -2, Height: -2)
  Marker(Name: "M", Latitude: 1, Longitude: 2, StrokeWidth: 2, FillColor: "rgb(1, 2, 3)")
  LocationSensor(Name: "Loc")
  Map(Name: "Map1", LocationSensor: "Loc") {
    FeatureCollection(Name: "FC") {
      Marker(Name: "M2", Latitude: 3, Longitude: 4)
    }
  }
  Chart(Name: "Chart1") {
    Trendline(Name: "T1", ChartData: "Data1")
    ChartData2D(Name: "Data1")
  }
}
`
    );
    const result = runCli(['compile', dir, '--strict']);
    assert.equal(result.status, 0, result.stderr + result.stdout);
    const parsed = parseScm(fs.readFileSync(path.join(screenDir, 'Screen1.scm'), 'utf8'));
    assert.equal(parsed.formObject.Properties.BackgroundColor, '&HFFFF0000');
    const components = collectComponents(parsed.formObject.Properties);
    const byName = new Map(components.map((component) => [component.$Name, component]));
    const label = byName.get('L');
    assert.equal(label.TextColor, '&HFF112233');
    assert.equal(label.Visible, 'False');
    assert.equal(label.FontSize, '14');
    assert.equal(byName.get('B').Enabled, 'True');
    assert.equal(byName.get('B').Width, '-2');
    assert.equal(byName.get('M').FillColor, '&HFF010203');
    assert.equal(byName.get('Map1').LocationSensor, 'Loc');
    assert.equal(byName.get('T1').ChartData, 'Data1');
  }

  const invalidCases = [
    {
      label: 'invalid color string',
      dsl: 'screen Screen1() { Label(Name: "L", TextColor: "nope") }',
      pattern: /Property "TextColor" on Label: invalid color literal "nope"/,
    },
    {
      label: 'color numeric out of range',
      dsl: 'screen Screen1() { Label(Name: "L", TextColor: 4294967296) }',
      pattern: /Property "TextColor" on Label: integer ARGB color "4294967296" is out of range/,
    },
    {
      label: 'color numeric fractional',
      dsl: 'screen Screen1() { Label(Name: "L", TextColor: 1.5) }',
      pattern: /Property "TextColor" on Label: expected an integer ARGB color/,
    },
    {
      label: 'invalid boolean',
      dsl: 'screen Screen1() { Button(Name: "B", Enabled: "wide") }',
      pattern: /Property "Enabled" on Button: expected a boolean/,
    },
    {
      label: 'invalid number string',
      dsl: 'screen Screen1() { Label(Name: "L", FontSize: "wide") }',
      pattern: /Property "FontSize" on Label: expected a number/,
    },
    {
      label: 'fractional integer property',
      dsl: 'screen Screen1() { Marker(Name: "M", StrokeWidth: 1.5) }',
      pattern: /Property "StrokeWidth" on Marker: expected an integer/,
    },
    {
      label: 'negative non-negative property',
      dsl: 'screen Screen1() { Label(Name: "L", FontSize: -1) }',
      pattern: /Property "FontSize" on Label: expected a non-negative number/,
    },
    {
      label: 'invalid width below percentage range',
      dsl: 'screen Screen1() { Label(Name: "L", Width: -999) }',
      pattern: /Property "Width" on Label: invalid Width -999/,
    },
    {
      label: 'invalid width zero',
      dsl: 'screen Screen1() { Label(Name: "L", Width: 0) }',
      pattern: /Property "Width" on Label: invalid Width 0/,
    },
    {
      label: 'invalid width percentage over 100',
      dsl: 'screen Screen1() { Label(Name: "L", Width: -1101) }',
      pattern: /Property "Width" on Label: invalid Width -1101/,
    },
    {
      label: 'invalid width negative gap',
      dsl: 'screen Screen1() { Label(Name: "L", Width: -3) }',
      pattern: /Property "Width" on Label: invalid Width -3/,
    },
    {
      label: 'fractional width',
      dsl: 'screen Screen1() { Label(Name: "L", Width: 1.5) }',
      pattern: /Property "Width" on Label: Width must be an integer/,
    },
    {
      label: 'quoted width keyword',
      dsl: 'screen Screen1() { Label(Name: "L", Width: "fill") }',
      pattern: /Property "Width" on Label: expected a number/,
    },
    {
      label: 'write-only block-only property',
      dsl: 'screen Screen1() { Label(Name: "L", HeightPercent: 50) }',
      pattern: /Unknown property "HeightPercent" on component type "Label"/,
    },
    {
      label: 'invisible block-only property',
      dsl: 'screen Screen1() { Label(Name: "L", Column: 1) }',
      pattern: /Unknown property "Column" on component type "Label"/,
    },
    {
      label: 'read-only block-only property',
      dsl: 'screen Screen1() { Label(Name: "L", HTMLContent: "x") }',
      pattern: /Unknown property "HTMLContent" on component type "Label"/,
    },
    {
      label: 'read-only Form block property',
      dsl: 'screen Screen1(Width: 100) { Label(Name: "L") }',
      pattern: /Unknown property "Width" on screen \(Form\)/,
    },
    {
      label: 'component reference wrong type',
      dsl: 'screen Screen1() { Map(Name: "M", LocationSensor: "L") Label(Name: "L") }',
      pattern: /Property "LocationSensor" on Map must reference a component of type LocationSensor, but "L" is type Label/,
    },
    {
      label: 'component reference unknown',
      dsl: 'screen Screen1() { Map(Name: "M", LocationSensor: "Nope") }',
      pattern: /Property "LocationSensor" on Map references unknown component "Nope"/,
    },
    {
      label: 'component reference empty',
      dsl: 'screen Screen1() { Map(Name: "M", LocationSensor: "") }',
      pattern: /Property "LocationSensor" on Map requires a component name of type LocationSensor/,
    },
    {
      label: 'component name leading underscore',
      dsl: 'screen Screen1() { Label(Name: "_L") }',
      pattern: /Invalid component Name "_L": use a letter followed by/,
    },
  ];

  for (const item of invalidCases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(screenDir, 'Screen1.ai2', item.dsl);
    await assert.rejects(() => compileTarget(dir), item.pattern, item.label);
  }
});

test('rejects invalid component containers and nesting with file/line errors', async (t) => {
  const cases = [
    {
      label: 'Form declared as component',
      dsl: 'screen Screen1() { Form(Name: "F") }',
      pattern: /Form cannot be declared as a component/,
    },
    {
      label: 'Label child',
      dsl: 'screen Screen1() { Label(Name: "L") { Button(Name: "B") } }',
      pattern: /Component "L" \(type Label\) is not a container and cannot have child components/,
    },
    {
      label: 'Ball child',
      dsl: 'screen Screen1() { Ball(Name: "B") { Label(Name: "L") } }',
      pattern: /Component "B" \(type Ball\) is not a container/,
    },
    {
      label: 'non-visible component child',
      dsl: 'screen Screen1() { TinyDB(Name: "DB") { Label(Name: "L") } }',
      pattern: /Component "DB" \(type TinyDB\) is not a container/,
    },
    {
      label: 'Canvas wrong child',
      dsl: 'screen Screen1() { Canvas(Name: "C") { Label(Name: "L") } }',
      pattern: /Component "Label" cannot be nested inside Canvas "C"/,
    },
    {
      label: 'Map wrong child',
      dsl: 'screen Screen1() { Map(Name: "M") { Label(Name: "L") } }',
      pattern: /Component "Label" cannot be nested inside Map "M"/,
    },
    {
      label: 'Chart wrong child',
      dsl: 'screen Screen1() { Chart(Name: "C") { Label(Name: "L") } }',
      pattern: /Component "Label" cannot be nested inside Chart "C"/,
    },
    {
      label: 'non-visible inside layout',
      dsl: 'screen Screen1() { VerticalArrangement(Name: "V") { Clock(Name: "C") } }',
      pattern: /Non-visible component "Clock" cannot be nested inside layout "V"/,
    },
  ];
  for (const item of cases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(screenDir, 'Screen1.ai2', item.dsl);
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        assert.match(err.message, /Screen1\.ai2:\d+:\d+/, item.label);
        return true;
      },
      item.label
    );
  }
});

test('infers local shadow types and procedure parameter types from call sites', async (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "Display", Text: "x")
}
var items = [1, 2]
to textReverse(items) -> reverse(items)
to listReverse(entries) -> reverse(entries)
to measureLength(entries) -> length(entries)
when Screen1.Initialize {
  Display.Text = join(textReverse("abc"))
  Display.Text = join(listReverse([1, 2]))
  Display.Text = join(measureLength([1, 2, 3]))
  for each items in ["a", "b"] {
    Display.Text = join(reverse(items))
  }
  Display.Text = join(length(reverse([1, 2])))
}
`
  );
  const result = await compileTarget(dir);
  assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  const count = (type) => (bky.match(new RegExp(`type="${type}"`, 'g')) || []).length;
  assert.equal(count('text_reverse'), 2, 'param/loop shadow should use text reverse');
  assert.equal(count('lists_reverse'), 2, 'list parameter and list argument should use list reverse');
  assert.equal(count('lists_length'), 2, 'list parameter and reverse result should use list length');
  assert.equal(count('text_length'), 0);
});

test('uses type annotations before call-site inference', async (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "Display", Text: "x")
}
var items: list = []
var label: text = "label"
to joinNames(names: list, sep: text) -> text {
  return join(length(names), sep)
}
to reverseValues(values: list) -> list {
  return reverse(values)
}
when Screen1.Initialize {
  Display.Text = joinNames(items, ":")
  Display.Text = join(length(reverseValues(items)))
  Display.Text = join(length(label))
  Display.Text = join(reverse(label))
}
`
  );
  const result = await compileTarget(dir);
  assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  const count = (type) => (bky.match(new RegExp(`type="${type}"`, 'g')) || []).length;
  assert.equal(count('lists_length'), 2, 'list annotations should choose list length');
  assert.equal(count('text_length'), 1, 'text annotations should choose text length');
  assert.equal(count('lists_reverse'), 1, 'list parameter annotation should choose list reverse');
  assert.equal(count('text_reverse'), 1, 'text global annotation should choose text reverse');
});

test('accepts every documented type annotation and arrow return syntax', async (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "Label", Text: "x")
}
var textValue: text = "x"
var numberValue: number = 1
var booleanValue: boolean = true
var listValue: list = [1, 2]
var dictValue: dict = dict{"k": 1}
to useComponent(value: component, fallback: any) -> any => fallback
when Screen1.Initialize {
  Label.Text = join(useComponent(Label, textValue))
}
`
  );
  const result = await compileTarget(dir);
  assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
});

test('validates annotated globals, arguments, and returns with source context', async (t) => {
  const cases = [
    {
      label: 'wrong annotated global initializer',
      body: 'var items: list = 1',
      pattern: /Global "items" initializer expected type list, received number/,
      context: /var items: list = 1/,
    },
    {
      label: 'wrong annotated parameter',
      body: `
to add(x: number) -> number => x + 1
when Screen1.Initialize {
  L.Text = join(add("oops"))
}`,
      pattern: /Procedure "add" argument "x" expected type number, received text/,
    },
    {
      label: 'wrong returned value',
      body: `
to name() -> number {
  return "x"
}
when Screen1.Initialize {
  L.Text = "ok"
}`,
      pattern: /Procedure "name" return expected type number, received text/,
    },
    {
      label: 'wrong arrow returned value',
      body: `
to toString(x: text) -> number => x
when Screen1.Initialize {
  L.Text = join(toString("x"))
}`,
      pattern: /Procedure "toString" return expected type number, received text/,
    },
    {
      label: 'missing return for annotated procedure',
      body: `
to label() -> text {
  L.Text = "x"
}`,
      pattern: /Procedure "label" is annotated to return text but has no return value/,
    },
    {
      label: 'unknown type annotation',
      body: 'var items: numbr = []',
      pattern: /Unknown type annotation "numbr".*Did you mean "number"\?/,
      context: null,
    },
  ];
  for (const item of cases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "x") }
${item.body}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        assert.match(err.message, /Screen1\.ai2:\d+:\d+/, item.label);
        if (item.context !== null) {
          assert.match(err.message, /\n\s+\d+ \| /, item.label);
          if (item.context) {
            assert.match(err.message, item.context, item.label);
          }
        }
        return true;
      },
      item.label
    );
  }
});

test('reports nearest-name suggestions and source context for unknown DSL names', async (t) => {
  const cases = [
    {
      label: 'unknown component',
      body: 'Labl.Text = "x"',
      pattern: /Unknown component "Labl".*Did you mean "Label"\?/,
    },
    {
      label: 'unknown property',
      body: 'Label.Txt = "x"',
      pattern: /Unknown property "Txt" on component "Label".*Did you mean "Text"\?/,
    },
    {
      label: 'unknown method',
      body: 'call Store.StorValue("k", 1)',
      pattern: /Unknown method "StorValue" on component "Store".*Did you mean "StoreValue"\?/,
    },
    {
      label: 'unknown event',
      body: 'when Button.Cick { Label.Text = "x" }',
      pattern: /Unknown event "Cick" on component "Button".*Did you mean "Click"\?/,
      topLevel: true,
    },
    {
      label: 'unknown variable',
      body: 'counts = 1',
      pattern: /Unknown variable "counts".*Did you mean "count"\?/,
    },
    {
      label: 'unknown procedure',
      body: 'Label.Text = join(helpr())',
      pattern: /Unknown procedure or builtin "helpr".*Did you mean "helper"\?/,
    },
    {
      label: 'unknown component type',
      body: 'when any Labl.Click { Label.Text = "x" }',
      pattern: /Unknown component type "Labl".*Did you mean "Label"\?/,
      topLevel: true,
    },
  ];
  for (const item of cases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() {
  Label(Name: "Label", Text: "x")
  Button(Name: "Button", Text: "go")
  TinyDB(Name: "Store")
}
var count = 0
to helper() -> "x"
${item.topLevel ? item.body : `when Screen1.Initialize {\n  ${item.body}\n}`}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        assert.match(err.message, /\n\s+\d+ \| /, item.label);
        assert.match(err.message, new RegExp(item.body.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), item.label);
        return true;
      },
      item.label
    );
  }

  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() {
  Label(Name: "Label", Text: "x", Txt: "y")
}
when Screen1.Initialize {
  Label.Text = "ok"
}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(
          err.message,
          /Unknown property "Txt" on component type "Label".*Did you mean "Text"\?/
        );
        return true;
      }
    );
  }
});

test('supports positional, named, mixed, and generic component method arguments', async (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "L", Text: "")
  TinyDB(Name: "Store")
}
when Screen1.Initialize {
  call Store.StoreValue("k0", 0)
  call Store.StoreValue(tag: "k1", valueToStore: 1)
  call Store.StoreValue("k2", valueToStore: 2)
  call Store.StoreValue(valueToStore: 3, tag: "k3")
  L.Text = join(call Store.GetValue(tag: "key", valueIfTagNotThere: "default"))
  call any TinyDB(Store).StoreValue(tag: "k4", valueToStore: 4)
}
`
  );
  const result = await compileTarget(dir);
  assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  const componentMethods = (bky.match(/type="component_method"/g) || []).length;
  assert.equal(componentMethods, 6);
  for (const [tag, value] of [
    ['k1', '1'],
    ['k2', '2'],
    ['k3', '3'],
    ['k4', '4'],
  ]) {
    assert.match(
      bky,
      new RegExp(
        `<value name="ARG0">\\s*<block type="text"[^>]*>\\s*<field name="TEXT">${tag}</field>[\\s\\S]*?` +
          `<value name="ARG1">\\s*<block type="math_number"[^>]*>\\s*<field name="NUM">${value}</field>`
      ),
      `named/mixed argument ${tag} should bind ARG0/ARG1 in descriptor order`
    );
  }
  assert.match(
    bky,
    /<value name="ARG0">\s*<block type="text"[^>]*>\s*<field name="TEXT">key<\/field>[\s\S]*?<value name="ARG1">\s*<block type="text"[^>]*>\s*<field name="TEXT">default<\/field>/
  );
});

test('rejects invalid named component method arguments clearly', async (t) => {
  const cases = [
    {
      label: 'unknown named argument',
      body: 'call Store.StoreValue(taag: "k", valueToStore: 1)',
      pattern: /Unknown argument "taag" for Method "StoreValue" on "Store".*Did you mean "tag"\?/,
    },
    {
      label: 'duplicate named argument',
      body: 'call Store.StoreValue(tag: "a", tag: "b", valueToStore: 1)',
      pattern: /Duplicate argument "tag" for Method "StoreValue" on "Store"/,
    },
    {
      label: 'missing required named argument',
      body: 'call Store.StoreValue(tag: "a")',
      pattern: /Missing required argument\(s\) for Method "StoreValue" on "Store": valueToStore/,
    },
    {
      label: 'positional after named',
      body: 'call Store.StoreValue(tag: "a", 1)',
      pattern: /Positional arguments cannot follow named arguments for Method "StoreValue" on "Store"/,
    },
    {
      label: 'named duplicates positional prefix',
      body: 'call Store.StoreValue("a", tag: "b", valueToStore: 1)',
      pattern: /Argument "tag" is already provided positionally for Method "StoreValue" on "Store"/,
    },
    {
      label: 'named arguments on dictionary method',
      body: 'd.set(key: "a", value: 1)',
      pattern: /Named arguments are only supported for component method calls; Dictionary "\.set" uses positional arguments/,
    },
  ];
  for (const item of cases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() {
  Label(Name: "L", Text: "")
  TinyDB(Name: "Store")
}
var d = dict{}
when Screen1.Initialize {
  ${item.body}
}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        return true;
      },
      item.label
    );
  }
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() { Label(Name: "L", Text: "") }
to bump(x) -> x + 1
when Screen1.Initialize {
  L.Text = join(bump(x: 1))
}
`
  );
  await assert.rejects(
    () => compileTarget(dir),
    /Named arguments are only supported for component method calls/
  );
});

test('emits fill, wrap, and percent dimension helpers in UI and logic', async (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  VerticalArrangement(Name: "Root", Width: fill, Height: wrap) {
    Label(Name: "A", Text: "a", Width: percent(50), Height: percent(100))
    Button(Name: "B", Text: "b", Width: fill, Height: 52)
  }
}
when Screen1.Initialize {
  A.Width = fill
  A.Height = wrap
  A.Width = percent(25)
  A.Height = percent(100)
  B.Width = percent(0)
}
`
  );
  const result = await compileTarget(dir);
  assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
  const parsed = parseScm(fs.readFileSync(path.join(screenDir, 'Screen1.scm'), 'utf8'));
  const components = collectComponents(parsed.formObject.Properties);
  const byName = new Map(components.map((component) => [component.$Name, component]));
  assert.equal(byName.get('Root').Width, '-2');
  assert.equal(byName.get('Root').Height, '-1');
  assert.equal(byName.get('A').Width, '-1050');
  assert.equal(byName.get('A').Height, '-1100');
  assert.equal(byName.get('B').Width, '-2');
  assert.equal(byName.get('B').Height, '52');
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  for (const value of ['-2', '-1', '-1025', '-1100', '-1000']) {
    assert.ok(
      bky.includes(`<field name="NUM">${value}</field>`),
      `logic assignment should emit math_number ${value}`
    );
  }
});

test('preserves variable and procedure names that overlap dimension helpers', async (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "L", Text: "")
}
var fill = 12
to percent(p) -> p
when Screen1.Initialize {
  L.Width = fill
  L.Height = percent(25)
}
`
  );
  const result = await compileTarget(dir);
  assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  assert.match(bky, /<field name="VAR">global fill<\/field>/);
  assert.match(bky, /<field name="PROCNAME">percent<\/field>/);
  assert.equal(bky.includes('<field name="NUM">-1025</field>'), false);
});

test('rejects invalid dimension helper values', async (t) => {
  const uiCases = [
    {
      label: 'UI percentage over 100',
      dsl: 'screen Screen1() { Label(Name: "L", Text: "", Width: percent(101)) }',
      pattern: /percent\(P\) requires an integer percentage from 0 to 100/,
    },
    {
      label: 'UI fractional percentage',
      dsl: 'screen Screen1() { Label(Name: "L", Text: "", Width: percent(50.5)) }',
      pattern: /percent\(P\) requires an integer percentage from 0 to 100/,
    },
    {
      label: 'UI helper on non-dimension property',
      dsl: 'screen Screen1() { Label(Name: "L", Text: fill) }',
      pattern: /Expected a string, number, boolean, or color literal/,
    },
  ];
  for (const item of uiCases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(screenDir, 'Screen1.ai2', item.dsl);
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        return true;
      },
      item.label
    );
  }
  const logicCases = [
    {
      label: 'logic percentage over 100',
      body: 'L.Width = percent(101)',
    },
    {
      label: 'logic non-literal percentage',
      body: 'L.Width = percent(50 + 1)',
    },
  ];
  for (const item of logicCases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
when Screen1.Initialize {
  ${item.body}
}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(
          err.message,
          /percent\(P\) requires an integer percentage from 0 to 100/,
          item.label
        );
        return true;
      },
      item.label
    );
  }
});

test('keeps returns inside structured if branches rejected', async (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() { Label(Name: "L", Text: "") }
to classify(x) {
  if x > 0 {
    return 1
  } else {
    return 0
  }
}
`
  );
  await assert.rejects(
    () => compileTarget(dir),
    /return inside control flow is not supported; place return as the final statement of procedure "classify"/
  );
});

test('generic any component expressions respect lexical shadowing of component names', async (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "Display", Text: "x")
}
to readText(Display) -> any Label(Display).Text
when Screen1.Initialize {
  Display.Text = readText("x")
}
`
  );
  const result = await compileTarget(dir);
  assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  assert.match(
    bky,
    /is_generic="true"[\s\S]*?<value name="COMPONENT">[\s\S]*?type="lexical_variable_get"[\s\S]*?<field name="VAR">Display<\/field>/
  );
  assert.ok(!bky.includes('type="component_component_block"'));
});

test('rejects non-integer literal indices and supports postfix indexing on literals', async (t) => {
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
var items = [1, 2]
when Screen1.Initialize {
  L.Text = join(items[1.5])
}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      /index 1\.5 is invalid: App Inventor list\/string positions are 1-based/
    );
  }
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
when Screen1.Initialize {
  L.Text = "abc"[1]
  L.Text = ("abc")[1]
}
`
    );
    const result = await compileTarget(dir);
    assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
    const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
    assert.equal((bky.match(/type="text_segment"/g) || []).length, 2);
    assert.match(
      bky,
      /type="text_segment"[\s\S]*?<field name="TEXT">abc<\/field>/
    );
  }
});

test('dict.get omits NOTFOUND for one argument and keeps it for two', async (t) => {
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
var d = dict{"a": 1}
when Screen1.Initialize {
  L.Text = join(d.get("a"))
}
`
    );
    const result = await compileTarget(dir);
    assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
    const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
    assert.match(bky, /type="dictionaries_lookup"/);
    assert.ok(!bky.includes('<value name="NOTFOUND">'));
  }
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
var d = dict{"a": 1}
when Screen1.Initialize {
  L.Text = join(d.get("a", 0))
}
`
    );
    const result = await compileTarget(dir);
    assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
    const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
    assert.match(bky, /<value name="NOTFOUND">/);
  }
});

test('rejects break outside loops and nested returns in for-range loops', async (t) => {
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
when Screen1.Initialize {
  break
}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      /"break" is only allowed inside a loop \(forrange, foreach, or while\)/
    );
  }
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
when Screen1.Initialize {
  while true {
    break
  }
}
`
    );
    const result = await compileTarget(dir);
    assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
    const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
    assert.match(bky, /type="controls_break"/);
  }
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
to loopReturn() {
  for i from 1 to 2 {
    return i
  }
}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      /return inside control flow is not supported; place return as the final statement of procedure "loopReturn"/
    );
  }
});

test('rejects declarations and component names that shadow builtins or keywords', async (t) => {
  const cases = [
    {
      label: 'procedure length',
      dsl: 'screen Screen1() { Label(Name: "L") }\nto length() -> 1\n',
      pattern: /Procedure name "length" is reserved/,
    },
    {
      label: 'procedure join',
      dsl: 'screen Screen1() { Label(Name: "L") }\nto join() -> 1\n',
      pattern: /Procedure name "join" is reserved/,
    },
    {
      label: 'global dict',
      dsl: 'screen Screen1() { Label(Name: "L") }\nvar dict = 1\n',
      pattern: /Global variable name "dict" is reserved/,
    },
    {
      label: 'global any',
      dsl: 'screen Screen1() { Label(Name: "L") }\nvar any = 1\n',
      pattern: /Global variable name "any" is reserved/,
    },
    {
      label: 'component length',
      dsl: 'screen Screen1() { Label(Name: "length") }\n',
      pattern: /Component name "length" is reserved/,
    },
  ];
  for (const item of cases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(screenDir, 'Screen1.ai2', item.dsl);
    await assert.rejects(() => compileTarget(dir), item.pattern, item.label);
  }
});

test('rejects XML 1.0 control characters in strings while allowing tab/LF/CR', async (t) => {
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
when Screen1.Initialize {
  L.Text = "bad\\u0001"
}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, /Invalid XML character U\+0001 in string literal/);
        assert.match(err.message, /Screen1\.ai2:\d+:\d+/);
        return true;
      }
    );
  }
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
when Screen1.Initialize {
  L.Text = "ok\\t\\n\\r"
}
`
    );
    const result = await compileTarget(dir);
    assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
    const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
    assert.ok(bky.includes('ok\t\n&#13;'));
  }
});

test('raw_xml self-closing statements can be followed by another statement', async (t) => {
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
when Screen1.Initialize {
  raw_xml """<block type="controls_if" id="raw_self"/>"""
  L.Text = "after"
}
`
    );
    const result = await compileTarget(dir);
    assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
    const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
    assert.match(bky, /<block type="controls_if" id="raw_self">\s*<next>/);
    assert.match(bky, /<field name="TEXT">after<\/field>/);
    assert.match(bky, /<\/next>\s*<\/block>/);
  }
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
when Screen1.Initialize {
  raw_xml """<block type="controls_if" id="raw_bad">"""
  L.Text = "after"
}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, /raw_xml must be a <block> element when followed/);
        assert.match(err.message, /Screen1\.ai2:\d+:\d+/);
        return true;
      }
    );
  }
});

test('preflight accepts color_split_color without requiring a mutation', () => {
  assert.equal(MUTATION_REQUIRED_BLOCKS.has('color_split_color'), false);
  assert.equal(MUTATION_REQUIRED_BLOCKS.has('text_contains'), true);
  assert.doesNotThrow(() =>
    preflightBkyXml(
      '<xml xmlns="https://developers.google.com/blockly/xml">' +
        '<block type="color_split_color" id="c1">' +
        '<value name="COLOR"><block type="math_number" id="n1">' +
        '<field name="NUM">1</field></block></value>' +
        '</block></xml>'
    )
  );
});

test('emits native list, dictionary, text, math, color, control, higher-order, all-component, and procedure blocks', async (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "L", Text: "")
  Button(Name: "B", Text: "go")
}
var items = [1, 2, 3]
var d = dict{"a": 1}
var s = ""
var n = 0
to helper() {
  L.Text = "h"
}
to other() {
  L.Text = "o"
}
when Screen1.Initialize {
  helper()
  s = join(pickRandom(items), randomItem(items))
  n = positionIn(1, items)
  n = indexInList(1, items)
  if isList(items) {
    items = sortList(items)
    items = sort(items)
  }
  items = butFirst(items)
  items = butLast(items)
  items = sliceList(items, 1, 2)
  items = slice(items, 1, 2)
  s = join(lookupInPairs("a", items))
  s = join(lookupInPairs("a", items, "missing"))
  s = join(joinWithSeparator(",", items))
  d = alistToDict([["a", 1]])
  d = pairsToDict([["a", 1]])
  items = dictToAlist(d)
  if isDict(d) {
    n = n + 1
  }
  s = join(recursiveLookup(["a"], d))
  s = join(recursiveLookup(["a"], d, "nf"))
  recursiveSet(["a"], d, 2)
  items = walkTree(["a"], d)
  items = walkAll()
  combineDicts(d, d)
  mergeDicts(d, d)
  s = multilineText("line1\\nline2\\tend")
  s = replaceMappings(d, s)
  s = replaceMappings(d, s, "DICTIONARY_ORDER")
  s = obfuscatedText("secret", "confounder")
  n = bitAnd(1, 2, 3)
  n = bitOr(1, 2)
  n = bitXor(1, 2, 3)
  n = radiansToDegrees(1)
  n = degreesToRadians(1)
  s = decToHex(10)
  n = hexToDec("FF")
  s = decToBin(10)
  n = binToDec("101")
  items = modeOfList(items)
  n = average(items)
  n = geometricMean(items)
  n = standardDeviation(items)
  n = standardError(items)
  if isNumber("3") {
    n = n + 1
  }
  if isNumber("FF", "HEXADECIMAL") {
    n = n + 1
  }
  items = splitColor("#FF0000")
  n = choose(true, 1, 2)
  items = allComponents("Label")
  items = everyComponent("Button")
  items = mapList(items, "x", x + 1)
  items = listMap(items, "x", x + 1)
  items = filterList(items, "x", x > 1)
  items = listFilter(items, "x", x > 1)
  n = reduceList(items, 0, "x", "acc", acc + x)
  n = listReduce(items, 0, "x", "acc", acc + x)
  items = sortListBy(items, "a", "b", a < b)
  items = sortListKey(items, "x", x)
  n = minListBy(items, "a", "b", a < b)
  n = maxListBy(items, "a", "b", a < b)
  runAfterPeriod(100, procedureRef("helper", true))
  runInBackground(procedureRef("helper", true))
  runInBackground(procedureRef("helper", true), procedureRef("other", false))
}
`
  );

  const result = await compileTarget(dir);
  assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  const count = (type) => (bky.match(new RegExp(`type="${type}"`, 'g')) || []).length;
  const blockTypes = [
    'lists_pick_random_item',
    'lists_position_in',
    'lists_is_list',
    'lists_sort',
    'lists_but_first',
    'lists_but_last',
    'lists_slice',
    'lists_lookup_in_pairs',
    'lists_join_with_separator',
    'dictionaries_alist_to_dict',
    'dictionaries_dict_to_alist',
    'dictionaries_is_dict',
    'dictionaries_recursive_lookup',
    'dictionaries_recursive_set',
    'dictionaries_walk_tree',
    'dictionaries_walk_all',
    'dictionaries_combine_dicts',
    'text_multiline_text',
    'text_replace_mappings',
    'obfuscated_text',
    'math_bitwise',
    'math_convert_angles',
    'math_convert_number',
    'math_mode_of_list',
    'math_on_list2',
    'math_is_a_number',
    'color_split_color',
    'controls_choose',
    'component_all_component_block',
    'lists_map',
    'lists_filter',
    'lists_reduce',
    'lists_sort_comparator',
    'lists_sort_key',
    'lists_minimum_value',
    'lists_maximum_value',
    'procedures_getWithDropdown',
    'procedures_getWithName',
    'controls_run_after_period',
    'controls_run_in_background',
  ];
  for (const type of blockTypes) {
    assert.ok(count(type) > 0, `compiled .bky is missing type="${type}"`);
  }
  assert.equal(count('lists_pick_random_item'), 2);
  assert.equal(count('lists_sort'), 2);
  assert.equal(count('lists_slice'), 2);
  assert.equal(count('component_all_component_block'), 2);
  assert.equal(count('procedures_getWithDropdown'), 3);
  assert.equal(count('procedures_getWithName'), 1);
  assert.equal(count('controls_run_in_background'), 2);
  assert.equal(count('lists_lookup_in_pairs'), 2);
  assert.equal((bky.match(/<value name="NOTFOUND">/g) || []).length, 2);
  assert.match(bky, /<field name="OP">LONGEST_STRING_FIRST<\/field>/);
  assert.match(bky, /<field name="OP">DICTIONARY_ORDER<\/field>/);
  assert.match(bky, /<field name="TEXT">line1\nline2\tend<\/field>/);
  assert.match(bky, /<block type="obfuscated_text"[^>]*>\s*<mutation confounder="confounder" \/>\s*<field name="TEXT">secret<\/field>/);
  assert.match(bky, /<block type="math_bitwise"[^>]*>\s*<mutation items="3" \/>\s*<field name="OP">BITAND<\/field>/);
  assert.match(bky, /<block type="math_bitwise"[^>]*>\s*<mutation items="2" \/>\s*<field name="OP">BITIOR<\/field>/);
  assert.match(bky, /<block type="math_bitwise"[^>]*>\s*<mutation items="3" \/>\s*<field name="OP">BITXOR<\/field>/);
  assert.match(bky, /<field name="OP">RADIANS_TO_DEGREES<\/field>/);
  assert.match(bky, /<field name="OP">DEGREES_TO_RADIANS<\/field>/);
  assert.match(bky, /<field name="OP">DEC_TO_HEX<\/field>/);
  assert.match(bky, /<field name="OP">HEX_TO_DEC<\/field>/);
  assert.match(bky, /<field name="OP">DEC_TO_BIN<\/field>/);
  assert.match(bky, /<field name="OP">BIN_TO_DEC<\/field>/);
  assert.match(bky, /<field name="OP">AVG<\/field>/);
  assert.match(bky, /<field name="OP">GM<\/field>/);
  assert.match(bky, /<field name="OP">SD<\/field>/);
  assert.match(bky, /<field name="OP">SE<\/field>/);
  assert.match(bky, /<block type="math_is_a_number"[^>]*>\s*<field name="OP">NUMBER<\/field>/);
  assert.match(bky, /<block type="math_is_a_number"[^>]*>\s*<field name="OP">HEXADECIMAL<\/field>/);
  assert.match(bky, /<block type="component_all_component_block"[^>]*>\s*<mutation component_type="Label" \/>\s*<field name="COMPONENT_TYPE_SELECTOR">Label<\/field>/);
  assert.match(bky, /<block type="component_all_component_block"[^>]*>\s*<mutation component_type="Button" \/>\s*<field name="COMPONENT_TYPE_SELECTOR">Button<\/field>/);
  assert.match(bky, /<field name="VAR">x<\/field>/);
  assert.match(bky, /<field name="VAR1">a<\/field>/);
  assert.match(bky, /<field name="VAR2">b<\/field>/);
  assert.match(bky, /<field name="VAR1">x<\/field>/);
  assert.match(bky, /<field name="VAR2">acc<\/field>/);
  assert.match(bky, /<value name="TO">/);
  assert.match(bky, /<value name="TEST">/);
  assert.match(bky, /<value name="COMBINE">/);
  assert.match(bky, /<value name="COMPARE">/);
  assert.match(bky, /<value name="KEY">/);
  assert.match(bky, /<block type="lists_map"[^>]*>\s*<field name="VAR">x<\/field>[\s\S]*?<field name="VAR">x<\/field>/);
  assert.match(
    bky,
    /<mutation component_type="Form" is_generic="false" instance_name="Screen1" event_name="Initialize" \/>/
  );
  assert.match(bky, /<block type="procedures_getWithDropdown"[^>]*>\s*<field name="PROCNAME">helper<\/field>/);
  assert.match(bky, /<block type="procedures_getWithName"[^>]*>\s*<value name="PROCEDURENAME">\s*<block type="text"[^>]*>\s*<field name="TEXT">other<\/field>/);
  assert.match(bky, /<block type="controls_run_after_period"[^>]*>\s*<value name="MILLIS">[\s\S]*?<value name="PROCEDURE">/);
  assert.match(bky, /<block type="controls_run_in_background"[^>]*>\s*<value name="PROCEDURE">/);
  assert.match(bky, /<value name="CALLBACK">/);

  const validated = runCli(['validate', dir]);
  assert.equal(validated.status, 0, validated.stderr + validated.stdout);
  const generated = runCli(['generate-yail', dir]);
  assert.equal(generated.status, 0, generated.stderr + generated.stdout);
});

test('supports for-each-dict and generic any component events', async (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "L", Text: "")
  Button(Name: "B", Text: "go")
  Web(Name: "W")
}
var d = dict{"a": 1}
when Screen1.Initialize {
  for each k, v in d {
    L.Text = join(k, v)
  }
}
when any Button.Click {
  L.Text = join(component, notAlreadyHandled)
}
when any Web.GotText(c, h, url, code, responseType, responseContent) {
  L.Text = join(c, h, url, code, responseType, responseContent)
}
`
  );
  const result = await compileTarget(dir);
  assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  assert.match(
    bky,
    /<block type="controls_for_each_dict"[^>]*>\s*<field name="KEY">k<\/field>\s*<field name="VALUE">v<\/field>\s*<value name="DICT">[\s\S]*?<statement name="DO">/
  );
  assert.match(
    bky,
    /<block type="controls_for_each_dict"[\s\S]*?<field name="VAR">k<\/field>[\s\S]*?<field name="VAR">v<\/field>/
  );
  assert.match(
    bky,
    /<block type="component_event"[^>]*>\s*<mutation component_type="Button" is_generic="true" event_name="Click" \/>\s*<statement name="DO">[\s\S]*?<field name="VAR">component<\/field>[\s\S]*?<field name="VAR">notAlreadyHandled<\/field>/
  );
  assert.match(
    bky,
    /<block type="component_event"[^>]*>\s*<mutation component_type="Web" is_generic="true" event_name="GotText" \/>\s*<statement name="DO">[\s\S]*?<field name="VAR">component<\/field>[\s\S]*?<field name="VAR">notAlreadyHandled<\/field>[\s\S]*?<field name="VAR">url<\/field>[\s\S]*?<field name="VAR">responseCode<\/field>[\s\S]*?<field name="VAR">responseType<\/field>[\s\S]*?<field name="VAR">responseContent<\/field>/
  );
  assert.ok(!bky.includes('instance_name="W"'));
  assert.ok(!bky.includes('<field name="COMPONENT_SELECTOR">W</field>'));
});

test('emits math_number_radix fields for all radix modes', async (t) => {
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() { Label(Name: "L", Text: "") }
var n = 0
when Screen1.Initialize {
  n = numberFromRadix("FF", "HEX")
  n = numberFromRadix(10, "DEC")
  n = numberFromRadix("101", "BIN")
  n = numberFromRadix("17", "OCT")
  n = numberRadix(-5, "DEC")
}
`
  );
  const result = await compileTarget(dir);
  assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  assert.match(bky, /<block type="math_number_radix"[^>]*>\s*<field name="OP">HEX<\/field>\s*<field name="NUM">FF<\/field>/);
  assert.match(bky, /<block type="math_number_radix"[^>]*>\s*<field name="OP">DEC<\/field>\s*<field name="NUM">10<\/field>/);
  assert.match(bky, /<block type="math_number_radix"[^>]*>\s*<field name="OP">BIN<\/field>\s*<field name="NUM">101<\/field>/);
  assert.match(bky, /<block type="math_number_radix"[^>]*>\s*<field name="OP">OCT<\/field>\s*<field name="NUM">17<\/field>/);
  assert.match(bky, /<block type="math_number_radix"[^>]*>\s*<field name="OP">DEC<\/field>\s*<field name="NUM">-5<\/field>/);
  const validated = runCli(['validate', dir]);
  assert.equal(validated.status, 0, validated.stderr + validated.stdout);
  const generated = runCli(['generate-yail', dir]);
  assert.equal(generated.status, 0, generated.stderr + generated.stdout);
});

test('rejects invalid new-builtin modes, input forms, names, and statement/value misuse', async (t) => {
  const { dir, screenDir } = makeProject(t);
  const base = `
screen Screen1() { Label(Name: "L", Text: "") }
var items = [1, 2, 3]
var d = dict{"a": 1}
var s = ""
var n = 0
to helper() { L.Text = "h" }
when Screen1.Initialize {
  %BODY%
}
`;
  const cases = [
    {
      label: 'invalid replaceMappings mode',
      body: 's = replaceMappings(d, s, "EARLIEST_OCCURRENCE")',
      pattern: /has invalid mode "EARLIEST_OCCURRENCE"/,
    },
    {
      label: 'invalid isNumber mode',
      body: 's = join(isNumber("3", "DECIMAL"))',
      pattern: /has invalid mode "DECIMAL"/,
    },
    {
      label: 'invalid radix mode',
      body: 'n = numberFromRadix("10", "BAD")',
      pattern: /has invalid radix mode "BAD"/,
    },
    {
      label: 'non-literal multiline text',
      body: 's = multilineText(s)',
      pattern: /requires the text argument to be a string literal/,
    },
    {
      label: 'non-literal obfuscated text',
      body: 's = obfuscatedText(s, "c")',
      pattern: /requires the text argument to be a string literal/,
    },
    {
      label: 'non-literal obfuscated confounder',
      body: 's = obfuscatedText("x", s)',
      pattern: /requires the confounder argument to be a string literal/,
    },
    {
      label: 'empty confounder',
      body: 's = obfuscatedText("x", "")',
      pattern: /requires the confounder argument to be non-empty/,
    },
    {
      label: 'non-literal radix value',
      body: 'n = numberFromRadix(s, "HEX")',
      pattern: /requires a literal string of HEX digits/,
    },
    {
      label: 'invalid radix digits',
      body: 'n = numberFromRadix("1G", "HEX")',
      pattern: /requires a literal string of HEX digits/,
    },
    {
      label: 'invalid DEC radix text',
      body: 'n = numberFromRadix("not-a-number", "DEC")',
      pattern: /requires a literal number or numeric string/,
    },
    {
      label: 'non-string lambda variable name',
      body: 'items = mapList(items, 5, 1)',
      pattern: /requires the item variable name to be a string literal/,
    },
    {
      label: 'missing lambda variable name',
      body: 'items = mapList(items, "x")',
      pattern: /expects 3 argument\(s\), got 2/,
    },
    {
      label: 'duplicate reduce variable names',
      body: 'n = reduceList(items, 0, "x", "x", x)',
      pattern: /requires distinct item and accumulator variable names/,
    },
    {
      label: 'duplicate comparator variable names',
      body: 'items = sortListBy(items, "a", "a", a < a)',
      pattern: /requires distinct variable names/,
    },
    {
      label: 'unresolved lambda body variable',
      body: 'items = mapList(items, "x", y + 1)',
      pattern: /Unknown variable or component "y"/,
    },
    {
      label: 'combineDicts as value',
      body: 's = join(combineDicts(d, d))',
      pattern: /is a statement and cannot be used as an expression/,
    },
    {
      label: 'mergeDicts alias as value',
      body: 's = join(mergeDicts(d, d))',
      pattern: /is a statement and cannot be used as an expression/,
    },
    {
      label: 'recursiveSet as value',
      body: 's = join(recursiveSet(["a"], d, 1))',
      pattern: /is a statement and cannot be used as an expression/,
    },
    {
      label: 'runAfterPeriod as value',
      body: 's = join(runAfterPeriod(100, procedureRef("helper")))',
      pattern: /is a statement and cannot be used as an expression/,
    },
    {
      label: 'runInBackground as value',
      body: 's = join(runInBackground(procedureRef("helper")))',
      pattern: /is a statement and cannot be used as an expression/,
    },
    {
      label: 'unknown allComponents type',
      body: 'items = allComponents("NoSuchType")',
      pattern: /references unknown component type "NoSuchType"/,
    },
    {
      label: 'non-literal allComponents type',
      body: 'items = allComponents(s)',
      pattern: /requires the component type argument to be a string literal/,
    },
    {
      label: 'unknown procedureRef procedure',
      body: 'runInBackground(procedureRef("missing"))',
      pattern: /references unknown procedure "missing"/,
    },
    {
      label: 'slice start validation',
      body: 'items = sliceList(items, 0, 2)',
      pattern: /List slice start index 0 is invalid/,
    },
    {
      label: 'slice end validation',
      body: 'items = slice(items, 1, 0)',
      pattern: /List slice end index 0 is invalid/,
    },
  ];
  for (const item of cases) {
    writeFile(screenDir, 'Screen1.ai2', base.replace('%BODY%', item.body));
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        assert.match(err.message, /Screen1\.ai2:\d+:\d+/, item.label);
        return true;
      },
      item.label
    );
  }

  const eventCases = [
    {
      label: 'unknown generic component type',
      source: 'when any NoSuchComponent.Click { L.Text = "x" }',
      pattern: /Unknown component type "NoSuchComponent"/,
    },
    {
      label: 'unknown generic event',
      source: 'when any Label.NotAnEvent { L.Text = "x" }',
      pattern: /Unknown event "NotAnEvent" on component type "Label"/,
    },
    {
      label: 'generic event parameter arity',
      source: 'when any Button.Click(c) { L.Text = "x" }',
      pattern: /Event "any Button\.Click" expects 2 parameter\(s\)/,
    },
    {
      label: 'duplicate for-each-dict names',
      source: 'when B.Click { for each k, k in d { L.Text = join(k) } }',
      pattern: /Duplicate loop variable name "k"/,
    },
  ];
  for (const item of eventCases) {
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() {
  Label(Name: "L", Text: "")
  Button(Name: "B", Text: "go")
}
var d = dict{"a": 1}
when Screen1.Initialize {
  L.Text = "init"
}
${item.source}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        assert.match(err.message, /Screen1\.ai2:\d+:\d+/, item.label);
        return true;
      },
      item.label
    );
  }
});

test('lexer rejects unknown string escapes and preserves documented escapes', () => {
  const invalid = [
    [String.raw`"C:\Users\name"`, 'U'],
    [String.raw`"a\qb"`, 'q'],
    [String.raw`"lib\helper.ai2"`, 'h'],
  ];
  for (const [source, escaped] of invalid) {
    assert.throws(
      () => tokenize(source, 'escape.ai2'),
      (err) => {
        assert.equal(err.name, 'DslError');
        assert.match(err.message, /escape\.ai2:1:\d+/);
        assert.ok(
          err.message.includes(`Unsupported escape sequence "\\${escaped}"`),
          err.message
        );
        return true;
      },
      source
    );
  }
  const tokens = tokenize(
    String.raw`"a\n\r\t\\\"\'\u0041"`,
    'escape.ai2'
  );
  assert.equal(tokens[0].type, 'STRING');
  assert.equal(tokens[0].value, 'a\n\r\t\\"\'A');
  assert.throws(
    () => tokenize(String.raw`"\0"`, 'escape.ai2'),
    /Invalid XML character U\+0000 in string literal/
  );
});

test('rejects wrong literal and expression types in logic property assignments', async (t) => {
  const cases = [
    {
      label: 'number to boolean',
      body: 'L.Visible = 1',
      pattern: /Property "Visible" expects a boolean value.*received number/,
    },
    {
      label: 'boolean to number',
      body: 'L.FontSize = true',
      pattern: /Property "FontSize" expects a numeric value.*received boolean/,
    },
    {
      label: 'boolean to text',
      body: 'L.Text = true',
      pattern: /Property "Text" expects a text value.*received boolean/,
    },
    {
      label: 'boolean to color',
      body: 'L.TextColor = true',
      pattern: /Property "TextColor" expects a color value.*boolean/,
    },
    {
      label: 'boolean to dimension',
      body: 'L.Width = true',
      pattern: /Property "Width" expects a numeric value.*received boolean/,
    },
    {
      label: 'boolean expression to number',
      body: 'L.FontSize = "1" == "1"',
      pattern: /Property "FontSize" expects a numeric value.*received boolean/,
    },
  ];
  for (const item of cases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() {
  Label(Name: "L", Text: "x")
}
when Screen1.Initialize {
  ${item.body}
}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        assert.match(err.message, /Screen1\.ai2:\d+:\d+/, item.label);
        return true;
      },
      item.label
    );
  }
});

test('validates component-typed UI and logic properties without component: editor types', async (t) => {
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() {
  Ev3Motors(Name: "Motors", BluetoothClient: "BT")
  BluetoothClient(Name: "BT")
  TinyDB(Name: "DB")
  Label(Name: "L", Text: "x")
  Chart(Name: "Chart1") {
    ChartData2D(Name: "Data1", Source: "DB")
  }
}
when Screen1.Initialize {
  Motors.BluetoothClient = BT
  Motors.BluetoothClient = "BT"
}
`
    );
    const result = await compileTarget(dir);
    assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
    const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
    assert.match(
      bky,
      /component_type="BluetoothClient"[\s\S]*?instance_name="BT"/
    );
    assert.match(
      bky,
      /<block type="component_component_block"[\s\S]*?instance_name="BT"/
    );
  }

  const invalidCases = [
    {
      label: 'UI legacy component property wrong type',
      source: `
screen Screen1() {
  Ev3Motors(Name: "Motors", BluetoothClient: "L")
  Label(Name: "L", Text: "x")
}
`,
      pattern:
        /Property "BluetoothClient" on Ev3Motors must reference a component of type BluetoothClient, but "L" is type Label/,
    },
    {
      label: 'UI legacy component property unknown',
      source: `
screen Screen1() {
  Ev3Motors(Name: "Motors", BluetoothClient: "Nope")
}
`,
      pattern: /Property "BluetoothClient" on Ev3Motors references unknown component "Nope"/,
    },
    {
      label: 'UI chart data source unknown',
      source: `
screen Screen1() {
  TinyDB(Name: "DB")
  Chart(Name: "Chart1") {
    ChartData2D(Name: "Data1", Source: "Nope")
  }
}
`,
      pattern: /Property "Source" on ChartData2D references unknown component "Nope"/,
    },
    {
      label: 'logic legacy component property wrong type',
      source: `
screen Screen1() {
  Ev3Motors(Name: "Motors")
  BluetoothClient(Name: "BT")
  Label(Name: "L", Text: "x")
}
when Screen1.Initialize {
  Motors.BluetoothClient = L
}
`,
      pattern:
        /Property "BluetoothClient" on Ev3Motors must reference a component of type BluetoothClient, but "L" is type Label/,
    },
    {
      label: 'logic legacy component property unknown string',
      source: `
screen Screen1() {
  Ev3Motors(Name: "Motors")
  BluetoothClient(Name: "BT")
}
when Screen1.Initialize {
  Motors.BluetoothClient = "Nope"
}
`,
      pattern: /Property "BluetoothClient" on Ev3Motors references unknown component "Nope"/,
    },
    {
      label: 'logic legacy component property non-component expression',
      source: `
screen Screen1() {
  Ev3Motors(Name: "Motors")
  BluetoothClient(Name: "BT")
}
when Screen1.Initialize {
  Motors.BluetoothClient = 1
}
`,
      pattern: /Property "BluetoothClient" on Ev3Motors expects a component reference.*received number/,
    },
  ];
  for (const item of invalidCases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(screenDir, 'Screen1.ai2', item.source);
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        return true;
      },
      item.label
    );
  }
});

test('emitted .bky preserves CR, LF, and tab in fields and mutation attributes', async (t) => {
  const { JSDOM } = require('jsdom');
  const { dir, screenDir } = makeProject(t);
  writeFile(
    screenDir,
    'Screen1.ai2',
    `
screen Screen1() {
  Label(Name: "L", Text: "")
}
var stored = obfuscatedText("line1\\rline2\\nline3\\ttab", "conf\\t\\r\\nounder")
when Screen1.Initialize {
  L.Text = "field\\r\\n\\ttab"
}
`
  );
  const result = await compileTarget(dir);
  assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
  const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
  assert.ok(bky.includes('&#13;'));
  assert.ok(bky.includes('&#9;'));
  assert.ok(bky.includes('&#10;'));

  const dom = new JSDOM(bky, { contentType: 'text/xml' });
  const doc = dom.window.document;
  const field = doc.querySelector(
    'block[type="obfuscated_text"] > field[name="TEXT"]'
  );
  assert.ok(field, 'missing obfuscated_text TEXT field');
  assert.equal(field.textContent, 'line1\rline2\nline3\ttab');
  const mutation = field.parentElement.querySelector('mutation');
  assert.ok(mutation, 'missing obfuscated_text mutation');
  assert.equal(mutation.getAttribute('confounder'), 'conf\t\r\nounder');
  const textFields = [...doc.querySelectorAll('block[type="text"] > field[name="TEXT"]')];
  assert.ok(
    textFields.some((item) => item.textContent === 'field\r\n\ttab'),
    'plain text field did not survive XML parsing'
  );
});

test('rejects reserved event aliases and loop variables', async (t) => {
  const cases = [
    {
      label: 'event alias keyword',
      source: 'when W.GotText(if, code, type, content) { L.Text = "x" }',
      pattern: /Local variable name "if" is reserved/,
    },
    {
      label: 'event alias builtin',
      source: 'when W.GotText(url, code, responseType, join) { L.Text = "x" }',
      pattern: /Local variable name "join" is reserved/,
    },
    {
      label: 'for-each keyword',
      source:
        'when Screen1.Initialize { for each if in [1, 2] { L.Text = join(if) } }',
      pattern: /Local variable name "if" is reserved/,
    },
    {
      label: 'for-each builtin',
      source:
        'when Screen1.Initialize { for each length in [1, 2] { L.Text = join(length) } }',
      pattern: /Local variable name "length" is reserved/,
    },
    {
      label: 'for-each-dict value keyword',
      source:
        'when Screen1.Initialize { for each k, if in dict{"a": 1} { L.Text = join(k, if) } }',
      pattern: /Local variable name "if" is reserved/,
    },
    {
      label: 'for-range keyword',
      source:
        'when Screen1.Initialize { for if from 1 to 2 { L.Text = join(if) } }',
      pattern: /Local variable name "if" is reserved/,
    },
  ];
  for (const item of cases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() {
  Label(Name: "L", Text: "")
  Web(Name: "W")
}
${item.source}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        assert.match(err.message, /Screen1\.ai2:\d+:\d+/, item.label);
        return true;
      },
      item.label
    );
  }
});

test('type inference covers CSV aliases and indexing', async (t) => {
  const invalid = [
    {
      label: 'toCsvRow return type',
      body: 'var row: number = toCsvRow([1, 2])',
      pattern: /Global "row" initializer expected type number, received text/,
    },
    {
      label: 'toCsvTable return type',
      body: 'var table: number = toCsvTable([[1, 2]])',
      pattern: /Global "table" initializer expected type number, received text/,
    },
    {
      label: 'fromCsvRow return type',
      body: 'var row: text = fromCsvRow("a,b")',
      pattern: /Global "row" initializer expected type text, received list/,
    },
    {
      label: 'fromCsvTable return type',
      body: 'var table: text = fromCsvTable("a,b")',
      pattern: /Global "table" initializer expected type text, received list/,
    },
    {
      label: 'text index return type',
      body: 'var ch: number = "abc"[1]',
      pattern: /Global "ch" initializer expected type number, received text/,
    },
  ];
  for (const item of invalid) {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
${item.body}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        return true;
      },
      item.label
    );
  }
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
var ch: text = "abc"[1]
var item: number = [1, 2][1]
when Screen1.Initialize {
  L.Text = join(ch, item)
}
`
    );
    const result = await compileTarget(dir);
    assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
    const bky = fs.readFileSync(path.join(screenDir, 'Screen1.bky'), 'utf8');
    assert.match(bky, /type="text_segment"/);
    assert.match(bky, /type="lists_select_item"/);
  }
});

test('rejects malformed statement and top-level raw_xml before writing output', async (t) => {
  const cases = [
    {
      label: 'statement non-block root',
      declaration: `
when Screen1.Initialize {
  raw_xml """<field name="X">oops</field>"""
}
`,
      pattern: /raw_xml must be a single well-formed <block> root element.*found <field>/,
    },
    {
      label: 'top-level non-block root',
      declaration: 'raw_xml """<not-a-block/>"""\n',
      pattern: /raw_xml must be a single well-formed <block> root element.*found <not-a-block>/,
    },
    {
      label: 'statement mismatched tags',
      declaration: `
when Screen1.Initialize {
  raw_xml """<block type="math_number"><field name="NUM">1</block>"""
}
`,
      pattern: /raw_xml must be a single well-formed <block> root element.*mismatched closing tag/,
    },
    {
      label: 'top-level multiple roots',
      declaration:
        'raw_xml """<block type="math_number"/><block type="text"/>"""\n',
      pattern: /raw_xml must be a single well-formed <block> root element.*multiple root elements/,
    },
  ];
  for (const item of cases) {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
${item.declaration}
`
    );
    await assert.rejects(
      () => compileTarget(dir),
      (err) => {
        assert.match(err.message, item.pattern, item.label);
        assert.match(err.message, /Screen1\.ai2:\d+:\d+/, item.label);
        return true;
      },
      item.label
    );
    assert.equal(fs.existsSync(path.join(screenDir, 'Screen1.scm')), false, item.label);
    assert.equal(fs.existsSync(path.join(screenDir, 'Screen1.bky')), false, item.label);
  }
  {
    const { dir, screenDir } = makeProject(t);
    writeFile(
      screenDir,
      'Screen1.ai2',
      `
screen Screen1() { Label(Name: "L", Text: "") }
to rawValue() -> raw_xml """<block type="math_number"><field name="NUM">7</field></block>"""
when Screen1.Initialize {
  L.Text = join(rawValue())
}
`
    );
    const result = await compileTarget(dir);
    assert.equal(result.ok, true, JSON.stringify(result.validation.errors));
  }
});
