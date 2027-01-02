#!/usr/bin/env bash
# Open or refresh the skills update pull request in one consumer, as
# Dependabot does. Run it in a clean clone of the consumer, on its default
# branch. It runs no third-party code: build-skills.sh ran the skills CLI in
# another job, and this script reads that output as data.
#
# 1. apply-update.mjs copies the skill folders of the build for the lock
#    entries of SOURCE, after it compares each with SOURCE_DIR, and rewrites
#    those lock entries. The update changes only .agents/skills and
#    skills-lock.json. It does not move the pin of the action: Dependabot
#    does that in its own pull request.
# 2. git add -A, then check-staged-update.mjs checks the staged tree against
#    values that it makes again from the base and SOURCE_DIR. Then the lock
#    check runs, local and against SOURCE_DIR.
# 3. The script writes the commit message, the title and the body itself,
#    from the checked lock diff, the release tag and the source commit. It reads no text from
#    the build. The body says only what this run did: where the skills CLI
#    ran (--same-job when it ran in this job, as in update-pr.sh), which
#    checks ran, a skill that moved to another plugin (skillPath), and a
#    removed skill as a breaking change. When the update changes a file of a
#    skill, also when it only replaces a local change with the text of the
#    source, it ticks neither box: the bot does not check what the text does.
#    It ticks "No" only when no skill file changes.
# When no skill of SOURCE in the lock is left in the source, the script
# changes nothing and gives the outcome "manual": a person moves the
# repository to the new skills by hand.
# 4. lib/bot-pr.sh pushes the branch with --force-with-lease and opens or
#    edits the pull request, only when the branch and the pull request are
#    the bot's own. When a person closed the last pull request of the bot
#    for the same update without a merge, the bot does not open it again.
#
# Usage: bash publish-update.sh --repo OWNER/NAME --source OWNER/REPO
#          --source-dir DIR --build DIR [--release vX.Y.Z] [--branch NAME]
#          [--same-job] [--require-review] [--dry-run] [--outcome FILE]
# --release names the release tag of SOURCE whose commit SOURCE_DIR is at.
# The script stops when the tag in SOURCE_DIR names another commit.
# --outcome writes one word: opened, updated, current, closed, none, held,
# declined, manual, needs-setup. needs-setup: the setup of the repository
# needs a fix by a person (the -text attribute, an ident, filter or
# working-tree-encoding attribute of a skill file, a file that git shows as
# changed in a new clone (--require-review), a link in .claude/skills,
# a lock entry with a ref, .agents as a link); the bot changes nothing.
# --require-review holds the repository (outcome held, no change) unless the
# rules of its default branch need a pull request with at least one approval
# and the approval of the last push. update-consumers.sh sets it, so that a
# consumer without the ruleset of the setup gets no pull request of the App.
# A dry run prints the files of each commit and the body.
# A failure exits 1 and writes no outcome file. It can leave a completed
# change on GitHub, for example a push whose pull request edit failed. The
# next run finds that state and completes it (lib/bot-pr.sh).
# Environment: see lib/bot-pr.sh. CHECKS_NEED_APPROVAL=true adds a line to
# the body for a pull request that GITHUB_TOKEN opens.
set -euo pipefail
((BASH_VERSINFO[0] >= 4)) || { echo "publish-update: needs bash 4 or later" >&2; exit 2; }
here=$(cd "$(dirname "$0")/.." && pwd)
export bot_name_of_script=publish-update
# shellcheck source=scripts/lib/bot-pr.sh
. "$here/scripts/lib/bot-pr.sh"
repo='' source='' source_dir='' build='' outcome_file='' release=''
branch=agent-skills/update
same_job=false
require_review=false
dry_run=false
while (($#)); do
  case $1 in
    --repo) repo=$2; shift 2 ;;
    --source) source=$2; shift 2 ;;
    --source-dir) source_dir=$2; shift 2 ;;
    --build) build=$2; shift 2 ;;
    --release) release=$2; shift 2 ;;
    --branch) branch=$2; shift 2 ;;
    --same-job) same_job=true; shift ;;
    --require-review) require_review=true; shift ;;
    --dry-run) dry_run=true; shift ;;
    --outcome) outcome_file=$2; shift 2 ;;
    *) echo "publish-update: unknown argument: $1" >&2; exit 2 ;;
  esac
done
[[ $source =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ && -d $source_dir && -f $build/build.json &&
  (-z $release || $release =~ ^v[0-9]+\.[0-9]+\.[0-9]+$) ]] ||
  { echo "publish-update: give --repo, --source OWNER/REPO, --source-dir DIR, --build DIR and --release vX.Y.Z or none" >&2; exit 2; }
source_dir=$(cd "$source_dir" && pwd)
build=$(cd "$build" && pwd)
die() { bot_die "$@"; }
write_outcome() { [[ -z $outcome_file ]] || echo "$1" >"$outcome_file"; }
# A problem of the setup of the repository, which a person fixes: the bot
# changes nothing, and the run reports the outcome needs-setup and goes on.
needs_setup() {
  echo "The repository needs a fix of its setup first; the bot changes nothing: $*"
  write_outcome needs-setup
  exit 0
}

# git cannot read a file with a working-tree-encoding that does not fit its
# bytes, and can show it as changed in a new clone. bot_init refuses a tree
# with changes, so look for that attribute first.
safe_git_env "$(pwd -P)"
if [[ -n $(git status --porcelain --untracked-files=all 2>/dev/null) ]]; then
  encoded=$(git ls-files -z -- .agents/skills | git check-attr -z --stdin working-tree-encoding | tr '\0' '\n' |
    awk 'NR % 3 == 0 && $0 != "unspecified" && $0 != "unset" { n++ } END { print n + 0 }') || die "cannot read the attributes of the skill files"
  ((encoded == 0)) || needs_setup "git cannot read files in .agents/skills with their attribute working-tree-encoding. Remove it from .gitattributes."
  # update-consumers.sh makes a new clone and gives --require-review. Then a
  # change is not from a person: for example, a file has CRLF line endings in
  # git, and its attribute "text" asks for LF.
  [[ $require_review == false ]] || needs_setup "git shows a file as changed in a new clone. Run 'git add --renormalize .' on the default branch and commit the result, or correct .gitattributes."
fi
bot_init "$repo" "$branch" "$dry_run"
bot_no_ignored .agents/skills
source_commit=$(git -C "$source_dir" rev-parse HEAD) || die "cannot read the commit of the source"
if [[ -n $release ]]; then
  [[ $(git -C "$source_dir" rev-parse --verify -q "refs/tags/$release^{commit}") == "$source_commit" ]] ||
    die "the source is not at the commit of the release $release"
fi

work=$(mktemp -d)
cleanup() {
  rm -rf "$work"
  # Back to the default branch with a clean tree. The tree was clean at the start.
  bot_reattach
  git reset -q --hard "$bot_base_sha"
  git clean -fdq
}
trap cleanup EXIT

[[ -f skills-lock.json && ! -L skills-lock.json ]] || needs_setup "skills-lock.json is missing or not a regular file."
# The entries of SOURCE that the bot can update (see lock-status.mjs).
read -r state reason < <(node "$here/scripts/lock-status.mjs" --source "$source" skills-lock.json) || state=
case $state in
  consumer) ;;
  none | invalid) needs_setup "skills-lock.json is not a lock with a skill of $source." ;;
  needs-setup) needs_setup "$reason." ;;
  *) die "cannot check skills-lock.json" ;;
esac
names=$(node "$here/scripts/check-skills-lock.mjs" --root . --source "$source" --names) || die "cannot read the names of the skills"
# .agents and .agents/skills must be real folders (or absent) in the default
# branch: the update writes there.
for dir in .agents .agents/skills; do
  entry=$(git ls-tree HEAD -- "$dir") || die "git ls-tree failed"
  [[ -z $entry || $entry == "040000 tree "* ]] || needs_setup "$dir is not a folder in the default branch (a symbolic link?)."
done
for name in $names; do
  entry=$(git ls-tree HEAD -- ".agents/skills/$name") || die "git ls-tree failed"
  [[ -z $entry || $entry == "040000 tree "* ]] || needs_setup ".agents/skills/$name is not a folder in the default branch (a symbolic link?)."
  # Without -text, git can change the line endings of a skill file.
  case $(git check-attr text -- ".agents/skills/$name/SKILL.md") in
    *": text: unset") ;;
    *) needs_setup "git can change the line endings in .agents/skills. Add the line '/.agents/skills/** -text' to .gitattributes." ;;
  esac
  # The update changes only .agents/skills and skills-lock.json, so the link
  # of each skill in .claude/skills must be in the default branch already.
  link=$(git ls-tree HEAD -- ".claude/skills/$name") || die "git ls-tree failed"
  if [[ $link != "120000 blob "* ]] || [[ $(git cat-file blob "$(cut -d' ' -f3 <<<"${link%%$'\t'*}")") != "../../.agents/skills/$name" ]]; then
    needs_setup ".claude/skills/$name must be a symbolic link to ../../.agents/skills/$name."
  fi
done

bot_state
# A person can build an update, wait, and publish it after a run of the bot
# put a newer release on the branch. The commit message of the bot names the
# release of the branch (see "message" below).
newer_on_branch=false
if [[ -n $release && -n $bot_remote_sha && -z $bot_held ]]; then
  message=$(git log -1 --format=%B "origin/$branch") || die "cannot read the commit of the branch"
  if [[ ${message//$'\n'/ } =~ release\ (v[0-9]+\.[0-9]+\.[0-9]+)\ \(commit ]]; then
    on_branch=${BASH_REMATCH[1]}
    newest=$(printf '%s\n%s\n' "$on_branch" "$release" | sort -V | tail -n 1) || die "cannot compare the releases"
    if [[ $on_branch != "$release" && $newest == "$on_branch" ]]; then
      bot_held="it has the update of the newer release $on_branch. To take $release, first close its pull request and delete the branch"
      newer_on_branch=true
    fi
  fi
fi
if [[ $require_review == true ]]; then
  rules=$(gh api "repos/$repo/rules/branches/$bot_base") || die "cannot read the rules of the default branch"
  if ! jq -e '[.[]? | select(.type == "pull_request") | .parameters
      | select((.required_approving_review_count // 0) >= 1 and .require_last_push_approval == true)] | length > 0' <<<"$rules" >/dev/null; then
    echo "The default branch has no rule that needs an approval of the last push. Add the repository to the consumer ruleset first; the bot changes nothing."
    write_outcome held
    exit 0
  fi
fi
summary=$(node "$here/scripts/apply-update.mjs" --root . --source "$source" --source-dir "$source_dir" --build "$build") ||
  die "the update could not be applied"
# The source removed each skill of this repository. An update would remove
# them all, and no lock check could run. A person moves the repository to the
# new skills.
if [[ $(jq '.names | length' <<<"$summary") == 0 ]]; then
  echo "The source no longer has any skill of this repository. Move it to the new skills by hand; the bot changes nothing."
  write_outcome manual
  exit 0
fi
# The attributes of the files that the update wrote. An attribute that changes
# their bytes in a clone is for a person to fix; git add could fail on it.
mapfile -t updated < <(jq -r '.names[]' <<<"$summary")
reason=$(node "$here/scripts/skill-attributes.mjs" --root . "${updated[@]}") || die "cannot read the attributes of the skill files"
[[ -z $reason ]] || needs_setup "$reason."
git add -A || die "git add failed"
node "$here/scripts/check-staged-update.mjs" --root . --base "$bot_base_sha" --source "$source" --source-dir "$source_dir" ||
  die "the staged update is not the expected update"

if git diff --cached --quiet; then
  if [[ $newer_on_branch == true ]]; then
    # For example after a person withdrew the newer release. Its pull request
    # can be open, and only a person can say if it may still merge.
    echo "The bot left the branch: $bot_held."
    bot_outcome=held
  elif [[ -n $bot_held ]]; then
    bot_outcome=none
  else
    bot_close_stale
  fi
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
# lock, and the source commit.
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
# Each skill with a changed file in the staged tree. The lock alone does not
# show it: a person can change a vendored skill and leave its hash, and the
# update then replaces that text. check-staged-update.mjs checked each path.
git diff --cached --no-renames --name-only -z "$bot_base_sha" -- .agents/skills >"$work/changed" || die "git diff failed"
tr '\0' '\n' <"$work/changed" | awk -F / '$3 ~ /^[a-z0-9][a-z0-9._-]*$/ { print $3 }' | sort -u >"$work/touched"
# The skills whose text changes with no change of the lock hash.
awk 'FILENAME == ARGV[1] { hash[$1] = 1; next } !($1 in hash)' "$work/table" "$work/touched" >"$work/local"
[[ ! -s $work/changed || -s $work/touched ]] || die "cannot read the changed skills"

# The key of this update: the lock entries of the source. A person declines
# an update when they close its pull request without a merge.
key=$(git show :skills-lock.json | jq -S -c --arg s "$source" '.skills | with_entries(select(.value.source == $s)) | map_values({computedHash, skillPath})' |
  git hash-object --stdin) || die "cannot make the key of the update"
if bot_declined "$key"; then
  echo "A person closed the pull request of this update without a merge. The bot opens a new one for the next update."
  write_outcome declined
  exit 0
fi
name=$(basename "$source")
short=${source_commit:0:12}
# Where the skills come from: the release tag and its commit.
if [[ -n $release ]]; then
  at="release $release (commit $short)"
  at_md="release [\`$release\`](https://github.com/$source/releases/tag/$release) (commit [\`$short\`](https://github.com/$source/commit/$source_commit))"
else
  at="commit $short"
  at_md="commit [\`$short\`](https://github.com/$source/commit/$source_commit)"
fi
# Each line of a message must pass the commit-msg hook (at most 100
# characters, unless it is one word): fold wraps the prose at 72, and each
# path of a move gets a line of its own.
wrap() { fold -s -w 72 <<<"$1" | sed 's/ *$//'; }
if [[ -s $work/table ]]; then
  title="chore: update the agent skills from $name"
  printf '%s\n\n%s\n\n%s\n' "$title" \
    "$(wrap "Update these skills to $at of $source. The values are the first 12 characters of computedHash in skills-lock.json.")" \
    "$(awk '{ printf "- %s: %s to %s\n", $1, $2, $3 }' "$work/table")" >"$work/message"
elif [[ -s $work/moves ]]; then
  title="chore: move the agent skills from $name"
  printf '%s\n\n%s\n\n%s\n' "$title" \
    "$(wrap "Update skillPath in skills-lock.json to $at of $source, where these skills are in another plugin.$([[ -s $work/touched ]] || echo " Their files did not change.")")" \
    "$(awk '{ printf "- %s, from and to:\n  %s\n  %s\n", $1, $2, $3 }' "$work/moves")" >"$work/message"
else
  title="chore: repair the agent skills from $name"
  printf '%s\n\n%s\n' "$title" \
    "$(wrap "Make the files of the skills from $source in .agents/skills match $at of the source and skills-lock.json again.")" >"$work/message"
fi
{
  echo "### Description"
  if [[ -s $work/table ]]; then
    echo "Update the agent skills from \`$source\` to $at_md."
    echo
    echo "| Skill | Hash before | Hash after |"
    echo "| --- | --- | --- |"
    awk '{ printf "| `%s` | `%s` | `%s` |\n", $1, $2, $3 }' "$work/table"
    echo
    echo "A hash is the first 12 characters of \`computedHash\` in \`skills-lock.json\`. A skill marked removed is no longer in the source: the update removes its folder in \`.agents/skills\` and its lock entry."
  elif [[ $title == "chore: repair"* ]]; then
    echo "Make the files of the skills from \`$source\` in \`.agents/skills\` match $at_md and \`skills-lock.json\` again."
  fi
  if [[ -s $work/moves ]]; then
    echo
    echo "These skills are in another plugin of \`$source\` at $at_md, so their \`skillPath\` in \`skills-lock.json\` changes:"
    echo
    echo "| Skill | skillPath before | skillPath after |"
    echo "| --- | --- | --- |"
    awk '{ printf "| `%s` | `%s` | `%s` |\n", $1, $2, $3 }' "$work/moves"
  fi
  if [[ -s $work/local ]]; then
    echo
    echo "A file of these skills on the default branch is not the file that \`skills-lock.json\` pins, for example because a person changed it: $(awk '{ printf "%s`%s`", (NR > 1 ? ", " : ""), $0 }' "$work/local"). The update replaces it with the file of the source. To keep such a change, make it in \`$source\`."
  fi
  if [[ -n $release ]]; then
    echo
    echo "The skills come from the release tag \`$release\`, not from the head of \`main\`. If a person updated the skills by hand in the last days, this release can be older than that update. The hashes do not show which text is newer, so compare the diff before the merge."
  fi
  echo
  echo "The bot pushes to this branch again only for another update, or when the branch no longer gives this update on the default branch (a conflict); then it makes the branch again from the default branch. A new commit on the default branch alone does not make a push. If a person pushes to the branch, or opens another pull request on it, the bot leaves the branch alone. To give the branch back to the bot, close the pull request and delete the branch. To decline this update, close the pull request and keep the branch: the bot opens a new one only for another update, or after a person deletes the branch."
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
  if [[ -s $work/removed ]]; then
    echo "- [ ] **No**, this change is fully backwards-compatible and safe to deploy independently."
    echo "- [x] **Yes**, this change requires downstream updates, manual intervention, or downtime (explain below)."
    echo
    removed_list=$(awk '{ printf "%s`%s`", (NR > 1 ? ", " : ""), $0 }' "$work/removed")
    links_list=$(awk '{ printf "%s`.claude/skills/%s`", (NR > 1 ? ", " : ""), $0 }' "$work/removed")
    echo "The update removes these skills, because \`$source\` no longer has them: $removed_list. Agents in this repository can no longer use them. Remove each mention of them, for example in \`AGENTS.md\`. The bot changes only \`.agents/skills\` and \`skills-lock.json\`, so delete their links by hand: $links_list. Do it after the merge, or on this branch, which the bot then leaves to you."
  elif [[ -s $work/table || -s $work/touched ]]; then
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
  echo "- The staged tree changes only the skills of \`$source\` in \`.agents/skills\` and \`skills-lock.json\`. The pin of the action is for Dependabot."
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

bot_detach
bot_commit "$work/message"
[[ -z $(git status --porcelain --untracked-files=all) ]] || die "files are left after the commit"

if [[ $dry_run == true ]]; then bot_show_dry_run "$title" "$work/body.md"; fi
bot_push
bot_pull_request "$title" "$work/body.md"
echo "Done: $bot_outcome."
write_outcome "$bot_outcome"
