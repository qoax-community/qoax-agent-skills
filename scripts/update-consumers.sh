#!/usr/bin/env bash
# The publish job of the skills bot: run publish-update.sh in each consumer.
# A consumer is a repository where the App is installed, on one of the
# owners, and whose skills-lock.json has a skill from SOURCE. One failing
# repository does not stop the others, and an owner whose installation the
# App cannot read does not stop the other owners. A repository whose setup
# needs a fix (needs-setup) is reported and does not fail the run.
#
# Exit status: 0 when each consumer was tried and none failed, 3 when each
# consumer was tried and at least one failed, 1 when the run did not try each
# consumer (it stopped, or the App could not read an owner), 2 on bad usage. The workflow writes the marker of
# the release for 0 and 3, so that a failure waits for the weekly run.
#
# The script makes each token itself with app-token.mjs:
# - one token for each owner with metadata=read only, to list the
#   repositories of the installation. That list is the inventory: an owner
#   adds a consumer when it selects the repository for the App.
# - for each repository, a token for that one repository with contents=read,
#   to read skills-lock.json and to clone a consumer.
# - for a consumer whose lock is good and whose clone is there, a token for
#   that one repository with contents and pull_requests write (read in a dry
#   run), for publish-update.sh. No workflows permission: the update changes
#   only .agents/skills and skills-lock.json, and Dependabot moves the pin of
#   the action.
# It revokes each token after use, and the read token before it makes the
# next one.
#
# The content of a consumer is not trusted. lib/git-safe.sh turns off the git
# config of the runner, filters (also Git LFS), hooks and fsmonitor for the
# clone and each later git command. lock-status.mjs checks the lock entries
# before the clone: a lock that needs a fix by a person is needs-setup, and no
# token that can write is made.
#
# The log of a consumer and the errors about the build can hold text of the
# consumer or of the build. The runner reads a line that starts with "::",
# also after blanks, as a command. So quote_log prints such text between
# ::stop-commands:: with a random word and that word.
#
# The bot runs this script in the private bot repository of the
# organisation, with --log-names. Without --log-names, the script prints only
# counts and the outcome of each consumer by number, not the names of the
# repositories or their files, for a log that other people can read.
#
# Usage: bash update-consumers.sh --owner OWNER... --source OWNER/REPO
#          --release vX.Y.Z --source-dir DIR --build DIR [--only OWNER/NAME]
#          [--dry-run] [--log-names] [--branch NAME]
# --release is the release tag that the workflow resolved
#   (resolve-release.sh): the newest vX.Y.Z on main that is at least 3 days
#   old. --source-dir is the checkout of SOURCE at the commit of that tag,
#   with its tags. The script stops when the tag in that checkout names
#   another commit, or when the build is of another commit.
# --only must name exactly one consumer: a repository of the installations
# with a skills-lock.json that is valid JSON and has a skill from SOURCE.
# Else the run fails.
# Each consumer gets --require-review: publish-update.sh holds a repository
# whose default branch has no rule that needs an approval of the last push.
# Environment: SKILLS_BOT_CLIENT_ID and SKILLS_BOT_PRIVATE_KEY (see
# app-token.mjs). The script unsets SKILLS_BOT_PRIVATE_KEY, so that git, gh
# and publish-update.sh do not get it in their environment. That does not
# hide the key from code that runs in this job: on Linux a process of the
# same user can read /proc/PID/environ of this script and of the step shell,
# which started with the key, and the memory of the runner. So this job may
# run no code but the pinned scripts, git, gh and node.
set -euo pipefail
((BASH_VERSINFO[0] >= 4)) || { echo "update-consumers: needs bash 4 or later" >&2; exit 2; }
here=$(cd "$(dirname "$0")/.." && pwd)
# shellcheck source=scripts/lib/git-safe.sh
. "$here/scripts/lib/git-safe.sh"
owners=() only='' source='' source_dir='' build='' release=''
dry_run=false log_names=false
publish_args=()
while (($#)); do
  case $1 in
    --owner) owners+=("$2"); shift 2 ;;
    --source) source=$2; shift 2 ;;
    --release) release=$2; shift 2 ;;
    --source-dir) source_dir=$2; shift 2 ;;
    --build) build=$2; shift 2 ;;
    --only) only=$2; shift 2 ;;
    --branch) publish_args+=(--branch "$2"); shift 2 ;;
    --dry-run) dry_run=true; publish_args+=(--dry-run); shift ;;
    --log-names) log_names=true; shift ;;
    *) echo "update-consumers: unknown argument: $1" >&2; exit 2 ;;
  esac
done
die() { echo "update-consumers: $*" >&2; exit 1; }
((${#owners[@]})) && [[ $source =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ && $release =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ && -d $source_dir && -f $build/build.json ]] ||
  { echo "update-consumers: give --owner, --source OWNER/REPO, --release vX.Y.Z, --source-dir DIR and --build DIR" >&2; exit 2; }
[[ -z $only || $only =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die "--only needs OWNER/NAME"
: "${SKILLS_BOT_CLIENT_ID:?update-consumers: set SKILLS_BOT_CLIENT_ID}"
: "${SKILLS_BOT_PRIVATE_KEY:?update-consumers: set SKILLS_BOT_PRIVATE_KEY}"
# Only app-token.mjs gets the key in its environment (see the note above:
# this does not keep it from other code of this job).
app_key=$SKILLS_BOT_PRIVATE_KEY
unset SKILLS_BOT_PRIVATE_KEY
app_token() { SKILLS_BOT_PRIVATE_KEY=$app_key node "$here/scripts/app-token.mjs" "$@"; }
revoke() { GH_TOKEN=$1 node "$here/scripts/app-token.mjs" revoke >/dev/null 2>&1 || echo "update-consumers: a token revoke failed" >&2; }
mask() { [[ ${GITHUB_ACTIONS:-} == true ]] && echo "::add-mask::$1"; return 0; }
# quote_log FILE: prints text that this script does not trust. awk ends each
# line, so that the line that turns the commands on again stands alone. A
# mask command in the text would only show its value: this script masks each
# token itself.
quote_log() {
  local word=
  if [[ ${GITHUB_ACTIONS:-} == true ]]; then
    word=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
    [[ $word =~ ^[0-9a-f]{32}$ ]] || die "cannot make the word for stop-commands"
    echo "::stop-commands::$word"
  fi
  LC_ALL=C awk '!/^[ \t]*::add-mask::/ { print "  " $0 }' "$1"
  [[ -z $word ]] || echo "::$word::"
}
safe_git_env ""

source_dir=$(cd "$source_dir" && pwd -P)
build=$(cd "$build" && pwd -P)
commit=$(git -C "$source_dir" rev-parse HEAD) || die "cannot read the commit of the source checkout"
[[ $(git -C "$source_dir" rev-parse --verify -q "refs/tags/$release^{commit}") == "$commit" ]] ||
  die "the source checkout is not at the commit of the release $release"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# build.json is data of a job that ran third-party code: lib/skills.mjs reads
# it with O_NOFOLLOW and JSON.parse. An error of JSON.parse quotes the text.
# shellcheck disable=SC2016 # JavaScript, not shell.
built=$(node -e '
  import(process.argv[1])
    .then(({ readBuild }) => { const { build } = readBuild(process.argv[2]); console.log(`${build.source} ${build.commit}`); })
    .catch((error) => { console.error(error.message); process.exit(1); });
' -- "$here/scripts/lib/skills.mjs" "$build" 2>"$work/build.err") || { quote_log "$work/build.err"; die "cannot read build.json"; }
[[ $built == "$source $commit" ]] || die "the build is not of $source at the commit of the source checkout"

summary=${GITHUB_STEP_SUMMARY:-/dev/null}

slug=$(app_token app) || die "cannot read the App"
bot_login="${slug}[bot]"
bot_id=

# An owner that the App cannot read counts as one failure.
declare -A count=()
consumers=0 failed=0 owners_failed=0
owner_failed() {
  owners_failed=$((owners_failed + 1))
  count[failed]=$((${count[failed]:-0} + 1)); failed=$((failed + 1))
  if [[ $log_names == true ]]; then echo "$owner: failed ($1)"; else echo "an owner: failed ($1)"; fi
}

# The inventory: each repository of the installations, not archived.
for owner in "${owners[@]}"; do
  [[ $owner =~ ^[A-Za-z0-9-]+$ ]] || die "bad owner: $owner"
  if ! token=$(app_token token --owner "$owner" metadata=read); then
    owner_failed "cannot make the token to list its repositories. Is the App installed there, with only selected repositories, and not suspended?"
    continue
  fi
  mask "$token"
  [[ -n $bot_id ]] || bot_id=$(GH_TOKEN=$token gh api "users/$slug%5Bbot%5D" --jq .id) || bot_id=
  list=$(GH_TOKEN=$token gh api --paginate /installation/repositories \
    --jq '.repositories[] | select(.archived | not) | .full_name') || { revoke "$token"; owner_failed "cannot list its repositories"; continue; }
  revoke "$token"
  grep -iE "^$owner/[A-Za-z0-9_.-]+$" <<<"$list" >>"$work/inventory" || true
done
((owners_failed < ${#owners[@]})) || die "the App could read no owner"
[[ $bot_id =~ ^[0-9]+$ ]] || die "cannot read the user ID of $bot_login"
export BOT_LOGIN=$bot_login BOT_USER_ID=$bot_id
touch "$work/inventory"
sort -u -o "$work/inventory" "$work/inventory"
grep -vxF "$source" "$work/inventory" >"$work/repos" || true
if [[ -n $only ]]; then
  grep -xiF "$only" "$work/repos" >"$work/only" || true
  [[ $(wc -l <"$work/only") -eq 1 ]] || die "--only must name exactly one repository of the installations"
  mv "$work/only" "$work/repos"
fi

if [[ $dry_run == true ]]; then
  access=(contents=read pull_requests=read)
else
  access=(contents=write pull_requests=write)
fi
note() {
  if [[ $log_names == true ]]; then echo "$1: $2"; else echo "consumer $3: $2"; fi
}

while IFS= read -r repo; do
  [[ -n $repo ]] || continue
  owner=${repo%%/*} name=${repo#*/}
  if ! token=$(app_token token --owner "$owner" --repo "$name" contents=read); then
    count[failed]=$((${count[failed]:-0} + 1)); failed=$((failed + 1))
    note "$repo" "failed (read token)" "?"
    continue
  fi
  mask "$token"
  # The lock is data of the consumer. It goes to node as a file, never as an
  # argument: an argument that starts with "-" is an option of node (such as
  # --eval), and a long one fails with E2BIG.
  lock=$work/lock.json
  if ! GH_TOKEN=$token gh api "repos/$repo/contents/skills-lock.json" -H "Accept: application/vnd.github.raw" >"$lock" 2>"$work/lock.err"; then
    revoke "$token"
    if grep -q "HTTP 404" "$work/lock.err" && [[ -z $only ]]; then continue; fi
    count[failed]=$((${count[failed]:-0} + 1)); failed=$((failed + 1))
    note "$repo" "failed (cannot read skills-lock.json)" "?"
    continue
  fi
  # The reason is no text of the consumer (see lock-status.mjs).
  read -r state reason < <(node "$here/scripts/lock-status.mjs" --source "$source" "$lock") || state=
  rm -f "$lock"
  case $state in
    consumer) ;;
    none)
      revoke "$token"
      # A valid lock with no skill from SOURCE: no consumer. With --only, the
      # named repository must be one.
      if [[ -z $only ]]; then continue; fi
      count[failed]=$((${count[failed]:-0} + 1)); failed=$((failed + 1))
      note "$repo" "failed (skills-lock.json has no skill from the source)" "?"
      continue ;;
    invalid)
      # The App is installed, but the lock is not a skills lock: a person
      # must fix it. The run reports it and goes on.
      revoke "$token"
      count[needs-setup]=$((${count[needs-setup]:-0} + 1))
      note "$repo" "needs-setup (skills-lock.json is not a valid lock)" "?"
      continue ;;
    needs-setup)
      # A consumer with an entry that the bot does not update.
      revoke "$token"
      consumers=$((consumers + 1))
      count[needs-setup]=$((${count[needs-setup]:-0} + 1))
      [[ $log_names == true ]] || reason="skills-lock.json needs a fix"
      note "$repo" "needs-setup ($reason)" "$consumers"
      continue ;;
    *)
      revoke "$token"
      count[failed]=$((${count[failed]:-0} + 1)); failed=$((failed + 1))
      note "$repo" "failed (cannot check skills-lock.json)" "?"
      continue ;;
  esac
  consumers=$((consumers + 1))
  log=$work/log-$consumers
  : >"$log"
  outcome=failed
  clone=$work/clone-$consumers
  # The clone and its checkout get only the token that can read. The token
  # that can write comes after them.
  b64=$(printf 'x-access-token:%s' "$token" | base64 | tr -d '\n')
  mask "$b64"
  cloned=false
  if git_with_token "$b64" clone -q --no-tags --no-recurse-submodules "https://github.com/$repo.git" "$clone" >>"$log" 2>&1; then cloned=true; fi
  revoke "$token"
  token=
  if [[ $cloned == true ]]; then
    token=$(app_token token --owner "$owner" --repo "$name" "${access[@]}" 2>>"$log") || token=
    [[ -n $token ]] || echo "update-consumers: cannot make the token for the update" >>"$log"
  fi
  if [[ -n $token ]]; then
    mask "$token"
    # publish-update.sh gives this form to git.
    mask "$(printf 'x-access-token:%s' "$token" | base64 | tr -d '\n')"
    if (cd "$clone" && GH_TOKEN=$token bash "$here/scripts/publish-update.sh" --repo "$repo" --source "$source" \
      --source-dir "$source_dir" --build "$build" --release "$release" --require-review --outcome "$work/outcome" "${publish_args[@]}") >>"$log" 2>&1; then
      outcome=$(cat "$work/outcome")
      [[ $outcome =~ ^(opened|updated|current|closed|none|held|declined|manual|needs-setup)$ ]] || outcome=failed
    fi
    revoke "$token"
  fi
  rm -rf "$clone" "$work/outcome"
  count[$outcome]=$((${count[$outcome]:-0} + 1))
  [[ $outcome == failed ]] && failed=$((failed + 1))
  note "$repo" "$outcome" "$consumers"
  if [[ $log_names == true ]]; then quote_log "$log"; fi
done <"$work/repos"

{
  echo "### Update consumers$([[ $dry_run == true ]] && echo " (dry run)")"
  echo
  echo "Source: release \`$release\`, commit \`${commit:0:12}\`. Consumers: $consumers."
  echo
  echo "| Outcome | Count |"
  echo "| --- | --- |"
  for key in opened updated current closed none held declined manual needs-setup failed; do
    echo "| $key | ${count[$key]:-0} |"
  done
} | tee -a "$summary"
if [[ -n $only ]] && ((consumers != 1)); then
  failed=$((failed + 1))
  echo "update-consumers: --only must name a consumer, a repository with a skill from $source in skills-lock.json" >&2
fi
if ((failed)); then
  [[ $log_names == true ]] || echo "update-consumers: $failed consumer(s) failed. Run again with --log-names in a private place to see why." >&2
  [[ -n $only ]] && exit 1
  # The consumers of an owner that the App could not read had no try. With 1,
  # the workflow writes no marker. The next poll then tries again, unless an
  # earlier run wrote the marker of this release: then the weekly run does.
  ((owners_failed == 0)) || exit 1
  exit 3
fi
