#!/usr/bin/env node
// An independent check of the pin reader of lib/pin.mjs, with a full YAML
// parser (the yaml package, pinned in scripts/yaml-check/package-lock.json).
// test-update-pr.sh runs it in CI. The bot never runs the parser: the job
// with the App key runs no third-party code.
//
// For each case below and each FILE:
// - When usesLines() reads the file, each line that it names must be the
//   line of a `uses:` key of a step or a job, as the YAML parser reads the
//   file (jobs.*.uses or jobs.*.steps[*].uses). A pin that the reader does
//   not name stays as it is, which is safe; a line that it names but that is
//   no pin is a failure.
// - bump-action-pin.mjs then moves the pins in a copy. The parse trees
//   before and after must differ only at those `uses` values.
// - When usesLines() refuses the file, bump-action-pin.mjs must leave it as
//   it is.
// Each case says what the reader must do: "read" or "refuse", and for some
// cases how many uses values the pin change must move.
// A last check reads lineShapes() of lib/pin.mjs: a pin change that drops a
// closing quote must change the shape of the lines.
//
// Usage: YAML_DIR=DIR node test-pin-yaml.mjs [FILE...]
// DIR has node_modules/yaml (npm ci in a copy of scripts/yaml-check).
// Exit status: 0 when each case and file passes, 1 when one fails.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as pinReader from "./lib/pin.mjs";

const { usesLines } = pinReader;

const here = dirname(fileURLToPath(import.meta.url));
if (!process.env.YAML_DIR) {
  console.error("test-pin-yaml: set YAML_DIR");
  process.exit(2);
}
const YAML = createRequire(join(resolve(process.env.YAML_DIR), "package.json"))("yaml");
const source = "qoax-community/qoax-agent-skills";
const old = "a".repeat(40);
const pin = `${source}@${old} # v1.0.0`;
const job = "on: push\njobs:\n  x:\n    runs-on: ubuntu-latest\n";

const cases = [
  ["step pin", "read", `on: push\njobs:\n  x:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: ${pin}\n`],
  ["job pin after a BOM", "read", `\ufeffjobs:\n  x:\n    uses: ${pin}\n`],
  ["CRLF", "read", `on: push\r\njobs:\r\n  x:\r\n    steps:\r\n      - uses: ${pin}\r\n`],
  ["uses: in a run: block", "read", `jobs:\n  x:\n    steps:\n      - run: |\n          uses: ${pin}\n`],
  ["quoted flow items", "read", `jobs:\n  x:\n    runs-on: [ 'a''b', "c,d", e ]\n    env: { A: 'x', "B": "y: z" }\n    steps:\n      - uses: ${pin}\n`],
  ["block, quoted and plain scalars", "read",
    `jobs:\n  a:\n    steps:\n      - run: |\n          uses: ${pin}\n        shell: bash\n      - with:\n          script: >-\n            - uses: ${pin}\n      - run: "echo\n          uses: ${pin}"\n      - uses: ${pin}\n    env:\n      uses: ${pin}\n  b:\n    steps:\n    - uses: ${pin}\n  c:\n    uses: ${pin}\n`],
  ["lone CR", "refuse", `jobs:\n  x:\n    steps:\n      - run: echo hi\r    name: |\n      - uses: ${pin}\n`],
  ["NEL", "refuse", `jobs:\n  x:\n    steps:\n      - run: echo hi\u0085    name: |\n      - uses: ${pin}\n`],
  ["LS", "refuse", `jobs:\n  x:\n    steps:\n      - run: echo hi\u2028    name: |\n      - uses: ${pin}\n`],
  ["PS", "refuse", `jobs:\n  x:\n    steps:\n      - run: echo hi\u2029    name: |\n      - uses: ${pin}\n`],
  ["quote inside a plain flow scalar", "refuse", `on: push\njobs:\n  x:\n    runs-on: [a'b, ']\n    steps:\n      - uses: ${pin}\n    x: y']\n    steps:\n      - run: echo real\n`],
  ["BOM after the start", "refuse", `jobs:\n  x:\n    steps:\n      - uses: ${pin}\n\ufeff`],
  // Round 4: flow collections that a YAML parser reads in another way than
  // a reader that takes each quote after a colon as the start of a scalar.
  ["quote right after a colon in a plain flow scalar", "refuse", `on: push\njobs:\n  x:\n    runs-on: [a:'b, ']\n    steps:\n      - uses: ${pin}\n    x: y']\n    steps:\n      - run: echo real\n`],
  ["quote right after a colon in a flow mapping", "refuse", `on: push\njobs:\n  x:\n    env: {A:'b, '}\n    steps:\n      - uses: ${pin}\n    x: y'}\n    steps:\n      - run: echo real\n`],
  ["double quote right after a colon", "refuse", `on: push\njobs:\n  x:\n    runs-on: [a:"b, "]\n    steps:\n      - uses: ${pin}\n    x: y"]\n    steps:\n      - run: echo real\n`],
  ["quote right after the colon of a quoted key", "refuse", `jobs:\n  x:\n    env: {"A":'b'}\n    steps:\n      - uses: ${pin}\n`],
  ["quote after a blank in a plain flow scalar", "refuse", `on: push\njobs:\n  x:\n    runs-on: [a 'b, ']\n    steps:\n      - uses: ${pin}\n    x: y']\n    steps:\n      - run: echo real\n`],
  ["# right after a quoted flow scalar", "refuse", `jobs:\n  x:\n    runs-on: ['a'#x, 'b']\n    steps:\n      - uses: ${pin}\n`],
  ["text after a flow collection", "refuse", `jobs:\n  x:\n    runs-on: [a] b\n    steps:\n      - uses: ${pin}\n`],
  ["flow collection over more lines", "refuse", `jobs:\n  x:\n    runs-on: [a,\n      b]\n    steps:\n      - uses: ${pin}\n`],
  ["quoted flow scalar over more lines", "refuse", `jobs:\n  x:\n    runs-on: ['a,\n      ]', b]\n    steps:\n      - uses: ${pin}\n`],
  ["escaped quotes in double-quoted flow scalars", "read", `jobs:\n  x:\n    runs-on: ["a\\", ']", "b\\\\", 'c''d']\n    env: {"A": "x: \\"y\\" # z", B: 'q'}\n    steps:\n      - uses: ${pin}\n`],
  ["# and colons inside plain and quoted flow scalars", "read", `jobs:\n  x:\n    runs-on: [a#b, "c # d", http://e:f, 'g: h'] # [ ' "\n    steps:\n      - uses: ${pin}\n`],
  // Round 5: the cases of the check of the fourth repair (their numbers).
  // A label inside the quotes of the value: the bump wrote the new label
  // and dropped the closing quote, so the scalar took the next lines.
  ["02 closing quote glued to the label (single)", "read", `${job}    steps:\n      - uses: '${source}@${old} # v1.0.0'\n        with:\n          token: x\n        # '\n`, 0],
  ["03 closing quote glued to the label (double)", "read", `${job}    steps:\n      - uses: "${source}@${old} #v1.0.0"\n        if: false\n      - run: echo gate\n        # "\n`, 0],
  ["37 job pin with the quote glued to the label", "read", `on: push\njobs:\n  x:\n    uses: "${source}/.github/workflows/w.yml@${old} # v1.0.0"\n  y:\n    uses: '${source}@${old} # v1.0.0'\n    with:\n      a: b\n    # '\n`, 0],
  ["41 double quote glued to the label drops a step", "read", `${job}    steps:\n      - uses: "${source}@${old} # v1.0.0"\n      - name: gate\n        run: ./check-signature.sh\n      - run: echo deploy\n        # "\n`, 0],
  // A steps: list that is not jobs.<id>.steps holds no steps.
  ["04 matrix value named steps", "read", `on: push\njobs:\n  x:\n    strategy:\n      matrix:\n        steps:\n          - uses: ${pin}\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo \${{ matrix.steps[0].uses }}\n`, 0],
  ["05 matrix include steps", "read", `on: push\njobs:\n  x:\n    strategy:\n      matrix:\n        include:\n          - steps:\n              - uses: ${pin}\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo\n`, 0],
  ["44 steps under the container of a job", "read", `${job}    container:\n      steps:\n        - uses: ${pin}\n    steps:\n      - run: echo\n`, 0],
  // Round 5, more cases around quotes.
  ["single-quoted pin, label after the quote", "read", `${job}    steps:\n      - uses: '${source}@${old}' # v1.0.0\n        with:\n          a: b\n`, 1],
  ["double-quoted pin, label after the quote", "read", `${job}    steps:\n      - uses: "${source}@${old}" # v1.0.0 kept\n      - uses: "${source}@${old}"\n`, 2],
  ["double-quoted job pin, label after the quote", "read", `on: push\njobs:\n  x:\n    uses: "${source}@${old}" # v1.0.0\n    with:\n      a: b\n`, 1],
  ["label in quotes with a comment after the quote", "read", `${job}    steps:\n      - uses: '${source}@${old} # v1.0.0' # note\n      - run: echo\n`, 0],
  ["opening and closing quotes that differ", "read", `${job}    steps:\n      - uses: "${source}@${old}' # v1.0.0"\n      - uses: '${source}@${old}" # v1.0.0'\n      - run: echo\n`, 0],
  ["doubled single quote after the commit", "read", `${job}    steps:\n      - uses: '${source}@${old}'' # v1.0.0'\n      - run: echo\n`, 0],
  ["escaped double quote after the commit", "read", `${job}    steps:\n      - uses: "${source}@${old}\\" # v1.0.0"\n      - run: echo\n`, 0],
  ["quote in the comment of a plain pin", "read", `${job}    steps:\n      - uses: ${source}@${old} # v1.0.0'\n        with:\n          a: b\n        # '\n`, 1],
  ["# right after the closing quote of a pin", "refuse", `${job}    steps:\n      - uses: '${source}@${old}'# v1.0.0\n`],
  ["# glued to the commit of a plain pin", "read", `${job}    steps:\n      - uses: ${source}@${old}#v1.0.0\n`, 0],
  ["quoted pin that goes on in the next line", "read", `${job}    steps:\n      - uses: '${source}@${old}\n          ' # v1.0.0\n      - run: echo\n`, 0],
  // Round 5, more cases around the path of steps.
  ["top-level steps list", "read", `on: push\nsteps:\n  - uses: ${pin}\njobs:\n  x:\n    steps:\n      - uses: ${pin}\n`, 1],
  ["steps under the with: of a step", "read", `${job}    steps:\n      - uses: actions/x@${old} # v1.0.0\n        with:\n          steps:\n            - uses: ${pin}\n`, 0],
  ["steps inside a step", "read", `${job}    steps:\n      - name: a\n        steps:\n        - uses: ${pin}\n`, 0],
  ["steps under services and with: of a job", "read", `on: push\njobs:\n  x:\n    services:\n      db:\n        steps:\n          - uses: ${pin}\n    steps:\n      - run: echo\n  y:\n    uses: ./.github/workflows/r.yml\n    with:\n      steps:\n      - uses: ${pin}\n`, 0],
  ["matrix steps at the indent of the key", "read", `${job}    strategy:\n      matrix:\n        steps:\n        - uses: ${pin}\n    steps:\n    - uses: ${pin}\n`, 1],
  ["jobs as a list", "read", `on: push\njobs:\n  - steps:\n      - uses: ${pin}\n  - uses: ${pin}\n`, 0],
  ["jobs not at the top", "read", `on: push\nx:\n  jobs:\n    y:\n      uses: ${pin}\n      steps:\n        - uses: ${pin}\n`, 0],
  ["jobs named steps, uses and -", "read", `on: push\njobs:\n  steps:\n    steps:\n      - uses: ${pin}\n  uses:\n    uses: ${pin}\n  "-":\n    steps:\n    - uses: ${pin}\n`, 3],
];

// Lines (0-based) of the uses: keys of steps and jobs, as the parser reads
// the file. null when the parser refuses it.
function parserPins(text) {
  const lineCounter = new YAML.LineCounter();
  const doc = YAML.parseDocument(text, { lineCounter, uniqueKeys: false });
  if (doc.errors.length) return null;
  const found = new Set();
  const lineOf = (node) => lineCounter.linePos(node.range[0]).line - 1;
  const get = (map, key) => (YAML.isMap(map) ? map.items.find((p) => YAML.isScalar(p.key) && p.key.value === key) : undefined);
  const jobs = get(doc.contents, "jobs")?.value;
  if (!YAML.isMap(jobs)) return found;
  for (const job of jobs.items) {
    const uses = get(job.value, "uses");
    if (uses) found.add(lineOf(uses.key));
    const steps = get(job.value, "steps")?.value;
    if (!YAML.isSeq(steps)) continue;
    for (const step of steps.items) {
      const stepUses = get(step, "uses");
      if (stepUses) found.add(lineOf(stepUses.key));
    }
  }
  return found;
}

// Each path where two parse trees differ.
function differences(a, b, path = [], out = []) {
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b) || (a === null) !== (b === null)) out.push(path.join("."));
  else if (a && typeof a === "object") {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[key], b[key], [...path, key], out);
  } else if (a !== b) out.push(path.join("."));
  return out;
}

let failed = 0;
const bad = (name, why) => {
  failed++;
  console.log(`FAIL ${name}: ${why}`);
};

function check(name, bytes, want, moves) {
  const latin1 = bytes.toString("latin1");
  let reader = null;
  try {
    reader = usesLines(latin1);
  } catch (error) {
    reader = error;
  }
  const dir = mkdtempSync(join(tmpdir(), "test-pin-yaml-"));
  try {
    mkdirSync(join(dir, ".github", "workflows"), { recursive: true });
    const file = join(dir, ".github", "workflows", "w.yml");
    writeFileSync(file, bytes);
    try {
      execFileSync(process.execPath, [join(here, "bump-action-pin.mjs"), "--root", dir, "--source", source, "--tag", "v2.0.0", "--commit", "b".repeat(40)], { stdio: ["ignore", "ignore", "pipe"] });
    } catch (error) {
      return bad(name, `bump-action-pin.mjs failed: ${String(error.stderr).trim().split("\n").pop()}`);
    }
    const after = readFileSync(file);
    if (reader instanceof Error) {
      if (want === "read") return bad(name, `the reader refused it: ${reader.message}`);
      if (!after.equals(bytes)) return bad(name, "the reader refused it, but bump-action-pin.mjs changed it");
      console.log(`ok   ${name}: refused (${reader.message})`);
      return;
    }
    if (want === "refuse") return bad(name, "the reader read it, but must refuse it");
    const text = bytes.toString("utf-8");
    const parsed = parserPins(text);
    if (!parsed) return bad(name, "the reader read it, but the YAML parser refuses it");
    const extra = [...reader].filter((line) => !parsed.has(line));
    if (extra.length) return bad(name, `the reader names line(s) ${extra.map((l) => l + 1).join(", ")}, which are no uses: key of a step or a job`);
    const next = YAML.parseDocument(after.toString("utf-8"), { uniqueKeys: false });
    if (next.errors.length) return bad(name, `the YAML parser refuses the file after the pin change: ${next.errors[0].message.split("\n")[0]}`);
    const diff = differences(YAML.parse(text, { uniqueKeys: false }) ?? {}, next.toJS() ?? {});
    const wrong = diff.filter((path) => !/^jobs\.[^.]+\.(steps\.\d+\.)?uses$/.test(path));
    if (wrong.length) return bad(name, `the pin change changed more than uses values: ${wrong.join(", ")}`);
    if (moves !== undefined && diff.length !== moves) return bad(name, `the pin change moved ${diff.length} uses value(s), not ${moves}`);
    console.log(`ok   ${name}: ${reader.size} pin line(s)${parsed.size > reader.size ? `, ${parsed.size - reader.size} left as they are` : ""}, ${diff.length} value(s) moved`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const [name, want, text, moves] of cases) check(name, Buffer.from(text, "utf-8"), want, moves);

// The shape check of the bump and of check-staged-update.mjs: a change that
// drops the closing quote of a pin changes the shape of that line and the
// lines after it; a pin change that keeps the quotes keeps every shape.
{
  const name = "lineShapes() sees a quote that no longer closes";
  const before = `${job}    steps:\n      - uses: '${source}@${old}' # v1.0.0\n        with:\n          token: x\n        # '\n`;
  const good = before.replace(`@${old}' # v1.0.0`, `@${"b".repeat(40)}' # v2.0.0`);
  const broken = before.replace(`@${old}' # v1.0.0`, `@${"b".repeat(40)} # v2.0.0`);
  const shapes = (text) => {
    try {
      return pinReader.lineShapes(text);
    } catch (error) {
      return error;
    }
  };
  const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((s, i) => s === b[i]);
  if (typeof pinReader.lineShapes !== "function") bad(name, "lib/pin.mjs has no lineShapes()");
  else if (!same(shapes(before), shapes(good))) bad(name, "a pin change that keeps the quotes changed the shape");
  else if (same(shapes(before), shapes(broken))) bad(name, "a change that drops the closing quote kept the shape");
  else console.log(`ok   ${name}`);
}
for (const file of process.argv.slice(2)) check(file, readFileSync(file), "read");
if (failed) {
  console.log(`${failed} case(s) failed.`);
  process.exit(1);
}
console.log("The pin reader agrees with the YAML parser.");
