#!/usr/bin/env bash
# Provision the pinned upstream App Inventor buildserver for `ai2cli build`.
#
# Requirements: git, a full JDK (17 used), Apache Ant 1.10+ (network is used
# only for this provisioning step). The resulting toolchain lives in the
# gitignored `.toolchain/buildserver` directory; no large binaries or licenses
# are committed. Upstream code is Apache-2.0; staged Android tools retain their
# upstream Android SDK / Apache-2.0 notices under licenses/.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO_URL="${AI2CLI_UPSTREAM_REPO:-https://github.com/mit-cml/appinventor-sources.git}"
COMMIT="${AI2CLI_UPSTREAM_COMMIT:-7109052d8fd0dac78c54d3bf711e00d787ea04ce}"
DEST="${AI2CLI_TOOLCHAIN:-$REPO_ROOT/.toolchain/buildserver}"
WORK="${AI2CLI_BUILDSERVER_WORK:-$REPO_ROOT/.toolchain/upstream-sources}"
LOG_DIR="$(dirname "$DEST")"
BUILD_LOG="${AI2CLI_BUILD_LOG:-$LOG_DIR/buildserver-build.log}"

fail() {
  echo "provision-buildserver: $*" >&2
  exit 1
}

command -v git >/dev/null 2>&1 || fail "git is required (for the pinned upstream checkout)."

if [ "${AI2CLI_PROVISION_FORCE:-0}" != "1" ] \
  && [ -f "$DEST/run/lib/BuildServer.jar" ] \
  && [ -f "$DEST/manifest.json" ] \
  && grep -q "\"upstreamCommit\": \"$COMMIT\"" "$DEST/manifest.json"; then
  echo "Buildserver toolchain already provisioned at $DEST (commit $COMMIT)."
  echo "Set AI2CLI_PROVISION_FORCE=1 to rebuild."
  exit 0
fi

# Resolve a JDK. JAVA_HOME is preferred; otherwise derive it from `java` on PATH.
if [ -z "${JAVA_HOME:-}" ]; then
  if command -v java >/dev/null 2>&1; then
    JAVA_BIN_FOUND="$(command -v java)"
    if command -v readlink >/dev/null 2>&1; then
      JAVA_BIN_REAL="$(readlink -f "$JAVA_BIN_FOUND" 2>/dev/null || echo "$JAVA_BIN_FOUND")"
    else
      JAVA_BIN_REAL="$JAVA_BIN_FOUND"
    fi
    JAVA_HOME="$(cd "$(dirname "$JAVA_BIN_REAL")/.." && pwd)"
    export JAVA_HOME
  else
    fail "JDK not found. Install JDK 17, set JAVA_HOME to the JDK directory, or put java on PATH."
  fi
fi
JAVA_BIN="$JAVA_HOME/bin/java"
[ -x "$JAVA_BIN" ] || fail "JAVA_HOME=$JAVA_HOME does not contain an executable bin/java. Install JDK 17 or fix JAVA_HOME."

if command -v ant >/dev/null 2>&1; then
  ANT_BIN="$(command -v ant)"
elif [ -n "${ANT_HOME:-}" ] && [ -x "$ANT_HOME/bin/ant" ]; then
  ANT_BIN="$ANT_HOME/bin/ant"
else
  fail "Apache Ant 1.10+ not found. Install Ant, set ANT_HOME, or put ant on PATH."
fi

export JAVA_HOME
export PATH="$JAVA_HOME/bin:$(dirname "$ANT_BIN"):$PATH"

mkdir -p "$WORK" "$LOG_DIR"
if [ ! -d "$WORK/.git" ]; then
  git -C "$WORK" init -q
fi
if git -C "$WORK" remote get-url origin >/dev/null 2>&1; then
  git -C "$WORK" remote set-url origin "$REPO_URL"
else
  git -C "$WORK" remote add origin "$REPO_URL"
fi
git -C "$WORK" sparse-checkout init --cone
git -C "$WORK" sparse-checkout set \
  appinventor/buildserver \
  appinventor/build-common.xml \
  appinventor/build.xml \
  appinventor/common \
  appinventor/components \
  appinventor/components-common \
  appinventor/lib \
  appinventor/PlayerApp

echo "Fetching pinned appinventor-sources@$COMMIT..."
if ! git -C "$WORK" fetch --depth 1 origin "$COMMIT" >"$LOG_DIR/fetch.log" 2>&1; then
  tail -20 "$LOG_DIR/fetch.log" >&2
  fail "git fetch of $COMMIT failed (network is needed only for provisioning)."
fi
if ! git -C "$WORK" checkout --force --detach FETCH_HEAD >"$LOG_DIR/checkout.log" 2>&1; then
  tail -20 "$LOG_DIR/checkout.log" >&2
  fail "git checkout of $COMMIT failed."
fi

echo "Building upstream buildserver: ant -f appinventor/buildserver/build.xml BuildServer"
if ! (cd "$WORK" && "$ANT_BIN" -f appinventor/buildserver/build.xml BuildServer) >"$BUILD_LOG" 2>&1; then
  echo "--- tail of $BUILD_LOG ---" >&2
  tail -60 "$BUILD_LOG" >&2
  fail "Upstream buildserver Ant build failed. Full log: $BUILD_LOG"
fi

SRC_RUN_LIB="$WORK/appinventor/buildserver/build/run/lib"
[ -f "$SRC_RUN_LIB/BuildServer.jar" ] || fail "Build succeeded but $SRC_RUN_LIB/BuildServer.jar is missing."
[ -f "$WORK/LICENSE" ] || fail "Upstream LICENSE not found at $WORK/LICENSE."
ANDROID_LICENSE="$WORK/appinventor/lib/android/LICENSE"
[ -f "$ANDROID_LICENSE" ] || fail "Android tool license not found at $ANDROID_LICENSE."

STAGE_TMP="$(mktemp -d "${TMPDIR:-/tmp}/ai2cli-toolchain-XXXXXX")"
trap 'rm -rf "$STAGE_TMP"' EXIT
mkdir -p "$STAGE_TMP/run/lib" "$STAGE_TMP/tools/linux" "$STAGE_TMP/tools/mac" "$STAGE_TMP/tools/windows" "$STAGE_TMP/licenses"
cp "$SRC_RUN_LIB"/*.jar "$STAGE_TMP/run/lib/"

# Stage the exact pinned Android build tools from upstream lib/android/tools.
# The compiled BuildServer.jar also embeds copies under /tools and /files and
# extracts them to a temp directory at runtime; these staged copies preserve
# the pinned provenance for inspection/verification.
TOOLS_SRC="$WORK/appinventor/lib/android/tools"
for platform in linux mac windows; do
  if [ -d "$TOOLS_SRC/$platform" ]; then
    cp -a "$TOOLS_SRC/$platform/." "$STAGE_TMP/tools/$platform/"
  fi
done
cp "$TOOLS_SRC/d8.jar" "$STAGE_TMP/tools/"
cp "$TOOLS_SRC/apksigner.jar" "$STAGE_TMP/tools/"
cp "$TOOLS_SRC/bundletool-all-1.7.1.jar" "$STAGE_TMP/tools/bundletool.jar"
cp "$TOOLS_SRC/dx.jar" "$STAGE_TMP/tools/"
cp "$WORK/appinventor/lib/android/legacy/org.apache.http.legacy.jar" "$STAGE_TMP/tools/"
cp "$WORK/appinventor/lib/android/android-36/android.jar" "$STAGE_TMP/tools/android.jar"
chmod ugo+rx "$STAGE_TMP"/tools/*/aapt "$STAGE_TMP"/tools/*/aapt2 "$STAGE_TMP"/tools/*/zipalign 2>/dev/null || true

cp "$WORK/LICENSE" "$STAGE_TMP/licenses/appinventor-LICENSE.txt"
cp "$ANDROID_LICENSE" "$STAGE_TMP/licenses/android-sdk-LICENSE.txt"

JAVA_VERSION="$("$JAVA_BIN" -version 2>&1 | sed -n '1p')"
ANT_VERSION="$("$ANT_BIN" -version 2>&1 | sed -n '1p')"

TOOLCHAIN_DIR="$STAGE_TMP" UPSTREAM_REPO="$REPO_URL" UPSTREAM_COMMIT="$COMMIT" \
JAVA_VERSION="$JAVA_VERSION" ANT_VERSION="$ANT_VERSION" node <<'NODE'
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const dir = process.env.TOOLCHAIN_DIR;
const libDir = path.join(dir, 'run', 'lib');
const jars = fs.readdirSync(libDir).filter((name) => name.endsWith('.jar')).sort();
const tools = [];
function walk(relative) {
  const absolute = path.join(dir, relative);
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) {
      continue;
    }
    const child = path.posix.join(relative, entry.name);
    if (entry.isDirectory()) {
      walk(child);
    } else if (entry.isFile()) {
      tools.push(child);
    }
  }
}
walk('tools');
tools.sort();
const sha256 = (file) =>
  crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const manifest = {
  schema: 1,
  upstreamRepo: process.env.UPSTREAM_REPO,
  upstreamCommit: process.env.UPSTREAM_COMMIT,
  builtAt: new Date().toISOString(),
  platform: process.platform,
  arch: process.arch,
  javaVersion: process.env.JAVA_VERSION,
  antVersion: process.env.ANT_VERSION,
  antTarget: 'ant -f appinventor/buildserver/build.xml BuildServer',
  invocation: {
    command: 'java',
    jvmArgs: [
      '-Djava.awt.headless=true',
      '-Dfile.encoding=UTF-8',
      '-cp',
      'run/lib/*',
    ],
    mainClass: 'com.google.appinventor.buildserver.Main',
    programArgs: [
      '--inputZipFile',
      '<project.aia>',
      '--userName',
      '<name>',
      '--outputDir',
      '<dir>',
      '--ext',
      'apk|aab',
      '--dexCacheDir',
      '<dex-cache-dir>',
    ],
    notes: [
      'ai2cli resolves java from AI2CLI_JAVA, JAVA_HOME/bin/java, or java on PATH and prepends the JDK bin directory to PATH for buildserver child processes.',
      'BuildServer.jar embeds /files/* and /tools/* resources (android.jar, d8.jar, apksigner.jar, bundletool.jar, aapt/aapt2/zipalign, runtime/component jars) and extracts them to a temp directory at runtime. Staged tools/ mirrors the pinned upstream lib/android/tools copies.',
      'Upstream Main has no --keystore option; ai2cli injects an optional user keystore as android.keystore into the temporary .aia input, matching ProjectBuilder project-root keystore convention. Otherwise ProjectBuilder generates an ephemeral debug keystore in its temp project dir and copies it to its temp outputDir, which ai2cli deletes.',
    ],
  },
  jars,
  jarSha256: {
    'run/lib/BuildServer.jar': sha256(path.join(libDir, 'BuildServer.jar')),
  },
  tools,
  licenses: ['licenses/appinventor-LICENSE.txt', 'licenses/android-sdk-LICENSE.txt'],
};
fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
NODE

mkdir -p "$(dirname "$DEST")"
rm -rf "$DEST"
mv "$STAGE_TMP" "$DEST"
trap - EXIT

echo "Provisioned buildserver toolchain at $DEST"
echo "  jars: $(find "$DEST/run/lib" -maxdepth 1 -name '*.jar' | wc -l)"
echo "  manifest: $DEST/manifest.json"
echo "  licenses: $DEST/licenses/"
