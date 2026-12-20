#!/usr/bin/env node
// Apply the skills of the source to a clone of a consumer. This is the half
// of the skills bot that runs with the App key, so it runs no third-party
// code. The build job (build-skills.sh) ran the skills CLI on the public
// source and gives its result as data:
//   BUILD/build.json   {source, commit, lock: {name: lock entry}}
//   BUILD/skills/NAME/ the skill folders that the CLI installed
// For each lock entry of the consumer whose source is SOURCE, the script:
// - finds the skill in the git objects of the HEAD commit of SOURCE_DIR (the
//   trusted snapshot; lib/skills.mjs sourceTree), not in its working tree,
// - requires that the folder of the build has the same files, byte for byte,
//   and that the CLI computed the same hash as this script,
// - replaces .agents/skills/NAME with that folder, with the file modes of the
//   source, and makes .claude/skills/NAME the link ../../.agents/skills/NAME,
// - writes skillPath and computedHash into the lock entry. Other entries and
//   other fields keep their values. The lock is written as the skills CLI
//   writes it (lib/skills.mjs).
// For a lock entry whose skill the source no longer has, the script removes
// .agents/skills/NAME, the link .claude/skills/NAME and the entry.
// skills-lock.json must be a regular file: the script reads and writes it
// with O_NOFOLLOW, so that no write follows a link out of the clone.
// With --tag and --commit, it also moves the pin of the source action with
// bump-action-pin.mjs. It does not stage or commit.
//
// Usage: node apply-update.mjs --root DIR --source OWNER/REPO --source-dir DIR
//          --build DIR [--tag vX.Y.Z --commit SHA]
// Output: one JSON line {names, gone, changes: [{name, from, to}], pin:
// {from, to, commit, files} or null}.
// Exit status: 0 when done, 1 on an error, 2 on bad usage.

import { execFileSync } from "node:child_process";
import { chmodSync, closeSync, constants, lstatSync, mkdirSync, openSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NAME_RE, SOURCE_RE, expectedLock, listFolder, readBuild, sourceTree } from "./lib/skills.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const opt = {};
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const key = { "--root": "root", "--source": "source", "--source-dir": "sourceDir", "--build": "build", "--tag": "tag", "--commit": "commit" }[args[i]];
  if (!key || i + 1 >= args.length) {
    console.error(`apply-update: unknown argument: ${args[i]}`);
    process.exit(2);
  }
  opt[key] = args[++i];
}
if (!opt.root || !opt.sourceDir || !opt.build || !SOURCE_RE.test(opt.source ?? "") || Boolean(opt.tag) !== Boolean(opt.commit)) {
  console.error("apply-update: give --root, --source OWNER/REPO, --source-dir and --build, and --tag with --commit or neither");
  process.exit(2);
}

function die(message) {
  console.error(`apply-update: ${message}`);
  process.exit(1);
}

// A folder on the way must be a real folder or absent, so that no write
// follows a link out of the clone.
function realDirOrAbsent(path) {
  try {
    if (!lstatSync(path).isDirectory()) die(`${path} is not a folder`);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

try {
  // build.json and the skill folders are data of a job that ran third-party
  // code: read without following links (lib/skills.mjs).
  const { dir: buildDir, build } = readBuild(opt.build);
  if (build.source !== opt.source) die(`the build is of ${build.source}, not of ${opt.source}`);
  // The trusted snapshot: the git objects of the source at its HEAD commit.
  const tree = sourceTree(opt.sourceDir);
  if (build.commit !== tree.commit) die(`the build is of commit ${build.commit}, but the source checkout is at ${tree.commit}`);

  const lockPath = join(opt.root, "skills-lock.json");
  if (!lstatSync(lockPath).isFile()) die("skills-lock.json is not a regular file");
  const noFollow = (flags) => openSync(lockPath, flags | constants.O_NOFOLLOW);
  let fd = noFollow(constants.O_RDONLY);
  const base = readFileSync(fd, "utf-8");
  closeSync(fd);
  const want = expectedLock(base, opt.source, tree);
  for (const dir of [".agents", ".agents/skills", ".claude", ".claude/skills"]) realDirOrAbsent(join(opt.root, dir));

  for (const name of want.names) {
    const skill = want.skills.get(name);
    const entry = build.lock?.[name];
    if (!entry || entry.source !== opt.source || entry.sourceType !== "github") die(`the build has no lock entry for ${name}`);
    if (entry.skillPath !== skill.skillPath) die(`the build has ${name} at ${entry.skillPath}, the source at ${skill.skillPath}`);
    const built = listFolder(join(buildDir, "skills", name));
    const paths = [...skill.files.keys()];
    if (built.size !== paths.length || paths.some((path) => !built.has(path))) {
      die(`the build of ${name} has other files than the source`);
    }
    for (const path of paths) {
      if (!readFileSync(built.get(path).abs).equals(skill.files.get(path).data)) {
        die(`the build of ${name} differs from the source in ${path}`);
      }
    }
    if (entry.computedHash !== skill.hash) die(`the skills CLI and this script compute different hashes for ${name}`);
    if (!NAME_RE.test(name)) die(`bad skill name: ${name}`);
    const target = join(opt.root, ".agents", "skills", name);
    rmSync(target, { recursive: true, force: true });
    for (const path of paths) {
      const file = join(target, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, readFileSync(built.get(path).abs));
      chmodSync(file, skill.files.get(path).exec ? 0o755 : 0o644);
    }
    const link = join(opt.root, ".claude", "skills", name);
    mkdirSync(dirname(link), { recursive: true });
    rmSync(link, { recursive: true, force: true });
    symlinkSync(`../../.agents/skills/${name}`, link);
  }
  for (const name of want.gone) {
    if (!NAME_RE.test(name)) die(`bad skill name: ${name}`);
    rmSync(join(opt.root, ".agents", "skills", name), { recursive: true, force: true });
    rmSync(join(opt.root, ".claude", "skills", name), { recursive: true, force: true });
  }
  fd = noFollow(constants.O_WRONLY | constants.O_TRUNC);
  writeFileSync(fd, want.text);
  closeSync(fd);

  let pin = null;
  if (opt.tag) {
    const out = execFileSync(
      process.execPath,
      [join(here, "bump-action-pin.mjs"), "--root", opt.root, "--source", opt.source, "--tag", opt.tag, "--commit", opt.commit],
      { encoding: "utf-8", stdio: ["ignore", "pipe", "inherit"] },
    );
    const value = (key) => out.split("\n").filter((line) => line.startsWith(`${key}=`)).map((line) => line.slice(key.length + 1));
    if (value("to").length) pin = { from: value("from")[0], to: value("to")[0], commit: value("commit")[0], files: value("file") };
  }
  console.log(JSON.stringify({ names: want.names, gone: want.gone, changes: want.changes, pin }));
} catch (error) {
  die(error.message);
}
