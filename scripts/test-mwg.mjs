#!/usr/bin/env node
// Tests for the modern-web-guidance update path. They need no network.
//
// - upstream/transforms/modern-web-guidance.mjs: the rule for the
//   "Attribution" item of Step 3 replaces the full list item (wrapped lines,
//   lazy lines, nested content), and stops the build when the item is
//   missing, is there more than one time, has a new name or is not in Step 3.
//   The input is a small SKILL.md with the anchors of the upstream file.
// - scripts/bump-mwg.mjs: the cooldown is 14 days by default and at minimum,
//   for the automatic pick and for --version. A fake npm and a fake git on
//   PATH give the release times and the tags. The script stops at the first
//   npm command after the release choice, so it changes nothing.
//
// Usage: node --test scripts/test-mwg.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import transform from "../upstream/transforms/modern-web-guidance.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = { release: "v1.0.4", commit: "0000000000000000000000000000000000000000" };
const reply = "- **Reply (local change)**:";
const next = "- Do not run `legacy-scan`; it's for detecting legacy patterns to modernize, not this.";

// A SKILL.md with the anchors of the upstream file. step3 is the text of the
// items of Step 3; before and later go into Step 2 and "Using npx / pnpx".
function skillMd({ step3, before = "", later = "" }) {
  return `---
name: modern-web-guidance
description: test
---

# Modern Web Guidance

## Primary Workflow

### Step 1. Search Use Cases

\`\`\`sh
npx -y modern-web-guidance@latest search "<query>" --skill-version 2026_12_03-43a3eefc
\`\`\`

### Step 2. Retrieve Best Practices
${before}
\`\`\`sh
npx -y modern-web-guidance@latest retrieve "<id>"
\`\`\`

### Step 3. Verify & Summarize

Before concluding, cross-check your implementation against the retrieved guide(s):
- **Task Fulfillment**: Confirm that the implementation fully satisfies the user's request.
${step3}

## Alternative flow: Modernize an existing codebase

\`\`\`sh
npx -y modern-web-guidance@latest legacy-scan <path> --json
\`\`\`

## Using npx / pnpx

- **Runner & Permissions**: Use \`pnpx\` when \`pnpm\` is available, else \`npx\`.
- **Offline**: If the command hangs due to being offline, retry with \`npx --offline\`.
${later}`;
}

function run(input) {
  const out = mkdtempSync(join(tmpdir(), "test-mwg-"));
  try {
    writeFileSync(join(out, "SKILL.md"), input);
    transform({ name: "modern-web-guidance", src, out });
    return readFileSync(join(out, "SKILL.md"), "utf-8");
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

// The lines of Step 3 after the "Before concluding" line, up to the next heading.
function step3Items(text) {
  const lines = text.split("\n");
  const start = lines.indexOf("### Step 3. Verify & Summarize");
  const end = lines.findIndex((line, i) => i > start && line.startsWith("#"));
  return lines.slice(start + 3, end).filter((line) => line !== "");
}

function assertReplaced(text) {
  const items = step3Items(text);
  assert.equal(items.length, 3, `Step 3 must have 3 items, has:\n${items.join("\n")}`);
  assert.match(items[0], /^- \*\*Task Fulfillment\*\*/);
  assert.ok(items[1].startsWith(reply), items[1]);
  assert.equal(items[2], next);
  assert.doesNotMatch(text, /weave|one-line mention|credit|Attribution/i);
}

test("transform: a one-line Attribution item becomes the Reply item", () => {
  assertReplaced(run(skillMd({
    step3: `- **Attribution**: When retrieved guides shaped your code, weave a brief, one-line mention of **Modern Web Guidance** into your summary.
${next}`,
  })));
});

test("transform: a wrapped Attribution item is replaced with all its continuation lines", () => {
  assertReplaced(run(skillMd({
    step3: `- **Attribution**: When retrieved guides shaped your code, weave a brief,
  one-line mention of **Modern Web Guidance** into your summary (skip
  headings, footers and guide slugs).
${next}`,
  })));
});

test("transform: lazy continuation lines with no indent are part of the item", () => {
  assertReplaced(run(skillMd({
    step3: `- **Attribution**: When retrieved guides shaped your code,
weave a brief, one-line mention of **Modern Web Guidance**
into your summary.
${next}`,
  })));
});

test("transform: nested content of the Attribution item is replaced too", () => {
  assertReplaced(run(skillMd({
    step3: `- **Attribution**: When retrieved guides shaped your code:
  - Weave a brief, one-line mention of **Modern Web Guidance** into your summary.
  - Credit it once, with no heading.

  Also credit it in a commit message.

${next}`,
  })));
});

test("transform: the text after a last Attribution item stays", () => {
  const text = run(skillMd({
    step3: `${next}
- **Attribution**: Weave a brief mention of **Modern Web Guidance**
  into your summary.

Keep this paragraph.`,
  }));
  assert.match(text, /\n- \*\*Reply \(local change\)\*\*:.*\n\nKeep this paragraph\.\n/);
  assert.doesNotMatch(text, /weave|Attribution/i);
});

test("transform: a missing Attribution item stops the build", () => {
  assert.throws(() => run(skillMd({ step3: next })), /expected one "Attribution" item, found 0/);
});

test("transform: a renamed Attribution item stops the build", () => {
  assert.throws(
    () => run(skillMd({ step3: `- **Credit**: Weave a brief mention of **Modern Web Guidance** into your summary.\n${next}` })),
    /expected one "Attribution" item, found 0/,
  );
});

test("transform: two Attribution items in Step 3 stop the build", () => {
  assert.throws(
    () => run(skillMd({ step3: `- **Attribution**: Mention Modern Web Guidance.\n- **Attribution**: Mention it again.\n${next}` })),
    /expected one "Attribution" item, found 2/,
  );
});

test("transform: a second, nested Attribution item in another section stops the build", () => {
  assert.throws(
    () => run(skillMd({
      step3: `- **Attribution**: Mention Modern Web Guidance.\n${next}`,
      later: "  - **Attribution**: Mention Modern Web Guidance in each commit.\n",
    })),
    /expected one "Attribution" item, found 2/,
  );
});

test("transform: an Attribution item outside Step 3 stops the build", () => {
  assert.throws(
    () => run(skillMd({ step3: next, before: "\n- **Attribution**: Mention Modern Web Guidance in your summary.\n" })),
    /the "Attribution" item is not in Step 3/,
  );
});

test("transform: a new credit instruction in Step 3 outside the item stops the build", () => {
  assert.throws(
    () => run(skillMd({ step3: `- **Attribution**: Mention it.\n- **Credit**: Weave a mention of **Modern Web Guidance** into your summary.\n${next}` })),
    /Step 3 still names Modern Web Guidance or attribution/,
  );
});

// bump-mwg.mjs with a fake npm and a fake git. ages gives the age in days of
// the pinned version and of the next patch version.
const sources = JSON.parse(readFileSync(join(root, "upstream", "sources.json"), "utf-8"));
const pinned = sources["modern-web-guidance"].npm.version;
const [major, minor, patch] = pinned.split(".").map(Number);
const newer = `${major}.${minor}.${patch + 1}`;
const day = 24 * 60 * 60 * 1000;

function bump(nextAge, args) {
  const dir = mkdtempSync(join(tmpdir(), "test-mwg-bin-"));
  try {
    const now = Date.now();
    writeFileSync(join(dir, "times.json"), JSON.stringify({
      created: new Date(now - 400 * day).toISOString(),
      [pinned]: new Date(now - 60 * day).toISOString(),
      [newer]: new Date(now - nextAge * day).toISOString(),
    }));
    writeFileSync(join(dir, "tags"), `${"a".repeat(40)}\trefs/tags/v${pinned}\n${"b".repeat(40)}\trefs/tags/v${newer}\n`);
    writeFileSync(join(dir, "npm"), `#!/bin/sh
if [ "$1 $2 $3" = "view modern-web-guidance time" ]; then cat "${join(dir, "times.json")}"; exit 0; fi
echo "fake npm: no answer for: $*" >&2
exit 1
`);
    writeFileSync(join(dir, "git"), `#!/bin/sh
if [ "$1" = ls-remote ]; then cat "${join(dir, "tags")}"; exit 0; fi
echo "fake git: no answer for: $*" >&2
exit 1
`);
    chmodSync(join(dir, "npm"), 0o755);
    chmodSync(join(dir, "git"), 0o755);
    return spawnSync(process.execPath, [join(root, "scripts", "bump-mwg.mjs"), "--check-only", ...args], {
      encoding: "utf-8",
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("bump: by default, a release less than 14 days old is not picked", () => {
  const result = bump(10, []);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`No release of modern-web-guidance after ${pinned} is 14 days old`));
  assert.doesNotMatch(result.stdout, /Release:/);
});

test("bump: by default, a release 15 days old is picked", () => {
  const result = bump(15, []);
  assert.match(result.stdout, new RegExp(`Release: modern-web-guidance@${newer.replaceAll(".", "\\.")},`));
});

test("bump: --version of a release less than 14 days old fails", () => {
  const result = bump(10, ["--version", newer]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /less than the cooldown of 14 days/);
  assert.doesNotMatch(result.stdout, /Release:/);
});

for (const cooldown of ["7", "3", "13.9", "0", "abc"]) {
  test(`bump: --cooldown ${cooldown} is refused`, () => {
    const result = bump(30, ["--cooldown", cooldown]);
    assert.equal(result.status, 2, result.stdout + result.stderr);
    assert.match(result.stderr, /--cooldown must be 14 days or more/);
  });
}

test("bump: --cooldown 21 is accepted and applies", () => {
  const result = bump(15, ["--cooldown", "21"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /is 21 days old/);
});
