#!/usr/bin/env node
// Bump the modern-web-guidance and chrome-extensions skills to a newer
// release of GoogleChrome/modern-web-guidance, after static checks of its npm
// package. The script never runs the package: it reads npm metadata, the
// provenance attestation and the files in the tarball.
//
// 1. Pick the release: the highest vX.Y.Z tag upstream whose npm version is
//    at least --cooldown days old (default and minimum 14, the org rule).
//    With no --force, skip the bump while the pinned version is less than
//    --min-interval days old (default 28). The age of a version counts from
//    its npm publish time, so the interval does not count from the last
//    bump. With --version, the script does not wait for the interval.
// 2. Gates. Each must pass:
//    - npm view: no dependencies of any kind and no scripts
//    - the tarball has the sha512 that npm gives as dist.integrity
//    - npm audit signatures verifies the registry signature and the
//      attestation, in a scratch project that installs with --ignore-scripts
//    - the SLSA provenance names the tarball digest, the repository
//      GoogleChrome/modern-web-guidance-src and .github/workflows/publish.yml,
//      and the signing certificate names the same workflow
//    - skill-version.txt in the tarball equals --skill-version in SKILL.md
//    - upstream has no NOTICE file at the root or in the two skill folders
// 3. Build both skills in a scratch folder with sync-upstream.mjs stage (the
//    transform makes the local changes).
// 4. Write the files that publish-pr.sh reads to --out: title, message and
//    body.md, with a static report of what changed in the npm package. Also
//    version, the new npm version. The body asks for the review of the
//    upstream SKILL.md diff. When SKILL.md has the same bytes at the pin and
//    in the new release, the body says so and asks for the review of the
//    report.
// 5. Change the checkout: the two skills in plugins/, upstream/sources.json and
//    the version values in README.md. An error in an earlier step leaves the
//    checkout as it was.
//
// The transform needs its parser: npm ci --ignore-scripts --prefix
// upstream/transforms. The script checks that first.
//
// Usage: node bump-mwg.mjs [--version X.Y.Z] [--cooldown DAYS] [--min-interval DAYS]
//          [--force] [--check-only] [--out DIR]
// --check-only runs the gates for the release and changes nothing.
// Exit status: 0 when done or when there is nothing to bump (then --out has
// no files), 1 when a gate fails or on an error, 2 on bad usage.

import { execFileSync } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { loadParser } from "../upstream/transforms/modern-web-guidance.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = "modern-web-guidance";
const repo = "GoogleChrome/modern-web-guidance";
const srcRepo = "https://github.com/GoogleChrome/modern-web-guidance-src";
const workflow = ".github/workflows/publish.yml";
const day = 24 * 60 * 60 * 1000;

const args = process.argv.slice(2);
const opt = { cooldown: 14, minInterval: 28, force: false, checkOnly: false, version: null, out: null };
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === "--version") opt.version = args[++i];
  else if (arg === "--cooldown") opt.cooldown = Number(args[++i]);
  else if (arg === "--min-interval") opt.minInterval = Number(args[++i]);
  else if (arg === "--force") opt.force = true;
  else if (arg === "--check-only") opt.checkOnly = true;
  else if (arg === "--out") opt.out = args[++i];
  else {
    console.error(`bump-mwg: unknown argument: ${arg}`);
    process.exit(2);
  }
}
if (!(opt.cooldown >= 14) || !(opt.minInterval >= 0) || (opt.version && !/^\d+\.\d+\.\d+$/.test(opt.version))) {
  console.error("bump-mwg: --cooldown must be 14 days or more (org rule), --version must be X.Y.Z");
  process.exit(2);
}
if (!opt.checkOnly) {
  try {
    loadParser();
  } catch (error) {
    console.error(`bump-mwg: ${error.message}`);
    process.exit(1);
  }
}

const run = (cmd, cmdArgs, options = {}) =>
  execFileSync(cmd, cmdArgs, { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], ...options });
const npmJson = (...npmArgs) => JSON.parse(run("npm", [...npmArgs, "--json"]) || "null");
const parse = (v) => v.split(".").map(Number);
const compare = (a, b) => {
  const [x, y] = [parse(a), parse(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};
const work = mkdtempSync(join(tmpdir(), "bump-mwg-"));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));

const sourcesPath = join(root, "upstream", "sources.json");
const sources = JSON.parse(readFileSync(sourcesPath, "utf-8"));
const mwg = sources[pkg];
const ext = sources["chrome-extensions"];
const current = mwg.npm.version;

// 1. The release.
const times = npmJson("view", pkg, "time");
const tags = new Map();
for (const line of run("git", ["ls-remote", "--tags", `https://github.com/${repo}.git`, "refs/tags/v*"]).split("\n")) {
  const [sha, ref] = line.split("\t");
  const match = /^refs\/tags\/v(\d+\.\d+\.\d+)(\^\{\})?$/.exec(ref ?? "");
  if (match && (match[2] || !tags.has(match[1]))) tags.set(match[1], sha);
}
const now = Date.now();
function stop(message) {
  console.error(`bump-mwg: ${message}`);
  process.exit(1);
}
// The publish time of a version, or NaN. npm gives a full ISO time in UTC.
// Date.parse also reads "0", "2026-12" and "2026-11-31", so the time must be
// the same after a round trip.
function published(v) {
  const time = new Date(times[v]);
  return !Number.isNaN(time.getTime()) && time.toISOString() === times[v] ? time.getTime() : NaN;
}
const invalid = (v) => Number.isNaN(published(v)) && `npm gives no valid publish time for ${pkg}@${v}: ${JSON.stringify(times[v])}`;
const eligible = (v) => published(v) + opt.cooldown * day;
const age = (v) => Math.floor((now - published(v)) / day);
let version = opt.version;
if (!version) {
  const ready = Object.keys(times)
    .filter((v) => /^\d+\.\d+\.\d+$/.test(v) && compare(v, current) > 0 && tags.has(v))
    .filter((v) => {
      if (invalid(v)) console.log(`${invalid(v)}. The bump does not pick it.`);
      return now >= eligible(v);
    })
    .sort(compare);
  version = ready.pop();
  if (!version) {
    console.log(`No release of ${pkg} after ${current} is ${opt.cooldown} days old and has a tag.`);
    process.exit(0);
  }
  if (!opt.force && invalid(current)) stop(invalid(current));
  if (!opt.force && now < published(current) + opt.minInterval * day) {
    console.log(`${version} is ready, but the pin ${current} is ${age(current)} days old. The bump waits until ${opt.minInterval} days. Use --force to bump now.`);
    process.exit(0);
  }
}
if (!times[version]) stop(`npm has no ${pkg}@${version}`);
if (!tags.has(version)) stop(`${repo} has no tag v${version}`);
if (invalid(version)) stop(invalid(version));
if (now < eligible(version)) stop(`${pkg}@${version} is not eligible before ${new Date(eligible(version)).toISOString()}: npm published it at ${times[version]}, and the cooldown is ${opt.cooldown} days`);
const commit = tags.get(version);
console.log(`Release: ${pkg}@${version}, v${version} = ${commit}, published ${times[version]}`);

// 2. Gates.
const gates = [];
const gate = (name, ok, detail) => {
  gates.push({ name, ok, detail });
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${detail}`);
};

const meta = npmJson("view", `${pkg}@${version}`);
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
let audit;
try {
  audit = { ok: true, out: run("npm", ["audit", "signatures"], { cwd: project }) };
} catch (error) {
  audit = { ok: false, out: `${error.stdout}${error.stderr}` };
}
const verified = /1 package has a verified attestation/.test(audit.out) && /1 package has a verified registry signature/.test(audit.out);
gate("npm audit signatures", audit.ok && verified, audit.ok && verified ? "registry signature and attestation verified" : audit.out.trim().split("\n").join(" "));

const attestations = await (await fetch(meta.dist?.attestations?.url ?? "https://registry.npmjs.org/-/npm/v1/attestations/none")).json().catch(() => ({}));
const slsa = (attestations.attestations ?? []).find((a) => a.predicateType === "https://slsa.dev/provenance/v1");
let provenance = "no SLSA provenance";
let provenanceOk = false;
if (slsa) {
  const statement = JSON.parse(Buffer.from(slsa.bundle.dsseEnvelope.payload, "base64").toString("utf-8"));
  const subject = statement.subject?.[0];
  const digest = Buffer.from(integrity.slice(7), "base64").toString("hex");
  const flow = statement.predicate?.buildDefinition?.externalParameters?.workflow ?? {};
  const material = slsa.bundle.verificationMaterial ?? {};
  const raw = material.certificate?.rawBytes ?? material.x509CertificateChain?.certificates?.[0]?.rawBytes;
  const san = raw ? new X509Certificate(Buffer.from(raw, "base64")).subjectAltName ?? "" : "";
  const wantSan = `URI:${srcRepo}/${workflow}@`;
  const problems = [];
  if (subject?.name !== `pkg:npm/${pkg}@${version}`) problems.push(`subject ${subject?.name}`);
  if (subject?.digest?.sha512 !== digest) problems.push("subject digest is not the tarball");
  if (flow.repository !== srcRepo) problems.push(`repository ${flow.repository}`);
  if (flow.path !== workflow) problems.push(`workflow ${flow.path}`);
  if (!san.startsWith(wantSan)) problems.push(`certificate ${san || "missing"}`);
  provenanceOk = problems.length === 0;
  provenance = provenanceOk ? `${flow.repository} ${flow.path} ${flow.ref}` : problems.join(", ");
}
gate("provenance", provenanceOk, provenance);

// The upstream SKILL.md at a commit. Step 4 compares the bytes of the new one
// with the bytes at the pin. The text is the text that Response.text() gives.
const skillAt = async (at) => Buffer.from(await (await fetch(`https://raw.githubusercontent.com/${repo}/${at}/skills/modern-web-guidance/SKILL.md`)).arrayBuffer());
const upstreamBytes = await skillAt(commit);
const upstreamSkill = new TextDecoder().decode(upstreamBytes);
const wanted = /--skill-version (\S+)/.exec(upstreamSkill)?.[1];
const shipped = readFileSync(join(next.files, "skills", "modern-web-guidance", "skill-version.txt"), "utf-8").trim();
gate("skill version", Boolean(wanted) && wanted === shipped, `SKILL.md ${wanted}, tarball ${shipped}`);

// Only the trees: a blob-free fetch of the commit lists every path.
const tree = join(work, "tree");
run("git", ["init", "-q", tree]);
run("git", ["-C", tree, "fetch", "-q", "--depth", "1", "--filter=blob:none", `https://github.com/${repo}.git`, commit]);
const paths = run("git", ["-C", tree, "ls-tree", "-r", "--name-only", commit]).split("\n").filter(Boolean);
const notices = paths.filter((p) => /^(skills\/(modern-web-guidance|chrome-extensions)\/)?NOTICE[^/]*$/i.test(p));
gate("no upstream NOTICE", notices.length === 0, notices.length ? notices.join(", ") : "none");

const failed = gates.filter((g) => !g.ok);
const gateTable = ["| Gate | Result |", "| --- | --- |", ...gates.map((g) => `| ${g.name} | ${g.ok ? "ok" : "FAIL"}: ${g.detail.replaceAll("|", "\\|")} |`)].join("\n");
if (failed.length > 0) {
  console.error(`bump-mwg: ${failed.length} gate(s) failed. Do not bump to ${version}.`);
  process.exit(1);
}
if (opt.checkOnly) process.exit(0);

// 3. The change, in the scratch folder.
const old = { version: current, commit: mwg.commit, integrity: mwg.npm.integrity };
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
const extPrefix = "skills/chrome-extensions/";
const extFiles = paths.filter((p) => p.startsWith(extPrefix)).map((p) => p.slice(extPrefix.length)).sort();
const extAdded = extFiles.filter((f) => !ext.files.includes(f));
const extRemoved = ext.files.filter((f) => !extFiles.includes(f));
sources[pkg] = { ...mwg, commit, release: `v${version}`, npm: { ...mwg.npm, version, integrity, published: times[version] } };
sources["chrome-extensions"] = { ...ext, commit, release: `v${version}`, files: extFiles };
const stage = join(work, "stage");
mkdirSync(stage);
writeFileSync(join(stage, "sources.json"), JSON.stringify(sources));
try {
  run("node", [join(root, "scripts", "sync-upstream.mjs"), "stage", stage, pkg, "chrome-extensions"]);
} catch (error) {
  console.error(`${error.stderr}bump-mwg: the build of v${version} failed. The checkout did not change.`);
  process.exit(1);
}

// 4. The report and the texts.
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
// Two dots compare the two versions directly, not from their merge base.
// GitHub gives each file of the page the anchor "diff-" and the sha256 of its
// path. The page has that anchor only when the file changed.
const compared = `https://github.com/${repo}/compare/${old.commit}..${commit}`;
const skillDiff = `${compared}#diff-${sha("skills/modern-web-guidance/SKILL.md")}`;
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

if (opt.out) {
  // Upstream does not change SKILL.md in each release. The body says so only
  // when the file at the pin has the bytes of the new file, which the gates
  // read. An error gives the text for a file that changed, which asks for
  // more.
  let sameSkill = false;
  try {
    sameSkill = (await skillAt(old.commit)).equals(upstreamBytes);
  } catch (error) {
    console.log(`The script cannot read the upstream SKILL.md of v${old.version} (${error.message}). The body asks for the review of its diff.`);
  }
  const review = sameSkill
    ? `**The upstream \`SKILL.md\` is the same in v${old.version} and v${version}, byte for byte.** The script read the file at the two commits and compared the bytes. Thus this bump has no upstream \`SKILL.md\` diff to read, and the [compare of the two versions](${compared}) has no entry for that file. **Required before the merge: a person reads the package report below.**`
    : `**Required before the merge: a person reads the whole [upstream SKILL.md diff from v${old.version} to v${version}](${skillDiff}).** The SKILL.md diff of this pull request is not enough, because it cannot show upstream text that the transform replaces. The checks of the transform are a tripwire and do not replace this review. Also read the package report below.`;
  mkdirSync(opt.out, { recursive: true });
  const title = `chore: update modern-web-guidance to v${version}`;
  writeFileSync(join(opt.out, "title"), `${title}\n`);
  writeFileSync(join(opt.out, "version"), `${version}\n`);
  writeFileSync(
    join(opt.out, "message"),
    [
      title,
      "",
      `Update the modern-web-guidance and chrome-extensions skills from`,
      `${repo} v${old.version} to v${version} (${commit.slice(0, 12)}).`,
      `The npm package passed the static gates of scripts/bump-mwg.mjs.`,
      extAdded.length || extRemoved.length ? `\nchrome-extensions files: ${extAdded.length} added, ${extRemoved.length} removed.` : "",
    ].join("\n").trim() + "\n",
  );
  writeFileSync(
    join(opt.out, "body.md"),
    `### Description
Update \`modern-web-guidance\` and \`chrome-extensions\` from [v${old.version}](https://github.com/${repo}/releases/tag/v${old.version}) to [v${version}](https://github.com/${repo}/releases/tag/v${version}) (\`${commit.slice(0, 12)}\`, [diff](https://github.com/${repo}/compare/${old.commit.slice(0, 12)}...${commit.slice(0, 12)})). npm published ${version} on ${times[version].slice(0, 10)}, ${age(version)} days ago. The skill version is \`${wanted}\`, so the 60-day limit is ${until}.

The transform \`upstream/transforms/modern-web-guidance.mjs\` made the local changes. chrome-extensions files: ${extAdded.length} added${extAdded.length ? ` (${extAdded.map((f) => `\`${f}\``).join(", ")})` : ""}, ${extRemoved.length} removed${extRemoved.length ? ` (${extRemoved.map((f) => `\`${f}\``).join(", ")})` : ""}.

${review} After the merge, "Release after a bump" names the next patch release and tries to push its tag. The ruleset "Only admins create release tags" refuses that push, so the job fails, and its job summary gives the commands. An organisation admin makes the tag by hand. The tag starts "Release". The release starts "Update consumers", which opens the update pull requests in the consumers when the App of the skills bot is set up.

**Until #18 merges, do not take the gate table and the package report of this pull request as proof.** They are text that the script printed, with these limits. No gate binds the upstream git tag to the npm tarball that the gates examine. The provenance row prints the ref and does not check it. No gate reads the \`deprecated\` field or the advisories of the release. The report gives file names from the tarball with no escape.

### Referenced Issue
None.

### Type of Change
- [ ] Bug fix
- [ ] New feature / Infrastructure addition
- [ ] Documentation update

None of these: this is a dependency update.

### Breaking Changes
- [ ] **No**, this change is fully backwards-compatible and safe to deploy independently.
- [x] **Yes**, this change requires downstream updates, manual intervention, or downtime (explain below).

After the merge, an organisation admin must make the release tag by hand, as the Description tells. When the App of the skills bot is not set up, a person must also update each consumer by hand, as the README section "Update a repository" tells.

### Validation
Static gates on the npm package. The script did not run the package.

${gateTable}

\`scripts/bump-mwg.mjs\` wrote this text before the checks \`check-repo.mjs\`, \`sync-upstream.mjs verify\` and \`self-test.sh\`. The bump workflow runs them after the script, and opens no pull request when one of them fails. A person who bumps on a computer runs them before the commit. CI runs them again on this pull request.

### Additional Context / Visuals
${report}
`,
  );
}
// 5. The checkout.
for (const name of [pkg, "chrome-extensions"]) {
  const path = join("plugins", sources[name].plugin, "skills", name);
  rmSync(join(root, path), { recursive: true, force: true });
  cpSync(join(stage, path), join(root, path), { recursive: true });
}
cpSync(join(stage, "sources.json"), sourcesPath);
writeFileSync(readmePath, readme);
console.log(report);
