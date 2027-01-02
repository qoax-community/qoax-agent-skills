# shellcheck shell=bash
# The functions set globals for the scripts that source this file.
# shellcheck disable=SC2034
# Functions for the pull request of the skills bot, as Dependabot makes one.
# publish-update.sh and publish-mwg.sh source this file. Each function fails
# closed: when git or gh fails, it stops the script.
#
# The checkout must be on the default branch of the repository, as GitHub
# names it. The bot owns one branch in each repository. It changes the
# branch, or the open pull request on it, only when both are its own:
# - the open pull request (from this repository, not a fork) has the App as
#   author, and its base is the default branch. gh shows an App as
#   app/SLUG. A person cannot have that login.
# - the tip of the branch is the last push of the App. The repository
#   activity API names the actor of each push, so a person who pushes a
#   commit with the name and email of the bot is still a person.
# Else the bot leaves the branch and the pull request, and says why. A
# person who wants the bot back closes the pull request and deletes the
# branch. The bot never deletes a branch.
# A person can run the scripts in a clone of their own. So the commit of the
# bot is on a detached HEAD (bot_detach), and a local branch with the name of
# the bot branch stays as it is. An ignored file in a folder that the update
# replaces stops the script (bot_no_ignored), because git cannot bring it back.
#
# Each body of the bot ends with a marker that names the update (bot_marker)
# and a marker of the commit that the bot published on the branch
# (bot_tip_marker). When the newest closed pull request of the bot on the
# branch has the marker of the same update and no merge, and the branch of
# the bot is still there, a person declined that update, and the bot does
# not open it again (bot_declined). A person who deletes the branch gets the
# update again.
#
# Like Dependabot, the bot does not push again while its branch still gives
# the same update on the default branch: a new commit on the default branch
# alone does not make a push (bot_push), so approvals and checks of the
# pull request stay. When the body of the open pull request lacks either
# marker of this run, for example because a push passed and the edit of the
# body failed, the bot writes the title and the body again
# (bot_pull_request). A body with both markers stays as it is, also when a
# person changed its text.
# When the bot closes its own pull request because the default branch has
# the change, it first adds a second marker to the body (bot_closed_marker),
# so that this close is not a decline.
#
# Environment:
#   GH_TOKEN        Token for git and gh, for this one repository. The remote
#                   origin must be an https URL (lib/git-safe.sh).
#   BOT_LOGIN       User login of the App, SLUG[bot]. Default: github-actions[bot].
#   BOT_EMAIL       Commit email. Default: the noreply email of BOT_LOGIN.
#   BOT_USER_ID     User ID of BOT_LOGIN, for the default BOT_EMAIL.

# shellcheck source=scripts/lib/git-safe.sh
. "$(dirname "${BASH_SOURCE[0]}")/git-safe.sh"
bot_die() { echo "${bot_name_of_script:-bot}: $*" >&2; exit 1; }
bot_closed_marker='<!-- skills-bot: closed by the bot -->'

# bot_init REPO BRANCH DRY_RUN: checks the clone and sets the globals.
bot_init() {
  bot_repo=$1 bot_branch=$2 bot_dry_run=$3
  [[ $bot_repo =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || bot_die "bad repository name"
  : "${GH_TOKEN:?set GH_TOKEN}"
  # The repository chooses the content of the clone: no filter, hook or
  # config of the machine for any git command from here on.
  safe_git_env "$(pwd -P)"
  bot_login=${BOT_LOGIN:-github-actions[bot]}
  [[ $bot_login =~ ^[a-z0-9-]+\[bot\]$ ]] || bot_die "BOT_LOGIN must be SLUG[bot]"
  bot_slug=${bot_login%\[bot\]}
  bot_user_id=${BOT_USER_ID:-41898282}
  bot_email=${BOT_EMAIL:-$bot_user_id+$bot_login@users.noreply.github.com}
  # The token goes to git only through the environment of each git command:
  # not into .git/config and not into argv.
  bot_b64=$(printf 'x-access-token:%s' "$GH_TOKEN" | base64 | tr -d '\n')
  [[ ${GITHUB_ACTIONS:-} == true ]] && echo "::add-mask::$bot_b64"
  if [[ -n $(git config --get-all http.https://github.com/.extraheader || true) ]]; then
    bot_die "the clone keeps a token in .git/config. Check out with persist-credentials: false."
  fi
  bot_base=$(git symbolic-ref --short HEAD) || bot_die "check out the default branch first"
  [[ $bot_base != "$bot_branch" ]] || bot_die "check out the default branch, not $bot_branch"
  [[ -z $(git status --porcelain --untracked-files=all) ]] || bot_die "the working tree has changes"
  bot_base_sha=$(git rev-parse HEAD)
}

# bot_no_ignored PATH...: stops when git ignores a file in one of the paths.
bot_no_ignored() {
  local ignored
  ignored=$(git ls-files --others --ignored --exclude-standard -- "$@") || bot_die "cannot list the ignored files"
  [[ -z $ignored ]] || bot_die "the clone has ignored files in a folder that the update replaces ($*). Move them away, or use a new clone."
}

# bot_detach: the commit of the bot goes on no local branch. bot_reattach
# goes back to the default branch.
bot_detach() { git switch -q --detach || bot_die "git switch failed"; }
bot_reattach() { git symbolic-ref -q HEAD >/dev/null || git switch -q -f "$bot_base"; }

# A git command that needs the token.
bot_git() { git_with_token "$bot_b64" "$@"; }

# bot_base_is_current: true when the default branch on GitHub is still at the
# commit of the checkout.
bot_base_is_current() {
  local out
  out=$(bot_git ls-remote --refs origin "refs/heads/$bot_base") || bot_die "cannot read the default branch"
  [[ $(awk -F '\t' -v ref="refs/heads/$bot_base" '$2 == ref { print $1 }' <<<"$out") == "$bot_base_sha" ]]
}

# bot_edit_pull BODY_FILE [TITLE]: writes the body, and the title, of the pull
# request $bot_pr. Not with "gh pr edit": that command first reads each
# requested reviewer, and an App with no access to the members of the
# organisation cannot read a team. It then fails before the edit. A
# CODEOWNERS file with a team makes such a request for each pull request.
bot_edit_pull() {
  local fields=(-F "body=@$1")
  [[ -z ${2:-} ]] || fields+=(-f "title=$2")
  if [[ $bot_dry_run == true ]]; then echo "dry run: edit the pull request #$bot_pr"; return 0; fi
  # The answer has the whole body: it does not go into the log.
  gh api --method PATCH "repos/$bot_repo/pulls/$bot_pr" "${fields[@]}" >/dev/null
}

bot_gh_change() {
  if [[ $bot_dry_run == true ]]; then echo "dry run: gh $1 $2"; else gh "$@"; fi
}

# Sets bot_pr, bot_remote_sha and bot_held (empty, or why the bot leaves the
# branch).
bot_state() {
  local prs count out last default
  bot_held=
  default=$(gh api "repos/$bot_repo" --jq .default_branch) || bot_die "cannot read the default branch"
  [[ -n $default && $default == "$bot_base" ]] || bot_die "the checkout is not on the default branch of the repository"
  prs=$(gh pr list --repo "$bot_repo" --head "$bot_branch" --state open --json number,isCrossRepository,author,baseRefName \
    --jq '[.[] | select(.isCrossRepository | not)]') || bot_die "cannot list the pull requests"
  count=$(jq length <<<"$prs") || bot_die "cannot read the pull requests"
  bot_pr=$(jq -r '.[0].number // empty' <<<"$prs")
  if ((count > 1)); then
    bot_held="more than one open pull request uses the branch"
  elif [[ -n $bot_pr ]]; then
    local author
    author=$(jq -r '.[0].author.login // empty' <<<"$prs")
    if [[ $author != "app/$bot_slug" && $author != "$bot_login" ]]; then
      bot_held="the open pull request #$bot_pr on the branch is not from the bot"
    elif [[ $(jq -r '.[0].baseRefName // empty' <<<"$prs") != "$bot_base" ]]; then
      bot_held="the open pull request #$bot_pr on the branch has another base than the default branch"
    fi
  fi
  # ls-remote matches the end of a ref name, so keep only the exact ref.
  out=$(bot_git ls-remote --refs origin "refs/heads/$bot_branch") || bot_die "cannot read the branch"
  bot_remote_sha=$(awk -F '\t' -v ref="refs/heads/$bot_branch" '$2 == ref { print $1 }' <<<"$out")
  [[ -z $bot_remote_sha || $bot_remote_sha =~ ^[0-9a-f]{40}$ ]] || bot_die "cannot read the branch"
  if [[ -n $bot_remote_sha ]]; then
    bot_git fetch -q --no-tags origin "+refs/heads/$bot_branch:refs/remotes/origin/$bot_branch" ||
      bot_die "cannot fetch the branch"
    last=$(gh api "repos/$bot_repo/activity?ref=refs/heads/$bot_branch&per_page=1&direction=desc" \
      --jq '.[0] | [.after // "", .actor.login // ""] | @tsv') || bot_die "cannot read the activity of the branch"
    if [[ $last != "$bot_remote_sha"$'\t'"$bot_login" ]]; then
      [[ -n $bot_held ]] || bot_held="the tip of the branch is not the last push of the bot"
    fi
  fi
}

# bot_commit MESSAGE_FILE [PATH...]: commits as the bot.
bot_commit() {
  local message=$1
  shift
  git -c core.hooksPath=/dev/null -c user.name="$bot_login" -c user.email="$bot_email" \
    commit -q --no-verify -F "$message" "$@" || bot_die "git commit failed"
}

# bot_show_dry_run TITLE BODY_FILE: the title, the files of each commit and
# the body, for a dry run.
bot_show_dry_run() {
  echo "dry run: title: $1"
  echo "dry run: commits: $(git rev-list --count "$bot_base_sha..HEAD")"
  git -c core.quotePath=false log --reverse --format='dry run: commit: %s' --stat "$bot_base_sha..HEAD" || bot_die "git log failed"
  echo "dry run: body:"
  sed 's/^/  | /' "$2"
}

# bot_marker KEY: the line near the end of a body of the bot that names the
# update. bot_pull_request adds bot_tip_marker after it.
bot_marker() { echo "<!-- skills-bot: $bot_branch $1 -->"; }

# bot_declined KEY: true when no pull request of the bot is open, the branch
# is there and its tip is the last push of the bot, and the newest closed
# pull request of the bot on the branch has no merge, the marker of KEY and
# not the marker of a close by the bot.
bot_declined() {
  local body
  [[ -z $bot_pr && -z $bot_held && -n $bot_remote_sha ]] || return 1
  body=$(gh pr list --repo "$bot_repo" --head "$bot_branch" --state closed --json number,isCrossRepository,author,mergedAt,body \
    --jq "[.[] | select((.isCrossRepository | not) and (.author.login == \"app/$bot_slug\" or .author.login == \"$bot_login\"))][0] // {} | select(.mergedAt == null) | .body // \"\"") ||
    bot_die "cannot list the closed pull requests"
  [[ $body == *"$(bot_marker "$1")"* && $body != *"$bot_closed_marker"* ]]
}

# Pushes HEAD to the branch, unless the branch already gives this update:
# - the branch has the same tree on the same base, or
# - the branch merges into the base with no conflict, and the result is the
#   tree of HEAD: the merge of the pull request gives this update. Then a
#   new commit on the default branch alone makes no push.
# Sets bot_pushed and bot_tip, the commit of the branch after this run.
bot_push() {
  local head_tree merged
  bot_pushed=false
  bot_tip=$(git rev-parse HEAD) || bot_die "git rev-parse failed"
  if [[ -n $bot_remote_sha ]]; then
    head_tree=$(git rev-parse "HEAD^{tree}") || bot_die "git rev-parse failed"
    if [[ $(git rev-parse "origin/$bot_branch^{tree}") == "$head_tree" ]] &&
      git merge-base --is-ancestor "$bot_base_sha" "origin/$bot_branch"; then
      bot_tip=$bot_remote_sha
      return 0
    fi
    # A shallow clone does not have the merge base after a new commit on the
    # default branch: get the history first. It needs this only here, when
    # the branch is there and the default branch moved.
    if [[ $(git rev-parse --is-shallow-repository) == true ]]; then
      bot_git fetch -q --no-tags --unshallow origin "+refs/heads/$bot_base:refs/remotes/origin/$bot_base" \
        "+refs/heads/$bot_branch:refs/remotes/origin/$bot_branch" || bot_die "cannot fetch the history"
      [[ $(git rev-parse "origin/$bot_branch") == "$bot_remote_sha" ]] || bot_die "the branch changed during the run"
    fi
    # merge-tree fails on a conflict: then the bot pushes.
    if merged=$(git merge-tree --write-tree "$bot_base_sha" "origin/$bot_branch" 2>/dev/null) &&
      [[ ${merged%%$'\n'*} == "$head_tree" ]]; then
      echo "The branch still gives this update on the default branch, so the bot does not push."
      bot_tip=$bot_remote_sha
      return 0
    fi
  fi
  if [[ $bot_dry_run == true ]]; then
    echo "dry run: git push --force-with-lease"
  else
    bot_git push -q --force-with-lease="refs/heads/$bot_branch:$bot_remote_sha" origin "HEAD:refs/heads/$bot_branch" ||
      bot_die "git push failed"
  fi
  bot_pushed=true
}

# bot_tip_marker SHA: the line after bot_marker.
bot_tip_marker() { echo "<!-- skills-bot-tip: $1 -->"; }

# bot_pull_request TITLE BODY_FILE: opens the pull request, or refreshes its
# title and body after a push. BODY_FILE ends with bot_marker; this function
# adds bot_tip_marker. With no push, the open pull request stays as it is,
# also a title or body that a person changed, while its body has both
# markers. Else the function writes the title and the body again. Sets
# bot_outcome.
bot_pull_request() {
  local title=$1 body=$2 current marker
  bot_tip_marker "$bot_tip" >>"$body"
  if [[ -n $bot_pr && $bot_pushed != true ]]; then
    current=$(gh pr view "$bot_pr" --repo "$bot_repo" --json body --jq '.body // ""') || bot_die "cannot read the pull request"
    marker=$(grep -m1 '^<!-- skills-bot: ' "$body") || bot_die "the body has no marker"
    if [[ $current == *"$marker"* && $current == *"$(bot_tip_marker "$bot_tip")"* ]]; then
      bot_outcome=current
      return 0
    fi
    echo "The body of the pull request does not name this update or the commit of the branch, so the bot writes it again."
  fi
  if [[ -n $bot_pr ]]; then
    bot_edit_pull "$body" "$title" ||
      bot_die "cannot edit the pull request"
    bot_outcome=updated
  else
    bot_gh_change pr create --repo "$bot_repo" --base "$bot_base" --head "$bot_branch" --title "$title" --body-file "$body" ||
      bot_die "cannot open the pull request. With GITHUB_TOKEN, turn on 'Allow GitHub Actions to create and approve pull requests' in Settings > Actions > General."
    bot_outcome=opened
    if [[ $bot_dry_run != true ]]; then
      bot_pr=$(gh pr list --repo "$bot_repo" --head "$bot_branch" --state open --json number,isCrossRepository \
        --jq '[.[] | select(.isCrossRepository | not)][0].number // empty') || bot_pr=
    fi
  fi
}

# Closes the open pull request of the bot when the base already has the
# change. The branch stays.
bot_close_stale() {
  if [[ -n $bot_pr && -z $bot_held ]]; then
    local body file
    body=$(gh pr view "$bot_pr" --repo "$bot_repo" --json body --jq '.body // ""') || bot_die "cannot read the pull request"
    file=$(mktemp)
    printf '%s\n\n%s\n' "$body" "$bot_closed_marker" >"$file"
    bot_edit_pull "$file" || { rm -f "$file"; bot_die "cannot mark the pull request"; }
    rm -f "$file"
    bot_gh_change pr close "$bot_pr" --repo "$bot_repo" \
      --comment "The default branch already has the change of this pull request. The bot closed it and left the branch." ||
      bot_die "cannot close the pull request"
    bot_outcome=closed
  else
    bot_outcome=none
  fi
}
