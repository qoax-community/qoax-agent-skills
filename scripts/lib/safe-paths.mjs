// Checks for a path that a script writes under a root folder, so that no
// write follows a symbolic link out of the clone. bump-mwg.mjs and
// sync-upstream.mjs run on a clone of main in the job with the App key, and
// a later check of the staged paths cannot see a write outside the clone.
//
// checkDestination(root, rel, kind) throws unless:
// - rel is a plain relative path: no empty, "." or ".." part, no backslash;
// - root and each folder from root down to rel are real folders, not
//   symbolic links (lstat);
// - rel itself is a regular file (kind "file") or a real folder (kind
//   "dir"). With kind "dir" it may also be absent, and then each part after
//   the last one that exists is absent too. A file must be there.

import { lstatSync } from "node:fs";
import { join } from "node:path";

function stat(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export function checkDestination(root, rel, kind) {
  if (kind !== "file" && kind !== "dir") throw new Error(`checkDestination: bad kind ${kind}`);
  const parts = String(rel).split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..") || /[\\\0]/.test(rel)) {
    throw new Error(`${rel}: not a plain relative path`);
  }
  const top = stat(root);
  if (!top?.isDirectory()) throw new Error(`${root}: not a real folder (a symbolic link?)`);
  let path = root;
  for (let i = 0; i < parts.length; i++) {
    path = join(path, parts[i]);
    const shown = parts.slice(0, i + 1).join("/");
    const st = stat(path);
    const last = i === parts.length - 1;
    if (!st) {
      if (kind === "file") throw new Error(`${shown}: is missing, so ${rel} cannot be written`);
      return;
    }
    if (st.isSymbolicLink()) throw new Error(`${shown}: is a symbolic link; no write may follow it out of ${root}`);
    if (last && kind === "file") {
      if (!st.isFile()) throw new Error(`${shown}: is not a regular file`);
    } else if (!st.isDirectory()) {
      throw new Error(`${shown}: is not a folder`);
    }
  }
}
