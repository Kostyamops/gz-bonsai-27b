import type { ToolCard } from "./toolCards";
import type { MessageMetrics } from "./chatMetrics";
import type { DocumentSource } from "./rag";

export interface Attachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  kind: "image" | "text";
  content: string;
}

export interface SearchSource {
  title: string;
  url: string;
  snippet: string;
  provider?: "brave" | "tavily" | "wikipedia" | "bing-legacy";
  age?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments?: Attachment[];
  sources?: SearchSource[];
  documentSources?: DocumentSource[];
  metrics?: MessageMetrics;
  error?: string;
  stopped?: boolean;
  pending?: boolean;
  toolCard?: ToolCard;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  titleSource?: "auto" | "user";
  ragDocumentIds?: string[];
  folderId?: string | null;
}

export interface ChatFolder { id: string; name: string; collapsed: boolean; order: number }
export interface Workspace { chats: ChatSession[]; folders: ChatFolder[]; activeChatId: string | null }

const databaseName = "bonsai-local";
const storeName = "workspace";
const workspaceKey = "chats-v1";
const workspaceV2 = "workspace-v2";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(storeName)) {
        request.result.createObjectStore(storeName);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function normalizeWorkspace(value: unknown): Workspace {
  if (!value || typeof value !== "object") throw new Error("Invalid workspace");
  const raw = value as Partial<Workspace>;
  if (!Array.isArray(raw.chats) || !Array.isArray(raw.folders)) throw new Error("Invalid workspace");
  const seen = new Set<string>();
  const folders = raw.folders.filter((folder) => {
    if (!folder || typeof folder.id !== "string" || seen.has(folder.id) || typeof folder.name !== "string" || !normalizeChatTitle(folder.name)) return false;
    seen.add(folder.id); return true;
  }).map((folder, order) => ({ ...folder, name: normalizeChatTitle(folder.name), collapsed: Boolean(folder.collapsed), order: Number.isFinite(folder.order) ? folder.order : order }));
  const chats = sanitizeChatsForStorage(raw.chats).map((chat) => ({ ...chat, folderId: chat.folderId && seen.has(chat.folderId) ? chat.folderId : null }));
  return { chats, folders: folders.sort((a, b) => a.order - b.order), activeChatId: chats.some((chat) => chat.id === raw.activeChatId) ? raw.activeChatId! : null };
}

export async function loadChats(onWorkspace?: (workspace: Workspace) => void): Promise<ChatSession[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readonly");
    const store = transaction.objectStore(storeName);
    const request = store.get(workspaceV2);
    request.onsuccess = () => {
      try {
        if (request.result !== undefined) {
          const workspace = normalizeWorkspace(request.result);
          onWorkspace?.(workspace); resolve(workspace.chats);
        } else {
          const legacy = store.get(workspaceKey);
          legacy.onsuccess = () => resolve(Array.isArray(legacy.result) ? sanitizeChatsForStorage(legacy.result) : []);
          legacy.onerror = () => reject(legacy.error);
        }
      } catch (error) { reject(error); }
    };
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
  });
}

export async function saveChats(chats: ChatSession[], folders: ChatFolder[] = [], activeChatId: string | null = null): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).put({ chats: sanitizeChatsForStorage(chats), folders, activeChatId }, workspaceV2);
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export function sanitizeChatsForStorage(chats: ChatSession[]): ChatSession[] {
  return chats.map((chat) => ({
    ...chat,
    messages: chat.messages.map(({ sources: _sources, ...message }) => message),
  }));
}

export function createChat(title: string): ChatSession {
  const now = Date.now();
  return { id: crypto.randomUUID(), title, createdAt: now, updatedAt: now, messages: [], titleSource: "auto", ragDocumentIds: [] };
}

export function normalizeChatTitle(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, 80);
}

export function restoreAutoChatTitle(chat: ChatSession): ChatSession {
  if (chat.titleSource === "user") return chat;
  const firstPrompt = chat.messages.find((message) => message.role === "user")?.content;
  const title = firstPrompt ? normalizeChatTitle(firstPrompt) : "";
  return title && title !== chat.title ? { ...chat, title, titleSource: "auto" } : chat;
}

export function restoreInterruptedAnswers(chat: ChatSession, error: string): ChatSession {
  return {
    ...chat,
    messages: chat.messages.map((message) => message.toolCard?.state === "loading"
      ? { ...message, toolCard: { ...message.toolCard, state: "cancelled" as const } }
      : message.role === "assistant" && message.pending
      ? { ...message, pending: false, error }
      : message),
  };
}

export function renameChatSession(chat: ChatSession, value: string): ChatSession {
  const title = normalizeChatTitle(value);
  return title ? { ...chat, title, titleSource: "user" } : chat;
}
