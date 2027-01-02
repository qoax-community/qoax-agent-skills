// Safe text for the log of a workflow step. A script uses these functions
// for each text that comes from outside: a value of the npm registry, a
// file name of an upstream repository or of a tarball, the error text of
// git.
//
// The GitHub runner reads two forms in the output of a step as a command:
// - a line that starts with "::", also after white space
// - "##[" and a command name, at each place in a line
// The runner ends a line at a line feed and at a carriage return. A command
// can set an output of the step or add a mask. Thus text from outside must
// not make one.
//
// logValue(value) gives the value for one line. A control character, a line
// separator or a paragraph separator becomes a visible escape, such as \n
// or \u001b. Thus the value stays on its line. So does a format character
// (Unicode category Cf), for example a zero-width space or an override of the
// text direction: with it, a name can look like another name. "##[" becomes
// "#\u0023[", as in the messages of the modern-web-guidance transform. Put the
// result after text of the script, never first in a line.
//
// logMessage(text) gives a whole message, which can have more than one
// line. Each line is as logValue makes it. A line that starts with "::"
// after white space gets ":\u003a" in the place of "::".

const short = new Map([["\n", "\\n"], ["\r", "\\r"], ["\t", "\\t"]]);
export function visible(char) {
  const code = char.codePointAt(0).toString(16);
  return short.get(char) ?? (code.length > 4 ? `\\u{${code}}` : `\\u${code.padStart(4, "0")}`);
}

export function logValue(value) {
  return String(value).replace(/[\0-\x1f\x7f-\x9f\u2028\u2029\p{Cf}]/gu, visible).replaceAll("##[", "#\\u0023[");
}

export function logMessage(text) {
  return String(text).split("\n").map((line) => logValue(line).replace(/^(\s*)::/, "$1:\\u003a")).join("\n");
}
