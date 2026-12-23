#!/usr/bin/env bash
# Name the next patch release after a modern-web-guidance bump, and print the
# commands that make it. "Release after a bump" runs this script. It pushes
# no tag: an organisation admin runs the printed commands by hand. With
# OPEN_ISSUE=true, it also opens an issue "Make the release vX.Y.Z" with the
# commands, so that the tag is not forgotten. When an open issue has that
# title (a second bump before the tag), it puts the new commands, for the new
# commit, in the body of that issue.
#
# A person copies the commands into a shell, so each value in them must be
# safe there. The releases come from upstream/sources.json on main, which a
# pull request can change, so the script refuses each value that is not
# vX.Y.Z, and puts the free text in single quotes.
#
# Usage: bash release-commands.sh BEFORE
# Run it in a full clone, with tags, at the pushed commit. BEFORE is the
# commit before the push. Environment: GITHUB_REPOSITORY (OWNER/NAME),
# GITHUB_STEP_SUMMARY (a file for the job summary, optional), OPEN_ISSUE and
# GH_TOKEN (a token that can write issues, for OPEN_ISSUE=true).
# Exit status: 0 when done or when there is nothing to release, 1 on an
# error.
set -euo pipefail
before=${1:-}
repo=${GITHUB_REPOSITORY:-}
summary=${GITHUB_STEP_SUMMARY:-/dev/null}
semver='^v[0-9]+\.[0-9]+\.[0-9]+$'
[[ $repo =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || { echo "::error::GITHUB_REPOSITORY is not OWNER/NAME."; exit 1; }

work_body=$(mktemp)
trap 'rm -f "$work_body"' EXIT
release() { git show "$1:upstream/sources.json" | jq -r '."modern-web-guidance".release // empty'; }
if ! git cat-file -e "$before^{commit}" 2>/dev/null; then
  echo "No earlier commit to compare with."
  exit 0
fi
old=$(release "$before")
new=$(release HEAD)
if [[ $old == "$new" ]]; then
  echo "The modern-web-guidance release did not change."
  exit 0
fi
# The commit that adds the field is not a bump.
if [[ -z $old ]]; then
  echo "upstream/sources.json had no modern-web-guidance release before."
  exit 0
fi
if ! [[ $old =~ $semver && $new =~ $semver ]]; then
  echo "::error::The modern-web-guidance release in upstream/sources.json is not vX.Y.Z."
  exit 1
fi
# A pre-release tag on HEAD, such as v1.3.0-rc.1, is not a release.
while IFS= read -r name; do
  if [[ $name =~ $semver ]]; then
    echo "HEAD already has the release tag $name."
    exit 0
  fi
done < <(git tag --points-at HEAD)
# The highest vX.Y.Z tag. A pre-release tag such as v1.3.0-rc.1 does not count.
latest=
while IFS= read -r name; do
  if [[ $name =~ $semver ]]; then latest=$name; break; fi
done < <(git tag -l 'v*' --sort=-v:refname)
if ! [[ $latest =~ ^v([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
  echo "::error::No vX.Y.Z tag."
  exit 1
fi
tag="v${BASH_REMATCH[1]}.${BASH_REMATCH[2]}.$((BASH_REMATCH[3] + 1))"
sha=$(git rev-parse HEAD)
[[ $sha =~ ^[0-9a-f]{40}$ ]] || { echo "::error::Cannot read HEAD."; exit 1; }
# Each value here matches a strict pattern above.
tag_cmd="git fetch origin && git tag -a $tag -m $tag -m 'modern-web-guidance $old to $new.' $sha && git push origin refs/tags/$tag"
release_cmd="gh workflow run release.yml --repo $repo --ref main -f tag=$tag"
echo "::notice title=Make the release $tag by hand::An organisation admin runs: $tag_cmd"
{
  echo "### Make the release $tag"
  echo
  echo "modern-web-guidance moved from $old to $new. An organisation admin runs this in a clone of $repo:"
  echo
  echo '```sh'
  echo "$tag_cmd"
  echo '```'
  echo
  echo "The tag push starts \"Release\". If \"Release\" does not start, run:"
  echo
  echo '```sh'
  echo "$release_cmd"
  echo '```'
  echo
  echo "The skills bot in the private bot repository looks for a new release tag every six hours and then opens the update pull requests in the consumers. It takes a release only once it is 3 days old. Until then, each run takes the newest release that is old enough, so the one before this, also a run of its \"Update consumers\" workflow by hand."
} >"$work_body"
cat "$work_body" >>"$summary"
echo "Next release: $tag. The job summary has the commands."
echo "$tag_cmd"
if [[ ${OPEN_ISSUE:-false} == true ]]; then
  title="Make the release $tag"
  open=$(gh issue list --repo "$repo" --state open --search "\"$title\" in:title" --json number,title --jq "[.[] | select(.title == \"$title\") | .number] | first // empty") ||
    { echo "::error::Cannot list the issues."; exit 1; }
  [[ -z $open || $open =~ ^[0-9]+$ ]] || { echo "::error::Cannot read the issues."; exit 1; }
  printf '\n%s\n' "Close this issue when the release is there." >>"$work_body"
  if [[ -n $open ]]; then
    # A second bump before the tag: the release must name the new commit,
    # so the open issue gets the new commands.
    gh issue edit "$open" --repo "$repo" --body-file "$work_body" >/dev/null ||
      { echo "::error::Cannot update the issue \"$title\"."; exit 1; }
    echo "Updated the open issue \"$title\" (#$open) with the commands for $sha."
  else
    gh issue create --repo "$repo" --title "$title" --body-file "$work_body" >/dev/null ||
      { echo "::error::Cannot open the issue \"$title\"."; exit 1; }
    echo "Opened the issue \"$title\"."
  fi
fi
