export type Provider = "itmo" | "calendar" | "notion";
export type Route = Provider | "chat" | "clarify" | "deny";
export type Period = "today" | "tomorrow" | "week";
export interface RouteDecision {
  route: Route;
  candidates?: Provider[];
  args?: { period?: Period; query?: string };
  source: "command" | "rules" | "model";
}
export interface ClassifierRequest {
  prompt: string;
  candidates: Provider[];
  maxTokens: 96;
  temperature: 0;
  thinking: false;
}
export type Classifier = (request: ClassifierRequest) => Promise<unknown>;

const patterns: Record<Provider, RegExp> = {
  itmo: /итмо|\bitmo\b|заняти[ея] в универ|пары (?:сегодня|завтра)|баллы итмо/iu,
  calendar: /google\s*calendar|гугл.?календар|календар[ьяеюём]|повестк/iu,
  notion: /\bnotion\b|ноушен/iu,
};
const writeIntent = /(?:удал[ияй]|измени|обнови|отправь|создай|создава|добавь|запиши|delete|update|send|create|add\s)/iu;
const negative = /(?:не\s+(?:открыва|открывай|ищи|показывай|проверяй|используй|вызывай|надо)|without\s+(?:using|opening)|do\s+not|don't)/iu;
const readIntent = /покаж|найди|поищи|поиск|открой|расписан|встреч|событи|балл|заняти|пары|задач|show|find|search|list|schedule|agenda/iu;

function period(text: string): Period | undefined {
  if (/завтра|tomorrow/iu.test(text)) return "tomorrow";
  if (/недел|week/iu.test(text)) return "week";
  if (/сегодня|today/iu.test(text)) return "today";
  return undefined;
}

export function localRoute(prompt: string): RouteDecision {
  const text = prompt.trim();
  const command = /^\/(itmo|cal|notion)(?:\s|$)/i.exec(text);
  const explicit = command ? ({ itmo: "itmo", cal: "calendar", notion: "notion" } as const)[command[1].toLowerCase() as "itmo" | "cal" | "notion"] : undefined;
  const candidates = (Object.keys(patterns) as Provider[]).filter((key) => patterns[key].test(text));
  if (negative.test(text)) return { route: "chat", source: "rules" };
  if ((explicit || candidates.length) && writeIntent.test(text)) return { route: "deny", source: explicit ? "command" : "rules" };
  if (explicit) return { route: explicit, source: "command", args: { period: period(text),
    ...(explicit === "notion" ? { query: text.slice(command![0].length).trim().slice(0, 256) } : {}) } };
  if (candidates.length > 1) return { route: "clarify", candidates, source: "rules" };
  if (candidates.length === 1 && readIntent.test(text)) {
    const route = candidates[0];
    return { route, source: "rules", args: { period: period(text),
      ...(route === "notion" ? { query: text.slice(0, 256) } : {}) } };
  }
  if (/^(?:что завтра|что сегодня|what (?:is )?(?:tomorrow|today))[?!.\s]*$/iu.test(text))
    return { route: "clarify", candidates: ["itmo", "calendar"], args: { period: /завтра|tomorrow/iu.test(text) ? "tomorrow" : "today" }, source: "rules" };
  if (/расписан|встречи завтра|schedule|agenda/iu.test(text) && readIntent.test(text))
    return { route: "clarify", candidates: ["itmo", "calendar"], source: "rules" };
  return { route: "chat", source: "rules" };
}

/** Optional model fallback is reserved for explicit tool intent with supplied candidates. */
export async function classifyCandidates(prompt: string, candidates: Provider[], classify: Classifier): Promise<RouteDecision> {
  const allowed = [...new Set(candidates)].filter((value) => Object.hasOwn(patterns, value)).slice(0, 3);
  const fallback: RouteDecision = { route: "clarify", candidates: allowed, source: "rules" };
  if (!allowed.length || writeIntent.test(prompt) || negative.test(prompt) || !readIntent.test(prompt)) return fallback;
  try {
    const raw = await classify({ prompt: prompt.slice(0, 1024), candidates: allowed, maxTokens: 96, temperature: 0, thinking: false });
    const data: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!data || typeof data !== "object" || Array.isArray(data)) return fallback;
    const value = data as Record<string, unknown>;
    if (Object.keys(value).some((key) => !["action", "args"].includes(key))) return fallback;
    if (value.action === "none") {
      const args = value.args;
      return args && typeof args === "object" && !Array.isArray(args) && !Object.keys(args).length
        ? { route: "chat", source: "model" } : fallback;
    }
    if (!allowed.includes(value.action as Provider) || !value.args || typeof value.args !== "object" || Array.isArray(value.args)) return fallback;
    const args = value.args as Record<string, unknown>;
    if (Object.keys(args).some((key) => !["period", "query"].includes(key))) return fallback;
    if (args.period !== undefined && (value.action === "notion" || !["today", "tomorrow", "week"].includes(String(args.period)))) return fallback;
    if (args.query !== undefined && (value.action !== "notion" || typeof args.query !== "string" || args.query.length > 256)) return fallback;
    return { route: value.action as Provider, source: "model", args: { period: args.period as Period | undefined, query: args.query as string | undefined } };
  } catch { return fallback; }
}

export function classifierPayload(request: ClassifierRequest) {
  return {
    messages: [
      { role: "system", content: "Select one read action for the user request. Return JSON with action and args. Use none when uncertain. Never request a write." },
      { role: "user", content: JSON.stringify({ request: request.prompt.slice(0, 1024), candidates: request.candidates.slice(0, 3) }) },
    ],
    temperature: 0, max_tokens: 96, chat_template_kwargs: { enable_thinking: false },
    response_format: { type: "json_schema", json_schema: { name: "read_action", strict: true, schema: {
      type: "object", additionalProperties: false, required: ["action", "args"],
      properties: {
        action: { type: "string", enum: [...request.candidates.slice(0, 3), "none"] },
        args: { type: "object", additionalProperties: false, properties: {
          period: { type: "string", enum: ["today", "tomorrow", "week"] },
          query: { type: "string", maxLength: 256 },
        } },
      },
    } } },
  };
}
