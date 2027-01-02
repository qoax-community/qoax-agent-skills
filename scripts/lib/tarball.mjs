// Read the files of an npm tarball (.tgz) as data, with no tar program and
// no write to the disk. bump-mwg.mjs gets each file of the npm package from
// here: for the gates, for the compare with the upstream git commit and for
// the package report.
//
// npm unpacks the same tarball with its own reader. When two readers see
// different files, a package can hide one from the gates. So readTgz takes
// only the forms that `npm pack` writes. It throws on each other form, and
// the bump stops. It takes:
// - ustar headers with a good checksum, for a regular file or a folder with
//   no content. Each number must be octal with an end, no entry may have a
//   link name, and only zero bytes may follow a text. npm skips an entry when
//   it refuses a field of its header, and then it reads the content of that
//   entry as more headers.
// - a pax header for the next entry, with the records that npm writes and
//   only ASCII text. Its size must be the size in the header of that entry.
//   npm decodes a pax header in the pieces that it gets from the gzip stream,
//   and ignores a record whose decoded length is not the given one. Then it
//   uses the name in the next header. So a character of two bytes can make
//   npm unpack another path, which depends on its place in the stream.
// - after the last entry, two blocks of zero bytes or more, and no other
//   byte.
//
// Each path must be package/..., with no empty, "." or ".." part and no
// backslash. npm removes the first part of each path, whatever it is. No path
// may be there twice. Another letter case or Unicode form is the same path,
// because on some disks the later file replaces the first one.
//
// readTgz(buffer) returns a Map path -> Buffer. Each path has no "package/".

import { gunzipSync } from "node:zlib";

const BLOCK = 512;
// npm ignores a pax header that is larger than 1 MiB.
const MAX_PAX = 64 * 1024;
const PAX_KEYS = new Set(["path", "size", "mtime", "atime", "ctime", "uid", "gid", "uname", "gname", "charset", "comment", "SCHILY.dev", "SCHILY.ino", "SCHILY.nlink"]);

// The records "LENGTH KEY=VALUE\n" of a pax header. LENGTH counts the bytes
// of the whole record. npm reads the header line by line, so a value with a
// line break is not the same for each reader.
function paxRecords(buf) {
  const bad = () => new Error("a bad pax header in the tarball");
  if (buf.length > MAX_PAX) throw bad();
  if (buf.some((byte) => byte > 126)) throw new Error("a pax header with text that is not ASCII in the tarball");
  const out = {};
  for (let at = 0; at < buf.length; ) {
    const [, digits] = /^([1-9]\d*) /.exec(buf.toString("latin1", at, at + 10)) ?? [];
    const end = at + Number(digits);
    if (!digits || end > buf.length || buf[end - 1] !== 10) throw bad();
    const record = buf.toString("latin1", at + digits.length + 1, end - 1);
    const eq = record.indexOf("=");
    if (eq < 1 || /[\0\n]/.test(record)) throw bad();
    const key = record.slice(0, eq);
    if (!PAX_KEYS.has(key)) throw new Error(`a pax header with the record ${key} in the tarball`);
    out[key] = record.slice(eq + 1);
    at = end;
  }
  return out;
}

export function readTgz(buffer, { maxBytes = 512 * 1024 * 1024 } = {}) {
  const tar = gunzipSync(buffer, { maxOutputLength: maxBytes });
  const files = new Map();
  const seen = new Set();
  let pax = null;
  let at = 0;
  while (at + BLOCK <= tar.length && tar[at] !== 0) {
    const h = tar.subarray(at, at + BLOCK);
    const str = (offset, length) => {
      const raw = h.subarray(offset, offset + length);
      const end = raw.indexOf(0);
      if (end < 0) return raw.toString("utf-8");
      if (raw.subarray(end).some((byte) => byte !== 0)) throw new Error("data after the end of a text in a tarball header");
      return raw.toString("utf-8", 0, end);
    };
    const oct = (offset, length, { optional = false } = {}) => {
      const raw = h.toString("latin1", offset, offset + length);
      if (optional && /^\0+$/.test(raw)) return undefined;
      if (!/^[0-7]+(?: |\0| \0)$/.test(raw)) throw new Error("a bad number in a tarball header");
      return parseInt(raw, 8);
    };
    let sum = 0;
    for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
    const checksum = /^([0-7]{6})(?:\0 | \0)$/.exec(h.toString("latin1", 148, 156));
    if (!checksum || parseInt(checksum[1], 8) !== sum) throw new Error("a bad tarball header checksum");
    if (h.toString("latin1", 257, 265) !== "ustar\x0000") throw new Error("a tarball header that is not ustar");
    // The mode, the two owners, the time and the two device numbers.
    for (const [offset, length] of [[100, 8], [108, 8], [116, 8], [136, 12], [329, 8], [337, 8]]) oct(offset, length, { optional: true });
    // The names of the two owners.
    for (const offset of [265, 297]) str(offset, 32);
    if (h.subarray(500).some((byte) => byte !== 0)) throw new Error("data after the last field of a tarball header");
    const size = oct(124, 12);
    const type = String.fromCharCode(h[156]);
    const prefix = str(345, 155);
    const short = str(0, 100);
    const name = pax?.path ?? (prefix ? `${prefix}/${short}` : short);
    if (!["0", "5", "x"].includes(type)) throw new Error(`${name}: a link or a special file in the tarball (type ${type})`);
    if (str(157, 100) !== "") throw new Error("a link name in a tarball header");
    const body = tar.subarray(at + BLOCK, at + BLOCK + size);
    if (body.length !== size) throw new Error(`${name}: the tarball ends inside the file`);
    at += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
    if (type === "x") {
      if (pax) throw new Error("two pax headers for one entry in the tarball");
      pax = paxRecords(body);
      continue;
    }
    if (pax?.size !== undefined && pax.size !== String(size)) throw new Error(`${name}: a pax header with another size in the tarball`);
    pax = null;
    if (type === "5" && size !== 0) throw new Error(`${name}: a folder with content in the tarball`);
    const path = type === "5" ? name.replace(/\/$/, "") : name;
    const parts = path.split("/");
    if (parts.some((part) => part === "" || part === "." || part === "..") || path.includes("\\")) throw new Error(`${name}: not a plain path in the tarball`);
    if (parts[0] !== "package" || (type === "0" && parts.length === 1)) throw new Error(`${name}: a path outside the package in the tarball`);
    if (type === "5") continue;
    const key = path.normalize("NFKD").toLowerCase().toUpperCase();
    if (seen.has(key)) throw new Error(`${path}: twice in the tarball`);
    seen.add(key);
    files.set(parts.slice(1).join("/"), Buffer.from(body));
  }
  if (pax) throw new Error("a pax header with no entry in the tarball");
  if (tar.subarray(at).some((byte) => byte !== 0)) throw new Error("data after the end of the tarball");
  if (tar.length - at < 2 * BLOCK) throw new Error("a tarball with no end");
  return files;
}
