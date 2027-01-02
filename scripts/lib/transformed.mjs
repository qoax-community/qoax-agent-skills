// The output of the modern-web-guidance transform, as data. The transform
// needs a third-party parser, so it may not run in the job with the App key.
// A job with no key runs it, and bump-mwg.mjs --out writes the files that it
// made to transformed.json: {skill: {file: text}}. The job with the key takes
// each other file from the upstream commit, and these files from
// transformed.json (bump-mwg.mjs --apply-only --transformed).
//
// `files` is the exact list. A transform that writes another file must add it
// here; until then, the bump stops.

import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";

const files = {
  "modern-web-guidance": ["NOTICE", "SKILL.md"],
  "chrome-extensions": ["NOTICE"],
};
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const sameNames = (object, names) => isObject(object) && Object.keys(object).sort().join("\n") === [...names].sort().join("\n");

export const digestOf = (bytes) => createHash("sha256").update(bytes).digest("hex");

// Reads transformed.json as data. sha256: the digest that the file must have,
// or null. Throws when the file has another skill or file than the list.
export function readTransformed(path, sha256 = null) {
  if (!lstatSync(path).isFile()) throw new Error(`${path} is not a regular file`);
  const bytes = readFileSync(path);
  if (sha256 !== null && digestOf(bytes) !== sha256) throw new Error(`the transformed files have the sha256 ${digestOf(bytes)}, not ${sha256} of the job that built them`);
  const value = JSON.parse(bytes.toString("utf-8"));
  if (!sameNames(value, Object.keys(files))) throw new Error("the transformed files are not those of the two skills");
  for (const [name, list] of Object.entries(files)) {
    if (!sameNames(value[name], list)) throw new Error(`the transformed files of ${name} are not exactly ${list.join(" and ")}`);
    if (Object.values(value[name]).some((text) => typeof text !== "string" || text === "")) throw new Error(`a transformed file of ${name} has no text`);
  }
  return value;
}

// The text of transformed.json. built(skill) gives the files of the built
// folder, Map file -> Buffer, and upstream(skill, file) the bytes of a file of
// the upstream commit. Throws when a file outside the list is not the
// upstream file.
export function transformedText(built, upstream) {
  const out = {};
  for (const [name, list] of Object.entries(files)) {
    const have = built(name);
    for (const [file, data] of have) {
      if (!list.includes(file) && !upstream(name, file)?.equals(data)) throw new Error(`${name}: the build changed ${file}, which scripts/lib/transformed.mjs does not list`);
    }
    const missing = list.filter((file) => !have.has(file));
    if (missing.length) throw new Error(`${name}: the build has no ${missing.join(", ")}`);
    out[name] = Object.fromEntries(list.map((file) => [file, have.get(file).toString("utf-8")]));
  }
  return `${JSON.stringify(out, null, 2)}\n`;
}
