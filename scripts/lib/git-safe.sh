# shellcheck shell=bash
# The git environment of the skills bot. update-consumers.sh and
# lib/bot-pr.sh source this file before any git command in a clone of a
# consumer.
#
# A clone runs with a token near it, and the consumer chooses the content:
# its .gitattributes can name a filter and its .lfsconfig a server. A runner
# has Git LFS in its system config, so a plain checkout would start git-lfs
# and send requests to that server, before the bot checked one file. So each
# git command of the bot reads no config of the machine or the user, and
# starts no filter, hook, fsmonitor, credential helper or submodule. A file
# of Git LFS stays its pointer, which is what git stores.

# safe_git_env [DIR]: exports that environment for this script and each
# child. The settings go in GIT_CONFIG_COUNT, which wins over .git/config.
# git reads safe.directory only outside of .git/config: DIR, a clone of
# another user (a job in a container), is given here. git takes the name,
# the address and the date of a commit from GIT_AUTHOR_* and GIT_COMMITTER_*
# before it reads user.name. On a computer, a person can have set them, and
# the commits of the bot must have the identity of the bot.
safe_git_env() {
  local pair n=0
  unset GIT_CONFIG_PARAMETERS
  unset GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_AUTHOR_DATE GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL GIT_COMMITTER_DATE
  export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_ATTR_NOSYSTEM=1
  export GIT_TERMINAL_PROMPT=0 GIT_LFS_SKIP_SMUDGE=1
  for pair in core.hooksPath=/dev/null core.fsmonitor=false core.attributesFile=/dev/null \
    credential.helper= submodule.recurse=false fetch.recurseSubmodules=false \
    protocol.allow=never protocol.https.allow=always \
    filter.lfs.process= filter.lfs.smudge= filter.lfs.clean= filter.lfs.required=false \
    ${1:+"safe.directory=$1"}; do
    export "GIT_CONFIG_KEY_$n=${pair%%=*}" "GIT_CONFIG_VALUE_$n=${pair#*=}"
    n=$((n + 1))
  done
  export GIT_CONFIG_COUNT=$n
}

# git_with_token BASE64 ARG...: one git command with the token for
# github.com, after safe_git_env. The token is only in the environment of
# that command: not in .git/config and not in argv.
git_with_token() (
  n=$GIT_CONFIG_COUNT
  export "GIT_CONFIG_KEY_$n=http.https://github.com/.extraheader" "GIT_CONFIG_VALUE_$n=AUTHORIZATION: basic $1"
  export GIT_CONFIG_COUNT=$((n + 1))
  shift
  git "$@"
)
