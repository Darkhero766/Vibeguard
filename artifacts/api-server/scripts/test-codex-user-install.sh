#!/usr/bin/env bash
# Linux integration test with real Codex CLI, util-linux script and published assets.
set -euo pipefail
installer="$(cd "$(dirname "$0")" && pwd)/install-candidate.sh"
home="$(mktemp -d)"
trap 'rm -rf "$home"' EXIT
export HOME="$home" CODEX_HOME="$home/.codex"
mkdir -m700 "$CODEX_HOME"
git init -q "$home/first project"
git init -q "$home/second"
export installer
run_install() {
  printf '%s\n' "$1" | script -qec 'bash "$installer"' /dev/null
}
cd "$home/first project"
run_install ''
test ! -e "$CODEX_HOME/config.toml"
run_install c
test ! -e .codex
cp "$CODEX_HOME/config.toml" "$home/before"
run_install c
cmp "$home/before" "$CODEX_HOME/config.toml"
cd "$home/second"
codex mcp get vibesane_agentshield --json | node -e '
const assert = require("node:assert/strict");
const {enabled,transport:t} = JSON.parse(require("node:fs").readFileSync(0));
assert(enabled);
assert.deepEqual(JSON.parse(t.env.VIBESANE_ALLOWED_ROOTS_JSON),[process.env.HOME+"/first project"]);
assert.equal(require("node:fs").statSync(t.env.VIBESANE_JOB_STORE_DIR).mode & 0o777,0o700);
'
if run_install c; then echo 'Expected registration conflict' >&2; exit 1; fi
cmp "$home/before" "$CODEX_HOME/config.toml"
echo 'Codex user registration checks passed'
