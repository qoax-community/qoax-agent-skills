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
// - bump-action-pin.mjs must never stop with status 1, and must not make
//   bytes that are not UTF-8 from a file in UTF-8.
// Each case says what the reader must do: "read" (and the bump gives no
// warning), "refuse", or "warn": the bump leaves the file as it is with a
// warning that names the line in the last field, as the source may be a
// pin there that it does not read (lib/pin.mjs checkMentions()). For some
// "read" cases the last field says how many uses values the pin change
// must move.
// The cases of round 6 check the subset of YAML that lib/pin.mjs reads:
// anything outside it makes the reader refuse the whole file. Each case
// that the check of the fifth repair found (N01-N04, N36, N37, N43-N45)
// failed on e4b3a02, and each case of round 7 with a number (T02-T17,
// R01-R19: a tab before a value, a second root node, noncharacters, a
// uses: key in quotes or with a blank before its colon) failed on 23c48f9.
// Each case of round 8 (W.., N16, R40, R42, and the cases that are now
// "warn": a label inside the quotes, a uses: key outside a step or a job)
// failed on ece4333. The last checks read lineShapes() of lib/pin.mjs (a
// pin change that drops a closing quote must change the shape of the
// lines), pinGoesOn() (a pin with no label whose value goes on), the time
// that the reader takes for long lines, and the template of this repository
// with commit pins, the shape of the workflow of each consumer.
//
// Usage: YAML_DIR=DIR node test-pin-yaml.mjs [FILE...]
// DIR has node_modules/yaml (npm ci in a copy of scripts/yaml-check).
// Exit status: 0 when each case and file passes, 1 when one fails.

import { spawnSync } from "node:child_process";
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
  ["block scalars", "read",
    `jobs:\n  a:\n    steps:\n      - run: |\n          uses: ${pin}\n        shell: bash\n      - with:\n          script: >-\n            - uses: ${pin}\n      - run: "echo uses: ${pin}"\n      - uses: ${pin}\n  b:\n    steps:\n    - uses: ${pin}\n  c:\n    uses: ${pin}\n`, 3],
  ["quoted scalar over more lines", "refuse", `jobs:\n  a:\n    steps:\n      - run: "echo\n          uses: ${pin}"\n      - uses: ${pin}\n`],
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
  ["02 closing quote glued to the label (single)", "warn", `${job}    steps:\n      - uses: '${source}@${old} # v1.0.0'\n        with:\n          token: x\n        # '\n`, 6],
  ["03 closing quote glued to the label (double)", "warn", `${job}    steps:\n      - uses: "${source}@${old} #v1.0.0"\n        if: false\n      - run: echo gate\n        # "\n`, 6],
  ["37 job pin with the quote glued to the label", "warn", `on: push\njobs:\n  x:\n    uses: "${source}/.github/workflows/w.yml@${old} # v1.0.0"\n  y:\n    uses: '${source}@${old} # v1.0.0'\n    with:\n      a: b\n    # '\n`, 4],
  ["41 double quote glued to the label drops a step", "warn", `${job}    steps:\n      - uses: "${source}@${old} # v1.0.0"\n      - name: gate\n        run: ./check-signature.sh\n      - run: echo deploy\n        # "\n`, 6],
  // A steps: list that is not jobs.<id>.steps holds no steps. Its uses:
  // keys stay, and as they name the source, the bump says so in a warning.
  ["04 matrix value named steps", "warn", `on: push\njobs:\n  x:\n    strategy:\n      matrix:\n        steps:\n          - uses: ${pin}\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo \${{ matrix.steps[0].uses }}\n`, 7],
  ["05 matrix include steps", "warn", `on: push\njobs:\n  x:\n    strategy:\n      matrix:\n        include:\n          - steps:\n              - uses: ${pin}\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo\n`, 8],
  ["44 steps under the container of a job", "warn", `${job}    container:\n      steps:\n        - uses: ${pin}\n    steps:\n      - run: echo\n`, 7],
  // Round 5, more cases around quotes.
  ["single-quoted pin, label after the quote", "read", `${job}    steps:\n      - uses: '${source}@${old}' # v1.0.0\n        with:\n          a: b\n`, 1],
  ["double-quoted pin, label after the quote", "read", `${job}    steps:\n      - uses: "${source}@${old}" # v1.0.0 kept\n      - uses: "${source}@${old}"\n`, 2],
  ["double-quoted job pin, label after the quote", "read", `on: push\njobs:\n  x:\n    uses: "${source}@${old}" # v1.0.0\n    with:\n      a: b\n`, 1],
  ["label in quotes with a comment after the quote", "warn", `${job}    steps:\n      - uses: '${source}@${old} # v1.0.0' # note\n      - run: echo\n`, 6],
  ["opening and closing quotes that differ", "warn", `${job}    steps:\n      - uses: "${source}@${old}' # v1.0.0"\n      - uses: '${source}@${old}" # v1.0.0'\n      - run: echo\n`, 6],
  ["doubled single quote after the commit", "warn", `${job}    steps:\n      - uses: '${source}@${old}'' # v1.0.0'\n      - run: echo\n`, 6],
  ["escaped double quote after the commit", "warn", `${job}    steps:\n      - uses: "${source}@${old}\\" # v1.0.0"\n      - run: echo\n`, 6],
  ["quote in the comment of a plain pin", "read", `${job}    steps:\n      - uses: ${source}@${old} # v1.0.0'\n        with:\n          a: b\n        # '\n`, 1],
  ["# right after the closing quote of a pin", "refuse", `${job}    steps:\n      - uses: '${source}@${old}'# v1.0.0\n`],
  ["# glued to the commit of a plain pin", "warn", `${job}    steps:\n      - uses: ${source}@${old}#v1.0.0\n`, 6],
  ["quoted pin that goes on in the next line", "refuse", `${job}    steps:\n      - uses: '${source}@${old}\n          ' # v1.0.0\n      - run: echo\n`],
  // Round 5, more cases around the path of steps.
  ["top-level steps list", "warn", `on: push\nsteps:\n  - uses: ${pin}\njobs:\n  x:\n    steps:\n      - uses: ${pin}\n`, 3],
  ["steps under the with: of a step", "warn", `${job}    steps:\n      - uses: actions/x@${old} # v1.0.0\n        with:\n          steps:\n            - uses: ${pin}\n`, 9],
  ["steps inside a step", "warn", `${job}    steps:\n      - name: a\n        steps:\n        - uses: ${pin}\n`, 8],
  ["steps under services and with: of a job", "warn", `on: push\njobs:\n  x:\n    services:\n      db:\n        steps:\n          - uses: ${pin}\n    steps:\n      - run: echo\n  y:\n    uses: ./.github/workflows/r.yml\n    with:\n      steps:\n      - uses: ${pin}\n`, 7],
  ["matrix steps at the indent of the key", "warn", `${job}    strategy:\n      matrix:\n        steps:\n        - uses: ${pin}\n    steps:\n    - uses: ${pin}\n`, 8],
  ["jobs as a list", "warn", `on: push\njobs:\n  - steps:\n      - uses: ${pin}\n  - uses: ${pin}\n`, 4],
  ["jobs not at the top", "warn", `on: push\nx:\n  jobs:\n    y:\n      uses: ${pin}\n      steps:\n        - uses: ${pin}\n`, 5],
  ["jobs named steps, uses and -", "read", `on: push\njobs:\n  steps:\n    steps:\n      - uses: ${pin}\n  uses:\n    uses: ${pin}\n  "-":\n    steps:\n    - uses: ${pin}\n`, 3],
  // Round 6: the cases of the check of the fifth repair. A pin with no
  // label whose plain value goes on in the next line: " # v2.0.0" at the
  // end of the line cut the value.
  ["N01 pin with no label, value goes on", "refuse", `${job}    steps:\n      - uses: ${source}@${old}\n          more\n      - run: echo\n`],
  ["N02 N01 with CRLF", "refuse", `${job}    steps:\n      - uses: ${source}@${old}\n          more\n`.replaceAll("\n", "\r\n")],
  ["N03 job pin with no label, value goes on", "refuse", `on: push\njobs:\n  x:\n    uses: ${source}@${old}\n      tail\n`],
  ["N04 pin with no label, blank line, then more value", "refuse", `${job}    steps:\n      - uses: ${source}@${old}\n\n          - x\n`],
  ["N36 pin with no label, value goes on with a key-like text", "refuse", `${job}    steps:\n      - uses: ${source}@${old}\n          x\n        with:\n          a: b\n`],
  // An anchor or a tag before a quote: the reader took the quoted scalar
  // for a property and read a uses: line inside the scalar as a pin.
  ["N37 anchor alone, quoted scalar in the next line", "refuse", `${job}    steps:\n      - name: &n\n          'x\n      - uses: ${pin}\n      - run: y'\n`],
  ["N43 anchor and a quote that spans the pin", "refuse", `${job}    steps:\n      - name: &n 'x\n      - uses: ${pin}\n      - run: y'\n`],
  ["N44 tag and a double quote that spans the pin", "refuse", `${job}    steps:\n      - name: !!str "x\n      - uses: ${pin}\n      - run: y"\n`],
  ["N45 tag alone, double quote in the next line", "refuse", `${job}    steps:\n      - name: !!str\n          "x\n      - uses: ${pin}\n      - run: y"\n`],
  // Round 6: the rest of the subset. Each of these makes the reader refuse
  // the file.
  ["anchor on a value", "refuse", `${job}    steps:\n      - name: &n a\n      - uses: ${pin}\n`],
  ["anchor on steps and an alias", "refuse", `on: push\njobs:\n  x:\n    steps: &s\n      - uses: ${pin}\n  y:\n    steps: *s\n`],
  ["alias as a list entry", "refuse", `x: &a b\n${job}    steps:\n      - *a\n      - uses: ${pin}\n`],
  ["tag on a list entry", "refuse", `${job}    steps:\n      - !!map\n        uses: ${pin}\n`],
  ["tag on a block scalar", "refuse", `${job}    steps:\n      - run: !!str |\n          echo\n      - uses: ${pin}\n`],
  ["merge key", "refuse", `x: {}\n${job}    steps:\n      - <<: {}\n        uses: ${pin}\n`],
  ["merge key in a flow mapping", "refuse", `${job}    env: {<<: {}}\n    steps:\n      - uses: ${pin}\n`],
  ["explicit key", "refuse", `${job}    steps:\n      - ? uses\n        : ${pin}\n`],
  ["directive", "refuse", `%YAML 1.2\n---\n${job}    steps:\n      - uses: ${pin}\n`],
  ["document start", "refuse", `--- # c\n${job}    steps:\n      - uses: ${pin}\n`],
  ["document end", "refuse", `${job}    steps:\n      - uses: ${pin}\n...\n`],
  ["plain scalar over more lines", "refuse", `${job}    steps:\n      - run: echo one\n          two\n      - uses: ${pin}\n`],
  ["plain scalar that goes on after a comment line", "refuse", `${job}    steps:\n      - run: echo one\n        # c\n          two\n      - uses: ${pin}\n`],
  ["value in the line after its key", "refuse", `${job}    steps:\n      - uses:\n          ${pin}\n`],
  ["line between a list entry and its mapping", "refuse", `${job}    steps:\n      - run: echo\n       x: y\n      - uses: ${pin}\n`],
  ["block scalar with an indent digit", "refuse", `${job}    steps:\n      - run: |2\n          echo\n      - uses: ${pin}\n`],
  ["block scalar line with less indent than its first line", "refuse", `${job}    steps:\n      - run: |\n            echo\n          uses: ${pin}\n      - uses: ${pin}\n`],
  ["block scalar comment with less indent than its first line", "refuse", `${job}    steps:\n      - run: |\n            echo\n          # c\n            uses: ${pin}\n      - uses: ${pin}\n`],
  ["blank line in a block scalar with more blanks than its first line", "refuse", `${job}    steps:\n      - run: |\n              \n          echo\n      - uses: ${pin}\n`],
  ["key twice in a mapping", "refuse", `${job}    steps:\n      - uses: ${pin}\n    steps:\n      - run: echo\n`],
  ["same key quoted and plain", "refuse", `${job}    steps:\n      - uses: ${pin}\n    'steps':\n      - run: echo\n`],
  ["colon and blank in a plain value", "refuse", `${job}    steps:\n      - run: echo a: b\n      - uses: ${pin}\n`],
  ["list entry as a value", "refuse", `${job}    steps: - uses: ${pin}\n`],
  ["tab after the colon of a key", "refuse", `${job}    steps:\n      - uses:\t${pin}\n`],
  ["control character", "refuse", `${job}    steps:\n      - run: echo \u0007\n      - uses: ${pin}\n`],
  ["double-quoted key with an escape", "refuse", `${job}    steps:\n      - "\\x75ses": ${pin}\n`],
  ["one-line quoted, flow and block values", "read", `${job}    env: { A: 'x', "B": "y: z" }\n    steps:\n      - name: 'a # b'\n        run: >-\n          echo\n\n          uses: ${pin}\n      - uses: ${pin} # more text\n      - run: echo "${source}"  # it's\n`, 1],
  // Round 7: the cases of the check of the sixth repair (their numbers).
  // Each failed on 23c48f9. A tab between a key or "- " and its value: YAML
  // takes it as a blank, so the value is a quoted scalar, a flow collection,
  // an anchor, an alias or a tag, and the reader took it for a plain one.
  ["T02 tab, then a tag", "refuse", `${job}    env:\n      A: \t!!binary aGk=\n    steps:\n      - uses: ${pin}\n`],
  ["T03 tab, then a single quote over the next steps", "refuse", `${job}    steps:\n      - name: \t'x\n      - uses: ${pin}\n      - run: y'\n`],
  ["T04 tab, then a double quote over the next keys", "refuse", `${job}    steps:\n      - name: \t"x\n        uses: ${pin}\n        run: y"\n`],
  ["T05 tab, then a single quote over a job pin", "refuse", `on: push\njobs:\n  x:\n    name: \t'x\n    uses: ${pin}\n    z: y'\n`],
  ["T10 tab, then an anchor and an alias", "refuse", `${job}    env: \t&s ${source}@${old}\n    steps:\n      - uses: \t*s\n      - uses: ${pin}\n`],
  ["T11 tab, then a double quote that ends at column 0", "refuse", `name: \t"x\njobs:\n  x:\n    uses: ${pin}\nz: y"\non: push\n`],
  ["T13 tab, then a flow list with an open quote", "refuse", `${job}    env: \t["x\n    steps:\n      - uses: ${pin}\n    z: y #"]\n`],
  ["T14 \"- \", tab, then a single quote over the next step", "refuse", `${job}    steps:\n      - \t'x\n      - uses: ${pin}\n      - y'\n`],
  ["T15 tab, then a single quote that ends in a comment line", "refuse", `${job}    steps:\n      - name: \t'x\n      - uses: ${pin}\n      # '\n`],
  ["T17 tab, then a double quote that ends in a later step", "refuse", `${job}    steps:\n      - name: \t"x\n      - uses: ${pin}\n      - run: echo \\"y\\" done"\n`],
  // A tab in a comment or in the text of a block scalar is no part of the
  // structure, so the reader still reads the file.
  ["tabs in comments and in a block scalar", "read", `${job}    # a\tcomment\n    steps:\n      - run: |\n          \techo\n        shell: bash # a\tb\n      - uses: ${source}@${old} # v1.0.0\tkept\n      - uses: ${pin} #\tmore\n`, 2],
  // A second root node: YAML refuses the file, the reader read both roots.
  ["R01 a second root at column 0 after a root at column 1", "refuse", ` on: push\n jobs:\n   x:\n     steps:\n       - uses: ${pin}\njobs:\n  y:\n    uses: ${pin}\n`],
  ["R03 a key at column 0 after a root at column 2", "refuse", `  on: push\n  jobs:\n    x:\n      steps:\n        - uses: ${pin}\nname: late\n`],
  ["a key after a root list", "refuse", `- a\njobs:\n  x:\n    uses: ${pin}\n`],
  ["root at column 2", "read", `  on: push\n  jobs:\n    x:\n      steps:\n        - uses: ${pin}\n`, 1],
  // Noncharacters, which YAML does not allow.
  ["R04 U+FFFE in a comment", "refuse", `${job}    # note \ufffe here\n    steps:\n      - uses: ${pin}\n`],
  ["R05 U+FFFF in a plain value", "refuse", `${job}    env:\n      A: x\uffffy\n    steps:\n      - uses: ${pin}\n`],
  ["U+FDD0 and U+1FFFE", "refuse", `${job}    env:\n      A: x\ufdd0y\n      B: \u{1fffe}\n    steps:\n      - uses: ${pin}\n`],
  // A uses: key of a step that YAML reads but the bump does not: the file is
  // refused (and named in a warning), so its pin does not stay without one.
  ["R17 blank before the colon of uses", "refuse", `${job}    steps:\n      - uses : ${pin}\n`],
  ["R19 uses key in single quotes", "refuse", `${job}    steps:\n      - 'uses': ${pin}\n`],
  ["uses key of a job in double quotes", "refuse", `on: push\njobs:\n  x:\n    "uses": ${pin}\n`],
  // Round 8: the cases of the check of the seventh repair (their numbers),
  // where a pin stayed with no warning or the bump stopped with status 1.
  // Each failed on ece4333. A pin with an empty comment: parsePin() needed
  // text after the #, so the pin stayed. It now moves as a pin with no label.
  ["W19 empty comment after a pin", "read", `${job}    steps:\n      - uses: ${source}@${old} #\n`, 1],
  ["W20 comment of one blank after a pin", "read", `${job}    steps:\n      - uses: ${source}@${old} # \n`, 1],
  ["W21 empty comment after a pin, CRLF", "read", `${job}    steps:\n      - uses: ${source}@${old} #\n`.replaceAll("\n", "\r\n"), 1],
  ["W22 empty comment after a quoted pin", "read", `${job}    steps:\n      - uses: '${source}@${old}' #\n`, 1],
  ["W23 job pin with an empty comment", "read", `on: push\njobs:\n  x:\n    uses: ${source}@${old} #\n`, 1],
  ["W36 comment of one blank after a pin, CRLF", "read", `${job}    steps:\n      - uses: ${source}@${old} # \n`.replaceAll("\n", "\r\n"), 1],
  // A label with the byte 0xA0 (NBSP, or a UTF-8 character such as à or
  // U+4E20): the label ended before that byte, the change split the
  // character, and the shape check stopped the bump with status 1.
  ["W13 NBSP right after the # of the label", "read", `${job}    steps:\n      - uses: ${source}@${old} #\u00a0v1.0.0\n`, 1],
  ["W14 label that ends in \u00e0", "read", `${job}    steps:\n      - uses: ${source}@${old} # v1.0.0\u00e0\n`, 1],
  ["W15 label of U+4E20", "read", `${job}    steps:\n      - uses: ${source}@${old} # \u4e20\n`, 1],
  ["W75 source in upper case, NBSP in the label", "read", `${job}    steps:\n      - uses: ${source.toUpperCase()}@${old} #\u00a0v1\n`, 1],
  // A double-quoted pin with escapes: the bump skipped the file, as its
  // text did not name the source. It now reads each file that names the
  // source with escapes too, and leaves a pin that parsePin() cannot read
  // with a warning.
  ["W24 escaped slash in a double-quoted pin, and a plain pin", "warn", `${job}    steps:\n      - uses: "qoax-community\\/qoax-agent-skills@${old}" # v1.0.0\n      - uses: ${pin}\n`, 6],
  ["W25 escaped slash in a double-quoted pin alone", "warn", `${job}    steps:\n      - uses: "qoax-community\\/qoax-agent-skills@${old}" # v1.0.0\n`, 6],
  ["W26 \\x73 in the repository name", "warn", `${job}    steps:\n      - uses: "qoax-community/qoax-agent-skill\\x73@${old}" # v1.0.0\n      - uses: ${pin}\n`, 6],
  ["W27 \\u0061 in the commit", "warn", `${job}    steps:\n      - uses: "${source}@\\u0061${old.slice(1)}" # v1.0.0\n`, 6],
  ["escaped line break inside the source", "warn", `${job}    steps:\n      - uses: "qoax-community/qoax-\\\n          agent-skills@${old}" # v1.0.0\n`, 6],
  // Every YAML escaped line break counts, not only \n: a lone CR, NEL, LS
  // or PS, and \n followed by empty lines. A file whose only mention of the
  // source is split so must warn, not be skipped.
  ["Y01 escaped lone CR inside the source", "warn", `on: push\njobs:\n  x:\n    uses: "qoax-community/qoax-agent-sk\\\r  ills@${old}" # v1.0.0\n`, 4],
  ["Y02 escaped NEL inside the source", "warn", `on: push\njobs:\n  x:\n    uses: "qoax-community/qoax-agent-sk\\\u0085  ills@${old}" # v1.0.0\n`, 4],
  ["Y03 escaped LS inside the source", "warn", `on: push\njobs:\n  x:\n    uses: "qoax-community/qoax-agent-sk\\\u2028  ills@${old}" # v1.0.0\n`, 4],
  ["Y04 escaped PS inside the source", "warn", `on: push\njobs:\n  x:\n    uses: "qoax-community/qoax-agent-sk\\\u2029  ills@${old}" # v1.0.0\n`, 4],
  ["Y07 escaped line break and an empty line inside the source", "warn", `on: push\njobs:\n  x:\n    uses: "qoax-community/qoax-agent-sk\\\n\n      ills@${old}" # v1.0.0\n`, 4],
  // A pin that the reader reads as no pin line: a step or a job as a flow
  // mapping, steps as a flow list, a uses: value in a block scalar, a uses:
  // key in another spelling or outside a step or a job, a path in the
  // source pinned by commit. The rule of checkMentions() covers each.
  ["N16 steps as a flow list", "warn", `${job}    steps: [{uses: ${source}@${old}}, {run: echo}]\n`, 5],
  ["R40 step as a flow mapping with more keys", "warn", `${job}    steps:\n      - {uses: ${source}@${old}, with: {a: "b"}}\n      - uses: ${pin}\n`, 6],
  ["W64 job as a flow mapping", "warn", `on: push\njobs:\n  x: {uses: ${source}@${old}}\n  y:\n    uses: ${pin}\n`, 3],
  ["W65 uses: value in a block scalar", "warn", `${job}    steps:\n      - uses: >-\n          ${source}@${old}\n      - uses: ${pin}\n`, 7],
  ["W58 Uses in upper case", "warn", `${job}    steps:\n      - Uses: ${pin}\n      - uses: ${pin}\n`, 6],
  ["W08 zero-width space before uses", "warn", `${job}    steps:\n      - \u200buses: ${pin}\n      - uses: ${pin}\n`, 6],
  ["uses: key under the env: of a job", "warn", `${job}    env:\n      uses: ${pin}\n    steps:\n      - uses: ${pin}\n`, 6],
  ["R42 path in the source pinned by commit", "warn", `on: push\njobs:\n  x:\n    uses: "${source}/.github/workflows/r.yml@${old}" # v1.0.0 keep\n    secrets: inherit\n`, 4],
  // A pin at another commit whose label is the release (v2.0.0) or a later
  // one: the bump does not go back, and now says so.
  ["pin at another commit with a later label", "warn", `${job}    steps:\n      - uses: ${source}@${old} # v3.0.0\n      - uses: ${pin}\n`, 6],
  ["pin at another commit with the label of the release", "warn", `on: push\njobs:\n  x:\n    uses: ${source}@${old} # v2.0.0\n`, 4],
  // The source where it is no pin: in comments, in a run: block, in a
  // value of another key and as a pin by a tag or a branch. These stay
  // with no warning, and the pin next to them moves.
  ["source in comments, a run: block, values and tag pins", "read", `# ${source}@${old}\n${job}    env:\n      SOURCE: ${source}\n      REPO: "${source}"\n    steps:\n      - run: |\n          uses: ${source}@${old}\n      - uses: ${source}@v1.0.0\n      - uses: "${source}/sub@main" # tag\n      - uses: ${pin} # ${source}\n      - uses: actions/checkout@${old} # v4.0.0\n`, 1],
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

const utf8 = (buf) => {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return true;
  } catch {
    return false;
  }
};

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
    const run = spawnSync(process.execPath, [join(here, "bump-action-pin.mjs"), "--root", dir, "--source", source, "--tag", "v2.0.0", "--commit", "b".repeat(40)], { encoding: "utf-8" });
    if (run.status !== 0) return bad(name, `bump-action-pin.mjs failed with status ${run.status}: ${run.stderr.trim().split("\n").pop()}`);
    const after = readFileSync(file);
    if (utf8(bytes) && !utf8(after)) return bad(name, "the pin change made bytes that are not UTF-8");
    const warning = /^::warning [^\n]*?line (\d+):/m.exec(run.stderr);
    if (want === "warn") {
      // The reader may read it: each line that it names must still be a
      // uses: key of a step or a job.
      const parsed = reader instanceof Error ? null : parserPins(bytes.toString("utf-8"));
      const extra = parsed ? [...reader].filter((line) => !parsed.has(line)) : [];
      if (extra.length) return bad(name, `the reader names line(s) ${extra.map((l) => l + 1).join(", ")}, which are no uses: key of a step or a job`);
      if (!after.equals(bytes)) return bad(name, "bump-action-pin.mjs changed it, but must leave it with a warning");
      if (!warning || Number(warning[1]) !== moves) return bad(name, `no warning that names line ${moves}: ${run.stderr.trim() || "no warning"}`);
      console.log(`ok   ${name}: left with a warning (${run.stderr.trim().replace(/^.*?"\.github\/workflows\/w\.yml": /, "").slice(0, 110)})`);
      return;
    }
    if (want === "read" && run.stderr.trim()) return bad(name, `bump-action-pin.mjs warned: ${run.stderr.trim()}`);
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
// A pin with no label whose value goes on in the next line: the bump and
// check-staged-update.mjs refuse it also where the reader would read it.
{
  const name = "pinGoesOn() sees a value that goes on";
  const lines = [`      - uses: ${source}@${old}`, "", "        # c", "          more", `      - uses: ${source}@${old}`, "        with:", `    uses: ${source}@${old}`, "     x", `      - uses: ${source}@${old}`, "       x"];
  // The pins at lines 0, 4, 6 and 8: the value of 0 goes on past a blank
  // and a comment line, 4 has a key after it, 6 and 8 a line further in.
  const want = { 0: true, 4: false, 6: true, 8: true };
  const got = typeof pinReader.pinGoesOn === "function" && Object.keys(want).map((i) => pinReader.pinGoesOn(lines, Number(i)));
  if (!got) bad(name, "lib/pin.mjs has no pinGoesOn()");
  else if (got.join() !== Object.values(want).join()) bad(name, `got ${got.join()}`);
  else console.log(`ok   ${name}`);
}
// The reader takes linear time: a long line with no colon took seconds
// before round 6.
{
  const name = "long lines";
  const start = Date.now();
  for (const line of [`    a${" ".repeat(100000)}b`, `    a${" x".repeat(100000)}: v`, `    k: ${"a:".repeat(100000)}`, `    k: [${"'a', ".repeat(50000)}b]`]) {
    try {
      usesLines(`on: push\njobs:\n  x:\n${line}\n`);
    } catch {
      // Refused is fine; only the time counts.
    }
  }
  const ms = Date.now() - start;
  if (ms > 1000) bad(name, `the reader took ${ms} ms`);
  else console.log(`ok   ${name}: ${ms} ms`);
}
// The workflow of each consumer is templates/agent-skills.yml with commit
// pins: the reader must read it and the bump must move both pins.
{
  const template = readFileSync(join(here, "..", "templates", "agent-skills.yml"), "utf-8");
  const pinned = template.replaceAll(`${source}@v1.0.0`, `${source}@${old} # v1.0.0`);
  if (pinned === template) bad("template with commit pins", "templates/agent-skills.yml has no pin at v1.0.0");
  else check("template with commit pins", Buffer.from(pinned, "utf-8"), "read", 2);
}
for (const file of process.argv.slice(2)) check(file, readFileSync(file), "read");
if (failed) {
  console.log(`${failed} case(s) failed.`);
  process.exit(1);
}
console.log("The pin reader agrees with the YAML parser.");
