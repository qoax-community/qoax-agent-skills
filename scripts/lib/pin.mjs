// The pin lines of an action, shared by bump-action-pin.mjs (the change) and
// check-staged-update.mjs (the check), so that both read a file the same way.
//
// A pin line is a line that holds the `uses:` key of a step (a mapping in
// the list jobs.<id>.steps) or of a job (jobs.<id>.uses), with the value on
// the same line:
//   uses: OWNER/REPO@<40 hex> # vX.Y.Z and more text
// A `steps:` list anywhere else (under strategy.matrix, container or with:)
// holds no steps, so its `uses:` keys are no pin lines. The value may be in
// quotes when the quote closes right after the commit:
//   uses: 'OWNER/REPO@<40 hex>' # vX.Y.Z
// A value such as 'OWNER/REPO@<40 hex> # vX.Y.Z', where the label is inside
// the quotes, is no pin: the comment is part of the scalar, and a change of
// the label could move or drop the closing quote.
//
// usesLines() does not model YAML. It reads only a small subset of it, the
// one that workflow files use, and throws for anything else, so that the
// caller leaves that file as it is and reports it. The subset:
// - block mappings and block lists, with each key or "- " at the indent of
//   its mapping or list (a list may be at the indent of its key), and each
//   key once in its mapping;
// - keys that are plain, or quoted on one line ("..." with no backslash);
// - values on the line of their key or "- ": a plain scalar that ends on its
//   line, a quoted scalar that closes on its line, a flow collection ([...]
//   or {...}) that closes on its line, or a block scalar (| or >, with an
//   optional - or +, no indent digit), whose lines are all at least as far
//   in as its first line;
// - comments and blank lines.
// It throws for: anchors (&), aliases (*), tags (!), merge keys (<<),
// explicit keys (?), directives (%), document markers (--- and ...), a
// plain scalar that goes on in the next line, a quoted scalar or a flow
// collection over more than one line, a value on the line after its key, a
// line that is not at the indent of a container that can take it, a second
// root node (a line with less indent than the first line with text, or a
// key after a root list), a tab anywhere but in a comment or in the text of
// a block scalar (also between a key or "- " and its value, where YAML
// takes it as a blank), a colon and a blank inside a plain value, a key
// twice in a mapping, a `uses:` key of a step or a job in quotes or with a
// blank before its colon (the bump would leave its pin), control
// characters, surrogates and noncharacters (U+FFFE, U+FFFF and the rest),
// line breaks other than \n and \r\n, and a byte order mark after the
// start. A line inside a block scalar is never a pin line, also when its
// text starts with `uses:`.
// OWNER/REPO matches without regard to case, as GitHub reads it. The text
// after the version label stays. With no `#` comment, only blanks may follow
// the commit. The comment needs a blank before its `#`, as in YAML. A
// comment with no text moves as no comment.
//
// checkMentions() makes "no pin stays with no word" a general rule rather
// than a list of forms: in a file that usesLines() reads, each mention of
// the source, in any case and with any YAML escape, that could be the
// value of a uses: key of a step or a job must be a pin line that
// parsePin() reads (or a pin by a tag or a branch, which stays by design).
// The bump leaves any other such file as it is and names the line in a
// warning.
//
// lineShapes() gives the shape of each line as the reader sees it: the
// scalar or container that the line is in, its key and path, and the kind
// of its value (plain, quoted, block scalar, flow collection, empty). A pin
// change must keep the shape of every line, so the callers compare the
// shapes before and after.

// Marks a list entry in a path, so that no key (also not "-") is taken for it.
const ITEM = Symbol("list entry");
const pathText = (path) => path.map((p) => (p === ITEM ? "-" : JSON.stringify(p))).join("/");

export const version = (name) => {
  const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(name ?? "");
  return match ? match.slice(1).map(Number) : null;
};
export const compareVersions = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

// The index of the closing quote of a scalar that starts at text[from], or -1
// when the scalar goes on in the next line.
function closingQuote(text, from, quote) {
  for (let i = from; i < text.length; i++) {
    if (quote === '"' && text[i] === "\\") i++;
    else if (text[i] === quote) {
      if (quote === "'" && text[i + 1] === "'") i++;
      else return i;
    }
  }
  return -1;
}

// Blanks, or a comment after at least one blank: YAML parsers differ on a
// # right after a closing quote, so the reader refuses it.
const onlyComment = (text) => /^(?:[ ]*|[ ]+#.*)$/.test(text);

// The line breaks that YAML 1.1 knows besides \n and \r\n: a lone \r, NEL
// (U+0085), LS (U+2028) and PS (U+2029). The runner may break a line there,
// so a file with one of them throws, and so does a byte order mark after the
// start. The callers give the bytes of the file as latin1, so the check
// reads the text again as UTF-8 first.
const OTHER_BREAK = /\r(?!\n)|[\u0085\u2028\u2029]/;
const BOM = /^(?:\ufeff|\u00ef\u00bb\u00bf)/;
// Characters that YAML does not allow in a file (C0 and C1 controls but tab
// and the line breaks, DEL, surrogates, U+FFFE and U+FFFF), the other
// noncharacters (U+FDD0 to U+FDEF and the last two of each plane), and the
// replacement character, which stands for bytes that are not UTF-8.
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u0084\u0086-\u009f\ufffd]|\p{Surrogate}|\p{Noncharacter_Code_Point}/u;

const BLANK = (c) => c === " " || c === "\t";

// The key at the start of T: { raw, name, end }, with end the index after
// its colon, or null when T does not start with a key. A plain key holds no
// # and no tab and does not start with an indicator; a quoted key closes on
// its line, holds no tab and, in double quotes, has no escape. The colon
// needs a blank or the end of the line after it. The scan is linear in the
// length of T.
function keyOf(t) {
  const colonAt = (k) => t[k] === ":" && (k + 1 === t.length || t[k + 1] === " ");
  if (t[0] === '"' || t[0] === "'") {
    const close = closingQuote(t, 1, t[0]);
    if (close < 0) return null;
    let k = close + 1;
    while (t[k] === " ") k++;
    if (!colonAt(k)) return null;
    const raw = t.slice(0, close + 1);
    if ((t[0] === '"' && raw.includes("\\")) || raw.includes("\t")) return null;
    return { raw, name: t[0] === '"' ? raw.slice(1, -1) : raw.slice(1, -1).replaceAll("''", "'"), end: k + 1 };
  }
  const first = t[0];
  if (first === undefined || BLANK(first) || "\"'#?:,[]{}&*!|>%@`".includes(first)) return null;
  if (first === "-" && (t[1] === undefined || BLANK(t[1]) || t[1] === "#")) return null;
  for (let k = 1; k < t.length; k++) {
    if (t[k] === "#" || t[k] === "\t") return null;
    if (colonAt(k)) {
      let e = k;
      while (t[e - 1] === " ") e--;
      const raw = t.slice(0, e);
      return { raw, name: raw, end: k + 1 };
    }
  }
  return null;
}

// Checks a flow collection ([...] or {...}) that starts a value. It must end
// on its line, and the reader follows its quoted scalars only where no YAML
// parser can read them in another way. So it throws for:
// - a quote that does not start a scalar: inside a plain scalar (a'b, a 'b,
//   a:'b), right after a colon with no blank ("a":'b'), or after a quoted
//   scalar or a closing bracket with no comma or colon between them;
// - a colon right after a quoted scalar or a closing bracket with no blank
//   after it ("a":b);
// - # right after a quoted scalar or a bracket (a comment needs a blank
//   before it), a [, {, &, *, !, |, >, %, @, ` or ? at the start of a
//   scalar where it is no bracket of a nested collection, and a merge key;
// - a bracket inside a plain scalar, two commas in a row, a closing bracket
//   that has no opening one, and text after the collection.
// Returns the index of the # of its comment, or the length of V.
function flow(i, v) {
  const fail = (why) => {
    throw new Error(`line ${i + 1}: ${why}`);
  };
  // start: at the start of a node (after [, {, a comma or a colon and a
  // blank); plain: inside a plain scalar; after: after a quoted scalar or a
  // closing bracket.
  let state = "start";
  let depth = 0;
  let comma = true; // the last token was [, { or a comma
  for (let j = 0; j < v.length; j++) {
    const c = v[j];
    const blankBefore = j === 0 || BLANK(v[j - 1]);
    if (BLANK(c)) continue;
    if (c === "#" && blankBefore) return depth === 0 ? j : fail("a flow collection over more than one line");
    if (depth === 0 && j > 0) fail("text after a flow collection");
    if (c === '"' || c === "'") {
      if (state !== "start") fail("a quote inside a plain scalar of a flow collection, or right after a colon or a quoted scalar");
      j = closingQuote(v, j + 1, c);
      if (j < 0) fail("a flow collection over more than one line");
      state = "after";
      comma = false;
    } else if (c === "[" || c === "{") {
      if (state !== "start") fail("a bracket inside a plain scalar of a flow collection");
      depth++;
      comma = true;
    } else if (c === "]" || c === "}") {
      if (--depth < 0) fail("a closing bracket with no opening one");
      state = "after";
      comma = false;
    } else if (c === ",") {
      if (comma) fail("an empty entry in a flow collection");
      state = "start";
      comma = true;
    } else if (c === ":") {
      const next = v[j + 1];
      const indicator = next === undefined || BLANK(next) || ",[]{}".includes(next);
      if (state === "after" && !BLANK(next ?? " ")) fail("a colon with no blank after a quoted scalar or a bracket");
      if (indicator || state === "after") {
        state = "start";
        comma = false;
      } else if (state === "start") state = "plain";
    } else if (state === "start") {
      if (/[#&*!|>%@`?]/.test(c) || (c === "-" && (v[j + 1] === undefined || BLANK(v[j + 1])))) fail(`a ${c} at the start of a scalar of a flow collection`);
      if (c === "<" && v[j + 1] === "<") fail("a merge key in a flow collection");
      state = "plain";
      comma = false;
    } else if (state === "after") fail("text after a quoted scalar or a bracket in a flow collection");
    // A plain scalar goes on: letters, blanks, and # or a colon with no blank.
  }
  if (depth !== 0) fail("a flow collection over more than one line");
  return v.length;
}

// Checks a plain value: it must not start with an indicator, and up to its
// comment (a # after a blank) it must not hold a colon before a blank or
// the end, which YAML reads as a key. Returns the index of the # of its
// comment, or the length of V.
function plainValue(i, v) {
  const fail = (why) => {
    throw new Error(`line ${i + 1}: ${why}`);
  };
  if ("&*!".includes(v[0])) fail("an anchor, an alias or a tag");
  if ("%@`,]}".includes(v[0]) || ("-?:".includes(v[0]) && (v[1] === undefined || BLANK(v[1])))) fail(`a value that starts with ${v[0]}`);
  for (let k = 0; k < v.length; k++) {
    if (v[k] === "#" && k > 0 && BLANK(v[k - 1])) return k;
    if (v[k] === ":" && (k + 1 === v.length || BLANK(v[k + 1]))) fail("a colon and a blank inside a plain value");
  }
  return v.length;
}

// Returns a Set with the 0-based index of each line that holds the `uses:`
// key of a step or a job. TEXT is the file as latin1 (or as a string with
// characters above U+00FF, then as it is). Lines end with \n; a \r before it
// is ignored. A byte order mark at the start is ignored.
export function usesLines(text) {
  return read(text).found;
}

// Returns an array with the shape of each line of TEXT (see the top of this
// file). It throws where usesLines() throws.
export function lineShapes(text) {
  return read(text).shape;
}

function read(text) {
  const bom = BOM.exec(text)?.[0] ?? "";
  const body = text.slice(bom.length);
  const decoded = /[^\x00-\xff]/.test(body) ? body : Buffer.from(body, "latin1").toString("utf-8");
  const other = OTHER_BREAK.exec(decoded);
  if (other) throw new Error(`line ${decoded.slice(0, other.index).split("\n").length}: a line break that is not \\n or \\r\\n`);
  if (decoded.includes("\ufeff")) throw new Error("a byte order mark after the start");
  const control = CONTROL.exec(decoded);
  if (control) throw new Error(`line ${decoded.slice(0, control.index).split("\n").length}: a control character, a noncharacter or a byte that is not UTF-8`);
  const lines = body.split("\n").map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line));
  const found = new Set();
  const shape = lines.map(() => "");
  // What checkMentions() needs of each line: for a line of a block scalar,
  // the key of that scalar (block); for a line with a key or a "- ", its
  // keys (raw, as in the file), the kind of its value and the text of the
  // value up to its comment.
  const info = lines.map(() => null);
  let parts = []; // the shape of the line that node() reads
  const stack = []; // {col, type: "map"|"seq", path, key, keys, open}
  // A block scalar: its key or "- " is at col; indent is the indent of its
  // first line with text, blank the most blanks of a line before that one.
  let block = null;
  let root = false; // a line with text was read
  const fail = (i, why) => {
    throw new Error(`line ${i + 1}: ${why}`);
  };

  // The value after a key or a "- " at column col, from text (with the
  // blanks before it taken away). Returns true when the value is empty, so
  // that a child node follows. A tab before the comment of the line throws:
  // YAML takes a tab between a key or "- " and its value as a blank, so
  // "key: <tab>'x" is a quoted scalar, and the checks below would take it
  // for a plain one.
  const value = (i, v, col, key) => {
    let comment;
    if (v === "" || /^#/.test(v)) {
      parts.push("empty");
      return true;
    }
    if (v[0] === "|" || v[0] === ">") {
      if (!/^[|>][+-]?(?:[ ]+#.*)?[ ]*$/.test(v)) fail(i, "a block scalar header with an indent digit or text after it");
      block = { col, indent: null, blank: 0, key };
      comment = v.indexOf("#");
      parts.push("block");
    } else if (v[0] === '"' || v[0] === "'") {
      const end = closingQuote(v, 1, v[0]);
      if (end < 0) fail(i, "a quoted scalar over more than one line");
      if (!onlyComment(v.slice(end + 1))) fail(i, "text after a quoted scalar");
      comment = v.indexOf("#", end + 1);
      parts.push(`quoted ${v[0]}`);
    } else if (v[0] === "[" || v[0] === "{") {
      comment = flow(i, v);
      parts.push("flow");
    } else {
      comment = plainValue(i, v);
      parts.push("plain");
    }
    const text = v.slice(0, comment < 0 ? v.length : comment);
    if (text.includes("\t")) fail(i, "a tab outside a comment and a block scalar");
    info[i].kind = parts[parts.length - 1];
    info[i].value = text;
    return false;
  };

  // A node at column col with text t, inside the container top (or none).
  const node = (i, col, t, top) => {
    if (/^-([ ]|$)/.test(t)) {
      let seq;
      if (top && top.col === col && top.type === "seq") seq = top;
      else if (top && top.col === col && top.type === "map" && top.open) {
        seq = { col, type: "seq", path: [...top.path, top.key], open: false };
        top.open = false;
        stack.push(seq);
      } else if (!top || top.col < col) {
        if (top && !top.open) fail(i, "a list where a value is already set");
        seq = { col, type: "seq", path: top ? [...top.path, top.type === "map" ? top.key : ITEM] : [], open: false };
        if (top) top.open = false;
        stack.push(seq);
      } else fail(i, "a list entry in a mapping");
      parts.push(`${pathText(seq.path)}/- @${col}`);
      const after = t.slice(1).replace(/^[ ]+/, "");
      const inner = col + (t.length - after.length);
      seq.open = false;
      if (after === "" || after.startsWith("#")) {
        seq.open = true;
        parts.push("empty");
        return;
      }
      if (/^-([ ]|$)/.test(after) || keyOf(after)) {
        // The entry is the list or mapping that starts here. Once it is
        // read, the entry has its value: a line between the "- " and that
        // node is no part of it.
        seq.open = true;
        node(i, inner, after, seq);
        seq.open = false;
        return;
      }
      value(i, after, col, null);
      return;
    }
    const key = keyOf(t);
    if (!key) {
      if (/^[?]([ ]|$)/.test(t)) fail(i, "an explicit key");
      if (/^[&!*]/.test(t)) fail(i, "an anchor, an alias or a tag");
      if (/^%/.test(t)) fail(i, "a directive");
      fail(i, "a line that is not a key or a list entry");
    }
    let map;
    if (top && top.col === col && top.type === "map") map = top;
    else if (!top || top.col < col) {
      if (top && !top.open) fail(i, "a mapping where a value is already set");
      map = { col, type: "map", path: top ? [...top.path, top.type === "map" ? top.key : ITEM] : [], keys: new Set(), open: false };
      if (top) top.open = false;
      stack.push(map);
    } else fail(i, "a key at the indent of a list");
    const name = key.name;
    if (name === "<<") fail(i, "a merge key");
    if (map.keys.has(name)) fail(i, `the key ${JSON.stringify(name)} twice in a mapping`);
    map.keys.add(name);
    map.key = name;
    info[i].keys.push(key.raw);
    parts.push(`${pathText([...map.path, name])} @${col}`);
    const rest = t.slice(key.end).replace(/^[ ]+/, "");
    map.open = value(i, rest, col, key.raw);
    const p = map.path;
    // Only jobs.<id>.steps holds steps, and only jobs.<id> is a job: a
    // steps: list under strategy.matrix, container or with: is a value, and
    // so is a jobs: list.
    const isJob = p.length === 2 && p[0] === "jobs" && p[1] !== ITEM;
    const isStep = p.length === 4 && p[0] === "jobs" && p[1] !== ITEM && p[2] === "steps" && p[3] === ITEM;
    // A uses: key of a step or a job in quotes or with a blank before its
    // colon is a uses: key for YAML, but parsePin() and the check read only
    // `uses:`: the bump would leave its pin as it is and say nothing.
    if (name === "uses" && (isStep || isJob) && (key.raw !== "uses" || key.end !== "uses:".length)) fail(i, "a uses: key in quotes or with a blank before its colon");
    if (name === "uses" && !map.open && (isStep || isJob)) {
      found.add(i);
      parts.push("pin");
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const indent = /^[ ]*/.exec(line)[0].length;
    const body = line.slice(indent);
    if (block) {
      if (body === "") {
        shape[i] = "in block";
        if (block.indent === null) block.blank = Math.max(block.blank, indent);
        continue;
      }
      if (indent > block.col) {
        shape[i] = "in block";
        info[i] = { block: block.key };
        if (block.indent === null) {
          block.indent = indent;
          if (block.blank > indent) fail(i, "a blank line in a block scalar with more blanks than its first line");
        } else if (indent < block.indent) fail(i, "a line of a block scalar with less indent than its first line");
        continue;
      }
      block = null;
    }
    if (body === "" || body.startsWith("#")) continue;
    if (body[0] === "\t") fail(i, "a tab in the indent");
    if (indent === 0 && /^(---|\.\.\.)([ \t]|$)/.test(body)) fail(i, "a document marker");
    if (indent === 0 && body[0] === "%") fail(i, "a directive");
    // Close each container that is more indented than this line. A list at
    // the indent of its key closes before the next key of that mapping.
    while (stack.length && stack[stack.length - 1].col > indent) stack.pop();
    let top = stack[stack.length - 1];
    if (top && top.col === indent && top.type === "seq" && !/^-([ ]|$)/.test(body)) {
      stack.pop();
      top = stack[stack.length - 1];
    }
    // The first line with text starts the root node. A later line that no
    // container of it can take (less indent than that line, or a key after
    // a root list) would start a second root node, which YAML refuses.
    if (!top && root) fail(i, "a second root node, or a line with less indent than the first line");
    root = true;
    parts = [];
    info[i] = { keys: [], kind: "empty", value: "" };
    node(i, indent, body, top);
    shape[i] = parts.join(" ");
  }
  return { found, shape, info, lines };
}

// The parts of a pin line of SOURCE: head (up to the repository), commit,
// quote (the closing quote or ""), label (after #, or undefined) and rest
// (the text after the label). null when the line is not a pin of SOURCE.
// A value in quotes is a pin only when the same quote closes right after
// the commit, so the label is always in a comment, never in the scalar.
// The label is the text after the # up to the next blank (a space or a
// tab, as in YAML; the line is latin1, so a byte of a UTF-8 character such
// as 0xA0 is part of the label, never the end of it). A comment with no
// text ("#" or "# ") is no label: the pin then moves as one with no comment.
export function parsePin(line, source) {
  const repo = [...source]
    .map((c) => (/[a-z]/i.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c.replace(/[.\\-]/g, "\\$&")))
    .join("");
  const re = new RegExp(`^([ ]*(?:-[ ]+)?uses:[ ]*(["']?)${repo})@([0-9a-f]{40})\\2(?:[ \\t]+#[ \\t]*([^ \\t\\r]+)([^\\n]*)|((?:[ \\t]+#)?[ \\t\\r]*))$`);
  const match = re.exec(line);
  if (!match) return null;
  return { head: match[1], commit: match[3], quote: match[2], label: match[4], rest: match[4] === undefined ? match[6] : match[5] };
}

// TEXT read leniently, as a double-quoted scalar of YAML would be: \xXX,
// \uXXXX and \UXXXXXXXX are their character, a backslash before any other
// character is that character, and an escaped line break with the blanks
// after it goes. NUL goes too, so a file in UTF-16 still shows its text. All
// in lower case. The callers use it only to find the source, also where the
// text is no double-quoted scalar: a false hit only leaves a file to a
// person, with a warning.
function loose(text) {
  return text
    .replace(/\0/g, "")
    .replace(/\\(?:\r\n|[\r\n\u0085\u2028\u2029])[\s\u0085\u2028\u2029]*/g, "")
    .replace(/\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8})|([^]))/g, (all, x, u, big, other) => {
      if (other !== undefined) return other;
      const code = parseInt(x ?? u ?? big, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    .toLowerCase();
}

// True when TEXT (latin1, or a string) names SOURCE in any case, also
// with escapes (see loose()), as a part of a longer name too. The bump
// reads only such files.
export function namesSource(text, source) {
  const decoded = /[^\x00-\xff]/.test(text) ? text : Buffer.from(text, "latin1").toString("utf-8");
  return loose(text).includes(source.toLowerCase()) || loose(decoded).includes(source.toLowerCase());
}

// The lines of a file that name SOURCE as a repository (not as the start of
// a longer name such as SOURCE-bot), in any case and with escapes.
const sourceRe = (source) => new RegExp(`(?<![\\w.-])${source.toLowerCase().replace(/[.\\-]/g, "\\$&")}(?![\\w.-])`);

// A key that may be meant as uses: in any case, in quotes, with escapes,
// blanks of any kind (also no-break and zero-width spaces) or format
// characters in it or around it.
const usesLike = (raw) => loose(raw).replace(/["']|[\p{White_Space}\p{Cf}]/gu, "") === "uses";
// Text with a uses: key in it, in any spelling, also after a "-" or a
// bracket that YAML does not read as one (such as "-<NBSP>uses:").
const hasUsesKey = (text) => /(?:^|[^\p{L}\p{N}_])["']?uses["']?:/u.test(loose(text).replace(/[\p{White_Space}\p{Cf}]/gu, ""));

// Returns null when each mention of SOURCE in TEXT that could be the value
// of the uses: key of a step or a job is a pin line that parsePin() reads,
// or a pin by a tag or a branch name, which stays by design. Otherwise it
// returns "line N: why" for the first other one. TEXT must be a file that
// usesLines() reads. The rule is general: SOURCE may appear, in any case
// and with any escapes, only
// - in a comment, or in the text of a block scalar whose key is no uses:
//   key in any spelling;
// - in a plain or quoted value of a key that is not uses (in any
//   spelling), or of a list entry that holds no uses: key: a value that
//   GitHub never reads as an action;
// - as the value of a pin line (usesLines()) that parsePin() reads, or of
//   one that names a tag or a branch of SOURCE (no commit, no escape).
// Anywhere else it may be a pin that the bump would leave as it is with no
// word: a flow collection (such as a step written as {uses: ...}), a uses:
// value in a block scalar, a pin with escapes, with its label inside the
// quotes, with text that is no comment after the commit or of a path in
// SOURCE, a uses: key in another spelling (also one that YAML reads as
// part of a plain scalar, such as "-<NBSP>uses: ..." or "- uses:<NBSP>...")
// or outside jobs.<id> and jobs.<id>.steps. A flow collection with a uses:
// key in it is refused too.
// A false hit only makes the bump leave the file to a person.
export function checkMentions(text, source) {
  const { found, info, lines } = read(text);
  const latin1 = !/[^\x00-\xff]/.test(text);
  const utf8 = (s) => (latin1 ? Buffer.from(s, "latin1").toString("utf-8") : s);
  const re = sourceRe(source);
  const names = (s) => re.test(loose(utf8(s)));
  const isUses = (raw) => usesLike(utf8(raw));
  for (let i = 0; i < lines.length; i++) {
    const line = info[i];
    if (!line) continue;
    const at = `line ${i + 1}`;
    if ("block" in line) {
      if (line.block !== null && isUses(line.block) && names(lines[i])) return `${at}: a uses: value in a block scalar that names ${source}`;
      continue;
    }
    if (line.kind === "flow" && (names(line.value) || hasUsesKey(utf8(line.value)))) {
      return `${at}: a flow collection that names ${source} or has a uses: key`;
    }
    if (!names(line.value)) continue;
    if (found.has(i)) {
      if (parsePin(lines[i], source)) continue;
      const value = line.value.trimEnd();
      const quoted = line.kind.startsWith("quoted") && !value.includes("\\");
      const scalar = quoted ? value.slice(1, -1) : line.kind === "plain" ? value : null;
      const ref = scalar === null ? null : new RegExp(`^${source.replace(/[.\\-]/g, "\\$&")}(?:/[\\w./-]+)?@([\\w./-]+)$`, "i").exec(scalar);
      if (ref && !/^[0-9a-f]{40}$/i.test(ref[1])) continue;
      return `${at}: a uses: value that names ${source} but is no pin that the bump reads (escapes, a path, a label inside the quotes or text after the commit)`;
    }
    const entry = line.keys.length === 0 && line.kind === "plain" ? line.value : "";
    if (line.keys.some(isUses) || hasUsesKey(utf8(line.keys.map((key) => `${key}:`).join(" ") + entry))) return `${at}: a uses: key that names ${source} but is no uses: key of a step or a job as the bump reads it`;
  }
  return null;
}

// True when the pin at line I of LINES (split at \n) has no label and a
// later line with text, past blank and comment lines, is further in than
// its "- " and not at the indent of its uses: key. YAML reads that line as
// more text of the plain value of the pin, so " # vX" at the end of the pin
// line would cut the value there. The callers refuse such a pin.
export function pinGoesOn(lines, i) {
  const head = /^([ ]*)(?:-[ ]+)?/.exec(lines[i]);
  const dash = head[1].length;
  const key = head[0].length;
  for (let j = i + 1; j < lines.length; j++) {
    const line = lines[j].endsWith("\r") ? lines[j].slice(0, -1) : lines[j];
    const indent = /^[ ]*/.exec(line)[0].length;
    const body = line.slice(indent);
    if (body === "" || body[0] === "#") continue;
    return body[0] === "\t" || indent > key || (indent > dash && indent < key);
  }
  return false;
}

// The line of a parsePin result with the pin at COMMIT # TAG. A \r at the
// end stays at the end.
export function pinnedLine(pin, commit, tag) {
  const cr = pin.rest.endsWith("\r") ? "\r" : "";
  const rest = pin.label === undefined ? "" : pin.rest.slice(0, pin.rest.length - cr.length);
  return `${pin.head}@${commit}${pin.quote} # ${tag}${rest}${cr}`;
}
