#!/usr/bin/env node
// Offline checks for the marketplace, the plugins and the upstream pins.
// Run: node scripts/check-repo.mjs
//
// - Each marketplace entry points at ./plugins/<name>, and that folder has a
//   plugin.json with the same name and a "license".
// - Each folder in plugins/ has a marketplace entry.
// - No plugin.json or marketplace entry sets "version", so users get each new commit.
// - Each skill folder has SKILL.md and a LICENSE. The SKILL.md frontmatter has
//   a "name" equal to the folder name and a "description".
// - Skill names are unique across the plugins.
// - plugins/ is a real folder, and nothing under it is a symbolic link or
//   another special file, also a plugin folder, a skills/ folder or a link
//   that points nowhere. The skills CLI hash skips links, and the skills bot
//   reads plugins/ from git objects and stops at a link.
// - Each skill in upstream/sources.json has its folder in plugins/<plugin>/skills/
//   and each patch file and transform it names. Its "check" is "report" or not set.
//   The skill, plugin and transform names are plain names ([a-z0-9-]), a
//   patch is a plain file name that ends in .patch, and the upstream path and
//   licence have no ".." part. sync-upstream.mjs refuses other values too.
// - The SKILL.md frontmatter and each agents/openai.yaml parse as the plain
//   YAML subset that skills use. Codex drops an openai.yaml it cannot parse,
//   and with it the invocation policy, without an error.
// - Invocation: the skills in templates/claude-settings.json "skillOverrides"
//   are user-invoked only. Each one has `allow_implicit_invocation: false` in
//   agents/openai.yaml, "User-invoked only" in its description and an
//   "Invocation (local change)" section. It has no
//   `disable-model-invocation`, because T3 Code's Antigravity cannot run such
//   a skill yet (pingdotgg/t3code#39355). Any other skill that Codex hides
//   must set `disable-model-invocation: true`, so that Claude hides it too,
//   and the other way round.
// - Each paragraph that starts with "Qoax rule" names its condition: "owned by
//   qoax-community".
// - A warning (no failure) for a SKILL.md over 24,000 bytes.
//
// Exit status: 0 when all checks pass, 1 on an error.

import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const rel = (path) => relative(root, path);
const isDir = (path) => existsSync(path) && statSync(path).isDirectory();
const isFile = (path) => existsSync(path) && statSync(path).isFile();
const readJson = (path) => JSON.parse(readFileSync(path, "utf-8"));

// plugins/ itself must be a real folder: each check below would follow a
// link there (readdir and stat follow it), so a link stops the checks here.
const pluginsStat = lstatSync(join(root, "plugins"), { throwIfNoEntry: false });
if (!pluginsStat?.isDirectory()) {
  console.log(`plugins: ${pluginsStat?.isSymbolicLink() ? "a symbolic link" : "not a folder"}. plugins/ must be a real folder.`);
  process.exit(1);
}

const market = readJson(join(root, ".claude-plugin", "marketplace.json"));
const entries = new Map(market.plugins.map((entry) => [entry.name, entry]));

for (const [name, entry] of entries) {
  if (entry.source !== `./plugins/${name}`) errors.push(`${name}: source must be ./plugins/${name}`);
  const manifest = join(root, "plugins", name, ".claude-plugin", "plugin.json");
  if (!isFile(manifest)) {
    errors.push(`${name}: no ${rel(manifest)}`);
    continue;
  }
  const data = readJson(manifest);
  if (data.name !== name) errors.push(`${name}: plugin.json name is ${JSON.stringify(data.name)}`);
  if (!data.license) errors.push(`${name}: plugin.json has no "license"`);
  if ("version" in data || "version" in entry) errors.push(`${name}: remove version, so that each commit reaches users`);
}

// Return the lines between the first two "---" lines, or null.
function frontmatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== "---") return null;
  const end = lines.indexOf("---", 1);
  return end === -1 ? null : lines.slice(1, end).join("\n");
}

// The text after the frontmatter.
function body(text) {
  const lines = text.split(/\r?\n/);
  const end = lines[0] === "---" ? lines.indexOf("---", 1) : -1;
  return end === -1 ? text : lines.slice(end + 1).join("\n");
}

// Parse the YAML subset that skill files use: a mapping of keys to scalars,
// block scalars (| or >, with an optional - or +), flow collections (kept as
// text), or one level of nested mapping or list. Throw on anything else, for
// example a plain scalar with ": " in it or a duplicate key, which full YAML
// parsers reject.
function parseYaml(text) {
  const scalar = (input, where) => {
    const raw = input.trim();
    const double = raw.match(/^("(?:[^"\\]|\\.)*")\s*(?:#.*)?$/);
    if (double) return JSON.parse(double[1]);
    const single = raw.match(/^'((?:[^']|'')*)'\s*(?:#.*)?$/);
    if (single) return single[1].replace(/''/g, "'");
    if (/^["']/.test(raw)) throw new Error(`${where}: bad quoted value`);
    const plain = raw.replace(/(^|\s+)#.*$/, "");
    if (plain === "") return null;
    if (/^[[{]/.test(plain)) return { flow: plain };
    if (/^[\]}&*!|>%@`,]|^[-?](\s|$)/.test(plain)) throw new Error(`${where}: quote a value that starts with ${plain[0]}`);
    if (/: |:$/.test(plain)) throw new Error(`${where}: quote a value that has ": " in it`);
    if (/^(true|True|TRUE)$/.test(plain)) return true;
    if (/^(false|False|FALSE)$/.test(plain)) return false;
    if (/^(null|Null|NULL|~)$/.test(plain)) return null;
    return plain;
  };
  const indent = (line) => line.match(/^ */)[0].length;
  const blank = (line) => /^\s*(#.*)?$/.test(line);
  const lines = text.split(/\r?\n/);
  const out = {};
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (blank(line)) continue;
    if (line.includes("\t")) throw new Error(`line ${i + 1}: tab character`);
    const top = line.match(/^([\w-]+):(?: (.*))?$/);
    if (!top) throw new Error(`line ${i + 1}: expected "key: value"`);
    const [, key, rest = ""] = top;
    if (key in out) throw new Error(`line ${i + 1}: duplicate key ${key}`);
    const header = /^["']/.test(rest.trim()) ? rest.trim() : rest.replace(/(^|\s+)#.*$/, "").trim();
    if (/^[|>][-+]?$/.test(header)) {
      const block = [];
      let first = null;
      while (i + 1 < lines.length && (/^\s*$/.test(lines[i + 1]) || indent(lines[i + 1]) >= 2)) {
        const next = lines[++i];
        if (/\S/.test(next)) {
          first ??= indent(next);
          if (indent(next) < first) throw new Error(`line ${i + 1}: a block scalar line is indented less than its first line`);
        }
        block.push(next.slice(first ?? 0));
      }
      const joined = header.startsWith("|") ? block.join("\n") : block.join(" ").replace(/\s+/g, " ");
      out[key] = joined.trim();
    } else if (header === "") {
      // A nested mapping indented by two spaces, a list, or nothing (null).
      const children = [];
      while (i + 1 < lines.length && (blank(lines[i + 1]) || indent(lines[i + 1]) >= 2 || /^- /.test(lines[i + 1]))) {
        i++;
        if (!blank(lines[i])) children.push([i, lines[i]]);
      }
      if (children.length === 0) {
        out[key] = null;
      } else if (/^\s*- /.test(children[0][1])) {
        out[key] = children.map(([n, child]) => {
          const item = child.match(/^\s*- (.*)$/);
          if (!item) throw new Error(`line ${n + 1}: expected "- value"`);
          return scalar(item[1], `line ${n + 1}`);
        });
      } else {
        const map = {};
        for (const [n, child] of children) {
          const pair = child.match(/^ {2}([\w-]+):(?: (.*))?$/);
          if (!pair) throw new Error(`line ${n + 1}: expected "  key: value" (only one level of nesting)`);
          if (pair[1] in map) throw new Error(`line ${n + 1}: duplicate key ${pair[1]}`);
          map[pair[1]] = scalar(pair[2] ?? "", `line ${n + 1}`);
        }
        out[key] = map;
      }
    } else {
      out[key] = scalar(rest, `line ${i + 1}`);
    }
  }
  return out;
}

const claudeSettings = readJson(join(root, "templates", "claude-settings.json"));
const userInvokedOnly = new Set(
  Object.entries(claudeSettings.skillOverrides ?? {})
    .filter(([, mode]) => mode === "user-invocable-only")
    .map(([name]) => name),
);
const SIZE_WARNING = 24000;
const warnings = [];

// Each path under plugins/ that is not a real folder or a regular file. lstat
// does not follow a link, so a link that points nowhere is found too.
function specialFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    const stat = lstatSync(full);
    if (stat.isDirectory()) return specialFiles(full);
    return stat.isFile() ? [] : [full];
  });
}
for (const path of specialFiles(join(root, "plugins"))) {
  errors.push(`${rel(path)}: ${lstatSync(path).isSymbolicLink() ? "a symbolic link" : "not a regular file or a folder"}. plugins/ may hold only folders and regular files.`);
}

function symlinks(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    const stat = lstatSync(full);
    if (stat.isSymbolicLink()) return [full];
    return stat.isDirectory() ? symlinks(full) : [];
  });
}

const skillOwner = new Map();
const pluginsDir = join(root, "plugins");
for (const plugin of readdirSync(pluginsDir).sort()) {
  const folder = join(pluginsDir, plugin);
  if (!isDir(folder)) continue;
  if (!entries.has(plugin)) errors.push(`plugins/${plugin}: no entry in marketplace.json`);
  const skillsDir = join(folder, "skills");
  if (!isDir(skillsDir)) {
    errors.push(`plugins/${plugin}: no skills/ folder`);
    continue;
  }
  for (const skill of readdirSync(skillsDir).sort()) {
    const dir = join(skillsDir, skill);
    if (!isDir(dir)) continue;
    if (skillOwner.has(skill)) errors.push(`${rel(dir)}: the skill name is also in plugins/${skillOwner.get(skill)}`);
    else skillOwner.set(skill, plugin);
    const md = join(dir, "SKILL.md");
    if (!isFile(md)) {
      errors.push(`${rel(dir)}: no SKILL.md`);
      continue;
    }
    if (!isFile(join(dir, "LICENSE"))) errors.push(`${rel(dir)}: no LICENSE`);
    const text = readFileSync(md, "utf-8");
    const size = Buffer.byteLength(text);
    if (size > SIZE_WARNING) warnings.push(`${rel(md)}: ${size} bytes; some harnesses cut a skill over ${SIZE_WARNING} bytes`);
    const front = frontmatter(text);
    let meta = {};
    if (front === null) {
      errors.push(`${rel(md)}: no frontmatter`);
    } else {
      try {
        meta = parseYaml(front);
        if (meta.name !== skill) errors.push(`${rel(md)}: name must be ${skill}`);
        if (typeof meta.description !== "string" || meta.description === "") errors.push(`${rel(md)}: no description`);
      } catch (error) {
        errors.push(`${rel(md)}: frontmatter ${error.message}`);
      }
    }
    const yamlPath = join(dir, "agents", "openai.yaml");
    let implicit = true;
    if (isFile(yamlPath)) {
      try {
        const data = parseYaml(readFileSync(yamlPath, "utf-8"));
        // Codex reads these keys into structs. Another shape makes it drop the file.
        for (const key of ["interface", "policy", "dependencies"]) {
          const value = data[key];
          if (value !== undefined && value !== null && (typeof value !== "object" || Array.isArray(value) || "flow" in value)) {
            errors.push(`${rel(yamlPath)}: ${key} must be a mapping`);
          }
        }
        const policy = data.policy ?? {};
        if ("allow_implicit_invocation" in policy && typeof policy.allow_implicit_invocation !== "boolean") {
          errors.push(`${rel(yamlPath)}: allow_implicit_invocation must be true or false`);
        }
        implicit = policy.allow_implicit_invocation !== false;
      } catch (error) {
        errors.push(`${rel(yamlPath)}: ${error.message}`);
      }
    }
    const flagged = meta["disable-model-invocation"] === true;
    if (flagged && implicit) {
      errors.push(`${rel(dir)}: Claude hides it, but Codex can still start it. Add policy: allow_implicit_invocation: false to agents/openai.yaml`);
    }
    if (userInvokedOnly.has(skill)) {
      if (implicit) errors.push(`${rel(dir)}: user-invoked only, so agents/openai.yaml needs policy: allow_implicit_invocation: false`);
      if (!/User-invoked only/.test(meta.description ?? "")) errors.push(`${rel(md)}: user-invoked only, so the description must say "User-invoked only"`);
      if (!/^## Invocation \(local change\)$/m.test(body(text))) errors.push(`${rel(md)}: user-invoked only, so it needs an "## Invocation (local change)" section`);
      if ("disable-model-invocation" in meta) {
        errors.push(`${rel(md)}: remove disable-model-invocation until T3 Code can run such a skill (pingdotgg/t3code#39355); templates/claude-settings.json covers Claude`);
      }
    } else if (!implicit && !flagged) {
      errors.push(`${rel(dir)}: Codex hides it, but Claude can still start it. Add it to templates/claude-settings.json or set disable-model-invocation: true`);
    }
    const paragraphs = body(text).split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim());
    for (const paragraph of paragraphs.filter((p) => /^(- )?Qoax rule\b/.test(p))) {
      if (!paragraph.includes("owned by qoax-community")) {
        errors.push(`${rel(md)}: a "Qoax rule" paragraph must say "owned by qoax-community": ${paragraph.slice(0, 60)}`);
      }
    }
    const links = symlinks(dir);
    if (links.length > 0) errors.push(`${rel(dir)}: symbolic links are not allowed: ${relative(dir, links[0])}`);
  }
}

const sources = readJson(join(root, "upstream", "sources.json"));
const PLAIN = /^[a-z0-9][a-z0-9-]*$/;
const safePath = (value) => typeof value === "string" && value !== "" && !value.split("/").some((part) => part === ".." || part === ".") && !/[\\\0]/.test(value);
for (const [name, src] of Object.entries(sources)) {
  const bad = [];
  if (!PLAIN.test(name)) bad.push("the name");
  if (!PLAIN.test(String(src.plugin))) bad.push("plugin");
  if ("transform" in src && !PLAIN.test(String(src.transform))) bad.push("transform");
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(src.repo))) bad.push("repo");
  if (!safePath(src.path) || String(src.path).startsWith("/")) bad.push("path");
  if (!safePath(String(src.licence).replace(/^\//, ""))) bad.push("licence");
  if (!Array.isArray(src.files) || !src.files.every((f) => safePath(f) && !f.startsWith("/"))) bad.push("files");
  if (!Array.isArray(src.patches ?? []) || !(src.patches ?? []).every((f) => /^[A-Za-z0-9][A-Za-z0-9._-]*\.patch$/.test(String(f)))) bad.push("patches");
  if (bad.length) {
    errors.push(`upstream/sources.json: ${JSON.stringify(name)} has a bad value in: ${bad.join(", ")}`);
    continue;
  }
  const dir = join(pluginsDir, String(src.plugin), "skills", name);
  if (!isDir(dir)) errors.push(`upstream/sources.json: ${name} has no folder ${rel(dir)}`);
  if (src.transform) {
    const file = join(root, "upstream", "transforms", `${src.transform}.mjs`);
    if (!isFile(file) || lstatSync(file).isSymbolicLink()) errors.push(`upstream/sources.json: ${name} names a missing transform ${rel(file)}`);
  }
  for (const patch of src.patches ?? []) {
    const file = join(root, "upstream", "patches", name, patch);
    if (!isFile(file)) errors.push(`upstream/sources.json: ${name} lists a missing patch ${rel(file)}`);
  }
  // "Release after a bump" prints a shell command with this value.
  if ("release" in src && !/^v\d+\.\d+\.\d+$/.test(String(src.release))) {
    errors.push(`upstream/sources.json: ${name} has "release": ${JSON.stringify(src.release)}. It must be vX.Y.Z.`);
  }
  if ("check" in src && src.check !== "report") {
    errors.push(`upstream/sources.json: ${name} has "check": ${JSON.stringify(src.check)}. Use "report" or remove it.`);
  }
}

for (const name of userInvokedOnly) {
  if (!skillOwner.has(name)) errors.push(`templates/claude-settings.json: no skill named ${name}`);
}

for (const warning of warnings) console.log(`warning: ${warning}`);
if (errors.length > 0) {
  console.log(errors.join("\n"));
  process.exit(1);
}
console.log(`ok: ${entries.size} plugins, ${skillOwner.size} skills`);
