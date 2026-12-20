#!/usr/bin/env bash
# Re-provision vendor/appinventor from the pinned mit-cml/appinventor-sources commit.
#
# Requirements: git, a full JDK (17 used), Apache Ant 1.10.15+, network access for
# the single upstream clone/fetch. The CLI itself needs none of these afterward.
set -euo pipefail

REPO_URL="https://github.com/mit-cml/appinventor-sources.git"
COMMIT="7109052d8fd0dac78c54d3bf711e00d787ea04ce"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${DEST:-$ROOT/vendor/appinventor}"
WORK="${WORK:-/tmp/ai2cli-upstream-provision}"

command -v git >/dev/null || { echo "git is required" >&2; exit 1; }
command -v java >/dev/null || { echo "java (full JDK) is required" >&2; exit 1; }
command -v ant >/dev/null || { echo "ant is required" >&2; exit 1; }

if [ ! -d "$WORK/.git" ]; then
  mkdir -p "$WORK"
  git -C "$WORK" init -q
  git -C "$WORK" remote add origin "$REPO_URL"
else
  git -C "$WORK" remote set-url origin "$REPO_URL"
fi
git -C "$WORK" fetch --depth 1 origin "$COMMIT"
git -C "$WORK" sparse-checkout init --cone
git -C "$WORK" sparse-checkout set \
  appinventor/blocklyeditor \
  appinventor/components \
  appinventor/common \
  appinventor/lib \
  appinventor/appengine/war/static/js
git -C "$WORK" checkout --detach FETCH_HEAD

(cd "$WORK/appinventor/components" && ant all)
(cd "$WORK/appinventor/blocklyeditor" && ant BlocklyCompile BlocklyTranslationGenerator)

mkdir -p "$DEST/msg" "$DEST/plugins" "$DEST/src/blocklyeditor" "$DEST/src/blockly"
cp "$WORK/LICENSE" "$DEST/LICENSE"
cp "$WORK/appinventor/build/blocklyeditor/blockly-all.js" "$DEST/blockly-all.js"
cp "$WORK/appinventor/build/components/simple_components.json" "$DEST/simple_components.json"
cp "$WORK/appinventor/build/components/simple_components_build_info.json" "$DEST/simple_components_build_info.json"
{ printf 'var componentTypeJson = '; cat "$DEST/simple_components.json"; } > "$DEST/component-types.js"
cp "$WORK/appinventor/build/blocklyeditor/msg/messages.nocache.js" "$DEST/msg/"
for f in scroll-options workspace-search block-dynamic-connection blockly-field-colour workspace-multiselect; do
  cp "$WORK/appinventor/appengine/war/static/js/${f}"*.min.js "$DEST/plugins/"
done
cp "$WORK/appinventor/lib/blockly/blockly_compressed.js" "$DEST/src/blockly/"
mkdir -p "$DEST/src/components/common"
cp "$WORK/appinventor/components/src/com/google/appinventor/components/common/YaVersion.java" \
  "$DEST/src/components/common/YaVersion.java"
(
  cd "$WORK/appinventor/blocklyeditor/src"
  find . -maxdepth 2 -name '*.js' -not -path './demos/*' -not -path './msg/*' -print0 \
    | tar --null -T - -cf - \
    | (cd "$DEST/src/blocklyeditor" && tar -xf -)
)

echo "Provisioned $DEST from appinventor-sources@$COMMIT"
