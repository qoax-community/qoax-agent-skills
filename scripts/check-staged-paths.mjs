#!/usr/bin/env node
// Check that the staged tree changes only the allowed paths, with plain files.
// The modern-web-guidance bump uses it before the bot commits. The checks:
// - git diff --cached --no-renames --name-status -z against BASE, so a
//   rename shows its source path too. Each path must be an --allow-file or
//   be in an --allow-dir.
// - each added or changed path is a regular file, mode 100644 or 100755. A
//   symbolic link, a submodule or a mode change on a file that stays fails.
// - no path in an --allow-dir is a .gitattributes, .gitignore or .gitmodules
//   file: such a file changes how git reads the other files.
// - the working tree equals the index, with no untracked or ignored file.
// The script fails when git fails. Each problem is one line of the log: a
// file name comes from upstream (lib/log-text.mjs).
//
// Usage: node check-staged-paths.mjs --root DIR --base SHA
//          [--allow-file PATH]... [--allow-dir DIR/]...
// Exit status: 0 when the staged tree passes, 1 when not or on an error, 2 on
// bad usage.

import { execFileSync } from "node:child_process";
import { logValue } from "./lib/log-text.mjs";

const opt = { root: null, base: null, files: new Set(), dirs: [] };
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const value = args[i + 1];
  if (args[i] === "--root") opt.root = value;
  else if (args[i] === "--base") opt.base = value;
  else if (args[i] === "--allow-file") opt.files.add(value);
  else if (args[i] === "--allow-dir" && value?.endsWith("/")) opt.dirs.push(value);
  else {
    console.error(`check-staged-paths: unknown argument: ${args[i]}`);
    process.exit(2);
  }
  i++;
}
if (!opt.root || !/^[0-9a-f]{40}$/.test(opt.base ?? "")) {
  console.error("check-staged-paths: give --root DIR and --base SHA");
  process.exit(2);
}

const problems = [];
const git = (...gitArgs) =>
  execFileSync("git", ["-c", "core.fsmonitor=false", "-c", "core.quotePath=false", ...gitArgs], {
    cwd: opt.root,
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
const zsplit = (buf) => buf.toString("utf-8").split("\0").filter((part) => part !== "");
try {
  if (git("rev-parse", "HEAD").toString().trim() !== opt.base) throw new Error("HEAD is not the base commit");
  for (const entry of zsplit(git("status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignored=matching", "--no-renames"))) {
    if (entry[0] === "?" || entry[0] === "!" || entry[1] !== " ") problems.push(`${entry.slice(3)}: the working tree differs from the index`);
  }
  const index = new Map();
  for (const line of zsplit(git("ls-files", "-s", "-z"))) {
    const tab = line.indexOf("\t");
    const [mode, , stage] = line.slice(0, tab).split(" ");
    if (stage !== "0") throw new Error(`the index has a conflict in ${line.slice(tab + 1)}`);
    index.set(line.slice(tab + 1), mode);
  }
  const base = new Map();
  for (const line of zsplit(git("ls-tree", "-r", "-z", opt.base))) {
    const tab = line.indexOf("\t");
    base.set(line.slice(tab + 1), line.slice(0, tab).split(" ")[0]);
  }
  const diff = zsplit(git("diff", "--cached", "--no-renames", "--name-status", "-z", opt.base));
  if (diff.length % 2 !== 0) throw new Error("cannot parse git diff --name-status");
  for (let i = 0; i < diff.length; i += 2) {
    const [status, path] = [diff[i], diff[i + 1]];
    const allowed = opt.files.has(path) || opt.dirs.some((dir) => path.startsWith(dir));
    if (!allowed) problems.push(`${path}: may not change (status ${status})`);
    else if (!opt.files.has(path) && /(^|\/)\.git(attributes|ignore|modules)$/.test(path)) problems.push(`${path}: may not change, it is a git control file`);
    else if (!["A", "M", "D"].includes(status)) problems.push(`${path}: unexpected status ${status}`);
    else if (status !== "D") {
      const mode = index.get(path);
      if (mode !== "100644" && mode !== "100755") problems.push(`${path}: mode ${mode} is not a regular file`);
      else if (status === "M" && base.get(path) !== mode) problems.push(`${path}: the mode changed from ${base.get(path)} to ${mode}`);
    }
  }
} catch (error) {
  problems.push(`the check failed: ${error.message}`);
}
if (problems.length > 0) {
  for (const problem of problems) console.error(`check-staged-paths: ${logValue(problem)}`);
  process.exit(1);
}
console.log("The staged tree changes only the allowed paths.");
