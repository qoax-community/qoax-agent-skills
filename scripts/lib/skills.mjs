// Shared code of the skills bot: read skill folders strictly, hash them as the
// skills CLI does, and compute the lock entries that an update must write.
// apply-update.mjs and check-staged-update.mjs import it. Neither trusts the
// build artifact for these values: they read the source from its git objects
// at one commit (sourceTree), never from the working tree, so that a
// symbolic link in the source checkout cannot point them at other files.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";

export const NAME_RE = /^[a-z0-9][a-z0-9._-]*$/;
export const SOURCE_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

// Read DIR/build.json of the build job as data. The script resolves DIR
// once, then opens build.json with O_NOFOLLOW and needs a regular file, and
// needs DIR/skills to be a real folder, so that no read follows a link that
// the artifact holds. It parses the file with JSON.parse (never require()),
// and checks the fields that the bot reads. Returns {dir, build}, where dir is
// the resolved folder to read the skills from.
export function readBuild(buildDir) {
  const dir = realpathSync(buildDir);
  const fd = openSync(join(dir, "build.json"), constants.O_RDONLY | constants.O_NOFOLLOW);
  let build;
  try {
    if (!fstatSync(fd).isFile()) throw new Error("build.json is not a regular file");
    build = JSON.parse(readFileSync(fd, "utf-8"));
  } finally {
    closeSync(fd);
  }
  if (!build || typeof build !== "object" || Array.isArray(build)) throw new Error("build.json is not an object");
  if (!SOURCE_RE.test(build.source ?? "") || !/^[0-9a-f]{40}$/.test(build.commit ?? "")) throw new Error("build.json has no valid source and commit");
  if (!build.lock || typeof build.lock !== "object" || Array.isArray(build.lock)) throw new Error("build.json has no lock entries");
  if (!lstatSync(join(dir, "skills")).isDirectory()) throw new Error("the skills of the build are not a folder");
  return { dir, build };
}

// Map of relative path -> { abs, exec } for each file in a skill folder.
// Only folders and regular files may be in it. A symbolic link, a socket or
// any other type throws, and so do .git and node_modules, which the hash of
// the skills CLI skips.
export function listFolder(dir) {
  const top = lstatSync(dir);
  if (!top.isDirectory()) throw new Error(`${dir} is not a folder`);
  const out = new Map();
  const walk = (abs, rel) => {
    for (const name of readdirSync(abs).sort()) {
      const full = join(abs, name);
      const path = rel ? `${rel}/${name}` : name;
      const stat = lstatSync(full);
      if (stat.isDirectory()) {
        if (name === ".git" || name === "node_modules") throw new Error(`${path} is a folder that the hash skips`);
        walk(full, path);
      } else if (stat.isFile()) {
        out.set(path, { abs: full, exec: (stat.mode & 0o111) !== 0 });
      } else {
        throw new Error(`${path} is not a regular file or a folder`);
      }
    }
  };
  walk(dir, "");
  return out;
}

// computeSkillFolderHash of skills@1.7.3: SHA-256 over each file, sorted with
// localeCompare on the relative path, as path then content. A file of
// listFolder has its path in abs, a file of sourceSkill its bytes in data.
export const fileBytes = (file) => file.data ?? readFileSync(file.abs);
export function folderHash(files) {
  const hash = createHash("sha256");
  for (const path of [...files.keys()].sort((a, b) => a.localeCompare(b))) {
    hash.update(path);
    hash.update(fileBytes(files.get(path)));
  }
  return hash.digest("hex");
}

const git = (dir, args, input) =>
  execFileSync("git", ["-c", "core.quotePath=false", "-C", dir, ...args], {
    input,
    maxBuffer: 256 * 1024 * 1024,
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_OPTIONAL_LOCKS: "0" },
  });

// The plugins/ tree of the source at the HEAD commit of SOURCE_DIR, from the
// git objects: {dir, commit, entries: Map path -> {mode, type, oid}}.
// ls-tree goes only through folders of the tree, so a symbolic link is one
// entry, and nothing behind it is read. A symbolic link, a submodule or any
// other mode under plugins/ stops the bot, as check-repo.mjs stops it in CI.
export function sourceTree(sourceDir) {
  const commit = git(sourceDir, ["rev-parse", "--verify", "HEAD^{commit}"]).toString("utf-8").trim();
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error("cannot read the commit of the source checkout");
  const entries = new Map();
  for (const line of git(sourceDir, ["ls-tree", "-r", "-t", "-z", "--full-tree", commit, "--", "plugins"]).toString("utf-8").split("\0")) {
    if (line === "") continue;
    const tab = line.indexOf("\t");
    const [mode, type, oid] = line.slice(0, tab).split(" ");
    const path = line.slice(tab + 1);
    if (mode === "120000" || mode === "160000") throw new Error(`${path} is a symbolic link or a submodule in the source commit`);
    if (!(mode === "040000" && type === "tree") && !((mode === "100644" || mode === "100755") && type === "blob")) {
      throw new Error(`${path} has the mode ${mode} in the source commit`);
    }
    entries.set(path, { mode, type, oid });
  }
  return { dir: sourceDir, commit, entries };
}

// The bytes of each blob, with one git cat-file --batch.
function readBlobs(dir, oids) {
  const out = new Map();
  if (oids.length === 0) return out;
  const buf = git(dir, ["cat-file", "--batch"], `${oids.join("\n")}\n`);
  let at = 0;
  for (const oid of oids) {
    const nl = buf.indexOf(0x0a, at);
    const [got, type, size] = buf.subarray(at, nl).toString("utf-8").split(" ");
    if (nl < 0 || got !== oid || type !== "blob" || !/^\d+$/.test(size ?? "")) throw new Error(`cannot read the blob ${oid} of the source`);
    out.set(oid, buf.subarray(nl + 1, nl + 1 + Number(size)));
    at = nl + 1 + Number(size) + 1;
  }
  return out;
}

// The skillPath of a skill in the source tree: exactly one
// plugins/<plugin>/skills/<name>/SKILL.md, a regular file. null when the
// source no longer has the skill.
export function findSkill(tree, name) {
  if (!NAME_RE.test(name)) throw new Error(`bad skill name: ${name}`);
  const found = [];
  for (const [path, e] of tree.entries) {
    const match = /^plugins\/[^/]+\/skills\/([^/]+)\/SKILL\.md$/.exec(path);
    if (match && match[1] === name && e.type === "blob") found.push(path);
  }
  if (found.length > 1) throw new Error(`${name} is in more than one plugin`);
  return found[0] ?? null;
}

// The skill of the source for each name: its skillPath, its files (Map
// relative path -> {exec, data}) and hash, all from the git objects of the
// commit. null when the source no longer has the skill.
export function sourceSkill(tree, name) {
  const skillPath = findSkill(tree, name);
  if (!skillPath) return null;
  const prefix = skillPath.slice(0, -"SKILL.md".length);
  const blobs = [...tree.entries].filter(([path, e]) => path.startsWith(prefix) && e.type === "blob");
  for (const [path] of blobs) {
    if (path.slice(prefix.length).split("/").some((part) => part === ".git" || part === "node_modules")) {
      throw new Error(`${path} is in a folder that the hash skips`);
    }
  }
  const data = readBlobs(tree.dir, [...new Set(blobs.map(([, e]) => e.oid))]);
  const files = new Map(blobs.map(([path, e]) => [path.slice(prefix.length), { exec: e.mode === "100755", data: data.get(e.oid) }]));
  return { skillPath, files, hash: folderHash(files) };
}

export const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// The attributes of files of ROOT with which git can change their bytes in a
// fresh clone: [{path, attr, value}]. A skill file needs the attribute text
// unset (then eol and core.autocrlf change nothing) and no ident, filter or
// working-tree-encoding. FLAGS go to git check-attr: --cached reads the
// .gitattributes files of the index, else those of the working tree.
export function attributeProblems(root, paths, ...flags) {
  if (paths.length === 0) return [];
  const attrs = ["text", "ident", "filter", "working-tree-encoding"];
  // Keeps empty fields; drops only the part after the last NUL.
  const out = git(root, ["check-attr", ...flags, "-z", "--stdin", ...attrs], `${paths.join("\0")}\0`).toString("utf-8").split("\0").slice(0, -1);
  if (out.length !== paths.length * attrs.length * 3) throw new Error("cannot parse git check-attr");
  const problems = [];
  for (let i = 0; i < out.length; i += 3) {
    const [path, attr, value] = out.slice(i, i + 3);
    if (value !== "unset" && (attr === "text" || value !== "unspecified")) problems.push({ path, attr, value });
  }
  return problems;
}

// The skills-lock.json of a consumer from its text, or null when it is not a
// skills lock: no JSON, or no object "skills".
export function parseLock(text) {
  let lock;
  try {
    lock = JSON.parse(text);
  } catch {
    return null;
  }
  return isObject(lock) && isObject(lock.skills) ? lock : null;
}

// Why the bot cannot update the entries of SOURCE in a lock, or null. An
// entry that is not an object (null, for example) names no source, so it is a
// problem of the whole lock. A person fixes the lock. The text of the consumer does not go into the
// reason, except a name that is a skill name.
export function lockProblem(lock, source) {
  for (const [name, entry] of Object.entries(lock.skills)) {
    if (!isObject(entry)) return "a lock entry is not an object";
    if (entry.source !== source) continue;
    if (!NAME_RE.test(name)) return "a lock entry of the source has a name that is not a skill name";
    if (entry.sourceType !== "github") return `the lock entry ${name} does not have the sourceType "github"`;
    if ((entry.ref ?? null) !== null) return `the lock entry ${name} has a ref. Remove the ref, or update that skill by hand`;
  }
  return null;
}

// The lock that an update must write. Only the entries of the source change,
// and only skillPath and computedHash. An entry of a skill that the source no
// longer has goes, with its folder (the names in `gone`). Its link in
// .claude/skills stays: the bot changes no file there, and the pull request
// asks a person to delete the link. The text is the base text when nothing
// changed. Else it is the lock as the skills CLI writes it, JSON.stringify
// with 2 spaces: a field of an entry keeps its value, but other formatting of
// the base text does not stay.
export function expectedLock(baseText, source, tree) {
  const lock = parseLock(baseText);
  if (!lock) throw new Error("skills-lock.json is not a skills lock");
  const problem = lockProblem(lock, source);
  if (problem) throw new Error(problem);
  const names = [];
  const gone = [];
  const changes = [];
  const skills = new Map();
  for (const [name, entry] of Object.entries(lock.skills)) {
    if (entry.source !== source) continue;
    const skill = sourceSkill(tree, name);
    if (!skill) {
      gone.push(name);
      changes.push({ name, from: String(entry.computedHash ?? "none"), to: "removed" });
      delete lock.skills[name];
      continue;
    }
    skills.set(name, skill);
    names.push(name);
    if (entry.computedHash !== skill.hash || entry.skillPath !== skill.skillPath) {
      changes.push({ name, from: String(entry.computedHash ?? "none"), to: skill.hash });
      lock.skills[name] = { ...entry, skillPath: skill.skillPath, computedHash: skill.hash };
    }
  }
  if (names.length === 0 && gone.length === 0) throw new Error(`no entry in skills-lock.json has the source ${source}`);
  const text = changes.length ? `${JSON.stringify(lock, null, 2)}\n` : baseText;
  return { text, names, gone, changes, skills };
}
