#!/usr/bin/env node
// Say if git can change the bytes of a skill file of a consumer in a fresh
// clone, from the attributes of the files in .agents/skills/NAME of the
// working tree (lib/skills.mjs attributeProblems). publish-update.sh runs it
// after apply-update.mjs wrote the files and before "git add", which such an
// attribute can change or stop. Then a person fixes .gitattributes.
// check-staged-update.mjs checks the attributes of the index again.
//
// Usage: node skill-attributes.mjs --root DIR NAME...
// Output: nothing when each file is good, else one line, the reason. It has
// the path of a file and the name of an attribute, not its value, which is
// text of the consumer.
// Exit status: 0 with an answer, 1 on an error, 2 on bad usage.

import { join } from "node:path";
import { NAME_RE, attributeProblems, listFolder } from "./lib/skills.mjs";

const [flag, root, ...names] = process.argv.slice(2);
if (flag !== "--root" || !root || !names.every((name) => NAME_RE.test(name))) {
  console.error("skill-attributes: give --root DIR and names of skills");
  process.exit(2);
}
try {
  const paths = names.flatMap((name) => [...listFolder(join(root, ".agents", "skills", name)).keys()].map((path) => `.agents/skills/${name}/${path}`));
  const [problem] = attributeProblems(root, paths);
  if (problem) {
    const { path, attr } = problem;
    console.log(`with the attribute ${attr} of ${path}, git can change the bytes of that file in a clone. ` +
      "Remove the attribute, or add the line '/.agents/skills/** -text -ident -filter -working-tree-encoding' at the end of .gitattributes");
  }
} catch (error) {
  console.error(`skill-attributes: ${error.message}`);
  process.exit(1);
}
