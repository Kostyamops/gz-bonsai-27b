import { expect, it } from "vitest";
import { historyDay } from "./ChatHistoryRow";

it("groups timestamps by local calendar day across midnight", () => {
  const now = new Date(2026, 2, 9, 0, 5);
  expect(historyDay(new Date(2026, 2, 9, 0, 1).getTime(), now)).toBe("historyToday");
  expect(historyDay(new Date(2026, 2, 8, 23, 59).getTime(), now)).toBe("historyYesterday");
  expect(historyDay(new Date(2026, 2, 7, 23, 59).getTime(), now)).toBe("historyEarlier");
});
