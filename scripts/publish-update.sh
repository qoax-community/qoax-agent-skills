#!/usr/bin/env bash
# Open or refresh the skills update pull request in one consumer, as
# Dependabot does. Run it in a clean clone of the consumer, on its default
# branch. It runs no third-party code: build-skills.sh ran the skills CLI in
# another job, and this script reads that output as data.
#
# 1. apply-update.mjs copies the skill folders of the build for the lock
#    entries of SOURCE, after it compares each with SOURCE_DIR, and rewrites
#    those lock entries. With --bump-pin, the script reads the latest release
#    of SOURCE itself (bump-action-pin.mjs --latest: the highest vX.Y.Z tag
#    of a commit in the history of SOURCE_DIR, which must be a full clone)
#    and moves the pin.
# 2. git add -A, then check-staged-update.mjs checks the staged tree against
#    values that it makes again from the base and SOURCE_DIR. Then the lock
#    check runs, local and against SOURCE_DIR.
# 3. The script writes the commit messages, the title and the body itself,
#    from the checked lock diff, the release tag and the source commit. It
#    reads no text from the build. The body says only what this run did:
#    where the skills CLI ran (--same-job when it ran in this job, as in
#    update-pr.sh), which checks ran, a skill that moved to another plugin
#    (skillPath), and a removed skill or a new major version of the action
#    as a breaking change. For a change of skill text it ticks neither box:
#    the bot does not check what the new text does.
# When no skill of SOURCE in the lock is left in the source, the script
# changes nothing and gives the outcome "manual": a person moves the
# repository to the new skills by hand.
# 4. lib/bot-pr.sh pushes the branch with --force-with-lease and opens or
#    edits the pull request, only when the branch and the pull request are
#    the bot's own. When a person closed the last pull request of the bot
#    for the same update without a merge, the bot does not open it again.
#
# Usage: bash publish-update.sh --repo OWNER/NAME --source OWNER/REPO
#          --source-dir DIR --build DIR [--branch NAME] [--bump-pin]
#          [--same-job] [--require-review] [--dry-run] [--outcome FILE]
# --outcome writes one word: opened, updated, current, closed, none, held,
# declined, manual.
# --require-review holds the repository (outcome held, no change) unless the
# rules of its default branch need a pull request with at least one approval
# and the approval of the last push. update-consumers.sh sets it, so that a
# consumer without the ruleset of the setup gets no pull request of the App.
# A dry run prints the files of each commit and the body.
# A failure exits 1 and writes nothing.
# Environment: see lib/bot-pr.sh. CHECKS_NEED_APPROVAL=true adds a line to
# the body for a pull request that GITHUB_TOKEN opens.
set -euo pipefail
((BASH_VERSINFO[0] >= 4)) || { echo "publish-update: needs bash 4 or later" >&2; exit 2; }
here=$(cd "$(dirname "$0")/.." && pwd)
export bot_name_of_script=publish-update
# shellcheck source=scripts/lib/bot-pr.sh
. "$here/scripts/lib/bot-pr.sh"
repo='' source='' source_dir='' build='' outcome_file=''
branch=agent-skills/update
bump_pin=false
same_job=false
require_review=false
dry_run=false
while (($#)); do
  case $1 in
    --repo) repo=$2; shift 2 ;;
    --source) source=$2; shift 2 ;;
    --source-dir) source_dir=$2; shift 2 ;;
    --build) build=$2; shift 2 ;;
    --branch) branch=$2; shift 2 ;;
    --bump-pin) bump_pin=true; shift ;;
    --same-job) same_job=true; shift ;;
    --require-review) require_review=true; shift ;;
    --dry-run) dry_run=true; shift ;;
    --outcome) outcome_file=$2; shift 2 ;;
    *) echo "publish-update: unknown argument: $1" >&2; exit 2 ;;
  esac
done
[[ $source =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ && -d $source_dir && -f $build/build.json ]] ||
  { echo "publish-update: give --repo, --source OWNER/REPO, --source-dir DIR and --build DIR" >&2; exit 2; }
source_dir=$(cd "$source_dir" && pwd)
build=$(cd "$build" && pwd)
die() { bot_die "$@"; }
bot_init "$repo" "$branch" "$dry_run"
source_commit=$(git -C "$source_dir" rev-parse HEAD) || die "cannot read the commit of the source"

work=$(mktemp -d)
cleanup() {
  rm -rf "$work"
  # Back to the default branch with a clean tree. The tree was clean at the start.
  if [[ $(git symbolic-ref --short HEAD 2>/dev/null) == "$branch" ]]; then git switch -q -f "$bot_base"; fi
  git reset -q --hard "$bot_base_sha"
  git clean -fdq
}
trap cleanup EXIT

[[ -f skills-lock.json && ! -L skills-lock.json ]] || die "no skills-lock.json, or it is not a regular file"
names=$(node "$here/scripts/check-skills-lock.mjs" --root . --source "$source" --names) || die "$names"
for name in $names; do
  # Without -text, git can change the line endings of a skill file.
  case $(git check-attr text -- ".agents/skills/$name/SKILL.md") in
    *": text: unset") ;;
    *) die "git can change the line endings in .agents/skills. Add the line '/.agents/skills/** -text' to .gitattributes." ;;
  esac
done

pin_args=()
if [[ $bump_pin == true ]]; then
  latest=$(node "$here/scripts/bump-action-pin.mjs" --source "$source" --source-dir "$source_dir" --latest) ||
    die "cannot read the latest release of $source from $source_dir"
  pin_tag=$(sed -n 's/^to=//p' <<<"$latest")
  pin_commit=$(sed -n 's/^commit=//p' <<<"$latest")
  [[ $pin_tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ && $pin_commit =~ ^[0-9a-f]{40}$ ]] || die "bad latest release of $source"
  pin_args=(--tag "$pin_tag" --commit "$pin_commit")
fi

write_outcome() { [[ -z $outcome_file ]] || echo "$1" >"$outcome_file"; }
bot_state
if [[ $require_review == true ]]; then
  rules=$(gh api "repos/$repo/rules/branches/$bot_base") || die "cannot read the rules of the default branch"
  if ! jq -e '[.[]? | select(.type == "pull_request") | .parameters
      | select((.required_approving_review_count // 0) >= 1 and .require_last_push_approval == true)] | length > 0' <<<"$rules" >/dev/null; then
    echo "The default branch has no rule that needs an approval of the last push. Add the repository to the consumer ruleset first; the bot changes nothing."
    write_outcome held
    exit 0
  fi
fi
summary=$(node "$here/scripts/apply-update.mjs" --root . --source "$source" --source-dir "$source_dir" --build "$build" "${pin_args[@]}") ||
  die "the update could not be applied"
# The source removed each skill of this repository. An update would remove
# them all, and no lock check could run. A person moves the repository to the
# new skills.
if [[ $(jq '.names | length' <<<"$summary") == 0 ]]; then
  echo "The source no longer has any skill of this repository. Move it to the new skills by hand; the bot changes nothing."
  write_outcome manual
  exit 0
fi
git add -A || die "git add failed"
node "$here/scripts/check-staged-update.mjs" --root . --base "$bot_base_sha" --source "$source" --source-dir "$source_dir" "${pin_args[@]}" ||
  die "the staged update is not the expected update"

if git diff --cached --quiet; then
  if [[ -n $bot_held ]]; then bot_outcome=none; else bot_close_stale; fi
  echo "No update."
  write_outcome "$bot_outcome"
  exit 0
fi
if [[ -n $bot_held ]]; then
  echo "The bot left the branch: $bot_held."
  write_outcome held
  exit 0
fi

# The texts, from the checked data only: the staged lock against the base
# lock, the pin files that the check compared, the release and the commit.
pin_files=()
if [[ $bump_pin == true ]]; then
  git -c core.quotePath=false diff --cached --name-only -z -- .github/workflows >"$work/pin-files" || die "git diff failed"
  mapfile -d '' -t pin_files <"$work/pin-files"
fi
pin_from=$(jq -r '.pin.from // empty' <<<"$summary")
[[ -z $pin_from || $pin_from =~ ^(v[0-9]+\.[0-9]+\.[0-9]+|[0-9a-f]{12})$ ]] || die "bad pin label"
# The base lock is text of the consumer: a hash shows only when it is 64 hex
# characters, a name only when it is a skill name, and a skillPath only when
# it is plugins/NAME/skills/NAME/SKILL.md. "table" gets the hash changes,
# "moves" each skill whose skillPath changed (a move to another plugin).
# The locks go to node as files after "--": the base lock is text of the
# consumer, and as an argument it could be an option of node or too long.
git show "$bot_base_sha:skills-lock.json" >"$work/lock-before.json" || die "cannot read the base lock"
git show :skills-lock.json >"$work/lock-after.json" || die "cannot read the staged lock"
# shellcheck disable=SC2016 # JavaScript, not shell.
node -e '
  const fs = require("fs");
  const [before, after] = process.argv.slice(1, 3).map((p) => JSON.parse(fs.readFileSync(p, "utf-8")).skills ?? {});
  const hash = (e) => (e === undefined ? "none" : /^[0-9a-f]{64}$/.test(e?.computedHash ?? "") ? e.computedHash.slice(0, 12) : "invalid");
  const where = (e) => (/^plugins\/[a-z0-9._-]+\/skills\/[a-z0-9._-]+\/SKILL\.md$/.test(e?.skillPath ?? "") ? e.skillPath : "invalid");
  const table = [], moves = [];
  for (const name of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
    const [a, b] = [before[name], after[name]];
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(name) || (a === undefined && b === undefined)) continue;
    if (a !== undefined && b !== undefined && a.skillPath !== b.skillPath) moves.push(`${name} ${where(a)} ${where(b)}\n`);
    if (b === undefined ? a === undefined : a?.computedHash === b.computedHash) continue;
    table.push(`${name} ${hash(a)} ${b === undefined ? "removed" : hash(b)}\n`);
  }
  fs.writeFileSync(process.argv[3], table.join(""));
  fs.writeFileSync(process.argv[4], moves.join(""));
 ' -- "$work/lock-before.json" "$work/lock-after.json" "$work/table" "$work/moves" || die "cannot compare the locks"
awk '$3 == "removed" { print $1 }' "$work/table" >"$work/removed"
# A new major version of the action can change its inputs and checks. A pin
# that had no version label counts as a new major version too.
major_bump=false
if ((${#pin_files[@]})); then
  from_major=- to_major=
  [[ $pin_from =~ ^v([0-9]+)\. ]] && from_major=${BASH_REMATCH[1]}
  [[ $pin_tag =~ ^v([0-9]+)\. ]] && to_major=${BASH_REMATCH[1]}
  [[ $from_major == "$to_major" ]] || major_bump=true
fi

# The key of this update: the lock entries of the source and the pin. A
# person declines an update when they close its pull request without a merge.
key=$( {
  git show :skills-lock.json | jq -S -c --arg s "$source" '.skills | with_entries(select(.value.source == $s)) | map_values({computedHash, skillPath})'
  if ((${#pin_files[@]})); then echo "pin $pin_commit"; fi
} | git hash-object --stdin) || die "cannot make the key of the update"
if bot_declined "$key"; then
  echo "A person closed the pull request of this update without a merge. The bot opens a new one for the next update."
  write_outcome declined
  exit 0
fi
# The Dependabot pull requests for this pin that the bot closes after it
# opens its own: only when the branch names this action and a version up to
# the new pin, and the pull request changes no file that this pull request
# does not change. The body names them.
dependabot=
if ((${#pin_files[@]})); then
  files_json=$(printf '%s\0' "${pin_files[@]}" | jq -Rs 'split("\u0000")[:-1]') || die "cannot list the pin files"
  dependabot=$(gh pr list --repo "$repo" --state open --author app/dependabot --json number,headRefName,files) ||
    die "cannot list the Dependabot pull requests"
  # shellcheck disable=SC2016 # jq, not shell.
  dependabot=$(jq -r --arg prefix "dependabot/github_actions/$source-" --arg tag "$pin_tag" --argjson files "$files_json" '
    def ver: capture("^v?(?<a>[0-9]+)\\.(?<b>[0-9]+)\\.(?<c>[0-9]+)$") | [.a, .b, .c] | map(tonumber);
    .[] | select(.headRefName | ascii_downcase | startswith($prefix | ascii_downcase))
      | select(.headRefName[($prefix | length):] | test("^v?[0-9]+\\.[0-9]+\\.[0-9]+$"))
      | select((.headRefName[($prefix | length):] | ver) <= ($tag | ver))
      | select(.files != null and ([.files[].path] - $files | length) == 0)
      | .number' <<<"$dependabot") || die "cannot read the Dependabot pull requests"
  [[ -z $dependabot || $dependabot =~ ^[0-9]+($'\n'[0-9]+)*$ ]] || die "bad Dependabot pull request numbers"
fi
dependabot_list=$(awk 'NF { printf "%s#%s", (n++ ? ", " : ""), $0 }' <<<"$dependabot")
name=$(basename "$source")
short=${source_commit:0:12}
wrap() { fold -s -w 72 <<<"$1" | sed 's/ *$//'; }
if ((${#pin_files[@]})); then
  printf '%s\n\n%s\n' "ci: bump $source from $pin_from to $pin_tag" \
    "$(wrap "Move the pin of the $source action in .github/workflows to $pin_commit, the commit of $pin_tag.")" >"$work/message-pin"
fi
if [[ -s $work/table ]]; then
  title="chore: update the agent skills from $name"
  printf '%s\n\n%s\n\n%s\n' "$title" \
    "$(wrap "Update these skills to commit $short of $source. The values are the first 12 characters of computedHash in skills-lock.json.")" \
    "$(awk '{ printf "- %s: %s to %s\n", $1, $2, $3 }' "$work/table")" >"$work/message"
elif ((${#pin_files[@]})) && git diff --cached --quiet -- . ':!.github/workflows'; then
  title="ci: bump $source from $pin_from to $pin_tag"
elif [[ -s $work/moves ]]; then
  title="chore: move the agent skills from $name"
  printf '%s\n\n%s\n\n%s\n' "$title" \
    "$(wrap "Update skillPath in skills-lock.json to commit $short of $source, where these skills are in another plugin. Their files did not change.")" \
    "$(awk '{ printf "- %s: %s to %s\n", $1, $2, $3 }' "$work/moves")" >"$work/message"
else
  title="chore: repair the agent skills from $name"
  printf '%s\n\n%s\n' "$title" \
    "$(wrap "Make the files and links of the skills from $source match commit $short of the source and skills-lock.json again.")" >"$work/message"
fi
{
  echo "### Description"
  if [[ -s $work/table ]]; then
    echo "Update the agent skills from \`$source\` to commit [\`$short\`](https://github.com/$source/commit/$source_commit)."
    echo
    echo "| Skill | Hash before | Hash after |"
    echo "| --- | --- | --- |"
    awk '{ printf "| `%s` | `%s` | `%s` |\n", $1, $2, $3 }' "$work/table"
    echo
    echo "A hash is the first 12 characters of \`computedHash\` in \`skills-lock.json\`. A skill marked removed is no longer in the source: the update removes its folder, its link and its lock entry."
  elif [[ $title == "chore: repair"* ]]; then
    echo "Make the files and links of the skills from \`$source\` match commit \`$short\` and \`skills-lock.json\` again."
  fi
  if [[ -s $work/moves ]]; then
    echo
    echo "These skills are in another plugin of \`$source\` at commit \`$short\`, so their \`skillPath\` in \`skills-lock.json\` changes:"
    echo
    echo "| Skill | skillPath before | skillPath after |"
    echo "| --- | --- | --- |"
    awk '{ printf "| `%s` | `%s` | `%s` |\n", $1, $2, $3 }' "$work/moves"
  fi
  if ((${#pin_files[@]})); then
    echo
    echo "Move the pin of the \`$source\` action from $pin_from to [$pin_tag](https://github.com/$source/releases/tag/$pin_tag) (\`$pin_commit\`). This is the Dependabot bump of the action.$([[ -n $dependabot ]] && echo " After it opens this pull request, the bot closes these Dependabot pull requests for the same pin: $dependabot_list.")"
  fi
  echo
  echo "The bot makes this branch again from the default branch at each run. If a person pushes to the branch, or opens another pull request on it, the bot leaves the branch alone. To give the branch back to the bot, close the pull request and delete the branch. To decline this update, close the pull request and keep the branch: the bot opens a new one only for another update, or after a person deletes the branch."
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
  if [[ -s $work/removed || $major_bump == true ]]; then
    echo "- [ ] **No**, this change is fully backwards-compatible and safe to deploy independently."
    echo "- [x] **Yes**, this change requires downstream updates, manual intervention, or downtime (explain below)."
    if [[ -s $work/removed ]]; then
      echo
      removed_list=$(awk '{ printf "%s`%s`", (NR > 1 ? ", " : ""), $0 }' "$work/removed")
      echo "The update removes these skills, because \`$source\` no longer has them: $removed_list. Agents in this repository can no longer use them. Remove each mention of them, for example in \`AGENTS.md\`."
    fi
    if [[ $major_bump == true ]]; then
      echo
      echo "The action moves from $pin_from to $pin_tag, a new major version. Its inputs or its checks can change. Read [the release notes](https://github.com/$source/releases/tag/$pin_tag) before the merge."
    fi
  elif [[ -s $work/table ]]; then
    echo "- [ ] **No**, this change is fully backwards-compatible and safe to deploy independently."
    echo "- [ ] **Yes**, this change requires downstream updates, manual intervention, or downtime (explain below)."
    echo
    echo "Not checked: the update changes the text of skills that agents read, and the bot cannot tell what the new text does in this repository. Read the diff of each skill before the merge."
  else
    echo "- [x] **No**, this change is fully backwards-compatible and safe to deploy independently."
    echo "- [ ] **Yes**, this change requires downstream updates, manual intervention, or downtime (explain below)."
  fi
  echo
  echo "### Validation"
  if [[ $same_job == true ]]; then
    echo "- The skills CLI ran in the job that opened this pull request, in a subshell without the token, on the files of \`$source\` at \`$short\`."
    echo "- Then the same job compared each skill folder with its checkout of that commit, byte for byte, wrote the lock entries itself and checked the staged tree."
  else
    echo "- The skills CLI ran in a job with no secret, on the public files of \`$source\` at \`$short\`."
    echo "- The job with the App key compared each skill folder with its own checkout of that commit, byte for byte, wrote the lock entries itself and checked the staged tree."
  fi
  echo "- The staged tree changes only $( ((${#pin_files[@]})) && echo "the skills of \`$source\`, their links, \`skills-lock.json\` and the pin lines of the action" || echo "the skills of \`$source\`, their links and \`skills-lock.json\`")."
  echo "- The lock check passed, local and against the source."
  echo "- The checks of this repository run on this pull request."
  if [[ ${CHECKS_NEED_APPROVAL:-false} == true ]]; then
    echo
    echo "GITHUB_TOKEN opened this pull request, so its workflow runs wait for approval. Select **Approve workflows to run** in the merge box."
  fi
  echo
  echo "### Additional Context / Visuals"
  echo "Made by \`scripts/publish-update.sh\` of [$source](https://github.com/$source)."
  echo
  bot_marker "$key"
} >"$work/body.md"

git switch -q -C "$branch" || die "git switch failed"
if ((${#pin_files[@]})); then
  bot_commit "$work/message-pin" -- "${pin_files[@]/#/:(literal)}"
fi
if ! git diff --cached --quiet; then bot_commit "$work/message"; fi
[[ -z $(git status --porcelain --untracked-files=all) ]] || die "files are left after the commits"

if [[ $dry_run == true ]]; then
  echo "dry run: title: $title"
  echo "dry run: commits: $(git rev-list --count "$bot_base_sha..HEAD")"
  git -c core.quotePath=false log --reverse --format='dry run: commit: %s' --stat "$bot_base_sha..HEAD" || die "git log failed"
  echo "dry run: body:"
  sed 's/^/  | /' "$work/body.md"
fi
bot_push
bot_pull_request "$title" "$work/body.md"

# Close the Dependabot pull requests that the body names.
if [[ -n $dependabot ]]; then
  for number in $dependabot; do
    bot_gh_change pr close "$number" --repo "$repo" \
      --comment "Pull request #${bot_pr:-?} moves this pin together with the skills, so the bot closed this one." ||
      die "cannot close the Dependabot pull request"
  done
fi
echo "Done: $bot_outcome."
write_outcome "$bot_outcome"
