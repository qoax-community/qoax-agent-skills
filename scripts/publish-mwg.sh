#!/usr/bin/env bash
# The publish half of the modern-web-guidance bump. The bot runs it in the
# job with the App key of the private bot repository, from a copy
# of the scripts pinned by commit, on a clean clone of main of this
# repository (--root, default: the repository of the script). It runs no
# code of that clone. The gates job of the bot ran bump-mwg.mjs of the
# pinned scripts with the npm gates, and gives only four values: the version
# X.Y.Z, the upstream commit of its tag, the npm integrity that the gates
# checked and the commit of main that it ran on (--base). A check job ran
# check-repo.mjs, sync-upstream.mjs verify and self-test.sh of main on the
# change; it gives no value. This script takes no patch and no text from
# either:
# 1. bump-mwg.mjs --apply-only checks the release rules again (14 days,
#    forward only, a tag upstream), that the tag still names the commit and
#    npm still gives the integrity, and the registry metadata (no
#    dependencies, no scripts). It downloads the tarball with that integrity
#    and checks that each file that ships from the upstream commit is in it
#    with the same bytes, and that the commit is 14 days old too. Then it
#    makes the change from the npm registry and the upstream commit. It runs
#    no npm command, and sync-upstream.mjs imports only the transform of the
#    pinned scripts.
#    bump-mwg.mjs writes only those paths, and only when each is a regular
#    file or a real folder with no symbolic link on the way.
# 2. The script stages only the two plugins, upstream/sources.json and
#    README.md. check-staged-paths.mjs: only those paths change, as regular
#    files, and the working tree has no other change.
# 3. The script writes the commit message, the title and the body from the
#    staged upstream/sources.json and the staged file list (each added or
#    removed file with its mode; a removed file is a breaking change), then
#    lib/bot-pr.sh pushes the branch and
#    opens or refreshes the pull request. When a person closed the last pull
#    request of the bot for this version without a merge, the bot does not
#    open it again. CI runs all checks again on the pull request.
#
# Usage: bash publish-mwg.sh --repo OWNER/NAME --version X.Y.Z --commit SHA
#          --integrity sha512-... [--base SHA] [--root DIR] [--branch NAME]
#          [--dry-run]
# --base is the commit of main that the gates and the checks ran on. The
# script stops when the clone is at another commit, so that it publishes
# the change that the checks saw. main can move while the script downloads
# and checks: just before it changes anything on GitHub, it reads main there
# again and stops when it is not at the commit of the clone.
# A dry run prints the title, the files of the commit and the body.
# The body links the public workflow "Check modern-web-guidance" of --repo,
# which runs the same gates with a public job summary, and no private run.
# Environment: see lib/bot-pr.sh.
set -euo pipefail
((BASH_VERSINFO[0] >= 4)) || { echo "publish-mwg: needs bash 4 or later" >&2; exit 2; }
here=$(cd "$(dirname "$0")/.." && pwd)
export bot_name_of_script=publish-mwg
# shellcheck source=scripts/lib/bot-pr.sh
. "$here/scripts/lib/bot-pr.sh"
repo='' version='' commit='' integrity='' base='' root=$here
branch=upstream/modern-web-guidance
dry_run=false
while (($#)); do
  case $1 in
    --repo) repo=$2; shift 2 ;;
    --version) version=$2; shift 2 ;;
    --commit) commit=$2; shift 2 ;;
    --integrity) integrity=$2; shift 2 ;;
    --base) base=$2; shift 2 ;;
    --root) root=$2; shift 2 ;;
    --branch) branch=$2; shift 2 ;;
    --dry-run) dry_run=true; shift ;;
    *) echo "publish-mwg: unknown argument: $1" >&2; exit 2 ;;
  esac
done
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && $commit =~ ^[0-9a-f]{40}$ && $integrity =~ ^sha512-[A-Za-z0-9+/]+=*$ &&
  (-z $base || $base =~ ^[0-9a-f]{40}$) ]] ||
  { echo "publish-mwg: give --version X.Y.Z, --commit SHA, --integrity sha512-... and --base SHA or none" >&2; exit 2; }
die() { bot_die "$@"; }
root=$(cd "$root" && pwd -P) || die "cannot enter $root"
cd "$root" || die "cannot enter $root"
[[ $(git rev-parse --show-toplevel 2>/dev/null) == "$(pwd -P)" && -f upstream/sources.json ]] ||
  die "--root must be the top of a clone of this repository"
bot_init "$repo" "$branch" "$dry_run"
[[ -z $base || $bot_base_sha == "$base" ]] ||
  die "main is at ${bot_base_sha:0:12}, not at ${base:0:12}, where the gates and the checks ran. Run the bump again."

check_main() {
  bot_base_is_current || die "main moved from ${bot_base_sha:0:12} during the run. Run the bump again."
}

work=$(mktemp -d)
cleanup() {
  rm -rf "$work"
  if [[ $(git symbolic-ref --short HEAD 2>/dev/null) == "$branch" ]]; then git switch -q -f "$bot_base"; fi
  git reset -q --hard "$bot_base_sha"
  git clean -fdq
}
trap cleanup EXIT

bot_state
node "$here/scripts/bump-mwg.mjs" --root . --apply-only --version "$version" --commit "$commit" --integrity "$integrity" ||
  die "the bump to $version failed"
# Stage only the paths of the bump. check-staged-paths.mjs then also fails
# on any other change in the working tree.
git add -A -- plugins/modern-web-guidance plugins/chrome-extensions upstream/sources.json README.md || die "git add failed"
node "$here/scripts/check-staged-paths.mjs" --root . --base "$bot_base_sha" \
  --allow-dir plugins/modern-web-guidance/ --allow-dir plugins/chrome-extensions/ \
  --allow-file upstream/sources.json --allow-file README.md || die "the bump changes other paths"

if git diff --cached --quiet; then
  if [[ -n $bot_held ]]; then bot_outcome=none; else check_main; bot_close_stale; fi
  echo "No update."
  exit 0
fi
if [[ -n $bot_held ]]; then
  echo "The bot left the branch: $bot_held."
  exit 0
fi

# The texts, from the staged sources.json against the base.
# The two files go to node as files after "--", never as arguments.
git show "$bot_base_sha:upstream/sources.json" >"$work/sources-before.json" || die "cannot read the base sources.json"
git show :upstream/sources.json >"$work/sources-after.json" || die "cannot read the staged sources.json"
# shellcheck disable=SC2016 # JavaScript, not shell.
read -r old_version old_commit new_version new_commit published < <(node -e '
  const fs = require("fs");
  const [a, b] = process.argv.slice(1).map((p) => JSON.parse(fs.readFileSync(p, "utf-8"))["modern-web-guidance"]);
  console.log([a.npm.version, a.commit, b.npm.version, b.commit, b.npm.published].join(" "));
' -- "$work/sources-before.json" "$work/sources-after.json") || die "cannot read sources.json"
[[ $new_version == "$version" && $new_commit == "$commit" && $old_commit =~ ^[0-9a-f]{40}$ &&
  $old_version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && $published =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T ]] ||
  die "sources.json does not have the version $version, or has a bad value"
# Each added, removed or changed file of the two skills, with its mode, from
# the staged tree. A removed file is a breaking change for a reader of it.
git -c core.quotePath=false diff --cached --no-renames --raw -z "$bot_base_sha" -- plugins/modern-web-guidance plugins/chrome-extensions >"$work/raw" ||
  die "git diff failed"
# shellcheck disable=SC2016 # JavaScript, not shell.
node -e '
  const parts = require("fs").readFileSync(process.argv[1], "utf-8").split("\0");
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const [, from, to, , , status] = /^:(\d+) (\d+) (\S+) (\S+) (\S+)$/.exec(parts[i]) ?? [];
    const path = parts[i + 1];
    if (!status || !/^[\w./-]+$/.test(path)) { console.log("? invalid"); continue; }
    const mode = status === "D" ? from : to;
    console.log(`${status} ${mode}${status === "M" && from !== to ? ` (was ${from})` : ""} ${path}`);
  }
' -- "$work/raw" >"$work/files" || die "cannot list the changed files"
grep -q '^? ' "$work/files" && die "a changed file has a name that the body cannot show"
if bot_declined "$version"; then
  echo "A person closed the pull request of $version without a merge. The bot opens a new one for the next version."
  exit 0
fi
up=GoogleChrome/modern-web-guidance
title="chore: update modern-web-guidance to v$version"
printf '%s\n\n%s\n' "$title" "$(fold -s -w 72 <<<"Update the modern-web-guidance and chrome-extensions skills from $up v$old_version to v$version (${new_commit:0:12}). A job with no key ran the static gates of scripts/bump-mwg.mjs on the npm package." | sed 's/ *$//')" >"$work/message"
{
  echo "### Description"
  echo "Update \`modern-web-guidance\` and \`chrome-extensions\` from [v$old_version](https://github.com/$up/releases/tag/v$old_version) to [v$version](https://github.com/$up/releases/tag/v$version) (\`${new_commit:0:12}\`, [diff](https://github.com/$up/compare/${old_commit:0:12}...${new_commit:0:12})). npm published $version on ${published:0:10}."
  echo
  echo
  echo "| Change | Mode | File |"
  echo "| --- | --- | --- |"
  awk '{ s = ($1 == "A") ? "added" : ($1 == "D") ? "removed" : ($1 == "M") ? "changed" : $1; m = $2; f = $3; if ($3 ~ /^\(was/) { m = $2 " " $3 " " $4; f = $5 } printf "| %s | %s | `%s` |\n", s, m, f }' "$work/files"
  echo
  echo "Read the diff of each file before you merge. The public workflow [Check modern-web-guidance](https://github.com/$repo/actions/workflows/check-modern-web-guidance.yml) runs the same gates on the npm package; its job summary has the gate table and the package report. After the merge, \"Release after a bump\" names the next patch release and opens an issue with the commands. An organisation admin makes the tag by hand. The skills bot finds the new tag and opens the update pull requests in the consumers."
  echo
  echo "### Referenced Issue"
  echo "None."
  echo
  echo "### Type of Change"
  echo "- [ ] Bug fix"
  echo "- [ ] New feature / Infrastructure addition"
  echo "- [ ] Documentation update"
  echo
  echo "None of these: this is a dependency update."
  echo
  echo "### Breaking Changes"
  if grep -q '^D ' "$work/files"; then
    echo "- [ ] **No**, this change is fully backwards-compatible and safe to deploy independently."
    echo "- [x] **Yes**, this change requires downstream updates, manual intervention, or downtime (explain below)."
    echo
    echo "The update removes files from a skill (\"removed\" in the table above). A reader of those files no longer finds them."
  else
    echo "- [ ] **No**, this change is fully backwards-compatible and safe to deploy independently."
    echo "- [ ] **Yes**, this change requires downstream updates, manual intervention, or downtime (explain below)."
    echo
    echo "No file is removed. The bot does not check if the new text of a skill changes how agents behave; read the diff."
  fi
  echo
  echo "### Validation"
  echo "- A job with no key and no permission ran the static gates of \`scripts/bump-mwg.mjs\` of the pinned scripts on the npm package. A second such job made the change on the same commit of \`main\` and ran \`check-repo.mjs\`, \`sync-upstream.mjs verify\` and \`self-test.sh\` on the result."
  echo "- The job with the App key ran none of these. It made the change again with \`bump-mwg.mjs --apply-only\` from a copy of the scripts pinned by commit. That checks the 14-day age of the npm version and of the upstream commit, that the version is newer than the pin and still in the npm registry, that the tag still names \`${commit:0:12}\` and npm still gives the integrity that the gates checked, that the registry metadata has no dependencies and no scripts, and that each shipped file of the commit is in the tarball with that integrity, byte for byte. Then \`check-staged-paths.mjs\` checked that only the two plugins, \`upstream/sources.json\` and \`README.md\` changed."
  echo "- CI runs the checks of this repository on this pull request. Wait for them before the merge."
  echo
  echo "### Additional Context / Visuals"
  echo "Made by \`scripts/publish-mwg.sh\`."
  echo
  bot_marker "$version"
} >"$work/body.md"

git switch -q -C "$branch" || die "git switch failed"
bot_commit "$work/message"
[[ -z $(git status --porcelain --untracked-files=all) ]] || die "files are left after the commit"
if [[ $dry_run == true ]]; then bot_show_dry_run "$title" "$work/body.md"; fi
check_main
bot_push
bot_pull_request "$title" "$work/body.md"
echo "Done: $bot_outcome."
