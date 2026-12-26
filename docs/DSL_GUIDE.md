# ai2cli `.ai2` DSL Guide

The `.ai2` DSL is a small, human- and AI-friendly source format for App Inventor
screens. `ai2cli compile` merges one or more `.ai2` modules into the canonical
`.scm` (designer form JSON) and `.bky` (Blockly XML) files, using the vendored
`simple_components.json` metadata and any hydrated extension descriptors under
`assets/external_comps/`.

For a compact command and syntax overview, see
[`DSL_CHEATSHEET.md`](DSL_CHEATSHEET.md).

```sh
node bin/ai2cli.js compile <project-dir | file.ai2> [--strict] [--package <name>] [--runtime <mode>]
```

- With a project directory, every screen found under the project `source`
  directory is compiled to `<Screen>.scm` + `<Screen>.bky` alongside its `.ai2`
  files.
- With a `.ai2` file, that screen is compiled to the sibling `<Screen>.scm` +
  `<Screen>.bky` files.
- Component `$Version` values and Form metadata are pulled from the vendored
  upstream metadata (and hydrated external extension descriptors). `YaVersion`
  defaults to the hosted App Inventor compatibility target (`239`) so exported
  projects open without a newer-version warning; pass `--ya-version <n>` to
  target another deployment up to the vendored metadata version. Uuids are
  unique and deterministic per screen, so recompiling is stable.
- After writing the outputs, `compile` automatically runs `validate` and `lint`
  on the compiled `.scm`/`.bky` results. `--strict` makes lint warnings fail the
  command. Use `generate-yail` separately to materialize `.yail` files.

The compiled `.scm` and `.bky` remain the canonical App Inventor files, so
`validate`, `lint`, `preview`, `export`, and `build` work unchanged.

## Direct `.ai2` targets and live preview

Read-only commands accept a `.ai2` file directly:

```sh
node bin/ai2cli.js validate <path>/Screen1.ai2 --strict
node bin/ai2cli.js lint <path>/Screen1.ai2 --strict
node bin/ai2cli.js tree <path>/Screen1.ai2 --summary
node bin/ai2cli.js describe --root <path>/Screen1.ai2
```

These commands compile the affected screen in memory (and use a temporary
directory only for the YAIL dry-run), so they never create or modify the
project's `.scm`/`.bky` files.

`ai2cli preview <project-dir | file.ai2>` is DSL-first: it compiles `.ai2`
sources once when starting, then watches `.ai2` files under the source tree.
When an `.ai2` edit is saved, the bridge runs the same compile pipeline as
`ai2cli compile`, rebuilds the active screen, and pushes it to the Companion
once. The `.scm`/`.bky` files written by that compile are generated outputs;
the bridge suppresses their watcher events so one `.ai2` edit produces one
compile and one push, not a reload loop. Edit `.ai2` sources rather than
hand-editing generated `.scm`/`.bky` files while preview is running. Compile
errors are reported through `generationError` while the last good YAIL stays
live until the next valid edit.

## Formatting `.ai2` sources

Use the deterministic formatter to canonicalize layout and logic spacing:

```sh
node bin/ai2cli.js fmt <project-dir | file.ai2>
node bin/ai2cli.js fmt <project-dir | file.ai2> --check
```

- A project directory formats every `.ai2` file under its source tree; a file target formats only
  that module.
- `fmt` rewrites changed source files in place. `--check` never writes and exits `1` if any file
  would change, which makes it suitable for CI or verification scripts.
- Formatting is idempotent: running it twice produces the same bytes. Comments, imports, module
  order, globals, procedures, events, UI properties, and logic syntax are preserved.
- Formatting changes only `.ai2` layout and spacing; it does not alter `.scm`/`.bky` compilation
  output.

## Official reference documentation (local copies)

The MIT App Inventor reference documentation used to align the DSL with the
component model and built-in block set is mirrored locally in Markdown:

- [Component Reference](reference/components/index.md) — component properties,
  events, and methods for the built-in components.
- [Built-in Blocks Reference](reference/blocks/index.md) — control, logic,
  math, matrix, text, list, dictionary, color, variable, and procedure blocks.

These are offline copies of
<https://ai2a.appinventor.mit.edu/reference/components/> and
<https://ai2a.appinventor.mit.edu/reference/blocks/> (see
[reference/README.md](reference/README.md) for source, layout, and license
details). Each local component and block section includes its `.ai2` DSL syntax
or, for blocks not modeled natively, notes the `raw_xml` equivalent.

## Multi-file screens

A screen is assembled from all modules that belong to it. Modules can be split
by responsibility (for example UI, events, formatting helpers, or data access).

### Explicit imports

```ai2
import "lib/format.ai2"

screen Screen1(Title: "Modular Counter") {
  Label(Name: "Display", Text: "0")
}
```

- Import paths are resolved relative to the importing file.
- Imports are transitive and a file is only merged once (diamond imports are
  fine).
- Import cycles are rejected with a readable error naming the cycle, for example
  `src/com/example/app/b.ai2:1:8: Circular import detected: a.ai2 -> b.ai2 -> a.ai2`.

### Automatic companion modules

Every file in the same directory whose name matches `<Screen>.*.ai2` is merged
automatically with the screen's main `<Screen>.ai2` file. Companion files do not
need an `import` statement:

```text
src/com/example/counter/
  Screen1.ai2        # entry: screen declaration + UI tree
  Screen1.logic.ai2  # auto-merged: globals, procedures, event handlers
  lib/helpers.ai2    # explicitly imported via import "lib/helpers.ai2"
```

When compiling a project directory, `.ai2` files that are imported by another
`.ai2` file are treated as libraries and are not compiled as separate screens.

### Merge rules

- Exactly one `screen <Name>(...) { ... }` declaration must exist across the
  merged modules, and `<Name>` must match the screen/file name (for example
  `Screen1.ai2` declares `screen Screen1(...)`).
- Top-level `var`, `to`, `when`, and `raw_xml` declarations from all modules
  merge into the same screen.
- Duplicate global variables, procedures, event handlers for the same
  `Component.Event`, and component names are compile errors that point at both
  definitions.
- Duplicate property keys within a single component or screen property list are
  compile errors.
- The merged module order is stable: the main screen file, its imports
  depth-first in source order, then companion files sorted by name (plus their
  imports).

## Screen layout syntax

```ai2
screen Screen1(
  Title: "Modular Counter",
  BackgroundColor: "#FF0F172A"
) {
  VerticalArrangement(
    Name: "Root",
    Width: -2,
    Height: -2,
    AlignHorizontal: 2,
    BackgroundColor: "#FF0F172A"
  ) {
    Label(Name: "Display", Text: "Count: 0", FontSize: 36)
    spacer(8)
    Button(Name: "AddButton", Text: "Add", Width: 220)
    TinyDB(Name: "Storage", Namespace: "modular-counter")
  }
}
```

- `screen Name(Property: value, ...) { components }` declares the Form and its
  designer properties. `Title` defaults to the screen name when omitted.
- Explicit app-level screen properties must agree with their
  `project.properties` counterparts: `Theme` ↔ `theme`, `Sizing` ↔ `sizing`,
  `ActionBar` ↔ `actionbar`, `PrimaryColor`/`PrimaryColorDark`/`AccentColor` ↔
  `color.primary`/`color.primary.dark`/`color.accent`, `Icon` ↔ `icon`,
  `AppName` ↔ `aname`, `VersionCode`/`VersionName` ↔
  `versioncode`/`versionname`, `AndroidMinSdk` ↔ `androidminsdk`, and
  `DefaultFileScope` ↔ `defaultfilescope`. `compile` synchronizes these keys
  from the main screen (and rejects conflicting screen `Theme` values);
  `validate` and `build` reject any remaining mismatch with a clear error.
- Each component is `ComponentType(Name: "InstanceName", Property: value, ...)`
  with an optional `{ ... }` block for child components.
- `Name` is special: it sets the component instance name and must begin with a
  letter, be unique within the screen, and not match the screen name. If
  omitted, unique names are generated in declaration order (`Button1`,
  `Button2`, ...). Declared globals, procedures, components, and event aliases
  cannot shadow DSL keywords or built-in function names.
- Any component descriptor from the vendored metadata (all 107 built-in
  descriptors, including legacy ones not in the reference pages) or a hydrated
  `assets/external_comps/` extension is accepted. Component types, properties,
  events, and methods are validated at compile time with file/line errors.
- **Non-visible components** (`Clock`, `TinyDB`, `Web`, `Player`, `Sound`,
  `Notifier`, `LocationSensor`, `Camera`, `File`, `Spreadsheet`, ...) are normal
  component declarations and belong as flat children of the screen, not inside
  layouts. For backward compatibility with existing projects, `TinyDB` and
  `Web` are also accepted inside layout containers; other non-visible
  components nested in layouts are rejected.
- **Nested containers** are expressed with `{ ... }`. Children become nested
  `$Components` arrays in `.scm`; invalid nesting is a compile error. Accepted
  container relationships:
  - screen/Form: any component except another `Form`;
  - arrangements (`VerticalArrangement`, `HorizontalArrangement`, scroll
    variants, `TableArrangement`, `AbsoluteArrangement`): visible components,
    plus the `TinyDB`/`Web` compatibility exception above;
  - `Canvas`: `Ball`, `ImageSprite`;
  - `Map`: `Marker`, `Circle`, `LineString`, `Polygon`, `Rectangle`,
    `FeatureCollection`;
  - `FeatureCollection`: map feature components;
  - `Chart`: `ChartData2D`, `Trendline`.
  Leaf components (for example `Label`, `Button`, `Ball`), non-visible
  components, and `Form` cannot be declared with children.
- `spacer(8)` is shorthand for an empty transparent `Label` named `SpacerN` with
  `Height: 8` and `HasMargins: False`. Use it between groups of buttons or rows
  to satisfy the `crowded-layout` lint rule. `spacer()` defaults to 8.
- Property values are string literals (`"..."` or `'...'`), numbers (`220`, `-2`,
  `1.5`), booleans (`true`/`false`), or colors. Comment syntax is `// line` or
  `/* block */`.

### Property literal serialization

`.scm` is a designer-form JSON document with string values, while `.bky` uses
typed blocks:

| DSL value | `.scm` property | `.bky` expression |
| --- | --- | --- |
| `true` / `false` | `"True"` / `"False"` | `logic_boolean` with `TRUE` / `FALSE` |
| `32`, `-2`, `1.5` | `"32"`, `"-2"`, `"1.5"` | `math_number` with `NUM` |
| `"text"` | raw string | `text` with `TEXT` |
| color (see below) | `&HAARRGGBB` | color block / numeric ARGB / `color_make_color` |

UI property validation is descriptor-driven:

- A property is accepted when it is listed in the component's designer
  `properties` or is a block-only property with `rw: "read-write"` (such as
  layout `Width`/`Height`). Block-only invisible, read-only, and write-only
  properties are rejected.
- Color properties accept the documented color forms and numeric ARGB
  integers; invalid color strings and out-of-range values fail. Colors are
  emitted as `&HAARRGGBB`.
- Boolean and visibility properties accept `true`/`false` and
  case-insensitive `"true"`/`"false"` strings, emitted as `"True"`/`"False"`.
- Numeric properties require finite numeric values (integer or floating-point
  according to metadata) and enforce non-negative constraints where declared.
  Booleans, colors, and non-numeric strings are rejected.
- Component-typed properties (`editorType: "component:..."`, for example
  `Map.LocationSensor` or `Trendline.ChartData`) must name an existing
  component of the required type. Forward references are allowed.

### Width and Height dimensions

`Width` and `Height` are numeric layout properties on visible components. Use
raw integer values or the named helpers `fill`, `wrap`, and `percent(P)`.
Quoted keywords such as `"fill"` and `"92%"` are not supported.

| Value | Meaning |
| --- | --- |
| Positive integer | Fixed dimension, in responsive units (dp-like under `Sizing: "Responsive"`) |
| `-1` or `wrap` | Automatic / wrap content |
| `-2` or `fill` | Fill parent |
| `-1000 - P` or `percent(P)` | `P%` of the screen width/height, where `P` is an integer `0..100` (for example `-1050` or `percent(50)` = 50%, `-1092` = 92%) |

```ai2
screen Screen1() {
  VerticalScrollArrangement(Name: "Root", Width: fill, Height: fill) {
    VerticalArrangement(Name: "Content", Width: percent(92), Height: wrap) {
      Label(Name: "Title", Text: "Hello", Width: fill)
      Button(Name: "Next", Text: "Next", Width: -2, Height: 52)
    }
  }
}
```

Validation rejects non-integers, `0`, negative values outside `-1000..-1100`
such as `-3` or `-999`, and values beyond `-1100`. Percentages are
screen-relative, not parent-relative; use `-2` to fill the immediate parent.
The helpers are accepted both in UI properties and in literal logic
assignments such as `Label1.Width = percent(50)`. `percent(P)` requires an
integer literal `0..100`. Dimension helper names do not shadow user variables
or procedures: if a variable named `fill`/`wrap` is in scope, or a procedure
named `percent` exists, normal variable/procedure resolution is preserved.
Use `Width`/`Height`, not `WidthPercent`/`HeightPercent` (those are write-only
block properties and are not valid layout DSL properties). The same rules are
enforced for literal `Component.Width = ...` / `Component.Height = ...`
assignments in logic.

### Color conversions

Colors can be written in any of these forms, both in UI properties and in block
expressions:

- `#RRGGBB` (alpha defaults to `FF`)
- `#AARRGGBB`
- `&HAARRGGBB` (also accepted as a quoted string on color properties)
- `rgb(r, g, b)` (channels `0..255`, alpha `FF`) / `rgba(r, g, b, a)`

Conversion rules:

- In `.scm` properties, all forms become App Inventor's `&HAARRGGBB` string.
  Quoted `"#RRGGBB"`, `"#AARRGGBB"`, `"&HAARRGGBB"`, and `"rgb(...)"` strings
  are converted when the property is a color property (designer `editorType:
  color`).
- In `.bky` expressions:
  - an opaque color matching a known basic color becomes the corresponding color
    block (`color_black`, `color_red`, `color_green`, `color_blue`, etc.) with
    its `COLOR` field;
  - another opaque or semi-transparent hex color becomes `math_number` holding
    the signed 32-bit ARGB integer;
  - `rgb(...)` / `rgba(...)` becomes `color_make_color` with a `COLORLIST` list.
- Color literals can be used in property assignments and expressions, for
  example `Display.TextColor = #FF0000`, `Display.BackgroundColor = rgb(10, 20, 30)`.

## Component coverage

All component types in `simple_components.json` are accepted automatically, with
exact `$Version` and descriptor-driven property/event/method validation. Grouped
by descriptor `categoryString`:

- **User Interface:** Button, CheckBox, CircularProgress, DatePicker, Form,
  Image, Label, LinearProgress, ListPicker, ListView, Notifier,
  PasswordTextBox, Slider, Spinner, Switch, TextBox, TimePicker, WebViewer
- **Layout:** AbsoluteArrangement, HorizontalArrangement,
  HorizontalScrollArrangement, TableArrangement, VerticalArrangement,
  VerticalScrollArrangement
- **Media:** Camcorder, Camera, FilePicker, ImagePicker, Player, Sound,
  SoundRecorder, SpeechRecognizer, TextToSpeech, Translator, VideoPlayer
- **Drawing and Animation:** Ball, Canvas, ImageSprite
- **Maps:** Circle, FeatureCollection, LineString, Map, Marker, Navigation,
  Polygon, Rectangle
- **Charts:** Chart, ChartData2D, Trendline
- **Data Science:** AnomalyDetection, Regression
- **Sensors:** AccelerometerSensor, BarcodeScanner, Barometer, Clock,
  GyroscopeSensor, Hygrometer, LightSensor, LocationSensor, MagneticFieldSensor,
  NearField, OrientationSensor, Pedometer, ProximitySensor, Thermometer
- **Social:** ContactPicker, EmailPicker, PhoneCall, PhoneNumberPicker, Sharing,
  Texting
- **Storage:** CloudDB, DataFile, File, Spreadsheet, TinyDB, TinyWebDB
- **Connectivity:** ActivityStarter, BluetoothClient, BluetoothServer, Serial, Web
- **LEGO MINDSTORMS:** Ev3ColorSensor, Ev3Commands, Ev3GyroSensor, Ev3Motors,
  Ev3Sound, Ev3TouchSensor, Ev3UI, Ev3UltrasonicSensor, NxtColorSensor,
  NxtDirectCommands, NxtDrive, NxtLightSensor, NxtSoundSensor, NxtTouchSensor,
  NxtUltrasonicSensor
- **Experimental:** ChatBot, FirebaseDB, ImageBot
- **Legacy/internal descriptors in metadata:** FusiontablesControl, GameClient,
  MediaStore, PhoneStatus, Twitter, Voting, YandexTranslate

External `.aix` descriptors installed under `assets/external_comps/` are merged
into the same registry (their `name`, `type`, `version`, `properties`,
`blockProperties`, `events`, and `methods` are used for validation and
emission).

## Blocks logic syntax

Logic lives at the top level of the screen's `.ai2` module(s), alongside the
screen declaration (or in companion/imported modules). Newlines or `;` separate
statements.

### Globals, variables, and lexical scoping

```ai2
var count = 0
var items = [1, 2, 3]
var settings = dict{"theme": "dark"}
```

- Globals are declared with top-level `var name = expression`.
- Procedure parameters, event parameters, `for each` item variables, and
  `for i from ...` variables are lexical locals. References to locals are
  unprefixed; top-level globals are emitted with the required `global <name>`
  prefix in `lexical_variable_get` / `lexical_variable_set`.
- Local scopes shadow globals. Undeclared variables are compile errors; assigning
  to a component instance is rejected (use `Component.Property = value`).
- Static type inference resolves locals before globals and infers procedure
  parameter types from call sites, so helpers called with lists, text, or
  numbers choose the right `lists_*`/`text_*` block where possible. Explicit
  aliases such as `listLength`, `textLength`, `listIsEmpty`, and `textIsEmpty`
  are available when inference cannot decide.
- A bare component name not in variable scope is a component reference value
  (emits `component_component_block`), for example `Ball1.CollidingWith(Ball2)`.
- Local declarations use `local name = expression` statements, scoped to the
  remainder of the enclosing block (`local_declaration_statement`), or
  `let name = expression in body` expressions (`local_declaration_expression`):

  ```ai2
  to compute(x) {
    local temp = x + 1
    return let y = temp * 2 in y + 1
  }
  ```

  Initializer expressions are evaluated in the outer scope; the local is visible
  only in the following statements (`local`) or the `in` body (`let`).
  Local names must be unique within one block; nested blocks may shadow outer
  locals. Reserved keywords/builtins and same-scope parameter or loop-variable
  names are rejected. Locals shadow globals and are emitted as unprefixed
  lexical references.

### Type annotations

Type annotations are optional. They use a small, case-sensitive vocabulary:
`text`, `number`, `boolean`, `list`, `dict`, `component`, and `any`.

```ai2
var items: list = []
var settings: dict = dict{"theme": "dark"}

to joinNames(names: list, sep: text) -> text {
  return join(length(names), sep)
}

to double(x: number) -> number => x * 2
```

- Globals use `var name: type = expression`.
- Procedure parameters use `name: type` inside the parameter list.
- Block-bodied return types use `-> type { ... }`; expression-bodied return
  types use `-> type => expression`.
- `any` accepts any value and disables checking for that position.
- Annotations are compile-time metadata and are not written into `.scm` or
  `.bky` output. They take precedence over call-site inference when selecting
  typed builtins such as `length`, `isEmpty`, `reverse`, `min`, and `max`.
  Programs without annotations keep the existing call-site inference behavior.
- The compiler checks annotated global initializers, annotated procedure
  arguments, and annotated procedure returns. When both the expected and
  inferred types are known and differ, compilation fails with the expected and
  received types at the source location. Unknown or ambiguous expressions are
  treated as `any` rather than rejected.
- An unknown annotation name, a duplicate parameter, or an annotated procedure
  with no return value is a compile error.

### Procedures

```ai2
to reset() {
  count = 0
  refresh()
}

to add(a, b) -> a + b

to compute(x) {
  return x + 1
}
```

- `to name(params) { ... }` emits `procedures_defnoreturn`; calls emit
  `procedures_callnoreturn`.
- `to name(params) -> expr` emits `procedures_defreturn` with `RETURN = expr`.
- `to name(params: type) -> type { ... }` and
  `to name(params: type) -> type => expr` are the annotated forms; see
  [Type annotations](#type-annotations).
- A block-bodied procedure whose final statement is `return expr` also emits
  `procedures_defreturn`. Earlier/nested `return` statements are compile errors
  (only the final top-level return is supported).
- When a returning procedure has body statements, they are emitted inside
  `RETURN` via `controls_do_then_return` (`STM` = body, `VALUE` = final
  expression), because `procedures_defreturn` has no `STACK` input.
- Argument counts are checked against the definition. Calling a returning
  procedure in a value context emits `procedures_callreturn`; using it as a
  standalone statement is allowed and wrapped in `controls_eval_but_ignore`.
- Calling a noreturn procedure in a value expression is a compile error.

### Events

```ai2
when Btn1.Click {
  count = count + 1
  refresh()
}

when Screen1.Initialize {
  count = seed
}

when Web1.GotText(url, responseCode, responseType, responseContent) {
  if responseContent == "ok" {
    Display.Text = url
  } else if responseCode >= 400 {
    Display.Text = "error"
  } else {
    Display.Text = responseContent
  }
}
```

- The component must exist in the screen layout; the event must exist in the
  component's descriptor (built-in or hydrated extension).
- Parameter names are optional. When present they must match the event's
  parameter count; they act as aliases mapped onto the component's canonical
  event parameter names in the generated `.bky`.
- `when <ScreenName>.<Event>` targets the Form (for example `Initialize`,
  `BackPressed`, `ErrorOccurred`).

Generic events use `when any <ComponentType>.<Event>` and emit a generic
`component_event` (`is_generic="true"`, no `instance_name`, no
`COMPONENT_SELECTOR` field). The default local parameters are `component`,
`notAlreadyHandled`, and the descriptor's event parameters; an explicit
parameter list may rename them while preserving canonical parameter bindings:

```ai2
when any Web.GotText(url, code, type, content) {
  if code == 200 {
    Display.Text = content
  }
}
```

### Properties, methods, and component reference values

```ai2
Display.Text = "Hi"                         // property set (statement)
label = Display.Text                        // property get (expression)
call TinyDB1.StoreValue("key", val)         // void method call (statement)
count = call Storage.GetValue("count", 0)   // returning method call (expression)
Ball1.CollidingWith(Ball2)                  // Ball2 is component_component_block
```

- `Component.Property = expr` emits `component_set_get` setter;
  `Component.Property` in an expression emits a getter. Descriptor `rw` rules
  (read-write / read-only / write-only / invisible) are enforced.
- `call Component.Method(args)` (or `Component.Method(args)`) emits
  `component_method`. Methods with a `returnType` are value expressions; methods
  without one are statements.
- Method arguments may be positional, named by descriptor parameter name, or
  mixed with the positional prefix first:
  `call TinyDB1.StoreValue(tag: "key", valueToStore: value)` or
  `call TinyDB1.StoreValue("key", valueToStore: value)`. Named arguments are
  reordered to descriptor parameter order in the emitted `ARG0`/`ARG1` inputs.
  Unknown, duplicate, missing required, and positional-after-named arguments are
  compile errors. Named arguments are only supported for component methods; use
  positional arguments for procedures, builtins, and dictionary methods.
- A value-returning component method or procedure call used in statement position
  is wrapped in `controls_eval_but_ignore` so the `.bky` is valid statement XML.
- A void method/procedure used inside a value expression is rejected at compile
  time.
- Property assignments in logic apply the same descriptor typing as UI
  properties: quoted color strings on color properties become color/numeric
  blocks, quoted boolean and numeric strings become `logic_boolean` /
  `math_number`, and invalid literals (for example `Label.TextColor =
  "not-a-color"`) are compile errors instead of runtime `Bad arguments`
  failures.
- Bare component instance names passed as arguments emit `component_component_block`
  with the component's type and instance name. This supports component-typed
  methods such as `Ball1.CollidingWith(Ball2)` and `ChartData2D.ChangeDataSource`.

### Generic ("Any Component") blocks

Use `any <ComponentType>(<component instance>)` to force generic
`is_generic="true"` component blocks (no `instance_name`, `COMPONENT` input):

```ai2
value = any Label(Display).Text          // generic component_set_get get
any Label(Display).Text = "generic"      // generic component_set_get set
call any Notifier(Notifier1).ShowAlert("hi")  // generic component_method
when any Button.Click { Display.Text = "clicked" }  // generic component_event
buttons = allComponents("Button")         // component_all_component_block
```

The type and instance must agree with a declared screen component, and the
property/method is validated against the descriptor for that type. Lexical
locals or globals that shadow a component name take precedence over the
component reference. `allComponents(type)` / `everyComponent(type)` requires a
literal component type and emits the generic all-components list block.

### Expressions

| DSL | Emitted block |
| --- | --- |
| `1`, `"text"`, `true`/`false` | `math_number`, `text`, `logic_boolean` |
| `#RRGGBB`, `#AARRGGBB`, `&HAARRGGBB`, `rgb(r,g,b)` | color block / signed numeric `math_number` / `color_make_color` |
| `a + b`, `a * b` | `math_add` / `math_multiply` (`items="2"`, `NUM0`/`NUM1`) |
| `a - b`, `a / b`, `a ^ b` | `math_subtract`, `math_division`, `math_power` |
| `join(a, b, ...)` | `text_join` (`items="N"`, `ADD0`...) |
| `a .. b` | `text_join` (concatenation chain) |
| `a and b`, `a or b` | `logic_operation` (`items="2"`, `OP=AND/OR`) |
| `not a` | `logic_negate` |
| `==`, `!=` on text operands | `text_compare` (`EQUAL`/`NEQ`, `TEXT1`/`TEXT2`) |
| `==`, `!=` on non-text operands | `logic_compare` (`EQ`/`NEQ`, `A`/`B`) |
| `<`, `>`, `<=`, `>=` on text | `text_compare` (`LT`/`GT`) or `logic_negate` composition for `<=`/`>=` |
| `<`, `<=`, `>`, `>=` on numbers | `math_compare` (`LT`/`LTE`/`GT`/`GTE`) |
| `[a, b, c]` | `lists_create_with` (`items="N"`, `ADD0`...) |
| `dict{"k": v, ...}` | `dictionaries_create_with` (`items="N"`, each `ADD` is a `pair` block) |
| `list[i]` | `lists_select_item` (`LIST`, `NUM`) for lists; `text_segment` for text (`START=i`, `LENGTH=1`) |
| `text[i]`, `"abc"[i]`, chained `list[i][j]` | postfix indexing; 1-based integer guard |
| user procedure call `f(x)` | `procedures_callreturn` / `procedures_callnoreturn` |
| `let y = expr in body` | `local_declaration_expression` |
| `call Comp.Method(x)` | `component_method` |
| builtin function calls (see below) | corresponding built-in block |
| `raw_xml """..."""` | verbatim Blockly XML (see below) |

Operator precedence from lowest to highest: `or`, `and`, `not`, comparisons
(`== != < <= > >=`), `..`, `+ -`, `* /`, unary `-`/`^`, then postfix indexing
and primary expressions. Parentheses and newlines inside `(...)` / `[...]` are
supported.

**Automatic text comparison:** `==` / `!=` emits `text_compare` (`EQUAL`/`NEQ`)
when either operand is a string literal, a `.Text` property, `join`/`..`, or an
expression statically inferred as text. Lexicographic `<`/`>` on text emits
`text_compare` `LT`/`GT`; `<=`/`>=` on text are emitted as negated `GT`/`LT`
comparisons because `text_compare` has no `LTE`/`GTE` options.

**1-based indexing guard:** App Inventor list and text positions are 1-based.
Literal indices that are below `1` or non-integers (including `0`, `-1`, and
`1.5`) passed to `list[i]`, `text[i]`, `segment`, `replaceItem`, `removeItem`,
`insertItem`, and `sliceList` are rejected at compile time with a clear error.

### Built-in functions and control/statement forms

Control statements:

```ai2
openScreen("Screen2")                     // controls_openAnotherScreen
openScreenWithValue("Screen2", value)     // controls_openAnotherScreenWithStartValue
closeScreen()                             // controls_closeScreen
closeScreenWithValue(value)               // controls_closeScreenWithValue
closeScreenWithPlainText("bye")           // controls_closeScreenWithPlainText
closeApplication()                        // controls_closeApplication
break                                     // controls_break (inside a loop)
for i from 1 to 10 step 1 { /* ... */ }   // controls_forRange
for each item in listExpr { /* ... */ }   // controls_forEach
for each key, value in dictExpr { /* ... */ } // controls_for_each_dict
while condition { /* ... */ }             // controls_while
```

Control expressions: `getStartValue()` (`controls_getStartValue`),
`getPlainStartText()` (`controls_getPlainStartText`),
`choose(test, thenValue, elseValue)` (`controls_choose`).

The screen-changing/screen-closing/break built-ins (`openScreen*`, `closeScreen*`,
`closeApplication`, `break`) are terminal statements and must be the last
statement in their block/list; placing code after them is a compile error.
`break` is valid only inside a loop body.

Lists:

```ai2
[1, 2, 3]                    // lists_create_with
list[i]                      // lists_select_item (1-based)
addItems(list, a, b)         // lists_add_items (statement)
replaceItem(list, i, value)  // lists_replace_item (statement)
removeItem(list, i)          // lists_remove_item (statement)
insertItem(list, i, value)   // lists_insert_item (statement)
appendList(list1, list2)     // lists_append_list (statement)
length(list)                 // lists_length (list-typed argument)
isInList(item, list)         // lists_is_in
copyList(list)               // lists_copy
listToCsvRow(list)           // lists_to_csv_row (alias toCsvRow)
listToCsvTable(list)         // lists_to_csv_table (alias toCsvTable)
listFromCsvRow(text)         // lists_from_csv_row (alias fromCsvRow)
listFromCsvTable(text)       // lists_from_csv_table (alias fromCsvTable)
isEmpty(list)                // lists_is_empty (list-typed argument)
reverse(list)                // lists_reverse (list-typed argument)
pickRandom(list)             // lists_pick_random_item (alias randomItem)
positionIn(item, list)       // lists_position_in (alias indexInList)
isList(value)                // lists_is_list
sortList(list)               // lists_sort (alias sort)
butFirst(list) / butLast(list)// lists_but_first / lists_but_last
sliceList(list, start, end)  // lists_slice (alias slice; 1-based guards)
lookupInPairs(key, pairs, notFound?) // lists_lookup_in_pairs
joinWithSeparator(sep, list) // lists_join_with_separator
mapList(list, "x", x + 1)    // lists_map (alias listMap)
filterList(list, "x", x > 0) // lists_filter (alias listFilter)
reduceList(list, init, "x", "acc", acc + x) // lists_reduce (alias listReduce)
sortListBy(list, "a", "b", a < b) // lists_sort_comparator
sortListKey(list, "x", x)    // lists_sort_key
minListBy(list, "a", "b", a < b) // lists_minimum_value
maxListBy(list, "a", "b", a > b) // lists_maximum_value
```

Higher-order list functions take literal local-variable names and an expression
evaluated in that lexical scope; references to those names are emitted as local
variables, not globals.

Dictionaries:

```ai2
dict{"k": v, "n": 1}         // dictionaries_create_with + pair blocks
d.get("k", default)          // dictionaries_lookup (default optional)
d.set("k", v)                // dictionaries_set_pair (statement)
d.remove("k")                // dictionaries_delete_pair (statement)
d.keys()                     // dictionaries_getters (OP=KEYS)
d.values()                   // dictionaries_getters (OP=VALUES)
d.hasKey("k")                // dictionaries_is_key_in
d.size()                     // dictionaries_length
d.copy()                     // dictionaries_copy
alistToDict(pairs)           // dictionaries_alist_to_dict (alias pairsToDict)
dictToAlist(dict)            // dictionaries_dict_to_alist
combineDicts(dict1, dict2)   // dictionaries_combine_dicts (statement; alias mergeDicts)
isDict(thing)                // dictionaries_is_dict
recursiveLookup(keys, dict, notFound?) // dictionaries_recursive_lookup
recursiveSet(keys, dict, value) // dictionaries_recursive_set (statement)
walkTree(path, dict)         // dictionaries_walk_tree
walkAll()                    // dictionaries_walk_all
```

`d` may be a dictionary variable, a dict literal (`dict{...}.get(...)`), or a
dictionary-returning expression.

Text and math:

```ai2
split(text, at)              // text_split (mode/OP=SPLIT)
splitAtFirst(text, at)       // text_split (SPLITATFIRST)
splitAtAny(text, list)       // text_split (SPLITATANY)
splitAtFirstOfAny(text, list)// text_split (SPLITATFIRSTOFANY)
splitAtSpaces(text)          // text_split_at_spaces
contains(text, piece)        // text_contains (CONTAINS)
containsAny(text, pieces)    // text_contains (CONTAINS_ANY)
containsAll(text, pieces)    // text_contains (CONTAINS_ALL)
startsAt(text, piece)        // text_starts_at
replaceAll(text, old, new)   // text_replace_all (TEXT/SEGMENT/REPLACEMENT)
segment(text, start, len)    // text_segment (1-based start guard)
upcase(text) / downcase(text) / titlecase(text)  // text_changeCase
trim(text)                   // text_trim
length(text)                 // text_length
isEmpty(text)                // text_isEmpty
isString(value)              // text_is_string
reverse(text)                // text_reverse
multilineText("line1\nline2") // text_multiline_text (literal field TEXT)
replaceMappings(mappings, text, "LONGEST_STRING_FIRST") // text_replace_mappings
obfuscatedText("secret", "confounder") // obfuscated_text (literal + mutation)

sqrt(x)   // math_single OP=ROOT
abs(x)    // math_single OP=ABS
round(x)  // math_single OP=ROUND
floor(x)  // math_single OP=FLOOR
ceil(x)   // math_single OP=CEILING (ceiling alias)
ln(x) / log(x) // math_single OP=LN
exp(x)    // math_single OP=EXP
sin(x) / cos(x) / tan(x) // math_trig
asin(x) / acos(x) / atan(x) // math_trig
atan2(y, x)             // math_atan2
min(...) / max(...)     // math_on_list2 (wraps args in a list unless passed a list)
modulo(a, b) / remainder(a, b) / quotient(a, b) // math_divide
randomInt(from, to)     // math_random_int
randomFloat()           // math_random_float
randomSetSeed(seed)     // math_random_set_seed (statement)
formatDecimal(n, places)// math_format_as_decimal
isNumber(value, mode?)  // math_is_a_number (default OP=NUMBER; BASE10/HEXADECIMAL/BINARY)
bitAnd(a, b, ...) / bitOr(...) / bitXor(...) // math_bitwise (items mutation)
radiansToDegrees(x) / degreesToRadians(x) // math_convert_angles
decToHex(x) / hexToDec(x) / decToBin(x) / binToDec(x) // math_convert_number
numberFromRadix(value, "HEX") // math_number_radix (alias numberRadix; literal fields)
modeOfList(list)            // math_mode_of_list
average(list) / geometricMean(list) / standardDeviation(list) / standardError(list)
                             // math_on_list2 (AVG/GM/SD/SE)
splitColor(color)           // color_split_color
```

`length(x)` and `isEmpty(x)` choose `lists_*` vs `text_*` based on static type
inference (literals, globals with inferable initializers, typed properties,
procedure parameter call sites, and calls with known return types). Explicit
aliases `textLength(x)`, `listLength(x)`, `textIsEmpty(x)`, `listIsEmpty(x)` are
also available. `reverse(x)` similarly selects `lists_reverse` or `text_reverse`
from inferred type.

Procedure references and background helpers:

```ai2
procedureRef("myProcedure")  // procedures_getWithName (alias procedureReference)
runAfterPeriod(1000, procedureRef("myProcedure")) // controls_run_after_period (statement)
runInBackground(procedureRef("myProcedure"), procedureRef("onDone")) // controls_run_in_background
```

`procedureRef` accepts `(name, true)` to emit `procedures_getWithDropdown`
(`PROCNAME` field) instead of `procedures_getWithName` (`PROCEDURENAME` input).
Referenced procedure names must exist.

### Control flow

```ai2
if count == 3 {
  Display.Text = "Three"
} else if count > 3 {
  Display.Text = "Big"
} else {
  Display.Text = "Small"
}

for each item in [1, 2, 3] {
  count = count + item
}

for each key, value in dict{"a": 1} {
  Display.Text = key
}

for i from 1 to 10 step 2 {
  count = count + i
}

while count > 20 {
  count = count - 2
}

break
```

- `if` / `else if` / `else` emits `controls_if` with `IF0`/`DO0`, extra
  `IF1`/`DO1`..., and `ELSE`, plus `elseif="N"` / `else="1"` mutation attributes.
- `for each item in listExpr` emits `controls_forEach` (`VAR`, `LIST`, `DO`).
- `for each key, value in dictExpr` emits `controls_for_each_dict` (`KEY`,
  `VALUE`, `DICT`, `DO`); both names are local variables in the body.
- `for i from start to end [step expr]` emits `controls_forRange` (`VAR`,
  `START`, `END`, `STEP`, `DO`); `step` defaults to `1`.
- `while cond` emits `controls_while` (`TEST`, `DO`).
- `break` emits `controls_break`; it is terminal within its statement list and
  only valid inside a loop body.
- `return expr` is supported only as the final statement of a procedure body.
  Returns inside structured `if`/`else` branches or loops remain compile
  errors: App Inventor's `procedures_defreturn` exposes a single `RETURN` value
  input (`controls_do_then_return` lowers to a YAIL `begin` expression), and
  Blockly/YAIL has no early-return statement block. Lowering branch returns
  would require rewriting control flow and side effects into `controls_choose`
  expressions; equivalence for arbitrary branches, loops, and locals cannot be
  proven from the available block semantics, so the final-return rule stays
  the supported path.

### `raw_xml` escape hatch

For any specialized block not modeled by the DSL, splice Blockly XML directly
with a triple-quoted string. It is accepted in statement position, in
expression/value position, and at the top level:

```ai2
raw_xml """<block type="component_set_get" id="raw_display">
  <mutation component_type="Label" set_or_get="set" property_name="Text" is_generic="false" instance_name="Display" />
  <field name="COMPONENT_SELECTOR">Display</field>
  <field name="PROP">Text</field>
  <value name="VALUE">
    <block type="text" id="raw_text"><field name="TEXT">raw</field></block>
  </value>
</block>"""
```

- Statement `raw_xml` inserts a statement block at that position and chains
  following statements through `<next>` when needed (must be a `<block>` element).
- Expression `raw_xml` inserts a value block.
- Top-level `raw_xml` inserts a top-level block (`component_event`,
  `procedures_def*`, `global_declaration`, ...). If the root `<block>` has no
  `x`/`y`, the compiler injects staggered coordinates.
- Raw XML is validated by the normal `validate` / YAIL dry-run pipeline. Give
  raw blocks unique ids that do not collide with generated ids.
- A self-closing `<block ... />` in statement position can be followed by
  another statement; the compiler inserts the `<next>` chain correctly.

## XML escaping

All emitted `<field>` contents and `<mutation>` attribute values are XML-escaped
(`&` → `&amp;`, `<` → `&lt;`, `>` → `&gt;`, `"` → `&quot;`, `'` → `&apos;`).
String literals support escapes `\n`, `\r`, `\t`, `\\`, `\"`, `\'`, `\uXXXX`.
XML 1.0-invalid control characters (for example `\u0001`) are rejected at
compile time rather than emitting malformed `.bky`; tab, LF, and CR remain valid.
`raw_xml` is intentionally inserted verbatim and is not escaped.

## External extensions

If a project has `assets/external_comps/<package>/components.json` (or
`component.json`, installed with `ai2cli add-extension`), those descriptors are
hydrated automatically during compile. Components, event/method signatures,
property validation, and `$Version` come from the external descriptor, and the
generated `.bky` uses the descriptor's component type name.

```ai2
screen Screen1() {
  Label(Name: "L", Text: "")
  SyntheticExt(Name: "Ext", Label: "hello")
}

when Ext.OnPing(msg) {
  call Ext.Notify(msg)
  L.Text = msg
}
```

Void external methods are detected from empty/absent or `"void"`/`"none"`
`returnType`; value methods are used in expressions and void methods as
statements (the same value/void rules apply).

## Errors and verification

Compile errors are reported as `file:line:col: message` and include:

- syntax errors and unexpected tokens
- circular imports and missing imports
- duplicate screen declarations, globals, procedures, events, components, and
  property keys
- screen-name / filename mismatches
- unknown component types, properties, events, methods, variables, or builtins
- reserved/built-in names used for globals, procedures, components, or event
  aliases
- wrong argument counts and method/procedure return/statement misuse
- type-annotation mismatches for annotated globals, procedure arguments, and
  procedure returns (including the expected and received types)
- invalid property values/types, component-typed property references, color
  literals, invalid container nesting, or 1-based index values below 1 /
  non-integer literals
- XML 1.0-invalid control characters in string literals
- terminal statements followed by another statement in the same list
- `break` outside a loop

Unknown component, component-type, property, event, method, variable, and
procedure errors include a nearest-name suggestion when a close match exists.
Block-level diagnostics also show the short source line that triggered the
error.

After a successful compile, exit code is `0` only when both `validate` and
`lint` pass (and, with `--strict`, when there are no lint warnings). Typical
verify loop:

```sh
node bin/ai2cli.js compile <project-dir> --strict
node bin/ai2cli.js validate <project-dir>
node bin/ai2cli.js lint <project-dir> --strict
node bin/ai2cli.js generate-yail <project-dir>
```

See [`examples/modular-counter`](../examples/modular-counter) for a complete
multi-file project split across `Screen1.ai2`, the automatically merged
`Screen1.logic.ai2`, and the imported `lib/helpers.ai2`.
