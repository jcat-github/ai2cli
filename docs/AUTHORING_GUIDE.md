# AI Authoring Guide — App Inventor `.scm` and `.bky`

This guide is for agents that need to create or edit local App Inventor project files without
guessing schemas. All component names, `$Version` numbers, `.scm` properties, events, methods,
and block property metadata come from
[`simple_components.json`](../vendor/appinventor/simple_components.json). Observed file shapes and
mutation conventions come from the vendored upstream fixtures under
[`test/fixtures/upstream/`](../test/fixtures/upstream/).

## Quick workflow

1. List components and current versions:

   ```sh
   node bin/ai2cli.js describe
   ```

2. Inspect one component before writing files:

   ```sh
   node bin/ai2cli.js describe Button
   node bin/ai2cli.js describe Clock
   node bin/ai2cli.js describe TextBox
   ```

3. Create or extend a project with the scaffolding commands, or write
   `Screen1.scm`/`Screen1.bky` directly:

   ```sh
   node bin/ai2cli.js init /tmp/my-app --name MyApp
   node bin/ai2cli.js add-screen SettingsScreen --root /tmp/my-app
   node bin/ai2cli.js add-asset ./logo.png --root /tmp/my-app --name logo.png
   ```

   `init` derives the Form `$Version`, a unique form `Uuid`, and the hosted-compatible `YaVersion`
   (`239` by default) from the vendored metadata; use `--ya-version <n>` to target another
   deployment. `add-screen` derives the package directory from `project.properties`.
4. Inspect the project and check the environment:

   ```sh
   node bin/ai2cli.js tree /tmp/my-app
   node bin/ai2cli.js doctor
   ```

5. Validate the project and dry-run YAIL generation:

   ```sh
   node bin/ai2cli.js validate <project-dir>
   node bin/ai2cli.js generate-yail <project-dir>
   ```

`describe` is the on-demand source of truth. Do not copy stale component `$Version` values from
older fixtures into new files; use the current value printed by `describe`.

## 1. Project layout

The standard project layout used by `validate`, `export`, and the preview bridge is:

```text
project/
  youngandroidproject/
    project.properties
  src/
    com/example/app/
      Screen1.scm
      Screen1.bky
  assets/
```

`youngandroidproject/project.properties` needs at least:

```properties
main=com.example.app.Screen1
name=my-app
source=../src
assets=../assets
build=../build
```

`main` is the qualified form name for the main screen. The screen name in `Screen1.scm` must be
`Screen1`, matching the filename stem. Assets referenced by properties are relative paths beneath
`assets/` and must use safe filenames (no spaces, path separators, `..`, leading dots, or invalid
characters). Use `ai2cli init` to scaffold a metadata-accurate project and `ai2cli add-screen` /
`ai2cli add-asset` to extend it; both writing commands validate their inputs and `init` runs
`validate` automatically.

## 2. `.scm` format

### 2.1 Exact wrapper

`.scm` is not plain JSON. It is a JSON object wrapped by the exact markers `#|\n$JSON\n` and
`\n|#`:

```text
#|
$JSON
<JSON object>
|#
```

The parser in `src/scm.js` mirrors upstream `FormPropertiesAnalyzer`: it normalizes CRLF, uses the
last `#|\n$JSON\n` marker and the last `\n|#` marker, and parses the enclosed text as JSON. For
new files, use `\n` line endings and exactly one wrapper:

```scm
#|
$JSON
{
  "YaVersion": "239",
  "Source": "Form",
  "Properties": {
    "$Name": "Screen1",
    "$Type": "Form",
    "$Version": "32",
    "Uuid": "104729",
    "Title": "Screen1"
  }
}
|#
```

The inner JSON may be compact or pretty-printed; the wrapper markers must be exact.

### 2.2 Required fields and nesting

Top-level fields:

| Field | Meaning | Required |
| --- | --- | --- |
| `YaVersion` | Project/blocks aggregate version. It is not a component `$Version`; the vendored upstream metadata (`YaVersion.java` `YOUNG_ANDROID_VERSION`) is currently `"240"`, while generated projects default to the hosted-compatible target `"239"` (override with `--ya-version <n>`). Older fixtures use `"76"`, `"79"`, `"80"`, `"123"`, and the newest fixture uses `"232"`. Prefer generating new files with `ai2cli init`; do not copy stale values. | Yes |
| `Source` | Form source marker, normally `"Form"`. | Recommended; fixtures include it |
| `Properties` | The form object and its component tree. | Yes |

Required `Properties` fields:

| Field | Meaning |
| --- | --- |
| `$Name` | Form name; must equal the `.scm` filename stem (`Screen1.scm` → `"Screen1"`). |
| `$Type` | Must be `"Form"`. |
| `$Version` | Current Form `$Version` from `simple_components.json` (`ai2cli describe Form`). |
| `Uuid` | Unique signed 32-bit integer string for the form in scaffolded files; older fixtures often use `"0"`. |

Additional form properties (for example `Title`, `AlignHorizontal`, `BackgroundColor`) are optional
and use the property names/defaults printed by `ai2cli describe Form`.

Components are nested in `Properties.$Components`. Each entry is an object with:

```json
{
  "$Name": "Button1",
  "$Type": "Button",
  "$Version": "8",
  "Uuid": "1000000001",
  "Text": "Tap me",
  "$Components": []
}
```

Rules:

- `$Name` is the instance name used by blocks and other components. Keep it unique in the screen.
- `$Type` is the component type name exactly as listed by `ai2cli describe`.
- `$Version` is the component's current version from `simple_components.json`; do not omit it for
  new files and do not invent a version.
- `Uuid` identifies the component. New/scaffolded files use a unique signed 32-bit integer string
  for the form and each child component (for example `"104729"`, `"1000000001"`); older fixtures
  often use `"0"` for the form. Keep UUIDs unique within a screen.
- Nested layout components (for example `HorizontalArrangement`, `VerticalArrangement`,
  `TableArrangement`) contain their children in a nested `$Components` array. Leaf components
  may omit `$Components`.
- `$Type` for the form itself is `"Form"`; the `Form` component descriptor is also available with
  `ai2cli describe Form`.

### 2.3 Property value encoding in `.scm`

Property values in `.scm` are JSON strings even when they represent numbers, booleans, or colors.
Use the editor type printed by `ai2cli describe <Component>`:

| `type=` / `editorType` | `.scm` value encoding | Example |
| --- | --- | --- |
| `boolean` | `"True"` or `"False"` | `"Enabled": "False"` |
| `integer`, `non_negative_integer`, `non_negative_float` | Decimal string | `"TimerInterval": "1000"`, `"FontSize": "14.0"` |
| `string`, `textArea` | Raw string | `"Text": "Tap me"` |
| `color` | `&HAARRGGBB` hex string | `"BackgroundColor": "&HFFFF0000"` |
| `asset` | Relative path under `assets/` or empty | `"Image": "images/button.png"` |
| `visibility` | `"True"` or `"False"` | `"Visible": "True"` |
| `component:...` | Instance name string | `"ChartData": "ChartData2D1"` |

The `.scm` color string is not the `.bky` color-block representation. See §3.4.

## 3. `.bky` format

### 3.1 Root element, namespace, and block IDs

Use the current Blockly XML namespace at the root:

```xml
<xml xmlns="https://developers.google.com/blockly/xml">
  ...
</xml>
```

The vendored fixtures also include older files using
`xmlns="http://www.w3.org/1999/xhtml"` and bare `<xml>`. The Blockly namespace above is the
current format and is accepted by the pinned loader. `https://google.com` is not the Blockly XML
namespace; `ai2cli init` scaffolding emits an empty workspace in the current Blockly namespace.

Every `<block>` should have a unique `id` within the `.bky` file. IDs may be simple
XML-safe strings such as `event_button_click`, `set_label_text`, or `math_one`; they must not
repeat in the same screen. Give every top-level block distinct `x`/`y` layout coordinates
(stagger them, for example with `y` steps of 240-320 or separate columns) so blocks do not pile
up at the origin when the `.bky` is opened in the editor; coordinates do not affect validation or
YAIL generation.

Use `<field name="...">` for current files. Older fixtures use `<title name="...">` for the same
slots; the pinned loader accepts both, but new files should use `<field>`.

### 3.2 Component mutation schemas

Component blocks carry a `<mutation>` child that binds the block to a component instance, event,
method, or property. The `.json` metadata from `ai2cli describe` gives the exact names.

#### `component_event`

An event handler. `component_type` and `instance_name` must match a component in the screen;
`event_name` must be one of the component's events printed by `describe`.

```xml
<block type="component_event" id="event_button_click">
  <mutation component_type="Button" is_generic="false" instance_name="Button1" event_name="Click"></mutation>
  <field name="COMPONENT_SELECTOR">Button1</field>
  <statement name="DO">
    <!-- event body -->
  </statement>
</block>
```

Mutation attributes:

- `component_type`: component type name from `simple_components.json`.
- `is_generic`: `"false"` for a specific instance.
- `instance_name`: instance `$Name` from `.scm`.
- `event_name`: event name from `describe`.
- Optional `vertical_parameters="true"` and `param_name0`, `param_name1`, ... override parameter
  display names; omit them unless you need custom names.

Event parameters are referenced by their parameter name in the event body, for example with
`lexical_variable_get` and `VAR` set to `result` for `SpeechRecognizer.AfterGettingText`.

#### `component_method`

A method call. Methods with a `returnType` are value blocks; methods without a return type are
statement blocks.

```xml
<block type="component_method" id="call_format_time">
  <mutation component_type="Clock" is_generic="false" instance_name="Clock1" method_name="FormatTime"></mutation>
  <field name="COMPONENT_SELECTOR">Clock1</field>
  <value name="ARG0">
    <!-- first argument -->
  </value>
</block>
```

Rules:

- `component_type`, `instance_name`, and `method_name` must match `describe <Component>`.
- Arguments are numbered `ARG0`, `ARG1`, ... in the method's parameter order.
- A method with no parameters has no `<value name="ARG...">` children.
- For Clock `Add*` methods, the pinned runtime also recognizes the `timeUnit` mutation attribute;
  prefer the exact method names listed by `describe Clock` for new files.

#### `component_set_get`

A property getter (`set_or_get="get"`, value block) or setter (`set_or_get="set"`, statement block).

```xml
<block type="component_set_get" id="get_textbox_text">
  <mutation component_type="TextBox" set_or_get="get" property_name="Text" is_generic="false" instance_name="TextBox1"></mutation>
  <field name="COMPONENT_SELECTOR">TextBox1</field>
  <field name="PROP">Text</field>
</block>
```

```xml
<block type="component_set_get" id="set_label_text">
  <mutation component_type="Label" set_or_get="set" property_name="Text" is_generic="false" instance_name="Label1"></mutation>
  <field name="COMPONENT_SELECTOR">Label1</field>
  <field name="PROP">Text</field>
  <value name="VALUE">
    <block type="text" id="text_hello">
      <field name="TEXT">Button clicked</field>
    </block>
  </value>
</block>
```

Use `component_set_get` for new files. Older fixtures sometimes use
`<Type>_setproperty` / `<Type>_getproperty` blocks with `<mutation yailtype="...">`; those are
legacy forms and are not needed for current output.

#### `component_component_block`

A reference to a component as a value (used with generic blocks and advanced APIs):

```xml
<block type="component_component_block" id="button1_component">
  <mutation component_type="Button" instance_name="Button1"></mutation>
  <field name="COMPONENT_SELECTOR">Button1</field>
</block>
```

Generic variants of `component_method` and `component_set_get` set `is_generic="true"`, omit
`instance_name`, and take a `COMPONENT` input containing a `component_component_block`. Prefer the
specific `is_generic="false"` form unless the project explicitly needs a generic block.

### 3.3 Variables, math, text, logic, and control blocks

#### Global variables

Declare a global once, then reference it with the `global ` prefix in `VAR`:

```xml
<block type="global_declaration" id="global_count">
  <field name="NAME">count</field>
  <value name="VALUE">
    <block type="math_number" id="num_zero">
      <field name="NUM">0</field>
    </block>
  </value>
</block>
```

```xml
<block type="lexical_variable_get" id="get_count">
  <field name="VAR">global count</field>
</block>
```

```xml
<block type="lexical_variable_set" id="set_count">
  <field name="VAR">global count</field>
  <value name="VALUE">
    <block type="math_number" id="num_one">
      <field name="NUM">1</field>
    </block>
  </value>
</block>
```

The declaration `NAME` is `count`; every getter/setter `VAR` is `global count`.

#### Math

- `math_number`: `<field name="NUM">42</field>`.
- `math_add` and `math_multiply`: include `<mutation items="N"></mutation>` and inputs
  `NUM0` ... `NUM<N-1>`. The default mutator count is 2.
- `math_subtract` and `math_division`: inputs `A` and `B`; no mutation is required.
- `math_compare`: `<field name="OP">` with `EQ`, `NEQ`, `LT`, `LTE`, `GT`, or `GTE`; inputs
  `A` and `B`.

```xml
<block type="math_add" id="add_one">
  <mutation items="2"></mutation>
  <value name="NUM0">
    <block type="math_number" id="num_base">
      <field name="NUM">1</field>
    </block>
  </value>
  <value name="NUM1">
    <block type="math_number" id="num_delta">
      <field name="NUM">2</field>
    </block>
  </value>
</block>
```

#### Text

- `text`: `<field name="TEXT">hello</field>`.
- `text_join`: include `<mutation items="N"></mutation>` and inputs `ADD0` ... `ADD<N-1>`.
- `text_compare`: `<field name="OP">` with `LT`, `EQUAL`, `NEQ`, or `GT`; inputs `TEXT1` and
  `TEXT2`.
- `text_contains`: include `<mutation mode="..." />` with the same mode as `<field name="OP">`
  (`CONTAINS`, `CONTAINS_ANY`, or `CONTAINS_ALL`); inputs `TEXT` and `PIECE`.
- `text_split`: include `<mutation mode="..." />` with the same mode as `<field name="OP">`
  (`SPLIT`, `SPLITATFIRST`, `SPLITATANY`, or `SPLITATFIRSTOFANY`); inputs `TEXT` and `AT`.
- Use `text_compare` for exact string or decimal-buffer equality (for example distinguishing
  `"0."` from `"0"`). Do not use `logic_compare` (`EQ`/`NEQ`) for that check: its equality can
  coerce numeric-looking strings, so `"0."` and `"0"` may compare equal.

```xml
<block type="text_join" id="join_message">
  <mutation items="2"></mutation>
  <value name="ADD0">
    <block type="text" id="text_prefix">
      <field name="TEXT">Value: </field>
    </block>
  </value>
  <value name="ADD1">
    <block type="lexical_variable_get" id="get_value">
      <field name="VAR">global value</field>
    </block>
  </value>
</block>
```

#### Logic

- `logic_boolean`: `<field name="BOOL">TRUE</field>` or `FALSE`.
- `logic_compare`: `<field name="OP">EQ</field>` or `NEQ`; inputs `A` and `B` (any types).
- `logic_operation`: `<mutation items="2"></mutation>`, `<field name="OP">AND</field>` or `OR`,
  and inputs `A`/`B` (plus `BOOL2`, ... for larger mutator counts).
- `logic_negate`: input `BOOL`.

```xml
<block type="logic_compare" id="check_three">
  <field name="OP">EQ</field>
  <value name="A">
    <block type="lexical_variable_get" id="get_count_if">
      <field name="VAR">global count</field>
    </block>
  </value>
  <value name="B">
    <block type="math_number" id="num_three">
      <field name="NUM">3</field>
    </block>
  </value>
</block>
```

#### Control

- `controls_if` with no else: inputs `IF0` and `DO0`, no mutation needed.
- `controls_if` with else: add `<mutation else="1"></mutation>` and a statement named `ELSE`.
- `controls_if` with else-if branches: add `elseif="N"` and additional `IF1`/`DO1`, ... inputs.
  Both `elseif` and `else` may be present.
- `controls_while`: inputs `TEST` and `DO`.
- `controls_forRange`: field `VAR` and inputs `START`, `END`, `STEP`, `DO`.

```xml
<block type="controls_if" id="choose_label">
  <mutation else="1"></mutation>
  <value name="IF0">
    <!-- boolean condition -->
  </value>
  <statement name="DO0">
    <!-- then branch -->
  </statement>
  <statement name="ELSE">
    <!-- else branch -->
  </statement>
</block>
```

Sequential statement blocks chain with `<next>` inside the previous statement block. Value blocks
are nested inside `<value name="...">` elements.

#### Procedures — share repeated logic

When several events or buttons repeat the same logic (for example calculator digit/operator
handling), extract it into a procedure instead of duplicating blocks. Use
`procedures_defnoreturn`/`procedures_callnoreturn` for actions and
`procedures_defreturn`/`procedures_callreturn` for computations. These blocks require a
`<mutation>` child; use an empty `<mutation />` for a zero-argument definition.

```xml
<block type="procedures_defnoreturn" id="proc_handle_digit">
  <mutation>
    <arg name="d" />
  </mutation>
  <field name="NAME">handleDigit</field>
  <field name="VAR0">d</field>
  <statement name="STACK">
    <!-- Body: reference parameter d with lexical_variable_get VAR="d" -->
  </statement>
</block>

<block type="procedures_callnoreturn" id="call_handle_digit">
  <mutation name="handleDigit">
    <arg name="d" />
  </mutation>
  <field name="PROCNAME">handleDigit</field>
  <value name="ARG0">
    <block type="text" id="arg_digit_seven">
      <field name="TEXT">7</field>
    </block>
  </value>
</block>
```

For a returning procedure, put the result in `<value name="RETURN">` on
`procedures_defreturn` and call it with `procedures_callreturn`. Keep the definition `NAME`, call
`PROCNAME`, and argument names/order in sync.

### 3.4 Color integer formatting

App Inventor colors are 32-bit ARGB values. There are two different textual forms:

1. **`.scm` designer properties**: an `&HAARRGGBB` string, for example
   `"BackgroundColor": "&HFFFF0000"` for opaque red. Use the default string printed by
   `ai2cli describe <Component>` when you do not need to override it.
2. **`.bky` blocks**: use a color picker block such as `color_red`, whose field is a CSS-style
   `#rrggbb` string:

   ```xml
   <block type="color_red" id="red">
     <field name="COLOR">#ff0000</field>
   </block>
   ```

   The color block outputs a number. In generated YAIL, opaque colors are signed 32-bit integers:
   red `#ffff0000` is `-65536`, black `#ff000000` is `-16777216`. Do not write the `&H...` string
   inside a `.bky` color block. If a block setter expects a `number` (for example
   `Label.TextColor`), connect a color block or number block, not a `text` block.

### 3.5 Calculator post-mortem lessons

These lessons came from building and reviewing the Calculator app:

1. **Extract shared logic into procedures.** Do not copy the same handler blocks into every
   button event. Put the shared work in a `procedures_defnoreturn` or `procedures_defreturn`
   definition and call it from each event with `procedures_callnoreturn` or
   `procedures_callreturn` (see the Procedures subsection above for the mutation/argument
   shape).
2. **Use `text_compare` for string/decimal-buffer equality.** For calculator-style display
   buffers, compare strings with `text_compare` (`TEXT1`/`TEXT2`, fields `OP` = `EQUAL`, `NEQ`,
   `LT`, or `GT`). A `logic_compare` equality check can treat `"0."` and `"0"` as equal because
   numeric-looking text is coerced; that produces wrong decimal-entry/backspace behavior.
3. **Add 8dp spacer rows inside a `VerticalArrangement`.** Button rows and panels need vertical
   breathing room. Insert an empty transparent `Label` between rows as a spacer row, with
   `"Height": "8"`, `"Text": ""`, `"HasMargins": "False"`, and a transparent background:

   ```json
   {
     "$Name": "RowGap1",
     "$Type": "Label",
     "$Version": "6",
     "Uuid": "1000000046",
     "Text": "",
     "Width": "320",
     "Height": "8",
     "HasMargins": "False",
     "BackgroundColor": "&H00FFFFFF",
     "FontSize": "1.0"
   }
   ```

   Use `ai2cli describe Label`/`init` for the current `$Version` and a unique `Uuid`; adjust
   `Width` to the parent layout's fill width.
4. **Stagger top-level block `x`/`y` coordinates.** Hand-authored `.bky` files that omit layout
   coordinates (or place every top-level block at the same point) open as an unreadable pile in
   the Blockly editor. Give each top-level event, procedure, or variable declaration its own
   `x`/`y` position, for example columns at `x="40"` and `x="420"` with `y` incremented by
   roughly 300 per block. Coordinates do not affect validation or generated YAIL.

Validation also has a fast preflight over the `.bky` XML: malformed XML and blocks missing
required `<mutation>` tags (including `text_contains`/`text_split`, procedure blocks, and
component blocks) fail immediately with `Invalid .bky XML` instead of stalling Blockly loading.
The preflight requires `<mutation mode="..." />` on `text_contains`/`text_split` and
`<mutation items="N" />` on `math_add`, `math_multiply`, `text_join`, and `logic_operation`.

## 4. Verified copy-pasteable templates

Each template below is a complete `Screen1` pair. The markers
`<!-- ai2cli-example: ... -->` are also used by `test/authoring-guide.test.js`, which extracts every
pair and runs it through `ai2cli validate` and `ai2cli generate-yail`.

### Template 1 — Button Click updates a Label

<!-- ai2cli-example: button-label-update -->

```scm
#|
$JSON
{
  "YaVersion": "239",
  "Source": "Form",
  "Properties": {
    "$Name": "Screen1",
    "$Type": "Form",
    "$Version": "32",
    "Uuid": "1100000000",
    "Title": "Button Label Demo",
    "$Components": [
      {
        "$Name": "Button1",
        "$Type": "Button",
        "$Version": "8",
        "Uuid": "1000000001",
        "Text": "Tap me"
      },
      {
        "$Name": "Label1",
        "$Type": "Label",
        "$Version": "6",
        "Uuid": "1000000002",
        "Text": "Waiting..."
      }
    ]
  }
}
|#
```

```bky
<xml xmlns="https://developers.google.com/blockly/xml">
  <block type="component_event" id="event_button_click">
    <mutation component_type="Button" is_generic="false" instance_name="Button1" event_name="Click"></mutation>
    <field name="COMPONENT_SELECTOR">Button1</field>
    <statement name="DO">
      <block type="component_set_get" id="set_label_text">
        <mutation component_type="Label" set_or_get="set" property_name="Text" is_generic="false" instance_name="Label1"></mutation>
        <field name="COMPONENT_SELECTOR">Label1</field>
        <field name="PROP">Text</field>
        <value name="VALUE">
          <block type="text" id="text_hello">
            <field name="TEXT">Button clicked</field>
          </block>
        </value>
      </block>
    </statement>
  </block>
</xml>
```

<!-- /ai2cli-example -->

### Template 2 — Read TextBox input and update a Label

<!-- ai2cli-example: textbox-input -->

```scm
#|
$JSON
{
  "YaVersion": "239",
  "Source": "Form",
  "Properties": {
    "$Name": "Screen1",
    "$Type": "Form",
    "$Version": "32",
    "Uuid": "1200000000",
    "Title": "Text Box Demo",
    "$Components": [
      {
        "$Name": "TextBox1",
        "$Type": "TextBox",
        "$Version": "15",
        "Uuid": "1100000001",
        "Hint": "Type here"
      },
      {
        "$Name": "Button1",
        "$Type": "Button",
        "$Version": "8",
        "Uuid": "1100000002",
        "Text": "Show"
      },
      {
        "$Name": "Label1",
        "$Type": "Label",
        "$Version": "6",
        "Uuid": "1100000003",
        "Text": "Waiting..."
      }
    ]
  }
}
|#
```

```bky
<xml xmlns="https://developers.google.com/blockly/xml">
  <block type="component_event" id="event_show_click">
    <mutation component_type="Button" is_generic="false" instance_name="Button1" event_name="Click"></mutation>
    <field name="COMPONENT_SELECTOR">Button1</field>
    <statement name="DO">
      <block type="component_set_get" id="set_label_text">
        <mutation component_type="Label" set_or_get="set" property_name="Text" is_generic="false" instance_name="Label1"></mutation>
        <field name="COMPONENT_SELECTOR">Label1</field>
        <field name="PROP">Text</field>
        <value name="VALUE">
          <block type="text_join" id="join_you_typed">
            <mutation items="2"></mutation>
            <value name="ADD0">
              <block type="text" id="text_prefix">
                <field name="TEXT">You typed: </field>
              </block>
            </value>
            <value name="ADD1">
              <block type="component_set_get" id="get_textbox_text">
                <mutation component_type="TextBox" set_or_get="get" property_name="Text" is_generic="false" instance_name="TextBox1"></mutation>
                <field name="COMPONENT_SELECTOR">TextBox1</field>
                <field name="PROP">Text</field>
              </block>
            </value>
          </block>
        </value>
      </block>
    </statement>
  </block>
</xml>
```

<!-- /ai2cli-example -->

### Template 3 — Clock Timer updates a Label with the current time

<!-- ai2cli-example: clock-timer -->

```scm
#|
$JSON
{
  "YaVersion": "239",
  "Source": "Form",
  "Properties": {
    "$Name": "Screen1",
    "$Type": "Form",
    "$Version": "32",
    "Uuid": "1300000000",
    "Title": "Clock Demo",
    "$Components": [
      {
        "$Name": "Label1",
        "$Type": "Label",
        "$Version": "6",
        "Uuid": "1200000001",
        "Text": "No time yet"
      },
      {
        "$Name": "Clock1",
        "$Type": "Clock",
        "$Version": "4",
        "Uuid": "1200000002",
        "TimerEnabled": "True",
        "TimerInterval": "1000"
      }
    ]
  }
}
|#
```

```bky
<xml xmlns="https://developers.google.com/blockly/xml">
  <block type="component_event" id="clock_timer_event">
    <mutation component_type="Clock" is_generic="false" instance_name="Clock1" event_name="Timer"></mutation>
    <field name="COMPONENT_SELECTOR">Clock1</field>
    <statement name="DO">
      <block type="component_set_get" id="set_label_time">
        <mutation component_type="Label" set_or_get="set" property_name="Text" is_generic="false" instance_name="Label1"></mutation>
        <field name="COMPONENT_SELECTOR">Label1</field>
        <field name="PROP">Text</field>
        <value name="VALUE">
          <block type="component_method" id="call_format_time">
            <mutation component_type="Clock" is_generic="false" instance_name="Clock1" method_name="FormatTime"></mutation>
            <field name="COMPONENT_SELECTOR">Clock1</field>
            <value name="ARG0">
              <block type="component_method" id="call_clock_now">
                <mutation component_type="Clock" is_generic="false" instance_name="Clock1" method_name="Now"></mutation>
                <field name="COMPONENT_SELECTOR">Clock1</field>
              </block>
            </value>
          </block>
        </value>
      </block>
    </statement>
  </block>
</xml>
```

<!-- /ai2cli-example -->

### Template 4 — Global counter with if/else logic

<!-- ai2cli-example: if-else-global -->

```scm
#|
$JSON
{
  "YaVersion": "239",
  "Source": "Form",
  "Properties": {
    "$Name": "Screen1",
    "$Type": "Form",
    "$Version": "32",
    "Uuid": "1400000000",
    "Title": "Counter Demo",
    "$Components": [
      {
        "$Name": "Button1",
        "$Type": "Button",
        "$Version": "8",
        "Uuid": "1300000001",
        "Text": "Count"
      },
      {
        "$Name": "Label1",
        "$Type": "Label",
        "$Version": "6",
        "Uuid": "1300000002",
        "Text": "Count: 0"
      }
    ]
  }
}
|#
```

```bky
<xml xmlns="https://developers.google.com/blockly/xml">
  <block type="global_declaration" id="global_count">
    <field name="NAME">count</field>
    <value name="VALUE">
      <block type="math_number" id="num_count_init">
        <field name="NUM">0</field>
      </block>
    </value>
  </block>
  <block type="component_event" id="event_count_click">
    <mutation component_type="Button" is_generic="false" instance_name="Button1" event_name="Click"></mutation>
    <field name="COMPONENT_SELECTOR">Button1</field>
    <statement name="DO">
      <block type="lexical_variable_set" id="set_global_count">
        <field name="VAR">global count</field>
        <value name="VALUE">
          <block type="math_add" id="add_one">
            <mutation items="2"></mutation>
            <value name="NUM0">
              <block type="lexical_variable_get" id="get_global_count">
                <field name="VAR">global count</field>
              </block>
            </value>
            <value name="NUM1">
              <block type="math_number" id="num_one">
                <field name="NUM">1</field>
              </block>
            </value>
          </block>
        </value>
        <next>
          <block type="controls_if" id="if_count_is_three">
            <mutation else="1"></mutation>
            <value name="IF0">
              <block type="logic_compare" id="compare_count_three">
                <field name="OP">EQ</field>
                <value name="A">
                  <block type="lexical_variable_get" id="get_count_for_if">
                    <field name="VAR">global count</field>
                  </block>
                </value>
                <value name="B">
                  <block type="math_number" id="num_three">
                    <field name="NUM">3</field>
                  </block>
                </value>
              </block>
            </value>
            <statement name="DO0">
              <block type="component_set_get" id="set_label_exact">
                <mutation component_type="Label" set_or_get="set" property_name="Text" is_generic="false" instance_name="Label1"></mutation>
                <field name="COMPONENT_SELECTOR">Label1</field>
                <field name="PROP">Text</field>
                <value name="VALUE">
                  <block type="text" id="text_exact">
                    <field name="TEXT">Exactly three</field>
                  </block>
                </value>
              </block>
            </statement>
            <statement name="ELSE">
              <block type="component_set_get" id="set_label_not_exact">
                <mutation component_type="Label" set_or_get="set" property_name="Text" is_generic="false" instance_name="Label1"></mutation>
                <field name="COMPONENT_SELECTOR">Label1</field>
                <field name="PROP">Text</field>
                <value name="VALUE">
                  <block type="text" id="text_not_exact">
                    <field name="TEXT">Not three</field>
                  </block>
                </value>
              </block>
            </statement>
          </block>
        </next>
      </block>
    </statement>
  </block>
</xml>
```

<!-- /ai2cli-example -->

## 5. Common failure points

- **Missing wrapper markers**: `.scm` must contain `#|\n$JSON\n` before the JSON object and
  `\n|#` after it.
- **Wrong `$Version`**: copy versions from `ai2cli describe <Component>`, not from old fixtures.
- **Stale `YaVersion`/form `Uuid`**: use `ai2cli init` (or the current vendored metadata) for new
  files; do not copy `YaVersion` values from old fixtures, and keep form/component `Uuid`s unique.
- **Wrong component type**: `$Type` and the block mutation's `component_type` must match the
  component name in `simple_components.json`.
- **Unknown instance**: `instance_name` / `COMPONENT_SELECTOR` must match a component `$Name` in
  the `.scm`.
- **Unknown event/property/method**: use only names printed by `describe`.
- **Wrong input names**: component method arguments use `ARG0`...; property setters use `VALUE`;
  event bodies use a `DO` statement input; sequence statements use `<next>`.
- **Missing mutator counts**: `math_add`, `math_multiply`, `text_join`, and `logic_operation`
  need `items="N"`; `controls_if` needs `else="1"` for an else branch.
- **Missing `<mutation>` tags**: `text_contains`/`text_split` need `<mutation mode="...">`;
  procedure and component blocks need `<mutation>`; `validate` rejects these quickly in the XML
  preflight instead of stalling Blockly.
- **Wrong equality block for text buffers**: use `text_compare` for string/decimal-buffer
  equality; `logic_compare` may coerce `"0."` and `"0"` to the same number.
- **Cramped or unreadable blocks**: seed `VerticalArrangement` rows with empty 8dp spacer
  `Label`s and give every top-level block distinct `x`/`y` coordinates.
- **Wrong variable names**: global getters/setters use `VAR` = `global <name>`; the declaration's
  `NAME` is just `<name>`.
- **Wrong color form**: `.scm` uses `&HAARRGGBB`; `.bky` color picker blocks use `#rrggbb`.

Run `node bin/ai2cli.js validate <project-dir>` after every edit. Use
`node bin/ai2cli.js generate-yail <project-dir>` when you need to inspect the generated YAIL.
