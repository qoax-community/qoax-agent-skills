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
// usesLines() finds those keys with a small reader of the YAML block
// structure. It knows block scalars (`run: |`, `script: >-`), quoted
// scalars that go over more than one line, plain scalars that go on in more
// indented lines, comments, and lists at the same indent as their key. A
// line inside any scalar is never a pin line, also when its text starts
// with `uses:`. For YAML that the reader does not know (a tab in the indent,
// a flow collection over more than one line, a quote in a flow collection
// that YAML parsers may read in two ways (see flow()), an explicit key, more
// than one document) it throws, and the caller leaves that file as it is.
// OWNER/REPO matches without regard to case, as GitHub reads it. The text
// after the version label stays. With no `#` comment, only blanks may follow
// the commit. The comment needs a blank before its `#`, as in YAML.
//
// lineShapes() gives the shape of each line as the reader sees it: the
// scalar or container that the line is in, its key and path, and the kind
// of its value (plain, quoted and whether the quote closes on the line,
// block scalar, flow collection, empty). A pin change must keep the shape
// of every line, so the callers compare the shapes before and after.

// Marks a list entry in a path, so that no key (also not "-") is taken for it.
const ITEM = Symbol("list entry");
const pathText = (path) => path.map((p) => (p === ITEM ? "-" : JSON.stringify(p))).join("/");

export const version = (name) => {
  const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(name ?? "");
  return match ? match.slice(1).map(Number) : null;
};
export const compareVersions = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

const KEY_RE = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s"'#\-?:,[\]{}&*!|>%@`][^#]*?|-[^\s#][^#]*?)[ ]*:(?=[ ]|$)/;
const PROPS_RE = /^(?:[&!][^\s]*[ ]+)*(?:[&!][^\s]*)?[ ]*/;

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

const BLANK = (c) => c === " " || c === "\t";

// Checks a flow collection ([...] or {...}) that starts a value. It must end
// on its line, and the reader follows its quoted scalars only where no YAML
// parser can read them in another way. So it throws for:
// - a quote that does not start a scalar: inside a plain scalar (a'b, a 'b,
//   a:'b), right after a colon with no blank ("a":'b'), or after a quoted
//   scalar or a closing bracket with no comma or colon between them;
// - a colon right after a quoted scalar or a closing bracket with no blank
//   after it ("a":b);
// - # right after a quoted scalar or a bracket (a comment needs a blank
//   before it), and a [, {, &, *, !, |, >, %, @, ` or ? at the start of a
//   scalar where it is no bracket of a nested collection;
// - a bracket inside a plain scalar, two commas in a row, a closing bracket
//   that has no opening one, and text after the collection.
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
    if (c === "#" && blankBefore) return depth === 0 || fail("a flow collection over more than one line");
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
      state = "plain";
      comma = false;
    } else if (state === "after") fail("text after a quoted scalar or a bracket in a flow collection");
    // A plain scalar goes on: letters, blanks, and # or a colon with no blank.
  }
  if (depth !== 0) fail("a flow collection over more than one line");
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
  const lines = body.split("\n").map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line));
  const found = new Set();
  const shape = lines.map(() => "");
  let parts = []; // the shape of the line that node() reads
  const stack = []; // {col, type: "map"|"seq", path, key, open}
  let block = null; // a block scalar: lines with more indent than col, or blank, are its text
  let quote = null; // a quoted scalar that goes on: '"' or "'"
  let plain = null; // a plain scalar: lines with more indent than col go on with it
  let documents = 0;
  const fail = (i, why) => {
    throw new Error(`line ${i + 1}: ${why}`);
  };

  // The value after a key or a "- " at column col, from text. Returns true
  // when the value is empty, so that a child node follows.
  const value = (i, text, col) => {
    let v = text.replace(PROPS_RE, "");
    if (v === "" || v.startsWith("#")) {
      parts.push("empty");
      return true;
    }
    if (/^[|>]/.test(v)) {
      if (!/^[|>][1-9+-]{0,2}[ ]*(#.*)?$/.test(v)) fail(i, "a bad block scalar header");
      block = { col };
      parts.push("block");
    } else if (v[0] === '"' || v[0] === "'") {
      const end = closingQuote(v, 1, v[0]);
      if (end < 0) quote = v[0];
      else if (!onlyComment(v.slice(end + 1))) fail(i, "text after a quoted scalar");
      parts.push(`quoted ${v[0]}${end < 0 ? " open" : ""}`);
    } else if (v[0] === "[" || v[0] === "{") {
      flow(i, v);
      parts.push("flow");
    } else {
      plain = { col };
      parts.push("plain");
    }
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
      if (/^-([ ]|$)/.test(after) || KEY_RE.test(after)) {
        seq.open = true;
        return node(i, inner, after, seq);
      }
      value(i, after, col);
      return;
    }
    const key = KEY_RE.exec(t);
    if (!key) {
      if (/^[?]([ ]|$)/.test(t)) fail(i, "an explicit key");
      if (/^[&!]/.test(t)) fail(i, "a property on a key");
      fail(i, "a line that is not a key or a list entry");
    }
    let map;
    if (top && top.col === col && top.type === "map") map = top;
    else if (!top || top.col < col) {
      if (top && !top.open) fail(i, "a mapping where a value is already set");
      map = { col, type: "map", path: top ? [...top.path, top.type === "map" ? top.key : ITEM] : [], open: false };
      if (top) top.open = false;
      stack.push(map);
    } else fail(i, "a key at the indent of a list");
    let name = key[1];
    if (name[0] === '"') name = JSON.parse(name);
    else if (name[0] === "'") name = name.slice(1, -1).replaceAll("''", "'");
    map.key = name;
    parts.push(`${pathText([...map.path, name])} @${col}`);
    const rest = t.slice(key[0].length);
    map.open = value(i, rest, col);
    const p = map.path;
    // Only jobs.<id>.steps holds steps, and only jobs.<id> is a job: a
    // steps: list under strategy.matrix, container or with: is a value, and
    // so is a jobs: list.
    const isJob = p.length === 2 && p[0] === "jobs" && p[1] !== ITEM;
    const isStep = p.length === 4 && p[0] === "jobs" && p[1] !== ITEM && p[2] === "steps" && p[3] === ITEM;
    if (name === "uses" && key[1] === "uses" && !map.open && (isStep || isJob)) {
      found.add(i);
      parts.push("pin");
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (quote) {
      const end = closingQuote(line, 0, quote);
      shape[i] = `in ${quote}${end < 0 ? "" : " end"}`;
      if (end < 0) continue;
      quote = null;
      if (!onlyComment(line.slice(end + 1))) fail(i, "text after a quoted scalar");
      continue;
    }
    const indent = /^[ ]*/.exec(line)[0].length;
    const body = line.slice(indent);
    if (block) {
      shape[i] = "in block";
      if (body === "" || indent > block.col) continue;
      shape[i] = "";
      block = null;
    }
    if (body === "" || body.startsWith("#")) continue;
    if (body[0] === "\t") fail(i, "a tab in the indent");
    if (plain) {
      shape[i] = "in plain";
      if (indent > plain.col) continue;
      shape[i] = "";
      plain = null;
    }
    if (indent === 0 && /^(---|\.\.\.)([ ]|$)/.test(body)) {
      if (body.startsWith("---") && ++documents > 1) fail(i, "more than one document");
      if (stack.length) fail(i, "a document marker after the content");
      const after = body.slice(3).trimStart();
      if (after !== "" && !after.startsWith("#")) fail(i, "content after a document marker");
      shape[i] = body.slice(0, 3);
      continue;
    }
    // Close each container that is more indented than this line. A list at
    // the indent of its key closes before the next key of that mapping.
    while (stack.length && stack[stack.length - 1].col > indent) stack.pop();
    let top = stack[stack.length - 1];
    if (top && top.col === indent && top.type === "seq" && !/^-([ ]|$)/.test(body)) {
      stack.pop();
      top = stack[stack.length - 1];
    }
    parts = [];
    node(i, indent, body, top);
    shape[i] = parts.join(" ");
  }
  if (quote) fail(lines.length - 1, "a quoted scalar that does not end");
  return { found, shape };
}

// The parts of a pin line of SOURCE: head (up to the repository), commit,
// quote (the closing quote or ""), label (after #, or undefined) and rest
// (the text after the label). null when the line is not a pin of SOURCE.
// A value in quotes is a pin only when the same quote closes right after
// the commit, so the label is always in a comment, never in the scalar.
export function parsePin(line, source) {
  const repo = [...source]
    .map((c) => (/[a-z]/i.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c.replace(/[.\\-]/g, "\\$&")))
    .join("");
  const re = new RegExp(`^([ ]*(?:-[ ]+)?uses:[ ]*(["']?)${repo})@([0-9a-f]{40})\\2(?:[ \\t]+#[ \\t]*(\\S+)([^\\n]*)|([ \\t\\r]*))$`);
  const match = re.exec(line);
  if (!match) return null;
  return { head: match[1], commit: match[3], quote: match[2], label: match[4], rest: match[4] === undefined ? match[6] : match[5] };
}

// The line of a parsePin result with the pin at COMMIT # TAG. A \r at the
// end stays at the end.
export function pinnedLine(pin, commit, tag) {
  const cr = pin.rest.endsWith("\r") ? "\r" : "";
  const rest = pin.label === undefined ? "" : pin.rest.slice(0, pin.rest.length - cr.length);
  return `${pin.head}@${commit}${pin.quote} # ${tag}${rest}${cr}`;
}
