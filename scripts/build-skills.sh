#!/usr/bin/env bash
# Build the canonical skill folders of a source with the pinned skills CLI.
# This is the half of the skills bot that runs third-party code, so run it in
# a job with no secret, no environment and no token that can write. Its input
# is public: the files of the source checkout at its HEAD commit. It reads no
# consumer repository.
#
# The script copies HEAD of SOURCE_DIR (git archive, so only committed files)
# into a scratch repository. A git insteadOf rule sends
# https://github.com/SOURCE.git to that copy, so the CLI installs every skill
# of that commit, with the source name that consumers have in their lock.
# The CLI runs with a scratch home and no token in its environment.
#
# Output in OUT:
#   build.json    {"source", "commit", "cli", "lock": {name: lock entry}}
#   skills/NAME/  each skill folder as the CLI installed it
# The publish job does not trust this output. apply-update.mjs compares each
# folder with its own checkout of the source, byte for byte.
#
# Usage: bash build-skills.sh --source OWNER/REPO --source-dir DIR --out DIR
# Exit status: 0 when done, 1 on an error, 2 on bad usage.
set -euo pipefail
((BASH_VERSINFO[0] >= 4)) || { echo "build-skills: needs bash 4 or later" >&2; exit 2; }
here=$(cd "$(dirname "$0")/.." && pwd)
source='' source_dir='' out=''
while (($#)); do
  case $1 in
    --source) source=$2; shift 2 ;;
    --source-dir) source_dir=$2; shift 2 ;;
    --out) out=$2; shift 2 ;;
    *) echo "build-skills: unknown argument: $1" >&2; exit 2 ;;
  esac
done
die() { echo "build-skills: $*" >&2; exit 1; }
[[ $source =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ && -n $source_dir && -n $out ]] ||
  { echo "build-skills: give --source OWNER/REPO, --source-dir DIR and --out DIR" >&2; exit 2; }
[[ ! -e $out || -z $(ls -A "$out") ]] || die "$out is not empty"
source_dir=$(cd "$source_dir" && pwd)
commit=$(git -C "$source_dir" rev-parse HEAD) || die "$source_dir is not a git checkout"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/src" "$work/proj" "$work/home/.claude"
# As a file, not a pipe: bsdtar can close the pipe before the end of the
# archive, and git then ends with SIGPIPE.
git -C "$source_dir" archive --format=tar --output="$work/src.tar" HEAD
tar -x -f "$work/src.tar" -C "$work/src"
quiet_git() { git -c init.defaultBranch=main -c user.name=build -c user.email=build@localhost -c core.hooksPath=/dev/null "$@"; }
quiet_git -C "$work/src" init -q
quiet_git -C "$work/src" add -A
quiet_git -C "$work/src" commit -q -m build
quiet_git -C "$work/proj" init -q

lock="$here/scripts/skills-cli/package-lock.json"
key=$(cksum <"$lock" | cut -d' ' -f1)
cli_dir=${SKILLS_CLI_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/qoax-agent-skills/skills-cli-$key}
cli="$cli_dir/node_modules/skills/bin/cli.mjs"
if [[ ! -f $cli ]] || ! cmp -s "$lock" "$cli_dir/package-lock.json"; then
  mkdir -p "$cli_dir"
  cp "$here/scripts/skills-cli/package.json" "$lock" "$cli_dir/"
  (cd "$cli_dir" && npm ci --ignore-scripts --no-audit --no-fund --loglevel=error) >&2 ||
    die "cannot install the skills CLI from $lock"
fi
cli_version=$(node -p 'require(process.argv[1]).version' -- "$cli_dir/node_modules/skills/package.json")

# Only the insteadOf rule: no global or system git config of the runner.
printf '[url "file://%s"]\n\tinsteadOf = https://github.com/%s.git\n[protocol "file"]\n\tallow = always\n' \
  "$work/src" "$source" >"$work/gitconfig"
(
  cd "$work/proj"
  env -u GITHUB_TOKEN -u GH_TOKEN -u ACTIONS_RUNTIME_TOKEN -u ACTIONS_ID_TOKEN_REQUEST_TOKEN \
    -u XDG_CONFIG_HOME -u CODEX_HOME -u CLAUDE_CONFIG_DIR -u GIT_CONFIG_COUNT -u GIT_CONFIG_PARAMETERS \
    HOME="$work/home" GIT_CONFIG_GLOBAL="$work/gitconfig" GIT_CONFIG_NOSYSTEM=1 DISABLE_TELEMETRY=1 \
    node "$cli" add "$source" --skill '*' -a claude-code codex -y >"$work/cli.log" 2>&1
) || { cat "$work/cli.log" >&2; die "the skills CLI failed"; }

expected=$(find "$work/src/plugins" -mindepth 4 -maxdepth 4 -name SKILL.md | wc -l | tr -d ' ')
found=$(find "$work/proj/.agents/skills" -mindepth 2 -maxdepth 2 -name SKILL.md | wc -l | tr -d ' ')
[[ $expected == "$found" && $found -gt 0 ]] || die "the skills CLI installed $found skill(s), expected $expected"
# A sanity check of the output. The publish job checks it again.
node "$here/scripts/check-skills-lock.mjs" --root "$work/proj" --source "$source" >/dev/null ||
  die "the lock check fails on the output of the skills CLI"

mkdir -p "$out/skills"
for dir in "$work/proj/.agents/skills"/*/; do
  cp -R "$dir" "$out/skills/$(basename "$dir")"
done
# shellcheck disable=SC2016 # JavaScript, not shell.
node -e '
  const fs = require("fs");
  const [lockPath, outPath, source, commit, cli] = process.argv.slice(1);
  const lock = JSON.parse(fs.readFileSync(lockPath, "utf-8")).skills ?? {};
  const mine = Object.fromEntries(Object.entries(lock).filter(([, e]) => e.source === source));
  fs.writeFileSync(outPath, JSON.stringify({ source, commit, cli: `skills@${cli}`, lock: mine }, null, 2) + "\n");
' -- "$work/proj/skills-lock.json" "$out/build.json" "$source" "$commit" "$cli_version"
echo "Built $found skill(s) of $source at ${commit:0:12} with skills@$cli_version."
