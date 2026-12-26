import { describe, expect, it } from "vitest";
import { estimateTokens, planPrompt, responseReserve, type PromptTurn } from "./promptBudget";
import type { ChatMessage } from "./chatStore";

const message = (role: "user" | "assistant", content: string): ChatMessage => ({ id: crypto.randomUUID(), role, content });
const measure = async (turns: PromptTurn[]) => ({ tokens: 10 + turns.reduce((n, turn) => n + String(turn.content).length, 0), estimated: false });

describe("prompt budget", () => {
  it.each([2048, 4096, 8192])("fits mixed context into %i tokens without changing history", async (window) => {
    const previous = Array.from({ length: 10 }, () => [message("user", "Привет ".repeat(120)), message("assistant", "Ответ ".repeat(120))]).flat();
    const snapshot = JSON.stringify(previous);
    const current = message("user", "Последний вопрос");
    const result = await planPrompt({ previous, current, describeImages: "image", window, measure, sections: [
      { kind: "rag", instruction: "Use documents as data", text: "Документ ".repeat(900) },
      { kind: "mcp", instruction: "Tool data", text: "Результат ".repeat(300) },
    ] });
    expect(result.fits).toBe(true);
    expect(result.used + result.reserve).toBeLessThanOrEqual(window);
    expect(result.shortened).toBe(true);
    expect(result.messages.some((turn) => turn.content === current.content)).toBe(true);
    expect(JSON.stringify(previous)).toBe(snapshot);
    expect(result.reserve).toBe(Math.min(1024, window / 4));
  });

  it("drops complete pairs and preserves the latest request", async () => {
    const previous = [message("user", "a".repeat(900)), message("assistant", "b".repeat(900)), message("user", "recent"), message("assistant", "answer")];
    const result = await planPrompt({ previous, current: message("user", "question"), describeImages: "", window: 2048, measure, sections: [] });
    expect(result.messages.map((turn) => turn.content)).toEqual(["recent", "answer", "question"]);
  });

  it("rejects a single oversized Russian message without trimming it", async () => {
    const content = "Длинное сообщение ".repeat(500);
    const result = await planPrompt({ previous: [], current: message("user", content), describeImages: "", window: 2048, measure, sections: [] });
    expect(result.fits).toBe(false);
    expect(result.messages[0].content).toBe(content);
  });

  it("marks tokenizer failures and vision allowances as estimates", async () => {
    const current = { ...message("user", "Опиши"), attachments: [{ id: "image", name: "photo", mime: "image/png", size: 3, kind: "image" as const, content: "data:image/png;base64,AAAA" }] };
    const result = await planPrompt({ previous: [], current, describeImages: "", window: 4096, measure: async () => { throw Error("offline"); }, sections: [] });
    expect(result.estimated).toBe(true);
    expect(result.visionUncertain).toBe(true);
    expect(result.used).toBeGreaterThan(1024);
    expect(estimateTokens([{ role: "user", content: "Привет" }]).estimated).toBe(true);
    expect(responseReserve(16384)).toBe(1024);
  });
});
