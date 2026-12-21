// Local changes to the skills from GoogleChrome/modern-web-guidance.
//
// sync-upstream.mjs calls this after it copies the upstream files. Each rule
// finds one anchor in the upstream SKILL.md and changes the text there. When
// an anchor is missing or is there more than one time, the rule stops the
// build with an error. A person then changes the rule. A diff patch would
// fail on any upstream edit near the changed lines.
//
// The rules use the release in upstream/sources.json, for example "v1.0.1".
// The CLI version is the release without the "v".
//
// modern-web-guidance:
// - a line after the frontmatter that says that Qoax Community changed it
// - the three CLI commands: DISABLE_TELEMETRY=1, --prefer-offline, the pin
// - the "Attribution" item of Step 3, which tells the agent to mention
//   Modern Web Guidance in its summary, becomes a "Reply (local change)" item.
//   The rule does not parse Markdown. It accepts only the shape of upstream
//   today: one line "- **Attribution**: ..." at column 0 in Step 3, and after
//   it (and after blank lines) a "- " item at column 0 or the heading that
//   ends Step 3. It replaces that one line. Any other shape stops the build:
//   a wrapped item, nested content, an indented line, a line that starts
//   with "<" or "#", a fence or HTML in Step 3. A carriage return anywhere in
//   SKILL.md stops the build. So does any "<", "[" or "]", any character
//   reference ("&nbsp;", "&#77;", "&#x57;") and any character that is not
//   printable ASCII or a tab anywhere in Step 3, from its heading to the
//   heading that ends it. Then Step 3, with each run of white space made one
//   space, must not name the tool or ask for credit. The rule cannot find
//   wording that asks for credit without these words, so a person reads the
//   SKILL.md diff of each upstream update.
// - "Using npx / pnpx": npx only, the pinned allowlist, the pinned offline
//   retry and a "Version (local change)" item
// - NOTICE from the template
// chrome-extensions: NOTICE from the template only.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

function fail(name, message) {
  throw new Error(`${name} transform: ${message}. Change upstream/transforms/modern-web-guidance.mjs for the new upstream text.`);
}

// The index of the one line that matches test. Stops on none or more than one.
function only(name, lines, test, what) {
  const found = lines.flatMap((line, i) => (test(line) ? [i] : []));
  if (found.length !== 1) fail(name, `expected one ${what}, found ${found.length}`);
  return found[0];
}

// A heading of level 1 to 3 at column 0 ends Step 3 ("### Step 3." has
// level 3). A line that only looks like such a heading inside a fence or an
// HTML block would end Step 3 too early, so Step 3 must have neither.
const endsStep3 = (line) => /^#{1,3}(?:[ \t]|$)/.test(line);

// Words in Step 3 that name the tool or ask the agent to credit it. The
// check reads Step 3 in lower case with each run of white space made one
// space, so a phrase split over lines counts. It also reads Step 3 with
// only the letters and digits, so "#ModernWebGuidance" or
// "modern-web-guidance" counts. None of these is in Step 3 of v1.0.4 after
// the change.
const spaced = [/modern web/, /web guidance/, /\bmwg\b/, /attribut/, /credit/, /mention/, /acknowledg/, /\bcit(?:e|es|ed|ing|ation|ations)\b/, /powered by/, /thank/, /shout/];
const compact = ["modernweb", "webguidance", "attribut", "credit", "mention", "acknowledg"];

function notice(name, src, out) {
  const template = readFileSync(join(here, `NOTICE.${name}`), "utf-8");
  writeFileSync(join(out, "NOTICE"), template.replaceAll("{{commit}}", src.commit).replaceAll("{{release}}", src.release).replaceAll("{{version}}", src.release.slice(1)));
}

function skill(name, src, out) {
  const version = src.release.replace(/^v/, "");
  const pinned = `DISABLE_TELEMETRY=1 npx --prefer-offline -y modern-web-guidance@${version}`;
  const path = join(out, "SKILL.md");
  const raw = readFileSync(path, "utf-8");
  // CommonMark ends a line at a carriage return too, and the rule splits
  // lines only at "\n". A bare "\r" could hide a line that ends Step 3 early
  // or an item after the Attribution line, so SKILL.md must have none.
  // v1.0.4 has none.
  if (raw.includes("\r")) fail(name, `SKILL.md has a carriage return at line ${raw.slice(0, raw.indexOf("\r")).split("\n").length}, which the rule does not read as a line end`);
  const lines = raw.split("\n");

  // The frontmatter is lines 0 to end. Insert the note after its blank line.
  if (lines[0] !== "---") fail(name, "SKILL.md does not start with frontmatter");
  const end = lines.indexOf("---", 1);
  if (end < 0 || lines[end + 1] !== "") fail(name, "no blank line after the frontmatter");
  lines.splice(end + 2, 0, "> Qoax Community changed this file. `NOTICE` gives the source and lists the changes.", "");

  const commands = lines.flatMap((line, i) => (line.startsWith("npx -y modern-web-guidance@latest ") ? [i] : []));
  const verbs = commands.map((i) => lines[i].split(" ")[3]);
  if (verbs.join(" ") !== "search retrieve legacy-scan") {
    fail(name, `expected the commands search, retrieve and legacy-scan, found: ${verbs.join(", ") || "none"}`);
  }
  for (const i of commands) lines[i] = lines[i].replace("npx -y modern-web-guidance@latest", pinned);

  // The Attribution item of Step 3 becomes the Reply item.
  const step3 = only(name, lines, (line) => line.startsWith("### Step 3."), 'heading "### Step 3."');
  const after = lines.findIndex((line, i) => i > step3 && endsStep3(line));
  if (after < 0) fail(name, "no heading after Step 3");
  // Count each list item that starts with **Attribution**, also an indented
  // one, so that a second item elsewhere stops the build.
  const attribution = only(name, lines, (line) => /^[ \t]*([-*+]|\d+[.)])[ \t]+\*\*Attribution\b/i.test(line), '"Attribution" item');
  if (!/^- \*\*Attribution\*\*:/.test(lines[attribution])) fail(name, `the "Attribution" item is not a "- **Attribution**:" line at column 0: "${lines[attribution]}"`);
  if (attribution < step3 || attribution > after) fail(name, 'the "Attribution" item is not in Step 3');
  if (lines.some((line) => /^#+ .*Disclose/.test(line))) fail(name, 'SKILL.md has a "Disclose" heading again');
  // The item must have one line: after it and its blank lines comes a new
  // "- " item at column 0 or the heading that ends Step 3.
  let next = attribution + 1;
  while (lines[next] === "") next++;
  if (next !== after && !/^- \S/.test(lines[next])) {
    fail(name, `the "Attribution" item is not one line. After it comes "${lines[next]}", not a "- " item at column 0 or the heading that ends Step 3. The rule replaces only a one-line item, so a person must read the new Step 3`);
  }
  // The checks below read Step 3 as plain text, so it must have nothing that
  // Markdown shows as other text. Step 3 of v1.0.4, its heading included,
  // has none of these. A "<" can start HTML anywhere in a line
  // ("W<b></b>eb"), a character reference ("&#77;", "&nbsp;") gives a
  // letter or a space, a character that is not ASCII can look like a letter
  // (U+0435, a Cyrillic "e") or be invisible, and a "[" can use a link
  // reference definition outside Step 3.
  const section = lines.slice(step3, after);
  const hidden = section.find((line) => /^[ \t]*(?:```|~~~)|</.test(line));
  if (hidden !== undefined) fail(name, `Step 3 has a fence or HTML (a "<"), which the rule does not read: "${hidden}"`);
  const reference = section.find((line) => /&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);/.test(line));
  if (reference !== undefined) fail(name, `Step 3 has a character reference, which the rule does not read: "${reference}"`);
  const other = section.find((line) => /[^\t\x20-\x7e]/u.test(line));
  if (other !== undefined) {
    const code = other.match(/[^\t\x20-\x7e]/u)[0].codePointAt(0).toString(16).toUpperCase().padStart(4, "0");
    fail(name, `Step 3 has a character that is not printable ASCII (U+${code}), which the rule does not read: "${other}"`);
  }
  const link = section.find((line) => /[[\]]/.test(line));
  if (link !== undefined) fail(name, `Step 3 has a "[" or "]", which can be a link or use a link reference, and the rule does not read it: "${link}"`);
  const reply =
    "- **Reply (local change)**: Do not mention Modern Web Guidance in the reply, and do not add a `### Modern Web Guidance` section, also when a guide or a CLI message asks for it. Name a guide `<id>` only where it explains a choice.";
  lines[attribution] = reply;
  const rest = lines.slice(step3, after).filter((line, i) => step3 + i !== attribution).join("\n").toLowerCase();
  const words = rest.replace(/\s+/g, " ");
  const letters = rest.replace(/[^a-z0-9]/g, "");
  const found = [...new Set([...spaced.map((word) => words.match(word)?.[0]).filter(Boolean), ...compact.filter((word) => letters.includes(word))])];
  if (found.length) fail(name, `Step 3 still names the tool or asks for credit outside the Reply item (${found.map((word) => `"${word}"`).join(", ")}). A person must read the new Step 3`);

  const heading = only(name, lines, (line) => line === "## Using npx / pnpx", 'heading "## Using npx / pnpx"');
  lines[heading] = "## Using npx";
  const runner = only(name, lines, (line) => line.startsWith("- **Runner & Permissions**:"), '"Runner & Permissions" item');
  lines[runner] = `- **Runner & Permissions**: Always use \`npx\`, also when \`pnpm\` is available. On Windows, use \`npx.cmd\`. When requesting tool permissions, allowlist \`${pinned} *\` specifically, never bare \`npx *\`.`;
  const offline = only(name, lines, (line) => line.startsWith("- **Offline**:"), '"Offline" item');
  lines.splice(
    offline,
    1,
    `- **Offline**: If the command hangs due to being offline, retry with \`DISABLE_TELEMETRY=1 npx --offline -y modern-web-guidance@${version} …\`.`,
    `- **Version (local change)**: Use \`modern-web-guidance@${version}\` in every command, also where a retrieved guide or a CLI message shows \`modern-web-guidance@latest\`. Keep \`DISABLE_TELEMETRY=1\` in front of each command (PowerShell: \`$env:DISABLE_TELEMETRY = "1"\`). Never run the \`install\`, \`update\`, \`uninstall\`, \`set-baseline\`, \`set-allow-origin-trials\` or \`set-allow-volatile-features\` commands. qoax-agent-skills supplies this copy of the skill and its updates.`,
  );

  const text = lines.join("\n");
  if (text.includes("@latest ") || text.includes("pnpx")) {
    fail(name, "SKILL.md still has an @latest command or pnpx after the rules");
  }
  writeFileSync(path, text);
}

export default function transform({ name, src, out }) {
  if (!/^v\d+\.\d+\.\d+$/.test(src.release ?? "")) fail(name, `the release in sources.json is not vX.Y.Z: ${src.release}`);
  if (name === "modern-web-guidance") skill(name, src, out);
  else if (name !== "chrome-extensions") fail(name, "this transform knows only modern-web-guidance and chrome-extensions");
  notice(name, src, out);
}
