#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

# Pinned, self-contained GitHub Release bootstrap. No npm registry is used.
readonly VERSION='0.7.0-beta.13'
readonly EXPECTED_PACKAGE_CONTENT_SHA256='e7853a0ac11eceacf6e4bcb651ad20ada6a4130984ae612d3eec05d9d2201dd6'
readonly TAG="foxy-v$VERSION"
readonly REPO='Darkhero766/Vibeguard'
readonly ARCHIVE="vibesane-foxy-$VERSION.tgz"
readonly API_URL="https://api.github.com/repos/$REPO/releases/tags/$TAG"
readonly RELEASE_BASE="https://github.com/$REPO/releases/download/$TAG"

fail() { printf 'Foxy installer: %s\n' "$1" >&2; exit 2; }
for command_name in node git curl tar; do
  command -v "$command_name" >/dev/null 2>&1 || fail "Install Node.js 24.22.3+ (24.x LTS) or 26.13.1+ (26.x LTS), Git, curl and tar first (missing $command_name)."
done
NODE_BIN="$(command -v node)"
node -e 'const [a,b,c]=process.versions.node.split(".").map(Number);const supported=(a===24&&(b>22||(b===22&&c>=3)))||(a===26&&(b>13||(b===13&&c>=1)));process.exitCode=supported?0:1' || {
  printf '%s\n' 'If using nvm, run nvm install 24 && nvm use 24, then check command -v codex before retrying. Global npm tools are per Node version.' >&2
  fail "Found $(node -v). Use Node.js 24.22.3+ (24.x LTS) or 26.13.1+ (26.x LTS)."
}
[[ -n "$HOME" && "$HOME" = /* ]] || fail 'HOME must be an absolute path.'

RELEASE_JSON="$(curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --tlsv1.2 --retry 2 \
  -H 'Accept: application/vnd.github+json' -H 'X-GitHub-Api-Version: 2022-11-28' "$API_URL")" \
  || fail "Foxy $VERSION is not published as a GitHub beta release yet; nothing was installed."

ASSET_DIGEST="$(FOXY_RELEASE_JSON="$RELEASE_JSON" FOXY_TAG="$TAG" FOXY_ARCHIVE="$ARCHIVE" FOXY_BASE="$RELEASE_BASE" node -e '
const r=JSON.parse(process.env.FOXY_RELEASE_JSON);
const a=r.assets?.find(x=>x.name===process.env.FOXY_ARCHIVE);
if(r.tag_name!==process.env.FOXY_TAG||r.draft!==false||r.prerelease!==true||!a||a.state!=="uploaded"
 || !Number.isSafeInteger(a.size)||a.size<1||a.size>8000000
 || a.browser_download_url!==process.env.FOXY_BASE+"/"+process.env.FOXY_ARCHIVE
 || typeof a.digest!=="string"||!/^sha256:[a-f0-9]{64}$/.test(a.digest)) {
 throw Error("The pinned prerelease or its SHA-256 asset metadata is invalid.");
}
process.stdout.write(a.digest);
')" || fail 'GitHub release metadata failed verification.'

TEMP_PARENT="${TMPDIR:-/tmp}"
if [[ "${TEMP_PARENT:0:1}" != "/" || ! -d "$TEMP_PARENT" || ! -w "$TEMP_PARENT" || -L "$TEMP_PARENT" ]]; then
  TEMP_PARENT="$HOME/.cache"
  [[ ! -L "$TEMP_PARENT" ]] || fail 'Refusing a symlinked fallback temporary directory.'
  mkdir -p "$TEMP_PARENT" || fail 'Could not create a private fallback temporary directory.'
  chmod 700 "$TEMP_PARENT"
fi
TEMP_DIR="$(mktemp -d "$TEMP_PARENT/foxy-install.XXXXXXXX")" || fail 'Could not create a temporary directory.'
chmod 700 "$TEMP_DIR"
trap 'rm -rf "$TEMP_DIR"' EXIT
curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --tlsv1.2 --retry 2 \
  "$RELEASE_BASE/$ARCHIVE" --output "$TEMP_DIR/$ARCHIVE" || fail 'Foxy archive download failed.'

ACTUAL_DIGEST="$(node -e 'const fs=require("node:fs"),c=require("node:crypto");process.stdout.write("sha256:"+c.createHash("sha256").update(fs.readFileSync(process.argv[1])).digest("hex"))' "$TEMP_DIR/$ARCHIVE")" \
  || fail 'Could not calculate package SHA-256.'
[[ "$ACTUAL_DIGEST" == "$ASSET_DIGEST" ]] || fail 'Package SHA-256 does not match GitHub release metadata.'

tar -tzf "$TEMP_DIR/$ARCHIVE" > "$TEMP_DIR/names" || fail 'The downloaded package is not a valid gzip tar archive.'
tar -tvzf "$TEMP_DIR/$ARCHIVE" > "$TEMP_DIR/details" || fail 'Could not inspect package archive entries.'
node -e '
const fs=require("node:fs"),n=fs.readFileSync(process.argv[1],"utf8").trim().split(/\r?\n/),d=fs.readFileSync(process.argv[2],"utf8").trim().split(/\r?\n/);
if(n.length<30||n.length>100||d.length!==n.length)throw Error("Unexpected archive entry count");
for(let i=0;i<n.length;i++){const p=n[i].replace(/\/$/,"");if((p!=="package"&&!p.startsWith("package/"))||p.includes("\\")||p.split("/").some(x=>!x||x==="."||x==="..")||!["-","d"].includes(d[i][0]))throw Error("Unsafe path, link or special archive entry");}
for(const f of ["package/package.json","package/LICENSE","package/NOTICE","package/THIRD_PARTY_NOTICES.txt","package/scripts/vibesane.mjs","package/scripts/agentshield-mcp-stdio.mjs","package/scripts/agentshield-cursor-stop.mjs","package/dist/agentshield.mjs"])if(!n.includes(f))throw Error("Missing "+f);
' "$TEMP_DIR/names" "$TEMP_DIR/details" || fail 'Foxy archive safety checks failed.'

mkdir "$TEMP_DIR/unpack"
tar -xzf "$TEMP_DIR/$ARCHIVE" -C "$TEMP_DIR/unpack" || fail 'Could not extract the verified Foxy package.'
PACKAGE_DIR="$TEMP_DIR/unpack/package"
FOXY_PACKAGE_DIR="$PACKAGE_DIR" FOXY_EXPECTED_PACKAGE_CONTENT_SHA256="$EXPECTED_PACKAGE_CONTENT_SHA256" node -e '
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const root=process.env.FOXY_PACKAGE_DIR;
const rootInfo=fs.lstatSync(root);
if(!rootInfo.isDirectory()||rootInfo.isSymbolicLink())throw Error("Package root is not a real directory");
const records=[];
function walk(directory,relative) {
  const names=fs.readdirSync(directory).sort();
  for(const name of names) {
    if(!name||name==="."||name===".."||name.includes("/")||name.includes("\\"))throw Error("Unsafe package entry name");
    const target=path.join(directory,name);
    const itemPath=relative?relative+"/"+name:name;
    const info=fs.lstatSync(target);
    if(info.isSymbolicLink())throw Error("Package content contains a symlink");
    if(info.isDirectory())walk(target,itemPath);
    else if(info.isFile()) {
      const bytes=fs.readFileSync(target);
      records.push({path:itemPath,bytes:bytes.length,sha256:crypto.createHash("sha256").update(bytes).digest("hex")});
    } else throw Error("Package content contains a special filesystem entry");
  }
}
walk(root,"");
records.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
if(records.length!==34)throw Error("Expected exactly 34 regular package files");
const aggregate=crypto.createHash("sha256");
let previous="";
for(const file of records) {
  if(!file.path||file.path.startsWith("/")||file.path.includes("\\")||file.path.split("/").some(part=>!part||part==="."||part==="..")||(previous&&previous>=file.path))throw Error("Invalid package manifest path ordering");
  previous=file.path;
  aggregate.update(file.path).update("\0").update(String(file.bytes)).update("\0").update(file.sha256).update("\0");
}
const actual=aggregate.digest("hex");
if(actual!==process.env.FOXY_EXPECTED_PACKAGE_CONTENT_SHA256)throw Error("Package content manifest does not match the independently pinned SHA-256");
' || fail 'Foxy package content manifest verification failed.'
FOXY_PACKAGE_DIR="$PACKAGE_DIR" FOXY_VERSION="$VERSION" node -e '
const fs=require("node:fs"),p=process.env.FOXY_PACKAGE_DIR,m=JSON.parse(fs.readFileSync(p+"/package.json","utf8"));
if(m.name!=="@vibesane/foxy"||m.version!==process.env.FOXY_VERSION||m.license!=="Apache-2.0"
 ||m.engines?.node!=="^24.22.3 || ^26.13.1"||m.bin?.foxy!=="./scripts/vibesane.mjs"
 ||m.bin?.vibesane!=="./scripts/vibesane.mjs"
 ||m.bin?.["vibesane-mcp"]!=="./scripts/agentshield-mcp-stdio.mjs"
 ||m.bin?.["vibesane-cursor-stop"]!=="./scripts/agentshield-cursor-stop.mjs")throw Error("Package identity, license or runtime mismatch");
' || fail 'Foxy package manifest validation failed.'

FOXY_HOME="$HOME/.local/share/foxy"
FOXY_BIN="$HOME/.local/bin"
for path in "$HOME/.local" "$HOME/.local/share" "$FOXY_HOME" "$FOXY_HOME/releases" "$FOXY_BIN"; do
  [[ ! -L "$path" ]] || fail "Refusing symlinked install path: $path"
done
mkdir -p "$FOXY_HOME/releases" "$FOXY_BIN"
chmod 700 "$FOXY_HOME" "$FOXY_HOME/releases" "$FOXY_BIN"
DEST="$FOXY_HOME/releases/$VERSION"
if [[ -e "$DEST" || -L "$DEST" ]]; then
  [[ -d "$DEST" && ! -L "$DEST" ]] || fail 'Existing Foxy version path is unsafe.'
  FOXY_EXPECTED_DIR="$PACKAGE_DIR" FOXY_EXISTING_DIR="$DEST" node -e '
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
function manifest(root) {
  const records=[];
  function visit(directory,relative) {
    for (const name of fs.readdirSync(directory)) {
      const target=path.join(directory,name);
      const itemRelative=relative ? relative+"/"+name : name;
      const info=fs.lstatSync(target);
      if (info.isSymbolicLink()) throw new Error("Symlinks are not permitted in an installed Foxy release.");
      if (info.isDirectory()) visit(target,itemRelative);
      else if (info.isFile()) {
        const bytes=fs.readFileSync(target);
        records.push([itemRelative,bytes.length,crypto.createHash("sha256").update(bytes).digest("hex")]);
      } else throw new Error("Unsupported installed Foxy filesystem entry.");
    }
  }
  visit(root,"");
  records.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
  return JSON.stringify(records);
}
if (manifest(process.env.FOXY_EXPECTED_DIR)!==manifest(process.env.FOXY_EXISTING_DIR)) {
  throw new Error("Existing Foxy release content differs from the verified download.");
}
' || fail 'Existing Foxy release content does not match the verified archive; refusing to execute or overwrite it.'
else
  mv "$PACKAGE_DIR" "$DEST"
fi
# Re-assert private permissions on both fresh and previously verified installs.
chmod -R go-rwx "$DEST"

write_shim() {
  local name="$1" entry="$2" command_path="$FOXY_BIN/$1" quoted_node quoted_entry shim
  [[ ! -L "$command_path" ]] || fail "Refusing to replace a symlinked command: $command_path"
  if [[ -e "$command_path" ]] && ! grep -q '^# FOXY_MANAGED_SHIM_V1$' "$command_path"; then
    fail "The command $command_path already exists and is not managed by Foxy."
  fi
  printf -v quoted_node '%q' "$NODE_BIN"
  printf -v quoted_entry '%q' "$DEST/$entry"
  shim="$(mktemp "$FOXY_BIN/.foxy-shim.XXXXXXXX")"
  printf '#!/bin/sh\n# FOXY_MANAGED_SHIM_V1\nexec %s %s "$@"\n' "$quoted_node" "$quoted_entry" > "$shim"
  chmod 700 "$shim"
  mv -f "$shim" "$command_path"
}

write_shim foxy scripts/vibesane.mjs
write_shim vibesane scripts/vibesane.mjs
write_shim vibesane-mcp scripts/agentshield-mcp-stdio.mjs
write_shim vibesane-cursor-stop scripts/agentshield-cursor-stop.mjs

# Invoke the exact verified user-local launcher we just installed. Do not rely
# on PATH being updated in the parent shell or on an inherited environment var.
FOXY_COMMAND="$FOXY_BIN/foxy"

printf 'Foxy %s installed for this user. SHA-256 verified: %s\n' "$VERSION" "$ACTUAL_DIGEST"
if [[ ":$PATH:" != *":$FOXY_BIN:"* ]]; then
  printf 'Add to PATH: export PATH="%s:$PATH"\n' "$FOXY_BIN"
fi
# Optional user registration. Never infer consent from project --yes or a pipe.
register_codex() {
  "$NODE_BIN" - "$FOXY_HOME" "$DEST" "$1" <<'JS'
const fs = require('node:fs'), path = require('node:path');
const {execFileSync} = require('node:child_process');
const [home, dest, root] = process.argv.slice(2);
const name = 'vibesane_agentshield';
const queue = path.join(home, 'codex-jobs');
const entry = path.join(dest, 'scripts/agentshield-mcp-stdio.mjs');
const roots = JSON.stringify([root]);
const cli = process.env.FOXY_CODEX_EXE;
const run = (...args) => execFileSync(cli, ['mcp', ...args], {
  cwd: home, encoding: 'utf8', timeout: 15000, stdio: ['ignore','pipe','pipe']
});
function matches(server) {
  const t = server?.transport;
  return server?.enabled && t?.type === 'stdio' && t.command === process.execPath
    && t.args?.length === 1 && t.args[0] === entry
    && t.env?.VIBESANE_ALLOWED_ROOTS_JSON === roots && t.env?.VIBESANE_JOB_STORE_DIR === queue;
}
try {
  const servers = JSON.parse(run('list', '--json'));
  if (!Array.isArray(servers)) throw Error();
  const existing = servers.find(s => s.name === name);
  if (existing && !matches(existing)) {
    console.error('Existing Codex registration differs. Preserved it without expanding access.');
    process.exit(1);
  }
  try { fs.mkdirSync(queue, {mode: 0o700}); } catch(e) { if(e.code !== 'EEXIST') throw e; }
  const st = fs.lstatSync(queue);
  if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o077)) throw Error();
  fs.accessSync(queue, fs.constants.W_OK | fs.constants.X_OK);
  if (!existing) run('add', name, '--env', 'VIBESANE_ALLOWED_ROOTS_JSON='+roots,
    '--env', 'VIBESANE_JOB_STORE_DIR='+queue, '--', process.execPath, entry);
  if (!matches(JSON.parse(run('get', name, '--json')))) throw Error();
  console.log('Codex user registration verified. Start a new Codex session in this repository.');
  console.log('Disconnect with: codex mcp remove vibesane_agentshield');
} catch {
  console.error('Foxy installed, but Codex registration could not be verified. Check writable Codex home and queue storage.');
  process.exit(1);
}
JS
}

# Project MCP setup and Codex CLI availability are separate. Never invoke
# binaries found in inactive Node installations or modify the user's PATH.
codex_help() {
  printf '%s\n' 'Restart Codex in this repository. Trust only a project you recognize. Check /mcp for vibesane_agentshield.'
  printf '%s\n' 'Ask Codex to call Foxy status and scan_changed, recheck fixes with verify_remediation and summarize remaining findings and coverage.'
  printf '%s\n' 'Local CLI scans do not count as connected activity. Run foxy account to check this terminal.'
}

# Reopen the controlling terminal rather than probing /dev/tty with -r/-w:
# those tests can report true in CI even when opening the device fails.
# A non-interactive bootstrap still installs the verified CLI, but it must
# never launch a consent prompt without a real terminal.
if { exec 9<>/dev/tty; } 2>/dev/null; then
  if [[ $# == 0 && -n "${NVM_DIR:-}" ]] && ! type -P codex >/dev/null; then
    for other in "$NVM_DIR"/versions/node/*/bin/codex; do
      [[ -f "$other" && -x "$other" ]] || continue
      printf '%s\n' 'Codex is installed under another Node version and unavailable on PATH. Copilot setup alone will not connect Codex.'
      printf '%s\n' 'For Codex, run npm install -g @openai/codex under the current Node version, then foxy install --agent codex.'
      printf 'Choose [c] prepare Codex project config now, [a] auto-detect other agents, or [Enter] skip: '
      IFS= read -r choice <&9 || exit 0
      case "$choice" in
        c|C) set -- --agent codex ;;
        a|A) ;;
        *) printf 'Skipped agent registration.\n'; exit 0 ;;
      esac
      break
    done
  fi
  if [[ $# == 0 ]] && codex_exe="$(type -P codex)" && [[ "$codex_exe" = /* ]]; then
    if ! root="$(git rev-parse --show-toplevel 2>/dev/null)" || [[ -z "$root" || "$root" == / || "$root" == "$HOME" ]]; then
      printf 'No eligible Git repository here. Open a project and rerun the installer to connect Codex.\n'
      exit 0
    fi
    if [[ ! -e "$root/.codex/config.toml" && ! -L "$root/.codex/config.toml" ]]; then
      printf 'Register Foxy for your Codex user? All Codex sessions can request scans of only %q. No hooks or trust changes.\n' "$root"
      printf 'Choose [c] Codex user, [p] project setup, or [Enter] skip: '
      IFS= read -r choice <&9 || exit 0
      case "$choice" in
        c|C) FOXY_CODEX_EXE="$codex_exe" register_codex "$root"; codex_help; exit 0 ;;
        p|P) ;;
        *) printf 'Skipped agent registration.\n'; exit 0 ;;
      esac
    fi
  fi
  printf 'Starting project-scoped setup. Review and approve the exact configuration plan when prompted.\n'
  "$FOXY_COMMAND" install "$@" <&9
  if [[ -f .codex/config.toml ]] && grep -Fq '[mcp_servers.vibesane_agentshield]' .codex/config.toml; then
    if ! type -P codex >/dev/null; then
      printf '%s\n' 'Codex CLI is missing from PATH. Install it for the current Node version before starting Codex.'
    fi
    codex_help
  fi
  exec 9>&-
else
  printf 'No interactive terminal was detected; Foxy is installed but project setup was not started.\n'
  printf 'Open your project in a terminal and run: foxy install\n'
fi
