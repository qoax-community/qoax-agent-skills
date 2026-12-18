#!/usr/bin/env node
// Check the staged tree of a skills update before the bot commits it. The
// check reads the index with git plumbing and compares it with values that it
// makes again itself from the base commit and the source checkout. It does
// not read what apply-update.mjs printed, and it fails when git fails.
//
// The index may differ from BASE only in these paths:
// - .agents/skills/NAME/..., for each lock entry NAME of SOURCE. The folder
//   in the index must have the same files as the skill in SOURCE_DIR, byte
//   for byte, with mode 100644 or 100755 as in the source. No symbolic link,
//   no submodule and no other file type.
// - .claude/skills/NAME: a symbolic link to ../../.agents/skills/NAME. Files
//   of a former folder .claude/skills/NAME/ may go.
// - skills-lock.json: byte for byte the lock that lib/skills.mjs makes from
//   the base lock and SOURCE_DIR.
// - With --tag and --commit: each .github/workflows/*.yml or *.yaml file that
//   bump-action-pin.mjs changes in a copy of the base files. The staged file
//   must be that copy byte for byte, with the mode of the base, and each
//   changed line must be a pin of SOURCE at COMMIT # TAG.
// The diff runs with --no-renames, so a rename shows its source path too.
// The working tree must equal the index, with no untracked or ignored file.
// Then the lock check runs, local and against SOURCE_DIR.
//
// Usage: node check-staged-update.mjs --root DIR --base SHA --source OWNER/REPO
//          --source-dir DIR [--tag vX.Y.Z --commit SHA]
// Exit status: 0 when the staged tree is the expected update, 1 when it is
// not or on an error, 2 on bad usage.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCE_RE, expectedLock } from "./lib/skills.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const opt = {};
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const key = { "--root": "root", "--base": "base", "--source": "source", "--source-dir": "sourceDir", "--tag": "tag", "--commit": "commit" }[args[i]];
  if (!key || i + 1 >= args.length) {
    console.error(`check-staged-update: unknown argument: ${args[i]}`);
    process.exit(2);
  }
  opt[key] = args[++i];
}
if (!opt.root || !opt.sourceDir || !/^[0-9a-f]{40}$/.test(opt.base ?? "") || !SOURCE_RE.test(opt.source ?? "") ||
  Boolean(opt.tag) !== Boolean(opt.commit) || (opt.tag && (!/^v\d+\.\d+\.\d+$/.test(opt.tag) || !/^[0-9a-f]{40}$/.test(opt.commit)))) {
  console.error("check-staged-update: give --root, --base SHA, --source OWNER/REPO and --source-dir, and --tag vX.Y.Z with --commit SHA or neither");
  process.exit(2);
}

const problems = [];
const bad = (message) => problems.push(message);
const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_OPTIONAL_LOCKS: "0" };
const git = (...gitArgs) =>
  execFileSync("git", ["-c", "core.fsmonitor=false", "-c", "core.quotePath=false", ...gitArgs], {
    cwd: opt.root,
    env,
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
const zsplit = (buf) => buf.toString("utf-8").split("\0").filter((part) => part !== "");
const blob = (oid) => git("cat-file", "blob", oid);

// "mode oid stage\tpath" from ls-files -s, "mode type oid\tpath" from ls-tree.
function indexEntries() {
  const map = new Map();
  for (const line of zsplit(git("ls-files", "-s", "-z"))) {
    const tab = line.indexOf("\t");
    const [mode, oid, stage] = line.slice(0, tab).split(" ");
    if (stage !== "0") throw new Error(`the index has a conflict in ${line.slice(tab + 1)}`);
    map.set(line.slice(tab + 1), { mode, oid });
  }
  return map;
}
function baseEntries() {
  const map = new Map();
  for (const line of zsplit(git("ls-tree", "-r", "-z", opt.base))) {
    const tab = line.indexOf("\t");
    const [mode, , oid] = line.slice(0, tab).split(" ");
    map.set(line.slice(tab + 1), { mode, oid });
  }
  return map;
}

// The workflow files that the pin change must make, from the base blobs.
function expectedWorkflows(base) {
  const out = new Map();
  if (!opt.tag) return out;
  const dir = mkdtempSync(join(tmpdir(), "check-staged-"));
  try {
    mkdirSync(join(dir, ".github", "workflows"), { recursive: true });
    const files = [...base].filter(([path, e]) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path) && /^1006[0-9]{2}$/.test(e.mode));
    for (const [path, e] of files) writeFileSync(join(dir, path), blob(e.oid));
    execFileSync(process.execPath, [join(here, "bump-action-pin.mjs"), "--root", dir, "--source", opt.source, "--tag", opt.tag, "--commit", opt.commit], {
      stdio: ["ignore", "ignore", "inherit"],
    });
    for (const [path, e] of files) {
      const next = readFileSync(join(dir, path));
      if (!next.equals(blob(e.oid))) out.set(path, next);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return out;
}

// Each changed line must be a pin of the source at the commit of the tag.
function onlyPinLines(before, after, path) {
  const a = before.toString("latin1").split("\n");
  const b = after.toString("latin1").split("\n");
  if (a.length !== b.length) return bad(`${path}: the pin change must not add or remove lines`);
  const escaped = opt.source.replace(/[.\\]/g, "\\$&");
  const pin = new RegExp(`^\\s*(-\\s+)?uses:\\s*["']?${escaped}@${opt.commit}["']?\\s+#\\s*${opt.tag.replace(/\./g, "\\.")}\\s*$`);
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i] && !pin.test(b[i])) bad(`${path}: line ${i + 1} changes more than the pin`);
  }
}

try {
  if (git("rev-parse", "HEAD").toString().trim() !== opt.base) throw new Error("HEAD is not the base commit");

  // The working tree must be the index: the lock check reads the files.
  const status = zsplit(git("status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignored=matching", "--no-renames"));
  for (const entry of status) {
    const [x, y] = [entry[0], entry[1]];
    if (x === "?" || x === "!" || y !== " ") bad(`${entry.slice(3)}: the working tree differs from the index`);
  }

  const base = baseEntries();
  const index = indexEntries();
  const baseLock = base.get("skills-lock.json");
  if (!baseLock) throw new Error("the base has no skills-lock.json");
  const lock = expectedLock(blob(baseLock.oid).toString("utf-8"), opt.source, opt.sourceDir);
  const names = new Set(lock.names);
  const workflows = expectedWorkflows(base);

  // Each changed path, with its status. --no-renames: a rename is D and A.
  const diff = zsplit(git("diff", "--cached", "--no-renames", "--name-status", "-z", opt.base));
  if (diff.length % 2 !== 0) throw new Error("cannot parse git diff --name-status");
  const seen = new Set();
  for (let i = 0; i < diff.length; i += 2) {
    const [status, path] = [diff[i], diff[i + 1]];
    seen.add(path);
    if (!["A", "M", "D", "T"].includes(status)) {
      bad(`${path}: unexpected status ${status}`);
      continue;
    }
    const entry = index.get(path);
    if ((status === "D") !== !entry) {
      bad(`${path}: the status ${status} does not match the index`);
      continue;
    }
    let match;
    if (path === "skills-lock.json") {
      if (status !== "M" || entry.mode !== baseLock.mode) bad(`${path}: unexpected status ${status} or mode ${entry.mode}`);
      else if (blob(entry.oid).toString("utf-8") !== lock.text) bad(`${path}: is not the expected lock`);
    } else if ((match = /^\.agents\/skills\/([^/]+)\/.+$/.exec(path)) && names.has(match[1])) {
      // The whole folder is compared below.
    } else if ((match = /^\.claude\/skills\/([^/]+)$/.exec(path)) && names.has(match[1])) {
      // Compared below.
    } else if ((match = /^\.claude\/skills\/([^/]+)\/.+$/.exec(path)) && names.has(match[1]) && status === "D") {
      // A former folder in place of the link.
    } else if (workflows.has(path)) {
      const want = workflows.get(path);
      if (status !== "M" || entry.mode !== base.get(path).mode) bad(`${path}: unexpected status ${status} or mode ${entry.mode}`);
      else if (!blob(entry.oid).equals(want)) bad(`${path}: is not the expected pin change`);
      else onlyPinLines(blob(base.get(path).oid), want, path);
    } else {
      bad(`${path}: the update may not change this path (status ${status})`);
    }
  }
  for (const path of workflows.keys()) if (!seen.has(path)) bad(`${path}: the pin change is missing`);

  // Each skill folder and link in the index, against the source.
  for (const name of names) {
    const skill = lock.skills.get(name);
    const prefix = `.agents/skills/${name}/`;
    const staged = [...index].filter(([path]) => path.startsWith(prefix));
    const have = new Set(staged.map(([path]) => path.slice(prefix.length)));
    for (const path of skill.files.keys()) if (!have.has(path)) bad(`${prefix}${path}: is missing`);
    for (const [path, e] of staged) {
      const rel = path.slice(prefix.length);
      const file = skill.files.get(rel);
      if (e.mode !== "100644" && e.mode !== "100755") bad(`${path}: mode ${e.mode} is not a regular file`);
      else if (!file) bad(`${path}: is not in the source`);
      else if (e.mode !== (file.exec ? "100755" : "100644")) bad(`${path}: mode ${e.mode} is not the mode in the source`);
      else if (!blob(e.oid).equals(readFileSync(file.abs))) bad(`${path}: differs from the source`);
    }
    const link = index.get(`.claude/skills/${name}`);
    if (!link || link.mode !== "120000" || blob(link.oid).toString("utf-8") !== `../../.agents/skills/${name}`) {
      bad(`.claude/skills/${name}: must be a link to ../../.agents/skills/${name}`);
    }
    if ([...index.keys()].some((path) => path.startsWith(`.claude/skills/${name}/`))) bad(`.claude/skills/${name}/: must not be a folder`);
  }
  for (const [path, e] of index) if (e.mode === "160000" && !base.has(path)) bad(`${path}: a new submodule`);
} catch (error) {
  const detail = String(error.stderr || "").trim();
  bad(`the check failed: ${error.message}${detail && !error.message.includes(detail) ? `: ${detail}` : ""}`);
}

if (problems.length === 0) {
  // Both lock checks read the working tree, which equals the index here.
  const lockCheck = (...extra) => {
    try {
      execFileSync(process.execPath, [join(here, "check-skills-lock.mjs"), "--root", opt.root, "--source", opt.source, ...extra], {
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      bad(`the lock check failed${extra.length ? " against the source" : ""}: ${String(error.stdout || error.message).trim().split("\n").filter((l) => l.startsWith("FAIL")).join("; ")}`);
    }
  };
  let allow = [];
  try {
    allow = zsplit(git("ls-files", "-z", "--", ".agents/skills"))
      .map((path) => path.split("/")[2])
      .filter((name, i, all) => name && all.indexOf(name) === i)
      .flatMap((name) => ["--allow", name]);
  } catch (error) {
    bad(`git ls-files failed: ${error.message}`);
  }
  lockCheck(...allow);
  lockCheck("--upstream", opt.sourceDir);
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`check-staged-update: ${problem}`);
  process.exit(1);
}
console.log("The staged tree is the expected update.");
