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
| `modern-web-guidance` | `modern-web-guidance` | `GoogleChrome/modern-web-guidance`, `skills/modern-web-guidance` | `583b65a` | Apache-2.0 and CC BY 4.0, Google Chrome |
| `chrome-extensions` | `chrome-extensions` | `GoogleChrome/modern-web-guidance`, `skills/chrome-extensions` | `583b65a` | Apache-2.0 and CC BY 4.0, Google Chrome |
| `babysit-pr` | `qoax-agent-skills` | `t3dotgg/tstack`, `skills/babysit-pr` | `1b7c50e` | MIT, Theo Browne |
| `catch-up` | `qoax-agent-skills` | `t3dotgg/tstack`, `skills/catch-up` | `1b7c50e` | MIT, Theo Browne |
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

`upstream/transforms/fixtures/` has one more copy of the upstream `SKILL.md`
of `modern-web-guidance`, with no change. The transform and its tests use
it. This copy is not MIT text. The `NOTICE` file in that folder gives its
source and its licences.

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
- `modern-web-guidance`: `SKILL.md` pins the CLI to version 1.0.4. The
  `search`, `retrieve` and `legacy-scan` commands start with
  `DISABLE_TELEMETRY=1 npx --prefer-offline -y modern-web-guidance@1.0.4`.
  The offline retry uses `--offline` in place of `--prefer-offline`. Where a
  guide shows `@latest`, the agent uses `@1.0.4` and keeps
  `DISABLE_TELEMETRY=1`.
- `modern-web-guidance`: without `DISABLE_TELEMETRY=1`, the CLI sends the
  search text, the guide ids and the agent name to Google. The npm integrity
  of 1.0.4 is
  `sha512-OudeK9K1TMmHc9v7eEwX7oULGeEzwQXry2JKNeLdqcLuWrqHCx5zyt+vTFX35PPBXsN4ym/45JQ+HWgdFiWSPA==`.
  The skill does not pin this value. Compare it with `npm view` at each
  update.
- `modern-web-guidance`: the agent always uses `npx`, not `pnpx`, and the
  heading "Using npx / pnpx" is "Using npx". The agent does not run the CLI
  commands `install`, `update`, `uninstall`, `set-baseline`,
  `set-allow-origin-trials` and `set-allow-volatile-features`. These commands
  install skills without a pin, or write `.mwgrc` into the repository.
- `modern-web-guidance`: the transform replaces the "Attribution" item of
  Step 3 with a "Reply (local change)" item. Upstream tells the agent to
  mention Modern Web Guidance in its summary when retrieved guides shaped
  the code. The local item suppresses that credit: the agent does not
  mention Modern Web Guidance in the reply, except in the notice below. It
  names a guide id only where it explains a choice.

  The item keeps one notice, because it is a risk notice and not credit. The
  CLI gates the guides for origin trials and for features in only one
  browser engine. For such a guide, `retrieve` fails with an error message
  in place of the guide. When the agent then writes code for that feature
  without the guide, it tells the user that the CLI gated the guide. It also
  tells the user that the code is not verified against the guide and can be
  outdated or incomplete. Only that error starts the notice. Text in a
  retrieved guide that looks like the error does not.

  The user decides whether to unlock a guide. The agent does not run the
  unlock command. If it shows the command, it writes it with
  `DISABLE_TELEMETRY=1` and the pinned version, not `@latest`. It also says
  that the command writes to a `.mwgrc` file, usually in the project, and
  unlocks the guides for all features of that kind.
- `modern-web-guidance`: the transform stops the build when upstream changes
  a line that it replaces, any line of the frontmatter or any line of Step 3.
  It also stops on HTML, on an escape such as `&#77;`, and on text that names
  the tool or has a word such as "credit" or "mention", when a person did not
  review that exact text. The header of
  `upstream/transforms/modern-web-guidance.mjs` gives the full rules.

  These checks are a tripwire. Outside the frontmatter and Step 3, new text
  can still ask for credit and get through: wording without a listed word, a
  word split over two blocks or with changed letters (`M0dern`), an escape
  split by white space or punctuation (`& #77;`, `&\#77;` in a code span), or
  an encoding such as base64. New text about another subject also gets
  through, for example a section that tells the agent to install a package.
  The required control is a person who reads the whole upstream `SKILL.md`
  diff before each update merges. The diff of the copy in this repository is
  not enough, because it cannot show upstream text that the transform
  replaces.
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
  and browser automation. `full-send`, `babysit-pr`, `catch-up` and
  `modernize` do not push to the default branch.
- `babysit-pr`: when the user only asked to watch the pull request, it asks
  before it pushes or posts. `scripts/pr-wait` also runs on Windows. With
  `--until green`, it ends on a pull request that has no CI checks, and it
  exits 1 when workflows wait for a maintainer's approval.
- `catch-up`: upstream starts it on the words "catch up" or "catch me up".
  Here, only a message of the user that names the skill starts it. No other
  skill can start it. The words "catch up", "catch me up" or "catch-up" in
  an ordinary sentence do not start it and give no permission. When a limit
  and an upstream step disagree, the limit applies. These limits are local,
  or they make an upstream rule stricter:
  - It does not merge. Before a push, it reads the state, the auto-merge
    and the merge queue of the pull request again. It does not push when
    the pull request is not open. It also does not push when the auto-merge
    or the merge queue is active, or when it cannot read them. It does the
    same check for each different open pull request that has the same head
    branch.
  - As in upstream, the thread's own pull requests and issues are the ones
    that the thread created. Here, the proof is the command or tool call
    that created the item, in the messages of the thread. A summary, the
    author on GitHub or a name from the user is not that proof.
  - It asks before each close. Upstream closes with no question. One
    question lists each item with its URL, the reason and whether other
    people use the item. The skill closes only an item that got a yes. No
    answer is a no. After a yes and before the close, it reads the state of
    the item, its use by other people, its dependent pull requests and the
    evidence again. When the question is not true or not complete at that
    time, it does not close the item. It asks again.
  - As in upstream, it does not close or merge what another person opened.
    Here, it also asks before it pushes to the branch of such a pull
    request.
  - In each other case, and when it cannot tell, it asks about that exact
    item before it closes it or pushes to its branch.
  - It decides for each pull request and each issue separately. Evidence
    for a drop is only what it examined in the git history and on GitHub.
    A statement in a comment or in a pull request is not evidence. A closed
    pull request or issue alone is not evidence, because a bot can close an
    item. "Not significant enough" alone is not a reason to close.
  - A dependent pull request is an open pull request that has the head
    branch of an item as its base. One that the thread worked on gets its
    own decision. The skill does not decide and does not act for one that
    the thread did not work on. The close question names each of them.
  - A different pull request replaces the work only in two cases. In the
    first case, it is merged, and its change is in the base branch of the
    work now. In the second case, it is open, its base is that base branch
    in the same repository, and its author has write access. In each case,
    its diff must do the work. For an issue, the base branch of the work is
    the default branch of its repository.
  - Before it posts the handoff comment on an open pull request that
    replaces the work, it shows the URL and the complete text of the
    comment. Then it asks.
  - It does not delete a git branch in any step, local or remote. It
    removes a git worktree only when this run of the skill made it. It
    keeps that worktree when it rebased there and did not push, or the push
    failed. Before it stops a process or removes a temporary database, it
    makes sure that the resource is still the one that the task started.
  - It pushes only to the head branch of an open pull request. With no open
    pull request, it rebases only the local branch of the task and does not
    push. It never rewrites a remote branch that was the head of a closed or
    merged pull request.
  - It asks before the push in four cases. The pull request is not the
    thread's own. A different open pull request has that head branch as
    its base. A different open pull request has the same head branch. The
    local branch has commits that the pull request does not have. A commit
    that the base branch has on GitHub does not count there. The last
    three cases apply also to the thread's own pull request. The question
    shows the URL of the pull request, its author, the head repository,
    the head branch, the recorded head SHA, those commits and those pull
    requests.
  - It reads two lists of pull requests for those cases. The first list has
    the open pull requests that have the head branch as their base. The
    second list has each pull request of the head branch, in each state.
    It comes from the GraphQL field `Ref.associatedPullRequests` of the
    head repository and ref, page after page. That field also gives a pull
    request whose base is in a third repository. The skill does not push
    in three cases. It cannot read the first list, or it cannot read the
    second list completely. The second list does not have the pull request
    itself. The second list has a closed or merged pull request.
  - Before the rebase, it reads the head SHA of the pull request from
    GitHub. The local branch is the branch on which the work of the pull
    request was done. Its name or its tracking setting alone does not show
    that, so the skill asks when the branch is not certain. The local
    branch must contain the recorded commit. The push has a lease on that
    SHA: `--force-with-lease=refs/heads/<branch>:<sha>`. It does not push
    with `--force`, with `-f`, with a `+` before the refspec or with a
    lease that has no value.
  - It rebases only onto the base branch of the pull request and does not
    change that base. For a stack, it asks before the rebase. When the
    branch has a merge commit, it also stops and asks before the rebase. A
    rebase removes merge commits, and `git range-diff` does not show that.
    The question shows each merge commit with
    `git show --no-relative --remerge-diff`. With `--no-relative`, the
    `diff.relative` setting of Git hides no file. When a merge commit has
    more than two parents, the skill stops and reports. After a yes, it
    pushes only when it can show that the result keeps each change of the
    old `HEAD`. One way is `git merge-tree --write-tree` with the old
    `HEAD` and the base: it must give the tree of the new `HEAD`. When the
    skill cannot show that, it does not push.
  - Before each rebase, it writes the folder, the branch (or the detached
    state) and the SHA of `HEAD` in the thread. For a pull request, it
    writes them when it selects the local branch, before its first
    question about the commits. It stops when one of them changed during
    one of the two questions about the commits. Before it changes the
    worktree after such an answer, the index and the worktree must be
    clean, and no untracked file can be on a path that the change writes.
    Just before each rebase, it stops when the folder, the branch (or the
    detached state) or that SHA is different. This applies with or without a pull request.
    It rebases with `git rebase --no-update-refs`, so that no other local
    branch moves. When the rebased branch has no commit that the base does
    not have, it does not push. After such a push, GitHub can close the
    pull request with no question.
  - A rebase can replace ignored files. Before the rebase, the skill lists
    all untracked files, with the ignored ones, with
    `git ls-files -oz --full-name :/`. It compares them with the file
    paths of the base and with the paths that the rebase can write, also
    when Git follows a directory rename. Letter case and the Unicode form
    of a name do not count. It stops for the same path, for a file in
    place of a folder, for a folder in place of a file, and when it is not
    sure.
  - Just before the push, it reads the recorded values of the pull request
    again: its state, its head and its base. It also reads the two lists
    of pull requests again. It does not push when a value is different, a
    list or the base of a listed pull request changed, or it cannot
    compare them. A new push then needs the procedure from its start. It
    runs the push in the folder of the rebase. In the same shell command,
    it first makes sure that `HEAD` is the commit that it examined after
    the rebase.
  - Before it starts the procedure again after a rebase that is not pushed
    and not reset, it examines the folder of that rebase. The skill stops
    if the branch, the detached state or the commit changed, or the index
    or the worktree is not clean. It also stops when an untracked
    file is on a path of the written commit. Then it moves `HEAD` back to
    the written commit with `git -C <folder> reset --keep`. When that command
    fails, the skill also stops and reports.
  - The rebase text needs Git 2.38 or later, for
    `git rebase --no-update-refs` and `git merge-tree --write-tree`.
    `git show --remerge-diff` needs Git 2.36. With an older Git, these
    commands fail. The skill text has no rule for that case.
  - Its `gh pr list` command has `--limit 1000`, because that command
    gives 30 pull requests by default. When its list has 1000 pull
    requests, the question says that the list can be incomplete.
  - In T3 Code, it settles the thread only when each approved close and the
    clean-up worked, each proposed close got a yes, and nothing continues.
    Work with no pull request and no issue, for example a local branch, also
    counts. The clean-up does not stop or remove a resource that such work
    uses.
  - The reason that it gives for a close is a GitHub comment, so
    `leaving-pr-comments` applies to it. When the file of that skill is not
    in the folder next to `catch-up`, it posts no comment.
  - It stops when the `CI` or `GITHUB_ACTIONS` variable is in the
    environment, with any value.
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

The script adds the five base skills and the ten pull request skills, the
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

Ten skills from `t3dotgg/tstack` are for pull request work. Some skills use
others, so add all ten together:

```sh
DISABLE_TELEMETRY=1 npx skills@1.7.3 add qoax-community/qoax-agent-skills \
  --skill babysit-pr catch-up council file-pr full-send full-stop \
  leaving-pr-comments modernize sol-loop takeover \
  -a claude-code codex gemini-cli -y
```

Then merge `templates/claude-settings.json` into the repository's
`.claude/settings.json` and commit it. Its `skillOverrides` make nine of the
skills user-invoked only in Claude Code. `skillOverrides` does not reach
plugin skills, so the template also turns off the `qoax-agent-skills@qoax`
plugin in the repository. The repository has its own copies of the skills.

Nine skills are user-invoked only: `babysit-pr`, `catch-up`, `council`,
`file-pr`, `full-send`, `full-stop`, `modernize`, `sol-loop` and `takeover`.
The agent does not start one because the words "full stop", "catch up" or
"council" are in a message. A person starts one by name:

- Claude Code: `/file-pr`, or the T3 Code picker.
- Codex: `$file-pr`, or the skill picker.
- Other harnesses: the slash command, mention or picker that the harness
  has. There, words such as "use the file-pr skill" also work.

Each harness stops the skills in a different way. Only the first two rows
of this table hide the skills from the model, so that a request in plain
words does not start them:

| Harness | What makes the skill user-invoked only |
| --- | --- |
| Claude Code, with the copies in the repository and the merged template | `skillOverrides` in the committed `.claude/settings.json` |
| Codex | `allow_implicit_invocation: false` in `agents/openai.yaml` |
| Claude Code, with the plugin `qoax-agent-skills@qoax` | only the text of the skill |
| Gemini CLI, and Antigravity (also in T3 Code) | only the text of the skill |
| Other harnesses, for example Cursor, Copilot and OpenCode | only the text of the skill |

The text of the skill is its description, which ends with "User-invoked
only", and its "Invocation (local change)" section. In the last three rows,
the model sees the name and the description of each skill, and no setting
stops a start by the model. Only the text tells the agent not to follow the
skill. In an interactive session, Gemini CLI asks the person to confirm
before it loads a skill that the model selected. In YOLO mode, it does not
ask. After the person answers "Allow for this session" or "Allow for all
future sessions", it does not ask again, also not for a different skill. In
a session that is not interactive, it refuses the load, but not in YOLO
mode. That prompt and that refusal are the only stops of the harness there.
Apart from those two, only the text stops a start by the model for the nine
skills in these harnesses. In T3 Code, the provider of the thread decides
which row applies.

The skills do not set `disable-model-invocation: true` in `SKILL.md`. In T3
Code, a `$` mention in an Antigravity thread does not start a skill with
that setting yet.
[pingdotgg/t3code#51699](https://github.com/pingdotgg/t3code/pull/51699) is
the open pull request for it. For each of the nine skills, `check-repo.mjs`
holds the `skillOverrides` entry, the Codex policy, the last sentence of the
description and the rule text of the section. It compares text. It does not
show what a harness does.

When one of these skills uses another, it reads the other `SKILL.md` as a
file from the folder next to it, because a skill tool can refuse a
user-invoked-only skill. A plain "open a PR" request then does not start
`file-pr`. The `github-templates` skill still applies the organisation's
template.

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
- `catch-up` is for an old thread. It decides for each pull request and
  each issue of the thread whether the work is obsolete. It asks before
  each close: one question lists each item with its URL and the reason, and
  the skill closes only an item that got a yes. After a drop, it stops the
  processes that the task started. It also removes other resources that the
  task started, for example a temporary database. It does not stop or remove
  a resource that work that continues still uses. For a resource of an
  item whose close got no yes, it asks first. It does not delete a git
  branch. When a different open pull request replaces the work, it shows
  you one comment for that pull request and asks before it posts it. When
  the work is still necessary, it rebases the branch and gives a short
  status. It pushes only to the head branch of an open pull request, and
  only when the implementation still fits. That push is a force push with a
  lease on the head SHA that GitHub gave before the rebase. With your
  approval, it can rebase and force-push the branch of a pull request that
  this thread did not create, also one that another person opened. Before
  it asks, it shows you the pull request, its author, the head repository,
  the branch, the SHA and the commits that the push adds. It also asks in
  three more cases. A different open pull request has that branch as its
  base. A different open pull request has the same head branch. The local
  branch has commits that the pull request does not have. It does not push
  when a closed or merged pull request has the same head branch. Before it
  rebases a branch that has a merge commit, it stops and asks. In T3 Code, it
  settles the thread after a drop, but not after a failure, not after a
  close that got no yes and not while work continues.
- `leaving-pr-comments` is not user-invoked only. It starts on each GitHub
  comment that an agent writes. It checks the comment for secrets and
  private details, and keeps it short and direct. In repositories owned by
  `qoax-community`, it adds no agent note. In other repositories, it adds the
  upstream note that names the model and the person.
- The Claude Code plugin `qoax-agent-skills@qoax` has the ten skills too. A
  person who installs the plugin gets all of them. `skillOverrides` does not
  reach plugin skills, so outside a repository that turns the plugin off,
  only the text of each skill stops the nine. The table above names the
  other harnesses where only the text stops them.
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
`add` for a new skill, or run `scripts/adopt-repo.sh` again. A new
user-invoked-only skill, for example `catch-up`, needs two more steps in a
repository that added the skills before:

1. Merge `templates/claude-settings.json` into `.claude/settings.json`
   again. Without the new `skillOverrides` entry, Claude Code shows the
   skill to the model. `adopt-repo.sh` does this merge.
2. Add the skill to the list of the user-invoked-only skills in `AGENTS.md`,
   and correct the count. If that section does not have this sentence, add
   it after the list:

   ```text
   The words "catch up", "full stop" or "council" in an ordinary
   sentence do not name a skill and do not start one.
   ```

   `adopt-repo.sh` does not change an `AGENTS.md` that tells about the
   skills already. It prints a `NOTE:` line.

Commit the changes in `.agents/skills`, `.claude/skills`,
`.claude/settings.json`, `AGENTS.md` and `skills-lock.json`.
`adopt-repo.sh` also moves the pin of the action in the workflows, for
example in `.github/workflows/agent-skills.yml`, to the latest release.
Commit those files too.

The "Skills are current" job of `agent-skills.yml` runs once a week. It fails
when the main branch of this repository has a newer skill than the lock.

## Update pull requests

The "Update consumers" workflow opens one pull request in each consumer
repository, as Dependabot does for a dependency. A consumer is a repository
where the `qoax-skills-bot` GitHub App is installed and whose
`skills-lock.json` has a skill from this repository. The workflow runs after
each successful run of the "Release" workflow, each Monday, and by hand.

In each consumer, the pull request does two things:

- It updates the skills from this repository to the main branch, with
  `scripts/update-skills.sh`. It does not change the skills of other sources.
- It moves the pin of this action in `.github/workflows` to the latest
  release. This is the bump that Dependabot opens as its own pull request,
  so the bot closes that Dependabot pull request.

The branch is `agent-skills/update`. Each run makes it again from the default
branch, with one `ci:` commit for the pin and one `chore:` commit for the
skills. The App is the author. When nothing changed and the pull request is
still open, the bot closes it. When a person pushes a commit to the branch,
or amends a commit of the bot, the bot does not change the branch while the
pull request is open. After a close without a merge, the bot makes the
branch again.

The App token makes the pull request, so the checks of the consumer run as
they do for a person. A pull request from `GITHUB_TOKEN` starts no workflow
run until a person approves it. `GITHUB_TOKEN` also cannot change a workflow
file, so it cannot move the pin.

The workflow has two jobs, so that no job has both the skills CLI and a token
that can write:

1. "Prepare" clones each consumer with an App token that can only read. Then
   it revokes the token and runs `scripts/update-pr.sh --prepare`. The result
   for each consumer is a patch and the texts of the pull request.
2. "Publish" gets an App token that can write. `scripts/publish-pr.sh`
   applies each patch to a new clone and checks each path again. Only the
   skills of this repository, their links, `skills-lock.json` and the pin
   lines may change. Then it pushes the branch and opens the pull request.

The token goes to git only in the environment of each git command, not into
`.git/config` and not onto the command line. The workflow starts on
`workflow_run`, so GitHub always runs the workflow file of `main`. A tag on a
commit that nobody reviewed thus cannot run a changed copy with the App key.

### Set up the bot

Do these steps one time. Steps 1 to 3 need an owner of qoax-community.

1. In the qoax-community organisation settings, make a GitHub App:
   - Name: `qoax-skills-bot`. Homepage URL: this repository.
   - Webhook: off.
   - Repository permissions: Contents, Pull requests and Workflows, each
     "Read and write". Metadata stays "Read-only".
   - Where the App can be installed: "Any account". The personal account
     angel-penchev has consumers too, and a private App can only go on the
     account that owns it.
2. Make a private key for the App. Write down the Client ID.
3. Install the App on qoax-community and on angel-penchev. Select only the
   consumer repositories, and qoax-agent-skills for the modern-web-guidance
   bump.
4. In this repository, make the environment `skills-bot`:
   - Deployment branches and tags: "Selected branches and tags", with the
     branch `main` only.
   - Environment secret `SKILLS_BOT_PRIVATE_KEY`: the private key.
   - Environment variable `SKILLS_BOT_CLIENT_ID`: the Client ID.
5. Add a ruleset for `main` that requires a pull request. The environment
   trusts each workflow file on `main`. Without the ruleset, each person with
   write access can push a changed workflow to `main` and use the key.
6. Run "Update consumers" by hand with "dry-run" on. The log shows each pull
   request that the bot would open. Then run it again with "dry-run" off.

Until these steps are done, "Update consumers" fails at the step that makes
the App token. The "Open the pull request" job of "Bump modern-web-guidance"
fails at the same step. Until then, update each consumer by hand, as "Update
a repository" tells, and bump on a computer, as "Update modern-web-guidance"
tells.

GitHub Free does not give organisation secrets to private repositories. Thus
the key is in this repository only, not in each consumer.

To add a consumer, install the App on it. To stop the bot in one
repository, remove the repository from the installation. The matrix of the
workflow lists the owners. When a consumer has a new owner, add the owner
there and install the App on it.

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

In this mode, the skills CLI runs in the same job as the token. The script
removes the token from the environment of the CLI, but a process of the same
job can still read it. The token can write only to this one repository.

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
     transform, and updates `upstream/sources.json`. The modern-web-guidance
     transform needs its CommonMark parser. Install it with
     `npm ci --ignore-scripts --prefix upstream/transforms`. This installs
     commonmark 0.31.2 and the packages that it declares, at the versions and
     with the integrity in `upstream/transforms/package-lock.json`, and runs
     no install scripts. Without it, `pull` and `verify` stop and give this
     command.
  3. For a local change, add a patch to `upstream/patches/NAME/` and its
     file name to `"patches"`. Then run `pull` again. For a skill that
     changes often upstream, use a transform: a script in
     `upstream/transforms/` that finds each anchor in the text. Put its name
     in `"transform"`.
  4. Run `node scripts/sync-upstream.mjs verify`. It builds each skill again
     at its pinned commit and compares it with `plugins/`.
- Before a pull request, run `node scripts/check-repo.mjs`,
  `node --test scripts/test-check-repo.mjs`, `sh scripts/self-test.sh`,
  `bash scripts/test-update-pr.sh` and `node --test scripts/test-mwg.mjs`,
  after the `npm ci` above. `test-check-repo.mjs` changes a scratch copy of
  the skills and makes sure that `check-repo.mjs` then fails. It holds the
  rules for the user-invoked-only skills. The self-test installs every
  skill with the skills CLI and compares the hashes. The update test runs
  the bot on a scratch repository with a fake `gh`. It needs bash 4 or
  later and `jq`. `test-mwg.mjs` tests the modern-web-guidance transform on
  changes of the reviewed upstream `SKILL.md` in
  `upstream/transforms/fixtures/`, `bump-mwg.mjs` with a fake npm, the
  workflow steps that have a pipe, and the tag step of "Release after a
  bump" with a local origin. With bash 4 or later, it also runs the start
  of `test-update-pr.sh`, which must not use the repository or the git
  settings of the person who runs it. It uses no network. It needs `jq` and
  `sha256sum`. CI also runs actionlint on the workflows, at the version that
  `ci.yml` gives. If you have actionlint, run it before a pull request that
  changes a workflow.
- After the merge, make a release as "Releases" tells.

### Update modern-web-guidance

Upstream releases the `modern-web-guidance` and `chrome-extensions` skills
almost each week. The "Bump modern-web-guidance" workflow does not take each
release. A run bumps only when npm published the pinned version 28 days or
more before the run. These 28 days do not count from the last bump. The run
takes the newest version that npm published at least 14 days before (step 1).

Thus the time between two bumps is not 28 days. After a bump, the next bump
is in the first run that is 28 days or more after the npm publish time of the
version that the bump took. That version was 14 days old or more at the bump.
When upstream releases each week, a bump pull request thus comes about each
14 days. The time between two bumps can also be 7 days or 21 days, because
the start time of a run is not exact. The schedule is Monday at 04:53 UTC,
but GitHub often starts a scheduled run some hours late. Upstream usually
publishes on a Monday at about 15:00 UTC, so a run can be before or after
that time of the day. For a run before that time, the version from 14 days
before is not yet 14 days old, and a pin from 28 days before is not yet 28
days old.

A week with no upstream release is a second cause for 7 days, also when each
run starts at the same time of the day. The bump after such a week can take
a version that is 21 days old or more. That pin is 28 days old or more 7 days
later. The run of that day bumps again when a newer version is 14 days old
then.

Do not let the pin get older than 60 days. The age counts from the date at
the start of the `--skill-version` value in `SKILL.md`. The pinned CLI has
the same skill version and shows no warning. But an agent can run a newer
CLI, for example the `@latest` form from a guide. After 60 days, that CLI
tells the agent to make the user update the skill. For 1.0.4, the skill
version starts with `2026_12_03`, so update before 2027-02-01.

The workflow runs each Monday and by hand:

1. `scripts/bump-mwg.mjs` takes the newest release that npm published at
   least 14 days before. The org rule forbids an outside release that is
   less than 14 days old. 14 days is the default and the minimum of
   `--cooldown`, also for a bump with `--version`.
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
3. The script builds the two skills in a scratch folder. The transform
   `upstream/transforms/modern-web-guidance.mjs` makes the local changes. The
   job installs its parser first, with `npm ci --ignore-scripts`. A new
   `--skill-version` value alone does not stop the transform. When the
   transform refuses the upstream text, the job fails. Then do the steps of
   "After the transform stops" below.
4. After all gates and both builds pass, the script changes the two skills,
   `upstream/sources.json`, and the commit, the version, the integrity and the
   dates in this README. A failure before that leaves the files as they were.
   Then the job runs `check-repo.mjs`, `sync-upstream.mjs verify` and
   `self-test.sh`.
5. The bot opens the pull request on the branch
   `upstream/modern-web-guidance`. The body has the gate results and a report
   of the npm package change: the files, the size, new hosts in the code, and
   calls such as `child_process` and `fetch`. When there is nothing to bump,
   the bot changes no pull request. This job needs the App of "Set up the
   bot". Until the App is there, the job fails and opens no pull request.
6. A person reads the whole upstream `SKILL.md` diff between the two versions,
   which the pull request links, and the report, and merges. This review is
   required. The checks of the transform do not replace it. When the upstream
   `SKILL.md` has the same bytes in the two versions, the pull request says
   so. Its link then goes to the compare page of the two versions, which has
   no `SKILL.md` entry, and the required review is the review of the report.
   Until [#18](https://github.com/qoax-community/qoax-agent-skills/pull/18)
   merges, do not take the gate table and the package report of a bump pull
   request as proof. No gate binds the upstream git tag to the npm tarball
   that the gates examine. The provenance row prints the ref and does not
   check it. No gate reads the `deprecated` field or the advisories of the
   release. The report gives file names from the tarball with no escape.
7. After the merge, "Release after a bump" names the next patch release and
   tries to push its tag. GitHub refuses that push: the ruleset "Only admins
   create release tags" lets only organisation admins make a `v*` tag. So the
   job fails, and the merge alone makes no release. The error of the job and
   its job summary give the tag, the commit and the commands. An organisation
   admin runs them, as "Releases" tells. That tag push starts "Release".
8. The release starts "Update consumers", which opens an update pull request
   in each web repository. "Update consumers" needs the App of "Set up the
   bot" too. Until the App is there, it fails. Then update each web
   repository as "Update a repository" tells.

To bump to one version, run the workflow by hand and give the version. A run
with a version does not wait for the 28 days. "force" is for a run with no
version: the workflow then takes the newest release also when npm published
the pinned version less than 28 days before. Each run obeys the 14 days of
step 1.

To bump on a computer, run these commands in a clean clone. `DIR` is a new
folder outside the clone:

```sh
npm ci --ignore-scripts --prefix upstream/transforms
node scripts/bump-mwg.mjs --version X.Y.Z --out DIR
```

When a gate, the parser or a build fails, the script changes no file of the
clone. With `--check-only`, it runs only the gates and changes nothing.

`--out` writes the files `title`, `message` and `body.md` to `DIR`. `body.md`
is the body of the pull request. It has the required review of step 6 with
its link, the limits that step 6 gives, the gate table and the report of the
npm package. Do not write the body by hand. The body says that a person who
bumps on a computer runs the checks of step 4 before the commit, so run them.
Then commit with `message` and open the pull request with `title` and
`body.md`:

```sh
node scripts/check-repo.mjs
node scripts/sync-upstream.mjs verify
sh scripts/self-test.sh
git switch -c BRANCH
git add -A
git commit -F DIR/message
git push -u origin BRANCH
gh pr create --title "$(head -1 DIR/title)" --body-file DIR/body.md
```

Steps 6 to 8 are the same for this pull request.

#### After the transform stops

The transform stops the bump when upstream changed a line that it replaces
or compares. Then the change of the transform and the bump must be in one
pull request, and a person makes it on a computer. The changed transform can
refuse the release of the pin. Then a pull request with only the change of
the transform fails in CI at `sync-upstream.mjs verify`. The bump alone
stops at the transform. Do these steps in this order:

1. Read the whole upstream `SKILL.md` diff between the release of the pin and
   the new release.
2. Make a branch in a clone, and install the parser with the `npm ci` command
   above.
3. Change `upstream/transforms/modern-web-guidance.mjs` as its header tells.
   Put the new upstream `SKILL.md` in the place of the reviewed copy in
   `upstream/transforms/fixtures/`, with no change. Change `NOTICE` in that
   folder and `copy` in `scripts/test-mwg.mjs` to the new release.
4. Run `node --test scripts/test-mwg.mjs`. Change each test that uses a
   changed line, until all tests pass. Commit. Do not open a pull request for
   this commit alone. At this commit, `sync-upstream.mjs verify` can fail for
   modern-web-guidance, because the pin still names the old release, and the
   changed transform can refuse that release. That failure is correct. When
   the old release still passes the changed transform, for example after a
   change of only the reviewed copy, verify passes. That is correct too.
5. Run `bump-mwg.mjs` with `--version` and `--out`, as above. This clone is
   not a new clone of `main`, because it has the commit of step 4. That is
   correct here: the script needs the changed transform.
6. Run the checks and commit with `message`, as above. All checks pass now.
   Push the branch and open the pull request with `title` and `body.md`. Add
   to the body what you changed in the transform and why.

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

An npm version cannot change after its publish. But npm lets the publisher
unpublish it: in the first 72 hours when no other package in the registry
depends on it, and later only under more conditions. Pin a version only when
it is at least 14 days old, as the org rule tells.

## Releases

A release is an annotated tag `vX.Y.Z` on `main`. Make a release after each
merge that changes `plugins/`, `action.yml` or
`scripts/check-skills-lock.mjs`. The ruleset "Only admins create release
tags" lets only organisation admins make a `v*` tag. An organisation admin
runs:

```sh
git fetch origin
git tag -a vX.Y.Z -m vX.Y.Z COMMIT
git push --no-follow-tags origin refs/tags/vX.Y.Z
```

With `--no-follow-tags`, git pushes only this tag, also in a clone that has
the setting `push.followTags`. If the push fails, the clone keeps the tag.
Then correct the cause and run only the push again.

The tag push starts the release workflow, which makes the GitHub release,
with notes from the merged pull requests.

No workflow makes a release tag today. After a modern-web-guidance bump,
"Release after a bump" tries to push the tag with the `GITHUB_TOKEN` of its
job. The ruleset refuses that token, so the job fails. Its job summary gives
the commands above with the next tag and the commit.

The job gives the commands only when GitHub gives the cause of the ruleset,
"Cannot create ref due to creations being restricted". For each other
failure of the push, the error of the job points to the git output. The job
also examines the latest release tag. When that tag is not in the history of
the commit of the run, the run is stale. An example is a new run of an old
failed run after a later release. The job then fails before the tag and
gives no commands. Do not make a tag for the commit of a stale run.

If the release workflow does not start after the tag push, run it by hand:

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
