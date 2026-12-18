# shellcheck shell=bash
# The functions set globals for the scripts that source this file.
# shellcheck disable=SC2034
# Functions for the pull request of the skills bot, as Dependabot makes one.
# publish-update.sh and publish-mwg.sh source this file. Each function fails
# closed: when git or gh fails, it stops the script.
#
# The bot owns one branch in each repository. It changes the branch, or the
# open pull request on it, only when both are its own:
# - the open pull request (from this repository, not a fork) has the App as
#   author. gh shows an App as app/SLUG. A person cannot have that login.
# - the tip of the branch is the last push of the App. The repository
#   activity API names the actor of each push, so a person who pushes a
#   commit with the name and email of the bot is still a person.
# Else the bot leaves the branch and the pull request, and says why. A
# person who wants the bot back closes the pull request and deletes the
# branch. The bot never deletes a branch.
#
# Environment:
#   GH_TOKEN        Token for git and gh, for this one repository.
#   BOT_LOGIN       User login of the App, SLUG[bot]. Default: github-actions[bot].
#   BOT_EMAIL       Commit email. Default: the noreply email of BOT_LOGIN.
#   BOT_USER_ID     User ID of BOT_LOGIN, for the default BOT_EMAIL.

bot_die() { echo "${bot_name_of_script:-bot}: $*" >&2; exit 1; }

# bot_init REPO BRANCH DRY_RUN: checks the clone and sets the globals.
bot_init() {
  bot_repo=$1 bot_branch=$2 bot_dry_run=$3
  [[ $bot_repo =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || bot_die "bad repository name"
  : "${GH_TOKEN:?set GH_TOKEN}"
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

# Hooks and fsmonitor stay off for each git command of the bot.
bot_git() {
  GIT_CONFIG_COUNT=3 \
    GIT_CONFIG_KEY_0=http.https://github.com/.extraheader GIT_CONFIG_VALUE_0="AUTHORIZATION: basic $bot_b64" \
    GIT_CONFIG_KEY_1=core.hooksPath GIT_CONFIG_VALUE_1=/dev/null \
    GIT_CONFIG_KEY_2=core.fsmonitor GIT_CONFIG_VALUE_2=false \
    git "$@"
}

bot_gh_change() {
  if [[ $bot_dry_run == true ]]; then echo "dry run: gh $1 $2"; else gh "$@"; fi
}

# Sets bot_pr, bot_remote_sha and bot_held (empty, or why the bot leaves the
# branch).
bot_state() {
  local prs count out last
  bot_held=
  prs=$(gh pr list --repo "$bot_repo" --head "$bot_branch" --state open --json number,isCrossRepository,author \
    --jq '[.[] | select(.isCrossRepository | not)]') || bot_die "cannot list the pull requests"
  count=$(jq length <<<"$prs") || bot_die "cannot read the pull requests"
  bot_pr=$(jq -r '.[0].number // empty' <<<"$prs")
  if ((count > 1)); then
    bot_held="more than one open pull request uses the branch"
  elif [[ -n $bot_pr ]]; then
    local author
    author=$(jq -r '.[0].author.login // empty' <<<"$prs")
    [[ $author == "app/$bot_slug" || $author == "$bot_login" ]] ||
      bot_held="the open pull request #$bot_pr on the branch is not from the bot"
  fi
  out=$(bot_git ls-remote origin "refs/heads/$bot_branch") || bot_die "cannot read the branch"
  bot_remote_sha=$(cut -f1 <<<"$out")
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

# Pushes HEAD to the branch, unless the branch has the same tree on the same
# base. Sets bot_pushed.
bot_push() {
  bot_pushed=false
  if [[ -n $bot_remote_sha ]] && [[ $(git rev-parse "origin/$bot_branch^{tree}") == $(git rev-parse "HEAD^{tree}") ]] &&
    git merge-base --is-ancestor "$bot_base_sha" "origin/$bot_branch"; then
    return 0
  fi
  if [[ $bot_dry_run == true ]]; then
    echo "dry run: git push --force-with-lease"
  else
    bot_git push -q --force-with-lease="refs/heads/$bot_branch:$bot_remote_sha" origin "HEAD:refs/heads/$bot_branch" ||
      bot_die "git push failed"
  fi
  bot_pushed=true
}

# bot_pull_request TITLE BODY_FILE: opens the pull request or refreshes it.
# Sets bot_outcome.
bot_pull_request() {
  local title=$1 body=$2
  if [[ -n $bot_pr ]]; then
    bot_gh_change pr edit "$bot_pr" --repo "$bot_repo" --title "$title" --body-file "$body" ||
      bot_die "cannot edit the pull request"
    bot_outcome=$([[ $bot_pushed == true ]] && echo updated || echo current)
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
    bot_gh_change pr close "$bot_pr" --repo "$bot_repo" \
      --comment "$bot_base already has the change of this pull request. The bot closed it and left the branch." ||
      bot_die "cannot close the pull request"
    bot_outcome=closed
  else
    bot_outcome=none
  fi
}
