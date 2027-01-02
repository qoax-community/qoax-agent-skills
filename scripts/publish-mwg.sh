#!/usr/bin/env bash
# The publish half of the modern-web-guidance bump. The bot runs it in the
# job with the App key of the private bot repository, from a copy
# of the scripts pinned by commit, on a clean clone of main of this
# repository (--root, default: the repository of the script). It runs no
# code of that clone, no npm command, no transform and no third-party parser.
# Three jobs with no key ran before it:
# - gates ran bump-mwg.mjs --check-only of the pinned scripts, and gives four
#   values: the version X.Y.Z, the upstream commit of its tag, the npm
#   integrity that the gates checked and the commit of main that it ran on
#   (--base).
# - build ran bump-mwg.mjs --apply-only of the pinned scripts with the
#   transform and its parser, and gives transformed.json, the three files that
#   the transform made (--transformed), and its sha256.
# - checks made the change from the same transformed.json and ran
#   check-repo.mjs, sync-upstream.mjs verify, which builds the skills again,
#   and self-test.sh of main on it. It gives no value.
# This script takes no patch and no text for the pull request from them:
# 1. bump-mwg.mjs --apply-only checks the release rules again (14 days,
#    forward only, a tag upstream), that the tag still names the commit and
#    npm still gives the integrity, and the registry metadata (no
#    dependencies, no scripts). It downloads the tarball with that integrity,
#    and checks that it has no dependencies and no scripts either, and that
#    its package.json is the npm metadata. Each file that ships from the
#    upstream commit must be in it with the same bytes, and the commit must be
#    14 days old too. Then bump-mwg.mjs makes the change from the npm
#    registry, the upstream commit and transformed.json, which must have the
#    given sha256 and exactly the files of lib/transformed.mjs.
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
#    open it again. When its branch has a newer version, it stops: this is a
#    new attempt of an old run, or npm deprecated or removed that version.
#    It also stops when the branch has no version X.Y.Z. CI runs all checks
#    again on the pull request. The body asks for the review of the whole
#    upstream SKILL.md diff of modern-web-guidance by a person, and links
#    that diff. When this file is the same git blob at the pin and in the new
#    release, the body says so, links the compare page with no anchor, and
#    asks for the review of the package report. When the upstream SKILL.md of
#    chrome-extensions changed, the body asks for the read of its diff in the
#    pull request. The body has the tick at "Yes" under Breaking Changes,
#    because an organisation admin makes the release tag by hand.
#
# Usage: bash publish-mwg.sh --repo OWNER/NAME --version X.Y.Z --commit SHA
#          --integrity sha512-... --transformed FILE --transformed-sha256 HEX
#          [--base SHA] [--root DIR] [--branch NAME] [--dry-run]
# --base is the commit of main that the gates and the checks ran on. The
# script stops when the clone is at another commit, so that it publishes
# the change that the checks saw. main can move while the script downloads
# and checks: just before it changes anything on GitHub, it reads main there
# again and stops when it is not at the commit of the clone.
# A dry run prints the title, the files of the commit and the body.
# The clone may have no ignored file: on a computer, give --root a clone with
# no upstream/transforms/node_modules.
# The body links the public workflow "Check modern-web-guidance" of --repo,
# which runs the same gates with a public job summary, and no private run.
# Environment: see lib/bot-pr.sh.
set -euo pipefail
((BASH_VERSINFO[0] >= 4)) || { echo "publish-mwg: needs bash 4 or later" >&2; exit 2; }
here=$(cd "$(dirname "$0")/.." && pwd)
export bot_name_of_script=publish-mwg
# shellcheck source=scripts/lib/bot-pr.sh
. "$here/scripts/lib/bot-pr.sh"
repo='' version='' commit='' integrity='' transformed='' transformed_sha256='' base='' root=$here
branch=upstream/modern-web-guidance
dry_run=false
while (($#)); do
  case $1 in
    --repo) repo=$2; shift 2 ;;
    --version) version=$2; shift 2 ;;
    --commit) commit=$2; shift 2 ;;
    --integrity) integrity=$2; shift 2 ;;
    --transformed) transformed=$2; shift 2 ;;
    --transformed-sha256) transformed_sha256=$2; shift 2 ;;
    --base) base=$2; shift 2 ;;
    --root) root=$2; shift 2 ;;
    --branch) branch=$2; shift 2 ;;
    --dry-run) dry_run=true; shift ;;
    *) echo "publish-mwg: unknown argument: $1" >&2; exit 2 ;;
  esac
done
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && $commit =~ ^[0-9a-f]{40}$ && $integrity =~ ^sha512-[A-Za-z0-9+/]+=*$ &&
  -n $transformed && $transformed_sha256 =~ ^[0-9a-f]{64}$ && (-z $base || $base =~ ^[0-9a-f]{40}$) ]] ||
  { echo "publish-mwg: give --version X.Y.Z, --commit SHA, --integrity sha512-..., --transformed FILE, --transformed-sha256 HEX and --base SHA or none" >&2; exit 2; }
die() { bot_die "$@"; }
[[ -f $transformed && ! -L $transformed ]] || die "there is no file $transformed"
transformed=$(cd "$(dirname "$transformed")" && pwd -P)/$(basename "$transformed") || die "cannot read $transformed"
root=$(cd "$root" && pwd -P) || die "cannot enter $root"
cd "$root" || die "cannot enter $root"
[[ $(git rev-parse --show-toplevel 2>/dev/null) == "$(pwd -P)" && -f upstream/sources.json ]] ||
  die "--root must be the top of a clone of this repository"
bot_init "$repo" "$branch" "$dry_run"
bot_no_ignored plugins/modern-web-guidance plugins/chrome-extensions
[[ -z $base || $bot_base_sha == "$base" ]] ||
  die "main is at ${bot_base_sha:0:12}, not at ${base:0:12}, where the gates and the checks ran. Run the bump again."

check_main() {
  bot_base_is_current || die "main moved from ${bot_base_sha:0:12} during the run. Run the bump again."
}

work=$(mktemp -d)
cleanup() {
  rm -rf "$work"
  bot_reattach
  git reset -q --hard "$bot_base_sha"
  git clean -fdq
}
trap cleanup EXIT

bot_state
node "$here/scripts/bump-mwg.mjs" --root . --apply-only --version "$version" --commit "$commit" --integrity "$integrity" \
  --transformed "$transformed" --transformed-sha256 "$transformed_sha256" ||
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
# "Re-run failed jobs" keeps the version of the old run, and a later run can
# have pushed a newer one. A person who wants the older version, also because
# npm deprecated or removed the newer one, closes the pull request and
# deletes the branch first.
if [[ -n $bot_remote_sha ]]; then
  git show "origin/$branch:upstream/sources.json" >"$work/sources-branch.json" || die "cannot read sources.json of the branch"
  # shellcheck disable=SC2016 # JavaScript, not shell.
  newer=$(node -e '
    const [lib, path, version] = process.argv.slice(1);
    const have = JSON.parse(require("fs").readFileSync(path, "utf-8"))["modern-web-guidance"]?.npm?.version;
    if (!/^\d+\.\d+\.\d+$/.test(have)) process.exit(1);
    import(lib).then(({ compareVersions }) => { if (compareVersions(have, version) > 0) console.log(have); });
  ' -- "$here/scripts/lib/release-age.mjs" "$work/sources-branch.json" "$version") ||
    die "the branch $branch has no version X.Y.Z in upstream/sources.json. Close the pull request, delete the branch and start a new run."
  [[ -z $newer ]] || die "the branch $branch has the newer version $newer. This attempt is stale: start a new run. If npm deprecated or removed $newer, first close the pull request and delete the branch."
fi

# The texts, from the staged sources.json against the base.
# The two files go to node as files after "--", never as arguments.
git show "$bot_base_sha:upstream/sources.json" >"$work/sources-before.json" || die "cannot read the base sources.json"
git show :upstream/sources.json >"$work/sources-after.json" || die "cannot read the staged sources.json"
# shellcheck disable=SC2016 # JavaScript, not shell.
read -r old_version old_commit new_version new_commit published review < <(node -e '
  const fs = require("fs");
  const [lib, ...paths] = process.argv.slice(1);
  const [a, b] = paths.map((p) => JSON.parse(fs.readFileSync(p, "utf-8"))["modern-web-guidance"]);
  import(lib).then(({ reviewUrl }) => console.log([a.npm.version, a.commit, b.npm.version, b.commit, b.npm.published, reviewUrl(a.commit, b.commit)].join(" ")));
' -- "$here/scripts/lib/release-age.mjs" "$work/sources-before.json" "$work/sources-after.json") || die "cannot read sources.json"
[[ $new_version == "$version" && $new_commit == "$commit" && $old_commit =~ ^[0-9a-f]{40}$ &&
  $old_version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && $published =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T && $review == https://github.com/* ]] ||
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
# Upstream does not change SKILL.md in each release. The compare page then
# has no entry for the file, so a link to its anchor shows nothing. The body
# says so only when the file is the same regular file, with the same git
# blob, at the two upstream commits. The fetch gets the trees of the two
# commits and no file content, with no token. An error gives the text for a
# file that changed, which asks for more. The bump has a second SKILL.md, of
# chrome-extensions, and the body also says when that one changed. No
# transform changes that file, so the staged tree shows it, also when the
# compare of the upstream commits fails.
same_skill=false chrome_changed=false
! grep -q ' plugins/chrome-extensions/skills/chrome-extensions/SKILL\.md$' "$work/files" || chrome_changed=true
skill_entry() { # COMMIT: the mode and the blob of SKILL.md of modern-web-guidance
  local entry
  entry=$(git -C "$work/upstream" ls-tree "$1" -- skills/modern-web-guidance/SKILL.md) || return 1
  [[ $entry =~ ^100(644|755)\ blob\ [0-9a-f]{40}$'\t' ]] || return 1
  printf '%s\n' "$entry"
}
if git init -q --bare "$work/upstream" &&
  git -C "$work/upstream" fetch -q --depth 1 --no-tags --filter=blob:none "${UPSTREAM_GIT_BASE:-https://github.com/}$up.git" "$old_commit" "$new_commit" 2>/dev/null &&
  skill_before=$(skill_entry "$old_commit") && skill_after=$(skill_entry "$new_commit"); then
  [[ $skill_before != "$skill_after" ]] || same_skill=true
else
  echo "The script cannot compare the upstream SKILL.md of modern-web-guidance v$old_version with that of v$version. The body asks for the review of its diff."
fi
# The public report that the body asks for. The scheduled run can be absent
# for this version: with no version, the check waits until the pin is 28 days
# old and then takes the newest release. So the body gives the values that
# the report must have, and the command that makes it.
report_of="The report counts only when it is from a run on \`main\`, its package report starts with \`Package modern-web-guidance $old_version → $version\`, it names the upstream commit \`$new_commit\`, and its gate table has the integrity \`$integrity\`. When no run has these values, a maintainer starts one and waits for it: \`gh workflow run check-modern-web-guidance.yml --repo $repo --ref main -f version=$version\`."
# The limits of the gate table and the package report that the body links.
# README step 7 of "Update modern-web-guidance" has the same text.
check=https://github.com/$repo/actions/workflows/check-modern-web-guidance.yml
limits='The report compares names, sizes and patterns, and does not prove what the code does. The gate table is from the time of its run: npm can list an advisory for the release later. The job that opens the pull request does not run the gate for the advisories again. When npm no longer serves the pinned version, the report compares the new version with nothing and counts each of its files as added: it names each code file and the first 30 of the others.'
title="chore: update modern-web-guidance to v$version"
printf '%s\n\n%s\n' "$title" "$(fold -s -w 72 <<<"Update the modern-web-guidance and chrome-extensions skills from $up v$old_version to v$version (${new_commit:0:12}). A job with no key ran the static gates of scripts/bump-mwg.mjs on the npm package." | sed 's/ *$//')" >"$work/message"
{
  echo "### Description"
  echo "Update \`modern-web-guidance\` and \`chrome-extensions\` from [v$old_version](https://github.com/$up/releases/tag/v$old_version) to [v$version](https://github.com/$up/releases/tag/v$version) (\`${new_commit:0:12}\`, [diff](https://github.com/$up/compare/${old_commit:0:12}...${new_commit:0:12})). npm published $version on ${published:0:10}."
  echo
  if [[ $same_skill == true ]]; then
    echo "**The upstream \`SKILL.md\` of modern-web-guidance is the same in v$old_version and v$version, byte for byte.** The script read the two upstream commits and compared the git blob of the file. Thus this bump has no upstream diff of that file to read, and the [compare of the two versions](${review%%#*}) has no entry for that file. **Required before the merge: a person reads the package report in the job summary of [Check modern-web-guidance]($check).** $report_of"
  else
    echo "**Required before the merge: a person reads the whole [upstream SKILL.md diff from v$old_version to v$version]($review).** The SKILL.md diff of this pull request is not enough, because it cannot show upstream text that the transform replaces. The checks of the transform are a tripwire and do not replace this review."
  fi
  echo
  if [[ $chrome_changed == true ]]; then
    echo "**The upstream \`SKILL.md\` of chrome-extensions changed. Required before the merge: a person reads its diff in this pull request.** That diff shows the whole change, because no transform changes that file."
    echo
  fi
  echo "| Change | Mode | File |"
  echo "| --- | --- | --- |"
  awk '{ s = ($1 == "A") ? "added" : ($1 == "D") ? "removed" : ($1 == "M") ? "changed" : $1; m = $2; f = $3; if ($3 ~ /^\(was/) { m = $2 " " $3 " " $4; f = $5 } printf "| %s | %s | `%s` |\n", s, m, f }' "$work/files"
  echo
  echo "Also read the diff of each file here. The public workflow [Check modern-web-guidance]($check) runs the same gates on the npm package; its job summary has the gate table and the package report.$([[ $same_skill == true ]] || echo " $report_of") They are text that a script printed, with these limits. $limits After the merge, \"Release after a bump\" names the next patch release, gives the commands in its job summary and opens an issue as a reminder. An organisation admin makes the tag by hand. The skills bot finds the new tag and opens the update pull requests in the consumers."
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
  # A person makes the tag by hand, so the body cannot say that the change
  # needs nothing.
  echo "- [ ] **No**, this change is fully backwards-compatible and safe to deploy independently."
  echo "- [x] **Yes**, this change requires downstream updates, manual intervention, or downtime (explain below)."
  echo
  echo "After the merge, an organisation admin must make the release tag by hand, as the Description tells."
  echo
  if grep -q '^D ' "$work/files"; then
    echo "The update also removes files from a skill (\"removed\" in the table above). A reader of those files no longer finds them."
  else
    echo "No file is removed. The bot does not check if the new text of a skill changes how agents behave; read the diff."
  fi
  echo
  echo "### Validation"
  echo "- Three jobs with no key and no permission ran before this one. The first ran the static gates of \`scripts/bump-mwg.mjs\` on the npm package. The second built the skills and gave the files that the transform made: \`SKILL.md\` of modern-web-guidance and the two \`NOTICE\` files. Both ran only scripts pinned by commit, and the second also the parser that their lock file pins. The third made the change from these files on the same commit of \`main\`, and ran \`check-repo.mjs\`, \`sync-upstream.mjs verify\`, which builds the skills again, and \`self-test.sh\` on the result."
  echo "- The job with the App key ran none of these, no npm command and no transform. It made the change with \`bump-mwg.mjs --apply-only\` of the pinned scripts from the same three files (sha256 \`${transformed_sha256:0:12}\`). That checks the 14-day age of the npm version and of the upstream commit, that the version is newer than the pin and still in the npm registry, that the tag still names \`${commit:0:12}\` and npm still gives the integrity that the gates checked, that the registry metadata and the tarball have no dependencies and no scripts, that \`package.json\` in the tarball gives the name, the version and the commands of the registry metadata, and that each upstream file that the bump copies is in the tarball with that integrity, byte for byte. Then \`check-staged-paths.mjs\` checked that only the two plugins, \`upstream/sources.json\` and \`README.md\` changed."
  echo "- CI runs the checks of this repository on this pull request. Wait for them before the merge."
  echo
  echo "### Additional Context / Visuals"
  echo "Made by \`scripts/publish-mwg.sh\`."
  echo
  bot_marker "$version"
} >"$work/body.md"

bot_detach
bot_commit "$work/message"
[[ -z $(git status --porcelain --untracked-files=all) ]] || die "files are left after the commit"
if [[ $dry_run == true ]]; then bot_show_dry_run "$title" "$work/body.md"; fi
check_main
bot_push
bot_pull_request "$title" "$work/body.md"
echo "Done: $bot_outcome."
