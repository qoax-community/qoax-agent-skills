#!/usr/bin/env node
// Say what the skills bot can do with the skills-lock.json of a repository.
// update-consumers.sh runs it on the lock that it read with a read-only
// token, before it makes a token that can write. publish-update.sh runs it
// again in the clone.
//
// Usage: node lock-status.mjs --source OWNER/REPO FILE
// Output: one line, the state and, for needs-setup, the reason:
//   consumer             the lock has entries of SOURCE, all of them good
//   none                 a valid lock with no entry of SOURCE
//   invalid              not a skills lock (no JSON, no "skills" object, or
//                        no entry of SOURCE and an entry that is no object)
//   needs-setup REASON   the lock has an entry of SOURCE, but also an entry
//                        that the bot cannot update or read (lib/skills.mjs
//                        lockProblem)
// The lock is text of the consumer. The line never holds that text, except a
// skill name that matches the pattern of a skill name.
// Exit status: 0 with a state, 1 when FILE cannot be read, 2 on bad usage.

import { readFileSync } from "node:fs";
import { SOURCE_RE, isObject, lockProblem, parseLock } from "./lib/skills.mjs";

const [flag, source, file, ...rest] = process.argv.slice(2);
if (flag !== "--source" || !SOURCE_RE.test(source ?? "") || !file || rest.length > 0) {
  console.error("lock-status: give --source OWNER/REPO and one file");
  process.exit(2);
}
let text;
try {
  text = readFileSync(file, "utf-8");
} catch (error) {
  console.error(`lock-status: cannot read the lock: ${error.code}`);
  process.exit(1);
}
const lock = parseLock(text);
if (!lock) console.log("invalid");
else if (!Object.values(lock.skills).some((entry) => entry?.source === source)) {
  console.log(Object.values(lock.skills).every(isObject) ? "none" : "invalid");
} else {
  const problem = lockProblem(lock, source);
  console.log(problem ? `needs-setup ${problem}` : "consumer");
}
