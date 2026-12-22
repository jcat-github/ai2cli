# Local App Inventor Reference Documentation (Markdown)

This directory contains a Markdown conversion of the official MIT App Inventor
component and built-in block reference pages. It is stored locally so the `.ai2`
DSL implementation, documentation, and AI agents can consult authoritative
component/block descriptions without network access.

## Sources

- Components: <https://ai2a.appinventor.mit.edu/reference/components/>
- Built-in blocks: <https://ai2a.appinventor.mit.edu/reference/blocks/>

Retrieved and converted to Markdown on 2026-12-21.

## Local layout

- `components/index.md` — component categories, linking to:
  `userinterface.md`, `layout.md`, `media.md`, `animation.md`, `maps.md`,
  `charts.md`, `datascience.md`, `sensors.md`, `social.md`, `storage.md`,
  `connectivity.md`, `legomindstorms.md`, `experimental.md`
- `blocks/index.md` — built-in block categories, linking to:
  `control.md`, `logic.md`, `math.md`, `matrices.md`, `text.md`, `lists.md`,
  `dictionaries.md`, `colors.md`, `variables.md`, `procedures.md`

Every page includes its upstream source URL. Component properties, events, and
methods are rendered as Markdown lists with the original property type/flag
annotations (for example `(text)`, `(number bo)`, `(number wo bo)`). Block pages
preserve headings, descriptions, lists, and tables; illustrations are omitted
in this text copy (image-only sections keep an `_[image: name]_` marker so the
original block image name remains searchable).

Each component section and each block section also includes its `.ai2` DSL
syntax:

- Components have a `### DSL syntax` subsection with a declaration using the
  component's properties, block property get/set forms, all event handler
  signatures (`when Instance.Event(...)`), and all method calls
  (`call Instance.Method(...)` / `result = call Instance.Method(...)`).
- Blocks have a `**DSL syntax:**` line showing the supported `.ai2` DSL form,
  or a note naming the `raw_xml` escape hatch and equivalent Blockly block type
  when the block is not modeled natively.

Links to other upstream documentation pages outside these reference sections
remain absolute upstream URLs so they work online.

## Attribution and license

The original documentation content is © 2012-2026 Massachusetts Institute of
Technology and is licensed under the Creative Commons
Attribution-ShareAlike 4.0 International License
(<http://creativecommons.org/licenses/by-sa/4.0/>), as stated on the upstream
pages. This Markdown conversion preserves the content and attribution for
offline use.

## Use with the `.ai2` DSL

- `docs/DSL_GUIDE.md` maps the DSL's supported subset to the official component
  and built-in block terminology and uses `raw_xml` for specialized blocks.
- When adding DSL syntax or documenting behavior, use these local references as
  the source of truth for component properties, events, methods, and built-in
  block names/semantics, alongside the vendored `simple_components.json` and
  `vendor/appinventor/` metadata used by the compiler.
- The component reference lists designer/block property details, events, and
  methods for every built-in component; the blocks reference documents the
  built-in control, logic, math, matrix, text, list, dictionary, color,
  variable, and procedure blocks. Anything not yet modeled by DSL syntax can be
  spliced with `raw_xml """..."""`.
