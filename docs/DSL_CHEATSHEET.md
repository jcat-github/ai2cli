# ai2cli `.ai2` DSL Cheatsheet

Compact reference for authoring `.ai2` screens and running the common CLI
workflow. For full syntax, merge rules, error rules, and examples see
[`DSL_GUIDE.md`](DSL_GUIDE.md). For exact `.scm`/`.bky` schemas see
[`AUTHORING_GUIDE.md`](AUTHORING_GUIDE.md). For Companion details see
[`COMPANION_PROTOCOL.md`](COMPANION_PROTOCOL.md).

## Commands

```sh
# Compile .ai2 source into canonical .scm/.bky, then validate + lint
node bin/ai2cli.js compile <project-dir | file.ai2> --strict

# Canonically format .ai2 sources (or check without writing)
node bin/ai2cli.js fmt <project-dir | file.ai2>
node bin/ai2cli.js fmt <project-dir | file.ai2> --check

# Inspect without reading raw JSON/XML
node bin/ai2cli.js tree <project-dir | .scm>
node bin/ai2cli.js tree <project-dir> --summary
node bin/ai2cli.js tree <project-dir> --screen Screen1 --depth 2 --no-props
node bin/ai2cli.js tree <project-dir> --json

# Component metadata / templates
node bin/ai2cli.js describe Button
node bin/ai2cli.js describe Button --dsl
node bin/ai2cli.js describe Button --no-snippets

# Validate and lint
node bin/ai2cli.js validate <project-dir> --strict
node bin/ai2cli.js validate <project-dir> --json
node bin/ai2cli.js validate <project-dir> --quiet
node bin/ai2cli.js lint <project-dir> --strict
node bin/ai2cli.js lint <project-dir> --json
node bin/ai2cli.js lint <project-dir> --quiet

# Generate YAIL (writes a .yail file unless --out is given)
node bin/ai2cli.js generate-yail <project-dir>

# Live preview (long-running; start in background)
node bin/ai2cli.js preview <project-dir> --usb --port 8000
node bin/ai2cli.js preview <project-dir> --lan --port 8000

# Package / build
node bin/ai2cli.js export <project-dir> --out app.aia
node bin/ai2cli.js import app.aia --out <new-project-dir>
node bin/ai2cli.js build [<project-dir | .aia>] --apk --out app.apk

# Per-command help
node bin/ai2cli.js help preview
node bin/ai2cli.js tree --help
```

`compile` syncs `project.properties` app-level properties from the main
screen. Generated `.scm` files target the hosted App Inventor `YaVersion`
(`239` by default); pass `--ya-version <n>` to `compile`, `init`, or
`add-screen` to target another deployment. `validate` and `lint` never write
`.yail` files. `lint --strict` fails on warnings; `validate --strict` does the
same. `build` defaults its target to the current directory when omitted.

## Project layout

```text
project/
  youngandroidproject/project.properties
  src/com/example/app/
    Screen1.ai2          # entry: screen + layout
    Screen1.logic.ai2    # auto-merged companion
    lib/helpers.ai2      # imported via import "..."
  assets/
```

Required `project.properties` minimum:

```properties
main=com.example.app.Screen1
name=my-app
source=../src
assets=../assets
build=../build
```

`.ai2` files are the source when present; `.scm` and `.bky` are generated
canonical files. Never hand-edit generated `.scm`/`.bky` when a matching
`.ai2` exists.

## Multi-file screens

```ai2
import "lib/helpers.ai2"

screen Screen1(Title: "Counter") {
  Label(Name: "Display", Text: "0")
}
```

- `Screen1.*.ai2` companions merge automatically.
- `import "relative/path.ai2"` is transitive; cycles fail with a readable
  error.
- Exactly one `screen <Name>(...)` declaration is allowed across merged
  modules, and the name must match the screen filename.
- Duplicate globals, procedures, events, components, or property keys are
  compile errors.

## Screen layout

```ai2
screen Screen1(
  Title: "Counter",
  BackgroundColor: "#FF0F172A"
) {
  VerticalArrangement(
    Name: "Root",
    Width: -2,
    Height: -2
  ) {
    Label(Name: "Display", Text: "Count: 0", FontSize: 36)
    spacer(8)
    Button(Name: "AddButton", Text: "Add", Width: 220)
    TinyDB(Name: "Storage", Namespace: "counter")
  }
}
```

- `screen Name(Property: value, ...) { components }` declares the Form.
- Components use `ComponentType(Name: "InstanceName", ...) { children }`.
- `spacer(n)` emits an empty `Label` with `Height` `n`.
- Nested containers are allowed where the component descriptor permits.

### Width and Height

`Width`/`Height` accept raw integers or helpers:

- positive integer: fixed size
- `-1` / `wrap`: wrap content
- `-2` / `fill`: fill parent
- `-1000 - P` / `percent(P)`: `P%` (`P = 0..100`, integer literal)

Non-integers, out-of-range values, and quoted keywords are compile errors.
Helpers work in UI properties and literal logic assignments.
`WidthPercent`/`HeightPercent` are not layout DSL properties.

### Colors

- `.ai2` literals: `#RRGGBB`, `#AARRGGBB`, `&HAARRGGBB`, `rgb(r, g, b)`.
- `.scm` serialization: `&HAARRGGBB`.
- `.bky`: color blocks, signed ARGB numbers, or `color_make_color`.

## Logic

Statements live at the top level of the screen modules (or in imported /
companion modules), separated by newlines or `;`.

### Globals and procedures

```ai2
var count = 0
var items: list = [1, 2, 3]

to reset() {
  count = 0
  refresh()
}

to add(a: number, b: number) -> number => a + b

to compute(x: number) -> number {
  local temp = x + 1
  return let y = temp * 2 in y + 1
}
```

- `var name = expression` declares a global; `var name: type = expression`
  optionally annotates it. Procedure parameters and returns accept the same
  optional types: `text`, `number`, `boolean`, `list`, `dict`, `component`,
  and `any`.
- Use `to name(params) -> type { ... }` for a block body and
  `to name(params) -> type => expression` for an expression body.
- Procedure parameters, event parameters, and loop variables are lexical
  locals; globals need the `global ` prefix in generated blocks.
- `local name = expression` declares a local for the rest of the current block
  (`local_declaration_statement`). `let name = expression in body` declares a
  local for one expression (`local_declaration_expression`).
- Locals may shadow outer locals/globals in nested blocks, but duplicate names
  in the same block, names that shadow keywords or builtins, and names that
  collide with same-scope parameters or loop variables are compile errors.
- A block-bodied procedure with a final `return expr` emits a returning
  procedure. Earlier or nested returns are compile errors (YAIL has no
  early-return block; branch returns are not lowered to `controls_choose`).

### Events

```ai2
when Button1.Click {
  count = count + 1
  Display.Text = "Count: " + count
}

when Screen1.Initialize {
  count = 0
}

when Web1.GotText(url, responseCode, responseType, responseContent) {
  if responseCode == 200 {
    Display.Text = responseContent
  } else {
    Display.Text = "error"
  }
}
```

Generic events:

```ai2
when any Web.GotText(url, code, type, content) {
  Display.Text = content
}
```

### Properties, methods, and component references

```ai2
Display.Text = "Hello"
call TinyDB1.StoreValue("key", value)
call Notifier1.ShowAlert("Saved")
Display.Text = TinyDB1.GetValue("key", "")
Ball1.CollidingWith(Ball2)
any Label(Display).Text
allComponents("Button")
```

Use `ai2cli describe <Component> --dsl` for exact property, event, method,
and parameter names. Component method calls accept positional, named, or mixed
arguments with the positional prefix first:
`call TinyDB1.StoreValue(tag: "key", valueToStore: value)`. Unknown, duplicate,
or missing names are compile errors; non-component calls stay positional.

### Expressions and builtins

```ai2
1 + 2 * 3
"Hello " + name
a == b
a != b
and / or / not
list[1]                 # 1-based
dict{"k": "v"}
d.get("k", default)
d.set("k", value)
join("a", "b")
[1, 2, 3]
```

Common builtins include `addItems`, `replaceItem`, `removeItem`,
`insertItem`, `appendList`, `length`, `isInList`, `copyList`, `pickRandom`,
`positionIn`, `isList`, `sortList`, `butFirst`, `butLast`, `sliceList`,
`lookupInPairs`, `joinWithSeparator`, `mapList`, `filterList`, `reduceList`,
`sortListBy`, `sortListKey`, `minListBy`, `maxListBy`, `split`, `contains`,
`startsWith`, `replaceAll`, `upcase`, `downcase`, `trim`, `isEmpty`, `sqrt`,
`abs`, `round`, `floor`, `ceil`, `min`, `max`, `modulo`, `randomInt`,
`randomFloat`, `formatDecimal`, `isNumber`, `bitAnd`, `bitOr`, `bitXor`,
`decToHex`, `hexToDec`, `average`, `standardDeviation`, `choose`, and CSV
helpers. See [`DSL_GUIDE.md`](DSL_GUIDE.md) for the complete list and exact
overloads.

### Control flow

```ai2
if count > 10 {
  Display.Text = "high"
} else if count > 5 {
  Display.Text = "medium"
} else {
  Display.Text = "low"
}

for each item in items {
  addItems(out, item)
}

for each key, value in settings {
  Display.Text = key
}

for i from 1 to 10 step 1 {
  count = count + i
}

while count > 0 {
  count = count - 1
}
```

`break` is valid only inside loops. Screen-changing/closing statements
(`openScreen`, `openScreenWithValue`, `closeScreen`, `closeScreenWithValue`,
`closeScreenWithPlainText`, `closeApplication`) and `break` must be the last
statement in their statement list.

### `raw_xml` escape hatch

Use `raw_xml """..."""` for blocks not modeled natively. See the full guide
for examples and XML escaping rules.

## Preview workflow

```sh
# USB direct mode (background; do not wait for the process to exit)
node bin/ai2cli.js preview <project-dir> --usb --port 8000 > /tmp/ai2cli-preview.log 2>&1 &

# LAN / rendezvous mode
node bin/ai2cli.js preview <project-dir> --lan --port 8000 > /tmp/ai2cli-preview-lan.log 2>&1 &
```

Check readiness with a bounded poll of `GET /preview/state`, not by waiting
for the preview process output. Compact state projections:

```sh
curl -sf 'http://127.0.0.1:8000/preview/state?compact=1'
curl -sf 'http://127.0.0.1:8000/preview/state?fields=screen,revision,companion.connected'
```

`compact=1` returns `screen`, `revision`, `companion.connected`,
`companion.lastError`, `lastPush`, and `generationError` without asset,
watcher, or server payloads. `fields=...` selects dot-path fields. Poll and
SSE projections also include `stateSeq`.

Preview is a long-running server: start it in the background, poll the state
endpoint, and stop it cleanly when done. Never wait for its stdout to finish.
On a validation/generation failure the bridge keeps the last good YAIL and
reports `generationError`; the next valid edit recovers automatically.

## Verification loop

```sh
node bin/ai2cli.js compile <project-dir> --strict
node bin/ai2cli.js validate <project-dir> --strict
node bin/ai2cli.js lint <project-dir> --strict
node bin/ai2cli.js generate-yail <project-dir>
```

Common lint rules:

- `text-coercion`: use `text_compare` for text equality/ordering.
- `orphan-block`: connect or remove disconnected top-level blocks.
- `unused-symbol`: remove or reference unused globals/procedures.
- `stacked-blocks`: give each top-level block distinct `x`/`y` coordinates.
- `crowded-layout`: separate 3+ consecutive Button/HorizontalArrangement
  children with a spacer.

## Gotchas

- `.scm` is not plain JSON: keep the `#|\n$JSON\n` wrapper and trailing
  `\n|#`.
- Use current component `$Version` values from `describe`; never copy stale
  versions.
- `.bky` root namespace is
  `https://developers.google.com/blockly/xml`.
- `raw_xml` remains supported for unsupported blocks.
- Do not commit keystores, APKs/AABs, generated `.yail`, or toolchain
  artifacts.
- Do not modify `examples/sample-project` during tests; copy it first.

## Documentation routing

| Need | Read |
| --- | --- |
| Exact `.ai2` syntax and errors | [`DSL_GUIDE.md`](DSL_GUIDE.md) |
| `.scm`/`.bky` schemas and templates | [`AUTHORING_GUIDE.md`](AUTHORING_GUIDE.md) |
| Companion protocol | [`COMPANION_PROTOCOL.md`](COMPANION_PROTOCOL.md) |
| Component/block reference | [`reference/components/index.md`](reference/components/index.md), [`reference/blocks/index.md`](reference/blocks/index.md) |
| CLI overview | [`../README.md`](../README.md) |
