// The release rules and the gate policies of bump-mwg.mjs, in functions that
// the tests can call.
// - The org rule: a release must be at least 14 days old. The cooldown can be
//   longer, never shorter.
// - Forward only: never a version older than the pin, also when a person
//   names the version.
// - The age of a version comes only from a valid npm time (publishTime).

import { createHash } from "node:crypto";
import { posix } from "node:path";

export const MIN_AGE_DAYS = 14;
export const DAY = 24 * 60 * 60 * 1000;

const parse = (v) => v.split(".").map(Number);
export const compareVersions = (a, b) => {
  const [x, y] = [parse(a), parse(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

// The time of an npm time value in milliseconds, or NaN. npm gives a full ISO
// time in UTC. Date.parse also reads "0", "2026-12" and "2026-11-31", so the
// value must be the same after a round trip.
export function publishTime(value) {
  const time = new Date(value);
  return !Number.isNaN(time.getTime()) && time.toISOString() === value ? time.getTime() : NaN;
}

// times: {version: ISO date} from the npm registry. versions: the
// `versions` object of the registry document. npm keeps a time for a version
// that was unpublished, so only a version in `versions` counts, and not one
// that is deprecated. tags: Set or Map of the versions that have a vX.Y.Z
// tag upstream. Returns {version, notes} for a bump, or {skip: message,
// notes} when there is nothing to do; notes names each newer version with no
// valid npm time. Throws when the registry gives no times, when the named
// version breaks a rule, or when the age of the pin decides and npm gives no
// valid time for it.
export function pickVersion({ times, versions, tags, current, requested = null, cooldown = MIN_AGE_DAYS, minInterval = 28, force = false, now = Date.now() }) {
  if (!(cooldown >= MIN_AGE_DAYS)) throw new Error(`the cooldown must be ${MIN_AGE_DAYS} days or more (org rule)`);
  if (!versions || typeof versions !== "object") throw new Error("the registry has no versions");
  if (Object.keys(times ?? {}).length === 0) throw new Error("the registry has no publish times");
  const live = (v) => Object.hasOwn(versions, v) && !versions[v]?.deprecated;
  const invalid = (v) => Number.isNaN(publishTime(times[v])) && `npm gives no valid publish time for modern-web-guidance@${v}: ${JSON.stringify(times[v])}`;
  const eligible = (v) => publishTime(times[v]) + cooldown * DAY;
  const notes = [];
  const semver = (v) => /^\d+\.\d+\.\d+$/.test(v);
  if (requested) {
    if (!semver(requested)) throw new Error(`bad version ${requested}`);
    if (compareVersions(requested, current) < 0) throw new Error(`${requested} is older than the pinned version ${current}. The bump goes forward only.`);
    if (compareVersions(requested, current) === 0) return { skip: `${requested} is already the pinned version.`, notes };
    if (!times[requested] || !live(requested)) throw new Error(`npm has no version ${requested}, or it is deprecated`);
    if (!tags.has(requested)) throw new Error(`upstream has no tag v${requested}`);
    if (invalid(requested)) throw new Error(invalid(requested));
    if (!(now >= eligible(requested))) {
      throw new Error(`modern-web-guidance@${requested} is not eligible before ${new Date(eligible(requested)).toISOString()}: npm published it at ${times[requested]}, and the cooldown is ${cooldown} days`);
    }
    return { version: requested, notes };
  }
  const ready = Object.keys(times)
    .filter((v) => semver(v) && live(v) && compareVersions(v, current) > 0 && tags.has(v))
    .filter((v) => {
      if (invalid(v)) notes.push(`${invalid(v)}. The bump does not pick it.`);
      return now >= eligible(v);
    })
    .sort(compareVersions);
  const version = ready.pop();
  if (!version) return { skip: `No release of modern-web-guidance after ${current} is ${cooldown} days old and has a tag.`, notes };
  if (!force && invalid(current)) throw new Error(invalid(current));
  if (!force && now < publishTime(times[current]) + minInterval * DAY) {
    const age = Math.floor((now - publishTime(times[current])) / DAY);
    return { skip: `${version} is ready, but the pin ${current} is ${age} days old. The bump waits until ${minInterval} days. Use --force to bump now.`, notes };
  }
  return { version, notes };
}

// The gates that need only the registry metadata of the version: the kinds
// of dependencies and the scripts that it has. It may have none of either.
// bump-mwg.mjs runs them in the gates job, and again with --apply-only
// (metadataProblems, a list of problems) in the job with the App key.
// bundleDependencies can also be `true`.
export const dependencyKinds = (meta) =>
  ["dependencies", "optionalDependencies", "peerDependencies", "bundleDependencies", "bundledDependencies"]
    .filter((key) => meta?.[key] === true || Object.keys(meta?.[key] ?? {}).length > 0);
export const scriptNames = (meta) => Object.keys(meta?.scripts ?? {});
export function metadataProblems(meta) {
  const problems = [];
  const [deps, scripts] = [dependencyKinds(meta), scriptNames(meta)];
  if (deps.length) problems.push(`has ${deps.join(", ")}`);
  if (scripts.length) problems.push(`has the scripts ${scripts.join(", ")}`);
  return problems;
}

// The same rules for the tarball. The publisher sends the registry metadata
// apart from the tarball, and npm does not compare the two. npm also runs
// node-gyp for a package with a binding.gyp file when no metadata names a
// script. A name counts in each letter case, as on the disk of macOS and
// Windows.
//
// files: Map path -> Buffer (lib/tarball.mjs). Returns three lists of
// problems: dependencies, scripts and manifest. For no manifest problem,
// package.json must give the name, the version and the commands (bin) that
// npm gives.
export function tarballProblems(meta, files) {
  let own = null;
  try {
    own = JSON.parse(files.get("package.json").toString("utf-8"));
  } catch {
    // The manifest list below says it.
  }
  const names = [...files.keys()].map((file) => file.toLowerCase());
  const dependencies = dependencyKinds(own).map((kind) => `${kind} in package.json`);
  if (names.some((name) => name.split("/").includes("node_modules"))) dependencies.push("a node_modules folder");
  if (names.includes("npm-shrinkwrap.json")) dependencies.push("npm-shrinkwrap.json");
  const scripts = scriptNames(own).map((name) => `the script ${name} in package.json`);
  if (names.includes("binding.gyp")) scripts.push("binding.gyp");
  if (!own || typeof own !== "object" || Array.isArray(own)) return { dependencies, scripts, manifest: ["the tarball has no package.json that is a JSON object"] };
  const bin = (from) => {
    const commands = typeof from?.bin === "string" ? { [from.name]: from.bin } : from?.bin ?? {};
    return JSON.stringify(Object.entries(commands).map(([name, path]) => [name, posix.join("/", String(path))]).sort());
  };
  const manifest = [["name", own.name, meta?.name], ["version", own.version, meta?.version], ["bin", bin(own), bin(meta)]]
    .filter(([, have, want]) => have !== want)
    .map(([key, have, want]) => `${key} is ${have} in package.json and ${want} in the npm metadata`);
  return { dependencies, scripts, manifest };
}

// The upstream SKILL.md diff that a person must read before a bump merges.
// Two dots compare the two commits directly, not from their merge base.
// GitHub gives each file of the page the anchor "diff-" and the sha256 of
// its path.
export function reviewUrl(from, to) {
  const anchor = createHash("sha256").update("skills/modern-web-guidance/SKILL.md").digest("hex");
  return `https://github.com/GoogleChrome/modern-web-guidance/compare/${from}..${to}#diff-${anchor}`;
}

// The publish job gets the version, the upstream commit of its tag and the
// npm integrity from the gates job, which ran the gates. It reads the tag
// and the registry again; each value must be the one that the gates checked.
// Returns a list of problems.
export function preparedProblems({ version, tagCommit, integrity, preparedCommit, preparedIntegrity }) {
  const problems = [];
  if (!/^[0-9a-f]{40}$/.test(preparedCommit ?? "") || tagCommit !== preparedCommit) {
    problems.push(`the tag v${version} names ${tagCommit} now, but the gates job checked ${preparedCommit}`);
  }
  if (!/^sha512-[A-Za-z0-9+/]+=*$/.test(preparedIntegrity ?? "") || integrity !== preparedIntegrity) {
    problems.push(`npm gives the integrity ${integrity} for ${version} now, but the gates job checked ${preparedIntegrity}`);
  }
  return problems;
}

// What the bump ships comes from the upstream git commit of the tag
// (sync-upstream.mjs pull), but the gates check the npm tarball. Each shipped
// file must be in the tarball with the same bytes, so that the gates and the
// 14-day age of the npm version cover it. gitFiles: Map upstream path ->
// Buffer; tarFiles: Map tarball path -> Buffer. Returns a list of problems.
export function shippedProblems(gitFiles, tarFiles) {
  const problems = [];
  for (const [path, data] of gitFiles) {
    const packed = tarFiles.get(path);
    if (!packed) problems.push(`${path} of the upstream commit is not in the npm package`);
    else if (!packed.equals(data)) problems.push(`${path} of the upstream commit differs from the npm package`);
  }
  if (gitFiles.size === 0) problems.push("no shipped file to compare");
  return problems;
}

// The org rule for the shipped content too: the upstream commit of the tag
// must be at least COOLDOWN days old (its committer date). A tag that moves
// to a new commit fails here even when the npm version is old.
export function commitAgeProblems({ committed, now = Date.now(), cooldown = MIN_AGE_DAYS }) {
  if (!(cooldown >= MIN_AGE_DAYS)) throw new Error(`the cooldown must be ${MIN_AGE_DAYS} days or more (org rule)`);
  if (!Number.isFinite(committed)) return ["cannot read the date of the upstream commit"];
  const age = (now - committed) / DAY;
  return age >= cooldown ? [] : [`the upstream commit is ${Math.max(0, age).toFixed(1)} days old, less than the cooldown of ${cooldown} days`];
}

// The structured output of `npm audit signatures --json` ({invalid,
// missing}) in a project with only the package. ok: npm exited with 0.
// Each invalid or missing signature is a problem, and so is output that is
// not that JSON.
export function npmAuditProblems(ok, out) {
  let audit;
  try {
    audit = JSON.parse(out);
  } catch {
    return [`npm audit signatures gave no JSON: ${String(out).trim().split("\n").join(" ").slice(0, 200)}`];
  }
  const problems = [];
  if (!ok) problems.push("npm audit signatures failed");
  if (!Array.isArray(audit?.invalid) || !Array.isArray(audit?.missing)) problems.push("npm audit signatures gave no invalid and missing lists");
  else {
    if (audit.invalid.length) problems.push(`invalid: ${audit.invalid.map((e) => `${e.name}@${e.version}`).join(", ")}`);
    if (audit.missing.length) problems.push(`missing: ${audit.missing.map((e) => `${e.name}@${e.version}`).join(", ")}`);
  }
  return problems;
}

// The report of `npm audit --json` in the same project. ok: npm exited with
// 0. Each advisory is a problem. So is each answer that is not a complete
// report with no advisory, for example an error of the registry: then no one
// knows if the release has an advisory.
export function advisoryProblems(ok, out) {
  let report;
  try {
    report = JSON.parse(out);
  } catch {
    return [`npm audit gave no JSON: ${String(out).trim().slice(0, 200)}`];
  }
  const found = report?.vulnerabilities;
  const total = report?.metadata?.vulnerabilities?.total;
  if (report?.auditReportVersion !== 2 || !found || typeof found !== "object" || Array.isArray(found)) {
    return [`npm audit gave no report of version 2: ${String(report?.message ?? report?.error?.summary ?? "no message").slice(0, 200)}`];
  }
  const problems = Object.entries(found).map(([name, entry]) => {
    const urls = (Array.isArray(entry?.via) ? entry.via : []).map((via) => via?.url).filter(Boolean);
    return `npm gives an advisory for ${name}: ${[entry?.severity ?? "no severity", ...urls].join(", ")}`;
  });
  if (problems.length === 0 && total !== 0) problems.push(`npm audit lists no advisory, but its total is ${total}`);
  if (problems.length === 0 && !ok) problems.push("npm audit failed");
  return problems;
}

// The provenance policy, on what `gh attestation verify --format json`
// printed after it verified the bundle against the packed tarball (the
// signature, the certificate chain, the transparency log and the subject
// digest). Only those verified values count, never a second read of the
// attestation. want: {name: "pkg:npm/NAME@VERSION", digest: sha512 hex of
// the packed tarball, repository: "https://github.com/OWNER/REPO",
// workflow: ".github/workflows/FILE", ref: "refs/heads/BRANCH"}. The ref is
// the one of the publish run: another branch of the same repository can have
// another content of the workflow file.
export function provenanceProblems(results, want) {
  if (!Array.isArray(results) || results.length !== 1) return [`expected one verified attestation, got ${Array.isArray(results) ? results.length : "none"}`];
  const result = results[0]?.verificationResult ?? {};
  const statement = result.statement ?? {};
  const cert = result.signature?.certificate ?? {};
  const flow = statement.predicate?.buildDefinition?.externalParameters?.workflow ?? {};
  const signer = `${want.repository}/${want.workflow}@${want.ref}`;
  const problems = [];
  if (statement.predicateType !== "https://slsa.dev/provenance/v1") problems.push(`predicate type ${statement.predicateType}`);
  const subjects = Array.isArray(statement.subject) ? statement.subject : [];
  if (subjects.length !== 1) problems.push(`${subjects.length} subjects, not 1`);
  if (subjects[0]?.name !== want.name) problems.push(`subject ${subjects[0]?.name}`);
  if (!/^[0-9a-f]{128}$/.test(want.digest ?? "") || subjects[0]?.digest?.sha512 !== want.digest) problems.push("the subject digest is not the sha512 of the packed tarball");
  if (flow.repository !== want.repository) problems.push(`repository ${flow.repository}`);
  if (flow.path !== want.workflow) problems.push(`workflow ${flow.path}`);
  if (!want.ref || flow.ref !== want.ref) problems.push(`workflow ref ${flow.ref}`);
  if (cert.sourceRepositoryURI !== want.repository) problems.push(`certificate repository ${cert.sourceRepositoryURI}`);
  if (cert.sourceRepositoryRef !== want.ref) problems.push(`certificate ref ${cert.sourceRepositoryRef}`);
  if (cert.subjectAlternativeName !== signer) problems.push(`certificate ${cert.subjectAlternativeName || "missing"}`);
  if (cert.buildSignerURI !== signer) problems.push(`build signer ${cert.buildSignerURI || "missing"}`);
  return problems;
}
