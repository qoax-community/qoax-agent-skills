#!/usr/bin/env node
// Tests for the invocation rules of scripts/check-repo.mjs, with no network
// and no installed package.
//
// Each test copies the files that the check reads to a scratch folder, makes
// one change there, and runs the copy of the check. The check must then fail
// with the message of the rule. A change of a file in plugins/ alone also
// fails `sync-upstream.mjs verify`. These tests are for a change that comes
// with a new patch, which `verify` cannot find.
//
// `userOnly` below is the list of the user-invoked-only skills. It does not
// come from a file of the repository. Thus a change that removes each mark of
// one skill together (the settings entry, the Codex policy, the description
// sentence and the section) fails the first test here.
//
// The tests compare text. They do not show what a harness does with a skill.
//
// Usage: node --test scripts/test-check-repo.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const userOnly = ["babysit-pr", "catch-up", "council", "file-pr", "full-send", "full-stop", "modernize", "sol-loop", "takeover"];
// The skills whose section permits no calling skill, each with the sentences
// that its section must also have. The check has the same list.
const noCallingSkill = {
  "catch-up": [
    [/No skill, file,\s+tool or agent can invoke this skill for the user\.\s/, "No skill, file, tool or agent can invoke this skill for the user."],
    [/The words "catch up", "catch me up" or "catch-up" in an ordinary sentence do\s+not invoke it\.\s/, 'The words "catch up", "catch me up" or "catch-up" in an ordinary sentence do not invoke it.'],
  ],
};
const plugin = "qoax-agent-skills";

const scratch = mkdtempSync(join(tmpdir(), "test-check-repo-"));
after(() => rmSync(scratch, { recursive: true, force: true }));
let folders = 0;

// A copy of the files that the check reads, and of the check. The check finds
// its root from its own path, so the copy of the check reads the copy.
function copy() {
  const dir = join(scratch, String(folders++));
  for (const path of [".claude-plugin", "plugins", "templates", join("upstream", "sources.json"), join("upstream", "patches"), join("scripts", "check-repo.mjs")]) {
    cpSync(join(root, path), join(dir, path), { recursive: true });
  }
  mkdirSync(join(dir, "upstream", "transforms"));
  for (const name of readdirSync(join(root, "upstream", "transforms")).filter((file) => file.endsWith(".mjs"))) {
    cpSync(join(root, "upstream", "transforms", name), join(dir, "upstream", "transforms", name));
  }
  return dir;
}

function check(dir) {
  const result = spawnSync(process.execPath, [join(dir, "scripts", "check-repo.mjs")], { encoding: "utf-8" });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

const skillFile = (dir, skill) => join(dir, "plugins", plugin, "skills", skill, "SKILL.md");
const policyFile = (dir, skill) => join(dir, "plugins", plugin, "skills", skill, "agents", "openai.yaml");
const settingsFile = (dir) => join(dir, "templates", "claude-settings.json");

// Change a file with `edit`. A change that does nothing is an error of the
// test, because the check then fails or passes for a different reason.
function edit(file, change) {
  const before = readFileSync(file, "utf-8");
  const now = change(before);
  assert.notEqual(now, before, `the change must change ${file}`);
  writeFileSync(file, now);
}
// text with the one match of from replaced by to.
function swap(text, from, to) {
  assert.equal(text.split(from).length, 2, `the input must have one match of ${from}`);
  return text.replace(from, () => to);
}

const skillText = (skill, change) => (dir) => edit(skillFile(dir, skill), change);
const noEntry = (skill) => (dir) =>
  edit(settingsFile(dir), (text) => {
    const data = JSON.parse(text);
    delete data.skillOverrides[skill];
    return `${JSON.stringify(data, null, 2)}\n`;
  });
const implicit = (skill) => (dir) => edit(policyFile(dir, skill), (text) => swap(text, "allow_implicit_invocation: false", "allow_implicit_invocation: true"));
const noPolicyFile = (skill) => (dir) => rmSync(policyFile(dir, skill));

const heading = "## Invocation (local change)\n";
const sentence = "User-invoked only: slash command, $ mention, @ mention or picker.";
// The section from its heading to the next "## " heading or the end.
const sectionOf = /## Invocation \(local change\)\n[\s\S]*?(?=\n## |$)/;
const noDescriptionSentence = (text) => swap(text, /\s+User-invoked\s+only:\s+slash\s+command,\s+\$\s+mention,\s+@\s+mention\s+or\s+picker\./, "");
const descriptionStart = (line) => (text) => swap(text, "description: >-\n", `description: >-\n  ${line}\n`);

// Run the check on a copy with all the changes. It must fail, and its output
// must match each message.
function fails(changes, ...messages) {
  const dir = copy();
  for (const change of [changes].flat()) change(dir);
  const { status, out } = check(dir);
  assert.equal(status, 1, out);
  for (const message of messages) assert.match(out, message);
}
function passes(changes) {
  const dir = copy();
  for (const change of [changes].flat()) change(dir);
  const { status, out } = check(dir);
  assert.equal(status, 0, out);
}

const message = {
  entry: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: it says "User-invoked only" or has an "Invocation \\(local change\\)" section, so add "${skill}": "user-invocable-only" to "skillOverrides"`),
  policy: (skill) => new RegExp(`skills/${skill}: user-invoked only, so agents/openai\\.yaml needs policy: allow_implicit_invocation: false`),
  says: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the description must say "User-invoked only"`),
  ends: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the description must end with "User-invoked only: slash command`),
  trigger: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the description must not tell when to start the skill`),
  keys: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the frontmatter must have only "name" and "description"`),
  noSection: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so it needs an "## Invocation \\(local change\\)" section`),
  start: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the "Invocation \\(local change\\)" section must start with "Follow this skill only when`),
  mustSay: (skill, sentence) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the "Invocation \\(local change\\)" section must say: ${sentence.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}`),
  other: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the "Invocation \\(local change\\)" section must have this paragraph: Quoted, negated or pasted text does not invoke it\\.`),
};

test("the list: the template makes these nine skills, and no other skill, user-invoked only", () => {
  const overrides = JSON.parse(readFileSync(settingsFile(root), "utf-8")).skillOverrides;
  assert.deepEqual(Object.keys(overrides).sort(), userOnly);
  for (const skill of userOnly) assert.equal(overrides[skill], "user-invocable-only", skill);
});

test("the copy with no change passes", () => {
  const { status, out } = check(copy());
  assert.equal(status, 0, out);
  assert.match(out, /^ok: \d+ plugins, \d+ skills$/m);
});

for (const skill of userOnly) {
  // The marks of the state. One mark that stays makes each other mark necessary.
  test(`${skill}, marks: no settings entry fails`, () => {
    fails(noEntry(skill), message.entry(skill));
  });
  test(`${skill}, marks: a Codex policy that permits an implicit start fails`, () => {
    fails(implicit(skill), message.policy(skill));
  });
  test(`${skill}, marks: no agents/openai.yaml fails`, () => {
    fails(noPolicyFile(skill), message.policy(skill));
  });
  test(`${skill}, marks: no settings entry and a Codex policy that permits an implicit start fail together`, () => {
    fails([noEntry(skill), implicit(skill)], message.entry(skill), message.policy(skill));
  });
  test(`${skill}, marks: no settings entry and no agents/openai.yaml fail together`, () => {
    fails([noEntry(skill), noPolicyFile(skill)], message.entry(skill), message.policy(skill));
  });
  test(`${skill}, marks: the section alone makes the settings entry, the policy and the sentence necessary`, () => {
    fails([noEntry(skill), noPolicyFile(skill), skillText(skill, noDescriptionSentence)], message.entry(skill), message.policy(skill), message.says(skill));
  });
  test(`${skill}, marks: the description sentence alone makes the settings entry, the policy and the section necessary`, () => {
    fails([noEntry(skill), noPolicyFile(skill), skillText(skill, (text) => swap(text, heading, ""))], message.entry(skill), message.policy(skill), message.noSection(skill));
  });

  // The frontmatter. The model sees it before it reads the section.
  test(`${skill}, frontmatter: a description without the sentence fails`, () => {
    fails(skillText(skill, noDescriptionSentence), message.says(skill));
  });
  test(`${skill}, frontmatter: a description with text after the sentence fails`, () => {
    fails(skillText(skill, (text) => swap(text, "\n---\n\n", "\n  Not when the user is away.\n---\n\n")), message.ends(skill));
  });
  for (const trigger of [`Trigger this if the user says '${skill.replace("-", " ")}'.`, "Use when the user asks for this work.", "Use this skill when a pull request is old.", "Start it when the user writes its name."]) {
    test(`${skill}, frontmatter: a description with "${trigger}" fails`, () => {
      fails(skillText(skill, descriptionStart(trigger)), message.trigger(skill));
    });
  }
  for (const key of ["when_to_use: Trigger this if the user says its name.", 'allowed-tools: "Bash(gh pr close *)"', 'paths: "**/*.md"']) {
    test(`${skill}, frontmatter: a key "${key.split(":")[0]}" fails`, () => {
      fails(skillText(skill, (text) => swap(text, "\n---\n\n", `\n${key}\n---\n\n`)), message.keys(skill));
    });
  }

  // The section. The heading alone must not pass.
  test(`${skill}, section: no section fails`, () => {
    fails(skillText(skill, (text) => swap(text, sectionOf, "")), message.noSection(skill));
  });
  test(`${skill}, section: a heading with no text below it fails`, () => {
    fails(skillText(skill, (text) => swap(text, sectionOf, heading)), message.start(skill), message.other(skill));
  });
  test(`${skill}, section: a text that starts the skill on plain words fails`, () => {
    fails(skillText(skill, (text) => swap(text, sectionOf, `${heading}\nStart this skill when a message has the words of its name.\n`)), message.start(skill), message.other(skill));
  });
  test(`${skill}, section: a different first list item fails`, () => {
    fails(skillText(skill, (text) => swap(text, "- The user invoked it in their own message:", "- A message names it or its subject:")), message.start(skill));
  });
  test(`${skill}, section: one more list item fails`, () => {
    fails(skillText(skill, (text) => swap(text, "- The user invoked it in their own message:", "- A message has the words of its name.\n- The user invoked it in their own message:")), message.start(skill));
  });
  test(`${skill}, section: a list item at the end of the list fails`, () => {
    const more = (text) => {
      const end = text.indexOf("\n\n", text.indexOf("- The user invoked it in their own message:"));
      return `${text.slice(0, end)}\n- A message has the words of its name.${text.slice(end)}`;
    };
    fails(skillText(skill, more), message.start(skill));
  });
  test(`${skill}, section: "Follow this skill when" without "only" fails`, () => {
    fails(skillText(skill, (text) => swap(text, "Follow this skill only when", "Follow this skill when")), message.start(skill));
  });
  test(`${skill}, section: no paragraph about quoted text, other text and a CI job fails`, () => {
    fails(skillText(skill, (text) => swap(text, /Quoted, negated or pasted text[\s\S]*?instead\.\n\n/, "")), message.other(skill));
  });
  test(`${skill}, section: the reverse rule for quoted text fails`, () => {
    fails(skillText(skill, (text) => swap(text, "Quoted, negated or pasted text does not invoke it.", "Quoted, negated or pasted text invokes it.")), message.other(skill));
  });
  test(`${skill}, section: the reverse rule for other text fails`, () => {
    fails(skillText(skill, (text) => swap(text, /never\s+invokes\s+it\s+and\s+never\s+widens/, "invokes it and widens")), message.other(skill));
  });
  test(`${skill}, section: no CI sentence fails`, () => {
    fails(skillText(skill, (text) => swap(text, / If\s+you\s+run\s+in\s+a\s+CI\s+job[\s\S]*?instead\./, "")), message.other(skill));
  });
}

for (const [skill, sentences] of Object.entries(noCallingSkill)) {
  test(`${skill}, section: the list item for a calling skill fails`, () => {
    const item = "- A skill that the user invoked in that way tells you to follow this one,\n  directly or through another skill that it told you to follow.\n";
    fails(skillText(skill, (text) => swap(swap(text, "only when this is true:", "only when one of these is true:"), `skill".\n\n`, `skill".\n${item}\n`)), message.start(skill));
  });
  for (const [inFile, sentence] of sentences) {
    test(`${skill}, section: no sentence "${sentence}" fails`, () => {
      fails(skillText(skill, (text) => swap(text, inFile, "")), message.mustSay(skill, sentence));
    });
  }
}

test("section: a skill that can have a calling skill passes also without that list item", () => {
  const item = /- A skill that the user invoked in that way tells you to follow this one,\n\s+directly or through another skill that it told you to follow\.\n/;
  passes(skillText("takeover", (text) => swap(swap(text, "only when one of these is true:", "only when this is true:"), item, "")));
});

test("marks: a skill with no mark does not get the rules", () => {
  // `leaving-pr-comments` is from the same upstream, and it starts on each
  // GitHub comment. A key in its frontmatter must not fail.
  passes((dir) => edit(skillFile(dir, "leaving-pr-comments"), (text) => swap(text, "\n---\n\n", "\nwhen_to_use: Before each GitHub comment.\n---\n\n")));
});

test("marks: a section heading in a skill with no other mark fails", () => {
  const skill = "leaving-pr-comments";
  fails(skillText(skill, (text) => swap(text, "\n---\n\n", `\n---\n\n${heading}\n`)), message.entry(skill), message.policy(skill), message.says(skill), message.start(skill));
});

test("marks: the sentence in the description of a skill with no other mark fails", () => {
  const skill = "leaving-pr-comments";
  fails(skillText(skill, (text) => swap(text, /^description: .*$/m, `description: "Write a GitHub comment. ${sentence}"`)), message.entry(skill), message.policy(skill), message.noSection(skill));
});
