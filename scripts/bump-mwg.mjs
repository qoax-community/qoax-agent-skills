#!/usr/bin/env node
// Bump the modern-web-guidance and chrome-extensions skills to a newer
// release of GoogleChrome/modern-web-guidance, after static checks of its npm
// package. The script never runs the package: it reads npm metadata, the
// provenance attestation and the files in the tarball. It writes only
// upstream/sources.json, README.md and the two plugin folders of --root, and
// first checks that each is a regular file or a real folder with no symbolic
// link on the way (lib/safe-paths.mjs), so that no write leaves the clone.
//
// 1. Pick the release: the highest vX.Y.Z tag upstream whose npm version is
//    at least --cooldown days old (default and minimum 14, the org rule).
//    Only a full ISO time of npm counts. The bump goes forward only: never
//    to a version older than the pin, also with --version. With no --force,
//    skip the bump while the pinned version is less than --min-interval days
//    old (default 28). The age of a version counts from its npm publish
//    time, so the interval does not count from the last bump. With
//    --version, the script does not wait for the interval.
//    lib/release-age.mjs has these rules.
// 2. Gates. Each must pass:
//    - no dependencies of any kind and no scripts, in the registry metadata
//      and in the tarball: the publisher sends the two apart, and npm does
//      not compare them. A node_modules folder, npm-shrinkwrap.json and
//      binding.gyp in the tarball count too
//      (lib/release-age.mjs tarballProblems)
//    - package.json in the tarball has the name, the version and the commands
//      (bin) of the registry metadata
//    - the tarball has the sha512 that npm gives as dist.integrity
//    - npm audit signatures --json verifies the registry signature and the
//      attestation, in a scratch project that installs with --ignore-scripts:
//      no invalid and no missing signature
//    - npm audit --json lists no advisory for the release, in the same
//      project. An answer that is not a complete report fails the gate
//      (lib/release-age.mjs advisoryProblems)
//    - provenance: gh attestation verify checks the SLSA bundle of the
//      registry against the packed tarball (sha512), the source repository
//      GoogleChrome/modern-web-guidance-src, the signer workflow
//      .github/workflows/publish.yml and the git ref of the publish run,
//      refs/heads/main. A release from a tag or from another branch fails.
//      The policy (lib/release-age.mjs provenanceProblems) reads only what
//      that verifier printed: one subject, with the name of the package and
//      the sha512 of the packed tarball, and the workflow and its ref in the
//      statement and in the certificate
//    - skill-version.txt in the tarball equals --skill-version in SKILL.md
//    - upstream has no NOTICE file at the root or in the two skill folders
//    - shipped content: the bump copies the files of the two skills and the
//      licence from the upstream git commit of the tag, not from the
//      tarball. Each of them must be a regular file and must be in the
//      tarball with the same bytes, so that these gates and the age of the
//      npm version cover what ships (lib/release-age.mjs shippedProblems
//      compares)
//    - the upstream commit is at least --cooldown days old too, so that a tag
//      moved to a new commit fails
//    lib/tarball.mjs reads the tarball as data, for the gates and for the
//    report. It takes only what `npm pack` writes. Another form of tarball,
//    in which npm can see other files, stops the bump.
// 3. Print a static report of what changed in the npm package, and the link
//    of the upstream SKILL.md diff that a person must read. It names each
//    file that is not .md, .txt or an image, and reads its patterns and its
//    hosts, so that no long list hides a program. The report compares the
//    new package with the package of the pin, which npm packs again. That
//    tarball must have the integrity of upstream/sources.json, or the bump
//    stops. When the registry no longer has the pinned version, the
//    report compares with nothing and says so. The script does
//    not compare that file in the two versions: publish-mwg.sh does, for the
//    body of the pull request. So the text after the link is for both cases.
// 4. Build both skills in a scratch folder with sync-upstream.mjs stage (the
//    transform makes the local changes). The report comes first, so that a
//    reader has it also when the transform refuses the new upstream text.
// 5. Change the clone: the two skills in plugins/, upstream/sources.json and
//    the version values in README.md. An error in an earlier step leaves the
//    clone as it was. An error in this step does so too. The script writes
//    each new thing next to the old one (NAME.bump-mwg-XXXXXX.new). Then it
//    renames the old things away and the new things into their place. After
//    an error, it undoes these renames. A kill of the process between the
//    renames can leave a part of the change, and git status shows it.
//
// The transform needs its parser: npm ci --ignore-scripts --prefix
// upstream/transforms, in the repository of the script. A run that needs the
// transform checks that first.
//
// Usage: node bump-mwg.mjs [--root DIR] [--version X.Y.Z] [--cooldown DAYS]
//          [--min-interval DAYS] [--force] [--check-only] [--out DIR]
//        node bump-mwg.mjs [--root DIR] --apply-only --version X.Y.Z
//          --commit SHA --integrity sha512-...
//          [--out DIR | --transformed FILE --transformed-sha256 HEX]
// --root is the clone of this repository to change (default: the
//   repository of the script). The bot runs a pinned copy of the scripts on
//   a clone of main.
// --check-only runs the gates for the release, prints the report and changes
//   nothing. It needs no parser.
// --out writes to DIR, for the later jobs: version (the new npm version),
//   commit (the upstream commit of its tag) and integrity (the sha512 that
//   the gates checked), except with --apply-only. A run that builds also
//   writes transformed.json, the files that the transform made
//   (lib/transformed.mjs), and transformed.sha256, its digest.
// --apply-only checks the release rules again and the gates that need only
//   the registry metadata and the tarball (no dependencies, no scripts, the
//   same package.json), and makes the change of steps 4 and 5, with no other
//   gate, no report and no npm command. It reads the npm registry with fetch.
//   The tag of the version must still name --commit, and npm must still give
//   --integrity: the values that the gates job checked. It downloads the
//   tarball with fetch, and its sha512 must be --integrity. It checks the
//   shipped content and the commit age as above.
// --transformed takes the files of the transform from the transformed.json
//   of an earlier build, which must have that sha256, and runs no transform
//   and no parser. The publish job, which has the App key, runs it this way.
// Each mode needs the shape that the bump knows: both sources from
// GoogleChrome/modern-web-guidance at skills/NAME, in the plugin NAME, the
// licence /LICENSE, the transform "modern-web-guidance" and no patches.
// sources.json comes from a clone of main, so the bump checks it.
// Exit status: 0 when done or when there is nothing to bump (then --out has
// no files), 1 when a gate fails or on an error, 2 on bad usage. An option
// with no value, with an empty value or with another option as its value is
// bad usage. An error in the removal of the scratch folder does not change the
// exit status.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DAY,
  MIN_AGE_DAYS,
  advisoryProblems,
  commitAgeProblems,
  dependencyKinds,
  metadataProblems,
  npmAuditProblems,
  pickVersion,
  preparedProblems,
  provenanceProblems,
  reviewUrl,
  scriptNames,
  shippedProblems,
  tarballProblems,
} from "./lib/release-age.mjs";
import { logMessage, logValue, visible } from "./lib/log-text.mjs";
import { checkDestination } from "./lib/safe-paths.mjs";
import { readTgz } from "./lib/tarball.mjs";
import { digestOf, readTransformed, transformedText } from "./lib/transformed.mjs";

const codeRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = "modern-web-guidance";
const repo = "GoogleChrome/modern-web-guidance";
const srcRepo = "https://github.com/GoogleChrome/modern-web-guidance-src";
const workflow = ".github/workflows/publish.yml";
const ref = "refs/heads/main";
const names = [pkg, "chrome-extensions"];

const args = process.argv.slice(2);
const opt = { root: codeRoot, cooldown: MIN_AGE_DAYS, minInterval: 28, force: false, checkOnly: false, applyOnly: false, version: null, commit: null, integrity: null, transformed: null, transformedSha256: null, out: null };
let i = 0;
function value() {
  const given = args[++i];
  if (!given || given.startsWith("--")) {
    console.error(`bump-mwg: ${args[i - 1]} needs a value`);
    process.exit(2);
  }
  return given;
}
for (; i < args.length; i++) {
  const arg = args[i];
  if (arg === "--root") opt.root = value();
  else if (arg === "--version") opt.version = value();
  else if (arg === "--commit") opt.commit = value();
  else if (arg === "--integrity") opt.integrity = value();
  else if (arg === "--transformed") opt.transformed = value();
  else if (arg === "--transformed-sha256") opt.transformedSha256 = value();
  else if (arg === "--cooldown") opt.cooldown = Number(value());
  else if (arg === "--min-interval") opt.minInterval = Number(value());
  else if (arg === "--force") opt.force = true;
  else if (arg === "--check-only") opt.checkOnly = true;
  else if (arg === "--apply-only") opt.applyOnly = true;
  else if (arg === "--out") opt.out = value();
  else {
    console.error(`bump-mwg: unknown argument: ${arg}`);
    process.exit(2);
  }
}
if (!(opt.cooldown >= MIN_AGE_DAYS) || !(opt.minInterval >= 0) || (opt.version && !/^\d+\.\d+\.\d+$/.test(opt.version)) ||
  !opt.root || Boolean(opt.applyOnly) !== Boolean(opt.commit) || Boolean(opt.applyOnly) !== Boolean(opt.integrity) ||
  (opt.commit && !/^[0-9a-f]{40}$/.test(opt.commit)) || (opt.integrity && !/^sha512-[A-Za-z0-9+/]+=*$/.test(opt.integrity)) ||
  (opt.applyOnly && (!opt.version || opt.checkOnly || opt.force)) || Boolean(opt.transformed) !== Boolean(opt.transformedSha256) ||
  (opt.transformed && (!opt.applyOnly || opt.out || !/^[0-9a-f]{64}$/.test(opt.transformedSha256)))) {
  console.error(`bump-mwg: --cooldown must be ${MIN_AGE_DAYS} days or more (org rule), --version must be X.Y.Z, and --apply-only needs --version, --commit SHA and --integrity sha512-..., and no --check-only or --force. --transformed FILE needs --apply-only and --transformed-sha256, and no --out`);
  process.exit(2);
}

// The messages go into the log of a workflow step, and a part of a message
// can come from the npm registry or from an upstream file name. A stop is
// one line. Only the build message has more lines (`safe` is logMessage).
function stop(message, safe = logValue) {
  console.error(`bump-mwg: ${safe(message)}`);
  process.exit(1);
}
// An error that the script does not expect, for example a registry answer
// that is not JSON. Its text can have a part of that answer.
process.on("uncaughtException", (error) => {
  console.error(logMessage(`bump-mwg: ${error?.stack ?? error}`));
  process.exit(1);
});
// The transform and its parser load only here and in sync-upstream.mjs, and
// only for a run that uses them.
if (!opt.checkOnly && !opt.transformed) {
  try {
    (await import("../upstream/transforms/modern-web-guidance.mjs")).loadParser();
  } catch (error) {
    stop(error.message);
  }
}

const run = (cmd, cmdArgs, options = {}) =>
  execFileSync(cmd, cmdArgs, { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], ...options });
const root = opt.root;
const work = mkdtempSync(join(tmpdir(), "bump-mwg-"));
process.on("exit", () => {
  try {
    rmSync(work, { recursive: true, force: true });
  } catch (error) {
    console.error(logMessage(`bump-mwg: cannot remove the scratch folder ${work}: ${error.message}`));
  }
});

const sourcesPath = join(root, "upstream", "sources.json");
// Each path that the bump writes, before any read or write: a regular file
// or a real folder in --root, with no symbolic link on the way. The plugin
// folders are exact: plugins/NAME/skills/NAME of the two skills.
const destinations = [
  ["upstream/sources.json", "file"],
  ["README.md", "file"],
  [`plugins/${pkg}/skills/${pkg}`, "dir"],
  ["plugins/chrome-extensions/skills/chrome-extensions", "dir"],
];
const checkDestinations = () => {
  for (const [rel, kind] of destinations) checkDestination(root, rel, kind);
};
try {
  checkDestination(root, "upstream/sources.json", "file");
} catch (error) {
  stop(error.message);
}
const sources = JSON.parse(readFileSync(sourcesPath, "utf-8"));
const mwg = sources[pkg];
const ext = sources["chrome-extensions"];
// The shape that this script knows. Another transform, patches or paths
// would ship content that the comparison with the tarball does not cover.
for (const [name, src] of [[pkg, mwg], ["chrome-extensions", ext]]) {
  const problems = [];
  if (!src || typeof src !== "object") problems.push("no entry");
  else {
    if (src.repo !== repo) problems.push(`repo ${JSON.stringify(src.repo)}`);
    if (src.plugin !== name) problems.push(`plugin ${JSON.stringify(src.plugin)}`);
    if (src.path !== `skills/${name}`) problems.push(`path ${JSON.stringify(src.path)}`);
    if (src.licence !== "/LICENSE") problems.push(`licence ${JSON.stringify(src.licence)}`);
    if (src.transform !== "modern-web-guidance") problems.push(`transform ${JSON.stringify(src.transform)}`);
    if ((src.patches ?? []).length !== 0) problems.push("patches");
    if (!Array.isArray(src.files)) problems.push("files");
  }
  if (problems.length) {
    stop(`upstream/sources.json: ${name} has an unexpected ${problems.join(", ")}. The bump knows only the plugin ${name}, the transform "modern-web-guidance", no patches and the folder skills/${name}.`);
  }
}
try {
  checkDestinations();
} catch (error) {
  stop(error.message);
}
if (!/^\d+\.\d+\.\d+$/.test(mwg.npm?.version ?? "")) stop("upstream/sources.json has no npm version for modern-web-guidance");
const current = mwg.npm.version;

// 1. The release. The registry document has the publish times and the
// metadata of each version, as `npm view` gives them.
const registry = await (await fetch(`https://registry.npmjs.org/${pkg}`, { headers: { Accept: "application/json" } })).json();
const times = registry.time;
const tags = new Map();
for (const line of run("git", ["ls-remote", "--tags", `https://github.com/${repo}.git`, "refs/tags/v*"]).split("\n")) {
  const [sha, ref] = line.split("\t");
  const match = /^refs\/tags\/v(\d+\.\d+\.\d+)(\^\{\})?$/.exec(ref ?? "");
  if (match && (match[2] || !tags.has(match[1]))) tags.set(match[1], sha);
}
const now = Date.now();
let pick;
try {
  pick = pickVersion({ times, versions: registry.versions, tags, current, requested: opt.version, cooldown: opt.cooldown, minInterval: opt.minInterval, force: opt.force, now });
} catch (error) {
  stop(error.message);
}
for (const note of pick.notes) console.log(logValue(note));
if (pick.skip) {
  console.log(logValue(pick.skip));
  process.exit(0);
}
const version = pick.version;
const commit = tags.get(version);
console.log(`Release: ${pkg}@${version}, v${version} = ${commit}, published ${times[version]}`);

// The upstream commit of the tag, fetched once with its blobs: each path
// with its mode, the bytes of a regular file, and the committer date.
let upstreamRepo = null;
function upstream() {
  if (upstreamRepo) return upstreamRepo;
  const dir = join(work, "tree");
  run("git", ["init", "-q", dir]);
  run("git", ["-C", dir, "fetch", "-q", "--depth", "1", "--no-tags", `${process.env.UPSTREAM_GIT_BASE ?? "https://github.com/"}${repo}.git`, commit]);
  const entries = new Map();
  for (const line of execFileSync("git", ["-C", dir, "ls-tree", "-r", "-z", commit], { maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }).toString("utf-8").split("\0")) {
    if (line === "") continue;
    const tab = line.indexOf("\t");
    const [mode, , oid] = line.slice(0, tab).split(" ");
    entries.set(line.slice(tab + 1), { mode, oid });
  }
  const blob = (path) => {
    const entry = entries.get(path);
    if (!entry) throw new Error(`upstream has no ${path} at ${commit}`);
    if (entry.mode !== "100644" && entry.mode !== "100755") throw new Error(`${path} is not a regular file upstream (mode ${entry.mode})`);
    return execFileSync("git", ["-C", dir, "cat-file", "blob", entry.oid], { maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  };
  const committed = Number(run("git", ["-C", dir, "log", "-1", "--format=%ct", commit]).trim()) * 1000;
  upstreamRepo = { paths: [...entries.keys()], entries, blob, committed };
  return upstreamRepo;
}
const upstreamSkillVersion = () => /--skill-version (\S+)/.exec(upstream().blob(`skills/${pkg}/SKILL.md`).toString("utf-8"))?.[1];
const extPrefix = "skills/chrome-extensions/";
const extFilesOf = (paths) => paths.filter((p) => p.startsWith(extPrefix)).map((p) => p.slice(extPrefix.length)).sort();
// The files that sync-upstream.mjs copies from the commit: the listed
// files of modern-web-guidance, each file of chrome-extensions, the licence.
function shippedFiles() {
  const up = upstream();
  const out = new Map();
  for (const file of mwg.files) out.set(`skills/${pkg}/${file}`, up.blob(`skills/${pkg}/${file}`));
  for (const file of extFilesOf(up.paths)) out.set(`${extPrefix}${file}`, up.blob(`${extPrefix}${file}`));
  out.set("LICENSE", up.blob("LICENSE"));
  return out;
}
// Each problem of the shipped content against the files of the tarball. A
// file that is not a regular file upstream is a problem too.
function shippedContentProblems(files) {
  let problems;
  try {
    problems = shippedProblems(shippedFiles(), files);
  } catch (error) {
    problems = [error.message];
  }
  return problems;
}

// Each file of a folder, with its path in it.
function list(dir) {
  const out = new Map();
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.set(relative(dir, full), readFileSync(full));
    }
  };
  walk(dir);
  return out;
}

// 4. The change, in a scratch folder. The integrity is the npm value: the
// gate compared it with the tarball, and --apply-only reads it from the
// registry. Returns the function that makes the change in the clone.
function build(integrity, wanted) {
  checkDestinations();
  const old = { version: current, commit: mwg.commit, integrity: mwg.npm.integrity };
  // README values. Each must be found, so a reworded README fails here.
  const readmePath = join(root, "README.md");
  let readme = readFileSync(readmePath, "utf-8");
  const skillDate = (value) => /^(\d{4})_(\d\d)_(\d\d)/.exec(value ?? "");
  const [, y, m, d] = skillDate(wanted) ?? [];
  const until = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)) + 60 * DAY).toISOString().slice(0, 10);
  const replacements = [
    [new RegExp(`(\\| \`(?:modern-web-guidance|chrome-extensions)\` \\|.*\\| )\`${old.commit.slice(0, 7)}\``, "g"), `$1\`${commit.slice(0, 7)}\``, "the commit in the skills table"],
    [new RegExp(old.integrity.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"), "g"), integrity, "the npm integrity"],
    [new RegExp(`(For\\s+)${old.version.replaceAll(".", "\\.")}(,\\s+the\\s+skill\\s+version\\s+starts\\s+with\\s+)\`\\d{4}_\\d\\d_\\d\\d\`(,\\s+so\\s+update\\s+before\\s+)\\d{4}-\\d\\d-\\d\\d`, "g"), `$1${version}$2\`${y}_${m}_${d}\`$3${until}`, "the 60-day sentence"],
    [new RegExp(`(?<=modern-web-guidance@|version\\s+|\`@|integrity\\s+of\\s+)${old.version.replaceAll(".", "\\.")}\\b`, "g"), version, "the pinned version"],
  ];
  for (const [pattern, value, what] of replacements) {
    if (!pattern.test(readme)) stop(`README.md: cannot find ${what}. Change it by hand and fix bump-mwg.mjs.`);
    pattern.lastIndex = 0;
    readme = readme.replace(pattern, value);
  }
  const staged = { ...sources };
  staged[pkg] = { ...mwg, commit, release: `v${version}`, npm: { ...mwg.npm, version, integrity, published: times[version] } };
  staged["chrome-extensions"] = { ...ext, commit, release: `v${version}`, files: extFilesOf(upstream().paths) };
  const stage = join(work, "stage");
  mkdirSync(stage);
  writeFileSync(join(stage, "sources.json"), JSON.stringify(staged));
  const from = opt.transformed ? ["--transformed", opt.transformed] : [];
  try {
    if (opt.transformed) readTransformed(opt.transformed, opt.transformedSha256);
    run(process.execPath, [join(codeRoot, "scripts", "sync-upstream.mjs"), "--root", root, "stage", ...from, stage, ...names]);
    if (opt.out) {
      const shipped = shippedFiles();
      const text = transformedText(
        (name) => list(join(stage, "plugins", name, "skills", name)),
        (name, file) => shipped.get(file === "LICENSE" ? file : `skills/${name}/${file}`),
      );
      mkdirSync(opt.out, { recursive: true });
      writeFileSync(join(opt.out, "transformed.json"), text);
      writeFileSync(join(opt.out, "transformed.sha256"), `${digestOf(text)}\n`);
    }
  } catch (error) {
    stop(`the build of v${version} failed: ${error.stderr || error.message}`.trim() + "\nbump-mwg: The checkout did not change.", logMessage);
  }
  return () => replace([
    ...names.map((name) => {
      const path = `plugins/${name}/skills/${name}`;
      return { path, write: (to) => cpSync(join(stage, path), to, { recursive: true }) };
    }),
    { path: "upstream/sources.json", write: (to) => cpSync(join(stage, "sources.json"), to) },
    { path: "README.md", write: (to) => writeFileSync(to, readme) },
  ]);
}

// Step 5: put each new thing into the place of `path` in the clone, all or
// none. `write` makes the new thing at the path that it gets. That path is in
// the folder of the old thing, and checkDestinations examines that folder.
// The name has the random part of the scratch folder.
function replace(changes) {
  const at = (rel) => join(root, rel);
  const all = changes.map((change) => ({ ...change, fresh: `${change.path}.${basename(work)}.new`, old: `${change.path}.${basename(work)}.old` }));
  // Returns what it cannot remove.
  const remove = (paths) => paths.filter((path) => {
    try {
      rmSync(at(path), { recursive: true, force: true });
      return false;
    } catch {
      return true;
    }
  });
  const stopUnchanged = (message) => {
    const left = remove(all.map(({ fresh }) => fresh));
    stop(`${message}. The checkout did not change.${left.length ? ` The script cannot remove ${left.join(", ")}. Remove it.` : ""}`);
  };
  try {
    checkDestinations();
    for (const { path, fresh, write } of all) {
      mkdirSync(dirname(at(fresh)), { recursive: true });
      write(at(fresh));
      if (statSync(at(fresh)).isFile()) chmodSync(at(fresh), statSync(at(path)).mode);
    }
  } catch (error) {
    stopUnchanged(`cannot write the change: ${error.message}`);
  }
  const moved = [];
  const move = (from, to) => {
    renameSync(at(from), at(to));
    moved.push([from, to]);
  };
  try {
    for (const { path, fresh, old } of all) {
      if (existsSync(at(path))) move(path, old);
      move(fresh, path);
    }
  } catch (error) {
    for (const [from, to] of moved.reverse()) {
      try {
        renameSync(at(to), at(from));
      } catch {
        // The message below names each old thing that is not in its place.
      }
    }
    const kept = all.filter(({ old }) => existsSync(at(old)));
    if (kept.length) stop(`cannot make the change: ${error.message}. The script cannot undo it. Move ${kept.map(({ path, old }) => `${old} to ${path}`).join(", ")}.`);
    stopUnchanged(`cannot make the change: ${error.message}`);
  }
  const left = remove(all.map(({ old }) => old));
  if (left.length) stop(`the change is complete, but the script cannot remove ${left.join(", ")}. Remove it.`);
}

// 2. Gates.
const gates = [];
// A detail can have text of the registry, of the npm package or of upstream.
const gate = (name, ok, text) => {
  const detail = logValue(text);
  gates.push({ name, ok, detail });
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${detail}`);
};

// The files of a tarball of the package, or a stop.
function filesOf(tarball, v) {
  try {
    return readTgz(tarball);
  } catch (error) {
    return stop(`the tarball of ${pkg}@${v} is not in the form that npm pack writes: ${error.message}`);
  }
}

const meta = registry.versions?.[version] ?? {};
if (opt.applyOnly) {
  const problems = metadataProblems(meta);
  if (problems.length) stop(`the npm metadata of ${version} ${problems.join(" and ")}`);
  const integrity = meta.dist?.integrity;
  // The values that the gates job checked must not have changed.
  const changed = preparedProblems({ version, tagCommit: commit, integrity, preparedCommit: opt.commit, preparedIntegrity: opt.integrity });
  if (changed.length) stop(changed.join(", and "));
  // What ships: the commit must be old enough, and each shipped file must be
  // in the tarball that has the checked integrity.
  const age = commitAgeProblems({ committed: upstream().committed, now, cooldown: opt.cooldown });
  if (age.length) stop(age.join(", and "));
  const url = meta.dist?.tarball ?? "";
  if (!url.startsWith(`https://registry.npmjs.org/${pkg}/-/`)) stop(`npm gives the tarball URL ${url}`);
  const tarball = Buffer.from(await (await fetch(url)).arrayBuffer());
  if (`sha512-${createHash("sha512").update(tarball).digest("base64")}` !== opt.integrity) stop("the tarball does not have the integrity that the gates job checked");
  const files = filesOf(tarball, version);
  const packed = Object.values(tarballProblems(meta, files)).flat();
  if (packed.length) stop(`the tarball of ${version} is not as the gates need it: ${packed.join("; ")}`);
  const shipped = shippedContentProblems(files);
  if (shipped.length) stop(`the shipped content is not the checked npm package: ${shipped.join("; ")}`);
  const wanted = upstreamSkillVersion();
  if (!wanted) stop("the upstream SKILL.md has no --skill-version");
  build(integrity, wanted)();
  console.log(`Applied ${pkg} ${current} to ${version}.`);
  process.exit(0);
}

const integrityOf = (tarball) => `sha512-${createHash("sha512").update(tarball).digest("base64")}`;
// The path and the bytes of the tarball that npm packs for a version.
function pack(v, dir) {
  mkdirSync(dir, { recursive: true });
  const [{ filename }] = JSON.parse(run("npm", ["pack", "--ignore-scripts", "--json", `${pkg}@${v}`], { cwd: dir }));
  const tgz = join(dir, filename);
  return { tgz, tarball: readFileSync(tgz) };
}
const next = pack(version, join(work, "new"));
const nextFiles = filesOf(next.tarball, version);
const inTarball = tarballProblems(meta, nextFiles);
// The kinds or names of the registry metadata, and the problems of the tarball.
const both = (kinds, problems) => [...(kinds.length ? [`has ${kinds.join(", ")}`] : []), ...(problems.length ? [`the tarball has ${problems.join(", ")}`] : [])].join("; ");
const deps = both(dependencyKinds(meta), inTarball.dependencies);
gate("no dependencies", deps === "", deps || "none");
const scripts = both(scriptNames(meta), inTarball.scripts);
gate("no scripts", scripts === "", scripts || "none");
gate("package.json is the npm metadata", inTarball.manifest.length === 0, inTarball.manifest.join("; ") || "the same name, version and bin");
const integrity = integrityOf(next.tarball);
gate("tarball integrity", integrity === meta.dist?.integrity, integrity === meta.dist?.integrity ? integrity : `npm gives ${meta.dist?.integrity}, the tarball has ${integrity}`);

const project = join(work, "audit");
mkdirSync(project);
writeFileSync(join(project, "package.json"), '{"name":"audit","version":"0.0.0","private":true}\n');
run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--save-exact", `${pkg}@${version}`], { cwd: project });
const npmAudit = (...more) => {
  try {
    return [true, run("npm", ["audit", ...more], { cwd: project })];
  } catch (error) {
    return [false, error.stdout || error.stderr || error.message];
  }
};
// The registry signature and the attestation, as npm verified them. The
// JSON lists each package with an invalid or missing signature.
const auditProblems = npmAuditProblems(...npmAudit("signatures", "--json"));
gate("npm audit signatures", auditProblems.length === 0, auditProblems.length ? auditProblems.join("; ") : "no invalid and no missing signature");
// With the setting "offline" of a person, npm audit asks no registry and
// prints a report with no advisory.
const advisories = advisoryProblems(...npmAudit("--json", "--offline=false"));
gate("no advisories", advisories.length === 0, advisories.length ? advisories.join("; ") : "none for this version in npm audit");

// The SLSA provenance. gh attestation verify checks the bundle of the
// registry against the packed tarball: the signature, the certificate, the
// transparency log, the subject digest (sha512), the source repository, the
// signer workflow and the git ref of its run. The policy reads only what it
// printed.
const tarballDigest = createHash("sha512").update(next.tarball).digest("hex");
let provenanceResult;
try {
  const attestations = await (await fetch(meta.dist?.attestations?.url ?? "https://registry.npmjs.org/-/npm/v1/attestations/none")).json();
  const slsa = (attestations.attestations ?? []).filter((a) => a.predicateType === "https://slsa.dev/provenance/v1");
  if (slsa.length !== 1) throw new Error(`${slsa.length} SLSA provenance bundles, not 1`);
  const bundle = join(work, "provenance.json");
  writeFileSync(bundle, JSON.stringify(slsa[0].bundle));
  const out = run("gh", [
    "attestation", "verify", next.tgz, "--bundle", bundle, "--digest-alg", "sha512",
    "--repo", srcRepo.replace("https://github.com/", ""),
    "--signer-workflow", `${srcRepo.replace("https://github.com/", "")}/${workflow}`,
    "--source-ref", ref,
    "--predicate-type", "https://slsa.dev/provenance/v1", "--format", "json",
  ], { env: { ...process.env, GH_PROMPT_DISABLED: "1" } });
  const problems = provenanceProblems(JSON.parse(out), { name: `pkg:npm/${pkg}@${version}`, digest: tarballDigest, repository: srcRepo, workflow, ref });
  provenanceResult = problems.length ? { ok: false, detail: problems.join(", ") } : { ok: true, detail: `${srcRepo} ${workflow} at ${ref}, verified by gh attestation verify` };
} catch (error) {
  provenanceResult = { ok: false, detail: `${error.message} ${error.stderr ?? ""}`.trim().split("\n").join(" ") };
}
gate("provenance", provenanceResult.ok, provenanceResult.detail);

const wanted = upstreamSkillVersion();
const shipped = nextFiles.get(`skills/${pkg}/skill-version.txt`)?.toString("utf-8").trim();
gate("skill version", Boolean(wanted) && wanted === shipped, `SKILL.md ${wanted}, tarball ${shipped}`);

const shippedContent = shippedContentProblems(nextFiles);
gate("shipped files are the npm files", shippedContent.length === 0, shippedContent.length ? shippedContent.join("; ") : `${shippedFiles().size} files of the commit, byte for byte in the tarball`);
const commitAge = commitAgeProblems({ committed: upstream().committed, now, cooldown: opt.cooldown });
gate("upstream commit age", commitAge.length === 0, commitAge.length ? commitAge.join("; ") : `committed ${new Date(upstream().committed).toISOString()}`);

const notices = upstream().paths.filter((p) => /^(skills\/(modern-web-guidance|chrome-extensions)\/)?NOTICE[^/]*$/i.test(p));
gate("no upstream NOTICE", notices.length === 0, notices.length ? notices.join(", ") : "none");

const failed = gates.filter((g) => !g.ok);
const gateTable = ["| Gate | Result |", "| --- | --- |", ...gates.map((g) => `| ${g.name} | ${g.ok ? "ok" : "FAIL"}: ${g.detail.replaceAll("|", "\\|")} |`)].join("\n");
if (failed.length > 0) {
  console.error(`bump-mwg: ${failed.length} gate(s) failed. Do not bump to ${version}.`);
  process.exit(1);
}

// 3. The report.
const extFiles = extFilesOf(upstream().paths);
const extAdded = extFiles.filter((f) => !ext.files.includes(f));
const extRemoved = ext.files.filter((f) => !extFiles.includes(f));
// The package of the pin, for the report. With another tarball in its
// place, the report can hide a change. When the registry has no entry for
// the pinned version, the report shows each file of the new package.
const served = Object.hasOwn(registry.versions ?? {}, current);
let a = new Map();
if (served) {
  let previous;
  try {
    previous = pack(current, join(work, "old"));
  } catch (error) {
    stop(`npm cannot pack the pin ${current} for the report: ${String(error.stderr || error.message).trim()}. The checkout did not change.`);
  }
  if (integrityOf(previous.tarball) !== mwg.npm.integrity) {
    stop(`the tarball of the pin ${current} does not have the integrity of upstream/sources.json. The report cannot compare the new package with it. The checkout did not change.`);
  }
  a = filesOf(previous.tarball, current);
}
const b = nextFiles;
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const added = [...b.keys()].filter((f) => !a.has(f)).sort();
const removed = [...a.keys()].filter((f) => !b.has(f)).sort();
const changed = [...b.keys()].filter((f) => a.has(f) && sha(a.get(f)) !== sha(b.get(f))).sort();
const size = (m) => [...m.values()].reduce((sum, buf) => sum + buf.length, 0);
// A file counts as code except when its name ends as the name of a text or of
// an image. So a native program, a script with no suffix and package.json are
// code too.
const code = (f) => !/\.(md|txt|svg|png|jpe?g|gif|webp|avif|ico)$/i.test(f);
const hosts = (m) => {
  const found = new Set();
  for (const [f, buf] of m) if (code(f)) for (const match of buf.toString("utf-8").matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) found.add(match[1].toLowerCase());
  return found;
};
const [hostsA, hostsB] = [hosts(a), hosts(b)];
const newHosts = [...hostsB].filter((h) => !hostsA.has(h)).sort();
const patterns = ["child_process", "spawn(", "exec(", "execSync(", "execFile", "fork(", "fetch(", "http.request", "https.request", "net.connect", "WebSocket", "XMLHttpRequest", "telemetry", "process.env"];
const count = (m, p) => [...m].filter(([f]) => code(f)).reduce((sum, [, buf]) => sum + buf.toString("utf-8").split(p).length - 1, 0);
const grew = patterns.map((p) => [p, count(a, p), count(b, p)]).filter(([, x, y2]) => y2 !== x);
const kb = (n) => `${(n / 1024).toFixed(1)} KiB`;
// A file name of the npm package or of upstream, in the report. The report
// goes into a text block of the job summary, and a line of three backticks
// ends that block. So each backtick is a visible escape, and also each
// character that is not printable ASCII: a letter of another script can look
// like a Latin one.
const named = (f) => logValue(f.replace(/[^ -_a-~]/gu, visible));
// A list of files. Each code file has its name in the line. Of the other
// files, the line shows the first 30 and counts the rest.
const fileLine = (label, files) => {
  if (files.length === 0) return `- ${label}: none`;
  let others = 0;
  const shown = files.filter((f) => code(f) || others++ < 30);
  const rest = files.length - shown.length;
  return `- ${label} (${files.length}): ${shown.map((f) => `\`${named(f)}\``).join(", ")}${rest ? `, and ${rest} more files that are not code` : ""}`;
};
const report = [
  `Package ${pkg} ${current} → ${version}.${served ? "" : ` npm no longer serves ${current}, so this report compares ${version} with nothing: each file is in "Added", and each pattern counts from 0.`} Unpacked size ${kb(size(a))} → ${kb(size(b))} (${size(b) >= size(a) ? "+" : ""}${kb(size(b) - size(a))}). Files ${a.size} → ${b.size}.`,
  "",
  fileLine("Added", added),
  fileLine("Removed", removed),
  fileLine("Changed", changed),
  `- New hosts in code: ${newHosts.length ? newHosts.map((h) => `\`${h}\``).join(", ") : "none"}`,
  "- Code: each file that is not .md, .txt or an image",
  "",
  "| Pattern in code | Before | After |",
  "| --- | --- | --- |",
  ...(grew.length ? grew.map(([p, x, y2]) => `| \`${p}\` | ${x} | ${y2} |`) : ["| no change in any pattern | | |"]),
].join("\n");

// Writes a text and waits until stdout has it.
const written = (text) => new Promise((done, failed) => process.stdout.write(text, (error) => (error ? failed(error) : done())));

// The gate table and the report go to the log and the job summary. They are
// public data of the npm package. Upstream does not change SKILL.md in each
// release, and the body of a bump pull request then sends the reader to this
// report. The last line must be true for that case too.
const sameSkillNote = "This script does not compare that file. When it is the same in the two versions, the compare page does not list it. Then the required review is the review of this report.";
console.log(`\n${gateTable}\n\nThe skill version is \`${logValue(wanted)}\`. chrome-extensions files: ${extAdded.length} added${extAdded.length ? ` (${extAdded.map(named).join(", ")})` : ""}, ${extRemoved.length} removed${extRemoved.length ? ` (${extRemoved.map(named).join(", ")})` : ""}.\n`);
// A stop after this ends the process, and a pipe can still have a part of a
// long report then. So the script waits until the report is out.
await written(`${report}\n\nBefore the bump merges, a person must read the whole upstream SKILL.md diff: ${reviewUrl(mwg.commit, commit)}\n${sameSkillNote}\n`);

// 4. The build. It comes after the report, because the transform can refuse
// the new upstream text. A person then changes the transform and the pin in
// one pull request, and its review needs this report.
const change = opt.checkOnly ? null : build(integrity, wanted);

// 5. The clone.
change?.();
if (opt.out) {
  mkdirSync(opt.out, { recursive: true });
  for (const [name, value] of Object.entries({ commit, integrity, version })) writeFileSync(join(opt.out, name), `${value}\n`);
}
