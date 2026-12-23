#!/usr/bin/env node
// Check the staged tree of a skills update before the bot commits it. The
// check reads the index with git plumbing and compares it with values that it
// makes again itself from the base commit and the source checkout. It does
// not read what apply-update.mjs printed, and it fails when git fails.
//
// The index may differ from BASE only in .agents/skills/** and
// skills-lock.json. Any other path is refused: the links in .claude/skills,
// the workflows (Dependabot moves the pin of the action) and every other
// file. In detail:
// - .agents/skills/NAME/..., for each lock entry NAME of SOURCE. The folder
//   in the index must have the same files as the skill in the git objects of
//   the HEAD commit of SOURCE_DIR (not its working tree), byte for byte,
//   with mode 100644 or 100755 as in the source. No symbolic link,
//   no submodule and no other file type.
// - skills-lock.json: byte for byte the lock that lib/skills.mjs makes from
//   the base lock and SOURCE_DIR.
// - For a lock entry whose skill SOURCE_DIR no longer has: only deletes of
//   .agents/skills/NAME/....
// Each staged file of an updated skill must have the attribute text unset
// and no ident, filter or working-tree-encoding attribute, so that a fresh
// clone has the same bytes and the lock check passes there too.
// The diff runs with --no-renames, so a rename shows its source path too.
// The working tree must equal the index, with no untracked or ignored file.
// Then the lock check runs, local and against the plugins/ folder of that
// commit (git archive).
//
// Usage: node check-staged-update.mjs --root DIR --base SHA --source OWNER/REPO
//          --source-dir DIR
// Exit status: 0 when the staged tree is the expected update, 1 when it is
// not or on an error, 2 on bad usage.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCE_RE, expectedLock, sourceTree } from "./lib/skills.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const opt = {};
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const key = { "--root": "root", "--base": "base", "--source": "source", "--source-dir": "sourceDir" }[args[i]];
  if (!key || i + 1 >= args.length) {
    console.error(`check-staged-update: unknown argument: ${args[i]}`);
    process.exit(2);
  }
  opt[key] = args[++i];
}
if (!opt.root || !opt.sourceDir || !/^[0-9a-f]{40}$/.test(opt.base ?? "") || !SOURCE_RE.test(opt.source ?? "")) {
  console.error("check-staged-update: give --root, --base SHA, --source OWNER/REPO and --source-dir");
  process.exit(2);
}

const problems = [];
let expectedNames = 0;
let sourceCommit = null;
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
// Keeps empty fields; drops only the part after the last NUL.
const zsplitAll = (buf) => buf.toString("utf-8").split("\0").slice(0, -1);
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
  const tree = sourceTree(opt.sourceDir);
  sourceCommit = tree.commit;
  const lock = expectedLock(blob(baseLock.oid).toString("utf-8"), opt.source, tree);
  const names = new Set(lock.names);
  const gone = new Set(lock.gone);
  expectedNames = names.size;

  // Each changed path, with its status. --no-renames: a rename is D and A.
  const diff = zsplit(git("diff", "--cached", "--no-renames", "--name-status", "-z", opt.base));
  if (diff.length % 2 !== 0) throw new Error("cannot parse git diff --name-status");
  for (let i = 0; i < diff.length; i += 2) {
    const [status, path] = [diff[i], diff[i + 1]];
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
    } else if ((match = /^\.agents\/skills\/([^/]+)\/.+$/.exec(path)) && gone.has(match[1]) && status === "D") {
      // A skill that the source no longer has: its files go.
    } else if ((match = /^\.agents\/skills\/([^/]+)\/.+$/.exec(path)) && names.has(match[1])) {
      // The whole folder is compared below.
    } else {
      bad(`${path}: the update may change only .agents/skills and skills-lock.json, not this path (status ${status})`);
    }
  }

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
      else if (!blob(e.oid).equals(file.data)) bad(`${path}: differs from the source`);
    }
  }
  for (const name of gone) {
    const prefix = `.agents/skills/${name}/`;
    if ([...index.keys()].some((path) => path.startsWith(prefix))) bad(`${prefix}: must go, the source no longer has ${name}`);
  }
  for (const [path, e] of index) if (e.mode === "160000" && !base.has(path)) bad(`${path}: a new submodule`);

  // The attributes of each staged skill file, from the .gitattributes files
  // in the index. With text unset, eol and core.autocrlf change nothing.
  const skillFiles = [...index.keys()].filter((path) => names.has(path.split("/")[2]) && path.startsWith(".agents/skills/"));
  if (skillFiles.length > 0) {
    const out = zsplitAll(execFileSync("git", ["-c", "core.quotePath=false", "check-attr", "--cached", "-z", "--stdin", "text", "ident", "filter", "working-tree-encoding"], {
      cwd: opt.root,
      env,
      input: `${skillFiles.join("\0")}\0`,
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"],
    }));
    if (out.length !== skillFiles.length * 4 * 3) throw new Error("cannot parse git check-attr");
    for (let i = 0; i < out.length; i += 3) {
      const [path, attr, value] = out.slice(i, i + 3);
      const okValue = attr === "text" ? value === "unset" : value === "unspecified" || value === "unset";
      if (!okValue) bad(`${path}: the attribute ${attr} is ${value}. Skill files need text unset and no ident, filter or working-tree-encoding ('/.agents/skills/** -text' in .gitattributes).`);
    }
  }
} catch (error) {
  const detail = String(error.stderr || "").trim();
  bad(`the check failed: ${error.message}${detail && !error.message.includes(detail) ? `: ${detail}` : ""}`);
}

// With no skill of the source left, there is no lock entry to check.
if (problems.length === 0 && expectedNames > 0) {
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
  // Against the plugins/ folder of the source commit, from git archive, not
  // against the working tree of SOURCE_DIR. sourceTree refused any link in it.
  // The archive goes to tar as a file: bsdtar can close a pipe before it read
  // the padding at the end of the archive, and the write then fails (EPIPE).
  const snapshot = mkdtempSync(join(tmpdir(), "check-staged-source-"));
  try {
    const [archive, files] = [join(snapshot, "source.tar"), join(snapshot, "files")];
    mkdirSync(files);
    execFileSync("git", ["-C", opt.sourceDir, "archive", "--format=tar", `--output=${archive}`, sourceCommit, "--", "plugins"], { stdio: ["ignore", "ignore", "pipe"] });
    execFileSync("tar", ["-x", "-f", archive, "-C", files], { stdio: ["ignore", "ignore", "pipe"] });
    lockCheck("--upstream", files);
  } catch (error) {
    bad(`cannot export the source commit: ${error.message}`);
  } finally {
    rmSync(snapshot, { recursive: true, force: true });
  }
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`check-staged-update: ${problem}`);
  process.exit(1);
}
console.log(expectedNames > 0 ? "The staged tree is the expected update. The lock check passed, local and against the source." : "The staged tree is the expected update. No lock entry of the source is left, so the lock check did not run.");
