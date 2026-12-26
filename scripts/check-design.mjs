import ts from "typescript";
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const baselinePath = "docs/design/baseline.json";
const primitives = new Set(["Button", "IconButton", "Icon", "Field", "TextField", "TextArea", "Select", "Checkbox", "Switch", "Popover", "Menu", "MenuItem", "Tooltip", "Dialog", "ConfirmDialog", "PageHeader", "Section", "Row", "Status", "Notice", "Progress", "EmptyState"]);
const controls = new Set(["button", "input", "textarea", "select", "dialog", "svg"]);
const color = /#[\da-fA-F]{8}\b|#[\da-fA-F]{6}\b|#[\da-fA-F]{4}\b|#[\da-fA-F]{3}\b|\b(?:rgba?|hsla?)\([^)]*\)/g;
const namedColor = /(?:^|[;{])\s*(?:color|background(?:-color)?|border(?:-(?:top|right|bottom|left))?(?:-color)?|outline(?:-color)?|fill|stroke)\s*:[^;{}]*?\b(?:white|black|red|green|blue|gray|grey|orange|yellow|purple|pink|brown|navy|teal|lime|aqua|silver|maroon|olive|fuchsia)\b/gi;
const normalize = (s) => s.replace(/\s+/g, " ").trim();

export function analyze(path, source) {
  const entries = {};
  const add = (kind, fragment) => {
    const key = JSON.stringify([path, kind, normalize(fragment)]);
    entries[key] = (entries[key] ?? 0) + 1;
  };
  if (path === "src/ui/tokens.css") return entries;
  const ui = path.startsWith("src/ui/");
  if (path.endsWith(".css")) {
    for (const match of source.matchAll(color)) add("color", match[0]);
    for (const match of source.matchAll(namedColor)) add("named-color", match[0]);
    for (const match of source.matchAll(/--tone-\d+/g)) add("legacy-tone", match[0]);
    return entries;
  }
  if (!/\.[jt]sx?$/.test(path)) return entries;
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(tree);
      if (!ui && controls.has(tag)) add("raw-control", node.getText(tree));
    }
    if (!ui && (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isVariableDeclaration(node)) && node.name && primitives.has(node.name.getText(tree))) {
      add("duplicate-primitive", node.name.getText(tree));
    }
    if (ts.isJsxAttribute(node) && node.name.getText(tree) === "style") {
      for (const match of node.getText(tree).matchAll(/(?:color|backgroundColor|borderColor|fill|stroke)\s*:\s*["'](?:white|black|red|green|blue|gray|grey|orange|yellow|purple|pink|brown|navy|teal|lime|aqua|silver|maroon|olive|fuchsia)["']/gi)) add("inline-color", match[0]);
      for (const match of node.getText(tree).matchAll(color)) add("inline-color", match[0]);
      for (const match of node.getText(tree).matchAll(/--tone-\d+/g)) add("legacy-tone", match[0]);
    }
    if (ui && ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const target = node.moduleSpecifier.text;
      if (target.startsWith(".")) {
        const absolute = resolve(dirname(path), target);
        const root = resolve("src/ui");
        if (absolute !== root && !absolute.startsWith(root + "/")) add("ui-import", target);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return entries;
}

export function compare(current, baseline) {
  return Object.entries(current).filter(([key, count]) => count > (baseline[key] ?? 0));
}

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(?:[jt]sx?|css)$/.test(path) && !/\.(?:test|spec)\./.test(path) ? [path] : [];
  });
}
function collect() {
  return Object.fromEntries(files("src").flatMap((path) => Object.entries(analyze(path, readFileSync(path, "utf8")))).sort(([a], [b]) => a.localeCompare(b)));
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const current = collect();
  const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, "utf8")) : {};
  if (process.argv.includes("--initial") && !existsSync(baselinePath)) {
    writeFileSync(baselinePath, JSON.stringify(current, null, 2) + "\n");
    process.exit(0);
  }
  const additions = compare(current, baseline);
  const baseRef = process.env.GITHUB_BASE_REF;
  if (baseRef) {
    const base = JSON.parse(execFileSync("git", ["show", `origin/${baseRef}:${baselinePath}`], { encoding: "utf8" }));
    additions.push(...compare(baseline, base));
  }
  if (additions.length) {
    for (const [key, count] of additions) console.error(`${count} × ${key}`);
    process.exit(1);
  }
  if (process.argv.includes("--prune")) writeFileSync(baselinePath, JSON.stringify(current, null, 2) + "\n");
  console.log(`Design check passed: ${Object.values(current).reduce((a, b) => a + b, 0)} legacy entries.`);
}
