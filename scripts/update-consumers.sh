#!/usr/bin/env bash
# The publish job of the skills bot: run publish-update.sh in each consumer.
# A consumer is a repository where the App is installed, on one of the
# owners, and whose skills-lock.json has a skill from SOURCE. One failing
# repository does not stop the others.
#
# The script makes each token itself with app-token.mjs:
# - one token for each owner with metadata=read only, to list the
#   repositories of the installation. That list is the inventory: an owner
#   adds a consumer when it selects the repository for the App.
# - for each repository, a token for that one repository with contents=read,
#   to read skills-lock.json. A dry run keeps it (with pull_requests=read
#   too) for the clone and the dry run.
# - for a real run and a consumer, a token for that one repository with
#   contents, pull_requests and workflows write.
# It revokes each token after use.
#
# The log and the job summary of a public repository are public. So the
# script prints only counts and the outcome of each consumer by number, not
# the names of the repositories or their files. The output of each consumer
# goes to the log only with --log-names: use it in a private repository or on
# a computer.
#
# Usage: bash update-consumers.sh --owner OWNER... --source OWNER/REPO
#          --source-dir DIR --build DIR [--only OWNER/NAME] [--dry-run]
#          [--log-names] [--branch NAME]
# --source-dir is the checkout of SOURCE that the build used, a full clone
#   with tags: the pin bump reads the latest release from it. The script
#   stops when the build is of another commit.
# --only must name exactly one consumer.
# Environment: SKILLS_BOT_CLIENT_ID and SKILLS_BOT_PRIVATE_KEY (see
# app-token.mjs).
set -euo pipefail
((BASH_VERSINFO[0] >= 4)) || { echo "update-consumers: needs bash 4 or later" >&2; exit 2; }
here=$(cd "$(dirname "$0")/.." && pwd)
owners=() only='' source='' source_dir='' build=''
dry_run=false log_names=false
publish_args=()
while (($#)); do
  case $1 in
    --owner) owners+=("$2"); shift 2 ;;
    --source) source=$2; shift 2 ;;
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
((${#owners[@]})) && [[ $source =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ && -d $source_dir && -f $build/build.json ]] ||
  { echo "update-consumers: give --owner, --source OWNER/REPO, --source-dir DIR and --build DIR" >&2; exit 2; }
[[ -z $only || $only =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die "--only needs OWNER/NAME"
: "${SKILLS_BOT_CLIENT_ID:?update-consumers: set SKILLS_BOT_CLIENT_ID}"
: "${SKILLS_BOT_PRIVATE_KEY:?update-consumers: set SKILLS_BOT_PRIVATE_KEY}"
# Only app-token.mjs gets the key.
app_key=$SKILLS_BOT_PRIVATE_KEY
unset SKILLS_BOT_PRIVATE_KEY
app_token() { SKILLS_BOT_PRIVATE_KEY=$app_key node "$here/scripts/app-token.mjs" "$@"; }
revoke() { GH_TOKEN=$1 node "$here/scripts/app-token.mjs" revoke >/dev/null 2>&1 || echo "update-consumers: a token revoke failed" >&2; }
mask() { [[ ${GITHUB_ACTIONS:-} == true ]] && echo "::add-mask::$1"; return 0; }

source_dir=$(cd "$source_dir" && pwd)
build=$(cd "$build" && pwd)
commit=$(git -C "$source_dir" rev-parse HEAD) || die "cannot read the commit of the source checkout"
# shellcheck disable=SC2016 # JavaScript, not shell.
built=$(node -e 'const b = require(process.argv[1]); console.log(`${b.source} ${b.commit}`)' "$build/build.json") ||
  die "cannot read build.json"
[[ $built == "$source $commit" ]] || die "the build is not of $source at the commit of the source checkout"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
summary=${GITHUB_STEP_SUMMARY:-/dev/null}

slug=$(app_token app) || die "cannot read the App"
bot_login="${slug}[bot]"
bot_id=

# The inventory: each repository of the installations, not archived.
for owner in "${owners[@]}"; do
  [[ $owner =~ ^[A-Za-z0-9-]+$ ]] || die "bad owner: $owner"
  token=$(app_token token --owner "$owner" metadata=read) || die "cannot make the token to list the repositories of an owner"
  mask "$token"
  [[ -n $bot_id ]] || bot_id=$(GH_TOKEN=$token gh api "users/$slug%5Bbot%5D" --jq .id) || bot_id=
  list=$(GH_TOKEN=$token gh api --paginate /installation/repositories \
    --jq '.repositories[] | select(.archived | not) | .full_name') || { revoke "$token"; die "cannot list the repositories of an owner"; }
  revoke "$token"
  grep -iE "^$owner/[A-Za-z0-9_.-]+$" <<<"$list" >>"$work/inventory" || true
done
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

declare -A count=()
consumers=0 failed=0
if [[ $dry_run == true ]]; then
  access=(contents=read pull_requests=read)
else
  access=(contents=write pull_requests=write workflows=write)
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
  if ! lock=$(GH_TOKEN=$token gh api "repos/$repo/contents/skills-lock.json" -H "Accept: application/vnd.github.raw" 2>&1); then
    revoke "$token"
    [[ $lock == *"HTTP 404"* ]] && continue
    count[failed]=$((${count[failed]:-0} + 1)); failed=$((failed + 1))
    note "$repo" "failed (cannot read skills-lock.json)" "?"
    continue
  fi
  if ! node -e '
    const lock = JSON.parse(process.argv[1]);
    process.exit(Object.values(lock.skills ?? {}).some((e) => e?.source === process.argv[2]) ? 0 : 1);
  ' "$lock" "$source" 2>/dev/null; then
    revoke "$token"
    continue
  fi
  consumers=$((consumers + 1))
  revoke "$token"
  token=$(app_token token --owner "$owner" --repo "$name" "${access[@]}") || token=
  log=$work/log-$consumers
  outcome=failed
  if [[ -n $token ]]; then
    mask "$token"
    b64=$(printf 'x-access-token:%s' "$token" | base64 | tr -d '\n')
    mask "$b64"
    clone=$work/clone-$consumers
    if GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.https://github.com/.extraheader \
      GIT_CONFIG_VALUE_0="AUTHORIZATION: basic $b64" GIT_TERMINAL_PROMPT=0 \
      git clone -q --no-tags "https://github.com/$repo.git" "$clone" >"$log" 2>&1 &&
      (cd "$clone" && GH_TOKEN=$token bash "$here/scripts/publish-update.sh" --repo "$repo" --source "$source" \
        --source-dir "$source_dir" --build "$build" --bump-pin --outcome "$work/outcome" "${publish_args[@]}") >>"$log" 2>&1; then
      outcome=$(cat "$work/outcome")
      [[ $outcome =~ ^(opened|updated|current|closed|none|held|declined)$ ]] || outcome=failed
    fi
    rm -rf "$clone" "$work/outcome"
    revoke "$token"
  fi
  count[$outcome]=$((${count[$outcome]:-0} + 1))
  [[ $outcome == failed ]] && failed=$((failed + 1))
  note "$repo" "$outcome" "$consumers"
  if [[ $log_names == true ]]; then sed 's/^/  /' "$log"; fi
done <"$work/repos"

{
  echo "### Update consumers$([[ $dry_run == true ]] && echo " (dry run)")"
  echo
  echo "Source commit: \`${commit:0:12}\`. Consumers: $consumers."
  echo
  echo "| Outcome | Count |"
  echo "| --- | --- |"
  for key in opened updated current closed none held declined failed; do
    echo "| $key | ${count[$key]:-0} |"
  done
} | tee -a "$summary"
if ((failed)); then
  [[ $log_names == true ]] || echo "update-consumers: $failed consumer(s) failed. Run again with --log-names in a private place to see why." >&2
  exit 1
fi
