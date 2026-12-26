import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const rows = JSON.parse(readFileSync(process.argv[2] ?? "docs/design/evidence/after/matrix.json", "utf8"));
assert.equal(rows.length, 24);
const combinations = new Set();
for (const { requested: r, observed: o, tabFocus } of rows) {
  combinations.add([r.theme, r.locale, r.width, r.collapsed].join("/"));
  assert.equal(o.theme, r.theme);
  assert.equal(o.locale, r.locale);
  assert.equal(o.collapsed, r.collapsed);
  assert.equal(o.windowWidth, r.width);
  assert.ok(o.scrollWidth <= r.width, JSON.stringify(r));
  assert.equal(tabFocus.visible, true);
}
assert.equal(combinations.size, 24);
console.log("24 preview combinations verified");
