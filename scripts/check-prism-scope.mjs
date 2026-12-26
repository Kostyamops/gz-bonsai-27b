// Run from the repository root before pushing a lane. Checks committed and local changes.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";

const lane = process.argv[2];
if (!["A", "B", "C"].includes(lane)) throw new Error("Usage: node scripts/check-prism-scope.mjs A|B|C");
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trimEnd();
const base = git("merge-base", "origin/design/prism-foundation", "HEAD");
const paths = new Set();
const owners = new Map();
for (const file of readdirSync("docs/prism/issues").filter(name => /^[ABC]\d+\.md$/.test(name))) {
  const id = file.slice(0, -3);
  const issue = readFileSync("docs/prism/issues/" + file, "utf8");
  const files = Array.from(issue.matchAll(/^- `(src\/[^\x60]+)`$/gm), match => match[1]);
  if (!files.length && id !== "A6") throw new Error("Missing file list: " + id);
  for (const path of files) {
    if (owners.has(path) && owners.get(path) !== id[0]) throw new Error("Shared file: " + path);
    owners.set(path, id[0]);
  }
  if (id[0] !== lane) continue;
  for (const path of files) paths.add(path);
  paths.add("docs/prism/results/" + id + ".md");
  paths.add("src/prism/" + id + ".test.tsx");
}
paths.add("src/prism/labels-" + lane + ".ts");
const changes = new Set([
  ...git("diff", "--no-renames", "--name-only", "-z", base).split("\0"),
  ...git("ls-files", "-z", "--others", "--exclude-standard").split("\0"),
].filter(Boolean));
const unexpected = [...changes].filter(path => !paths.has(path));
if (unexpected.length) {
  console.error("Outside lane " + lane, unexpected);
  process.exitCode = 1;
} else console.log("Scope OK", lane, changes.size, "changed paths");
