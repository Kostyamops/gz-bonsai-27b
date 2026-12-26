import config from "../../src-tauri/tauri.conf.json";
import html from "../../index.html?raw";
import { expect, it } from "vitest";
import { messages } from "../i18n";

it("keeps the visible name consistent and the fork identifier stable", () => {
  expect(config.productName).toBe("Bonsai");
  expect(config.app.windows[0].title).toBe("Bonsai");
  expect(config.identifier).toBe("io.github.kostyamops.bonsai-local");
  expect(html).toContain("<title>Bonsai</title>");
  expect(messages.ru.appName).toBe("Bonsai");
  expect(messages.en.appName).toBe("Bonsai");
});
