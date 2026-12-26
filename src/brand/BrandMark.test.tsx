import icon from "../assets/app-icon.svg?raw";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BrandMark } from "./BrandMark";

it("uses the icon tree geometry for the decorative mark", () => {
  const paths = [...icon.matchAll(/<path d="([^"]+)"/g)].map((match) => match[1]);
  const mark = renderToStaticMarkup(<BrandMark />);
  expect(paths.length).toBeGreaterThan(0);
  for (const path of paths) expect(mark).toContain(`d="${path}"`);
  expect(mark).toContain('aria-hidden="true"');
  expect(mark).toContain('fill="currentColor"');
});
