// The release rules of bump-mwg.mjs, in one function that the tests can call.
// - The org rule: a release must be at least 14 days old. The cooldown can be
//   longer, never shorter.
// - Forward only: never a version older than the pin, also when a person
//   names the version.

export const MIN_AGE_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

const parse = (v) => v.split(".").map(Number);
export const compareVersions = (a, b) => {
  const [x, y] = [parse(a), parse(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

// times: {version: ISO date} from the npm registry. versions: the
// `versions` object of the registry document. npm keeps a time for a version
// that was unpublished, so only a version in `versions` counts, and not one
// that is deprecated. tags: Set or Map of the versions that have a vX.Y.Z
// tag upstream. Returns {version} for a bump, or {skip: message} when there
// is nothing to do. Throws when the named version breaks a rule.
export function pickVersion({ times, versions, tags, current, requested = null, cooldown = MIN_AGE_DAYS, minInterval = 28, force = false, now = Date.now() }) {
  if (!(cooldown >= MIN_AGE_DAYS)) throw new Error(`the cooldown must be ${MIN_AGE_DAYS} days or more (org rule)`);
  if (!versions || typeof versions !== "object") throw new Error("the registry has no versions");
  const live = (v) => Object.hasOwn(versions, v) && !versions[v]?.deprecated;
  const age = (version) => (now - Date.parse(times[version])) / DAY;
  const semver = (v) => /^\d+\.\d+\.\d+$/.test(v);
  if (requested) {
    if (!semver(requested)) throw new Error(`bad version ${requested}`);
    if (compareVersions(requested, current) < 0) throw new Error(`${requested} is older than the pinned version ${current}. The bump goes forward only.`);
    if (compareVersions(requested, current) === 0) return { skip: `${requested} is already the pinned version.` };
    if (!times[requested] || !live(requested)) throw new Error(`npm has no version ${requested}, or it is deprecated`);
    if (!tags.has(requested)) throw new Error(`upstream has no tag v${requested}`);
    if (!(age(requested) >= cooldown)) {
      throw new Error(`${requested} is ${Math.max(0, age(requested)).toFixed(1)} days old, less than the cooldown of ${cooldown} days`);
    }
    return { version: requested };
  }
  const ready = Object.keys(times)
    .filter((v) => semver(v) && live(v) && compareVersions(v, current) > 0 && tags.has(v) && age(v) >= cooldown)
    .sort(compareVersions);
  const version = ready.pop();
  if (!version) return { skip: `No release after ${current} is ${cooldown} days old and has a tag.` };
  if (!force && times[current] && age(current) < minInterval) {
    return { skip: `${version} is ready, but the pin ${current} is ${Math.floor(age(current))} days old. The bump waits until ${minInterval} days. Use --force to bump now.` };
  }
  return { version };
}

// The gates that need only the registry metadata of the version: no
// dependencies of any kind and no install scripts. Returns a list of
// problems. bump-mwg.mjs runs them in the prepare job, and again with
// --apply-only in the job with the App key.
export function metadataProblems(meta) {
  const problems = [];
  const deps = ["dependencies", "optionalDependencies", "peerDependencies", "bundleDependencies", "bundledDependencies"]
    .filter((key) => meta?.[key] && Object.keys(meta[key]).length > 0);
  if (deps.length) problems.push(`has ${deps.join(", ")}`);
  const scripts = Object.keys(meta?.scripts ?? {});
  if (scripts.length) problems.push(`has the scripts ${scripts.join(", ")}`);
  return problems;
}
