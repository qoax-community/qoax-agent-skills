// Shared code of the skills bot: read skill folders strictly, hash them as the
// skills CLI does, and compute the lock entries that an update must write.
// apply-update.mjs and check-staged-update.mjs import it. Neither trusts the
// build artifact for these values: they read the source checkout.

import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";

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
// localeCompare on the relative path, as path then content.
export function folderHash(files) {
  const hash = createHash("sha256");
  for (const path of [...files.keys()].sort((a, b) => a.localeCompare(b))) {
    hash.update(path);
    hash.update(readFileSync(files.get(path).abs));
  }
  return hash.digest("hex");
}

// The skillPath of a skill in the source checkout: exactly one
// plugins/<plugin>/skills/<name>/SKILL.md. null when the source no longer has
// the skill.
export function findSkill(sourceDir, name) {
  if (!NAME_RE.test(name)) throw new Error(`bad skill name: ${name}`);
  const found = [];
  for (const plugin of readdirSync(join(sourceDir, "plugins")).sort()) {
    const path = `plugins/${plugin}/skills/${name}/SKILL.md`;
    try {
      if (lstatSync(join(sourceDir, path)).isFile()) found.push(path);
    } catch {
      // Not in this plugin.
    }
  }
  if (found.length > 1) throw new Error(`${name} is in more than one plugin`);
  return found[0] ?? null;
}

// The skill of the source for each name: its skillPath, its files and hash.
// null when the source no longer has the skill.
export function sourceSkill(sourceDir, name) {
  const skillPath = findSkill(sourceDir, name);
  if (!skillPath) return null;
  const files = listFolder(join(sourceDir, dirname(skillPath)));
  return { skillPath, files, hash: folderHash(files) };
}

// The lock that an update must write. Only the entries of the source change,
// and only skillPath and computedHash. An entry of a skill that the source no
// longer has goes, with its folder and link (the names in `gone`). The text is
// the base text when nothing changed. Else it is the lock as the skills CLI
// writes it, JSON.stringify with 2 spaces: a field of an entry keeps its
// value, but other formatting of the base text does not stay.
export function expectedLock(baseText, source, sourceDir) {
  const lock = JSON.parse(baseText);
  if (!lock || typeof lock !== "object" || !lock.skills || typeof lock.skills !== "object") {
    throw new Error("skills-lock.json has no skills");
  }
  const names = [];
  const gone = [];
  const changes = [];
  const skills = new Map();
  for (const [name, entry] of Object.entries(lock.skills)) {
    if (!entry || entry.source !== source) continue;
    if (!NAME_RE.test(name)) throw new Error(`bad skill name in skills-lock.json: ${name}`);
    if (entry.sourceType !== "github") throw new Error(`the lock entry ${name} has the source type ${entry.sourceType}`);
    if (entry.ref) throw new Error(`the lock entry ${name} has a ref. The bot updates only entries without one.`);
    const skill = sourceSkill(sourceDir, name);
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
