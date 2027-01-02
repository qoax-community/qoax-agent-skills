#!/usr/bin/env bash
# Name the next patch release after a modern-web-guidance bump, and print the
# commands that make it. "Release after a bump" runs this script. It pushes
# no tag: an organisation admin runs the printed commands by hand. With
# OPEN_ISSUE=true, it also opens an issue "Make the release vX.Y.Z", so that
# the tag is not forgotten. The issue has no commands and names the run that
# has them: a person who may edit issues can change its body, and its author
# stays GitHub Actions. When an open issue has that title (a second
# bump before the tag), the script puts the new commit and the new run in its
# body. Only an issue that GitHub Actions opened counts.
#
# The script fails, gives no commands and opens no issue in these cases:
# - The latest release tag is not in the history of main.
# - The run is stale: main does not have HEAD, HEAD does not have the latest
#   release tag in its history, or main has another modern-web-guidance
#   release than HEAD.
# A person can use the commands long after the run. So the tag command and
# the push command first read the release tags and main of origin. They stop
# when the latest tag is not the one of this run, when main does not have the
# commit of this run, or when main has another modern-web-guidance release.
#
# A person copies the commands into a shell, so each value in them must be
# safe there. The releases come from upstream/sources.json on main, which a
# pull request can change, so the script refuses each value that is not
# vX.Y.Z, and puts the free text in single quotes.
#
# Usage: bash release-commands.sh BEFORE
# Run it in a full clone, with the tags, at the pushed commit. The script
# fetches main from origin. BEFORE is the commit before the push.
# Environment: GITHUB_REPOSITORY (OWNER/NAME), GITHUB_STEP_SUMMARY (a file for
# the job summary, optional), and for OPEN_ISSUE=true GH_TOKEN (a token that
# can write issues) and GITHUB_RUN_ID.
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
# in_history A B: true when the commit A is in the history of B. git gives
# status 1 for "not an ancestor", and prints the cause of each other failure.
in_history() {
  local status=0
  git merge-base --is-ancestor "$1" "$2" || status=$?
  ((status <= 1)) || exit "$status"
  return "$status"
}
# A person can start an old run of this job again. After a later release, the
# next version on the commit of that run would be the latest release, with
# older content. After a second bump with no release yet, the commands for
# the older commit would replace those in the open issue. The title of an
# error has no comma: the runner divides the part before the second "::" at
# each comma.
main=refs/remotes/origin/main
nothing="The job gives no commands and opens no issue."
stale() {
  echo "::error title=No release because this run is stale::This run is stale. $1 Do not make a tag for this commit, as the README section \"Releases\" tells."
  exit 1
}
# In a new run of an old run, actions/checkout sets this ref to the commit of
# the run, after its fetch of all branches. So the script reads main again.
git fetch -q --no-tags origin "+refs/heads/main:$main" || { echo "::error::Cannot read main of origin. $nothing"; exit 1; }
if ! in_history "refs/tags/$latest^{commit}" "$main"; then
  echo "::error title=No release because the latest release tag is not on main::The latest release tag $latest is not in the history of main. $nothing An organisation admin must examine that tag. Then make the release by hand with a higher version than $latest, as the README section \"Releases\" tells."
  exit 1
fi
in_history HEAD "$main" || stale "The commit $sha of this run is not in the history of main. $nothing"
in_history "refs/tags/$latest^{commit}" HEAD ||
  stale "The latest release tag $latest is not in the history of the commit $sha of this run. A tag $tag for this commit would give an older commit a higher version. $nothing"
on_main=$(release "$main")
[[ $on_main == "$new" ]] ||
  stale "main has another modern-web-guidance release than the commit $sha of this run. $nothing Use the commands of the newest run whose job summary has commands."
# Each value here matches a strict pattern above. --no-follow-tags: with the
# setting push.followTags, git also pushes each other annotated tag that the
# origin does not have. After a push that failed, the clone has the tag, and
# "git tag" stops the first command. Thus the push is also a command of its
# own. The tag of the clone can be from an earlier attempt and name another
# commit, so that command compares it first. The check of the latest tag
# reads origin, because a clone can have tags that origin does not have.
# The command reads the release as a line of the modern-web-guidance entry, so
# that it needs no jq. The entry of another skill can have another release.
# The run does the same first: with another form of the file, the command
# could never pass.
# [ ][ ]: a page can show two spaces as one, and the command must survive that.
entry="awk '/^[ ][ ]\"/ { on = /^[ ][ ]\"modern-web-guidance\":/ } on && /\"release\": \"${new//./[.]}\"/ { found = 1 } END { exit 1 - found }'"
git show HEAD:upstream/sources.json | bash -c "$entry" || { echo "::error::upstream/sources.json does not have the line \"release\": \"$new\" in the entry modern-web-guidance. $nothing"; exit 1; }
main_check="{ git fetch -q --no-tags origin +refs/heads/main:$main && git merge-base --is-ancestor $sha $main && git show $main:upstream/sources.json | $entry || { echo 'Stopped: main of origin does not have the commit $sha with modern-web-guidance $new, so this command is out of date.' >&2; false; }; }"
latest_check="{ [ \"\$(git ls-remote --tags --refs --sort=-v:refname origin | cut -f2 | grep -xE -m1 'refs/tags/v[0-9]+\.[0-9]+\.[0-9]+')\" = refs/tags/$latest ] || { echo 'Stopped: the latest release tag of origin is not $latest, so this command is out of date.' >&2; false; }; }"
commit_check="{ [ \"\$(git rev-parse -q --verify 'refs/tags/$tag^{commit}')\" = $sha ] || { echo 'Stopped: the tag $tag of this clone does not name the commit $sha.' >&2; false; }; }"
push="git push --no-follow-tags origin refs/tags/$tag"
tag_cmd="git fetch origin && $latest_check && $main_check && git tag -a $tag -m $tag -m 'modern-web-guidance $old to $new.' $sha && $push"
push_cmd="$latest_check && $main_check && $commit_check && $push"
release_cmd="gh workflow run release.yml --repo $repo --ref main -f tag=$tag"
echo "::notice title=Make the release $tag by hand::An organisation admin runs: $tag_cmd"
{
  echo "### Make the release $tag"
  echo
  echo "modern-web-guidance moved from $old to $new. An organisation admin runs this in bash or zsh, in a clone of $repo:"
  echo
  echo '```sh'
  echo "$tag_cmd"
  echo '```'
  echo
  echo "The command makes no tag when $latest is no longer the latest release tag, or when \`main\` has another modern-web-guidance release. These commands are then out of date. Do not change them."
  echo
  echo "If the push of that command fails, the clone keeps the tag $tag. Do not run the command again then, because \"git tag\" stops it. Correct the cause and run only the push:"
  echo
  echo '```sh'
  echo "$push_cmd"
  echo '```'
  echo
  echo "When this command stops because the tag names another commit, remove the tag with \`git tag -d $tag\`. Then run the first command again."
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
  open=$(gh issue list --repo "$repo" --state open --app github-actions --search "\"$title\" in:title" --json number,title,author \
    --jq "[.[] | select(.title == \"$title\" and .author.login == \"app/github-actions\") | .number] | first // empty") ||
    { echo "::error::Cannot list the issues."; exit 1; }
  [[ -z $open || $open =~ ^[0-9]+$ ]] || { echo "::error::Cannot read the issues."; exit 1; }
  run=${GITHUB_RUN_ID:-}
  [[ $run =~ ^[0-9]+$ ]] || { echo "::error::GITHUB_RUN_ID is not a number."; exit 1; }
  {
    echo "modern-web-guidance moved from $old to $new in the commit $sha. An organisation admin makes the release $tag by hand."
    echo
    echo "The commands are in the job summary of [this run of \"Release after a bump\"](https://github.com/$repo/actions/runs/$run). This issue has no commands on purpose, because other people can edit its text. Do not run a command from this issue or from its comments. Open the run from the Actions tab of the repository, and make sure that it is the newest run of that workflow on \`main\` whose job summary has commands."
    echo
    echo "Close this issue when the release is there."
  } >"$work_body"
  if [[ -n $open ]]; then
    # A second bump before the tag: the release must name the new commit,
    # so the open issue gets the new commit and the new run.
    gh issue edit "$open" --repo "$repo" --body-file "$work_body" >/dev/null ||
      { echo "::error::Cannot update the issue \"$title\"."; exit 1; }
    echo "Updated the open issue \"$title\" (#$open) with the run for $sha."
  else
    gh issue create --repo "$repo" --title "$title" --body-file "$work_body" >/dev/null ||
      { echo "::error::Cannot open the issue \"$title\"."; exit 1; }
    echo "Opened the issue \"$title\"."
  fi
fi
