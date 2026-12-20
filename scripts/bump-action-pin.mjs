#!/usr/bin/env node
// Move each commit pin of an action in .github/workflows to its latest
// release. This is the bump that Dependabot opens as its own pull request.
// The skills update pull request does it too, so one pull request moves the
// skills and the action together.
//
// A pin line holds the `uses:` key of a step or a job, with
// `OWNER/REPO@<40 hex> # vX.Y.Z` as its value (lib/pin.mjs). lib/pin.mjs
// reads a small subset of YAML, the one that workflow files use, so a
// `uses:` text inside a `run: |` block, another block scalar, a quoted
// scalar or a comment is not a pin line and stays as it is. The script changes a pin when its commit is not
// the commit of the release, and the release in its comment is lower or
// missing. Only the value and the label change: the script then reads the
// structure of the new text again, and stops when any other line changed or
// the shape of any line (lib/pin.mjs lineShapes()) is not the same, for
// example when a quote no longer closes on its line. Text after the release in the
// comment stays. Pins by tag name or by branch stay. A file that names OWNER/REPO but
// whose YAML is outside the subset of lib/pin.mjs stays as it is, and so
// does a file with a pin that has no label and whose value goes on in the
// next line (lib/pin.mjs pinGoesOn()). The script names each such file in a
// warning of the run (::warning::) for a person to move its pin by hand.
// A file that does not name OWNER/REPO (in any case) has no pin of it and is
// not read.
//
// Usage: node bump-action-pin.mjs [--root DIR] --source OWNER/REPO --tag vX.Y.Z --commit SHA
//        node bump-action-pin.mjs --source OWNER/REPO --source-dir DIR --latest
// Output, only when a pin changed: lines from=vA.B.C, to=vX.Y.Z, commit=SHA
// and one file=PATH line for each changed file.
// --latest changes no file. It prints the lines to=vX.Y.Z and commit=SHA of
// the latest release: the highest vX.Y.Z tag in DIR, a full clone of the
// source, whose tag names a commit that is in the history of HEAD of DIR. A
// tag on another branch, a pre-release tag or a tag of a tree does not count.
// The skills bot reads the release once with it, then gives the same --tag
// and --commit to the change and to the check.
// The script changes only regular files in a real .github/workflows folder,
// so that a write never follows a symbolic link out of the repository. It
// reads and writes the bytes as latin1, so other bytes stay the same.
// Exit status: 0 when done, 1 on an error, 2 on bad usage.

import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compareVersions as compare, lineShapes, parsePin, pinGoesOn, pinnedLine, usesLines, version } from "./lib/pin.mjs";

const args = process.argv.slice(2);
let root = process.cwd();
let source = null;
let sourceDir = null;
let tag = null;
let commit = null;
let latestOnly = false;
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === "--root") root = args[++i];
  else if (arg === "--source") source = args[++i];
  else if (arg === "--source-dir") sourceDir = args[++i];
  else if (arg === "--tag") tag = args[++i];
  else if (arg === "--commit") commit = args[++i];
  else if (arg === "--latest") latestOnly = true;
  else {
    console.error(`bump-action-pin: unknown argument: ${arg}`);
    process.exit(2);
  }
}
if (!source || !/^[\w.-]+\/[\w.-]+$/.test(source) || Boolean(tag) !== Boolean(commit) || latestOnly === Boolean(tag) || latestOnly !== Boolean(sourceDir)) {
  console.error("bump-action-pin: give --source OWNER/REPO, and --tag with --commit, or --source-dir with --latest");
  process.exit(2);
}

if (latestOnly) {
  const git = (...gitArgs) =>
    execFileSync("git", ["-C", sourceDir, ...gitArgs], { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const ok = (...gitArgs) => {
    try {
      return git(...gitArgs);
    } catch {
      return null;
    }
  };
  if (ok("rev-parse", "--is-shallow-repository") !== "false") {
    console.error(`bump-action-pin: ${sourceDir} must be a full clone of ${source}, with its history and tags`);
    process.exit(1);
  }
  let best = null;
  for (const name of git("for-each-ref", "--format=%(refname:strip=2)", "refs/tags/v*").split("\n")) {
    if (!version(name) || (best && compare(version(name), version(best.tag)) <= 0)) continue;
    const sha = ok("rev-parse", "--verify", "--quiet", `refs/tags/${name}^{commit}`);
    if (!sha || ok("merge-base", "--is-ancestor", sha, "HEAD") === null) continue;
    best = { tag: name, commit: sha };
  }
  if (!best) {
    console.error(`bump-action-pin: ${sourceDir} has no vX.Y.Z tag of a commit in the history of HEAD`);
    process.exit(1);
  }
  console.log(`to=${best.tag}`);
  console.log(`commit=${best.commit}`);
  process.exit(0);
}
if (!version(tag) || !/^[0-9a-f]{40}$/.test(commit)) {
  console.error(`bump-action-pin: bad release ${tag} ${commit}`);
  process.exit(2);
}

const workflows = join(root, ".github", "workflows");
let files = [];
try {
  for (const dir of [join(root, ".github"), workflows]) {
    if (!lstatSync(dir).isDirectory()) {
      console.error(`bump-action-pin: ${dir} is not a folder`);
      process.exit(1);
    }
  }
  files = readdirSync(workflows)
    .filter((name) => /\.ya?ml$/.test(name) && lstatSync(join(workflows, name)).isFile())
    .sort();
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  process.exit(0);
}

// A warning that the job log and the summary of the run show. The name of
// the file is text of the consumer: JSON.stringify keeps it on one line.
const refuse = (name, why) =>
  console.error(`::warning title=Pin not moved::${JSON.stringify(`.github/workflows/${name}`)}: ${why}. Its pins stay; move them by hand.`);

let from = null;
const changed = [];
for (const name of files) {
  const path = join(workflows, name);
  const text = readFileSync(path, "latin1");
  if (!text.toLowerCase().includes(source.toLowerCase())) continue;
  let pins;
  try {
    pins = usesLines(text);
  } catch (error) {
    refuse(name, `cannot read the YAML structure (${error.message})`);
    continue;
  }
  const lines = text.split("\n");
  const goesOn = [...pins].find((i) => {
    const pin = parsePin(lines[i], source);
    return pin && pin.commit !== commit && pin.label === undefined && pinGoesOn(lines, i);
  });
  if (goesOn !== undefined) {
    refuse(name, `line ${goesOn + 1}: a pin with no label whose value goes on in the next line`);
    continue;
  }
  const next = lines
    .map((line, i) => {
      const pin = pins.has(i) ? parsePin(line, source) : null;
      if (!pin || pin.commit === commit) return line;
      const old = version(pin.label);
      if (old && compare(old, version(tag)) >= 0) return line;
      const shown = old ? pin.label : pin.commit.slice(0, 12);
      if (!from || (old && version(from) && compare(old, version(from)) < 0)) from = shown;
      return pinnedLine(pin, commit, tag);
    })
    .join("\n");
  if (next === text) continue;
  // The bytes: only pin lines changed, and each line of the new text has
  // the same shape, so the same pin lines, scalars and containers.
  const after = next.split("\n");
  let shapes = null;
  try {
    shapes = [lineShapes(text), lineShapes(next)];
  } catch {
    // The reader cannot read the new text: that is a change of the structure.
  }
  const sameShapes = shapes && shapes[0].length === shapes[1].length && shapes[0].every((s, i) => s === shapes[1][i]);
  if (after.length !== lines.length || lines.some((line, i) => line !== after[i] && !pins.has(i)) || !sameShapes) {
    console.error(`bump-action-pin: .github/workflows/${name}: the change is not only the pin. Nothing written.`);
    process.exit(1);
  }
  writeFileSync(path, next, "latin1");
  changed.push(`.github/workflows/${name}`);
}
if (changed.length > 0) {
  console.log(`from=${from}`);
  console.log(`to=${tag}`);
  console.log(`commit=${commit}`);
  for (const file of changed) console.log(`file=${file}`);
}
