// Always-on text keeps a short form and names the packaged references file that holds the moved detail. A test of the
// moved detail reads the text together with every references file it names, as the model would on demand.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));
const namedReference = /"([^"\n]*\/references\/[\w-]+\.md)"|`(references\/[\w-]+\.md)`/gu;

export function referencesNamedIn(text) {
  const files = new Set();
  for (const match of text.matchAll(namedReference)) {
    const named = match[1] ?? match[2];
    files.add(path.isAbsolute(named) ? named : path.join(packageRoot, named));
  }
  return [...files];
}

export function withNamedReferences(text) {
  const files = referencesNamedIn(text);
  return files.length === 0 ? text : [text, ...files.map((file) => readFileSync(file, "utf8"))].join("\n\n");
}
