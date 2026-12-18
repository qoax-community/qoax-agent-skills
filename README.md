# qoax-agent-skills

Shared agent skills for Qoax repositories. Each skill is in this repository
one time. Other repositories copy the skills with the
[skills CLI](https://www.npmjs.com/package/skills) and pin them in
`skills-lock.json`. Claude Code can also install the skills as plugins from
this repository.

## Skills

| Skill | Plugin | Source | Commit | Licence |
| --- | --- | --- | --- | --- |
| `asd-ste100` | `asd-ste100` | `woosal1337/blog`, `videos/ep01-the-cure-for-ai-slop/asd-ste100` | `79c0288` | MIT, Ege Chelebi |
| `grill-me` | `qoax-agent-skills` | `mattpocock/skills`, `skills/productivity/grill-me` | `4ae2317` | MIT, Matt Pocock |
| `grilling` | `qoax-agent-skills` | `mattpocock/skills`, `skills/productivity/grilling` | `26fa27a` | MIT, Matt Pocock |
| `writing-code-comments` | `qoax-agent-skills` | `posthog/posthog`, `.agents/skills/writing-code-comments` | `f18803e` | MIT (Expat), PostHog Inc. |
| `modern-web-guidance` | `modern-web-guidance` | `GoogleChrome/modern-web-guidance`, `skills/modern-web-guidance` | `64a6d70` | Apache-2.0 and CC BY 4.0, Google Chrome |
| `chrome-extensions` | `chrome-extensions` | `GoogleChrome/modern-web-guidance`, `skills/chrome-extensions` | `64a6d70` | Apache-2.0 and CC BY 4.0, Google Chrome |
| `babysit-pr` | `qoax-agent-skills` | `t3dotgg/tstack`, `skills/babysit-pr` | `1b7c50e` | MIT, Theo Browne |
| `council` | `qoax-agent-skills` | `t3dotgg/tstack`, `skills/council` | `1b7c50e` | MIT, Theo Browne |
| `file-pr` | `qoax-agent-skills` | `t3dotgg/tstack`, `skills/file-pr` | `1b7c50e` | MIT, Theo Browne |
| `full-send` | `qoax-agent-skills` | `t3dotgg/tstack`, `skills/full-send` | `1b7c50e` | MIT, Theo Browne |
| `full-stop` | `qoax-agent-skills` | `t3dotgg/tstack`, `skills/full-stop` | `1b7c50e` | MIT, Theo Browne |
| `leaving-pr-comments` | `qoax-agent-skills` | `t3dotgg/tstack`, `skills/leaving-pr-comments` | `1b7c50e` | MIT, Theo Browne |
| `modernize` | `qoax-agent-skills` | `t3dotgg/tstack`, `skills/modernize` | `1b7c50e` | MIT, Theo Browne |
| `sol-loop` | `qoax-agent-skills` | `t3dotgg/tstack`, `skills/sol-loop` | `1b7c50e` | MIT, Theo Browne |
| `takeover` | `qoax-agent-skills` | `t3dotgg/tstack`, `skills/takeover` | `1b7c50e` | MIT, Theo Browne |
| `github-templates` | `qoax-agent-skills` | this repository | | MIT, Qoax Community |

`upstream/sources.json` records the upstream commit of each third-party
skill. Each skill folder has its own `LICENSE` file, so the licence goes with
every copy.

The `modern-web-guidance` and `chrome-extensions` plugins are not MIT.
Upstream puts its code under Apache-2.0, and its documentation and guide
content in `guides/` under CC BY 4.0. The two copies have no `guides/`
folder, but they treat their documentation files as CC BY 4.0 too. The two
skill folders also have a `NOTICE` file. It gives the source, the licences,
the credit to MDN, W3C, WHATWG and IETF, and the local changes. Keep
`LICENSE` and `NOTICE` with each copy.

ASD-STE100 is a trademark of ASD. The `asd-ste100` skill is unofficial, and
ASD does not support it. This repository does not include the ASD-STE100
specification.

The `modern-web-guidance` and `chrome-extensions` plugins are unofficial
copies. Google does not support them.

The `qoax-agent-skills` plugin also has copies of the pull request skills
from [t3dotgg/tstack](https://github.com/t3dotgg/tstack). The "Pull request
skills" section below tells what they need.

Local changes to third-party skills:

- `asd-ste100`: `SKILL.md` tells the agent to keep the spelling of the
  repository or document. ASD-STE100 rule 1.14 asks for American spelling. The
  patch is in `upstream/patches/asd-ste100/`.
- `asd-ste100`: some upstream files are not copied. These are the hooks,
  tests, installer, output style, README and plugin manifest.
  `hooks/run-python.cjs` stays, because `SKILL.md` uses it to run the linter.
- `modern-web-guidance`: the copy has only `SKILL.md`, not the guides. The
  CLI reads the guides from its npm package, not from the skill folder.
- `modern-web-guidance`: `SKILL.md` pins the CLI to version 1.0.1. The
  `search`, `retrieve` and `legacy-scan` commands start with
  `DISABLE_TELEMETRY=1 npx --prefer-offline -y modern-web-guidance@1.0.1`.
  The offline retry uses `--offline` in place of `--prefer-offline`. Where a
  guide shows `@latest`, the agent uses `@1.0.1` and keeps
  `DISABLE_TELEMETRY=1`.
- `modern-web-guidance`: without `DISABLE_TELEMETRY=1`, the CLI sends the
  search text, the guide ids and the agent name to Google. The npm integrity
  of 1.0.1 is
  `sha512-5ztUh5F1p2PewnSkA6EhsGUXqomaZY9qe6iWJCU4JbIQxHTky7s5lMJcPE4EbD1uhbQZIhl0HROH0+s6fIiGzg==`.
  The skill does not pin this value. Compare it with `npm view` at each
  update.
- `modern-web-guidance`: the agent always uses `npx`, not `pnpx`. It does not
  run the CLI commands `install`, `update`, `uninstall`, `set-baseline`,
  `set-allow-origin-trials` and `set-allow-volatile-features`. These commands
  install skills without a pin, or write `.mwgrc` into the repository.
- `modern-web-guidance`: the transform removes Step 4, which adds a
  `### Modern Web Guidance` section to each reply. The agent names a guide id
  only where it explains a choice.
- `modern-web-guidance`: a line after the frontmatter says that Qoax
  Community changed the file. The transform is
  `upstream/transforms/modern-web-guidance.mjs`.
- `chrome-extensions`: the upstream files have no change. The same transform
  adds only `NOTICE`.
- `grill-me`, `grilling`, `writing-code-comments`, `modern-web-guidance`,
  `chrome-extensions` and the skills from `t3dotgg/tstack`: the upstream
  skill folders have no `LICENSE`. The `LICENSE` in each folder here is a
  copy of the file at the root of the upstream repository.
- The skills from `t3dotgg/tstack`, except `leaving-pr-comments`, are user-invoked
  only. Each has an "Invocation (local change)" section and
  `allow_implicit_invocation: false` in `agents/openai.yaml`. When one of them
  uses another, it reads that skill's `SKILL.md` as a file. The "Pull request
  skills" section tells more.
- `full-send`: it merges only when a rule on the base branch requires an
  approving review and drops approvals older than the latest push. It never
  approves a pull request itself. It does not merge past an automated review
  that asks for a human review. It keeps an ask-first rule for computer use
  and browser automation. `full-send`, `babysit-pr` and `modernize` do not
  push to the default branch.
- `babysit-pr`: when the user only asked to watch the pull request, it asks
  before it pushes or posts. `scripts/pr-wait` also runs on Windows. With
  `--until green`, it ends on a pull request that has no CI checks, and it
  exits 1 when workflows wait for a maintainer's approval.
- Qoax rules: in a pull request whose base repository is owned by
  `qoax-community`, and in comments there, these changes apply. In other
  repositories, the upstream text applies. Each such change starts with
  "Qoax rule".
  - `file-pr` fills the organisation's pull request template and adds no
    `Created with <model> in <harness>.` line, which the `github-templates`
    skill does not allow.
  - `sol-loop` and `council` put their review record in the Validation
    section of the template. The `council` table has a `####` heading.
  - `leaving-pr-comments` adds no note that names a model, a harness or an
    agent. Upstream starts each comment with such a note.
- The patches for these skills are in `upstream/patches/<name>/`.

## Add the skills to a repository

`scripts/adopt-repo.sh` does most steps of this section and of
"Pull request skills" in one command. In a clean clone of the repository,
with a clone of this repository next to it:

```sh
sh ../qoax-agent-skills/scripts/adopt-repo.sh            # base and pull request skills
sh ../qoax-agent-skills/scripts/adopt-repo.sh --web      # also modern-web-guidance
sh ../qoax-agent-skills/scripts/adopt-repo.sh --extension  # also chrome-extensions
```

The script adds the five base skills and the nine pull request skills, the
`.gitattributes` line, the workflow pinned to the latest release,
`templates/claude-settings.json` and a section "Agent skills" in
`AGENTS.md`. It adds `!` lines for the new skills to a `.gitignore` that
ignores `/.agents/skills/*`. When `.github/dependabot.yml` allows only the
qoax-githooks action, the script allows this action too and updates the
comment of that entry. A folder in `.agents/skills` with no lock entry is a
skill of the repository: the new workflow allows it, it gets a link in
`.claude/skills` when it has none, and the new `AGENTS.md` section names it.
A repository that keeps its own copy of a skill names it
with `--skip NAME`. The script stops when it would replace such a copy, or when
the skills on main of this repository differ from the latest release. It does
not commit.

Lines that start with `NOTE:` name steps for a person: an `AGENTS.md` that
tells about the skills already, a missing `**Browser Support:**` line (see
"Web repositories") or a Dependabot allow list that the script cannot change.
The script does not install the skills bot (step 5).

To do the steps by hand, run this command in the root of the repository, on
a computer that has a `~/.claude` directory. Select only the skills that the
repository needs:

```sh
DISABLE_TELEMETRY=1 npx skills@1.7.3 add qoax-community/qoax-agent-skills \
  --skill asd-ste100 grill-me grilling writing-code-comments \
  -a claude-code codex gemini-cli -y
```

The CLI copies each skill to `.agents/skills/<name>`. Codex and Gemini CLI
read that folder. For Claude Code, the CLI adds a symbolic link
`.claude/skills/<name>`. Name more than one agent. With Claude Code only, the
CLI copies the skills into `.claude/skills` and does not write
`.agents/skills`.

Without `DISABLE_TELEMETRY=1`, the CLI sends usage data to skills.sh. Put it
in front of each skills CLI command, also in scripts and in `AGENTS.md`.

Then:

1. Add this line to `.gitattributes`, below any `* text` line. The file
   `templates/gitattributes` has the line with a comment. The "Line endings"
   section below tells why.

   ```gitattributes
   /.agents/skills/** -text
   ```

2. Commit `.gitattributes`, `.agents/skills`, `.claude/skills` and
   `skills-lock.json`. Do not edit the files in `.agents/skills`. Change the
   skill in this repository.
3. Copy `templates/agent-skills.yml` to `.github/workflows/`.
4. Pin the action to the commit of a release tag. Get the commit in a clone of
   this repository:

   ```sh
   git rev-parse 'vX.Y.Z^{commit}'
   ```

   Then write `uses: qoax-community/qoax-agent-skills@<commit> # vX.Y.Z` in
   both jobs.
5. Install the skills bot on the repository. The "Update pull requests"
   section tells how. The bot moves the skills and the pin of the action.
   Without the bot, and if `.github/dependabot.yml` has an `allow` list for
   `github-actions`, add this entry to it. Without the entry, Dependabot
   does not bump the pin of the action:

   ```yaml
   - dependency-name: "qoax-community/qoax-agent-skills"
   ```

6. In `AGENTS.md`, tell Windows users to clone with symbolic links. The
   "Symbolic links" section below gives the steps.

Commit the skills from this repository, also in a repository that does not
commit its other skills. A new clone, a Claude Code worktree or a cloud
session does not run a restore step. Claude Code then skips each link to a
missing folder and shows no message. Also, `experimental_install` takes each
skill from the main branch of its source, not the version in the lock.

To ignore only the other skills, put these lines in `.gitignore`. Add one `!`
line for each skill from this repository:

```gitignore
/.agents/skills/*
!/.agents/skills/asd-ste100/
!/.agents/skills/grill-me/
```

The other skills have lock entries, so the lock check accepts their folders
and needs no `allow` input. A restore step with `experimental_install` also
installs the committed skills again. When the main branch of this repository
has a newer skill, git then shows changes in `.agents/skills` and
`skills-lock.json`. Commit them as an update, or discard them.

### Web repositories

A repository with browser code also gets the `modern-web-guidance` skill. A
repository with a browser extension also gets `chrome-extensions`. Add the
skills with the same command:

```sh
DISABLE_TELEMETRY=1 npx skills@1.7.3 add qoax-community/qoax-agent-skills \
  --skill modern-web-guidance -a claude-code codex gemini-cli -y
```

For a browser extension, use `--skill modern-web-guidance chrome-extensions`.

The skill runs the `modern-web-guidance` CLI with npx. Each computer that
uses the skill needs Node 22 or later and access to registry.npmjs.org.

Then do these steps, in addition to the steps above:

1. In `AGENTS.md`, add a short "Web guidance" paragraph:
   - The skill needs Node 22 or later and access to registry.npmjs.org.
   - Use the version of the `modern-web-guidance` CLI that the skill names.
   - Do not run these commands of the `modern-web-guidance` CLI: `install`,
     `update`, `uninstall`, `set-baseline`, `set-allow-origin-trials` and
     `set-allow-volatile-features`.
   - Do not install a `modern-web-guidance` plugin from another marketplace
     for this repository.
2. In `AGENTS.md`, add a `**Browser Support:**` line that names the browsers
   or the Baseline target of the repository. Without it, the skill adds a
   fallback for each feature that is not Baseline Widely available.
3. In `.claude/settings.json`, turn off the plugin copies of the skill. The
   `@qoax` copy comes from the main branch of this repository, not from the
   lock. The other two copies run the `@latest` CLI with telemetry on:

   ```json
   {
     "enabledPlugins": {
       "modern-web-guidance@qoax": false,
       "modern-web-guidance@claude-plugins-official": false,
       "modern-web-guidance@googlechrome": false
     }
   }
   ```

   For a browser extension, also add `"chrome-extensions@qoax": false`. If
   the repository commits other skills from this repository, also turn off
   their plugins. The "Claude Code" section below gives the names.

### Pull request skills

Nine skills from `t3dotgg/tstack` are for pull request work. Some skills use
others, so add all nine together:

```sh
DISABLE_TELEMETRY=1 npx skills@1.7.3 add qoax-community/qoax-agent-skills \
  --skill babysit-pr council file-pr full-send full-stop leaving-pr-comments \
  modernize sol-loop takeover -a claude-code codex gemini-cli -y
```

Then merge `templates/claude-settings.json` into the repository's
`.claude/settings.json` and commit it. Its `skillOverrides` make eight of the
skills user-invoked only in Claude Code. `skillOverrides` does not reach
plugin skills, so the template also turns off the `qoax-agent-skills@qoax`
plugin in the repository. The repository has its own copies of the skills.

Eight skills are user-invoked only: `babysit-pr`, `council`, `file-pr`,
`full-send`, `full-stop`, `modernize`, `sol-loop` and `takeover`. The agent
does not start one because the words "full stop" or "council" are in a
message. A person starts one by name:

- Claude Code: `/file-pr`, or the T3 Code picker.
- Codex: `$file-pr`, or the skill picker.
- Other harnesses: the slash command, mention or picker that the harness
  has. There, words such as "use the file-pr skill" also work.

Claude Code and Codex hide these skills from the model, so a request in
plain words does not start them there. Each harness stops the skills in a
different way:

| Harness | What makes the skill user-invoked only |
| --- | --- |
| Claude Code | `skillOverrides` in the committed `.claude/settings.json` |
| Codex | `allow_implicit_invocation: false` in `agents/openai.yaml` |
| Other harnesses, for example Cursor, Copilot and OpenCode | only the "Invocation (local change)" section in `SKILL.md` |

The skills do not set `disable-model-invocation: true` in `SKILL.md`. In T3
Code, Antigravity cannot run a skill with that setting yet
([pingdotgg/t3code#39355](https://github.com/pingdotgg/t3code/pull/39355)).
`check-repo.mjs` keeps the three places the same. When one of these skills
uses another, it reads the other `SKILL.md` as a file from the folder next to
it, because a skill tool can refuse a user-invoked-only skill. A plain "open
a PR" request then does not start `file-pr`. The `github-templates` skill
still applies the organisation's template.

Know these points before you add them:

- The skills need an authenticated `gh`. `babysit-pr` runs
  `scripts/pr-wait` with Python 3: `python3 PATH`, or `py PATH` on Windows.
  The script reads the pull request with `gh`. It keeps its state in
  `~/.local/state/pr-wait/`, or in `%LOCALAPPDATA%\pr-wait\` on Windows. In
  T3 Code, `babysit-pr` uses T3 Code's own watcher and does not run the
  script.
- `council` needs models of three providers, and `sol-loop` needs GPT Sol.
  T3 Code starts them. A harness that cannot start them reports a blocker.
  `full-send` and `full-stop` use `sol-loop`, so they stop there too.
- The user-invoked-only skills stop in a CI job, when the `CI` or
  `GITHUB_ACTIONS` environment variable is set.
- `full-send` merges the pull request only when its merge gate passes
  (green checks, finished review bots, a current branch and its own proof)
  and a ruleset on the base branch requires an approving review and drops
  approvals older than the latest push. On GitHub Free, a private repository
  cannot have a ruleset. There, `full-send` stops with the pull request
  ready, as `full-stop` does. It uses test methods that
  a project file says to ask about first, but not computer use or browser
  automation unless the person allows them in their message. `full-stop` does
  the same work, but it never merges.
- `leaving-pr-comments` is not user-invoked only. It starts on each GitHub
  comment that an agent writes. It checks the comment for secrets and
  private details, and keeps it short and direct. In repositories owned by
  `qoax-community`, it adds no agent note. In other repositories, it adds the
  upstream note that names the model and the person.
- The Claude Code plugin `qoax-agent-skills@qoax` has the nine skills too. A
  person who installs the plugin gets all of them. `skillOverrides` does not
  reach plugin skills, so outside a repository that turns the plugin off,
  only the "Invocation (local change)" section stops the eight.
- Nothing checks yet that a repository merged `templates/claude-settings.json`.

### Symbolic links

Each `.claude/skills/<name>` is a symbolic link. Git makes the links only when
`core.symlinks` is `true`. Git for Windows sets it to `false` by default.
Then each link is a small text file, and Claude Code loads none of the skills.
The lock check in CI does not find this problem, because CI runs on Linux.

On Windows, turn on Developer Mode. Then clone with:

```sh
git clone -c core.symlinks=true URL
```

To repair a clone that has text files in place of the links, run these
commands in its root:

```sh
git config core.symlinks true
rm -r .claude/skills
git checkout -- .claude/skills
```

A zip download of the repository has the same problem on Windows, so use a
clone. To check a clone, run this command in a clone of this repository:

```sh
node scripts/check-skills-lock.mjs --root PATH --source qoax-community/qoax-agent-skills
```

### Line endings

Git for Windows sets `core.autocrlf` to `true` by default. Git then writes
text files with CRLF line endings. The skills CLI and the lock check take the
hash of the bytes in each skill file. With CRLF, the lock check fails with a
hash error, and `update` writes hashes that the CI check does not accept.

The `-text` attribute stops this change. A consumer repository sets it on
`.agents/skills` in step 1 of "Add the skills". This repository sets it on
`plugins/` and `upstream/`. The skills CLI clones this repository, so its
copies also keep LF line endings. The shell scripts of this repository also
keep LF, because `sh` stops at a CRLF line ending.

To repair a clone that has CRLF line endings in the skills, get the commit
with the `.gitattributes` line. Then run these commands in its root:

```sh
rm -r .agents/skills
git checkout -- .agents/skills
```

## Update a repository

The skills bot opens the update pull request. The "Update pull requests"
section below tells how it works. To update by hand, run this command in a
clone of this repository. `PATH` is the root of a clean clone of the
consumer repository:

```sh
sh scripts/update-skills.sh --root PATH --bump-pin
```

The script updates only the skills from this repository, also in a
repository that has skills from other sources. It installs the skills CLI from
`scripts/skills-cli/package-lock.json` into a cache folder, so an `.npmrc` in
the consumer cannot change the package. It runs the CLI with a scratch home
directory, so the computer needs no `~/.claude` directory. Then it makes sure
that only the skills, their links, `skills-lock.json` and the pin changed, and
runs the lock check. Commit the changes.

The plain skills CLI command also works:

```sh
DISABLE_TELEMETRY=1 npx skills@1.7.3 update -p -y
```

Run it on a computer that has a `~/.claude` directory. If the home directory
has no agent directory, the CLI writes to every agent that it knows, for
example `agent/skills`. Without skill names, it also updates the skills of
other sources. The CLI takes the skills from the main branch of this
repository. The lock records no commit.

The `update` command does not add a skill that is new in this repository. Use
`add` for a new skill. Commit the changes in `.agents/skills`,
`.claude/skills` and `skills-lock.json`.

The "Skills are current" job of `agent-skills.yml` runs once a week. It fails
when the main branch of this repository has a newer skill than the lock.

## Update pull requests

The skills bot opens one pull request in each consumer repository, as
Dependabot does for a dependency. A consumer is a repository where the
`qoax-skills-bot` GitHub App is installed and whose `skills-lock.json` has a
skill from this repository.

The bot runs from the private repository
[qoax-community/qoax-agent-skills-bot](https://github.com/qoax-community/qoax-agent-skills-bot),
so that its logs can name private repositories. That repository has the App
key. This repository has no App key, and no workflow here can start the bot
or take the name of a consumer. The bot runs the scripts of this repository
from a commit that its workflows pin: a change of the scripts here reaches
the bot only after a pull request in the bot repository moves that pin.

The "Update consumers" workflow of the bot runs:

- every six hours, when this repository has a release tag `vX.Y.Z` that the
  bot has not done yet;
- each Monday, for all consumers;
- by hand, with "dry-run" (on by default) and, as an option, one consumer.

In each consumer, the pull request does these things:

- It updates the skills from this repository to the head of `main` at the
  time of the run. It does not change the skills of other sources.
- It moves the pin of this action in `.github/workflows` to the latest
  release. This is the bump that Dependabot opens as its own pull request,
  so the bot closes that Dependabot pull request: only one whose branch
  names this action and a version up to the new pin, and that changes no
  other file. A pin line is the `uses:` key of a step or of a job. The bot
  reads the YAML structure to find it, so a `uses:` text in a comment, in a
  `run: |` block or in any other scalar stays as it is. Text after the
  version in the comment stays. A workflow file whose YAML the bot cannot
  read stays as it is.
- A skill that this repository no longer has goes: its folder, its link and
  its lock entry. The pull request names it as removed, and marks the change
  as breaking. When this repository no longer has any skill of the consumer,
  the bot changes nothing and reports the consumer as "manual": a person
  moves it to the new skills by hand.

The branch is `agent-skills/update`. Each run makes it again from the default
branch, with one `ci:` commit for the pin and one `chore:` commit for the
skills. The App is the author. When nothing changed and the pull request of
the bot is still open, the bot marks it as closed by the bot and closes it.
It does not delete the branch. The bot changes the title and the body of its
open pull request only when it pushes a new commit. The body says what the
run did: where the skills CLI ran, which checks ran, and which skills went.

To decline an update, close its pull request without a merge and keep the
branch. Each body ends with a hidden marker that names the update: the lock
entries of this repository and the pin. While the branch is there with the
last push of the bot, the bot does not open a pull request again for the
update of the newest closed pull request of the bot, and reports the
consumer as "declined". A pull request that the bot closed itself is no
decline. The next release or skill change is another update, and gets a new
pull request. To get a declined update back, reopen its pull request, or
delete the branch.

The checkout must be on the default branch of the consumer. The bot changes
the branch and the pull request only when both are its own:

- the open pull request on the branch has the App as author and the default
  branch as its base, and
- the tip of the branch is the last push of the App. The bot asks the
  repository activity API who pushed the tip. A person who pushes a commit
  with the name and the email of the bot is still a person there.

Else the bot leaves the branch and the pull request alone, and the run
reports the consumer as "held". To give the branch back to the bot, close
the pull request and delete the branch. The bot pushes with
`--force-with-lease`, so it does not overwrite a push that came after it read
the branch.

The App token makes the pull request, so the checks of the consumer run as
they do for a person. A pull request from `GITHUB_TOKEN` starts no workflow
run until a person approves it. `GITHUB_TOKEN` also cannot change a workflow
file, so it cannot move the pin.

### The two jobs

The skills CLI is third-party code. It never runs in a job that can read the
App key. Both jobs of "Update consumers" use the same commit of this
repository, the head of `main` that a first job reads with `git ls-remote`.

1. "Build the skills" has no environment and no secret. It checks out the
   pinned scripts and this repository at that commit. That input is public.
   `scripts/build-skills.sh` runs the pinned skills CLI on it. The CLI
   installs each skill into a scratch repository. The artifact has the skill
   folders and their lock entries, so it holds only public content. The job
   reads no consumer.
2. "Open the pull requests" has the environment `skills-bot` of the bot
   repository. It is the only job with the key, and it runs no third-party
   code. It checks out the pinned scripts and this repository at the same
   commit, with the full history and the tags, and stops when a checkout is
   at another commit. `scripts/update-consumers.sh` lists the repositories
   of the installations and, for each consumer, runs
   `scripts/publish-update.sh`:
   - It makes a token for that one repository with
     `scripts/app-token.mjs`: read-only in a dry run, and contents, pull
     requests and workflows write in a real run. Each token is revoked after
     use.
   - `scripts/apply-update.mjs` reads `build.json` of the artifact as data:
     it opens the file without following a link and parses it with
     `JSON.parse`. It compares each skill folder of the artifact with its own
     checkout of this repository, byte for byte, and copies it into
     `.agents/skills/NAME` with the file modes of the source. It writes
     `skillPath` and `computedHash` of each lock entry itself, and keeps the
     link `.claude/skills/NAME`. A skill that differs from the checkout
     stops the update of that consumer, also when its lock entry in the
     artifact has a matching hash.
   - `scripts/bump-action-pin.mjs` reads the latest release from the job's
     own full checkout of this repository: the highest `vX.Y.Z` tag whose
     commit is in the history of the run commit. A pre-release tag, a tag
     on another branch and a tag of a tree do not count. Then it moves the
     pin lines. After the change it reads the YAML structure again, and stops
     when a line other than a pin line changed.
   - `scripts/check-staged-update.mjs` reads the staged tree with
     `git diff --cached --no-renames --name-status -z`. Each path must be a
     file of an updated skill, its link, `skills-lock.json`, or a workflow
     file whose only change is a pin line. It compares each changed
     workflow file byte for byte with a copy that it makes again from the
     base. It refuses symbolic links and submodules in a skill, other file
     modes, a deleted workflow, and any other path. Each skill file must have
     the attribute `text` unset and no `ident`, `filter` or
     `working-tree-encoding`, so that a fresh clone has the same bytes. When
     git fails, the check fails. Then the lock check runs, local and against
     the checkout of this repository.
   - The script writes the commit messages, the title and the body itself,
     from the lock diff, the release tag and the source commit. It reads no
     text from the artifact.

The token goes to git only in the environment of each git command, not into
`.git/config` and not onto the command line. The log of the bot names each
consumer and its outcome: opened, updated, current, closed, none, held,
declined, manual or failed. The job summary gives the count of each outcome.
With `--only`, the run fails unless the named repository is a consumer: a
repository of the installations whose `skills-lock.json` is valid and has a
skill from this repository.

### Residual risk

The App can write the contents and the workflows of each consumer. A person
with the key can push a new branch to a consumer, with a workflow that runs
on `push` and reads the repository Actions secrets of that consumer. The
consumer ruleset below stops a change of the default branch without a
review, but it does not stop a push to another branch. Seven consumers keep
repository Actions secrets. Until
[qoax-community/qoax-infrastructure#145](https://github.com/qoax-community/qoax-infrastructure/issues/145)
moves them to OpenBao with GitHub OIDC, each of those secrets must be in an
environment that only the default branch can use (step 3 below). Keep the
key only in the environment of the bot repository, and rotate it at once
when someone else can know it.

### Set up the bot

This is the one setup order. Do the steps in this order: the protections
come before the App and its key. Run the commands in a clone of this
repository. An owner of qoax-community does steps 1 to 4 and 8; the
angel-penchev account does its part of steps 2 and 8. Variables:

```sh
S=repos/qoax-community/qoax-agent-skills
B=repos/qoax-community/qoax-agent-skills-bot
```

1. **Protect the bot repository.** Give write access to
   qoax-agent-skills-bot to as few people as you can: a person who can
   change its `main` can use the key. Add a ruleset on its default branch,
   and make a new environment `skills-bot` there that only `main` can use.
   The environment is new, so no old workflow run can use it. On GitHub
   Team, a private repository cannot have required reviewers on an
   environment. Set `required_approving_review_count` to 1 when a second
   person can review.

   ```sh
   gh api --method POST "$B/rulesets" --input - <<'JSON'
   {"name":"Protect main","target":"branch","enforcement":"active","bypass_actors":[],
    "conditions":{"ref_name":{"include":["~DEFAULT_BRANCH"],"exclude":[]}},
    "rules":[{"type":"deletion"},{"type":"non_fast_forward"},
     {"type":"pull_request","parameters":{"required_approving_review_count":0,"dismiss_stale_reviews_on_push":true,
      "require_code_owner_review":false,"require_last_push_approval":false,"required_review_thread_resolution":false}}]}
   JSON
   gh api --method PUT "$B/environments/skills-bot" --input - <<<'{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'
   gh api --method POST "$B/environments/skills-bot/deployment-branch-policies" -f name=main -f type=branch
   gh api "$B/environments/skills-bot/deployment-branch-policies" --jq '.branch_policies[] | [.name, .type]'   # expect main, branch
   ```

2. **Protect the default branch of each consumer.** The ruleset needs one
   approval, dismisses an approval after a new push, needs the approval of a
   person other than the last pusher, and blocks force pushes and deletes.
   It has no bypass actor. The App cannot approve its own pull request, and
   after a push of the App, an approval must come from someone else. List
   the consumers of qoax-community, then make one organisation ruleset for
   them (GitHub Team has organisation rulesets):

   ```sh
   gh api --paginate 'orgs/qoax-community/repos?per_page=100' --jq '.[] | select(.archived | not) | .name' |
     while read -r name; do
       gh api "repos/qoax-community/$name/contents/skills-lock.json" -H 'Accept: application/vnd.github.raw' 2>/dev/null |
         jq -e 'any(.skills[]?; .source == "qoax-community/qoax-agent-skills")' >/dev/null && echo "$name"
     done | grep -vx -e qoax-agent-skills -e qoax-agent-skills-bot >consumers.txt
   jq -R . consumers.txt | jq -s '{
     name: "Require a review", target: "branch", enforcement: "active", bypass_actors: [],
     conditions: {ref_name: {include: ["~DEFAULT_BRANCH"], exclude: []},
                  repository_name: {include: ., exclude: [], protected: true}},
     rules: [{type: "deletion"}, {type: "non_fast_forward"},
       {type: "pull_request", parameters: {required_approving_review_count: 1, dismiss_stale_reviews_on_push: true,
         require_code_owner_review: false, require_last_push_approval: true, required_review_thread_resolution: false}}]
   }' >consumer-ruleset.json
   gh api --method POST orgs/qoax-community/rulesets --input consumer-ruleset.json
   ```

   For the two consumers of angel-penchev, the same rules as a ruleset of
   each repository:

   ```sh
   jq 'del(.conditions.repository_name)' consumer-ruleset.json >repo-ruleset.json
   for repo in angel-penchev/servacho-infrastructure angel-penchev/infrastructure-reusables; do
     gh api --method POST "repos/$repo/rulesets" --input repo-ruleset.json
   done
   ```

   The test with the App comes in step 9.
3. **Limit the repository secrets of the consumers.** For each consumer with
   repository Actions secrets (seven when this was written, see
   qoax-infrastructure#145), move each secret into an environment whose
   deployment branch policy allows only the default branch, and name that
   environment in the jobs that need it. List them with:

   ```sh
   while read -r name; do
     n=$(gh api "repos/qoax-community/$name/actions/secrets" --jq .total_count)
     [ "$n" = 0 ] || echo "$name $n"
   done <consumers.txt
   ```

4. **Require commit pins of actions** in this repository and in the bot
   repository:

   ```sh
   for r in "$S" "$B"; do
     gh api --method PUT "$r/actions/permissions" --input - <<<'{"enabled":true,"allowed_actions":"all","sha_pinning_required":true}'
     gh api "$r/actions/permissions" --jq .sha_pinning_required   # expect true
   done
   ```

5. **Delete the old runs and the old environment here.** A re-run uses the
   workflow file of the old run, and in the old files the job with the key
   ran in this repository. There are five runs of "Update consumers" and four
   of "Bump modern-web-guidance". Then delete the environment `skills-bot`
   of this repository. Do this before the merge in step 6, while the
   workflow names still resolve:

   ```sh
   for wf in update-consumers.yml bump-modern-web-guidance.yml; do
     gh run list -R qoax-community/qoax-agent-skills --workflow "$wf" -L 200 --json databaseId --jq '.[].databaseId' |
       xargs -n1 gh run delete -R qoax-community/qoax-agent-skills
   done
   gh api --method DELETE "$S/environments/skills-bot"
   ```

6. **Merge** pull request #18 of this repository. Close #16 and #17: #18
   has the parts of them that are still valid.
7. **Make a release** of the merge commit, as "Releases" tells (the next
   minor release, because `action.yml` has a new input). Then merge the
   workflows of the bot repository (its first pull request). If the merge
   of step 6 made a commit other than the commit that `SCRIPTS_COMMIT` in
   the two bot workflows names, first move `SCRIPTS_COMMIT` to the merge
   commit in that pull request. The environment of step 1 must be there
   before a bot workflow runs: a job that names a missing environment makes
   it, with no branch policy.
8. **Make the GitHub App** in the qoax-community organisation settings:
   - Name: `qoax-skills-bot`. Homepage URL: this repository.
   - Webhook: off.
   - Repository permissions: Contents, Pull requests and Workflows, each
     "Read and write". Metadata stays "Read-only". No other permission and
     no event.
   - Where the App can be installed: "Any account". The personal account
     angel-penchev has consumers too, and a private App can only go on the
     account that owns it.

   Copy the Client ID from the settings page of the App (it starts with
   `Iv`). When the App comes from a manifest, the conversion response can
   have `client_id: null`: then also copy it from that page. Install the App
   on qoax-community with "Only select repositories": the repositories in
   `consumers.txt`, and qoax-agent-skills for the modern-web-guidance bump.
   Install it on angel-penchev with its two consumers. The scripts refuse an
   installation on "All repositories". The selection is the list of
   consumers. Then select "Generate a private key" and keep the file
   `key.pem` for step 9 only.
9. **Test the consumer ruleset with the App, then store the key.** Make a
   scratch repository SCRATCH in qoax-community with a README, add the
   ruleset of step 2 to it, and install the App on it. With the key file on
   your computer:

   ```sh
   gh api --method POST repos/qoax-community/SCRATCH/rulesets --input repo-ruleset.json
   export SKILLS_BOT_CLIENT_ID=CLIENT_ID SKILLS_BOT_PRIVATE_KEY="$(cat key.pem)"
   T=$(node scripts/app-token.mjs token --owner qoax-community --repo SCRATCH contents=write pull_requests=write)
   git clone https://github.com/qoax-community/SCRATCH.git /tmp/scratch && cd /tmp/scratch
   git switch -c app-test && echo test >>README.md && git commit -qam "test: app push"
   git -c http.extraheader="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$T" | base64)" push -q origin app-test
   GH_TOKEN=$T gh pr create --title "test: app pull request" --body test --head app-test
   GH_TOKEN=$T gh pr review app-test --approve   # expect a refusal: the author cannot approve
   GH_TOKEN=$T gh pr merge app-test --merge      # expect a refusal: the ruleset needs a review
   ```

   Then open a pull request as a person, push one more commit to it with the
   App token, approve it with the App token, and try the merge as the
   person. The merge must fail: the App pushed last, so its approval does
   not count. Revoke the token
   (`GH_TOKEN=$T node scripts/app-token.mjs revoke`), delete the scratch
   repository and remove it from the installation. Then store the key and
   the Client ID in the environment of the bot repository only, and delete
   the key file:

   ```sh
   gh secret set SKILLS_BOT_PRIVATE_KEY --env skills-bot -R qoax-community/qoax-agent-skills-bot <key.pem
   gh variable set SKILLS_BOT_CLIENT_ID --env skills-bot -R qoax-community/qoax-agent-skills-bot --body CLIENT_ID
   rm -P key.pem; unset SKILLS_BOT_PRIVATE_KEY
   gh api "$B/environments/skills-bot/secrets" --jq '.secrets[].name'   # expect SKILLS_BOT_PRIVATE_KEY
   ```

10. **Dry run for one consumer.** A dry run uses read-only tokens, pushes
    nothing and opens no pull request. Read the log: it names the consumer
    and the outcome.

    ```sh
    gh workflow run update-consumers.yml -R qoax-community/qoax-agent-skills-bot --ref main \
      -f dry-run=true -f consumer=angel-penchev/servacho-infrastructure
    ```

11. **Dry run for all consumers.** The same command without `consumer`. It
    tests the repository list of the App: expect each consumer with an
    outcome and no "failed".
12. **One real pull request.** Run it with `-f dry-run=false` and one
    consumer. Check the pull request: the author is `qoax-skills-bot[bot]`,
    the checks of the consumer ran, and the ruleset asks for a review.
13. **Widen.** Run it with `-f dry-run=false` and no consumer. Then turn on
    the schedules of the bot: until this variable is `true`, a scheduled
    run does nothing.

    ```sh
    gh variable set SKILLS_BOT_ENABLED -R qoax-community/qoax-agent-skills-bot --body true
    ```

    The bump of modern-web-guidance runs from the bot repository too ("Bump
    modern-web-guidance"). Test it with
    `gh workflow run bump-modern-web-guidance.yml -R qoax-community/qoax-agent-skills-bot --ref main -f dry-run=true`.

To add a consumer, install the App on it and add it to the consumer
ruleset. To stop the bot in one repository, remove the repository from the
installation. The bot workflow names the owners in `OWNERS`. When a consumer
has a new owner, add the owner there and install the App on it. To stop the
bot everywhere, set `SKILLS_BOT_ENABLED` to `false` and remove the key from
the environment.

### Rotate the key

Rotate the key at once when it can be known to someone else, and else once a
year:

1. In the settings of the App, select "Generate a private key". GitHub keeps
   the old key, so the bot works during the change.
2. Set the new key in the environment of the bot repository, as step 9 of
   "Set up the bot" tells.
3. Run "Update consumers" of the bot with "dry-run" on. It must pass.
4. In the settings of the App, delete the old key. Delete the key file.
5. When the key was known to someone else, also read the audit log of the
   organisation and the pull requests and pushes of `qoax-skills-bot[bot]`
   since the leak, also on branches other than the default branch, and the
   workflow runs of the consumers that read secrets.

To run the scripts on a computer, give `update-consumers.sh` the arguments
of the workflow, with `SKILLS_BOT_CLIENT_ID` and `SKILLS_BOT_PRIVATE_KEY` in
the environment, and `--dry-run` first.

### Without the App

A repository can run the update itself with its own `GITHUB_TOKEN`. Add this
job to its `agent-skills.yml`:

```yaml
  update:
    name: Update the skills
    if: github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
    steps:
      - uses: actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09 # v5.1.0
        with:
          persist-credentials: false
      - uses: qoax-community/qoax-agent-skills@<commit> # vX.Y.Z
        with:
          update: "true"
```

Then:

1. In Settings > Actions > General of the repository, turn on "Allow GitHub
   Actions to create and approve pull requests".
2. On each update pull request, select "Approve workflows to run" in the
   merge box.
3. Keep the Dependabot bump of this action. Leave `bump-pin` off, because
   `GITHUB_TOKEN` cannot change a workflow file.

In this mode, `scripts/update-pr.sh` clones the main branch of this
repository (the full history, with file content only for the checkout), runs `build-skills.sh` in a subshell without the token, and then
runs `publish-update.sh` with the same checks as the central bot. But the
skills CLI runs in the same job as the token, and a process of the same job
can read it. The token can write only to this one repository. With the token
of an App, set the `bot-login` input to `SLUG[bot]`.

## Skills from other sources

A repository can also add skills straight from another source, for example
`shadcn` from `shadcn/ui`. The default check reads only the lock entries of
this repository. With the `other-sources` input, the action also checks the
other entries:

- `report`: each finding is a warning in the job and in the job summary.
  The job does not fail. The template uses it in "Skills are current".
- `fail`: each finding fails the job.
- `off`: the action does not read them. This is the default.

In "Skills match the lock", the action compares each copy in the repository
with the lock. It reads `.agents/skills/<name>`, or a real folder
`.claude/skills/<name>`. It does not check a skill that the repository does
not commit, for example one that a bootstrap step installs. In "Skills are
current", the action clones the skill folders of each other GitHub source,
with no history, and compares them with the lock.

The update bot does not change these skills. To update one, read the
upstream change, then run:

```sh
DISABLE_TELEMETRY=1 npx skills@1.7.3 update -p -y NAME
```

## Change a skill

- A Qoax skill: change it in `plugins/` and open a pull request.
- A third-party skill: do not edit the copied files.
  1. Run `node scripts/sync-upstream.mjs check`. It shows each skill whose
     upstream folder changed, and then exits with status 3. A change of a
     source with `"check": "report"` in `upstream/sources.json` does not
     give status 3. Use it for an upstream that releases more often than we
     update the pin. The "Upstream skills" workflow runs the check each
     Monday and writes the result to its job summary.
  2. Run `node scripts/sync-upstream.mjs pull NAME COMMIT`. It copies the
     files in `"files"` and the licence, applies the patches and the
     transform, and updates `upstream/sources.json`.
  3. For a local change, add a patch to `upstream/patches/NAME/` and its
     file name to `"patches"`. Then run `pull` again. For a skill that
     changes often upstream, use a transform: a script in
     `upstream/transforms/` that finds each anchor in the text. Put its name
     in `"transform"`.
  4. Run `node scripts/sync-upstream.mjs verify`. It builds each skill again
     at its pinned commit and compares it with `plugins/`.
- Before a pull request, run `node scripts/check-repo.mjs`,
  `sh scripts/self-test.sh` and `bash scripts/test-update-pr.sh`. The
  self-test installs every skill with the skills CLI and compares the
  hashes. The update test runs the bot on a scratch repository with a fake
  `gh` and a fake App API, and tries the attacks that the checks must stop.
  It needs bash 4 or later and `jq`.
- After the merge, make a release as "Releases" tells.

### Update modern-web-guidance

Upstream releases the `modern-web-guidance` and `chrome-extensions` skills
almost each week. The "Bump modern-web-guidance" workflow of the skills bot
in qoax-community/qoax-agent-skills-bot moves the pin at most once in 28
days. The "Check modern-web-guidance" workflow of this repository runs the
same gates and checks each Monday and by hand, with no key and no push, so
that everyone can read the results.

Do not let the pin get older than 60 days. The age counts from the date at
the start of the `--skill-version` value in `SKILL.md`. The pinned CLI has
the same skill version and shows no warning. But an agent can run a newer
CLI, for example the `@latest` form from a guide. After 60 days, that CLI
tells the agent to make the user update the skill. For 1.0.1, the skill
version starts with `2026_11_10`, so update before 2027-01-09.

The bump workflow of the bot runs each Monday and by hand:

1. `scripts/bump-mwg.mjs` takes the newest release that npm published at
   least 14 days before. This is the rule of the organisation, and the
   script refuses a shorter cooldown. npm lets a publisher unpublish a
   version in its first 72 hours. The script never goes to a version older
   than the pin, also when a person names the version.
2. The script examines the npm package of the release. It does not run the
   package. Each gate must pass:
   - The package has no dependencies and no scripts.
   - The tarball has the integrity that npm gives.
   - `npm audit signatures` verifies the registry signature and the
     attestation.
   - The provenance names `GoogleChrome/modern-web-guidance-src` and its
     `.github/workflows/publish.yml`.
   - `skill-version.txt` in the package is the same as `--skill-version` in
     the upstream `SKILL.md`.
   - The upstream commit has no `NOTICE` file.
3. The script writes the release to `upstream/sources.json` and copies the
   two skills again. The transform `upstream/transforms/modern-web-guidance.mjs`
   makes the local changes. When an anchor of the transform is not in the
   upstream text, the job fails. Then change the transform by hand.
4. The script changes the commit, the version, the integrity and the dates
   in this README. Then the job runs `check-repo.mjs`,
   `sync-upstream.mjs verify` and `self-test.sh`. The job summary has the
   gate results and a report of the npm package change: the files, the
   size, new hosts in the code, and calls such as `child_process` and
   `fetch`. Steps 1 to 4 run in the "Prepare the bump" job, which has no
   key. It runs `bump-mwg.mjs` from the pinned scripts of the bot on a clone
   of `main`. It gives three values to the next job: the version, the
   upstream commit of its tag and the npm integrity that the gates checked.
5. The "Open the pull request" job has the key, a token for this repository
   only (read-only in a dry run), and runs no npm command and no code of
   the clone of `main`. `scripts/publish-mwg.sh` of the pinned scripts makes
   the change again with `bump-mwg.mjs --apply-only`. That checks the age
   and the version again, that npm still has the version, that the tag still
   names the same commit and npm still gives the same integrity, and that the
   registry metadata has no dependencies and no scripts. It reads the npm
   registry with `fetch`. It does not run the other gates and checks again;
   the body says which ran where. It checks that only the two plugins,
   `upstream/sources.json` and this README changed, and writes the texts
   itself. Then the bot opens the pull request on the branch
   `upstream/modern-web-guidance`. The body links the prepare job. CI runs
   the checks of this repository on the pull request.
6. A person reads the `SKILL.md` diff and the report, and merges.
7. After the merge, "Release after a bump" names the next patch release. It
   does not make the tag: its job summary gives the commands, and it opens
   an issue "Make the release vX.Y.Z" with them. An organisation admin runs
   them, as "Releases" tells. The tag starts "Release", and the bot finds
   the new tag and opens an update pull request in each web repository.

To bump to one version, run the bot workflow by hand and give the version.
The version must be newer than the pin and at least 14 days old. "force"
bumps also when the pin is less than 28 days old. "dry-run" is on by
default.

To bump on a computer, run this command in a clean clone. Then commit and
open a pull request:

```sh
node scripts/bump-mwg.mjs --version X.Y.Z --force
```

With `--check-only`, the script runs only the gates and changes nothing.

### Stop or remove modern-web-guidance

Use these steps when a CLI release is bad or the skill must go:

- **Stop the CLI in one repository at once.** Add this line to the "Web
  guidance" text of its `AGENTS.md`: "Do not run the `modern-web-guidance`
  CLI." Agents read it when a session starts.
- **Stop the CLI everywhere.** Change the transform so that `SKILL.md` tells
  agents not to run the CLI. Make a release, then update each web
  repository.
- **Remove the skill.** Delete the plugin and its source here, and make a
  release. In each web repository, run
  `DISABLE_TELEMETRY=1 npx skills@1.7.3 remove modern-web-guidance -y` and
  remove the "Web guidance" text. Until that pull request merges, the
  "Skills are current" job of the repository fails and names the `remove`
  command.
- **One person.** A person can tell the agent not to use the skill in a
  session. No permanent personal opt-out is tested.

An npm version cannot change after its publish. But the publisher can
unpublish a version in the first 72 hours. Pin a version only when it is
older than 72 hours.

## Releases

A release is an annotated tag `vX.Y.Z` on `main`. Make a release after each
merge that changes `plugins/`, `action.yml` or
`scripts/check-skills-lock.mjs`. The ruleset "Only admins create release
tags" lets only organisation admins make a `v*` tag. No workflow makes a
tag: GitHub Actions cannot be a bypass actor of the ruleset, and a bypass
for the App would let the App key make release tags. An organisation admin
runs:

```sh
git fetch origin
git tag -a vX.Y.Z -m vX.Y.Z COMMIT
git push origin refs/tags/vX.Y.Z
```

After a modern-web-guidance bump, the job summary of "Release after a bump"
gives these commands with the next tag and the commit
(`scripts/release-commands.sh`). A person runs them in a shell, so the
script refuses a release in `upstream/sources.json` that is not `vX.Y.Z`,
and `check-repo.mjs` fails on one too. A pre-release tag does not count as
the latest tag. A pre-release tag on the bump commit does not stop the
commands. "Release after a bump" also opens an issue "Make the release
vX.Y.Z" with the commands, once for each tag. The tag push starts
the release workflow, which makes the GitHub release, with notes from the
merged pull requests. The skills bot in qoax-community/qoax-agent-skills-bot
looks for a new release tag every six hours, then opens the update pull
requests. To start it at once, run "Update consumers" there by hand. If the
release workflow does not start, run it by hand:

```sh
gh workflow run release.yml -R qoax-community/qoax-agent-skills --ref main -f tag=vX.Y.Z
```

Consumers pin the action by the commit of the tag, not by the tag name. Do not
move or delete a tag after you push it. The skills CLI does not read the tags.

## Claude Code

This repository is also a Claude Code plugin marketplace with the name
`qoax`:

```sh
claude plugin marketplace add qoax-community/qoax-agent-skills
claude plugin install asd-ste100@qoax
claude plugin install qoax-agent-skills@qoax
claude plugin install modern-web-guidance@qoax
```

Install `chrome-extensions@qoax` only for work on browser extensions.

Anthropic's `claude-plugins-official` marketplace and Google's `googlechrome`
marketplace also have a `modern-web-guidance` plugin. Those copies run the
`@latest` CLI with telemetry on. Use `modern-web-guidance@qoax`. If you have
one of the other copies, uninstall it:

```sh
claude plugin uninstall modern-web-guidance@claude-plugins-official
claude plugin uninstall modern-web-guidance@googlechrome
```

The plugin manifests have no `version`. Claude Code then uses the commit as
the version, and each change gets to the users.

Do not use the plugins in a repository that has the skills in
`.claude/skills`. There, Claude Code loads two copies of each skill: the
copy in the repository and the plugin copy, for example
`asd-ste100:asd-ste100`. The plugin copy comes from the main branch, so it can
be different from the copy that `skills-lock.json` pins. To use only the copy
in the repository, disable the plugins in its `.claude/settings.json`:

```json
{
  "enabledPlugins": {
    "asd-ste100@qoax": false,
    "qoax-agent-skills@qoax": false,
    "modern-web-guidance@qoax": false,
    "chrome-extensions@qoax": false
  }
}
```

## claude.ai

This repository has no claude.ai upload. The skills reach agents in two ways:

- the copies in each repository, which the skills CLI adds and the lock pins
- the `qoax` marketplace for Claude Code

claude.ai organisation sync accepts only a private marketplace repository, and
this repository is public. An upload also syncs into the Claude desktop app,
next to the copies in each repository. Then the agent has two copies of each
skill, and a repository cannot turn off the uploaded copy.

Remove the old uploads of `asd-ste100` and `qoax-agent-skills` from the
claude.ai organisation settings and from your personal uploads.

## Commit messages

The `commit-msg` hook from
[qoax-githooks](https://github.com/qoax-community/qoax-githooks) checks each
commit message. `.githooks/commit-msg` is a tracked copy of that hook. Run
this command once after a clone:

```sh
sh scripts/setup-hooks.sh
```

It sets `core.hooksPath` to `.githooks`. The commit-conventions workflow pins
a release of qoax-githooks by commit. On each pull request, it runs the same
check and compares the copy with the hook of that release. When a Dependabot
bump changes the hook, the bump pull request must also sync the copy. The
[qoax-githooks README](https://github.com/qoax-community/qoax-githooks#readme)
gives the details.
