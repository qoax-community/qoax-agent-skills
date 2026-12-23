// Read the regular files of an npm tarball (.tgz) as data, with no tar
// program and no write to the disk. bump-mwg.mjs compares the files that the
// bump ships, from the upstream git commit, with the files of the npm package
// whose integrity its gates checked.
//
// readTgz(buffer) returns a Map path -> Buffer. It knows ustar and pax
// headers (a pax "path" record and the GNU long name), and folders. It throws
// on a link, a hard link or any other entry type, on a path that starts with
// "/" or has a ".." part, on a path that is there twice, on a bad header
// checksum and on a short file, so that a strange tarball stops the bump.

import { gunzipSync } from "node:zlib";

const BLOCK = 512;

function paxRecords(buf) {
  const out = {};
  let at = 0;
  const text = buf.toString("utf-8");
  while (at < text.length) {
    const space = text.indexOf(" ", at);
    const len = Number(text.slice(at, space));
    if (space < 0 || !Number.isInteger(len) || len <= 0) throw new Error("a bad pax header in the tarball");
    const record = text.slice(space + 1, at + len - 1);
    const eq = record.indexOf("=");
    if (eq > 0) out[record.slice(0, eq)] = record.slice(eq + 1);
    at += len;
  }
  return out;
}

export function readTgz(buffer, { maxBytes = 512 * 1024 * 1024 } = {}) {
  const tar = gunzipSync(buffer, { maxOutputLength: maxBytes });
  const files = new Map();
  let at = 0;
  let longName = null;
  while (at + BLOCK <= tar.length) {
    const h = tar.subarray(at, at + BLOCK);
    if (h.every((b) => b === 0)) break;
    const str = (offset, length) => {
      const part = h.subarray(offset, offset + length);
      const end = part.indexOf(0);
      return part.subarray(0, end < 0 ? length : end).toString("utf-8");
    };
    const oct = (offset, length) => {
      if (h[offset] & 0x80) throw new Error("a tarball entry that is too large");
      const text = str(offset, length).trim();
      if (!/^[0-7]*$/.test(text)) throw new Error("a bad number in a tarball header");
      return parseInt(text || "0", 8);
    };
    let sum = 0;
    for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
    if (oct(148, 8) !== sum) throw new Error("a bad tarball header checksum");
    const size = oct(124, 12);
    const type = h[156] === 0 ? "0" : String.fromCharCode(h[156]);
    let name = str(0, 100);
    if (str(257, 6).startsWith("ustar")) {
      const prefix = str(345, 155);
      if (prefix) name = `${prefix}/${name}`;
    }
    const body = tar.subarray(at + BLOCK, at + BLOCK + size);
    if (body.length !== size) throw new Error(`${name}: the tarball ends inside the file`);
    at += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
    if (type === "x") {
      const path = paxRecords(body).path;
      if (path !== undefined) longName = path;
      continue;
    }
    if (type === "L") {
      longName = body.toString("utf-8").replace(/\0+$/, "");
      continue;
    }
    if (type === "g") continue;
    if (longName !== null) {
      name = longName;
      longName = null;
    }
    if (type === "5") continue;
    if (type !== "0" && type !== "7") throw new Error(`${name}: a link or a special file in the tarball (type ${type})`);
    if (name.startsWith("/") || name.split("/").some((part) => part === "..")) throw new Error(`${name}: a path outside the package in the tarball`);
    const path = name.replace(/^\.\//, "");
    if (files.has(path)) throw new Error(`${path}: twice in the tarball`);
    files.set(path, Buffer.from(body));
  }
  return files;
}
