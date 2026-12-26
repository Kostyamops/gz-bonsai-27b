import { describe, expect, it, vi } from "vitest";
import { classifyCandidates, localRoute } from "./actionRouter";
describe("action routing", () => {
  it.each([
    ["пары завтра", "itmo"], ["Что завтра?", "clarify"],
    ["/itmo расписание на завтра", "itmo"], ["/cal встречи сегодня", "calendar"],
    ["/notion поиск проекта", "notion"], ["Покажи расписание на завтра", "clarify"],
    ["Какие встречи завтра, в ИТМО или календаре?", "clarify"],
    ["Не открывай календарь, объясни что такое дата", "chat"],
    ["Удаляй все встречи из Google Calendar", "deny"], ["Объясни что такое рекурсия", "chat"],
  ])("%s routes to %s", (prompt, route) => expect(localRoute(prompt).route).toBe(route));
  it("limits model requests and rejects invalid output", async () => {
    const model = vi.fn(async () => ({ action: "notion", args: { query: "x", extra: true } }));
    expect((await classifyCandidates("найди задачу", ["notion"], model)).route).toBe("clarify");
    expect(model).toHaveBeenCalledWith(expect.objectContaining({ maxTokens: 96, temperature: 0, thinking: false }));
    model.mockClear();
    await classifyCandidates("удали задачу", ["notion"], model);
    expect(model).not.toHaveBeenCalled();
  });
  it("accepts only selected read actions", async () => {
    expect((await classifyCandidates("найди задачу", ["notion"], async () => '{"action":"notion","args":{"query":"план"}}')).route).toBe("notion");
    expect((await classifyCandidates("найди задачу", ["notion"], async () => ({ action: "calendar", args: {} }))).route).toBe("clarify");
  });
});
