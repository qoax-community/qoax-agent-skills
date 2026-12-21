#!/usr/bin/env node
// Tests for the modern-web-guidance update path. They need no network.
//
// - upstream/transforms/modern-web-guidance.mjs: the rule for the
//   "Attribution" item of Step 3 replaces the full list item (wrapped lines,
//   lazy lines, nested content), and stops the build when the item is
//   missing, is there more than one time, has a new name or is not in Step 3.
//   The input is a small SKILL.md with the anchors of the upstream file.
//
// Usage: node --test scripts/test-mwg.mjs

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import transform from "../upstream/transforms/modern-web-guidance.mjs";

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
