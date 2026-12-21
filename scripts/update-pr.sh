#!/usr/bin/env bash
# Update the skills of one repository and open or refresh one pull request,
# in one job. The action runs it with `update: "true"` and GITHUB_TOKEN, and
# a person can run it for a test. Run it in a clone of the repository, on its
# default branch. The skills bot does not use it: in the bot repository
# the two halves run in two jobs, and only the second has the App key.
#
# 1. The source checkout: --source-dir, or a new clone of SOURCE at the
#    release that resolve-release.sh picks: the newest tag vX.Y.Z on main
#    that is at least 3 days old, never the head of main. The clone has file
#    content only for the checkout.
# 2. build-skills.sh runs the skills CLI on that checkout, in a subshell
#    with no token in its environment.
# 3. publish-update.sh applies the result, checks it, and opens or refreshes
#    the pull request.
# In this mode the skills CLI still runs in the same job as the token. A
# process of the job can read the token, so give a token that can write only
# to this one repository.
#
# Usage: bash update-pr.sh --repo OWNER/NAME [--source OWNER/REPO]
#          [--source-dir DIR [--release vX.Y.Z]] [--branch NAME] [--dry-run]
# --source-dir is for tests: a checkout of SOURCE, used as it is.
# Environment: see publish-update.sh.
set -euo pipefail
((BASH_VERSINFO[0] >= 4)) || { echo "update-pr: needs bash 4 or later" >&2; exit 2; }
here=$(cd "$(dirname "$0")/.." && pwd)
repo='' source_dir='' release=''
source=qoax-community/qoax-agent-skills
publish_args=()
while (($#)); do
  case $1 in
    --repo) repo=$2; shift 2 ;;
    --source) source=$2; shift 2 ;;
    --source-dir) source_dir=$2; shift 2 ;;
    --release) release=$2; shift 2 ;;
    --branch) publish_args+=(--branch "$2"); shift 2 ;;
    --dry-run) publish_args+=("$1"); shift ;;
    *) echo "update-pr: unknown argument: $1" >&2; exit 2 ;;
  esac
done
[[ $repo =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || { echo "update-pr: give --repo OWNER/NAME" >&2; exit 2; }
[[ $source =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || { echo "update-pr: give --source OWNER/REPO" >&2; exit 2; }

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if [[ -z $source_dir ]]; then
  [[ -z $release ]] || { echo "update-pr: --release needs --source-dir" >&2; exit 2; }
  picked=$(bash "$here/scripts/resolve-release.sh" --source "$source") || { echo "update-pr: no release of $source to update to" >&2; exit 1; }
  release=$(sed -n 's/^tag=//p' <<<"$picked")
  commit=$(sed -n 's/^commit=//p' <<<"$picked")
  source_dir=$work/source
  GIT_TERMINAL_PROMPT=0 git clone -q --filter=blob:none --no-checkout "https://github.com/$source.git" "$source_dir" ||
    { echo "update-pr: cannot clone $source" >&2; exit 1; }
  git -C "$source_dir" checkout -q --detach "$commit" || { echo "update-pr: cannot check out $release of $source" >&2; exit 1; }
  echo "Source: $source $release ($commit)." >&2
fi
[[ -z $release ]] || publish_args+=(--release "$release")
(
  unset GH_TOKEN GITHUB_TOKEN
  bash "$here/scripts/build-skills.sh" --source "$source" --source-dir "$source_dir" --out "$work/build" >&2
)
bash "$here/scripts/publish-update.sh" --repo "$repo" --source "$source" --source-dir "$source_dir" \
  --build "$work/build" --same-job "${publish_args[@]}"
