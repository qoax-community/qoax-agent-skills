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
//    npm lets a publisher unpublish a version in its first 72 hours. The
//    bump goes forward only: never to a version older than the pin, also
//    with --version. With no --force, skip the bump while the pinned version
//    is less than --min-interval days old (default 28). lib/release-age.mjs
//    has these rules.
// 2. Gates. Each must pass:
//    - npm view: no dependencies of any kind and no scripts
//    - the tarball has the sha512 that npm gives as dist.integrity
//    - npm audit signatures --json verifies the registry signature and the
//      attestation, in a scratch project that installs with --ignore-scripts:
//      no invalid and no missing signature
//    - provenance: gh attestation verify checks the SLSA bundle of the
//      registry against the packed tarball (sha512), the source repository
//      GoogleChrome/modern-web-guidance-src and the signer workflow
//      .github/workflows/publish.yml. The policy (lib/release-age.mjs
//      provenanceProblems) reads only what that verifier printed: one
//      subject, with the name of the package and the sha512 of the packed
//      tarball, and the workflow in the statement and in the certificate
//    - skill-version.txt in the tarball equals --skill-version in SKILL.md
//    - upstream has no NOTICE file at the root or in the two skill folders
//    - shipped content: the bump copies the files of the two skills and the
//      licence from the upstream git commit of the tag, not from the
//      tarball. Each of them must be a regular file and must be in the
//      tarball with the same bytes, so that these gates and the age of the
//      npm version cover what ships (lib/tarball.mjs reads the tarball as
//      data, lib/release-age.mjs shippedProblems compares)
//    - the upstream commit is at least --cooldown days old too, so that a tag
//      moved to a new commit fails
// 3. Write the release, the commit and the npm data to upstream/sources.json,
//    run sync-upstream.mjs pull for both skills (the transform makes the local
//    changes), and change the version values in README.md.
// 4. Print a static report of what changed in the npm package. With --out,
//    write three files to DIR: version (the new npm version), commit (the
//    upstream commit of its tag) and integrity (the sha512 that the gates
//    checked). The publish job reads only these values. It writes the pull
//    request text itself.
//
// Usage: node bump-mwg.mjs [--root DIR] [--version X.Y.Z] [--cooldown DAYS]
//          [--min-interval DAYS] [--force] [--check-only] [--out DIR]
//        node bump-mwg.mjs [--root DIR] --apply-only --version X.Y.Z
//          --commit SHA --integrity sha512-...
// --root is the clone of this repository to change (default: the
//   repository of the script). The bot runs a pinned copy of the scripts on
//   a clone of main.
// --check-only runs the gates for the release and changes nothing.
// --apply-only checks the release rules again and the gates that need only
//   the registry metadata (no dependencies, no scripts), and makes the change
//   of step 3, with no other gate, no report and no npm command. It reads
//   the npm registry with fetch. The tag of the version must still name
//   --commit, and npm must still give --integrity: the values that the
//   gates job checked. It also downloads the tarball (fetch, sha512 must be
//   --integrity), and checks the shipped content and the commit age as
//   above. The publish job, which has the App key, runs it after the gates
//   job ran the gates.
// Both modes need the shape that the bump knows: both sources from
// GoogleChrome/modern-web-guidance at skills/NAME, in the plugin NAME, the
// licence /LICENSE, the transform "modern-web-guidance" and no patches. sources.json comes from a
// clone of main, so the bump checks it.
// Exit status: 0 when done or when there is nothing to bump (then --out has
// no files), 1 when a gate fails or on an error, 2 on bad usage.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
  MIN_AGE_DAYS,
  commitAgeProblems,
  compareVersions as compare,
  metadataProblems,
  npmAuditProblems,
  pickVersion,
  preparedProblems,
  provenanceProblems,
  shippedProblems,
} from "./lib/release-age.mjs";
import { checkDestination } from "./lib/safe-paths.mjs";
import { readTgz } from "./lib/tarball.mjs";

const codeRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = "modern-web-guidance";
const repo = "GoogleChrome/modern-web-guidance";
const srcRepo = "https://github.com/GoogleChrome/modern-web-guidance-src";
const workflow = ".github/workflows/publish.yml";
const day = 24 * 60 * 60 * 1000;

const args = process.argv.slice(2);
const opt = { root: codeRoot, cooldown: MIN_AGE_DAYS, minInterval: 28, force: false, checkOnly: false, applyOnly: false, version: null, commit: null, integrity: null, out: null };
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === "--root") opt.root = args[++i];
  else if (arg === "--version") opt.version = args[++i];
  else if (arg === "--commit") opt.commit = args[++i];
  else if (arg === "--integrity") opt.integrity = args[++i];
  else if (arg === "--cooldown") opt.cooldown = Number(args[++i]);
  else if (arg === "--min-interval") opt.minInterval = Number(args[++i]);
  else if (arg === "--force") opt.force = true;
  else if (arg === "--check-only") opt.checkOnly = true;
  else if (arg === "--apply-only") opt.applyOnly = true;
  else if (arg === "--out") opt.out = args[++i];
  else {
    console.error(`bump-mwg: unknown argument: ${arg}`);
    process.exit(2);
  }
}
if (!(opt.cooldown >= MIN_AGE_DAYS) || !(opt.minInterval >= 0) || (opt.version && !/^\d+\.\d+\.\d+$/.test(opt.version)) ||
  !opt.root || Boolean(opt.applyOnly) !== Boolean(opt.commit) || Boolean(opt.applyOnly) !== Boolean(opt.integrity) ||
  (opt.commit && !/^[0-9a-f]{40}$/.test(opt.commit)) || (opt.integrity && !/^sha512-[A-Za-z0-9+/]+=*$/.test(opt.integrity)) ||
  (opt.applyOnly && (!opt.version || opt.checkOnly || opt.out || opt.force))) {
  console.error(`bump-mwg: --cooldown must be ${MIN_AGE_DAYS} days or more (org rule), --version must be X.Y.Z, and --apply-only needs --version, --commit SHA and --integrity sha512-..., and no --check-only, --out or --force`);
  process.exit(2);
}

const run = (cmd, cmdArgs, options = {}) =>
  execFileSync(cmd, cmdArgs, { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], ...options });
const root = opt.root;
const work = mkdtempSync(join(tmpdir(), "bump-mwg-"));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));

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
  console.error(`bump-mwg: ${error.message}`);
  process.exit(1);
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
    console.error(`bump-mwg: upstream/sources.json: ${name} has an unexpected ${problems.join(", ")}. The bump knows only the plugin ${name}, the transform "modern-web-guidance", no patches and the folder skills/${name}.`);
    process.exit(1);
  }
}
try {
  checkDestinations();
} catch (error) {
  console.error(`bump-mwg: ${error.message}`);
  process.exit(1);
}
if (!/^\d+\.\d+\.\d+$/.test(mwg.npm?.version ?? "")) {
  console.error("bump-mwg: upstream/sources.json has no npm version for modern-web-guidance");
  process.exit(1);
}
const current = mwg.npm.version;

// 1. The release. The registry document has the publish times and the
// metadata of each version, as `npm view` gives them.
const registry = await (await fetch(`https://registry.npmjs.org/${pkg}`, { headers: { Accept: "application/json" } })).json();
const times = registry.time ?? {};
const tags = new Map();
for (const line of run("git", ["ls-remote", "--tags", `https://github.com/${repo}.git`, "refs/tags/v*"]).split("\n")) {
  const [sha, ref] = line.split("\t");
  const match = /^refs\/tags\/v(\d+\.\d+\.\d+)(\^\{\})?$/.exec(ref ?? "");
  if (match && (match[2] || !tags.has(match[1]))) tags.set(match[1], sha);
}
const now = Date.now();
const pick = pickVersion({ times, versions: registry.versions, tags, current, requested: opt.version, cooldown: opt.cooldown, minInterval: opt.minInterval, force: opt.force, now });
if (pick.skip) {
  console.log(`${pkg}: ${pick.skip}`);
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
  for (const line of execFileSync("git", ["-C", dir, "ls-tree", "-r", "-z", commit], { maxBuffer: 256 * 1024 * 1024 }).toString("utf-8").split("\0")) {
    if (line === "") continue;
    const tab = line.indexOf("\t");
    const [mode, , oid] = line.slice(0, tab).split(" ");
    entries.set(line.slice(tab + 1), { mode, oid });
  }
  const blob = (path) => {
    const entry = entries.get(path);
    if (!entry) throw new Error(`upstream has no ${path} at ${commit}`);
    if (entry.mode !== "100644" && entry.mode !== "100755") throw new Error(`${path} is not a regular file upstream (mode ${entry.mode})`);
    return execFileSync("git", ["-C", dir, "cat-file", "blob", entry.oid], { maxBuffer: 256 * 1024 * 1024 });
  };
  const committed = Number(run("git", ["-C", dir, "log", "-1", "--format=%ct", commit]).trim()) * 1000;
  upstreamRepo = { paths: [...entries.keys()], entries, blob, committed };
  return upstreamRepo;
}
const upstreamSkillVersion = () => /--skill-version (\S+)/.exec(upstream().blob(`skills/${pkg}/SKILL.md`).toString("utf-8"))?.[1];
const extPrefix = "skills/chrome-extensions/";
const extFilesOf = (paths) => paths.filter((p) => p.startsWith(extPrefix)).map((p) => p.slice(extPrefix.length)).sort();
// The files that sync-upstream.mjs pull copies from the commit: the listed
// files of modern-web-guidance, each file of chrome-extensions, the licence.
function shippedFiles() {
  const up = upstream();
  const out = new Map();
  for (const file of mwg.files) out.set(`skills/${pkg}/${file}`, up.blob(`skills/${pkg}/${file}`));
  for (const file of extFilesOf(up.paths)) out.set(`${extPrefix}${file}`, up.blob(`${extPrefix}${file}`));
  out.set("LICENSE", up.blob("LICENSE"));
  return out;
}
// Each problem of the shipped content against the tarball, and of the age of
// the commit. A file that is not a regular file upstream is a problem too.
function shippedContentProblems(tarball) {
  let problems;
  try {
    problems = shippedProblems(shippedFiles(), readTgz(tarball));
  } catch (error) {
    problems = [error.message];
  }
  return problems;
}

// 3. The change. The integrity is the npm value: the gate compared it with
// the tarball, and --apply-only reads it from the registry.
function applyChange(integrity, wanted, paths) {
  checkDestinations();
  const old = { version: current, commit: mwg.commit, integrity: mwg.npm.integrity, skillVersion: /--skill-version (\S+)/.exec(readFileSync(join(root, "plugins", pkg, "skills", pkg, "SKILL.md"), "utf-8"))?.[1] };
  // README values. Each must be found, so a reworded README fails here.
  const readmePath = join(root, "README.md");
  let readme = readFileSync(readmePath, "utf-8");
  const skillDate = (value) => /^(\d{4})_(\d\d)_(\d\d)/.exec(value ?? "");
  const [, y, m, d] = skillDate(wanted) ?? [];
  const until = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)) + 60 * day).toISOString().slice(0, 10);
  const replacements = [
    [new RegExp(`(\\| \`(?:modern-web-guidance|chrome-extensions)\` \\|.*\\| )\`${old.commit.slice(0, 7)}\``, "g"), `$1\`${commit.slice(0, 7)}\``, "the commit in the skills table"],
    [new RegExp(old.integrity.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"), "g"), integrity, "the npm integrity"],
    [new RegExp(`(For\\s+)${old.version.replaceAll(".", "\\.")}(,\\s+the\\s+skill\\s+version\\s+starts\\s+with\\s+)\`\\d{4}_\\d\\d_\\d\\d\`(,\\s+so\\s+update\\s+before\\s+)\\d{4}-\\d\\d-\\d\\d`, "g"), `$1${version}$2\`${y}_${m}_${d}\`$3${until}`, "the 60-day sentence"],
    [new RegExp(`(?<=modern-web-guidance@|version\\s+|\`@|integrity\\s+of\\s+)${old.version.replaceAll(".", "\\.")}\\b`, "g"), version, "the pinned version"],
  ];
  for (const [pattern, value, what] of replacements) {
    if (!pattern.test(readme)) throw new Error(`README.md: cannot find ${what}. Change it by hand and fix bump-mwg.mjs.`);
    pattern.lastIndex = 0;
    readme = readme.replace(pattern, value);
  }
  const extFiles = extFilesOf(paths);
  const extAdded = extFiles.filter((f) => !ext.files.includes(f));
  const extRemoved = ext.files.filter((f) => !extFiles.includes(f));
  sources[pkg] = { ...mwg, release: `v${version}`, npm: { ...mwg.npm, version, integrity, published: times[version] } };
  sources["chrome-extensions"] = { ...ext, release: `v${version}`, files: extFiles };
  checkDestinations();
  writeFileSync(sourcesPath, `${JSON.stringify(sources, null, 2)}\n`);
  writeFileSync(readmePath, readme);
  for (const name of [pkg, "chrome-extensions"]) {
    execFileSync(process.execPath, [join(codeRoot, "scripts", "sync-upstream.mjs"), "--root", root, "pull", name, commit], { stdio: ["ignore", "ignore", "inherit"] });
  }
  return { old, extAdded, extRemoved };
}

// 2. Gates.
const gates = [];
const gate = (name, ok, detail) => {
  gates.push({ name, ok, detail });
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${detail}`);
};

const meta = registry.versions?.[version] ?? {};
if (opt.applyOnly) {
  const problems = metadataProblems(meta);
  if (problems.length) throw new Error(`the npm metadata of ${version} ${problems.join(" and ")}`);
  const integrity = meta.dist?.integrity;
  if (!/^sha512-[A-Za-z0-9+/]+=*$/.test(integrity ?? "")) throw new Error(`npm gives no sha512 integrity for ${version}`);
  // The values that the gates job checked must not have changed.
  const changed = preparedProblems({ version, tagCommit: commit, integrity, preparedCommit: opt.commit, preparedIntegrity: opt.integrity });
  if (changed.length) throw new Error(changed.join(", and "));
  // What ships: the commit must be old enough, and each shipped file must be
  // in the tarball that has the checked integrity.
  const age = commitAgeProblems({ committed: upstream().committed, now, cooldown: opt.cooldown });
  if (age.length) throw new Error(age.join(", and "));
  const url = meta.dist?.tarball ?? "";
  if (!url.startsWith(`https://registry.npmjs.org/${pkg}/-/`)) throw new Error(`npm gives the tarball URL ${url}`);
  const tarball = Buffer.from(await (await fetch(url)).arrayBuffer());
  if (`sha512-${createHash("sha512").update(tarball).digest("base64")}` !== opt.integrity) throw new Error("the tarball does not have the integrity that the gates job checked");
  const shipped = shippedContentProblems(tarball);
  if (shipped.length) throw new Error(`the shipped content is not the checked npm package: ${shipped.join("; ")}`);
  const wanted = upstreamSkillVersion();
  if (!wanted) throw new Error("the upstream SKILL.md has no --skill-version");
  applyChange(integrity, wanted, upstream().paths);
  console.log(`Applied ${pkg} ${current} to ${version}.`);
  process.exit(0);
}
const deps = ["dependencies", "optionalDependencies", "peerDependencies", "bundleDependencies", "bundledDependencies"]
  .filter((key) => meta[key] && Object.keys(meta[key]).length > 0);
gate("no dependencies", deps.length === 0, deps.length ? `has ${deps.join(", ")}` : "none");
const scripts = Object.keys(meta.scripts ?? {});
gate("no scripts", scripts.length === 0, scripts.length ? `has ${scripts.join(", ")}` : "none");

function pack(v, dir) {
  mkdirSync(dir, { recursive: true });
  const [{ filename }] = JSON.parse(run("npm", ["pack", "--ignore-scripts", "--json", `${pkg}@${v}`], { cwd: dir }));
  const tgz = join(dir, filename);
  run("tar", ["-xzf", tgz, "-C", dir]);
  return { tgz, files: join(dir, "package") };
}
const next = pack(version, join(work, "new"));
const integrity = `sha512-${createHash("sha512").update(readFileSync(next.tgz)).digest("base64")}`;
gate("tarball integrity", integrity === meta.dist?.integrity, integrity === meta.dist?.integrity ? integrity : `npm gives ${meta.dist?.integrity}, the tarball has ${integrity}`);

const project = join(work, "audit");
mkdirSync(project);
writeFileSync(join(project, "package.json"), '{"name":"audit","version":"0.0.0","private":true}\n');
run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--save-exact", `${pkg}@${version}`], { cwd: project });
// The registry signature and the attestation, as npm verified them. The
// JSON lists each package with an invalid or missing signature.
let audit;
try {
  audit = { ok: true, out: run("npm", ["audit", "signatures", "--json"], { cwd: project }) };
} catch (error) {
  audit = { ok: false, out: `${error.stdout ?? ""}${error.stderr ?? ""}` };
}
const auditProblems = npmAuditProblems(audit.ok, audit.out);
gate("npm audit signatures", auditProblems.length === 0, auditProblems.length ? auditProblems.join("; ") : "no invalid and no missing signature");

// The SLSA provenance. gh attestation verify checks the bundle of the
// registry against the packed tarball: the signature, the certificate, the
// transparency log, the subject digest (sha512), the source repository and
// the signer workflow. The policy reads only what it printed.
const tarballDigest = createHash("sha512").update(readFileSync(next.tgz)).digest("hex");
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
    "--predicate-type", "https://slsa.dev/provenance/v1", "--format", "json",
  ], { env: { ...process.env, GH_PROMPT_DISABLED: "1" } });
  const problems = provenanceProblems(JSON.parse(out), { name: `pkg:npm/${pkg}@${version}`, digest: tarballDigest, repository: srcRepo, workflow });
  provenanceResult = problems.length ? { ok: false, detail: problems.join(", ") } : { ok: true, detail: `${srcRepo} ${workflow}, verified by gh attestation verify` };
} catch (error) {
  provenanceResult = { ok: false, detail: `${error.message} ${error.stderr ?? ""}`.trim().split("\n").join(" ") };
}
gate("provenance", provenanceResult.ok, provenanceResult.detail);

const wanted = upstreamSkillVersion();
const shipped = readFileSync(join(next.files, "skills", "modern-web-guidance", "skill-version.txt"), "utf-8").trim();
gate("skill version", Boolean(wanted) && wanted === shipped, `SKILL.md ${wanted}, tarball ${shipped}`);

const shippedContent = shippedContentProblems(readFileSync(next.tgz));
gate("shipped files are the npm files", shippedContent.length === 0, shippedContent.length ? shippedContent.join("; ") : `${shippedFiles().size} files of the commit, byte for byte in the tarball`);
const commitAge = commitAgeProblems({ committed: upstream().committed, now, cooldown: opt.cooldown });
gate("upstream commit age", commitAge.length === 0, commitAge.length ? commitAge.join("; ") : `committed ${new Date(upstream().committed).toISOString()}`);

const paths = upstream().paths;
const notices = paths.filter((p) => /^(skills\/(modern-web-guidance|chrome-extensions)\/)?NOTICE[^/]*$/i.test(p));
gate("no upstream NOTICE", notices.length === 0, notices.length ? notices.join(", ") : "none");

const failed = gates.filter((g) => !g.ok);
const gateTable = ["| Gate | Result |", "| --- | --- |", ...gates.map((g) => `| ${g.name} | ${g.ok ? "ok" : "FAIL"}: ${g.detail.replaceAll("|", "\\|")} |`)].join("\n");
if (failed.length > 0) {
  console.error(`bump-mwg: ${failed.length} gate(s) failed. Do not bump to ${version}.`);
  process.exit(1);
}
if (opt.checkOnly) process.exit(0);

const { old, extAdded, extRemoved } = applyChange(integrity, wanted, paths);

// 4. The report.
const previous = pack(old.version, join(work, "old"));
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
const a = list(previous.files);
const b = list(next.files);
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const added = [...b.keys()].filter((f) => !a.has(f)).sort();
const removed = [...a.keys()].filter((f) => !b.has(f)).sort();
const changed = [...b.keys()].filter((f) => a.has(f) && sha(a.get(f)) !== sha(b.get(f))).sort();
const size = (m) => [...m.values()].reduce((sum, buf) => sum + buf.length, 0);
const code = (f) => /\.(c|m)?js$/.test(f);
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
const fileLine = (label, files) => (files.length ? `- ${label} (${files.length}): ${files.slice(0, 30).map((f) => `\`${f}\``).join(", ")}${files.length > 30 ? ", …" : ""}` : `- ${label}: none`);
const report = [
  `Package ${pkg} ${old.version} → ${version}. Unpacked size ${kb(size(a))} → ${kb(size(b))} (${size(b) >= size(a) ? "+" : ""}${kb(size(b) - size(a))}). Files ${a.size} → ${b.size}.`,
  "",
  fileLine("Added", added),
  fileLine("Removed", removed),
  fileLine("Changed", changed.filter(code)),
  `- Changed files that are not code: ${changed.filter((f) => !code(f)).length}`,
  `- New hosts in code: ${newHosts.length ? newHosts.map((h) => `\`${h}\``).join(", ") : "none"}`,
  "",
  "| Pattern in code | Before | After |",
  "| --- | --- | --- |",
  ...(grew.length ? grew.map(([p, x, y2]) => `| \`${p}\` | ${x} | ${y2} |`) : ["| no change in any pattern | | |"]),
].join("\n");

// The gate table and the report go to the log and the job summary of the
// gates job. They are public data of the npm package.
console.log(`\n${gateTable}\n\nThe skill version is \`${wanted}\`. chrome-extensions files: ${extAdded.length} added${extAdded.length ? ` (${extAdded.join(", ")})` : ""}, ${extRemoved.length} removed${extRemoved.length ? ` (${extRemoved.join(", ")})` : ""}.\n`);
if (opt.out) {
  mkdirSync(opt.out, { recursive: true });
  writeFileSync(join(opt.out, "version"), `${version}\n`);
  writeFileSync(join(opt.out, "commit"), `${commit}\n`);
  writeFileSync(join(opt.out, "integrity"), `${integrity}\n`);
}
console.log(report);
