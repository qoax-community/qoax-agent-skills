#!/usr/bin/env bash
# Pick the release of SOURCE that consumer update pull requests take their
# skills from, and resolve it to one commit. Consumers never get the head of
# main.
#
# The release is the newest tag vX.Y.Z of SOURCE that is at least
# --min-age-days old (default 3) and whose commit is on main:
# - A tag whose GitHub release is a pre-release does not count.
# - Its age counts from the later of two times: published_at of its GitHub
#   release (not a draft), and the tagger date of an annotated tag. GitHub
#   sets published_at; the tagger sets the tagger date, so the later one is
#   the stricter. A tag with neither (a lightweight tag with no release) has
#   no time that the script can check, and does not count. The repository
#   activity API has no time for a tag push.
# - Its commit must be main or an ancestor of main (the compare API): a tag
#   on another branch does not count.
# A newer tag that is too young or not on main is skipped, and an older one
# can be the release. 3 days is the cooldown for releases of this
# organisation; packages from outside keep the org rule of 14 days.
#
# --check TAG COMMIT checks one release again, for the job that publishes:
# the tag must still name COMMIT, be on main and be old enough.
#
# Usage: bash resolve-release.sh --source OWNER/REPO [--min-age-days N]
#          [--check TAG COMMIT] [--now EPOCH]
# Output (stdout): tag=vX.Y.Z, commit=SHA, released=ISO time (the time the
# age counts from), main=SHA. Notes about skipped tags go to stderr.
# Environment: GH_TOKEN for gh. --now is for tests.
# Exit status: 0 with a release, 1 when there is none or on an error, 2 on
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
[[ $source =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ && $min_age =~ ^[0-9]+$ ]] ||
  { echo "resolve-release: give --source OWNER/REPO and --min-age-days N" >&2; exit 2; }
[[ -z $check_tag || ($check_tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ && $check_commit =~ ^[0-9a-f]{40}$) ]] ||
  { echo "resolve-release: --check needs a tag vX.Y.Z and a commit SHA" >&2; exit 2; }
[[ -z $now || $now =~ ^[0-9]+$ ]] || { echo "resolve-release: --now needs seconds since 1970" >&2; exit 2; }
[[ -n $now ]] || now=$(date -u +%s)
die() { echo "resolve-release: $*" >&2; exit 1; }
skip() { echo "resolve-release: skip $1: $2" >&2; }
# A time of the API as seconds since 1970 (jq needs Z and no fraction).
epoch() { jq -rn --arg t "$1" '$t | sub("\\.[0-9]+"; "") | fromdateiso8601'; }

main=$(gh api "repos/$source/git/ref/heads/main" --jq .object.sha) || die "cannot read main of $source"
[[ $main =~ ^[0-9a-f]{40}$ ]] || die "cannot read main of $source"

# Each published release (not a draft): "tag<TAB>published_at<TAB>prerelease".
releases=$(gh api --paginate "repos/$source/releases?per_page=100" \
  --jq '.[] | select((.draft | not) and .published_at != null) | [.tag_name, .published_at, (.prerelease | tostring)] | @tsv') ||
  die "cannot list the releases of $source"

# Each tag vX.Y.Z, newest version first: "tag<TAB>type<TAB>sha".
if [[ -n $check_tag ]]; then
  tags=$(gh api "repos/$source/git/ref/tags/$check_tag" --jq '[(.ref | sub("^refs/tags/"; "")), .object.type, .object.sha] | @tsv') ||
    die "cannot read the tag $check_tag"
else
  tags=$(gh api --paginate "repos/$source/git/matching-refs/tags/v" --jq '.[] | [(.ref | sub("^refs/tags/"; "")), .object.type, .object.sha] | @tsv') ||
    die "cannot list the tags of $source"
fi
tags=$(awk -F '\t' '$1 ~ /^v[0-9]+\.[0-9]+\.[0-9]+$/' <<<"$tags" | sort -t $'\t' -k1,1 -V -r)

while IFS=$'\t' read -r tag type sha; do
  [[ -n $tag ]] || continue
  # An annotated tag names a tag object: its commit, and the tagger date.
  tagged=''
  for _ in 1 2 3; do
    [[ $type == tag ]] || break
    read -r type sha date < <(gh api "repos/$source/git/tags/$sha" --jq '[.object.type, .object.sha, (.tagger.date // "")] | @tsv') ||
      die "cannot read the tag object of $tag"
    [[ -n $tagged ]] || tagged=$date
  done
  if [[ $type != commit || ! $sha =~ ^[0-9a-f]{40}$ ]]; then skip "$tag" "it does not name a commit"; continue; fi
  if [[ -n $check_tag && $sha != "$check_commit" ]]; then die "the tag $tag names $sha now, not $check_commit"; fi
  read -r published prerelease < <(awk -F '\t' -v t="$tag" '$1 == t { print $2, $3; exit }' <<<"$releases") || true
  # A person marked the release of this tag as not ready.
  if [[ $prerelease == true ]]; then skip "$tag" "its GitHub release is a pre-release"; continue; fi
  time=0 released=''
  for value in "$published" "$tagged"; do
    [[ -n $value ]] || continue
    seconds=$(epoch "$value") || die "bad time $value of $tag"
    if ((seconds > time)); then time=$seconds released=$value; fi
  done
  if ((time == 0)); then skip "$tag" "no GitHub release and no tagger date, so its age is unknown"; continue; fi
  age=$((now - time))
  if ((age < min_age * 86400)); then
    skip "$tag" "released $released, less than $min_age days ago"
    continue
  fi
  status=$(gh api "repos/$source/compare/$sha...$main" --jq .status) || die "cannot compare $tag with main"
  if [[ $status != ahead && $status != identical ]]; then skip "$tag" "its commit is not on main ($status)"; continue; fi
  printf 'tag=%s\ncommit=%s\nreleased=%s\nmain=%s\n' "$tag" "$sha" "$released" "$main"
  exit 0
done <<<"$tags"
if [[ -n $check_tag ]]; then die "the release $check_tag is no longer at least $min_age days old on main"; fi
die "$source has no release vX.Y.Z on main that is at least $min_age days old"
