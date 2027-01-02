#!/usr/bin/env node
// Copy third-party skills from their upstream repositories.
//
// upstream/sources.json pins each third-party skill to one upstream commit.
// It also records the git tree id of the skill folder at that commit, so a
// check can see an upstream change without a full clone.
//
//   node scripts/sync-upstream.mjs check            Report skills whose upstream folder changed.
//   node scripts/sync-upstream.mjs pull NAME [SHA]  Copy NAME at SHA (default: upstream HEAD),
//                                                   apply the local patches, update sources.json.
//   node scripts/sync-upstream.mjs stage DIR NAME... Build each NAME in DIR as DIR/sources.json
//                                                   says, and update that file. Changes nothing
//                                                   else. bump-mwg.mjs uses it.
//   node scripts/sync-upstream.mjs verify           Build each skill again at its pinned commit
//                                                   and compare the result with plugins/.
//
// pull writes only plugins/PLUGIN/skills/NAME and upstream/sources.json of
// the root. Before a write, each folder on the way must be a real folder and
// sources.json a regular file (lib/safe-paths.mjs): no write follows a
// symbolic link out of the root.
//
// pull, stage and verify use the same build step: fetch the upstream commit,
// copy the listed files and the licence into a scratch folder, then apply the
// patches.
// A source with "transform": NAME then runs upstream/transforms/NAME.mjs on
// the folder. A transform finds its anchors in the text and fails when one is
// missing, so it survives upstream edits that break a diff patch.
// stage --transformed FILE DIR NAME... runs no transform. It takes the files
// that the transform made in an earlier build from FILE, as data
// (lib/transformed.mjs). The job of the bot with the App key uses it, because
// a transform can need a third-party parser.
//
// The build reads the upstream files from the git objects, not from the
// checkout. The skill folder and each folder above it must be folders in the
// upstream tree, and each listed file and the licence must be a regular file
// (mode 100644 or 100755). A symbolic link or a submodule, also as a folder
// on the way, stops the build, so that no file outside the fetched commit is
// read.
//
// With --root DIR first, the script reads and writes upstream/sources.json,
// upstream/patches and plugins/ of DIR, and takes the transforms from its own
// repository. The modern-web-guidance bump of the bot runs a pinned copy of
// the scripts on a clone of main this way. sources.json of DIR is data, so
// the script checks each value before it uses one: the skill, plugin and
// transform names are plain names ([a-z0-9-]), a patch is a plain file name
// that ends in .patch, and no path has a ".." part or a control character. So
// an upstream file with a line break in its name stops a bump in its build
// job, which has no key. The script imports only the transform of a source
// that it builds, and only a regular file in upstream/transforms of its own
// repository. A patch may not make a link, a
// submodule or another mode than 100644 or 100755, and after the patches and
// the transform the folder may hold only folders and regular files.
//
// The lines that the script prints go into the log of a workflow step. A
// file name, a value of sources.json and the error text of git come from
// outside, so each goes through lib/log-text.mjs: no such text starts a new
// line with "::" or has "##[", which the GitHub runner reads as a command.
//
// bump-mwg.mjs moves the sources with the transform "modern-web-guidance",
// after the gates on the npm package. pull runs no gate, so for these sources
// it takes only the pinned commit: a change of the transform needs a new
// build of that commit. check names bump-mwg.mjs for them, not pull.
//
// Upstream can add a licence to a skill folder while "licence" in
// sources.json names another file. When the two are not the same, the build
// stops. A person must read the new licence first. Each name that starts with
// LICENSE, LICENCE, UNLICENSE or COPYING counts, in each letter case.
//
// Exit status of check: 0 when nothing changed, 3 when an upstream changed, 1 on error.
// check only reports a change of a source with "check": "report". That change
// does not give exit status 3. Use it for an upstream that releases more often
// than we bump its pin.
// Exit status of verify: 0 when each skill is the same as its build, 1 on a difference or error.
// Upstream content is data. This script copies files and never runs them.

import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { logMessage, logValue } from "./lib/log-text.mjs";
import { checkDestination } from "./lib/safe-paths.mjs";
import { readTransformed } from "./lib/transformed.mjs";

const codeRoot = realpathSync(join(dirname(fileURLToPath(import.meta.url)), ".."));
const argv = process.argv.slice(2);
// Resolved, so that git apply in a scratch folder finds the patches.
const repoRoot = resolve(argv[0] === "--root" && argv[1] ? argv.splice(0, 2)[1] : codeRoot);
const sourcesPath = join(repoRoot, "upstream", "sources.json");
// sources.json and each plugin folder that pull writes must be in the clone:
// a regular file and real folders, with no symbolic link on the way. The
// error of JSON.parse can have a part of the file.
let sources;
try {
  checkDestination(repoRoot, "upstream/sources.json", "file");
  sources = JSON.parse(readFileSync(sourcesPath, "utf-8"));
} catch (error) {
  console.error(logMessage(`sync-upstream: ${error.message}`));
  process.exit(1);
}
const base = process.env.UPSTREAM_GIT_BASE ?? "https://github.com/";

// The values of a source that name files or code. A bad value throws.
const PLAIN = /^[a-z0-9][a-z0-9-]*$/;
const safePath = (value) =>
  typeof value === "string" && value !== "" && !value.startsWith("/") && !value.split("/").some((part) => part === ".." || part === ".") && !/[\\\0-\x1f\x7f-\x9f\u2028\u2029]/.test(value);
function checkSource(name, src) {
  const bad = [];
  if (!PLAIN.test(name)) bad.push("the name");
  if (!PLAIN.test(String(src?.plugin))) bad.push("plugin");
  if (src && "transform" in src && !PLAIN.test(String(src.transform))) bad.push("transform");
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(src?.repo))) bad.push("repo");
  if (!safePath(src?.path)) bad.push("path");
  if (!safePath(String(src?.licence).replace(/^\//, ""))) bad.push("licence");
  if (!Array.isArray(src?.files) || !src.files.every(safePath)) bad.push("files");
  if (!Array.isArray(src?.patches ?? []) || !(src.patches ?? []).every((f) => /^[A-Za-z0-9][A-Za-z0-9._-]*\.patch$/.test(String(f)))) bad.push("patches");
  if (bad.length) throw new Error(`upstream/sources.json: ${JSON.stringify(name)} has a bad value in: ${bad.join(", ")}`);
}

// The transform NAME of this repository of the script: a regular file in
// upstream/transforms, imported only when a build needs it. A Map, so that a
// name such as "constructor" finds no inherited value; a name with no file
// NAME.mjs in that folder is refused.
const transforms = new Map();
async function transformOf(name) {
  if (!PLAIN.test(name)) throw new Error(`bad transform name ${JSON.stringify(name)}`);
  if (!transforms.has(name)) {
    const dir = join(codeRoot, "upstream", "transforms");
    if (!readdirSync(dir).includes(`${name}.mjs`)) throw new Error(`unknown transform ${JSON.stringify(name)}: no upstream/transforms/${name}.mjs`);
    const file = join(dir, `${name}.mjs`);
    if (!lstatSync(file).isFile()) throw new Error(`upstream/transforms/${name}.mjs is not a regular file`);
    const transform = (await import(pathToFileURL(file).href)).default;
    if (typeof transform !== "function") throw new Error(`upstream/transforms/${name}.mjs has no default function`);
    transforms.set(name, transform);
  }
  return transforms.get(name);
}

const git = (cwd, ...args) =>
  execFileSync("git", args, { cwd, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] }).trim();

// Fetch one commit without blobs, then check out only the paths we need.
// The checkout keeps the line endings that git stores, as on Linux, also on a
// computer with core.autocrlf=true.
function fetchAt(src, ref, paths) {
  const dir = mkdtempSync(join(tmpdir(), "qoax-upstream-"));
  try {
    git(dir, "init", "-q");
    git(dir, "config", "core.autocrlf", "false");
    git(dir, "config", "core.eol", "lf");
    git(dir, "remote", "add", "origin", `${base}${src.repo}.git`);
    git(dir, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", ref);
    git(dir, "sparse-checkout", "set", "--no-cone", ...paths);
    git(dir, "checkout", "-q", "FETCH_HEAD");
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
  return dir;
}

// Each regular file under dir. lstat: a link or another file type throws,
// so that no copy or compare follows a link.
function listFiles(dir, prefix = "") {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    const stat = lstatSync(full);
    if (stat.isDirectory()) return listFiles(full, rel);
    if (!stat.isFile()) throw new Error(`${rel} is a symbolic link or not a regular file`);
    return [rel];
  });
}

// Copy one file and keep its mode, so an executable script stays executable.
function copyFile(from, to) {
  if (!lstatSync(from).isFile()) throw new Error(`${from} is not a regular file`);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  chmodSync(to, isExecutable(from) ? 0o755 : 0o644);
}

const isExecutable = (path) => (lstatSync(path).mode & 0o111) !== 0;

// A patch may change only regular files: no link (120000), no submodule
// (160000) and no other mode.
function checkPatch(file) {
  const text = readFileSync(file, "utf-8");
  for (const line of text.split(/\r?\n/)) {
    // git apply takes trailing blanks after the mode, so the check does too.
    const mode = /^(?:new file mode|deleted file mode|new mode|old mode)[ \t]+(\d+)\s*$/.exec(line)?.[1] ?? /^index [0-9a-f]+\.\.[0-9a-f]+[ \t]+(\d+)\s*$/.exec(line)?.[1];
    if (mode && mode !== "100644" && mode !== "100755") throw new Error(`${file}: the patch has the mode ${mode}; only regular files may change`);
  }
}

// The sources that only bump-mwg.mjs moves, and where a person reads how.
const gated = (src) => src.transform === "modern-web-guidance";
const BUMP = 'node scripts/bump-mwg.mjs (README, "Update modern-web-guidance")';

const licencePathOf = (src) =>
  src.licence.startsWith("/") ? src.licence.slice(1) : `${src.path}/${src.licence}`;

// "mode type oid\tpath" entries of git ls-tree -z, as a Map path -> {mode, oid}.
function lsTree(dir, ...args) {
  const out = execFileSync("git", ["ls-tree", "-z", ...args], { cwd: dir, stdio: ["ignore", "pipe", "pipe"] }).toString("utf-8");
  const map = new Map();
  for (const line of out.split("\0").filter(Boolean)) {
    const tab = line.indexOf("\t");
    const [mode, , oid] = line.slice(0, tab).split(" ");
    map.set(line.slice(tab + 1), { mode, oid });
  }
  return map;
}

// The entry of path in FETCH_HEAD. ls-tree reads a path only through folders
// of the tree, so a symbolic link on the way gives no entry.
function entryAt(dir, path) {
  const entry = lsTree(dir, "FETCH_HEAD", "--", path).get(path);
  if (!entry) throw new Error(`upstream has no ${path}, or a folder on the way is a symbolic link or a submodule`);
  return entry;
}

const regular = (entry) => entry.mode === "100644" || entry.mode === "100755";

// Write the blob of a regular file of the tree to `to`, with its mode.
function writeBlob(dir, entry, to, label) {
  if (!regular(entry)) throw new Error(`${label} is not a regular file in upstream (mode ${entry.mode})`);
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, execFileSync("git", ["cat-file", "blob", entry.oid], { cwd: dir, maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }));
  chmodSync(to, entry.mode === "100755" ? 0o755 : 0o644);
}

// Fetch src at ref and make the skill folder in <dir>/out/<name>: the listed
// files, the licence as LICENSE, then the local patches and the transform, or
// the files of an earlier transform in `transformed`. The caller removes dir.
async function build(name, src, ref, transformed = null) {
  const transform = src.transform && !transformed ? await transformOf(src.transform) : null;
  const licencePath = licencePathOf(src);
  const dir = fetchAt(src, ref, [`/${src.path}/`, `/${licencePath}`]);
  try {
    const commit = git(dir, "rev-parse", "FETCH_HEAD");
    const folder = entryAt(dir, src.path);
    if (folder.mode !== "040000") throw new Error(`${src.path} is not a folder in upstream (mode ${folder.mode})`);
    const tree = folder.oid;
    const out = join(dir, "out", name);
    const prefix = `${src.path}/`;
    const entries = new Map([...lsTree(dir, "-r", "FETCH_HEAD", "--", prefix)].map(([path, e]) => [path.slice(prefix.length), e]));
    const upstreamFiles = [...entries.keys()];
    const dropped = upstreamFiles.filter((f) => !src.files.includes(f));
    const missing = src.files.filter((f) => !entries.has(f));
    if (missing.length > 0) throw new Error(`upstream no longer has: ${missing.map(logValue).join(", ")}`);
    for (const file of src.files) writeBlob(dir, entries.get(file), join(out, file), `${src.path}/${file}`);
    const licence = entryAt(dir, licencePath);
    const other = upstreamFiles.find((file) => /^(un)?(licen[cs]e|copying)[^/]*$/i.test(file) && entries.get(file).oid !== licence.oid);
    if (other) {
      throw new Error(`upstream has ${prefix}${other}, and it is not the same as ${licencePath}, the licence of ${name} in upstream/sources.json. A person must read it, and then set "licence" in that file to the licence of the skill.`);
    }
    writeBlob(dir, licence, join(out, "LICENSE"), licencePath);
    for (const patch of src.patches ?? []) {
      const file = join(repoRoot, "upstream", "patches", name, patch);
      checkPatch(file);
      git(dir, "apply", `--directory=out/${name}`, file);
    }
    if (transform) transform({ name, src: { ...src, commit }, out });
    else if (src.transform) {
      if (!Object.hasOwn(transformed, name)) throw new Error(`no transformed files of ${name}`);
      for (const [file, text] of Object.entries(transformed[name])) writeFileSync(join(out, file), text);
    }
    // Only folders and regular files, whatever a patch or the transform did.
    listFiles(out);
    return { dir, out, commit, tree, dropped };
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

function check() {
  let changed = 0;
  for (const [name, src] of Object.entries(sources)) {
    const dir = fetchAt(src, "HEAD", [`/${src.path}/`]);
    try {
      const head = git(dir, "rev-parse", "FETCH_HEAD");
      const tree = git(dir, "rev-parse", `FETCH_HEAD:${src.path}`);
      if (tree === src.tree) {
        console.log(`same    ${name} (${src.repo} ${logValue(String(src.commit).slice(0, 7))})`);
      } else {
        const reportOnly = src.check === "report";
        if (!reportOnly) changed++;
        const label = reportOnly ? `${name} (report only, no failure)` : name;
        console.log(`changed ${label}: ${src.repo} ${logValue(String(src.commit).slice(0, 7))} -> ${head.slice(0, 7)}. Run: ${gated(src) ? BUMP : `node scripts/sync-upstream.mjs pull ${name} ${head}`}`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  process.exit(changed > 0 ? 3 : 0);
}

async function pull(name, ref = "HEAD") {
  const src = Object.hasOwn(sources, name) ? sources[name] : null;
  if (!src) throw new Error(`no source named ${name} in upstream/sources.json`);
  if (gated(src) && ref !== src.commit) {
    throw new Error(`pull does not move ${name}, because it runs no gate. For a newer release, run ${BUMP}. To build the pinned release again, run pull ${name} ${src.commit}.`);
  }
  const dest = `plugins/${src.plugin}/skills/${name}`;
  checkDestination(repoRoot, dest, "dir");
  const { dir, out, commit, tree, dropped } = await build(name, src, ref);
  try {
    const to = join(repoRoot, dest);
    checkDestination(repoRoot, dest, "dir");
    checkDestination(repoRoot, "upstream/sources.json", "file");
    rmSync(to, { recursive: true, force: true });
    for (const file of listFiles(out)) copyFile(join(out, file), join(to, file));
    sources[name] = { ...src, commit, tree };
    writeFileSync(sourcesPath, `${JSON.stringify(sources, null, 2)}\n`);
    console.log(`${name}: copied ${src.files.length} file(s) from ${src.repo} ${commit.slice(0, 7)}`);
    if (dropped.length > 0) console.log(`${name}: not copied (add to "files" to keep): ${dropped.map(logValue).join(", ")}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Build skills into dir/plugins/ from the entries of dir/sources.json.
async function stage(dir, names, transformed) {
  const path = join(dir, "sources.json");
  const staged = JSON.parse(readFileSync(path, "utf-8"));
  for (const name of names) {
    const src = Object.hasOwn(staged, name) ? staged[name] : null;
    checkSource(name, src);
    const built = await build(name, src, src.commit, transformed);
    try {
      for (const file of listFiles(built.out)) copyFile(join(built.out, file), join(dir, "plugins", src.plugin, "skills", name, file));
      staged[name] = { ...src, commit: built.commit, tree: built.tree };
    } finally {
      rmSync(built.dir, { recursive: true, force: true });
    }
  }
  writeFileSync(path, `${JSON.stringify(staged, null, 2)}\n`);
}

// Compare a fresh build with the folder in plugins/: the same relative paths,
// the same bytes and the same executable bit.
function differences(want, have) {
  const wantFiles = listFiles(want);
  const haveFiles = existsSync(have) ? listFiles(have) : [];
  const found = [];
  for (const file of wantFiles) {
    if (!haveFiles.includes(file)) found.push([file, "missing"]);
    else if (!readFileSync(join(want, file)).equals(readFileSync(join(have, file)))) found.push([file, "content"]);
    else if (isExecutable(join(want, file)) !== isExecutable(join(have, file))) found.push([file, "mode"]);
  }
  for (const file of haveFiles) {
    if (!wantFiles.includes(file)) found.push([file, "extra"]);
  }
  return found;
}

async function verify() {
  let failed = 0;
  for (const [name, src] of Object.entries(sources)) {
    const { dir, out } = await build(name, src, src.commit);
    try {
      const found = differences(out, join(repoRoot, "plugins", src.plugin, "skills", name));
      if (found.length === 0) console.log(`ok ${name}`);
      else failed++;
      for (const [file, kind] of found) console.log(`differs ${name}: ${logValue(file)} (${kind})`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  process.exit(failed > 0 ? 1 : 0);
}

const [command, ...rest] = argv;
function usage() {
  console.error("usage: sync-upstream.mjs [--root DIR] check | verify | pull NAME [SHA] | stage [--transformed FILE] DIR NAME...");
  process.exit(2);
}
try {
  for (const [name, src] of Object.entries(sources)) checkSource(name, src);
  if (command === "check") check();
  else if (command === "verify") await verify();
  else if (command === "pull" && rest[0]) await pull(rest[0], rest[1]);
  else if (command === "stage") {
    const transformed = rest[0] === "--transformed" ? readTransformed(rest.splice(0, 2)[1]) : null;
    if (!rest[1]) usage();
    await stage(rest[0], rest.slice(1), transformed);
  } else usage();
} catch (error) {
  console.error(logMessage(`sync-upstream: ${error.message}`));
  process.exit(1);
}
