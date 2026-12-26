export interface ToolCard {
  version: 1;
  id: string;
  serverId: string;
  kind: string;
  title: string;
  items: { id: string; title: string; status?: string | null; date?: string | null; location?: string | null; sourceUrl?: string | null }[];
  fetchedAt: string;
  state?: "loading" | "ready" | "empty" | "cancelled" | "error";
}
export function safeCardUrl(value?: string | null): string | undefined {
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}
export function cardExcerpt(card: ToolCard): string {
  return JSON.stringify(card.items.slice(0, 5).map(({ title, status, date, location }) => ({ title, status, date, location }))).slice(0, 1800);
}
