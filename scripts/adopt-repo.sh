#!/bin/sh
# Add the organisation's skills to a repository: the steps of the README
# section "Add the skills to a repository", in one command.
#
# - The skills: the five base skills and the ten pull request skills. With
#   --web, also modern-web-guidance. With --extension, also chrome-extensions.
#   The skills CLI comes from scripts/skills-cli/package-lock.json and runs
#   with a scratch home, as in update-skills.sh.
# - .gitattributes gets the line of templates/gitattributes.
# - .github/workflows/agent-skills.yml: a copy of templates/agent-skills.yml,
#   with the action pinned to the commit of the release. A repository that has
#   the workflow already keeps it with its pin: Dependabot moves that pin.
#   The script prints a NOTE when a step pins another commit.
#   A folder in .agents/skills with no lock entry before the run is a skill of
#   the repository. A new workflow names it in the input "allow". It gets a
#   link in .claude/skills when it has none, and the new AGENTS.md section
#   names it.
# - .claude/settings.json gets templates/claude-settings.json, and the
#   plugins of the added skills are turned off.
# - .github/dependabot.yml: an allow list that names qoax-githooks gets this
#   action too, so that Dependabot moves the pin.
# - AGENTS.md gets the section "Agent skills", unless it tells about the skills
#   already or git ignores it. Then the script prints a NOTE.
#
# A repository that keeps its own copy of a skill, in .claude/skills or
# .agents/skills, names it with --skip. The script stops when it would replace
# such a copy.
#
# The skills CLI takes each skill from the main branch of this repository,
# but the action is pinned to a release. So the script stops when the skills
# on main differ from the skills of the release.
#
# Usage: sh adopt-repo.sh [--root DIR] [--web] [--extension] [--tag vX.Y.Z] [--skip NAME]...
# Lines that start with NOTE: name steps that a person must check.
# Without --tag, the highest vX.Y.Z tag of this clone. Run it in a clean clone.
# It does not commit. Exit status: 0 when done, 1 on an error, 2 on bad usage.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
source=qoax-community/qoax-agent-skills
root=.
web=false
extension=false
tag=
while [ $# -gt 0 ]; do
  case $1 in
    --root) root=$2; shift 2 ;;
    --web) web=true; shift ;;
    --extension) web=true; extension=true; shift ;;
    --tag) tag=$2; shift 2 ;;
    --skip) skip="${skip:-} $2"; shift 2 ;;
    *) echo "adopt-repo: unknown argument: $1" >&2; exit 2 ;;
  esac
done
die() {
  echo "adopt-repo: $*" >&2
  exit 1
}
note() { echo "NOTE: $*"; }

base="asd-ste100 github-templates grill-me grilling writing-code-comments"
pr="babysit-pr catch-up council file-pr full-send full-stop leaving-pr-comments modernize sol-loop takeover"
all="$base $pr"
[ "$web" = false ] || all="$all modern-web-guidance"
[ "$extension" = false ] || all="$all chrome-extensions"
skills=
for name in $all; do
  case " ${skip:-} " in *" $name "*) continue ;; esac
  skills="$skills $name"
done
skills=${skills# }
for name in ${skip:-}; do
  case " $all " in *" $name "*) ;; *) die "--skip $name: not one of the skills: $all" ;; esac
done

# The release that the workflow pins, and a check that main has its skills.
git -C "$here" fetch -q --tags origin main || die "cannot fetch $source"
[ -n "$tag" ] || tag=$(git -C "$here" tag -l 'v*.*.*' --sort=-v:refname | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | head -n 1)
case $tag in
  v[0-9]*.[0-9]*.[0-9]*) ;;
  *) die "no release tag vX.Y.Z (got '$tag')" ;;
esac
commit=$(git -C "$here" rev-parse --verify -q "$tag^{commit}") || die "no tag $tag in $here"
git -C "$here" diff --quiet "$commit" FETCH_HEAD -- plugins ||
  die "main of $source has skill changes after $tag. Make a release first, so that the lock and the pin agree."

cd "$root"
[ -z "$(git status --porcelain --untracked-files=all)" ] ||
  die "the working tree has changes. Commit or remove them first."

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# A symbolic link on a path that the script writes could send the write
# outside the clone, or to a file that git does not commit.
for path in .agents .agents/skills .claude .claude/skills .claude/settings.json .github \
  .github/workflows .github/workflows/agent-skills.yml .github/dependabot.yml .gitattributes \
  .gitignore AGENTS.md skills-lock.json; do
  [ ! -L "$path" ] || die "$path is a symbolic link. The script writes to it, so fix it by hand."
done
[ ! -e .github/workflows/agent-skills.yml ] || grep -qE "uses:[[:space:]]*['\"]?$source@" .github/workflows/agent-skills.yml ||
  die ".github/workflows/agent-skills.yml exists, but it does not use $source. Rename it first."

in_lock() {
  # shellcheck disable=SC2016
  [ -f skills-lock.json ] && node -e '
    const lock = JSON.parse(require("fs").readFileSync("skills-lock.json", "utf-8"));
    process.exit(lock.skills && lock.skills[process.argv[1]] ? 0 : 1);
  ' -- "$1"
}

# Skills of the repository: folders with no lock entry before the run. A
# real folder in .claude/skills, or a link that does not point to the copy
# in .agents/skills, is one too.
own=
for dir in .agents/skills/*/; do
  [ -d "$dir" ] || continue
  name=$(basename "$dir")
  in_lock "$name" && continue
  case " $skills " in
    *" $name "*) die ".agents/skills/$name has no lock entry, and the run would replace it. Remove it, give it a lock entry, or use --skip $name." ;;
  esac
  printf '%s\n' "$name" | grep -qxE '[a-z0-9][a-z0-9._-]*' ||
    die "unexpected folder name in .agents/skills: $name"
  own="$own $name"
done
own=${own# }
for entry in .claude/skills/*; do
  [ -e "$entry" ] || [ -L "$entry" ] || continue
  name=$(basename "$entry")
  if [ -L "$entry" ] && [ "$(readlink "$entry")" = "../../.agents/skills/$name" ]; then
    continue
  fi
  case " $skills " in
    *" $name "*) die "$entry is a skill of this repository, and the run would replace it. Use --skip $name to keep it." ;;
  esac
done
[ -f skills-lock.json ] && cp skills-lock.json "$work/lock-before.json" || echo '{"skills":{}}' >"$work/lock-before.json"

# 1. Line endings. Without -text, git can change a skill file, and its hash
# in the lock no longer matches.
attr=$(git check-attr text -- .agents/skills/x/SKILL.md)
case $attr in
  *": text: unset") ;;
  *)
    if [ -s .gitattributes ]; then
      [ -z "$(tail -c 1 .gitattributes)" ] || echo >>.gitattributes
      echo >>.gitattributes
    fi
    cat "$here/templates/gitattributes" >>.gitattributes
    ;;
esac

# 2. The skills.
lock="$here/scripts/skills-cli/package-lock.json"
key=$(cksum <"$lock" | cut -d' ' -f1)
cli_dir=${SKILLS_CLI_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/qoax-agent-skills/skills-cli-$key}
cli="$cli_dir/node_modules/skills/bin/cli.mjs"
if [ ! -f "$cli" ] || ! cmp -s "$lock" "$cli_dir/package-lock.json"; then
  mkdir -p "$cli_dir"
  cp "$here/scripts/skills-cli/package.json" "$lock" "$cli_dir/"
  (cd "$cli_dir" && npm ci --ignore-scripts --no-audit --no-fund --loglevel=error) >&2 ||
    die "cannot install the skills CLI from $lock"
fi
mkdir -p "$work/home/.claude"
git_dir=$(git rev-parse --git-common-dir)
state() { cat "$git_dir/config"; ls -lA "$(git rev-parse --git-path hooks)" 2>/dev/null; }
before=$(state | cksum)
echo "Adding from $source: $skills"
# shellcheck disable=SC2086
env -u GITHUB_TOKEN -u GH_TOKEN -u XDG_CONFIG_HOME -u CODEX_HOME -u CLAUDE_CONFIG_DIR \
  -u GIT_CONFIG_COUNT -u GIT_CONFIG_PARAMETERS HOME="$work/home" DISABLE_TELEMETRY=1 \
  node "$cli" add "$source" --skill $skills -a claude-code codex gemini-cli -y \
  >"$work/add.log" 2>&1 || {
  cat "$work/add.log" >&2
  die "the skills CLI failed"
}
[ "$(state | cksum)" = "$before" ] || die "the skills CLI changed .git/config or the git hooks"

# Lock entries of other skills must stay the same. An entry of another source
# with the name of an added skill is replaced, and the script says so.
# shellcheck disable=SC2016,SC2086
node -e '
  const [before, after, ...names] = process.argv.slice(1);
  const read = (p) => JSON.parse(require("fs").readFileSync(p, "utf-8")).skills ?? {};
  const a = read(before), b = read(after);
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (names.includes(key)) {
      if (!b[key] || b[key].source !== "qoax-community/qoax-agent-skills") {
        console.error(`adopt-repo: the lock entry ${key} is not from qoax-community/qoax-agent-skills after the run`);
        process.exit(1);
      }
      if (a[key] && a[key].source !== b[key].source) console.log(`Replaced: ${key} came from ${a[key].source}`);
      continue;
    }
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) {
      console.error(`adopt-repo: the lock entry ${key} changed, but the script does not add it`);
      process.exit(1);
    }
  }
' -- "$work/lock-before.json" skills-lock.json $skills

# 3. The workflow.
pinned=$(grep -lE "uses:[[:space:]]*['\"]?$source@" .github/workflows/*.yml .github/workflows/*.yaml 2>/dev/null || true)
if [ -z "$pinned" ]; then
  mkdir -p .github/workflows
  awk -v src="$source" -v pin="$commit # $tag" -v allow="$own" '
    index($0, "uses: " src "@v1.0.0") {
      sub("uses: " src "@v1.0.0", "uses: " src "@" pin)
      print
      # The job "Skills match the lock" comes first in the template.
      if (allow != "" && !done) {
        ind = $0
        sub(/-.*/, "", ind)
        print ind "  with:"
        print ind "    allow: \"" allow "\""
        done = 1
      }
      next
    }
    { print }
  ' "$here/templates/agent-skills.yml" >.github/workflows/agent-skills.yml
  grep -q "$source@$commit # $tag" .github/workflows/agent-skills.yml || die "cannot pin the template workflow"
fi
# The script does not move a pin of the action in a workflow that the
# repository has already: Dependabot does that. A step that pins another
# commit gets a NOTE.
other=$(grep -hE "^[[:space:]]*(-[[:space:]]+)?uses:[[:space:]]*['\"]?$source@" .github/workflows/*.yml .github/workflows/*.yaml 2>/dev/null |
  grep -vF "$source@$commit # $tag" || true)
[ -z "$other" ] || note "a workflow pins $source at another commit than $tag. Dependabot moves the pin, or set it by hand to $commit # $tag: $other"

# 3b. Dependabot. Dependabot moves the pin; the skills bot moves only the
# skills. An allow list that names only qoax-githooks would leave this
# action out.
if [ -f .github/dependabot.yml ] && ! grep -qF "$source" .github/dependabot.yml; then
  if grep -qE "^[[:space:]]*- dependency-name:[[:space:]]*['\"]?qoax-community/qoax-githooks['\"]?[[:space:]]*$" .github/dependabot.yml; then
    awk -v src="$source" '
      { print }
      /^[[:space:]]*- dependency-name:[[:space:]]*["\047]?qoax-community\/qoax-githooks["\047]?[[:space:]]*$/ && !done {
        ind = $0
        sub(/-.*/, "", ind)
        print ind "- dependency-name: " src
        done = 1
      }
    ' .github/dependabot.yml | sed 's/^\([[:space:]]*\)# Only this pin\./\1# Only these pins./' >"$work/dependabot"
    cat "$work/dependabot" >.github/dependabot.yml
    # The comment of the qoax-githooks template names only that pin.
    # shellcheck disable=SC2016
    node -e '
      const fs = require("fs");
      const p = ".github/dependabot.yml";
      const t = fs.readFileSync(p, "utf-8");
      const re = /^([ \t]*)# Moves the qoax-githooks pin in \.github\/workflows\. When a release changes\n[ \t]*# the hook, the check of the bump fails until the copy at\n[ \t]*# \.githooks\/commit-msg changes in the same pull request\.\n/m;
      fs.writeFileSync(p, t.replace(re, (m, i) =>
        i + "# Moves the qoax-githooks and qoax-agent-skills pins in .github/workflows.\n" +
        i + "# When a qoax-githooks release changes the hook, the check of the bump fails\n" +
        i + "# until the copy at .githooks/commit-msg changes in the same pull request.\n"));
    '
  elif grep -qE '^[[:space:]]*allow:' .github/dependabot.yml; then
    note ".github/dependabot.yml has an allow list without $source. Add it by hand, or Dependabot does not move the pin."
  fi
fi

# 4. .claude/settings.json.
plugins="asd-ste100@qoax qoax-agent-skills@qoax"
[ "$web" = false ] ||
  plugins="$plugins modern-web-guidance@qoax modern-web-guidance@claude-plugins-official modern-web-guidance@googlechrome"
[ "$extension" = false ] || plugins="$plugins chrome-extensions@qoax"
mkdir -p .claude
# shellcheck disable=SC2016,SC2086
node -e '
  const fs = require("fs");
  const [template, ...plugins] = process.argv.slice(1);
  const path = ".claude/settings.json";
  const old = fs.existsSync(path) ? fs.readFileSync(path, "utf-8") : null;
  let s;
  try { s = old === null ? {} : JSON.parse(old); } catch (e) {
    console.error(`adopt-repo: ${path} is not valid JSON: ${e.message}`);
    process.exit(1);
  }
  const t = JSON.parse(fs.readFileSync(template, "utf-8"));
  s.enabledPlugins = { ...(s.enabledPlugins ?? {}) };
  for (const p of plugins) s.enabledPlugins[p] = false;
  s.skillOverrides = { ...(s.skillOverrides ?? {}), ...t.skillOverrides };
  const text = JSON.stringify(s, null, 2) + "\n";
  if (text !== old) fs.writeFileSync(path, text);
' -- "$here/templates/claude-settings.json" $plugins

# 4b. A skill of the repository in .agents/skills gets a link in
# .claude/skills when it has none, so that Claude Code loads it too.
linked=
for name in $own; do
  if [ -e ".claude/skills/$name" ] || [ -L ".claude/skills/$name" ]; then continue; fi
  mkdir -p .claude/skills
  ln -s "../../.agents/skills/$name" ".claude/skills/$name"
  linked="$linked $name"
done

# 5. AGENTS.md. A file that tells about the skills already, or that git
# ignores, stays as it is.
if git check-ignore -q --no-index AGENTS.md; then
  note "AGENTS.md is ignored by .gitignore, so the script does not write it."
elif grep -qiE 'skills-lock\.json|\.agents/skills|^#+ .*skills' AGENTS.md 2>/dev/null; then
  note "AGENTS.md tells about the skills already. Add the pull request skills to it by hand, and the sentence about plain words. The README of qoax-agent-skills gives both steps in \"Update a repository\"."
  [ -z "$own" ] || note "AGENTS.md may not name the skills of the repository ($own). Check it by hand."
else
  if [ -s AGENTS.md ]; then
    [ -z "$(tail -c 1 AGENTS.md)" ] || echo >>AGENTS.md
    echo >>AGENTS.md
  else
    printf '# Agent instructions\n\n' >AGENTS.md
  fi
  cat >>AGENTS.md <<'EOF'
## Agent skills

`skills-lock.json` pins the skills in `.agents/skills`, and `.claude/skills` has
a symbolic link to each one. Do not edit a skill from
[qoax-community/qoax-agent-skills](https://github.com/qoax-community/qoax-agent-skills)
here. Change it in that repository.
EOF
  if [ -n "$own" ]; then
    # shellcheck disable=SC2016,SC2086
    names=$(printf '`%s`\n' $own | paste -sd ' ' - | sed 's/ /, /g')
    case $own in
      *" "*) these='These skills belong' has=have them=them ;;
      *) these='This skill belongs' has=has them=it ;;
    esac
    printf '\n%s\n%s\n' "$these to this repository and $has no entry in" \
      "\`skills-lock.json\`: $names. Edit $them here." >>AGENTS.md
  fi
  cat >>AGENTS.md <<'EOF'

Nine pull request skills start only when a person names them: `babysit-pr`,
`catch-up`, `council`, `file-pr`, `full-send`, `full-stop`, `modernize`,
`sol-loop` and `takeover`. In Claude Code, type `/file-pr`. In Codex, type
`$file-pr`. The words "catch up", "full stop" or "council" in an ordinary
sentence do not name a skill and do not start one.

To update the skills, change them in qoax-agent-skills first. Then run this
command in the root of this repository, on a computer that has a `~/.claude`
directory, and commit the changes in `.agents/skills` and `skills-lock.json`:

```sh
DISABLE_TELEMETRY=1 npx skills@1.7.3 update -p -y
```

Without `DISABLE_TELEMETRY=1`, the skills CLI sends usage data to skills.sh.

On Windows, turn on Developer Mode, then clone with
`git clone -c core.symlinks=true URL`. Without symbolic links, Claude Code loads
none of the skills. To repair a clone, run `git config core.symlinks true`,
`rm -r .claude/skills` and `git checkout -- .claude/skills`.
EOF
  if [ "$web" = true ]; then
    cat >>AGENTS.md <<'EOF'

### Web guidance

The `modern-web-guidance` skill runs its CLI with npx. It needs Node 22 or later
and access to registry.npmjs.org. Use the version of the CLI that the skill
names. Do not run these commands of the CLI: `install`, `update`, `uninstall`,
`set-baseline`, `set-allow-origin-trials` and `set-allow-volatile-features`. Do
not install a `modern-web-guidance` plugin from another marketplace for this
repository.
EOF
  fi
fi

# 6. A .gitignore that ignores /.agents/skills/* lists the committed skills
# with ! lines (see the README). Add a line for each new skill.
for name in $skills; do
  git check-ignore -q --no-index ".agents/skills/$name/SKILL.md" || continue
  grep -qE '^!/?\.agents/skills/' .gitignore 2>/dev/null ||
    die ".agents/skills/$name is ignored by .gitignore, and it has no ! lines for .agents/skills. Fix .gitignore by hand."
  awk -v line="!/.agents/skills/$name/" '
    { a[NR] = $0 }
    /^!\/?\.agents\/skills\// { last = NR }
    END { for (i = 1; i <= NR; i++) { print a[i]; if (i == last) print line } }
  ' .gitignore >"$work/gitignore"
  cat "$work/gitignore" >.gitignore
done

# 7. Only the expected paths may change, and none of them may be ignored.
git status --porcelain --untracked-files=all | cut -c4- >"$work/changed"
while IFS= read -r path; do
  case $path in
    skills-lock.json | .gitattributes | .gitignore | .claude/settings.json | AGENTS.md) continue ;;
    .github/dependabot.yml | .github/workflows/*) continue ;;
  esac
  ok=false
  for name in $skills; do
    case $path in
      .agents/skills/"$name"/* | .claude/skills/"$name" | .claude/skills/"$name"/*) ok=true ;;
    esac
  done
  for name in $linked; do
    [ "$path" = ".claude/skills/$name" ] && ok=true
  done
  [ "$ok" = true ] || echo "$path" >>"$work/unexpected"
done <"$work/changed"
if [ -s "$work/unexpected" ]; then
  echo "adopt-repo: the run changed paths that it should not change:" >&2
  cat "$work/unexpected" >&2
  exit 1
fi
git ls-files --others --ignored --exclude-standard -- .agents/skills .claude skills-lock.json \
  AGENTS.md .gitattributes .github >"$work/ignored"
if [ -s "$work/ignored" ]; then
  echo "adopt-repo: git ignores files that the run wrote, so they would not be committed:" >&2
  cat "$work/ignored" >&2
  exit 1
fi

allow=
for name in $own; do allow="$allow --allow $name"; done
# shellcheck disable=SC2086
node "$here/scripts/check-skills-lock.mjs" --root . --source "$source" $allow >"$work/check" || {
  cat "$work/check" >&2
  die "the lock check fails after the run"
}
if [ "$web" = true ] && ! grep -qF '**Browser Support:**' AGENTS.md 2>/dev/null; then
  note "AGENTS.md has no **Browser Support:** line. Add one that names the browsers or the Baseline target."
fi
echo "Release: $tag ($commit)"
[ -z "$own" ] || echo "Skills of the repository (allowed): $own"
[ -z "$linked" ] || echo "Linked in .claude/skills:$linked"
[ -z "${skip:-}" ] || echo "Skipped:${skip}"
echo "Changed:"
sed 's/^/  /' "$work/changed"
