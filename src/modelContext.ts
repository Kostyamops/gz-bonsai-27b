export const MIN_CONTEXT = 1024;
export const MAX_CONTEXT = 262144;
export type ContextPreferences = Record<string, number>;

export function validContext(value: unknown, limit = MAX_CONTEXT): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= MIN_CONTEXT && value <= Math.min(limit, MAX_CONTEXT);
}

export function readContextPreferences(value: unknown): ContextPreferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key, size]) => Boolean(key) && validContext(size)));
}

export function contextFor(preferences: ContextPreferences, id: string, fallback: number, limit = MAX_CONTEXT): number {
  if (validContext(preferences[id], limit)) return preferences[id];
  return validContext(fallback, limit) ? fallback : Math.min(4096, limit);
}

export function parseContext(input: string, limit = MAX_CONTEXT): number | null {
  if (!/^\d+$/.test(input.trim())) return null;
  const value = Number(input.trim());
  return validContext(value, limit) ? value : null;
}
