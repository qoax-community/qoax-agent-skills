#!/usr/bin/env bash
# The publish half of the modern-web-guidance bump. Run it in a clean clone
# of this repository, on main. The prepare job ran bump-mwg.mjs with the npm
# gates and gives only the version, X.Y.Z. This script takes no patch and no
# text from it:
# 1. bump-mwg.mjs --apply-only checks the release rules again (14 days, forward
#    only, a tag upstream) and makes the change from the npm registry and the
#    upstream commit. It runs no npm command.
# 2. check-repo.mjs and sync-upstream.mjs verify, which builds each
#    third-party skill again at its pin and compares it with plugins/.
# 3. check-staged-paths.mjs: only the two plugins, upstream/sources.json and
#    README.md change, as regular files.
# 4. The script writes the commit message, the title and the body from the
#    staged upstream/sources.json, then lib/bot-pr.sh pushes the branch and
#    opens or refreshes the pull request. When a person closed the last pull
#    request of the bot for this version without a merge, the bot does not
#    open it again.
#
# Usage: bash publish-mwg.sh --repo OWNER/NAME --version X.Y.Z
#          [--branch NAME] [--gates-url URL] [--dry-run]
# --gates-url links the run that has the gate results and the package report.
# Environment: see lib/bot-pr.sh.
set -euo pipefail
((BASH_VERSINFO[0] >= 4)) || { echo "publish-mwg: needs bash 4 or later" >&2; exit 2; }
here=$(cd "$(dirname "$0")/.." && pwd)
export bot_name_of_script=publish-mwg
# shellcheck source=scripts/lib/bot-pr.sh
. "$here/scripts/lib/bot-pr.sh"
repo='' version='' gates_url=''
branch=upstream/modern-web-guidance
dry_run=false
while (($#)); do
  case $1 in
    --repo) repo=$2; shift 2 ;;
    --version) version=$2; shift 2 ;;
    --branch) branch=$2; shift 2 ;;
    --gates-url) gates_url=$2; shift 2 ;;
    --dry-run) dry_run=true; shift ;;
    *) echo "publish-mwg: unknown argument: $1" >&2; exit 2 ;;
  esac
done
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "publish-mwg: give --version X.Y.Z" >&2; exit 2; }
[[ -z $gates_url || $gates_url =~ ^https://github\.com/[A-Za-z0-9_./-]+$ ]] || { echo "publish-mwg: bad --gates-url" >&2; exit 2; }
die() { bot_die "$@"; }
bot_init "$repo" "$branch" "$dry_run"
[[ $(pwd) == "$here" ]] || die "run it in the root of this repository"

work=$(mktemp -d)
cleanup() {
  rm -rf "$work"
  if [[ $(git symbolic-ref --short HEAD 2>/dev/null) == "$branch" ]]; then git switch -q -f "$bot_base"; fi
  git reset -q --hard "$bot_base_sha"
  git clean -fdq
}
trap cleanup EXIT

bot_state
node scripts/bump-mwg.mjs --apply-only --version "$version" || die "the bump to $version failed"
node scripts/check-repo.mjs >/dev/null || die "check-repo.mjs fails after the bump"
node scripts/sync-upstream.mjs verify >/dev/null || die "sync-upstream.mjs verify fails after the bump"
git add -A || die "git add failed"
node scripts/check-staged-paths.mjs --root . --base "$bot_base_sha" \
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
[[ $new_version == "$version" && $new_commit =~ ^[0-9a-f]{40}$ && $old_commit =~ ^[0-9a-f]{40}$ &&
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
  echo "Read the SKILL.md diff$([[ -n $gates_url ]] && echo " and the package report in [the prepare job]($gates_url)") before you merge. After the merge, \"Release after a bump\" names the next patch release and prints the commands. An organisation admin makes the tag by hand; the tag starts \"Release\", and the release starts the update pull requests in the consumers."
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
  echo "The prepare job, with no key, ran the static gates of \`scripts/bump-mwg.mjs\` on the npm package and \`self-test.sh\`. The job with the App key did not run those gates again: it made the change again with \`bump-mwg.mjs --apply-only\`, which checks the 14-day age, that the version is newer than the pin and in the npm registry, and that the registry metadata has no dependencies and no scripts. Then it ran \`check-repo.mjs\` and \`sync-upstream.mjs verify\`. CI runs the checks again on this pull request."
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
