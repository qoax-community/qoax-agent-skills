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

// times: {version: ISO date} from the npm registry. tags: Set or Map of the
// versions that have a vX.Y.Z tag upstream. Returns {version} for a bump, or
// {skip: message} when there is nothing to do. Throws when the named version
// breaks a rule.
export function pickVersion({ times, tags, current, requested = null, cooldown = MIN_AGE_DAYS, minInterval = 28, force = false, now = Date.now() }) {
  if (!(cooldown >= MIN_AGE_DAYS)) throw new Error(`the cooldown must be ${MIN_AGE_DAYS} days or more (org rule)`);
  const age = (version) => (now - Date.parse(times[version])) / DAY;
  const semver = (v) => /^\d+\.\d+\.\d+$/.test(v);
  if (requested) {
    if (!semver(requested)) throw new Error(`bad version ${requested}`);
    if (compareVersions(requested, current) < 0) throw new Error(`${requested} is older than the pinned version ${current}. The bump goes forward only.`);
    if (compareVersions(requested, current) === 0) return { skip: `${requested} is already the pinned version.` };
    if (!times[requested]) throw new Error(`npm has no version ${requested}`);
    if (!tags.has(requested)) throw new Error(`upstream has no tag v${requested}`);
    if (!(age(requested) >= cooldown)) {
      throw new Error(`${requested} is ${Math.max(0, age(requested)).toFixed(1)} days old, less than the cooldown of ${cooldown} days`);
    }
    return { version: requested };
  }
  const ready = Object.keys(times)
    .filter((v) => semver(v) && compareVersions(v, current) > 0 && tags.has(v) && age(v) >= cooldown)
    .sort(compareVersions);
  const version = ready.pop();
  if (!version) return { skip: `No release after ${current} is ${cooldown} days old and has a tag.` };
  if (!force && times[current] && age(current) < minInterval) {
    return { skip: `${version} is ready, but the pin ${current} is ${Math.floor(age(current))} days old. The bump waits until ${minInterval} days. Use --force to bump now.` };
  }
  return { version };
}
