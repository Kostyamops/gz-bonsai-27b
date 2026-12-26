import { promptContent } from "./promptHistory";
import type { ChatMessage } from "./chatStore";

export type PromptTurn = { role: string; content: unknown };
export type PromptSection = { kind: "web" | "rag" | "mcp"; text: string; instruction?: string };
export type TokenMeasurement = { tokens: number; estimated: boolean };
export type PromptBudget = {
  messages: PromptTurn[];
  used: number;
  window: number;
  reserve: number;
  estimated: boolean;
  visionUncertain: boolean;
  shortened: boolean;
  fits: boolean;
  sections: PromptSection[];
};

export function responseReserve(window: number) {
  return Math.min(1024, Math.floor(window / 4));
}

// Image embeddings depend on the projector and image dimensions. This is a
// planning allowance, not a measurement of the actual vision tokens.
export function textTurns(messages: PromptTurn[]) {
  let images = 0;
  const text = messages.map((message) => {
    if (!Array.isArray(message.content)) return message;
    const parts = message.content as Array<{ type?: string; text?: string }>;
    images += parts.filter((part) => part.type === "image_url").length;
    return { ...message, content: parts.filter((part) => part.type === "text").map((part) => part.text ?? "").join("\n") };
  });
  return { messages: text, images };
}

export function estimateTokens(messages: PromptTurn[]): TokenMeasurement {
  const { messages: text } = textTurns(messages);
  const bytes = new TextEncoder();
  return { tokens: 16 + text.reduce((sum, turn) => sum + 12 + bytes.encode(String(turn.content)).length, 0), estimated: true };
}

// The measurement function is supplied by the caller so planning has no
// dependency on the runtime. Only copies are shortened.
export async function planPrompt(options: {
  previous: ChatMessage[];
  current: ChatMessage;
  describeImages: string;
  sections: PromptSection[];
  window: number;
  measure: (messages: PromptTurn[]) => Promise<TokenMeasurement>;
}): Promise<PromptBudget> {
  const reserve = responseReserve(options.window);
  const previous = options.previous.filter((message) => !(message.role === "assistant" && message.error));
  // Keep complete user/assistant pairs. An unfinished old turn is excluded.
  const pairs: PromptTurn[][] = [];
  for (let i = 0; i + 1 < previous.length; i++) {
    if (previous[i].role === "user" && previous[i + 1].role === "assistant") {
      pairs.push([previous[i], previous[i + 1]].map((message) => ({ role: message.role, content: promptContent(message, options.describeImages, false) })));
      i++;
    }
  }
  const current = { role: "user", content: promptContent(options.current, options.describeImages, true) };
  const sections = options.sections.map((section) => ({ ...section }));
  let shortened = false;
  const build = () => [...pairs.flat(), current, ...sections.filter((section) => section.text).map((section) => ({ role: "user", content: [section.instruction, section.text].filter(Boolean).join("\n\n") }))];
  const measure = async (messages: PromptTurn[]) => {
    const { images } = textTurns(messages);
    let result: TokenMeasurement;
    try { result = await options.measure(textTurns(messages).messages); }
    catch { result = estimateTokens(messages); }
    return { used: result.tokens + images * 1024, estimated: result.estimated || images > 0, visionUncertain: images > 0 };
  };
  let messages = build();
  let count = await measure(messages);
  const limit = options.window - reserve;
  // Reduce optional excerpts in bounded steps, retaining the beginning of each.
  for (let round = 0; count.used > limit && round < 4; round++) {
    let changed = false;
    for (const section of sections) {
      const chars = Array.from(section.text);
      if (chars.length > 256) {
        section.text = chars.slice(0, Math.floor(chars.length / 2)).join("") + "…";
        changed = true;
      }
    }
    if (!changed) break;
    shortened = true;
    messages = build();
    count = await measure(messages);
  }
  if (count.used > limit && pairs.length) {
    const allPairs = pairs.splice(0);
    let low = 0;
    let high = allPairs.length;
    while (low < high) {
      const drop = Math.floor((low + high) / 2);
      pairs.splice(0, pairs.length, ...allPairs.slice(drop));
      if ((await measure(build())).used <= limit) high = drop;
      else low = drop + 1;
    }
    pairs.splice(0, pairs.length, ...allPairs.slice(low));
    shortened = true;
    messages = build();
    count = await measure(messages);
  }
  while (count.used > limit && sections.some((section) => section.text)) {
    const last = [...sections].reverse().find((section) => section.text)!;
    last.text = "";
    shortened = true;
    messages = build();
    count = await measure(messages);
  }
  return { messages, ...count, window: options.window, reserve, shortened, fits: count.used <= limit, sections: sections.filter((section) => section.text) };
}
