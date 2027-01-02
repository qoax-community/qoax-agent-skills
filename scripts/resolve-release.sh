#!/usr/bin/env bash
# Pick the release of SOURCE that consumer update pull requests take their
# skills from, and resolve it to one commit. Consumers never get the head of
# main. The skills bot, the update mode of the action and the "Skills are
# current" check of the action all use this script, so they agree on the
# release.
#
# The release is the newest tag vX.Y.Z of SOURCE that has a GitHub release,
# is at least --min-age-days old (default 3) and whose commit is on main:
# - A tag with no GitHub release (or only a draft) does not count. Its tagger
#   date is set by the tagger, so it cannot give the age.
# - A tag whose GitHub release is a pre-release does not count.
# - The tag must still name the commit that its GitHub release was made for:
#   - When target_commitish of the release is a commit SHA, it must be the
#     commit of the tag.
#   - GitHub sets created_at of a release to the date of its tag when the
#     release is made: the tagger date of an annotated tag, or the committer
#     date of the commit of a lightweight tag. That date must still be the
#     date of the tag. A tag that moved to another tag object or commit after
#     the release has another date.
# - Its age counts from the latest of: published_at of the release, the
#   tagger date and the committer date of its commit. A tag that moved to a
#   new commit with honest dates then waits again, also if GitHub gave the
#   release the date of the new tag.
# - Each of these times must be a valid ISO time. A time that is not stops the
#   script, so that no other date stands in for it. An annotated tag with no
#   tagger date does not count. Fractions of a second count.
# - Its commit must be main or an ancestor of main (the compare API): a tag
#   on another branch, also one with no common history (HTTP 404), does not
#   count.
# A newer tag that fails a rule is skipped, and an older one can be the
# release. 3 days is the cooldown for releases of this organisation; packages
# from outside keep the org rule of 14 days.
# What the API cannot prove: an admin (only admins push release tags) moves
# a tag to a commit on main with backdated dates. If GitHub keeps created_at,
# dates equal to it pass; if GitHub dates the release again from the moved
# tag, any date at least --min-age-days old passes, at once. Only a release
# whose target_commitish is a commit SHA still refuses the move. Two settings
# of the repository stop the move before that: immutable releases and the
# ruleset "Release tags never move". This script examines neither. Do not
# move or delete a release tag.
#
# --check TAG COMMIT checks one release again, for the job that publishes:
# the tag must still name COMMIT and pass each rule above, and it must still
# be the release that this script picks. So a new attempt of an old run
# cannot take consumers back to an older release. Each refusal names its
# reason.
#
# Usage: bash resolve-release.sh --source OWNER/REPO [--min-age-days N]
#          [--check TAG COMMIT] [--now EPOCH]
# Output (stdout): tag=vX.Y.Z, commit=SHA, released=ISO time (the time the
# age counts from), main=SHA. Notes about skipped tags go to stderr.
# Environment: GH_TOKEN for gh. --now is for tests.
# --now takes a fraction of a second too.
# Exit status: 0 with a release, 3 when no tag passes the rules (not with
# --check), 4 when --check finds a newer release that passes (the attempt is
# stale: start a new run), 1 on another refusal of --check or an error, 2 on
# bad usage.
set -euo pipefail
((BASH_VERSINFO[0] >= 4)) || { echo "resolve-release: needs bash 4 or later" >&2; exit 2; }
source='' min_age=3 check_tag='' check_commit='' now=''
while (($#)); do
  case $1 in
    --source) source=$2; shift 2 ;;
    --min-age-days) min_age=$2; shift 2 ;;
    --check) check_tag=$2; check_commit=$3; shift 3 ;;
    --now) now=$2; shift 2 ;;
    *) echo "resolve-release: unknown argument: $1" >&2; exit 2 ;;
  esac
done
[[ $source =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ && $min_age =~ ^[0-9]{1,4}$ ]] ||
  { echo "resolve-release: give --source OWNER/REPO and --min-age-days N" >&2; exit 2; }
[[ -z $check_tag || ($check_tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ && $check_commit =~ ^[0-9a-f]{40}$) ]] ||
  { echo "resolve-release: --check needs a tag vX.Y.Z and a commit SHA" >&2; exit 2; }
[[ -z $now || $now =~ ^[0-9]{1,10}(\.[0-9]{1,9})?$ ]] || { echo "resolve-release: --now needs seconds since 1970" >&2; exit 2; }
[[ -n $now ]] || now=$(date -u +%s)
die() { echo "resolve-release: $*" >&2; exit 1; }
# With --check, a rule that the named tag fails is a refusal, with the reason.
skip() {
  [[ $1 != "$check_tag" ]] || die "refuse $1: $2"
  echo "resolve-release: skip $1: $2" >&2
}
# nanos SECONDS[.FRACTION]: the same time in nanoseconds, which fits in an
# integer of bash until the year 2262.
nanos() {
  local fraction=
  [[ $1 != *.* ]] || fraction=${1#*.}
  fraction=${fraction}000000000
  echo "$((10#${1%%.*} * 1000000000 + 10#${fraction:0:9}))"
}
# epoch TIME: a time of the API (Z or an offset, with or without a fraction)
# in nanoseconds since 1970. Fails on each other text, also on a day that no
# calendar has: strptime alone would take 30 February as 2 March.
epoch() {
  local re='^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2})(\.[0-9]{1,9})?(Z|([+-])([0-9]{2}):([0-9]{2}))$'
  local seconds offset=0
  [[ $1 =~ $re ]] || return 1
  local base=${BASH_REMATCH[1]} fraction=${BASH_REMATCH[2]} sign=${BASH_REMATCH[4]} hours=${BASH_REMATCH[5]} minutes=${BASH_REMATCH[6]}
  seconds=$(jq -rn --arg t "${base}Z" '$t | fromdateiso8601 as $s | if ($s | todateiso8601) == $t and $s > 0 then $s else error("no such time") end' 2>/dev/null) || return 1
  [[ $seconds =~ ^[0-9]{1,10}$ ]] || return 1
  if [[ -n $sign ]]; then
    ((10#$hours <= 23 && 10#$minutes <= 59)) || return 1
    offset=$((10#$hours * 3600 + 10#$minutes * 60))
    [[ $sign == - ]] || offset=-$offset
  fi
  nanos "$((seconds + offset))$fraction"
}
now=$(nanos "$now")

main=$(gh api "repos/$source/git/ref/heads/main" --jq .object.sha) || die "cannot read main of $source"
[[ $main =~ ^[0-9a-f]{40}$ ]] || die "cannot read main of $source"

# Each published release (not a draft):
# "tag<TAB>published_at<TAB>prerelease<TAB>created_at<TAB>target_commitish".
releases=$(gh api --paginate "repos/$source/releases?per_page=100" \
  --jq '.[] | select((.draft | not) and .published_at != null)
    | [.tag_name, .published_at, (.prerelease | tostring), (.created_at // "-"), (.target_commitish // "-")] | @tsv') ||
  die "cannot list the releases of $source"

# Each tag vX.Y.Z, newest version first: "tag<TAB>type<TAB>sha".
tags=$(gh api --paginate "repos/$source/git/matching-refs/tags/v" --jq '.[] | [(.ref | sub("^refs/tags/"; "")), .object.type, .object.sha] | @tsv') ||
  die "cannot list the tags of $source"
tags=$(awk -F '\t' '$1 ~ /^v[0-9]+\.[0-9]+\.[0-9]+$/' <<<"$tags" | sort -t $'\t' -k1,1 -V -r)
if [[ -n $check_tag && $'\n'$(cut -f1 <<<"$tags")$'\n' != *$'\n'"$check_tag"$'\n'* ]]; then die "refuse $check_tag: there is no such tag"; fi

errors=$(mktemp)
trap 'rm -f "$errors"' EXIT

while IFS=$'\t' read -r tag type sha; do
  [[ -n $tag ]] || continue
  # An annotated tag names a tag object: its commit, and the tagger date of
  # the outer tag object.
  tagged='' annotated=false
  for _ in 1 2 3; do
    [[ $type == tag ]] || break
    IFS=$'\t' read -r type sha date < <(gh api "repos/$source/git/tags/$sha" --jq '[.object.type, .object.sha, (.tagger.date // "")] | @tsv') ||
      die "cannot read the tag object of $tag"
    [[ $annotated == true ]] || tagged=$date
    annotated=true
  done
  if [[ $type != commit || ! $sha =~ ^[0-9a-f]{40}$ ]]; then skip "$tag" "it does not name a commit"; continue; fi
  if [[ $annotated == true && -z $tagged ]]; then skip "$tag" "its tag object has no tagger date"; continue; fi
  if [[ $tag == "$check_tag" && $sha != "$check_commit" ]]; then die "refuse $tag: the tag names $sha now, not $check_commit"; fi
  published='' prerelease='' created='' target=''
  IFS=$'\t' read -r published prerelease created target < <(awk -F '\t' -v t="$tag" '$1 == t { print $2 "\t" $3 "\t" $4 "\t" $5; exit }' <<<"$releases") || true
  if [[ -z $published ]]; then skip "$tag" "it has no GitHub release, so its age is unknown"; continue; fi
  # A person marked the release of this tag as not ready.
  if [[ $prerelease == true ]]; then skip "$tag" "its GitHub release is a pre-release"; continue; fi
  if [[ $target =~ ^[0-9a-f]{40}$ && $target != "$sha" ]]; then
    skip "$tag" "its GitHub release was made for the commit $target, but the tag names $sha"
    continue
  fi
  committed=$(gh api "repos/$source/git/commits/$sha" --jq '.committer.date // ""') || die "cannot read the commit of $tag"
  [[ -n $committed ]] || die "the commit of $tag has no committer date"
  # The date of the tag now, as GitHub dates a release.
  dated=${tagged:-$committed}
  if [[ -z $created || $created == - ]]; then skip "$tag" "its GitHub release has no created_at"; continue; fi
  created_at=$(epoch "$created") || die "bad time '$created' (created_at) of $tag"
  dated_at=$(epoch "$dated") || die "bad time '$dated' of $tag"
  if [[ $created_at != "$dated_at" ]]; then
    skip "$tag" "it moved after its GitHub release: the release dates the tag $created, the tag now dates $dated"
    continue
  fi
  time=0 released=''
  for value in "$published" "$tagged" "$committed"; do
    [[ -n $value ]] || continue
    at=$(epoch "$value") || die "bad time '$value' of $tag"
    if ((at > time)); then time=$at released=$value; fi
  done
  if ((now - time < 10#$min_age * 86400 * 1000000000)); then
    skip "$tag" "released $released, less than $min_age days ago"
    continue
  fi
  if ! status=$(gh api "repos/$source/compare/$sha...$main" --jq .status 2>"$errors"); then
    # 404: no common ancestor, as for the tag of an orphan branch. The two
    # commits exist: the script read both.
    grep -q 'HTTP 404' "$errors" || { cat "$errors" >&2; die "cannot compare $tag with main"; }
    skip "$tag" "its commit is not on main (no common history)"
    continue
  fi
  if [[ $status != ahead && $status != identical ]]; then skip "$tag" "its commit is not on main ($status)"; continue; fi
  if [[ -n $check_tag && $tag != "$check_tag" ]]; then
    echo "resolve-release: refuse $check_tag: $tag is the release to take now. This attempt is stale; start a new run." >&2
    exit 4
  fi
  printf 'tag=%s\ncommit=%s\nreleased=%s\nmain=%s\n' "$tag" "$sha" "$released" "$main"
  exit 0
done <<<"$tags"
echo "resolve-release: $source has no release vX.Y.Z on main that is at least $min_age days old" >&2
exit 3
