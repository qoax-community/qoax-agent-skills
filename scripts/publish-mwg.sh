#!/usr/bin/env bash
# The publish half of the modern-web-guidance bump. The bot runs it in the
# job with the App key of qoax-community/qoax-agent-skills-bot, from a copy
# of the scripts pinned by commit, on a clean clone of main of this
# repository (--root, default: the repository of the script). It runs no
# code of that clone. The prepare job ran bump-mwg.mjs with the npm gates,
# check-repo.mjs, sync-upstream.mjs verify and self-test.sh, and gives only
# three values: the version X.Y.Z, the upstream commit of its tag and the
# npm integrity that the gates checked. This script takes no patch and no
# text from it:
# 1. bump-mwg.mjs --apply-only checks the release rules again (14 days,
#    forward only, a tag upstream), that the tag still names the commit and
#    npm still gives the integrity, and the registry metadata (no
#    dependencies, no scripts). Then it makes the change from the npm
#    registry and the upstream commit. It runs no npm command.
# 2. check-staged-paths.mjs: only the two plugins, upstream/sources.json and
#    README.md change, as regular files.
# 3. The script writes the commit message, the title and the body from the
#    staged upstream/sources.json, then lib/bot-pr.sh pushes the branch and
#    opens or refreshes the pull request. When a person closed the last pull
#    request of the bot for this version without a merge, the bot does not
#    open it again. CI runs all checks again on the pull request.
#
# Usage: bash publish-mwg.sh --repo OWNER/NAME --version X.Y.Z --commit SHA
#          --integrity sha512-... [--root DIR] [--branch NAME]
#          [--gates-url URL] [--dry-run]
# --gates-url links the run that has the gate results and the package report.
# Environment: see lib/bot-pr.sh.
set -euo pipefail
((BASH_VERSINFO[0] >= 4)) || { echo "publish-mwg: needs bash 4 or later" >&2; exit 2; }
here=$(cd "$(dirname "$0")/.." && pwd)
export bot_name_of_script=publish-mwg
# shellcheck source=scripts/lib/bot-pr.sh
. "$here/scripts/lib/bot-pr.sh"
repo='' version='' commit='' integrity='' gates_url='' root=$here
branch=upstream/modern-web-guidance
dry_run=false
while (($#)); do
  case $1 in
    --repo) repo=$2; shift 2 ;;
    --version) version=$2; shift 2 ;;
    --commit) commit=$2; shift 2 ;;
    --integrity) integrity=$2; shift 2 ;;
    --root) root=$2; shift 2 ;;
    --branch) branch=$2; shift 2 ;;
    --gates-url) gates_url=$2; shift 2 ;;
    --dry-run) dry_run=true; shift ;;
    *) echo "publish-mwg: unknown argument: $1" >&2; exit 2 ;;
  esac
done
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && $commit =~ ^[0-9a-f]{40}$ && $integrity =~ ^sha512-[A-Za-z0-9+/]+=*$ ]] ||
  { echo "publish-mwg: give --version X.Y.Z, --commit SHA and --integrity sha512-..." >&2; exit 2; }
[[ -z $gates_url || $gates_url =~ ^https://github\.com/[A-Za-z0-9_./-]+$ ]] || { echo "publish-mwg: bad --gates-url" >&2; exit 2; }
die() { bot_die "$@"; }
cd "$root" || die "cannot enter $root"
[[ $(git rev-parse --show-toplevel 2>/dev/null) == "$(pwd -P)" && -f upstream/sources.json ]] ||
  die "--root must be the top of a clone of this repository"
bot_init "$repo" "$branch" "$dry_run"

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
git add -A || die "git add failed"
node "$here/scripts/check-staged-paths.mjs" --root . --base "$bot_base_sha" \
  --allow-dir plugins/modern-web-guidance/ --allow-dir plugins/chrome-extensions/ \
  --allow-file upstream/sources.json --allow-file README.md || die "the bump changes other paths"

if git diff --cached --quiet; then
  if [[ -n $bot_held ]]; then bot_outcome=none; else bot_close_stale; fi
  echo "No update."
  exit 0
fi
if [[ -n $bot_held ]]; then
  echo "The bot left the branch: $bot_held."
  exit 0
fi

# The texts, from the staged sources.json against the base.
read -r old_version old_commit new_version new_commit published < <(node -e '
  const [a, b] = process.argv.slice(1).map((t) => JSON.parse(t)["modern-web-guidance"]);
  console.log([a.npm.version, a.commit, b.npm.version, b.commit, b.npm.published].join(" "));
' "$(git show "$bot_base_sha:upstream/sources.json")" "$(git show :upstream/sources.json)") || die "cannot read sources.json"
[[ $new_version == "$version" && $new_commit == "$commit" && $old_commit =~ ^[0-9a-f]{40}$ &&
  $old_version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && $published =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T ]] ||
  die "sources.json does not have the version $version, or has a bad value"
if bot_declined "$version"; then
  echo "A person closed the pull request of $version without a merge. The bot opens a new one for the next version."
  exit 0
fi
up=GoogleChrome/modern-web-guidance
title="chore: update modern-web-guidance to v$version"
printf '%s\n\n%s\n' "$title" "$(fold -s -w 72 <<<"Update the modern-web-guidance and chrome-extensions skills from $up v$old_version to v$version (${new_commit:0:12}). The prepare job ran the static gates of scripts/bump-mwg.mjs on the npm package." | sed 's/ *$//')" >"$work/message"
{
  echo "### Description"
  echo "Update \`modern-web-guidance\` and \`chrome-extensions\` from [v$old_version](https://github.com/$up/releases/tag/v$old_version) to [v$version](https://github.com/$up/releases/tag/v$version) (\`${new_commit:0:12}\`, [diff](https://github.com/$up/compare/${old_commit:0:12}...${new_commit:0:12})). npm published $version on ${published:0:10}."
  echo
  echo "Read the SKILL.md diff$([[ -n $gates_url ]] && echo " and the package report in [the prepare job]($gates_url)") before you merge. After the merge, \"Release after a bump\" names the next patch release and opens an issue with the commands. An organisation admin makes the tag by hand. The bot in qoax-agent-skills-bot finds the new tag and opens the update pull requests in the consumers."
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
  echo "- [x] **No**, this change is fully backwards-compatible and safe to deploy independently."
  echo "- [ ] **Yes**, this change requires downstream updates, manual intervention, or downtime (explain below)."
  echo
  echo "### Validation"
  echo "- The prepare job, with no key, ran the static gates of \`scripts/bump-mwg.mjs\` on the npm package, then \`check-repo.mjs\`, \`sync-upstream.mjs verify\` and \`self-test.sh\` on the result."
  echo "- The job with the App key ran none of these. It made the change again with \`bump-mwg.mjs --apply-only\` from a copy of the scripts pinned by commit. That checks the 14-day age, that the version is newer than the pin and still in the npm registry, that the tag still names \`${commit:0:12}\` and npm still gives the integrity that the gates checked, and that the registry metadata has no dependencies and no scripts. Then \`check-staged-paths.mjs\` checked that only the two plugins, \`upstream/sources.json\` and \`README.md\` changed."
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
[[ $dry_run == true ]] && echo "dry run: title: $title"
bot_push
bot_pull_request "$title" "$work/body.md"
echo "Done: $bot_outcome."
