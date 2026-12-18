// The pin line of an action, shared by bump-action-pin.mjs (the change) and
// check-staged-update.mjs (the check), so that both read a line the same way.
//
// A pin line starts with `uses:` (after the indent and an optional `- `):
//   uses: OWNER/REPO@<40 hex> # vX.Y.Z and more text
// A pin in a comment, in a run: block or after other text is not a pin line,
// and stays as it is. OWNER/REPO matches without regard to case, as GitHub
// reads it. The text after the version label stays.

export const version = (name) => {
  const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(name ?? "");
  return match ? match.slice(1).map(Number) : null;
};
export const compareVersions = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

// Groups: 1 the head up to the repository, 2 the commit, 3 the closing
// quote, 4 the label after #, 5 the rest of the line (with a \r, if any).
export function pinLineRe(source) {
  const repo = [...source]
    .map((c) => (/[a-z]/i.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c.replace(/[.\\-]/g, "\\$&")))
    .join("");
  return new RegExp(`^(\\s*(?:-\\s+)?uses:\\s*["']?${repo})@([0-9a-f]{40})(["']?)(?:[ \\t]*#[ \\t]*(\\S+))?([^\\n]*)$`);
}

// The line of a pinLineRe match with the pin at COMMIT # TAG.
export function pinnedLine(match, commit, tag) {
  return `${match[1]}@${commit}${match[3]} # ${tag}${match[5]}`;
}
