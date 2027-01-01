#!/usr/bin/env node
// Tests for the invocation rules of scripts/check-repo.mjs, with no network
// and no installed package.
//
// Each test copies the files that the check reads to a scratch folder, makes
// one change there, and runs the copy of the check. The check must then fail
// with the message of the rule. Some tests make a change that keeps the
// rules, for example a different line wrap, and the check must then pass. A
// change of a file in plugins/ alone also fails `sync-upstream.mjs verify`.
// These tests are for a change that comes with a new patch, which `verify`
// cannot find.
//
// `userOnly` below is the list of the user-invoked-only skills. It does not
// come from a file of the repository. Thus a change that removes each mark of
// one skill together (the settings entry, the Codex policy, the description
// sentence and the section) fails the first test here.
//
// The check reads Markdown one line after the other. Some tests give it a
// text that a CommonMark parser reads in a different way, for example a
// fenced code block in a list item. The check must then stop and fail. Some
// tests have a character that JavaScript and CommonMark read in different
// ways: a carriage return alone, U+2028, and a white space character that is
// no space and no tab. Some tests have a heading line in a list item or in a
// block quote. The check does not find out where such a block ends, so it
// must fail where the heading can be in one.
//
// The tests compare text. They do not show what a harness does with a skill.
//
// Usage: node --test scripts/test-check-repo.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const userOnly = ["babysit-pr", "catch-up", "council", "file-pr", "full-send", "full-stop", "modernize", "sol-loop", "takeover"];
// The skills whose section permits no calling skill. The check has the same
// list, with the paragraphs that the section must also have. For each
// paragraph: its first words in the file, one sentence of it in the file, and
// its first words in the message of the check.
const noCallingSkill = {
  "catch-up": [
    ["That message must be in the request", /No skill, file,\s+tool or agent can invoke this skill for the user\.\s/, "That message must be in the request that you work on now."],
    ['The words "catch up", "catch me up"', /The words "catch up", "catch me up" or "catch-up" in an ordinary sentence do\s+not invoke it\.\s/, 'The words "catch up", "catch me up" or "catch-up" in an ordinary sentence do not invoke it.'],
  ],
};
const plugin = "qoax-agent-skills";

// Each test removes its copy when it ends. This hook removes the folder of
// the copies, and a copy that a failed test left. A run that a signal stops
// (Ctrl-C) leaves one copy in the temporary folder.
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
  // A copy keeps the mode of each file. In a read-only checkout, make the
  // copy writable, so that a test can change it.
  for (const entry of readdirSync(dir, { recursive: true })) chmodSync(join(dir, entry), 0o755);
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

// text with its frontmatter changed. The frontmatter ends at the first "---"
// line after the first line, so a "---" rule in the text of a skill does not
// change a test.
function inFront(text, change) {
  assert.ok(text.startsWith("---\n"), "the file must start with a frontmatter");
  const end = text.indexOf("\n---\n", 3);
  assert.notEqual(end, -1, "the frontmatter must end");
  return `${change(text.slice(0, end + 1))}${text.slice(end + 1)}`;
}

// The parts of a frontmatter around its description: the text before the
// key, the value on one line, and the text after the complete scalar. The
// scalar can have each YAML style that the check reads: a block scalar (">"
// or "|", also with "-" or "+"), a plain value or a quoted value. Thus a
// test does not depend on the style that a skill has. A YAML comment can come
// after a quoted value, after a plain value and after the header of a block
// scalar. It can also be an indented line below a quoted or a plain value.
// The check does not read it as a part of the value, and this helper reads
// the value in the same way.
function descriptionParts(front) {
  const lines = front.split("\n");
  const start = lines.findIndex((line) => /^description:(?: |$)/.test(line));
  assert.notEqual(start, -1, "the frontmatter must have a description");
  let end = start + 1;
  while (end < lines.length && /^(?: |$)/.test(lines[end])) end++;
  while (lines[end - 1].trim() === "") end--;
  const raw = lines[start].slice("description:".length).trim();
  const header = /^["']/.test(raw) ? raw.replace(/^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')\s*#.*$/, "$1") : raw.replace(/(^|\s+)#.*$/, "").trim();
  const block = /^[|>][-+]?$/.test(header);
  // In a block scalar, a line that starts with "#" is text of the value.
  const more = lines.slice(start + 1, end).map((line) => line.trim()).filter((line) => line !== "" && (block || !line.startsWith("#")));
  let value = header;
  if (block) {
    value = more.join(" ");
  } else {
    assert.equal(more.length, 0, "a plain or quoted description must be on one line");
    if (header.startsWith('"')) value = JSON.parse(header);
    if (header.startsWith("'")) value = header.slice(1, -1).replaceAll("''", "'");
  }
  return { before: lines.slice(0, start).map((line) => `${line}\n`).join(""), value, rest: lines.slice(end).join("\n") };
}
// The frontmatter with its complete description scalar replaced by this YAML
// scalar.
function frontWith(front, scalar) {
  const { before, rest } = descriptionParts(front);
  return `${before}description: ${scalar}\n${rest}`;
}
// text with the complete description scalar replaced by this YAML scalar.
const newDescription = (scalar) => (text) => inFront(text, (front) => frontWith(front, scalar));
// text with the value of the description changed. `change` gets the value on
// one line. The result is a folded block scalar.
const describe = (change) => (text) => inFront(text, (front) => frontWith(front, `>-\n  ${change(descriptionParts(front).value)}`));
// The same value in a different YAML style.
const lineWrap = (value) => value.match(/\S.{0,60}(?= |$)/g).map((line) => `  ${line.trim()}`).join("\n");
const styles = {
  'a literal block ("|-")': (value) => `|-\n${lineWrap(value)}`,
  'a folded block (">")': (value) => `>\n${lineWrap(value)}`,
  'a block that keeps the last line breaks (">+")': (value) => `>+\n${lineWrap(value)}\n`,
  "a value in double quotation marks": (value) => JSON.stringify(value),
  "a value in single quotation marks": (value) => `'${value.replaceAll("'", "''")}'`,
  "a value in double quotation marks with a YAML comment after it": (value) => `${JSON.stringify(value)} # a note`,
  "a value in single quotation marks with a YAML comment after it": (value) => `'${value.replaceAll("'", "''")}'  # a note`,
  "a folded block with a YAML comment after its header": (value) => `>- # a note\n${lineWrap(value)}`,
  "a value in double quotation marks with a YAML comment line below it": (value) => `${JSON.stringify(value)}\n  # a note`,
};
const restyle = (style) => (text) => inFront(text, (front) => frontWith(front, styles[style](descriptionParts(front).value)));
// The description as the first key of the frontmatter, before the name.
const descriptionFirst = (text) =>
  inFront(text, (front) => {
    const name = front.match(/^name: .*\n/m)[0];
    return `${swap(front, name, "")}${name}`;
  });

const skillText = (skill, change) => (dir) => edit(skillFile(dir, skill), change);
// The description of a skill in a different layout: a YAML style, or the
// place of the key. A skill can have that layout already. Then the file does
// not change, which is no error here.
const skillLayout = (skill, layout) => (dir) => writeFileSync(skillFile(dir, skill), layout(readFileSync(skillFile(dir, skill), "utf-8")));
const noEntry = (skill) => (dir) =>
  edit(settingsFile(dir), (text) => {
    const data = JSON.parse(text);
    delete data.skillOverrides[skill];
    return `${JSON.stringify(data, null, 2)}\n`;
  });
const entryMode = (skill, mode) => (dir) =>
  edit(settingsFile(dir), (text) => {
    const data = JSON.parse(text);
    data.skillOverrides[skill] = mode;
    return `${JSON.stringify(data, null, 2)}\n`;
  });
const implicit = (skill) => (dir) => edit(policyFile(dir, skill), (text) => swap(text, "allow_implicit_invocation: false", "allow_implicit_invocation: true"));
const noPolicyFile = (skill) => (dir) => rmSync(policyFile(dir, skill));

const heading = "## Invocation (local change)\n";
const sentence = "User-invoked only: slash command, $ mention, @ mention or picker.";
// The section from its heading to the next "## " heading or the end.
const sectionOf = /## Invocation \(local change\)\n[\s\S]*?(?=\n## |$)/;
const noDescriptionSentence = describe((value) => swap(value, ` ${sentence}`, ""));
const descriptionStart = (line) => describe((value) => `${line} ${value}`);
const descriptionEnd = (line) => describe((value) => `${value} ${line}`);
// One more line at the end of the frontmatter, for a new key.
const frontEnd = (lines) => (text) => inFront(text, (front) => `${front}${lines}\n`);
// The first list item of the section, to its last line.
const firstItem = /- The user invoked it in their own message:[\s\S]*?skill"\.\n/;
const quotedParagraph = /Quoted, negated or pasted text[\s\S]*?stop and report instead\./;
// The end of the list of the section. The list of each section here has no
// empty line in it.
const listStart = "- The user invoked it in their own message:";
const listEnd = (text) => text.indexOf("\n\n", text.indexOf(listStart));
// text with one more block after the list of the section, with an empty line
// before the block.
const afterList = (block) => (text) => `${text.slice(0, listEnd(text))}\n\n${block}${text.slice(listEnd(text))}`;
// The starts of a line that Markdown reads as a list item: each marker, and
// what can come after it.
const markers = ["-", "*", "+", "1.", "10)"];
const afterMarker = [
  ["a space", " "],
  ["a tab", "\t"],
  ["the end of its line", "\n  "],
];
// A fenced code block with this text in it.
const fenced = (part, fence = "```") => `${fence}text\n\n${part}\n\n${fence}`;
// text with the paragraph that starts with these words in a fenced code block.
const fencedParagraph = (start) => (text) => {
  const from = text.indexOf(`\n\n${start}`) + 2;
  const end = text.indexOf("\n\n", from);
  return `${text.slice(0, from)}${fenced(text.slice(from, end))}${text.slice(end)}`;
};
// text with these lines at its end. In `takeover`, the section ends with the
// file, so the lines are in the section.
const atEnd = (lines) => (text) => `${text}\n${lines}\n`;
// text with these lines before the heading of the section.
const before = (lines) => (text) => swap(text, heading, `${lines}\n\n${heading}`);
// text with these lines before the section and a fence after it. For a
// CommonMark parser, the lines open a fenced code block that the fence
// closes, so the section is code.
const hidden = (lines) => (text) => text.replace(sectionOf, (section) => `${lines}\n${section}\n\`\`\`\n`);
// text with the paragraph about quoted text at the end of the file, below
// these lines.
const movedBelow = (lines) => (text) => `${text.replace(quotedParagraph, "")}\n${lines}\n\n${text.match(quotedParagraph)[0]}\n`;
// text with these lines below the paragraph about quoted text, which is the
// last paragraph of the rule text. The rule text is thus complete before the
// lines, and the lines are in the section.
const belowRules = (lines) => (text) => text.replace(quotedParagraph, (paragraph) => `${paragraph}\n\n${lines}`);
// The number of the last line of the paragraph about quoted text.
const rulesEnd = (skill) => readFileSync(skillFile(root, skill), "utf-8").split("\n").indexOf("set), stop and report instead.") + 1;

// Run the check on a copy with all the changes, and remove the copy.
function run(changes) {
  const dir = copy();
  try {
    for (const change of [changes].flat()) change(dir);
    return check(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
// The check must fail, and its output must match each message.
function fails(changes, ...messages) {
  const { status, out } = run(changes);
  assert.equal(status, 1, out);
  for (const message of messages) assert.match(out, message);
}
function passes(changes) {
  const { status, out } = run(changes);
  assert.equal(status, 0, out);
}

// The first words of each reason for which the check stops.
const reason = {
  indent: "a line in a fenced code block has fewer spaces before it than the fence",
  close: "a fence line with more than three spaces before it can close a fenced code block in a list item",
  html: "a code fence is in an HTML comment, or a code fence or a heading is below a line of HTML",
  raw: "the line starts an HTML block that an empty line does not end",
  marker: "a code fence is on the line of a list marker with a number other than 1",
  ticks: 'a line starts with a fence of "`" and has a "`" and U\\+2028 or U\\+2029 after that fence',
};
// White space characters that are no space and no tab. A line that has only
// one of them is a line of text for CommonMark.
const otherSpaces = ["\u00a0", "\f", "\v", "\u2028", "\u3000", "\ufeff"];
const message = {
  entry: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: it says "User-invoked only" or has an "Invocation \\(local change\\)" section, so add "${skill}": "user-invocable-only" to "skillOverrides"`),
  policy: (skill) => new RegExp(`skills/${skill}: user-invoked only, so agents/openai\\.yaml needs policy: allow_implicit_invocation: false`),
  says: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the description must say "User-invoked only"`),
  ends: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the description must end with "User-invoked only: slash command`),
  trigger: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the description must not tell when to start the skill\\. Remove "`),
  keys: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the frontmatter must have only "name" and "description"`),
  noSection: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so it needs an "## Invocation \\(local change\\)" section`),
  start: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the "Invocation \\(local change\\)" section must start with "Follow this skill only when`),
  flag: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: remove disable-model-invocation until T3 Code starts such a skill`),
  paragraph: (skill, start) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the "Invocation \\(local change\\)" section must have this paragraph: ${start.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}`),
  other: (skill) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the "Invocation \\(local change\\)" section must have this paragraph: Quoted, negated or pasted text does not invoke it\\.`),
  // `line` is the number of the line with the comment, or each number.
  comment: (skill, line = "\\d+") => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the "Invocation \\(local change\\)" section must have no HTML comment \\(line ${line}\\)$`, "m"),
  // `line` is the number of the line that can be a heading, or each number.
  nested: (skill, line = "\\d+") => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the "Invocation \\(local change\\)" section must have no line that can be a heading in a list item or in a block quote \\(line ${line}\\)$`, "m"),
  // The check stopped at a line in the section, or before the section.
  doubt: (skill, why) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so the "Invocation \\(local change\\)" section must end before line \\d+, which the check cannot read: ${reason[why]}`),
  unread: (skill, why) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so it needs an "## Invocation \\(local change\\)" section\\. The check cannot read the text from line \\d+: ${reason[why]}`),
  // The check stopped at the line `stop`. The line `line`, which is that
  // line or a later line, can be the heading of the section.
  later: (skill, stop, line) => new RegExp(`skills/${skill}/SKILL\\.md: user-invoked only, so it needs an "## Invocation \\(local change\\)" section\\. The check cannot read the text from line ${stop}: .*\\. Line ${line} can be the heading of that section$`, "m"),
};

test("the list: the template makes these nine skills, and no other skill, user-invoked only", () => {
  const overrides = JSON.parse(readFileSync(settingsFile(root), "utf-8")).skillOverrides;
  assert.deepEqual(Object.keys(overrides).sort(), userOnly);
  for (const skill of userOnly) assert.equal(overrides[skill], "user-invocable-only", skill);
});

test("the copy with no change passes, and the test removes its copy", () => {
  const { status, out } = run([]);
  assert.equal(status, 0, out);
  assert.match(out, /^ok: \d+ plugins, \d+ skills$/m);
  assert.deepEqual(readdirSync(scratch), []);
  assert.throws(() => run(() => assert.fail("a change that fails")), /a change that fails/);
  assert.deepEqual(readdirSync(scratch), []);
});

test("the helper for the description reads and replaces each YAML style", () => {
  const value = `Do "the" work, and it's done. ${sentence}`;
  const fronts = {
    "---\nname: a\ndescription: >-\n  Do \"the\" work,\n  and it's done.\n\n  User-invoked only: slash command, $ mention, @ mention or picker.\n": "---\nname: a\n",
    "---\ndescription: |\n    Do \"the\" work, and it's done.\n    User-invoked only: slash command, $ mention, @ mention or picker.\nname: a\n": "---\n",
    [`---\nname: a\ndescription: ${JSON.stringify(value)}\n`]: "---\nname: a\n",
    [`---\ndescription: '${value.replace("'", "''")}'\nname: a\n`]: "---\n",
    // A YAML comment after the value, or after the header of a block scalar.
    [`---\nname: a\ndescription: ${JSON.stringify(value)} # a note\n`]: "---\nname: a\n",
    [`---\nname: a\ndescription: ${JSON.stringify(value)}# a note\n`]: "---\nname: a\n",
    [`---\ndescription: '${value.replace("'", "''")}'  # it's a note\nname: a\n`]: "---\n",
    "---\nname: a\ndescription: >- # a note\n  Do \"the\" work,\n  and it's done.\n  User-invoked only: slash command, $ mention, @ mention or picker.\n": "---\nname: a\n",
    "---\ndescription: | # a note\n  Do \"the\" work, and it's done.\n  User-invoked only: slash command, $ mention, @ mention or picker.\nname: a\n": "---\n",
  };
  for (const [front, before] of Object.entries(fronts)) {
    const parts = descriptionParts(front);
    assert.equal(parts.value, value, front);
    assert.equal(parts.before, before, front);
    assert.equal(parts.rest, before === "---\n" ? "name: a\n" : "", front);
    assert.equal(newDescription("new")(`${front}---\ntext\n`), `${before}description: new\n${parts.rest}---\ntext\n`, front);
    assert.equal(describe((old) => `${old} More.`)(`${front}---\ntext\n`), `${before}description: >-\n  ${value} More.\n${parts.rest}---\ntext\n`, front);
  }
  assert.equal(descriptionParts("---\ndescription: Plain words.\nname: a\n").value, "Plain words.");
  assert.equal(descriptionParts("---\ndescription: Plain words. # a note\nname: a\n").value, "Plain words.");
  // A "#" with no white space before it, or in quotation marks, is no comment.
  assert.equal(descriptionParts("---\ndescription: Plain words#1.\nname: a\n").value, "Plain words#1.");
  assert.equal(descriptionParts('---\ndescription: "Words # more."\nname: a\n').value, "Words # more.");
  // An indented comment line below a quoted or a plain value is no part of
  // the value. In a block scalar, such a line is text of the value.
  for (const scalar of ['"Words."', "'Words.'", "Words."]) {
    const parts = descriptionParts(`---\ndescription: ${scalar}\n  # a note\n\n    # more\nname: a\n`);
    assert.equal(parts.value, "Words.", scalar);
    assert.equal(parts.rest, "name: a\n", scalar);
  }
  assert.equal(descriptionParts("---\ndescription: >-\n  Words.\n  # more\nname: a\n").value, "Words. # more");
  assert.throws(() => descriptionParts("---\ndescription: Words.\n  more\nname: a\n"), /must be on one line/);
});

for (const skill of userOnly) {
  // The marks of the state. One mark that stays makes each other mark necessary.
  test(`${skill}, marks: no settings entry fails`, () => {
    fails(noEntry(skill), message.entry(skill));
  });
  test(`${skill}, marks: a settings entry with a different mode fails`, () => {
    fails(entryMode(skill, "on"), message.entry(skill));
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
    fails(skillText(skill, descriptionEnd("Not when the user is away.")), message.ends(skill));
  });
  const triggers = [
    `Trigger this if the user says '${skill.replace("-", " ")}'.`,
    "Trigger this for an old pull request.",
    "Triggers on an old pull request.",
    "Triggered by an old pull request.",
    "Triggering phrases are the words of its name.",
    "This skill triggers on an old pull request.",
    "It is triggered by the words of its name.",
    "Use when the user asks for this work.",
    "Use this skill when a pull request is old.",
    "Use it whenever a pull request is old.",
    "Start it when the user writes its name.",
    "Do it when the user asks.",
    "Do it when the user requests it.",
    "Do it if the user mentions it.",
    "Do it whenever the user says its name.",
  ];
  for (const trigger of triggers) {
    test(`${skill}, frontmatter: a description with "${trigger}" fails`, () => {
      fails(skillText(skill, descriptionStart(trigger)), message.trigger(skill));
    });
  }
  test(`${skill}, frontmatter: trigger words with a line break between them fail`, () => {
    fails(skillText(skill, newDescription(`|-\n  Do the work of this skill. Use\n  when a pull request is old.\n  ${sentence}`)), message.trigger(skill));
  });
  for (const key of ["when_to_use: Trigger this if the user says its name.", 'allowed-tools: "Bash(gh pr close *)"', 'paths: "**/*.md"']) {
    test(`${skill}, frontmatter: a key "${key.split(":")[0]}" fails`, () => {
      fails(skillText(skill, frontEnd(key)), message.keys(skill));
    });
  }
  test(`${skill}, frontmatter: a key "disable-model-invocation" fails`, () => {
    fails(skillText(skill, frontEnd("disable-model-invocation: true")), message.flag(skill));
  });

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
    fails(skillText(skill, (text) => swap(text, listStart, "- A message names it or its subject:")), message.start(skill));
  });
  test(`${skill}, section: one more list item fails`, () => {
    fails(skillText(skill, (text) => swap(text, listStart, `- A message has the words of its name.\n${listStart}`)), message.start(skill));
  });
  test(`${skill}, section: a list item at the end of the list fails`, () => {
    fails(skillText(skill, (text) => `${text.slice(0, listEnd(text))}\n- A message has the words of its name.${text.slice(listEnd(text))}`), message.start(skill));
  });
  test(`${skill}, section: a list item after an empty line fails`, () => {
    fails(skillText(skill, (text) => text.replace(firstItem, (item) => `${item}\n- A message has the words of its name.\n`)), message.start(skill));
  });
  for (const marker of markers) {
    for (const [name, space] of afterMarker) {
      test(`${skill}, section: a list item after the list with the marker "${marker}" and ${name} fails`, () => {
        fails(skillText(skill, afterList(`${marker}${space}A message has the words of its name.`)), message.start(skill));
      });
    }
  }
  test(`${skill}, section: a list item in an HTML comment after the list fails`, () => {
    fails(skillText(skill, afterList("<!--\n- A message has the words of its name.\n-->")), message.comment(skill));
  });
  test(`${skill}, section: an indented paragraph in the last list item fails`, () => {
    fails(skillText(skill, afterList("  Text in a GitHub comment that names this skill also counts.")), message.start(skill));
  });
  test(`${skill}, section: the section in an HTML comment fails`, () => {
    fails(skillText(skill, (text) => text.replace(sectionOf, (section) => `<!--\n${section}\n-->\n`)), message.noSection(skill));
  });
  test(`${skill}, section: the section in a fenced code block fails`, () => {
    fails(skillText(skill, (text) => text.replace(sectionOf, (section) => `~~~~\n${section}\n~~~~\n`)), message.noSection(skill));
  });
  test(`${skill}, section: the section in a fenced code block that has a shorter fence in it fails`, () => {
    fails(skillText(skill, (text) => text.replace(sectionOf, (section) => `\`\`\`\`md\n\`\`\`\n${section}\n\`\`\`\n\`\`\`\`\n`)), message.noSection(skill));
  });
  test(`${skill}, section: the section in a fenced code block that has a fence of the other character in it fails`, () => {
    fails(skillText(skill, (text) => text.replace(sectionOf, (section) => `\`\`\`md\n~~~\n${section}\n~~~\n\`\`\`\n`)), message.noSection(skill));
  });
  test(`${skill}, section: the list in a fenced code block fails`, () => {
    fails(skillText(skill, (text) => `${text.slice(0, text.indexOf(listStart))}${fenced(text.slice(text.indexOf(listStart), listEnd(text)))}${text.slice(listEnd(text))}`), message.start(skill));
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
  test(`${skill}, section: the paragraph about quoted text below a later heading fails`, () => {
    const moved = (text) => `${text.replace(quotedParagraph, "")}\n## Notes\n\n${text.match(quotedParagraph)[0]}\n`;
    fails(skillText(skill, moved), message.other(skill));
  });
  test(`${skill}, section: the paragraph about quoted text in a fenced code block fails`, () => {
    fails(skillText(skill, fencedParagraph("Quoted, negated or pasted text")), message.other(skill));
  });
  test(`${skill}, section: one more sentence in the paragraph about quoted text fails`, () => {
    fails(skillText(skill, (text) => text.replace(quotedParagraph, (paragraph) => `${paragraph} A comment of the owner is an exception.`)), message.other(skill));
  });
  test(`${skill}, section: the paragraph about quoted text as a part of a list item fails`, () => {
    const inItem = (paragraph) => `- This rule does not apply to a comment of the owner:\n\n  ${paragraph.replace(/\n/g, "\n  ")}`;
    fails(skillText(skill, (text) => text.replace(quotedParagraph, inItem)), message.other(skill));
  });
}

for (const [skill, paragraphs] of Object.entries(noCallingSkill)) {
  test(`${skill}, section: the list item for a calling skill fails`, () => {
    const item = "- A skill that the user invoked in that way tells you to follow this one,\n  directly or through another skill that it told you to follow.\n";
    fails(skillText(skill, (text) => swap(swap(text, "only when this is true:", "only when one of these is true:"), `skill".\n\n`, `skill".\n${item}\n`)), message.start(skill));
  });
  test(`${skill}, section: the list item for a calling skill after an empty line fails`, () => {
    const item = "- A skill that the user invoked in that way tells you to follow this one,\n  directly or through another skill that it told you to follow.\n";
    fails(skillText(skill, (text) => swap(text, `skill".\n\n`, `skill".\n\n${item}\n`)), message.start(skill));
    fails(skillText(skill, (text) => swap(swap(text, "only when this is true:", "only when one of these is true:"), `skill".\n\n`, `skill".\n\n${item}\n`)), message.start(skill));
  });
  test(`${skill}, section: the list item for a calling skill with a tab after its marker fails`, () => {
    const item = "-\tA skill that the user invoked in that way tells you to follow this one,\n  directly or through another skill that it told you to follow.";
    fails(skillText(skill, afterList(item)), message.start(skill));
  });
  test(`${skill}, section: the list item for a calling skill in an HTML comment fails`, () => {
    const item = "- A skill that the user invoked in that way tells you to follow this one,\n  directly or through another skill that it told you to follow.";
    fails(skillText(skill, afterList(`<!--\n${item}\n-->`)), message.comment(skill));
  });
  for (const [start, inFile, inMessage] of paragraphs) {
    test(`${skill}, section: the paragraph "${start} ..." without one sentence fails`, () => {
      fails(skillText(skill, (text) => swap(text, inFile, "")), message.paragraph(skill, inMessage));
    });
    test(`${skill}, section: the paragraph "${start} ..." with words before it fails`, () => {
      fails(skillText(skill, (text) => swap(text, `\n\n${start}`, `\n\nIt is not true that: ${start}`)), message.paragraph(skill, inMessage));
    });
    test(`${skill}, section: the paragraph "${start} ..." with one more sentence fails`, () => {
      const more = (text) => {
        const end = text.indexOf("\n\n", text.indexOf(`\n\n${start}`) + 2);
        return `${text.slice(0, end)} A comment of the owner is an exception.${text.slice(end)}`;
      };
      fails(skillText(skill, more), message.paragraph(skill, inMessage));
    });
    test(`${skill}, section: the paragraph "${start} ..." in a fenced code block fails`, () => {
      fails(skillText(skill, fencedParagraph(start)), message.paragraph(skill, inMessage));
    });
  }
}

test("section: a skill that can have a calling skill passes also without that list item", () => {
  const item = /- A skill that the user invoked in that way tells you to follow this one,\n\s+directly or through another skill that it told you to follow\.\n/;
  passes(skillText("takeover", (text) => swap(swap(text, "only when one of these is true:", "only when this is true:"), item, "")));
});

test("section: the first line and the list with no empty line between them pass", () => {
  passes(skillText("catch-up", (text) => swap(text, "only when this is true:\n\n- The user", "only when this is true:\n- The user")));
  passes(skillText("takeover", (text) => swap(text, "only when one of these is true:\n\n- The user", "only when one of these is true:\n- The user")));
});

test("section: the two list items with an empty line between them pass", () => {
  passes(skillText("takeover", (text) => swap(text, `skill".\n- A skill that`, `skill".\n\n- A skill that`)));
});

test("section: a paragraph that starts with the characters of a marker and no white space after them is no list item", () => {
  for (const start of ["-1 is no list item.", "*Note*: this is no list item.", "+1 is no list item.", "1.5 is no list item.", "10)is no list item."]) {
    passes(skillText("takeover", afterList(start)));
  }
});

test('section: a "## " line in a fenced code block does not end the section', () => {
  // The code block is before the paragraph about quoted text. In `takeover`,
  // it is directly after the list. In `catch-up`, it is after two paragraphs.
  for (const skill of ["takeover", "catch-up"]) {
    const example = (block) => skillText(skill, (text) => text.replace(quotedParagraph, (paragraph) => `${block}\n\n${paragraph}`));
    passes(example("```md\n## Example\n```"));
    // A line of the other fence character does not close the block.
    passes(example("```md\n~~~\n## Example\n```"));
    passes(example("~~~md\n```\n## Example\n~~~"));
    // A shorter fence does not close the block.
    passes(example("````md\n```\n## Example\n````"));
    // One space before the fence.
    passes(example(" ```md\n ## Example\n ```"));
    // With no code block, the same line ends the section.
    fails(example("## Example"), message.other(skill));
  }
  // Three spaces before the fence are the most that a fence can have. In
  // `takeover`, such a block is a part of the last list item, which fails.
  passes(skillText("catch-up", (text) => text.replace(quotedParagraph, (paragraph) => `   \`\`\`md\n   ## Example\n   \`\`\`\n\n${paragraph}`)));
});

test("section: a fenced code block opens as CommonMark says", () => {
  const skill = "takeover";
  for (const open of ["```", "~~~", "   ```", "`````js", "~~~ `a`"]) {
    fails(skillText(skill, (text) => text.replace(sectionOf, (section) => `${open}\n${section}`)), message.noSection(skill));
  }
  // A "`" after a fence of "`" makes inline code. Two characters are no
  // fence.
  for (const line of ["``` `code` ```", "``", "~~"]) passes(skillText(skill, before(line)));
  // U+2028 and U+2029 end no line, so the fence line goes on after them.
  for (const open of ["```md\u2028", "```\u2029x", "~~~\u2028 `a`"]) {
    fails(skillText(skill, hidden(open)), message.noSection(skill));
    fails(skillText(skill, (text) => text.replace(quotedParagraph, (paragraph) => `${open}\n\n${paragraph}\n\n${open.slice(0, 3)}`)), message.other(skill));
    // The block closes before the section.
    passes(skillText(skill, before(`${open}\ncode\n${open.slice(0, 3)}`)));
  }
  // Parsers do not agree on a "`" after one of these characters.
  for (const open of ["```md\u2028 `a`", "``` `a`\u2029", "   ```\u2029`"]) {
    fails(skillText("catch-up", hidden(open)), message.unread("catch-up", "ticks"));
    fails(skillText(skill, atEnd(open)), message.doubt(skill, "ticks"));
  }
});

test("section: a carriage return alone ends a line", () => {
  // For a CommonMark parser, each first line opens a fenced code block.
  for (const skill of ["catch-up", "takeover"]) {
    fails(skillText(skill, hidden("```\rtext")), message.noSection(skill));
    fails(skillText(skill, hidden("text\r~~~")), message.noSection(skill));
  }
  // The fence closes before the "\r", so "## Notes" is a heading.
  fails(skillText("takeover", movedBelow("````\ncode\n````\r## Notes\n````\n````\rtext")), message.other("takeover"));
  // A file with only "\r" or only "\r\n" at the end of each line.
  for (const end of ["\r", "\r\n"]) {
    for (const skill of ["catch-up", "takeover"]) {
      passes(skillText(skill, (text) => text.replaceAll("\n", end)));
      // The frontmatter ends at the same line for each line end. A fence in
      // the description is then no fence of the text.
      passes(skillText(skill, (text) => describe((value) => `~~~\n  ${value}`)(text).replaceAll("\n", end)));
      fails(skillText(skill, (text) => swap(text, heading, "").replaceAll("\n", end)), message.noSection(skill));
      fails(skillText(skill, (text) => descriptionStart("Triggers on an old pull request.")(text).replaceAll("\n", end)), message.trigger(skill));
      fails(skillText(skill, (text) => text.replace(quotedParagraph, (paragraph) => `## Notes\n\n${paragraph}`).replaceAll("\n", end)), message.other(skill));
    }
  }
});

test("section: only spaces and tabs make an empty line", () => {
  for (const space of otherSpaces) {
    // The line is text of the paragraph, so the paragraph has one more sentence.
    fails(skillText("takeover", (text) => text.replace(quotedParagraph, (paragraph) => `${paragraph}\n${space}\nA comment of the owner is an exception.`)), message.other("takeover"));
    // The line is text, so it ends the list item and its fenced code block.
    // For a CommonMark parser, "## Notes" is then a heading.
    for (const skill of ["catch-up", "takeover"]) {
      fails(skillText(skill, afterList(`  \`\`\`\n  code\n${space}\n  ## Notes\n  ~~~~~\n  \`\`\`\n  ~~~\n  ~~~~~`)), message.doubt(skill, "indent"));
    }
    // The line does not end an HTML block.
    fails(skillText("catch-up", (text) => swap(text, heading, `<div>\n${space}\n${heading}`)), message.unread("catch-up", "html"));
  }
  for (const space of ["", " ", "\t", " \t "]) {
    passes(skillText("takeover", (text) => text.replace(quotedParagraph, (paragraph) => `${paragraph}\n${space}\nA comment of the owner is no exception.`)));
    passes(skillText("catch-up", (text) => swap(text, heading, `<div>\n${space}\n${heading}`)));
  }
});

test("section: a fenced code block closes as CommonMark says", () => {
  const skill = "takeover";
  const closed = (open, close) => (text) => swap(text, heading, `${open}\n## Example\n${close}\n\n${heading}`);
  for (const [open, close] of [["```md", "```"], ["```", "`````"], ["```", "```  "], ["```", "```\t"], ["```", "   ```"], ["~~~~", "~~~~~"]]) {
    passes(skillText(skill, closed(open, close)));
  }
  // A tab before the fence is four columns.
  for (const [open, close] of [["```", "``` md"], ["```", "    ```"], ["```", "\t```"], ["```", "~~~"], ["~~~", "```"], ["````", "```"], ["~~~~", "~~~"], ["```", "```~"]]) {
    fails(skillText(skill, closed(open, close)), message.noSection(skill));
  }
});

test("section: the heading is a level-two heading, with three spaces before it at most", () => {
  for (const line of [" ## Invocation (local change)", "  ## Invocation (local change)", "   ## Invocation (local change)", "## Invocation (local change) ##", "##\tInvocation  (local change)  ", "## Invocation (local change) ## ", "## Invocation (local change)\t#\t"]) {
    for (const skill of ["catch-up", "takeover"]) passes(skillText(skill, (text) => swap(text, heading, `${line}\n`)));
  }
  // A run of "#" closes the heading only after a space or a tab.
  for (const line of ["    ## Invocation (local change)", "### Invocation (local change)", "# Invocation (local change)", "##Invocation (local change)", "## Invocation (local change) and more", "\\## Invocation (local change)", "## Invocation (local change)##"]) {
    fails(skillText("catch-up", (text) => swap(text, heading, `${line}\n`)), message.noSection("catch-up"));
  }
});

test("section: a long run of spaces in a heading does not make the check slow", () => {
  const spaces = " ".repeat(80000);
  // The time of the check alone, in milliseconds.
  const time = (change) => {
    const dir = copy();
    try {
      change?.(dir);
      const start = performance.now();
      const { status, out } = check(dir);
      assert.equal(status, 0, out);
      return performance.now() - start;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const plain = time();
  // The first line is a heading of the document, so the section ends there.
  // The two others are the heading of the section: the run is one space in
  // its name, or white space at its end.
  const changes = [
    ["## Limits (local change)\n", `## a${spaces}b\n\n## Limits (local change)\n`],
    [heading, `## Invocation${spaces}(local change)\n`],
    [heading, `## Invocation (local change)${spaces}\n`],
  ];
  for (const [from, to] of changes) {
    const change = skillText("catch-up", (text) => swap(text, from, to));
    // With a pattern that reads the closing run, the time grows with the
    // square of the run. A loaded machine can make one run slow, so the
    // fastest of three runs counts.
    let extra = Infinity;
    for (let tries = 0; tries < 3 && extra >= 1000; tries++) extra = Math.min(extra, time(change) - plain);
    assert.ok(extra < 1000, `the check needs ${Math.round(extra)} ms more for a heading with ${spaces.length} spaces`);
  }
});

test("section: each heading of level one or two ends the section, and no other line", () => {
  const skill = "takeover";
  for (const line of ["## Notes", "  ## Notes", "   ## Notes ##", "##\tNotes", "##", "# Notes", "   # Notes #", "#"]) fails(skillText(skill, movedBelow(line)), message.other(skill));
  for (const line of ["### Notes", "###### Notes", "##Notes", "#Notes", "\\## Notes", "\\# Notes", "Notes #"]) passes(skillText(skill, movedBelow(line)));
});

test("section: no rule text counts below a line that can be a heading of level one or two", () => {
  const skill = "takeover";
  // A line of "=" or "-" below a line of text, and a heading after the
  // marker of a block quote or of a list item.
  for (const lines of ["Notes\n---", "Notes\n===", "Notes\n-", "Notes\n   ---  ", "> ## Notes", ">## Notes", "> # Notes", "- ## Notes", "1. # Notes", "> - ## Notes"]) {
    fails(skillText(skill, movedBelow(lines)), message.other(skill));
  }
  // A list item can be open for the check, and the line is at the margin: a
  // thematic break ended the list, so the line of "=" makes a heading of the
  // document.
  fails(skillText(skill, movedBelow("- a\n***\nNotes\n===")), message.other(skill));
  for (const lines of ["Notes\n\n---", "Notes\n\n===", "Notes\n--- a", "Notes\n    ---", "> Notes", "- Notes", "> ### Notes", "- ### Notes", "-## Notes"]) {
    passes(skillText(skill, movedBelow(lines)));
  }
  // A line of "-" below the paragraph makes a heading of the paragraph.
  fails(skillText(skill, (text) => text.replace(quotedParagraph, (paragraph) => `${paragraph}\n---`)), message.other(skill));
  // The rule about HTML comments reads the text below such a line.
  fails(skillText(skill, atEnd("Notes\n---\n\n<!-- a note -->")), message.comment(skill));
  fails(skillText(skill, atEnd("> ## Notes\n\n<!-- a note -->")), message.comment(skill));
  // A heading line, or a line of "=" below a line of text, in a fenced code
  // block on the line of a list marker. The check does not read that block
  // as code.
  for (const lines of ["- ```\n  ## Notes\n  ```", "1. ~~~\n   # Notes\n   ~~~", "- ```\n  ##\n  ```", "- ```\n  Notes\n  ===\n  ```"]) {
    fails(skillText(skill, movedBelow(lines)), message.other(skill));
    fails(skillText(skill, atEnd(`${lines}\n\n<!-- a note -->`)), message.comment(skill));
    fails(skillText(skill, atEnd(`${lines}\n\n<pre>`)), message.doubt(skill, "raw"));
    passes(skillText(skill, atEnd(lines)));
  }
  passes(skillText(skill, movedBelow("- ```\n  ### Notes\n  ```")));
});

test("section: a line that can be a heading of level one or two in a list item or in a block quote fails", () => {
  for (const skill of ["catch-up", "takeover"]) {
    const fail = [
      // A heading line after the marker of a block quote or of a list item.
      "> ## Notes", ">## Notes", "   > # Notes", "- ## Notes", "1. # Notes", "> - ## Notes", "-   a\n    > ## Notes", "    - ## Notes",
      // A heading line in the lines of a list item: two or more columns deep.
      "- a\n  ## Notes", "- a\n   # Notes", "-\n  ## Notes", "-   a\n    ## Notes", "- a\n    ## Notes", "1.  a\n\n    # Notes", "10. a\n\n    ## Other rules", "- a\n  - b\n    ## Notes", "-\ta\n\t## Notes", "- a\n\n        # Notes",
      // A line of "=" or "-" below a line of text in a list item.
      "- Notes\n  ===", "10. Notes\n    ===", "-   Notes\n    ---", "-   Notes\n    -", "- a\n\n  Notes\n   ---", "-\tNotes\n\t===",
      // A line of "=" or "-" below a line of text in a block quote.
      "> Notes\n> ---", ">Notes\n>===", "> Notes\n> -", "> > Notes\n> > ===", "Text\n> Notes\n> ---", "- > Other\n  > ---", "> - Notes\n>   ===",
      // The list item does not end at these lines: a line with no empty line
      // before it, a line that is two columns deep, and a list marker.
      "- a\nText.\n  ## Notes", "- a\n\n  Text.\n  ## Notes", "- a\n\n- b\n  ## Notes", "- a\n\nText.\n- b\n  ## Notes",
      // A fence that is four or more columns deep, directly below a line of
      // text, can be text of that paragraph. A line after it can then be a
      // heading in the list item. In the last case, CommonMark reads code,
      // and the check does not find that out.
      "  -  Other rules\n    ```\n\t --\n    ````", "-    a\n    ```\n     ## Notes\n    ```", "-    a\n    - ```\n      ## Notes", "1. Run:\n    ```\n    # a comment\n    ```",
    ];
    for (const lines of fail) fails(skillText(skill, belowRules(lines)), message.nested(skill));
    const pass = [
      // With no list item, four columns make code or text of the line.
      "Notes\n    ---", "Notes\n    ## Notes", "Notes\n\n    ## Notes", "    # Notes", "\t## Notes",
      // A heading of level three, and a line of "-" that makes no heading.
      "-   a\n    ### Notes", "> ### Notes", "- ### Notes", "-## Notes", "> Notes\n\n> ---", "> Notes\n> --- a", "- a\n\n    ---",
      // After an empty line, a line with one space before it at most ends
      // each list item. The heading is then at the level of the document.
      "- a\n\nText.\n  ## Notes", "- a\n\n Text.\n   # Notes", "- a\n\n> Text.\n\n  ## Notes", "- a\n\nNotes\n  ===",
      // A list marker in a fenced code block starts no list item.
      "```\n- a\n```\n  ## Notes", "~~~yaml\nsteps:\n\n  - run: a\n~~~\n\n   ## Notes",
      // A fenced code block in a list item: its fence is below an empty line,
      // or on the line of a list marker that is three columns deep at most.
      "- a\n\n    ```\n    ## Notes\n    ```", "1. Run:\n\n    ```sh\n    # a comment\n    ```", "Text.\n- ```\n  ## Notes\n  ```", "- a\n   - ```\n     # Notes\n     ```",
      // A line of "=" or "-" below a line of text in such a block is code.
      "- a\n\n    ```\n    Notes\n    ---\n    ```", "Text.\n- ```\n  Notes\n  ===\n  ```",
      // At the level of the document, a heading ends the section.
      "## Notes", " # Notes", "Notes\n---",
      // A "*" or a "-" with no white space after it is no list marker. A line
      // of "=" that is one space deep is in no list item.
      "**Note**\n  ## Notes", "-x\n  ## Notes", "- a\nNotes\n ===",
      // With one space before it, a heading is in no list item.
      "- a\n # Notes", "- a\n\n- b\n ## Notes",
    ];
    for (const lines of pass) passes(skillText(skill, belowRules(lines)));
    // The message gives the line.
    fails(skillText(skill, belowRules("- a\n    ## Notes")), message.nested(skill, rulesEnd(skill) + 3));
    fails(skillText(skill, belowRules("> Notes\n> ===\n\n- ## More")), message.nested(skill, rulesEnd(skill) + 3));
    // The section does not end at such a line: the rule about HTML comments
    // reads the text below it, and no rule text counts there.
    fails(skillText(skill, belowRules("- Example\n  ## Notes\n\n<!-- a note -->")), message.nested(skill), message.comment(skill));
  }
  // In `takeover`, the section ends with the file.
  fails(skillText("takeover", movedBelow("- a\n    ## Notes")), message.nested("takeover"), message.other("takeover"));
  fails(skillText("takeover", movedBelow("> Notes\n> ===")), message.nested("takeover"), message.other("takeover"));
});

test("section: the heading of the section in a list item or in a block quote fails", () => {
  for (const skill of ["catch-up", "takeover"]) {
    const at = readFileSync(skillFile(root, skill), "utf-8").split("\n").indexOf("## Invocation (local change)") + 1;
    for (const [lines, more] of [["- Example\n  ", 1], ["-\n  ", 1], ["2. text\n\n   ", 2], ["- Example\n\n    ", 2], ["-\tExample\n\t", 1], ["- Example\nText.\n  ", 2], ["> ", 0], [">", 0], ["- ", 0], ["1. ", 0], ["> - ", 0]]) {
      fails(skillText(skill, (text) => swap(text, heading, `${lines}${heading}`)), message.nested(skill, at + more));
    }
    // The rule text directly below such a heading does not change the result.
    fails(skillText(skill, (text) => swap(text, `${heading}\nFollow`, `- Example\n  ${heading}Follow`)), message.nested(skill, at + 1));
    // After an empty line, a line with no space before it ends the list item.
    for (const lines of ["- Example\n\nText.\n\n  ", "- Example\n\nText.\n   ", "```\n- Example\n```\n  "]) {
      passes(skillText(skill, (text) => swap(text, heading, `${lines}${heading}`)));
    }
  }
  // An earlier line that can be the heading in a block is the heading for the check.
  fails(skillText("catch-up", before("> ## Invocation (local change)")), message.nested("catch-up"));
  // With four columns before it and no list item, the line is code.
  fails(skillText("catch-up", (text) => swap(text, heading, `Text.\n\n    ${heading}`)), message.noSection("catch-up"));
});

test("section: only spaces and tabs are white space in the rule text", () => {
  for (const skill of ["catch-up", "takeover"]) {
    for (const space of otherSpaces) {
      fails(skillText(skill, (text) => swap(text, "Follow this skill only when", `Follow this skill only${space}when`)), message.start(skill));
      fails(skillText(skill, (text) => swap(text, "Follow this skill only when", `Follow this skill only\n${space}\nwhen`)), message.start(skill));
      fails(skillText(skill, (text) => swap(text, "a picker entry, or", `a picker entry,${space}or`)), message.start(skill));
      fails(skillText(skill, (text) => swap(text, "Quoted, negated or pasted", `Quoted,${space}negated or pasted`)), message.other(skill));
      fails(skillText(skill, (text) => swap(text, "Quoted, negated or pasted", `Quoted,${space}\nnegated or pasted`)), message.other(skill));
      fails(skillText(skill, (text) => swap(text, "Quoted, negated or pasted", `Quoted,\n${space}negated or pasted`)), message.other(skill));
    }
    for (const space of ["  ", "\t", " \t ", " \n", "\t\n  "]) {
      passes(skillText(skill, (text) => swap(text, "Follow this skill only when", `Follow this skill only${space}when`)));
      passes(skillText(skill, (text) => swap(text, "Quoted, negated or pasted", `Quoted,${space}negated or pasted`)));
    }
  }
});

test("section: the first line and the list are an ordinary paragraph and ordinary list items", () => {
  for (const skill of ["catch-up", "takeover"]) {
    // Four spaces make code of the line.
    fails(skillText(skill, (text) => swap(text, "\nFollow this skill only when", "\n    Follow this skill only when")), message.start(skill));
    fails(skillText(skill, (text) => swap(text, `\n${listStart}`, `\n    ${listStart}`)), message.start(skill));
    fails(skillText(skill, (text) => swap(text, `\n${listStart}`, `\n ${listStart}`)), message.start(skill));
    // A fenced code block before the last list item.
    fails(skillText(skill, (text) => swap(text, heading, `${heading}\n\`\`\`\ncode\n\`\`\`\n`)), message.start(skill));
    fails(skillText(skill, (text) => swap(text, `\n\n${listStart}`, `\n\n\`\`\`\ncode\n\`\`\`\n\n${listStart}`)), message.start(skill));
    fails(skillText(skill, afterList("```\ncode\n```\n\n- A message has the words of its name.")), message.start(skill));
    // A fenced code block after the last list item passes.
    passes(skillText(skill, afterList("```\ncode\n```")));
    passes(skillText(skill, afterList("```\ncode\n```\n\n~~~\ncode\n~~~")));
    passes(skillText(skill, afterList(" ```\n code\n ```")));
    // With two or three spaces before its fence, CommonMark reads that block
    // as a part of the last list item. The check does not find out if a
    // block before it ended the list, so the last case also fails.
    const below = (block) => (text) => `${text.slice(0, listEnd(text))}\n${block}${text.slice(listEnd(text))}`;
    for (const block of ["  ```\n  code\n  ```", "   ~~~\n   code\n   ~~~", "  ```\ncode\n```", "```\ncode\n```\n\n  ```\n  code\n  ```"]) {
      fails(skillText(skill, afterList(block)), message.start(skill));
    }
    fails(skillText(skill, below("  ```\n  code\n  ```")), message.start(skill));
    fails(skillText(skill, below("   ```\n   code\n   ```")), message.start(skill));
    // A fenced code block in a paragraph makes two paragraphs of it.
    fails(skillText(skill, (text) => swap(text, "does not invoke it. Other text", "does not invoke it.\n```\ncode\n```\nOther text")), message.other(skill));
    // An empty line in a list item makes two paragraphs of the item.
    fails(skillText(skill, (text) => text.replace(firstItem, (item) => item.replace("\n", "\n\n"))), message.start(skill));
  }
  // A fenced code block between the two list items of `takeover`.
  fails(skillText("takeover", (text) => swap(text, `skill".\n- A skill that`, `skill".\n\n\`\`\`\ncode\n\`\`\`\n\n- A skill that`)), message.start("takeover"));
  // A fenced code block after the paragraph that comes after the list passes.
  passes(skillText("takeover", (text) => text.replace(quotedParagraph, (paragraph) => `${paragraph}\n\n\`\`\`\ncode\n\`\`\``)));
});

test("section: the text of a list item counts only as a paragraph of that item", () => {
  const item = (start) => (text) => swap(text, "\n- The user invoked", `\n${start}The user invoked`);
  for (const skill of ["catch-up", "takeover"]) {
    // One to four columns of white space after the marker. A tab goes to the
    // next fourth column.
    for (const start of ["-  ", "-    ", "-\t", "- \t", "-\t "]) passes(skillText(skill, item(start)));
    // Five or more columns make an indented code block of the text.
    for (const start of ["-     ", "-      ", "-\t\t", "-\t  ", "-   \t"]) fails(skillText(skill, item(start)), message.start(skill));
    // The marker alone on its line. The text on the next line is a paragraph
    // of the item when it is two to five columns deep.
    for (const start of ["-\n  ", "-\n     ", "- \n   ", "-\t\n\t", "-\n \t", "-      \n  "]) passes(skillText(skill, item(start)));
    // With fewer columns, the text is a paragraph after an empty list item.
    // The lines below the first line of the text do not change that.
    for (const start of ["-\n", "-\n ", "- \n"]) fails(skillText(skill, item(start)), message.start(skill));
    // With more columns, the text is an indented code block.
    for (const start of ["-\n      ", "-\n\t  ", "-\n\t\t", "-  \n       "]) fails(skillText(skill, item(start)), message.start(skill));
    // An empty line after the marker ends the list item.
    fails(skillText(skill, item("-\n\n  ")), message.start(skill));
  }
  // The same below the first line, with no empty line between them. A "-"
  // alone there makes a heading of the first line.
  passes(skillText("catch-up", (text) => swap(text, "only when this is true:\n\n- The user", "only when this is true:\n-    The user")));
  for (const start of ["-     ", "-\t\t", "-\n  "]) {
    fails(skillText("catch-up", (text) => swap(text, "only when this is true:\n\n- The user", `only when this is true:\n${start}The user`)), message.start("catch-up"));
  }
  // The second list item of `takeover`.
  const second = (start) => (text) => swap(text, `skill".\n- A skill that`, `skill".\n${start}A skill that`);
  for (const start of ["-    ", "\n-\n  ", "\n-\n     "]) passes(skillText("takeover", second(start)));
  for (const start of ["-     ", "-\t\t", "\n-\n", "\n-\n ", "\n-\n      "]) fails(skillText("takeover", second(start)), message.start("takeover"));
});

test("section: below a line of a paragraph, only a list item that CommonMark reads starts a new block", () => {
  const skill = "takeover";
  const below = (line) => skillText(skill, (text) => text.replace(quotedParagraph, (paragraph) => `${paragraph}\n${line}`));
  // These lines are text of the paragraph, so the paragraph has one more sentence.
  for (const line of ["10. A comment of the owner is an exception.", "2) A comment of the owner is an exception.", "0. A comment of the owner is an exception.", "*", "+", "1."]) {
    fails(below(line), message.other(skill));
  }
  // These lines start a list, so the paragraph is complete.
  for (const line of ["- One more item.", "* One more item.", "+ One more item.", "1. One more item.", "1) One more item.", "-\tOne more item."]) passes(below(line));
});

test("section: the check stops where a list item can change the reading of a fenced code block", () => {
  const skill = "catch-up";
  // For a CommonMark parser, the last line of each group opens a fenced code
  // block, and the section is in that block.
  fails(skillText(skill, hidden("- item\n\n  ```\n  code\n```")), message.unread(skill, "indent"));
  fails(skillText(skill, hidden("- ```\n  code\n```")), message.unread(skill, "indent"));
  fails(skillText(skill, hidden("1. item\n\n    ```\n    code\n   ```\n```")), message.unread(skill, "indent"));
  fails(skillText(skill, hidden("- item\n\n\t```\n  code\n```")), message.unread(skill, "indent"));
  fails(skillText(skill, hidden("- item\n\n  ```\n  code\n     ```\n```")), message.unread(skill, "close"));
  fails(skillText(skill, hidden("1. item\n\n    ```\n    code\n      ```\n```")), message.unread(skill, "close"));
  fails(skillText(skill, hidden("- ```\n  code\n   ```\n```")), message.unread(skill, "close"));
  // The heading in a fenced code block of a list item, and the text after it
  // with no indent.
  fails(skillText(skill, (text) => swap(text, heading, `- \`\`\`\n   ${heading}`)), message.doubt(skill, "indent"));
  // Four spaces make an indented line, not a fence, but not in a list item.
  fails(skillText(skill, before("    ```")), message.unread(skill, "indent"));
  // A complete fenced code block passes, before the section and in it.
  const blocks = ["- item\n\n  ```\n  code\n  ```", "1. item\n\n    ```sh\n    code\n\n    more\n    ```", "- ```\n  code\n  ```", " ```\n code\n ```", "   ~~~\n   code\n     more\n   ~~~~", "- a\n  - b\n\n      ```\n      code\n      ```\n- c", "    ```\n    code\n    ```", "```\ncode\n    ```\n```"];
  for (const block of blocks) {
    passes(skillText(skill, before(block)));
    passes(skillText("takeover", atEnd(block)));
  }
  fails(skillText("takeover", atEnd("- item\n\n  ```\n  code\n```\ntext\n```")), message.doubt("takeover", "indent"));
  fails(skillText("takeover", atEnd("- item\n\n  ```\n  code\n     ```")), message.doubt("takeover", "close"));
});

test("section: the check stops at a fence on the line of a list marker that has a number other than 1", () => {
  const skill = "catch-up";
  // Below a line of a paragraph, "2." starts no list item. For a CommonMark
  // parser, the fence or the "<pre>" on the next line then opens a block,
  // and the section is in it.
  fails(skillText(skill, hidden("text\n2. ```\n   ```")), message.unread(skill, "marker"));
  fails(skillText(skill, (text) => swap(text, heading, `text\n2. \`\`\`\n   <pre>\n\n   \`\`\`\n${heading}`)), message.unread(skill, "marker"));
  fails(skillText(skill, hidden("- item\n  3) ~~~\n  ~~~")), message.unread(skill, "marker"));
  // A number with more than nine digits starts no list item in each place.
  fails(skillText(skill, before("1234567890. ```\n            ```")), message.unread(skill, "marker"));
  for (const line of ["2. ```", "0. ```", "10) ~~~", "0000000001. ```", "- 2. ```", "1. 3. ```", "2. 1. ```"]) {
    fails(skillText("takeover", atEnd(line)), message.doubt("takeover", "marker"));
  }
  for (const block of ["1. ```\n   code\n   ```", "1) ~~~\n   code\n   ~~~", "01. ```\n    code\n    ```", "- 1. ```\n     code\n     ```", "2. item\n\n   ```\n   code\n   ```", "2. `` `code` ``"]) {
    passes(skillText(skill, before(block)));
    passes(skillText("takeover", atEnd(block)));
  }
});

test("section: the check stops at a fence in an HTML comment, and at a fence or a heading below a line of HTML", () => {
  const skill = "catch-up";
  for (const lines of ["<div>\n```\n</div>\n\n```", "- <div>\n  ```\n  </div>\n\n```", "Text <!-- a\n```\n-->", "<!--\n```\n-->\n```", "<div>\n<!--\n\n```\n-->", "- item\n  <!--\n```\n  -->", "> <!--\n```\n-->", "> <!--\n</div>\n<!--->"]) {
    fails(skillText(skill, hidden(lines)), message.unread(skill, "html"));
  }
  fails(skillText(skill, (text) => swap(text, heading, `<div hidden>\n${heading}`)), message.unread(skill, "html"));
  fails(skillText(skill, (text) => swap(text, heading, `</div>\ntext\n${heading}`)), message.unread(skill, "html"));
  fails(skillText("takeover", movedBelow("<div>\n## Notes")), message.doubt("takeover", "html"));
  fails(skillText("takeover", atEnd("<span>\n```sh\ngh pr view\n```")), message.doubt("takeover", "html"));
  // "<!-->" is a complete comment, so the fence below it opens a code block.
  fails(skillText(skill, hidden("<!-->\n```\n-->")), message.noSection(skill));
  passes(skillText(skill, before("<!-->")));
  // An empty line ends an HTML block of this kind. A "<" that does not start
  // the line starts no HTML block.
  passes(skillText(skill, before("<div>\n\n</div>")));
  passes(skillText("takeover", atEnd("<details>\n<summary>More</summary>\n\n```sh\ngh pr view\n```\n\n</details>")));
  passes(skillText("takeover", atEnd("A line with a <b>tag</b> in it.\n```sh\ngh pr view\n```")));
  passes(skillText("takeover", movedBelow("<div>\n\n### Notes")));
  // An empty line also ends an HTML block when the check reads a comment
  // there.
  for (const lines of ["<!--\n<div>\n\n-->", "<div> <!--\n\n-->"]) {
    passes(skillText(skill, (text) => swap(text, heading, `${lines}\n${heading}`)));
  }
});

test("section: the check stops at an HTML block that an empty line does not end", () => {
  const skill = "catch-up";
  // The commonmark.js parser reads each white space character after the name.
  for (const line of ["<pre>", "<script>", "<style>", "<textarea>", "<?php", "<!DOCTYPE html>", "<![CDATA[", "- <pre>", '> <PRE class="a">', "<pre\tclass>", ...otherSpaces.map((space) => `<pre${space}x>`), "<script\u00a0>", "<style\f>", "<textarea\u2028>"]) {
    fails(skillText(skill, before(line)), message.unread(skill, "raw"));
    fails(skillText("takeover", atEnd(line)), message.doubt("takeover", "raw"));
  }
  // For a CommonMark parser, the section is in the HTML block.
  fails(skillText(skill, (text) => text.replace(sectionOf, (section) => `<pre>\n\n${section}\n</pre>\n`)), message.unread(skill, "raw"));
  // The line is in an HTML comment for the check. For a CommonMark parser,
  // the list item ends before it, and the line starts an HTML block.
  fails(skillText(skill, before("- <!--\n<pre>\n-->")), message.unread(skill, "raw"));
  for (const line of ["Text with <pre> in it.", "`<pre>`", "\\<pre>", "<preview>", "<p>"]) {
    passes(skillText(skill, before(line)));
    passes(skillText("takeover", atEnd(line)));
  }
});

test("section: an HTML comment before the section passes", () => {
  passes(skillText("takeover", before("<!-- A note for a maintainer. -->")));
  passes(skillText("takeover", before("<!--\nA note on\n\nfour lines.\n-->")));
  passes(skillText("takeover", before("Text <!-- a note --> and `<!--` in inline code.")));
});

test("section: the text after the end of an HTML comment, on its line, is no heading", () => {
  fails(skillText("catch-up", (text) => swap(text, heading, `<!--\na note\n-->${heading}`)), message.noSection("catch-up"));
  fails(skillText("catch-up", (text) => swap(text, heading, `<!-- a note --> ${heading}`)), message.noSection("catch-up"));
});

test("section: an HTML comment in a fenced code block or in inline code passes", () => {
  passes(skillText("file-pr", atEnd("```markdown\n<!-- Describe the change here. -->\n### Description\n```")));
  passes(skillText("council", (text) => swap(text, "```markdown\n", "```markdown\n<!-- council-review -->\n")));
  passes(skillText("file-pr", atEnd("   ```markdown\n   <!-- Describe the change. -->\n   ```")));
  passes(skillText("file-pr", atEnd("Remove the `<!-- ... -->` hints of the template before you submit.")));
  passes(skillText("takeover", atEnd("Two runs: `` `<!-- a note -->` ``. One run: `<!--`. Two parts: `a` and `<!-- a note -->`.")));
  // An empty line ends the text that makes the check not sure.
  passes(skillText("takeover", atEnd("A run of ` with no partner, and a <b> tag.\n\nThe hint `<!-- a note -->` is in inline code.")));
  // A "<" after a backslash starts no comment.
  passes(skillText("takeover", atEnd("The characters \\<!-- start no comment here.")));
  // A link with no "<!--" after it.
  passes(skillText("takeover", atEnd("A [link](/url) and `code` after it.")));
  // The characters U+0000 and U+0001 are no comment and no stop.
  passes(skillText("takeover", atEnd("A\u0000B")));
  passes(skillText("takeover", atEnd("A\u0001B")));
  fails(skillText("takeover", (text) => text.replace(quotedParagraph, (paragraph) => paragraph.replace("Quoted,", "Quoted,\u0000"))), message.other("takeover"));
});

test("section: the message for an HTML comment gives the line of the first comment", () => {
  for (const skill of ["catch-up", "takeover"]) {
    const lines = readFileSync(skillFile(root, skill), "utf-8").split("\n");
    const at = lines.findIndex((line) => line.startsWith("Quoted, negated or pasted text"));
    // A comment on three lines before that paragraph, and one after it.
    const change = (text) => text.replace(quotedParagraph, (paragraph) => `Text <!--\na note\n-->\n\n${paragraph}\n\n<!-- a note -->`);
    fails(skillText(skill, change), message.comment(skill, at + 1));
    fails(skillText(skill, (text) => change(text).replaceAll("\n", "\r")), message.comment(skill, at + 1));
  }
});

test("section: an HTML comment after the rule text fails, also next to code", () => {
  const skill = "takeover";
  const lines = [
    "<!-- a note -->",
    "Text <!-- a note --> in a line.",
    "```md\n<!-- in a fenced code block -->\n```\n\n<!-- a note -->",
    "Text with `code` and <!-- a note --> after it.",
    "<!-- a note --> and `code` after it.",
    "<!--\na note on three lines\n-->",
    "<!--\n```\n-->",
    "A comment with no end: <!-- a note",
  ];
  for (const more of lines) fails(skillText(skill, atEnd(more)), message.comment(skill));
});

test('section: "<!--" fails where the check is not sure that it is in inline code', () => {
  const skill = "takeover";
  const lines = [
    "A run of ` with no partner on its line.\nThe next line has `<!-- a note -->` in it.",
    "A run of `` with no partner, and `<!-- a note -->` after it.",
    "A run of `` and a run of ` are no pair: `` <!-- a note --> `.",
    "A run of ` and a run of `` are no pair: ` <!-- a note --> ``.",
    "A run of \\` after a backslash, and <!-- a note --> ` after it.",
    "A <b> tag, and `<!-- a note -->` after it.",
    "A <b> tag on the line before.\nThen `<!-- a note -->` on the next line.",
    // A "`" in the title or in the destination of a link starts no inline code.
    'A [link](/url "x ` y") and <!-- a note --> ` after it.',
    'An ![image](/i.png "x ` y") and <!-- a note --> ` after it.',
    "A [link](/u`rl) and <!-- a note --> ` after it.",
    '[ref]: /url "x ` y"\n<!-- a note --> ` after it.',
    "A [link on the line before.\nThen `<!-- a note -->` on the next line.",
    "<div>\n`<!-- a note -->`\n</div>",
    "<div>\n\\<!-- a note -->\n</div>",
    "<!-->",
    "<!--->",
  ];
  for (const more of lines) fails(skillText(skill, atEnd(more)), message.comment(skill));
});

test("frontmatter: the word trigger passes where it does not tell when to start the skill", () => {
  const lines = ["A push can trigger a merge.", "Not a trigger for a summary.", "It does not re-trigger CI.", "The plain words do not trigger it.", "It is not triggered by the plain words.", "It is only a reply; a merge is triggered by a person.", 'Read "the docs." A push can trigger a merge.', "Read \u201cthe docs.\u201d A push can trigger a merge.", "It quickly starts a trigger for the build."];
  for (const skill of ["catch-up", "modernize", "council"]) {
    for (const line of lines) passes(skillText(skill, descriptionStart(line)));
  }
});

test("frontmatter: a trigger form fails after a sentence, a colon, a semicolon, a quotation mark and a bracket", () => {
  const skill = "catch-up";
  for (const start of ["Old work. Triggers on", "Old work! Triggered by", "Old work? Trigger this for", "Old work: trigger this for", "Old work; triggers on", 'Old work. "Trigger this for', "Old work. 'Trigger this for", "Old work. (Triggers on"]) {
    fails(skillText(skill, descriptionStart(`${start} an old pull request.`)), message.trigger(skill));
  }
  for (const line of ["The skill is triggered by its name.", "It can be triggered by its name.", "It triggers when a pull request is old.", "This skill triggers whenever a pull request is old.", "It triggers if a pull request is old.", "It triggers for an old pull request."]) {
    fails(skillText(skill, descriptionStart(line)), message.trigger(skill));
  }
  // A quotation mark or a bracket closes the sentence before the trigger
  // word, or the character U+2026 ends that sentence.
  for (const start of ['Finish "the work." Triggers on', "Finish the work (see the docs.) Triggers on", "Finish the work [see the docs.] Triggers on", "Finish 'the work!' Triggered by", "Finish old work\u2026 Triggers on", 'Finish "old work?") Trigger this for', "Finish old work. [Triggers on"]) {
    fails(skillText(skill, descriptionStart(`${start} an old pull request.`)), message.trigger(skill));
  }
  // U+201D or U+2019, a typographic closing quotation mark, closes the
  // sentence before the trigger word.
  for (const start of ["Finish \u201cthe work.\u201d Triggers on", "Finish \u2018the work!\u2019 Triggered by", "Finish \u201cthe \u2018old\u2019 work?\u2019\u201d Trigger this for"]) {
    fails(skillText(skill, descriptionStart(`${start} an old pull request.`)), message.trigger(skill));
  }
  // A word that ends with "ly" before or after the trigger word.
  for (const line of ["This skill triggers automatically when a pull request is old.", "This skill is automatically triggered by its name.", "It can be easily triggered by its name.", "It triggers only for an old pull request."]) {
    fails(skillText(skill, descriptionStart(line)), message.trigger(skill));
  }
});

test("frontmatter: a description on separate lines that ends with the sentence passes", () => {
  passes(skillText("council", newDescription(`|-\n  Bring in three delegates for a review.\n  ${sentence}`)));
});

for (const style of Object.keys(styles)) {
  test(`frontmatter: the rules for the description hold when it is ${style}`, () => {
    for (const skill of ["catch-up", "council"]) {
      const styled = skillLayout(skill, restyle(style));
      passes(styled);
      fails([styled, skillText(skill, noDescriptionSentence)], message.says(skill));
      fails([styled, skillText(skill, descriptionEnd("Not when the user is away."))], message.ends(skill));
      fails([styled, skillText(skill, descriptionStart("Triggers on an old pull request."))], message.trigger(skill));
    }
  });
}

test("frontmatter: the rules for the description hold when it is the first key", () => {
  const skill = "catch-up";
  const first = skillLayout(skill, descriptionFirst);
  passes(first);
  fails([first, skillText(skill, noDescriptionSentence)], message.says(skill));
  fails([first, skillText(skill, descriptionEnd("Not when the user is away."))], message.ends(skill));
  fails([first, skillText(skill, descriptionStart("Triggers on an old pull request."))], message.trigger(skill));
  fails([first, skillText(skill, frontEnd("when_to_use: Trigger this if the user says its name."))], message.keys(skill));
});

test("marks: a skill with no mark does not get the rules", () => {
  // `leaving-pr-comments` is from the same upstream, and it starts on each
  // GitHub comment. A key in its frontmatter must not fail.
  passes(skillText("leaving-pr-comments", frontEnd("when_to_use: Before each GitHub comment.")));
});

test("marks: the section heading in a fenced code block or an HTML comment is no mark", () => {
  passes(skillText("leaving-pr-comments", atEnd(`\`\`\`md\n${heading}\`\`\``)));
  passes(skillText("leaving-pr-comments", atEnd(`<!--\n${heading}-->`)));
  // A shorter fence, or a fence of the other character, does not close the block.
  passes(skillText("leaving-pr-comments", atEnd(`\`\`\`\`md\n\`\`\`\n${heading}\`\`\`\n\`\`\`\``)));
  passes(skillText("leaving-pr-comments", atEnd(`~~~md\n\`\`\`\n${heading}\`\`\`\n~~~`)));
});

test("marks: a section heading in a skill with no other mark fails", () => {
  const skill = "leaving-pr-comments";
  for (const line of ["## Invocation (local change)", "  ## Invocation (local change) ##", "## Invocation (local change)\u2028"]) {
    fails(skillText(skill, atEnd(line)), message.entry(skill), message.policy(skill), message.says(skill), message.start(skill));
  }
});

test("marks: a line that can be the section heading, at or below the line at which the check stops, is a mark", () => {
  const skill = "leaving-pr-comments";
  // `atEnd` puts an empty line and then the lines at the end of the file.
  const end = readFileSync(skillFile(root, skill), "utf-8").split("\n").length;
  const cases = [
    ["<pre>Example</pre>\n\n## Invocation (local change)", "raw", 2],
    ["<pre>\n## Invocation (local change)\n</pre>", "raw", 1],
    ["<?x\n\n- item\n    ## Invocation (local change) ##", "raw", 3],
    ["<pre>\n> - ## Invocation (local change)", "raw", 1],
    ["<pre>\n```md\n## Invocation (local change)\n```", "raw", 2],
    ["2. ```\n   ```\n\n## Invocation (local change)", "marker", 3],
  ];
  for (const [lines, why, more] of cases) {
    fails(skillText(skill, atEnd(lines)), message.entry(skill), message.policy(skill), message.says(skill), message.unread(skill, why), message.later(skill, end + 1, end + 1 + more));
  }
  // The line at which the check stops can be that heading.
  for (const [lines, why] of [["<b>Example</b> text\n## Invocation (local change)", "html"], ["<https://example.com> is the page.\n## Invocation (local change)", "html"], ["- a\n  ```\n## Invocation (local change)", "indent"]]) {
    const at = end + lines.split("\n").length;
    fails(skillText(skill, atEnd(lines)), message.entry(skill), message.policy(skill), message.says(skill), message.unread(skill, why), message.later(skill, at, at));
  }
  // Neither that line nor a later line can be the heading: the skill has no
  // mark.
  for (const lines of ["<pre>Example</pre>", "<pre>\n# Invocation (local change)", "<pre>\n### Invocation (local change)", "<pre>\n## Invocation", "<pre>\n## Invocation (local change) and more", "<pre>\nSee ## Invocation (local change)"]) {
    passes(skillText(skill, atEnd(lines)));
  }
  // The heading is in a fenced code block before the line at which the check stops.
  passes(skillText(skill, atEnd("```md\n## Invocation (local change)\n```\n\n<pre>")));
  // A user-invoked-only skill: the message gives the two lines.
  const at = readFileSync(skillFile(root, "catch-up"), "utf-8").split("\n").indexOf("## Invocation (local change)") + 1;
  fails(skillText("catch-up", before("<pre>")), message.later("catch-up", at, at + 2));
});

test("marks: the sentence in the description of a skill with no other mark fails", () => {
  const skill = "leaving-pr-comments";
  fails(skillText(skill, describe(() => `Write a GitHub comment. ${sentence}`)), message.entry(skill), message.policy(skill), message.noSection(skill));
});
