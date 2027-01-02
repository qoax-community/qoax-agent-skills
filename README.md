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
  The required control is the review by a person in step 7 of "Update
  modern-web-guidance".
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
   section tells how. The bot moves only the skills. Dependabot moves the
   pin of the action: if `.github/dependabot.yml` has an `allow` list for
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
sh scripts/update-skills.sh --root PATH
```

The script updates only the skills from this repository, also in a
repository that has skills from other sources. It installs the skills CLI from
`scripts/skills-cli/package-lock.json` into a cache folder, so an `.npmrc` in
the consumer cannot change the package. It runs the CLI with a scratch home
directory, so the computer needs no `~/.claude` directory. Then it makes sure
that only the skills, their links and `skills-lock.json` changed, and runs
the lock check. It does not move the pin of the action: Dependabot does.
Commit the changes. The skills CLI takes the skills from the main branch of
this repository, not from a release as the bot does. Until a release with
the same skills is 3 days old, "Skills are current" then fails, and the bot
opens an update pull request back to the release.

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
`adopt-repo.sh` does not move the pin of the action in a workflow that is
there already, for example in `.github/workflows/agent-skills.yml`. It
prints a `NOTE:` line when that pin is not the latest release. Dependabot
moves the pin in its own pull request, or you change it by hand.

The "Skills are current" job of `agent-skills.yml` runs once a week. It
compares the lock with the release that the update pull requests take
(`scripts/resolve-release.sh`, see below), never with the head of `main`. It
fails when that release has another version of a skill than the lock. Then the
bot has an update pull request open, or opens one on its next run: review it
and merge it. When the release has no skill at the path of the lock, the
message names that path and the new path of a skill that moved. The bot opens
no pull request when the release has no skill of the repository left; then
follow the steps by hand in the message. So the job does not fail while a new
release waits its 3 days, or while `main` has skill changes that no release
has. While no release is 3 days old, it passes with a notice and compares
nothing. It reads the releases with the API and `GITHUB_TOKEN` of the
workflow, and clones the tag from github.com, as the old check cloned `main`.
Only this mode (`upstream: "true"`) gets the token: the default check runs
offline, also on `pull_request`, with no token. The upstream mode needs bash 4
or later, `gh` and `jq` on the runner. GitHub-hosted runners have them; on a
runner without one, the check fails and names what is missing.

## Update pull requests

The skills bot opens one pull request in each consumer repository, as
Dependabot does for a dependency. A consumer is a repository where the
`qoax-skills-bot` GitHub App is installed and whose `skills-lock.json` has a
skill from this repository.

The bot runs from a private repository of the organisation (the bot
repository), so that its logs can name private repositories. That repository has the App
key. This repository has no App key, and no workflow here can start the bot
or take the name of a consumer. The bot runs the scripts of this repository
from a commit that its workflows pin: a change of the scripts here reaches
the bot only after a pull request in the bot repository moves that pin.

The "Update consumers" workflow of the bot runs:

- every six hours, when this repository has a release that the bot has not
  done yet and that is old enough (see below);
- each Monday, for all consumers;
- by hand, with "dry-run" (on by default) and, as an option, one consumer.

The bot takes the skills from a release, never from the head of `main`: the
newest release tag `vX.Y.Z` of this repository that has a GitHub release,
is at least 3 days old and whose commit is on `main`
(`scripts/resolve-release.sh`). 3 days is the short cooldown of the
organisation for its own releases. For packages and actions from outside,
the rule in step 1 of "Update modern-web-guidance" applies. The rules fail
closed:

- A tag with no GitHub release does not count, and neither does a tag whose
  GitHub release is a draft or a pre-release. The tagger sets the tagger
  date, so it cannot give the age alone.
- The tag must still name the commit of its GitHub release. When the
  release names a commit SHA as its target, the tag must name that commit
  (the release workflow sets it). GitHub dates a release with the date of
  its tag when it makes the release: the tagger date of an annotated tag,
  or the committer date of the commit of a lightweight tag. A tag that
  moved to another commit or tag object since then has another date, and
  does not count.
- The age counts from the latest of the publish time of the GitHub release,
  the tagger date and the committer date of the commit. A tag that moved
  to a new commit with honest dates waits its 3 days again.
- A tag whose commit is not on `main` does not count, also when the two have
  no common history.
- A time that is not a valid ISO time stops the script. The 3 days count to
  the fraction of a second. An annotated tag with no tagger date does not
  count.

An older release can then be the newest one that counts.

One gap depends on a setting. Immutable releases are on for this repository,
and GitHub does not let the tag of an immutable release move. Keep this
setting on: a release that GitHub publishes while it is off is not immutable,
and the scripts do not examine this. The ruleset "Release tags never move"
also stops the move of a `v*` tag, and nobody can bypass it. An admin must
change that ruleset first. Without both controls, an admin can move the tag
to a commit on `main` with backdated dates (a tagger or committer date set in
the past). The age rests on these dates. If GitHub keeps the date
of the release, backdated dates equal to it pass. If GitHub dates the release
again from the moved tag, any backdated date at least 3 days old passes, and
the bot takes the moved tag at once. On a release whose target is a commit
SHA, the target check still refuses the move. Only admins can push release
tags. Do not move one.

The first job of a run resolves the release to one commit. The build, the
publish job, the commit message, the body and the marker of the run all use
that tag and that commit, and the publish job checks each rule again with
the same script before it uses the key. The release must then still be the
newest one that counts: a new attempt of an old run stops, so it cannot take
the consumers back to an older release.

In each consumer, the pull request does these things:

- It updates the skills from this repository to that release. It does not
  change the skills of other sources.
- It changes only `.agents/skills` and `skills-lock.json`. It does not move
  the pin of this action in `.github/workflows`: Dependabot does that in its
  own pull request (step 5 of "Add the skills"). The bot never reads or
  closes a Dependabot pull request, and its App has no permission to change
  a workflow file.
- A skill that this repository no longer has goes: its folder and its lock
  entry. The pull request names it as removed, marks the change as
  breaking, and asks a person to delete the link `.claude/skills/NAME` and
  each mention of the skill. When this repository no longer has any skill of
  the consumer, the bot changes nothing and reports the consumer as
  "manual": a person moves it to the new skills by hand.
- A skill that moved to another plugin here gets its new `skillPath`, and
  the body shows the path before and after.
- When a file of a skill changes, the body ticks neither box under "Breaking
  Changes": the bot cannot tell what new instructions do in a repository.
  That is also so when a person changed a copied skill and the update puts
  the text of the source back; the body then names the skill.
- The bot opens no pull request in a repository whose default branch does
  not need a pull request with one approval and the approval of the last
  push. It reports that repository as "held". So a new consumer gets pull
  requests only after it is in the consumer ruleset.
- The bot changes nothing in a repository whose setup needs a fix by a
  person, and reports it as "needs-setup": no `-text` attribute on
  `.agents/skills`, an `ident`, `filter` or `working-tree-encoding`
  attribute on a skill file, a `skills-lock.json` that is not a valid lock
  or has an entry that is not an object (such as `null`), a lock entry of
  this repository with a `ref`, with another `sourceType` than `github` or
  with a bad name, `.agents` or a skill folder that is a symbolic link, or a
  skill without its link `.claude/skills/NAME` in the default branch. The
  run goes on with the other consumers and does not fail for it.

The branch is `agent-skills/update`, with one `chore:` commit for the
skills. The App is the author. Like Dependabot, the bot pushes to the branch
only for another update, or when the branch no longer merges into the
default branch with the result of this update (a conflict). Then it makes
the branch again from the default branch. A new commit on the default
branch alone makes no push, so the approvals and the checks of the pull
request stay. To see this, the bot needs the common history of the two
branches; in a shallow clone it gets the full history first. When nothing
changed and the pull request of the bot is still open, the bot marks it as
closed by the bot and closes it. It does not delete the branch.

Each body ends with two hidden markers: one names the update (the lock
entries of this repository), and one names the commit that the bot
published on the branch. When the open pull request has a body without the
markers of the current run, for example because the push passed and the
edit of the body failed, the next run writes the title and the body again.
A body with both markers stays as it is, also when a person changed its
text. The body says what the run did: the release and its commit, where the
skills CLI ran, which checks ran, and which skills went.

To decline an update, close its pull request without a merge and keep the
branch. While the branch is there with the last push of the bot, the bot
does not open a pull request again for the update of the newest closed pull
request of the bot, and reports the consumer as "declined". A pull request
that the bot closed itself is no decline. The next release with a skill
change is another update, and gets a new pull request. To get a declined
update back, reopen its pull request, or delete the branch.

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
run until a person approves it.

### The three jobs

The skills CLI is third-party code. It never runs in a job that can read the
App key. "Update consumers" has three jobs, and the last two use the commit
that the first one resolves:

1. "Resolve the release" has no secret. It picks the release with
   `scripts/resolve-release.sh`, resolves it to one commit, and decides if
   the run goes on.
2. "Build the skills" has no environment and no secret. It checks out the
   pinned scripts and this repository at that commit. That input is public.
   `scripts/build-skills.sh` runs the pinned skills CLI on it. The CLI
   installs each skill into a scratch repository. The artifact has the skill
   folders and their lock entries, so it holds only public content. The job
   reads no consumer.
3. "Open the pull requests" has the environment `skills-bot` of the bot
   repository. It is the only job with the key, and it runs no third-party
   code. It runs `scripts/resolve-release.sh --check` first: the tag must
   still name the same commit, have its GitHub release, still name the
   commit of that release, be on `main`, be at least 3 days old and be the
   newest release that counts. It
   checks out the pinned scripts and this repository at that commit, with
   the full history and the tags, and stops when a checkout is at another
   commit or the tag names another commit there.
   `scripts/update-consumers.sh` lists the repositories of the installations
   and, for each consumer, runs `scripts/publish-update.sh`:
   - `scripts/app-token.mjs` makes each token for that one repository. A
     token that can only read contents gets the lock and the clone. Then the
     script revokes it and makes the token for the update: read-only in a dry
     run, and contents and pull requests write in a real run, with no
     workflows permission. `scripts/lock-status.mjs` checks the lock entries
     first, so a repository whose lock needs a fix gets no token that can
     write.
   - The content of a consumer starts nothing. `scripts/lib/git-safe.sh`
     turns off the git config of the runner, filters (also Git LFS), hooks,
     fsmonitor and credential helpers, and allows only https. A file of Git
     LFS stays its pointer.
   - Text of a consumer or of the artifact goes into the log between
     `::stop-commands::` and a random word, so that no line of it is a
     command for the runner.
   - `scripts/apply-update.mjs` reads `build.json` of the artifact as data:
     it opens the file without following a link and parses it with
     `JSON.parse`. It compares each skill folder of the artifact with the git
     objects of this repository at that commit (`git ls-tree` and
     `git cat-file`, not the files of the checkout), byte for byte, and
     writes the
     bytes that it compared into `.agents/skills/NAME`, with the file modes
     of the source. It writes `skillPath` and `computedHash` of each lock
     entry itself. A skill that differs from the checkout stops the update of
     that consumer, also when its lock entry in the artifact has a matching
     hash.
   - `scripts/check-staged-update.mjs` reads the staged tree with
     `git diff --cached --no-renames --name-status -z`. Each path must be a
     file of an updated skill in `.agents/skills` or `skills-lock.json`. It
     refuses any other path (a workflow, a link in `.claude/skills`, any
     other file), symbolic links and submodules in a skill, and other file
     modes. Each skill file must have
     the attribute `text` unset and no `ident`, `filter` or
     `working-tree-encoding`, so that a fresh clone has the same bytes. When
     git fails, the check fails. Then the lock check runs, local and against
     `plugins/` of the commit (`git archive`).
   - A symbolic link, a submodule or another mode anywhere under `plugins/`
     of the commit stops the update: a link could point the "source" at the
     artifact. `check-repo.mjs` refuses such a link in CI, also one that
     points nowhere.
   - The script writes the commit message, the title and the body itself,
     from the lock diff, the release tag and the source commit. It reads no
     text from the artifact. Each line of the commit message passes the
     commit-msg hook.

The token goes to git only in the environment of each git command, not into
`.git/config` and not onto the command line. `update-consumers.sh` unsets
the key before it runs git, gh or another script, but that does not hide the
key from code in the same job: a process of the same user can read the
environment that the step started with, and the memory of the runner. So the
job runs only the pinned scripts, git, gh and node. The log of the bot names each
consumer and its outcome: opened, updated, current, closed, none, held,
declined, manual, needs-setup or failed. The job summary gives the count of
each outcome. `update-consumers.sh` tries each consumer, then exits 3 when
one failed: the workflow still writes the marker of the release, so the
six-hourly poll does not run all consumers again, and the run ends red. The
weekly run tries the failed consumers again. It exits 1 when it stopped
before it tried each consumer, or when the App could not read an owner;
then no marker. With `--only`, the run fails
unless the named repository is a consumer: a repository of the
installations whose `skills-lock.json` is valid and has a skill from this
repository.

### Setup, risks and key rotation

The setup order of the bot, its residual risks and the rotation of the App
key are in the README of the bot repository, which is private. Setup and
rotation change repository settings and secrets, so an owner of
qoax-community does them there.

In short: the protections come before the App and its key, the key lives
only in the bot repository, and the bot opens no pull request in a consumer
whose default branch does not need one approval of a person other than the
last pusher.

Until the setup is complete, the bot opens no update pull request and no
bump pull request. Until then, update each consumer by hand, as "Update a
repository" tells, and bump on a computer, as "Update modern-web-guidance"
tells.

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
          # The bot compares its branch with the history of the default branch.
          fetch-depth: 0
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
3. Keep the Dependabot entry of this action: Dependabot moves its pin, the
   update does not. The `bump-pin` input is no longer used.

In this mode, `scripts/update-pr.sh` picks the same release as the central
bot (`scripts/resolve-release.sh`: the newest `vX.Y.Z` on `main` that is at
least 3 days old), clones this repository and checks out the commit of that
release (file content only for the checkout), runs `build-skills.sh` in a
subshell without the token, and then runs `publish-update.sh`. That makes the
same checks of the skills, the lock and the staged tree as the central bot.
One check is only in the central bot: this mode does not look at the rules of
the default branch, so it opens a pull request also in a repository that needs
no review. Add a ruleset that needs one approval and the approval of the last
push yourself. While no release is 3 days old, it passes
with a notice and changes nothing; an error of the API fails it. Like the
upstream check, it needs bash 4 or later, `gh` and `jq` on the runner. The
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
     Monday and writes the result to its job summary. To move
     `modern-web-guidance` or `chrome-extensions` to a newer release, do the
     steps of "Update modern-web-guidance" below, not step 2. For these two
     skills, `pull` takes only the pinned commit, to build them again after
     a change of the transform.
  2. Run `node scripts/sync-upstream.mjs pull NAME COMMIT`. It copies the
     files in `"files"` and the licence, applies the patches and the
     transform, and updates `upstream/sources.json`. The modern-web-guidance
     transform needs its CommonMark parser. Install it with
     `npm ci --ignore-scripts --prefix upstream/transforms`. This installs
     commonmark 0.31.2 and the packages that it declares, at the versions and
     with the integrity in `upstream/transforms/package-lock.json`, and runs
     no install scripts. Without it, `pull` and `verify` stop and give this
     command. The build also stops when the upstream skill folder has a
     licence file that is not the same as the licence in
     `upstream/sources.json`. A name that starts with `LICENSE`, `LICENCE`,
     `UNLICENSE` or `COPYING` counts, for example `LICENSE.txt`. Read that
     file before you change `"licence"`.
  3. For a local change, add a patch to `upstream/patches/NAME/` and its
     file name to `"patches"`. Then run `pull` again. For a skill that
     changes often upstream, use a transform: a script in
     `upstream/transforms/` that finds each anchor in the text. Put its name
     in `"transform"`.
  4. Run `node scripts/sync-upstream.mjs verify`. It builds each skill again
     at its pinned commit and compares it with `plugins/`.
  `sync-upstream.mjs` checks each value of `upstream/sources.json` before it
  uses it: the skill, plugin and transform names are plain names
  (`[a-z0-9-]`), a patch is a file name that ends in `.patch`, and no path
  has a `..` part or a control character. It imports only the transform of a source that it builds.
  A patch may not make a symbolic link or a submodule, and the built folder
  may hold only folders and regular files. `check-repo.mjs` checks the same
  names, and refuses any symbolic link under `plugins/`.
- Before a pull request, run `node scripts/check-repo.mjs`,
  `node --test scripts/test-check-repo.mjs`, `sh scripts/self-test.sh`,
  `bash scripts/test-update-pr.sh` and `node --test scripts/test-mwg.mjs`,
  after the `npm ci` above. `test-check-repo.mjs` changes a scratch copy of
  the skills and makes sure that `check-repo.mjs` then fails. It holds the
  rules for the user-invoked-only skills. The self-test installs every
  skill with the skills CLI and compares the hashes. The update test runs
  the bot on a scratch repository with a fake `gh` and a fake App API, and
  tries the attacks that the checks must stop.
  It needs bash 4 or later and `jq`. `test-mwg.mjs` tests the
  modern-web-guidance transform on changes of the reviewed upstream
  `SKILL.md` in `upstream/transforms/fixtures/`, `bump-mwg.mjs` and
  `publish-mwg.sh` with a fake npm, `gh` and registry, the workflow steps
  that have a pipe, and the step of "Release after a bump" with a fake `gh`.
  With bash 4 or later, it also runs the start of `test-update-pr.sh`, which
  must not use the repository or the git settings of the person who runs it.
  It uses no network. It needs `jq` and `sha256sum`. CI also runs actionlint
  on the workflows, at the version that `ci.yml` gives. If you have
  actionlint, run it before a pull request that changes a workflow.
- After the merge, make a release as "Releases" tells.

### Update modern-web-guidance

Upstream releases the `modern-web-guidance` and `chrome-extensions` skills
almost each week. The "Bump modern-web-guidance" workflow of the skills bot
in the private bot repository does not take each release. A run bumps only
when npm published the pinned version 28 days or more before the run. These
28 days do not count from the last bump. The run takes the newest version
that npm published at least 14 days before (step 1). The "Check
modern-web-guidance" workflow of this repository runs the same gates and
checks each Tuesday and by hand, with no key and no push, so that everyone
can read the results.

Thus the time between two bumps is not 28 days. After a bump, the next bump
is in the first run that is 28 days or more after the npm publish time of the
version that the bump took. That version was 14 days old or more at the bump.
When upstream releases each week, a bump pull request thus comes about each
14 days. The schedule of the two workflows is Tuesday at 04:53 UTC, and
GitHub often starts a scheduled run some hours late. Upstream usually
publishes on a Monday at about 15:00 UTC, so a release is old enough on a
Monday afternoon, and a run is usually after the publish of its week. The
time between two bumps can also be 7 days or 21 days, when upstream publishes
later than the run in one week. For that run, the version from 14 days before
is not yet 14 days old, and a pin from 28 days before is not yet 28 days old.

A week with no upstream release is a second cause for 7 days, also when each
run starts at the same time of the day. The bump after such a week can take
a version that is 21 days old or more. That pin is 28 days old or more 7 days
later. The run of that day bumps again when a newer version is 14 days old
then.

The bot runs the scripts of this repository from the commit `SCRIPTS_COMMIT`
of its workflows. A change of `bump-mwg.mjs`, `sync-upstream.mjs`, the
transform or its parser here reaches the bot only after a pull request in the bot
repository moves `SCRIPTS_COMMIT` to a commit of `main` that has it. Until
then, the bot bumps with the old transform, and `sync-upstream.mjs verify`
of its check job can fail on the new `main`.

Do not let the pin get older than 60 days. The age counts from the date at
the start of the `--skill-version` value in `SKILL.md`. The pinned CLI has
the same skill version and shows no warning. But an agent can run a newer
CLI, for example the `@latest` form from a guide. After 60 days, that CLI
tells the agent to make the user update the skill. For 1.0.4, the skill
version starts with `2026_12_03`, so update before 2027-02-01.

The bump workflow of the bot runs each Tuesday and by hand:

1. `scripts/bump-mwg.mjs` takes the newest release that npm published at
   least 14 days before. This is the rule of the organisation for packages
   and actions from outside. `--cooldown` can make the wait longer, never
   shorter, also with `--version`. Only a full ISO time of npm counts. The
   script never goes to a version older than the pin, also when a person
   names the version.
2. The script examines the npm package of the release. It does not run the
   package. Each gate must pass:
   - The package has no dependencies and no scripts. The gate reads the
     registry metadata and the tarball, because npm does not compare the
     two. In the tarball, a `node_modules` folder, `npm-shrinkwrap.json` and
     `binding.gyp` fail the gate too. npm runs a build for a package with a
     `binding.gyp`, also when it has no script.
   - `package.json` in the tarball gives the same name, version and commands
     as npm.
   - The tarball has the integrity that npm gives.
   - `npm audit signatures --json` verifies the registry signature and the
     attestation, and lists no invalid and no missing signature.
   - `npm audit --json` lists no advisory for the version. An answer that is
     not a complete report fails the gate.
   - `gh attestation verify` checks the SLSA provenance bundle of the
     registry against the packed tarball: the signature, the certificate, the
     transparency log, the sha512 subject digest, the source repository
     `GoogleChrome/modern-web-guidance-src`, the signer workflow
     `.github/workflows/publish.yml` and the git ref of its run,
     `refs/heads/main`. A release that upstream publishes from a tag or from
     another branch thus fails. The gate decides only on what that verifier
     printed: one subject, with the name and version of the package and the
     digest of the packed tarball.
   - `skill-version.txt` in the package is the same as `--skill-version` in
     the upstream `SKILL.md`.
   - The upstream commit has no `NOTICE` file.
   - The bump copies the two skills and the licence from the upstream git
     commit of the tag, not from the npm package. Each file that it copies
     must be a regular file and must be in the tarball with the same bytes,
     so that these gates and the age of the npm version cover what ships.
   - `scripts/lib/tarball.mjs` reads the tarball as data, for the gates and
     for the report. It takes only the form that `npm pack` writes. Another
     form can show other files to npm than to this script, so it stops the
     bump. Examples are a link, a path that is there twice, and data after
     the end of the archive.
   - The upstream commit is as old as step 1 asks too, so a tag that moves
     to a new commit fails. This gate reads the committer date, which
     whoever makes the commit sets, so it is a weak check. The real control
     is the byte compare above: each shipped file must be in the npm
     tarball, whose age the registry sets.
   - `upstream/sources.json` has the shape that the bump knows: both skills
     from `GoogleChrome/modern-web-guidance` at `skills/NAME`, in the plugin
     `NAME`, the licence `/LICENSE`, the transform `modern-web-guidance` and
     no patches.
   - The bump writes only `upstream/sources.json`, this README and
     `plugins/NAME/skills/NAME` of the two skills. Before it reads or
     writes, each must be a regular file or a real folder of the clone, with
     no symbolic link on the way (`scripts/lib/safe-paths.mjs`);
     `sync-upstream.mjs` checks the same.
3. The script builds the two skills in a scratch folder. The transform
   `upstream/transforms/modern-web-guidance.mjs` makes the local changes. A
   new `--skill-version` value alone does not stop the transform. When the
   transform refuses the upstream text, the job fails, after it printed the
   gate results and the report of step 4. Then do the steps of
   "After the transform stops" below. A new licence file in an upstream
   skill folder stops the build too (step 2 of "Change a skill"). `bump-mwg.mjs`
   knows only the licence `/LICENSE` for these two skills. For another
   licence, change that rule of the script too.
4. Before that build, the script prints the gate results, a report of the
   npm package change (the files, the size, new hosts in the code, and calls
   such as `child_process` and `fetch`) and the link of step 7. In the report, each
   file that is not `.md`, `.txt` or an image is code. The report gives the
   name of each code file that is new, changed or gone. Of the other files,
   it gives 30 names and the number of the rest. For the report, npm
   packs the pinned version again. That tarball must have the integrity of
   `upstream/sources.json`, or the bump stops. When npm no longer serves the
   pinned version, the report compares with nothing and says so.

   After all gates and both builds pass, the script changes the two skills,
   `upstream/sources.json`, and the commit, the version, the integrity and
   the dates in this README. It writes each new thing next to the old one,
   then renames them. A failure before the change, or an error in the change
   itself, leaves the files as they were. If something stops the process
   between the renames, a part of the change can stay, and `git status` shows
   it.
5. The bot splits these steps into three jobs with no key and no permission.
   When a job fails or there is nothing to bump, the later jobs do not run,
   so the bot changes no pull request:
   - "Run the gates" runs steps 1 and 2 and the report with
     `bump-mwg.mjs --check-only` of the pinned scripts, on a clone of `main`.
     It gives the version, the upstream commit of its tag, the npm integrity
     that the gates checked, and the commit of `main` that it ran on.
   - "Build the skills" installs the parser of the pinned scripts and runs
     step 3 with `bump-mwg.mjs --apply-only`. Its artifact has the three
     files that the transform makes: `SKILL.md` of modern-web-guidance and
     the two `NOTICE` files (`scripts/lib/transformed.mjs`). It gives the
     sha256 of the artifact. The parser is third-party code, so this job
     gives no other value.
   - "Check the bump" makes the change on that commit of `main` from the same
     artifact, installs the parser of `main`, and runs the checks of `main`:
     `check-repo.mjs`, `sync-upstream.mjs verify`, which builds the skills
     again, and `self-test.sh`. That is code of `main`, so the job with the
     key takes no value from it; it only waits for it to pass.
6. The "Open the pull request" job has the key, a token for this repository
   only (read-only in a dry run). It runs no npm command, no transform, no
   parser and no code of the clone of `main`. `scripts/publish-mwg.sh` of
   the pinned scripts stops when `main` is no longer at the commit of the
   gates (`--base`), also when `main` moves while the script runs, and when
   the branch of the bot has a newer version (a new attempt of an old run).
   If npm deprecated or removed that newer version, close the pull request,
   delete the branch and start a new run.
   It makes the change with `bump-mwg.mjs --apply-only --transformed`: the
   files of the transform come from the artifact, which must have the sha256
   of the build job, and each other file comes from the upstream commit. That
   checks the age of the version and of the upstream commit again, that npm
   still has the version, that the tag still names the same commit and npm
   still gives the same integrity, that the registry metadata and the tarball
   have no dependencies and no scripts, that `package.json` in the tarball
   gives the same name, version and commands as npm, and that each upstream file that ships is in
   the tarball with that integrity, byte for byte. It reads the npm registry
   and the tarball with `fetch`. It does not run the other gates and checks
   again; the body says which ran where. It stages only the two plugins,
   `upstream/sources.json` and this README, checks that nothing else changed,
   and writes the texts itself. For the body, it reads the trees of the two
   upstream commits with git, with no token, to see if the upstream
   `SKILL.md` of modern-web-guidance is the same file in them. The change
   itself shows if the `SKILL.md` of chrome-extensions changed, because no
   transform changes that file. The body lists each
   added, removed or changed file with its mode. It has the tick at "Yes"
   under Breaking Changes, because an organisation admin makes the release
   tag by hand, and it names a removed file there too.
   Then the bot opens the pull request on the branch
   `upstream/modern-web-guidance`. The body links the public "Check
   modern-web-guidance" workflow, not the private run. CI runs the checks of
   this repository on the pull request.
7. Before the merge, a person must read the whole upstream `SKILL.md` diff of
   modern-web-guidance between the two versions. The pull request links it.
   The diff of the copy in this repository is not enough, because it cannot
   show upstream text that the transform replaces, and the checks of the
   transform do not replace this review. The person also reads the diff of
   each file, and the gate table and the report of "Check
   modern-web-guidance". When that upstream `SKILL.md` is the same in the two
   versions, the pull request says so. Its link then goes to the compare page
   of the two versions, which has no entry for that file, and the required
   review is the review of the report. When the upstream `SKILL.md` of
   chrome-extensions changed, the pull request says so, and the person must
   read its diff there. The gate table and the package report are text that a
   script printed, with these limits. The report compares names, sizes and
   patterns, and does not prove what the code does. The gate table is from
   the time of its run: npm can list an advisory for the release later. The
   job that opens the pull request does not run the gate for the advisories
   again. When npm no longer serves the pinned version, the report compares
   the new version with nothing and counts each of its files as added: it
   names each code file and the first 30 of the others.

   The report must be the one of this bump. Use a run of "Check
   modern-web-guidance" on `main` whose report has the two versions of the
   pull request and names its upstream commit, and whose gate table has the
   integrity that the pull request gives. The run can be red when the
   transform of `main` refuses the new upstream text: it prints the report
   before the build, and the report counts ("After the transform stops"
   below). The scheduled run can be absent, for example after a bump
   by hand to one version. Then start a run with that version, and wait for
   it. The pull request gives the command.
8. After the merge, "Release after a bump" names the next patch release. It
   does not make the tag, so the merge alone makes no release: its job
   summary gives the commands, and it opens an issue "Make the release
   vX.Y.Z" that names the run. An organisation admin runs the commands, as
   "Releases" tells.
   The tag starts "Release", and the bot finds the new tag and opens an
   update pull request in each web repository. Until the bot is set up,
   update each web repository as "Update a repository" tells.

To bump to one version, run the bot workflow by hand and give the version. A
run with a version does not wait for the 28 days. "force" is for a run with
no version: the workflow then takes the newest release also when npm
published the pinned version less than 28 days before. Each run obeys the 14
days of step 1. "dry-run" is on by default. A dry run prints the title, the
files of the commit and the body.

To bump on a computer, install the parser (step 2 of "Change a skill") in a
clean clone and run this command:

```sh
node scripts/bump-mwg.mjs --version X.Y.Z
```

When a gate, the parser or a build fails, the script changes no file of the
clone. With `--check-only`, it runs only the gates and the report, needs no
parser and changes nothing.

The script writes no text for the pull request. It prints the gate table,
the report of the npm package and the link of the upstream `SKILL.md` diff.
Run the checks before the commit. Then commit, push the branch and open the
pull request. `BRANCH` is a new branch. `BODY` is a file outside the clone
with the body, which you write:

```sh
node scripts/check-repo.mjs
node scripts/sync-upstream.mjs verify
sh scripts/self-test.sh
git switch -c BRANCH
git add -A
git commit -m "chore: update modern-web-guidance to vX.Y.Z"
git push -u origin BRANCH
gh pr create --title "chore: update modern-web-guidance to vX.Y.Z" --body-file BODY
```

Use this title for the commit and for the pull request: CI checks the title
of a pull request as a commit message. Put the gate table, the report and
the link into the body of the pull request. The link has the anchor of the
upstream `SKILL.md`, and the script does not compare that file. When the
file is the same in the two versions, the compare page does not list it,
and the link shows nothing there. Then say in the body that the file is the
same, and link the compare page with no anchor. When the upstream `SKILL.md`
of chrome-extensions changed, say that in the body too. Steps 7 and 8 are the
same for this pull request: the review of step 7 is required for it too.

#### After the transform stops

The transform stops the bump when upstream changed a line that it replaces
or compares. Then the change of the transform and the bump must be in one
pull request, and a person makes it on a computer. The changed transform can
refuse the release of the pin. Then a pull request with only the change of
the transform fails in CI at `sync-upstream.mjs verify`. The bump alone
stops at the transform. Do these steps in this order:

1. Read the whole upstream `SKILL.md` diff between the release of the pin and
   the new release.
2. Make a branch in a clone, and install the parser (step 2 of "Change a
   skill").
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
5. Run `bump-mwg.mjs` with `--version`, as above. This clone is not a new
   clone of `main`, because it has the commit of step 4. That is correct
   here: the script needs the changed transform.
6. Run the checks and commit, as above. All checks pass now. Push the branch
   and open the pull request, as above. Add to the body what you changed in
   the transform and why.
7. For the report of step 7 of the bump, start "Check modern-web-guidance"
   on `main` with the new version. The run ends red at the build, because
   `main` does not have the changed transform. All gates of its table must be
   "ok". Link that run in the body.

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
  remove the "Web guidance" text. Once the release is 3 days old, the
  update pull request of the bot also removes the skill, and the "Skills
  are current" job of a repository fails until a pull request that removes
  it merges.
- **One person.** A person can tell the agent not to use the skill in a
  session. No permanent personal opt-out is tested.

An npm version cannot change after its publish. But npm lets the publisher
unpublish it: in the first 72 hours when no other package in the registry
depends on it, and later only under more conditions. So pin a version by
hand only when it has the age of step 1 in "Update modern-web-guidance".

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
git push --no-follow-tags origin refs/tags/vX.Y.Z
```

With `--no-follow-tags`, git pushes only this tag, also in a clone that has
the setting `push.followTags`. If the push fails, the clone keeps the tag.
Then correct the cause and run only the push again.

After a modern-web-guidance bump, the job summary of "Release after a bump"
gives these commands with the next tag and the commit
(`scripts/release-commands.sh`). A person runs them in a shell, so the
script refuses a release in `upstream/sources.json` that is not `vX.Y.Z`,
and `check-repo.mjs` fails on one too. A pre-release tag does not count as
the latest tag. A pre-release tag on the bump commit does not stop the
commands. "Release after a bump" also opens an issue "Make the release
vX.Y.Z", once for each tag. When a second bump lands before the tag, it puts
the new commit and the new run into the open issue. The job writes only into
an issue that GitHub Actions opened, because each person can open an issue
with that title.

The issue is only a reminder, and it has no commands. A person who may edit
issues here can change its text, and its author stays `github-actions`. So
never run a command from an issue or from a comment. Open the Actions tab,
select the newest run of "Release after a bump" on `main` whose job summary
has commands, and copy them from there.

The tag command and the push command first read the release tags and `main`
of `origin`. They stop when a later release came after the run, when `main`
has another modern-web-guidance release, or when `main` does not have the
commit of the run. The push command also
compares the commit of the tag in the clone with the commit of the run. When
they are not the same, it stops. Then remove the tag with
`git tag -d vX.Y.Z`, and run the tag command again.

The job also reads `main` from `origin` and examines the latest release tag.
When that tag is not in the
history of the commit of the run, the run is stale. An example is a new run
of an old run after a later release. A run is also stale when `main` has
another modern-web-guidance release than the commit of the run, or does not
have that commit. The job then fails, gives no commands and opens no issue.
Do not make a tag for the commit of a stale run. The job fails in the same
way when the latest release tag is not on `main`. Then examine that tag, and
make the release by hand with a higher version.

The tag push starts the release workflow, which makes the GitHub release,
with notes from the merged pull requests. The workflow gives the commit of
the tag as the target of the release, then reads the release again. It fails
when the release does not name that commit or when the tag moved meanwhile.
Do not use such a release: make a new tag. A release that was there before
also fails the workflow when it names another commit than the tag. When it
names no commit, the workflow only warns, but a new attempt of the run fails.
When a release is bad, make a new release with the correction. If you
withdraw a release after the bot took it, for example because you mark it as
a pre-release, close its update pull requests in the consumers and delete
their branches. The bot does not replace the update of a newer release with
an older one, and reports such a repository as `held`.

The skills bot in the private bot repository looks for a new release every
six hours, and opens the update pull requests once the release is 3 days old
(see "Update pull requests"). A run by hand there cannot skip the 3 days:
before they pass, it takes the newest release that is old enough, which is an
older one. The bot does not take a tag without a GitHub release. If the
release workflow does not start, run it by hand:

```sh
gh workflow run release.yml -R qoax-community/qoax-agent-skills --ref main -f tag=vX.Y.Z
```

Consumers pin the action by the commit of the tag, not by the tag name. Do not
move or delete a tag after you push it: the bot and "Skills are current" skip
a tag that no longer names the commit of its GitHub release, and a tag with
no GitHub release. The skills CLI does not read the tags.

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
