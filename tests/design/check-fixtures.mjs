import test from "node:test";
import assert from "node:assert/strict";
import { analyze, compare } from "../../scripts/check-design.mjs";

test("rejects new raw controls and modified legacy fragments", () => {
  const base = analyze("src/Page.tsx", "<button disabled>Old</button>");
  assert.equal(compare(analyze("src/Page.tsx", "<button disabled>Old</button><button>New</button>"), base).length, 1);
  assert.equal(compare({}, base).length, 0);
  assert.equal(compare(analyze("src/Page.tsx", "import { Button } from './ui'; <Button />"), base).length, 0);
});
test("rejects colors, legacy tones, duplicate primitives and reverse imports", () => {
  assert.ok(compare(analyze("src/page.css", ".a{color:#abcdef;background:var(--tone-999)}"), {}).length >= 2);
  assert.ok(compare(analyze("src/Page.tsx", "const Button = () => <svg />"), {}).length >= 2);
  assert.ok(compare(analyze("src/ui/Bad.tsx", "import App from '../App';"), {}).length >= 1);
});
