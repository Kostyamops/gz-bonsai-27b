import { GlassRim } from "./GlassRim";
import { useGlass } from "./useGlass";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { type Locale, type TranslationKey, translate } from "./i18n";
import { Prism } from "./Prism";
import { MarkdownMessage } from "./MarkdownMessage";
import { createChat, loadChats, normalizeChatTitle, renameChatSession, restoreAutoChatTitle, restoreInterruptedAnswers, saveChats, type Attachment, type ChatFolder, type Workspace, type ChatMessage, type ChatSession, type SearchSource } from "./chatStore";
import { summarizeMetrics, type MessageMetrics } from "./chatMetrics";
import { buildRagContext, groupDocumentSources, type RagDocument, type RagSearchHit } from "./rag";
import { estimateTokens, planPrompt, type PromptBudget, type PromptSection } from "./promptBudget";
import { boundedRepetitionCount } from "./repetition";
import { createSaveQueue } from "./chatPersistence";
import { resolveRuntimePath } from "./runtimeSelection";
import { inferSearchFreshness, resolveSearchCountry, searchErrorCode } from "./webSearch";
import { classifyDroppedPaths } from "./fileDrop";
import { externalChatModel, type ExternalProfile } from "./externalProfiles";
import { ExternalProfilesPanel } from "./ExternalProfilesPanel";
import { ItmoPanel } from "./ItmoPanel";
import { Integrations } from "./Integrations";
import { ToolLauncher, type ToolRun, type Period, type ItmoAction } from "./ToolLauncher";
import { ToolCardView } from "./ToolCardView";
import { cardExcerpt, type ToolCard } from "./toolCards";
import { localRoute, type Provider, type RouteDecision } from "./actionRouter";
import { ContextSettings } from "./ContextSettings";
import { Sidebar } from "./Sidebar";
import { applyTheme, readTheme } from "./theme";
import { SettingsMenu, type SettingsPage } from "./SettingsMenu";
import { contextFor, MAX_CONTEXT, readContextPreferences, type ContextPreferences } from "./modelContext";

type ServerPhase = "stopped" | "starting" | "ready" | "stopping" | "error";
type View = "chat" | SettingsPage;

interface ServerStatus {
  phase: ServerPhase;
  port: number;
  detail?: string | null;
  modelName?: string | null;
  contextSize?: number | null;
  modelContextLimit?: number | null;
  memoryBytes?: number | null;
  backend?: string | null;
}

interface TokenEvent {
  requestId: string;
  content: string;
}

interface SystemInfo {
  appVersion: string;
  architecture: string;
  macosVersion: string;
  chip: string;
  memoryBytes: number;
  freeDiskBytes: number;
}

interface CatalogModel {
  id: string;
  name: string;
  description: string;
  baseModelName: string;
  baseModelUrl: string;
  bonsaiUrl: string;
  filename: string;
  sizeBytes: number;
  estimatedMemoryBytes: number;
  contextSize: number;
  installed: boolean;
  installedPath?: string | null;
  managedPath?: string;
  managedProjectorPath?: string | null;
  visionCapable?: boolean;
  projectorInstalled?: boolean;
  projectorPath?: string | null;
  externalProfileId?: string;
  runtimePath?: string;
}

interface ManagedCatalog {
  runtimeVersion: string;
  runtimeInstalled: boolean;
  runtimePath?: string | null;
  models: CatalogModel[];
}

interface DownloadProgress {
  id: string;
  phase: "downloading" | "verifying" | "complete" | "paused" | "cancelled" | "error";
  downloadedBytes: number;
  totalBytes: number;
  detail?: string | null;
}

interface AttachmentPayload {
  name: string;
  mime: string;
  size: number;
  kind: "image" | "text";
  content: string;
}

type WebSearchResult = SearchSource;

interface SearchProviderStatus {
  provider: "brave" | "tavily";
  braveConfigured: boolean;
  keylessAvailable: boolean;
}

interface DiagnosticEvent {
  timestampMs: number;
  layer: "frontend" | "chat" | "search" | "rag" | "installer" | "runtime" | "storage";
  level: "debug" | "info" | "warn" | "error";
  event: string;
  detail?: string | null;
}

const storageKey = "bonsai-local-settings-v1";
const isTauri = "__TAURI_INTERNALS__" in window;

const previewCatalog: ManagedCatalog = {
  runtimeVersion: "prism-b12397-30256a2",
  runtimeInstalled: true,
  runtimePath: "/Applications/Bonsai Local.app/Contents/Resources/runtime/llama-server",
  models: [
    { id: "bonsai-2-2b-ptq1", name: "Bonsai 2 2B · PTQ1_0", description: "", baseModelName: "Qwen3.5-2B", baseModelUrl: "https://huggingface.co/Qwen/Qwen3.5-2B", bonsaiUrl: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-2B-gguf", filename: "Ternary-Bonsai-2-2B-PTQ1_0.gguf", sizeBytes: 429183456, estimatedMemoryBytes: 8 * 1024 ** 3, contextSize: 8192, installed: false, visionCapable: true },
    { id: "bonsai-2-2b-pq2", name: "Bonsai 2 2B · PQ2_0", description: "", baseModelName: "Qwen3.5-2B", baseModelUrl: "https://huggingface.co/Qwen/Qwen3.5-2B", bonsaiUrl: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-2B-gguf", filename: "Ternary-Bonsai-2-2B-PQ2_0.gguf", sizeBytes: 517312992, estimatedMemoryBytes: 8 * 1024 ** 3, contextSize: 8192, installed: false, visionCapable: true },
    { id: "bonsai-2-4b-ptq1", name: "Bonsai 2 4B · PTQ1_0", description: "", baseModelName: "Qwen3.5-4B", baseModelUrl: "https://huggingface.co/Qwen/Qwen3.5-4B", bonsaiUrl: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-4B-gguf", filename: "Ternary-Bonsai-2-4B-PTQ1_0.gguf", sizeBytes: 949549920, estimatedMemoryBytes: 12 * 1024 ** 3, contextSize: 8192, installed: false, visionCapable: true },
    { id: "bonsai-2-4b-pq2", name: "Bonsai 2 4B · PQ2_0", description: "", baseModelName: "Qwen3.5-4B", baseModelUrl: "https://huggingface.co/Qwen/Qwen3.5-4B", bonsaiUrl: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-4B-gguf", filename: "Ternary-Bonsai-2-4B-PQ2_0.gguf", sizeBytes: 1146465120, estimatedMemoryBytes: 12 * 1024 ** 3, contextSize: 8192, installed: false, visionCapable: true },
    { id: "bonsai-2-9b-ptq1", name: "Bonsai 2 9B · PTQ1_0", description: "", baseModelName: "Qwen3.5-9B", baseModelUrl: "https://huggingface.co/Qwen/Qwen3.5-9B", bonsaiUrl: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-9B-gguf", filename: "Ternary-Bonsai-2-9B-PTQ1_0.gguf", sizeBytes: 1997486976, estimatedMemoryBytes: 16 * 1024 ** 3, contextSize: 16384, installed: false, visionCapable: true },
    { id: "bonsai-2-9b-pq2", name: "Bonsai 2 9B · PQ2_0", description: "", baseModelName: "Qwen3.5-9B", baseModelUrl: "https://huggingface.co/Qwen/Qwen3.5-9B", bonsaiUrl: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-9B-gguf", filename: "Ternary-Bonsai-2-9B-PQ2_0.gguf", sizeBytes: 2416851840, estimatedMemoryBytes: 16 * 1024 ** 3, contextSize: 16384, installed: false, visionCapable: true },
    { id: "bonsai-2-27b-ptq1", name: "Bonsai 2 27B · PTQ1_0", description: "", baseModelName: "Qwen3.8-27B", baseModelUrl: "https://huggingface.co/Qwen/Qwen3.8-27B", bonsaiUrl: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-27B-gguf", filename: "Ternary-Bonsai-2-27B-PTQ1_0.gguf", sizeBytes: 5946648928, estimatedMemoryBytes: 24 * 1024 ** 3, contextSize: 8192, installed: false, visionCapable: true },
    { id: "bonsai-2-27b-pq2", name: "Bonsai 2 27B · PQ2_0", description: "", baseModelName: "Qwen3.8-27B", baseModelUrl: "https://huggingface.co/Qwen/Qwen3.8-27B", bonsaiUrl: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-27B-gguf", filename: "Ternary-Bonsai-2-27B-PQ2_0.gguf", sizeBytes: 7206168928, estimatedMemoryBytes: 32 * 1024 ** 3, contextSize: 16384, installed: false, visionCapable: true },
  ],
};

function fileName(path: string) {
  return path.split(/[\\/]/).pop() || path;
}

function isMissingManagedSelection(path: string, models: CatalogModel[]) {
  return Boolean(path) && models.some((model) => model.managedPath === path && !model.installed);
}

function initialLocale(): Locale {
  return navigator.language.toLowerCase().startsWith("ru") ? "ru" : "en";
}

function formatBytes(bytes: number, locale: Locale) {
  if (!bytes) return "—";
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / 1024 ** 3) + " GB";
}

function formatFileSize(bytes: number, locale: Locale) {
  const mb = bytes < 1e9;
  return new Intl.NumberFormat(locale, {
    style: "unit", unit: mb ? "megabyte" : "gigabyte", maximumFractionDigits: mb ? 0 : 2,
  }).format(bytes / (mb ? 1e6 : 1e9));
}

function formatCount(value: number, locale: Locale) {
  return new Intl.NumberFormat(locale).format(value);
}

function formatSpeed(value: number, locale: Locale) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
}

function formatDuration(milliseconds: number, locale: Locale) {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(milliseconds / 1000)} ${locale === "ru" ? "с" : "s"}`;
}

export default function App() {
  const saved = useMemo(() => {
    try {
      const value = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
      if (!value || typeof value !== "object" || Array.isArray(value)) return {};
      return {
        locale: value.locale === "ru" || value.locale === "en" ? value.locale : undefined,
        runtimePath: typeof value.runtimePath === "string" ? value.runtimePath : "",
        modelPath: typeof value.modelPath === "string" ? value.modelPath : "",
        projectorPath: typeof value.projectorPath === "string" ? value.projectorPath : "",
        contextSize: Number.isInteger(value.contextSize) && value.contextSize >= 1024 && value.contextSize <= 262144 ? value.contextSize : 8192,
        port: Number.isInteger(value.port) && value.port >= 1024 && value.port <= 65535 ? value.port : 18081,
      };
    } catch {
      return {};
    }
  }, []);
  const [locale, setLocale] = useState<Locale>(saved.locale ?? initialLocale());
  const [runtimePath, setRuntimePath] = useState(saved.runtimePath ?? "");
  const [modelPath, setModelPath] = useState(saved.modelPath ?? "");
  const [projectorPath, setProjectorPath] = useState(saved.projectorPath ?? "");
  const [contextPreferences, setContextPreferences] = useState<ContextPreferences>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("bonsai-local-context-v1") ?? "null");
      if (raw !== null) return readContextPreferences(raw);
    } catch { /* Fall back to the previous setting. */ }
    return saved.modelPath ? { [`path:${saved.modelPath}`]: saved.contextSize ?? 8192 } : {};
  });
  const lastWorkingContexts = useRef(useMemo(() => {
    try { return readContextPreferences(JSON.parse(localStorage.getItem("bonsai-local-working-context-v1") ?? "{}")); }
    catch { return {}; }
  }, []));
  const [contextLimits, setContextLimits] = useState<ContextPreferences>(() => {
    try { return readContextPreferences(JSON.parse(localStorage.getItem("bonsai-local-context-limits-v1") ?? "{}")); }
    catch { return {}; }
  });
  useEffect(() => {
    try { localStorage.setItem("bonsai-local-context-limits-v1", JSON.stringify(contextLimits)); }
    catch { /* Limits remain available for this session. */ }
  }, [contextLimits]);

  const [port, setPort] = useState(saved.port ?? 18081);
  const [status, setStatus] = useState<ServerStatus>({ phase: "stopped", port });
  const [logs, setLogs] = useState<string[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [clarification, setClarification] = useState<{ chatId: string; prompt: string; decision: RouteDecision } | null>(null);
  const toolRuns = useRef(new Map<string, ToolRun>());
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [folders, setFolders] = useState<ChatFolder[]>([]);
  const [historySearch, setHistorySearch] = useState("");
  const [folderEditor, setFolderEditor] = useState<{ id?: string; name: string } | null>(null);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const latestChats = useRef(chats);
  latestChats.current = chats;
  const latestActiveChatId = useRef(activeChatId);
  latestActiveChatId.current = activeChatId;
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingChatTitle, setEditingChatTitle] = useState("");
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [draft, setDraft] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const draftsByChat = useRef(new Map<string, { text: string; attachments: Attachment[] }>());
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [ragDocumentsByChat, setRagDocumentsByChat] = useState<Record<string, RagDocument[]>>({});
  const [ragBusy, setRagBusy] = useState(false);
  const [ragBusyChatId, setRagBusyChatId] = useState<string | null>(null);
  const [ragErrorsByChat, setRagErrorsByChat] = useState<Record<string, string | null>>({});
  const [pendingFileChoice, setPendingFileChoice] = useState<{ chatId: string; paths: string[] } | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [historyLoadFailed, setHistoryLoadFailed] = useState(false);
  const saveVersion = useRef(0);
  const saveQueue = useRef(createSaveQueue((snapshot: Workspace) => saveChats(snapshot.chats, snapshot.folders, snapshot.activeChatId)));
  const lastSaveEnqueuedAt = useRef(0);
  const saveCheckpoint = useRef<{ requestId: string; resolve: (saved: boolean) => void } | null>(null);
  const [wikipedia, setWikipedia] = useState(false);
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchStatus, setSearchStatus] = useState<SearchProviderStatus>({ provider: "tavily", braveConfigured: false, keylessAvailable: true });
  const [searchApiKey, setSearchApiKey] = useState("");
  const [searchSettingsBusy, setSearchSettingsBusy] = useState(false);
  const [searchSettingsMessage, setSearchSettingsMessage] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [ephemeralSources, setEphemeralSources] = useState<Record<string, SearchSource[]>>({});
  const [diagnosticEvents, setDiagnosticEvents] = useState<DiagnosticEvent[]>([]);
  const [activeRequest, setActiveRequest] = useState<string | null>(null);
  const [promptBudget, setPromptBudget] = useState<{ chatId: string; budget: PromptBudget } | null>(null);
  const activeRequestChatId = useRef<string | null>(null);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [reportCopied, setReportCopied] = useState(false);
  const [endpointCopied, setEndpointCopied] = useState(false);
  const [view, setView] = useState<View>("chat");
  const [theme, setTheme] = useState(readTheme);
  useEffect(() => { applyTheme(theme); }, [theme]);
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(() => {
    try { return window.localStorage.getItem("bonsai-local-sidebar-collapsed") === "true"; }
    catch { return false; }
  });
  const [compact, setCompact] = useState(() => window.matchMedia?.("(max-width: 860px)").matches ?? false);
  const [compactSidebarOpen, setCompactSidebarOpen] = useState(false);
  const [enteredChat, setEnteredChat] = useState(false);
  const sidebarCollapsed = compact ? !compactSidebarOpen : desktopSidebarCollapsed;
  useEffect(() => {
    const query = window.matchMedia?.("(max-width: 860px)");
    if (!query) return;
    function resize(event: MediaQueryListEvent) {
      setCompact(event.matches);
      setCompactSidebarOpen(false);
    }
    query.addEventListener("change", resize);
    return () => query.removeEventListener("change", resize);
  }, []);
  const sidebarHideButton = useRef<HTMLButtonElement>(null);
  const sidebarShowButton = useRef<HTMLButtonElement>(null);
  const sidebarFocusPending = useRef(false);
  useLayoutEffect(() => {
    if (!sidebarFocusPending.current) return;
    sidebarFocusPending.current = false;
    (sidebarCollapsed ? sidebarShowButton.current : sidebarHideButton.current)?.focus();
  }, [sidebarCollapsed]);
  function toggleSidebar(collapsed: boolean) {
    sidebarFocusPending.current = true;
    if (compact) setCompactSidebarOpen(!collapsed);
    else setDesktopSidebarCollapsed(collapsed);
  }
  const [catalog, setCatalog] = useState<ManagedCatalog | null>(null);
  const [externalProfiles, setExternalProfiles] = useState<ExternalProfile[]>([]);
  const [externalBusy, setExternalBusy] = useState(false);
  function contextKey(path: string, id?: string) {
    return id ?? catalog?.models.find((model) => model.installedPath === path)?.id
      ?? externalProfiles.find((profile) => profile.modelPath === path)?.id ?? `path:${path}`;
  }
  function selectedContext(path: string, fallback: number, id?: string) {
    const key = contextKey(path, id);
    return contextFor(contextPreferences, key, contextPreferences[`path:${path}`] ?? fallback, contextLimits[key] ?? MAX_CONTEXT);
  }
  const selectedContextKey = contextKey(modelPath);
  const selectedDefault = catalog?.models.find((model) => model.installedPath === modelPath)?.contextSize
    ?? (externalProfiles.some((profile) => profile.modelPath === modelPath) ? 4096 : 8192);
  const contextLimit = contextLimits[selectedContextKey] ?? MAX_CONTEXT;
  const contextSize = selectedContext(modelPath, selectedDefault);
  const automaticContext = !contextPreferences[selectedContextKey] && !contextPreferences[`path:${modelPath}`];
  useEffect(() => {
    try { localStorage.setItem("bonsai-local-context-v1", JSON.stringify(contextPreferences)); }
    catch { /* Keep preferences in memory if storage is unavailable. */ }
  }, [contextPreferences]);

  const externalVerifying = useRef(false);
  const [activeDownload, setActiveDownload] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<Record<string, DownloadProgress>>({});
  const [pendingConfirmation, setPendingConfirmation] = useState<{ title: string; description: string; onConfirm: () => void } | null>(null);
  const [removalCandidate, setRemovalCandidate] = useState<CatalogModel | null>(null);
  const removingModel = useRef(false);
  const [removingModelId, setRemovingModelId] = useState<string | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const modelMenu = useRef<HTMLDetailsElement | null>(null);
  const modelSwitching = useRef(false);
  useEffect(() => {
    try { window.localStorage.setItem("bonsai-local-sidebar-collapsed", String(desktopSidebarCollapsed)); }
    catch { /* Window storage may be unavailable; the toggle still works. */ }
  }, [desktopSidebarCollapsed]);
  useEffect(() => {
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (modelMenu.current && !modelMenu.current.contains(event.target as Node)) modelMenu.current.open = false;
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && modelMenu.current?.open) {
        modelMenu.current.open = false;
        modelMenu.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  function runtimeDetail(detail: string) {
    const limit = detail.match(/CONTEXT_LIMIT:(\d+)/);
    return limit ? `${t("contextLimitReached")} ${limit[1]}` : detail.startsWith("PORT_IN_USE:") ? t("portBusy") : detail;
  }
  const activeChat = chats.find((chat) => chat.id === activeChatId) ?? null;
  const ragDocuments = ragDocumentsByChat[activeChatId ?? ""] ?? [];
  const ragError = ragErrorsByChat[activeChatId ?? ""] ?? null;
  const pendingFileChoicePaths = pendingFileChoice?.chatId === activeChatId ? pendingFileChoice.paths : [];
  const messages = activeChat?.messages ?? [];
  const chatMetrics = useMemo(
    () => summarizeMetrics(messages.map((message) => message.role === "assistant" ? message.metrics : undefined)),
    [messages],
  );
  const activeRagDocumentKey = (activeChat?.ragDocumentIds ?? []).join(",");
  const searchProviderName = wikipedia ? "Wikipedia" : searchStatus.provider === "brave" ? "Brave" : "Tavily Keyless";

  function setRagErrorForChat(chatId: string, error: string | null) {
    setRagErrorsByChat((current) => ({ ...current, [chatId]: error }));
  }

  function recordDiagnostic(layer: DiagnosticEvent["layer"], level: DiagnosticEvent["level"], event: string, detail?: string) {
    if (!isTauri) {
      setDiagnosticEvents((current) => [...current.slice(-199), { timestampMs: Date.now(), layer, level, event, detail }]);
      return;
    }
    void invoke("record_diagnostic", { request: { layer, level, event, detail: detail ?? null } }).catch(() => undefined);
  }

  function localizedSearchError(error: unknown) {
    const code = searchErrorCode(error);
    if (code === "SEARCH_NOT_CONFIGURED" || code === "SEARCH_AUTH") return t("searchKeyRequired");
    if (code === "SEARCH_QUOTA") return t("searchQuotaError");
    if (code === "SEARCH_TIMEOUT") return t("searchTimeoutError");
    if (code === "SEARCH_NO_RESULTS") return t("searchNoResultsError");
    return t("searchUnavailableError");
  }

  async function refreshCatalog() {
    const next = await invoke<ManagedCatalog>("managed_catalog");
    setCatalog(next);
    setProjectorPath((current: string) => next.models.some((model) => model.managedProjectorPath === current && !model.projectorInstalled) ? "" : current);
    setModelPath((current: string) => {
      if (isMissingManagedSelection(current, next.models)) {
        setProjectorPath("");
        return "";
      }
      return current;
    });
    if (next.runtimePath) {
      setRuntimePath((current: string) => resolveRuntimePath(
        current,
        modelPath,
        next.runtimePath,
        next.models.map((model) => model.installedPath),
      ));
    }
    return next;
  }

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ locale, runtimePath, modelPath, projectorPath, contextSize, port }));
    } catch { /* A storage failure must not crash the usable interface. */ }
    document.documentElement.lang = locale;
  }, [locale, runtimePath, modelPath, projectorPath, contextSize, port]);

  async function initializeChats() {
    let workspace: Workspace | undefined;
    await loadChats((loaded) => { workspace = loaded; })
      .then((stored) => {
        const initial = stored.length
          ? stored.map((chat) => restoreAutoChatTitle(restoreInterruptedAnswers(chat, translate(locale, "answerInterrupted"))))
          : [createChat(translate(locale, "untitledChat"))];
        setChats((current) => historyLoadFailed ? [...current, ...initial.filter((chat) => !current.some((item) => item.id === chat.id))] : initial);
        setFolders(workspace?.folders ?? []);
        setActiveChatId((current) => current && historyLoadFailed ? current : workspace?.activeChatId ?? initial[0].id);
        setHistoryLoadFailed(false);
        setHistoryLoaded(true);
        setSaveState("saved");
        recordDiagnostic("storage", "info", "chat_history_loaded", `chats=${initial.length}`);
      })
      .catch(() => {
        const initial = createChat(translate(locale, "untitledChat"));
        setChats((current) => current.length ? current : [initial]);
        setActiveChatId((current) => current ?? initial.id);
        setHistoryLoadFailed(true);
        setSaveState("error");
        recordDiagnostic("storage", "error", "chat_history_load_failed");
      });
  }

  useEffect(() => {
    void initializeChats();
  }, []);

  useEffect(() => {
    if (!historyLoaded) return;
    const version = ++saveVersion.current;
    setSaveState("saving");
    let flushed = false;
    let timer: number | undefined;
    const checkpoint = saveCheckpoint.current;
    const includesCheckpoint = Boolean(checkpoint && chats.some((chat) => chat.messages.some((message) => message.id === checkpoint.requestId)));
    const flush = () => {
      if (flushed) return;
      flushed = true;
      if (timer !== undefined) window.clearTimeout(timer);
      lastSaveEnqueuedAt.current = Date.now();
      void saveQueue.current({ chats, folders, activeChatId }).then(() => {
        if (saveVersion.current === version) setSaveState("saved");
        if (includesCheckpoint && saveCheckpoint.current === checkpoint) {
          saveCheckpoint.current = null;
          checkpoint?.resolve(true);
        }
      }).catch(() => {
        if (saveVersion.current === version) setSaveState("error");
        recordDiagnostic("storage", "error", "chat_history_save_failed");
        if (includesCheckpoint && saveCheckpoint.current === checkpoint) {
          saveCheckpoint.current = null;
          checkpoint?.resolve(false);
        }
      });
    };
    const flushWhenHidden = () => { if (document.visibilityState === "hidden") flush(); };
    if (includesCheckpoint || Date.now() - lastSaveEnqueuedAt.current >= 1_500) flush();
    else timer = window.setTimeout(flush, 350);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flushWhenHidden);
    };
  }, [chats, folders, activeChatId, historyLoaded]);

  useEffect(() => {
    const documentIds = activeChat?.ragDocumentIds ?? [];
    if (!isTauri || !documentIds.length) {
      if (activeChatId) setRagDocumentsByChat((current) => ({ ...current, [activeChatId]: [] }));
      return;
    }
    let cancelled = false;
    void invoke<RagDocument[]>("list_rag_documents", { request: { documentIds } })
      .then((documents) => {
        if (!cancelled && activeChatId) setRagDocumentsByChat((current) => ({ ...current, [activeChatId]: documents }));
      })
      .catch((error) => {
        if (!cancelled && activeChatId) setRagErrorForChat(activeChatId, String(error));
      });
    return () => { cancelled = true; };
  }, [activeChatId, activeRagDocumentKey]);

  useEffect(() => {
    if (!isTauri) {
      setSystemInfo({ appVersion: "0.6.6", architecture: "aarch64", macosVersion: "26.5", chip: "Apple M3 Pro", memoryBytes: 18 * 1024 ** 3, freeDiskBytes: 115 * 1024 ** 3 });
      setCatalog(previewCatalog);
      setRuntimePath(previewCatalog.runtimePath ?? "");
      return;
    }
    const unlistenLog = listen<string>("server-log", ({ payload }) => {
      setLogs((current) => [...current.slice(-199), payload]);
    });
    const unlistenStatus = listen<ServerStatus>("server-status", ({ payload }) => {
      setStatus(payload);
    });
    const unlistenToken = listen<TokenEvent>("chat-token", ({ payload }) => {
      setChats(current => current.map(chat => {
        if (chat.id !== activeRequestChatId.current && !chat.messages.some(m => m.id === payload.requestId)) return chat;
        return { ...chat, messages: chat.messages.map(message => message.id === payload.requestId
          ? { ...message, content: message.content + payload.content } : message) };
      }));
    });
    const unlistenDiagnostic = listen<DiagnosticEvent>("diagnostic-event", ({ payload }) => {
      setDiagnosticEvents((current) => [...current.slice(-499), payload]);
    });
    void invoke("record_diagnostic", { request: { layer: "frontend", level: "info", event: "app_initialized", detail: null } }).catch(() => undefined);
    invoke<ServerStatus>("server_status").then(setStatus).catch(() => undefined);
    invoke<SystemInfo>("system_info").then(setSystemInfo).catch(() => undefined);
    invoke<SearchProviderStatus>("search_provider_status").then(setSearchStatus).catch(() => undefined);
    invoke<DiagnosticEvent[]>("diagnostic_snapshot").then(setDiagnosticEvents).catch(() => undefined);
    void refreshCatalog().catch((error) => setInstallError(String(error)));
    void invoke<ExternalProfile[]>("list_external_profiles").then(profiles => setExternalProfiles(profiles.filter(p => p.modelKind !== "bonsai1"))).catch((error) => setInstallError(String(error)));
    return () => {
      void unlistenLog.then((fn) => fn());
      void unlistenStatus.then((fn) => fn());
      void unlistenToken.then((fn) => fn());
      void unlistenDiagnostic.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    if (isTauri && view === "models") void refreshCatalog().catch((error) => setInstallError(String(error)));
  }, [view]);

  useEffect(() => {
    if (!isTauri || status.phase !== "ready") return;
    const timer = window.setInterval(() => {
      void invoke<ServerStatus>("server_status").then(setStatus).catch(() => undefined);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [status.phase]);

  useEffect(() => {
    if (!isTauri) return;
    const unlistenProgress = listen<DownloadProgress>("download-progress", ({ payload }) => {
      setDownloadProgress((current) => ({ ...current, [payload.id]: payload }));
    });
    return () => {
      void unlistenProgress.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    if (!isTauri) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === "enter" || payload.type === "over") {
        setIsDraggingFiles(view === "chat" && !activeRequest && !ragBusy);
        return;
      }
      setIsDraggingFiles(false);
      if (payload.type !== "drop") return;
      if (view !== "chat" || activeRequest || ragBusy) {
        setAttachmentError(t("dropUnavailable"));
        return;
      }
      void handleDroppedPaths(payload.paths);
    }).then((stop) => {
      if (disposed) stop();
      else unlisten = stop;
    }).catch(() => recordDiagnostic("frontend", "error", "file_drop_listener_failed"));
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [view, activeRequest, ragBusy, activeChatId, activeRagDocumentKey, pendingAttachments.length, status.phase, locale]);

  async function copyDiagnosticReport() {
    const events = isTauri
      ? await invoke<DiagnosticEvent[]>("diagnostic_snapshot").catch(() => diagnosticEvents)
      : diagnosticEvents;
    const safeReport = [
      "Bonsai Local diagnostic report",
      `App: ${systemInfo?.appVersion ?? "unknown"}`,
      `macOS: ${systemInfo?.macosVersion ?? "unknown"}`,
      `Architecture: ${systemInfo?.architecture ?? "unknown"}`,
      `Chip: ${systemInfo?.chip ?? "unknown"}`,
      `Memory: ${formatBytes(systemInfo?.memoryBytes ?? 0, "en")}`,
      `Free disk: ${formatBytes(systemInfo?.freeDiskBytes ?? 0, "en")}`,
      `Server: ${status.phase} on 127.0.0.1:${status.port}`,
      `Context: ${contextSize}`,
      `Runtime file: ${runtimePath ? fileName(runtimePath) : "not selected"}`,
      `Model file: ${modelPath ? fileName(modelPath) : "not selected"}`,
      `Projector file: ${projectorPath ? fileName(projectorPath) : "not selected"}`,
      `Web search: ${searchProviderName} · Brave key ${searchStatus.braveConfigured ? "configured" : "not configured"}`,
      "Recent application events:",
      ...events.slice(-120).map((event) => `${new Date(event.timestampMs).toISOString()} [${event.level}] [${event.layer}] ${event.event}${event.detail ? ` · ${event.detail}` : ""}`),
      "Recent runtime log:",
      ...logs.slice(-80),
    ].join("\n");
    await navigator.clipboard.writeText(safeReport);
    setReportCopied(true);
    window.setTimeout(() => setReportCopied(false), 1800);
  }

  async function saveSearchApiKey() {
    if (!searchApiKey.trim() || searchSettingsBusy) return;
    setSearchSettingsBusy(true);
    setSearchSettingsMessage(null);
    try {
      const next = await invoke<SearchProviderStatus>("save_brave_api_key", { request: { apiKey: searchApiKey } });
      setSearchStatus(next);
      setSearchApiKey("");
      setSearchSettingsMessage(t("searchKeySaved"));
      setSearchError(null);
    } catch (error) {
      setSearchSettingsMessage(localizedSearchError(error));
    } finally {
      setSearchApiKey("");
      setSearchSettingsBusy(false);
    }
  }

  async function removeSearchApiKey() {
    if (searchSettingsBusy) return;
    setSearchSettingsBusy(true);
    setSearchSettingsMessage(null);
    try {
      const next = await invoke<SearchProviderStatus>("delete_brave_api_key");
      setSearchStatus(next);
      setSearchSettingsMessage(t("searchKeyRemoved"));
    } catch (error) {
      setSearchSettingsMessage(localizedSearchError(error));
    } finally {
      setSearchApiKey("");
      setSearchSettingsBusy(false);
    }
  }

  function toggleWebSearch() {
    setSearchError(null);
    setWebSearchEnabled((value) => !value);
  }

  async function copyEndpoint() {
    await navigator.clipboard.writeText(`http://127.0.0.1:${port}/v1`);
    setEndpointCopied(true);
    window.setTimeout(() => setEndpointCopied(false), 1800);
  }

  async function chooseFile(kind: "runtime" | "model" | "projector") {
    const selected = await open({
      multiple: false,
      directory: false,
      title: kind === "runtime" ? t("selectRuntime") : t("selectModel"),
      filters: kind === "runtime" ? undefined : [{ name: "GGUF", extensions: ["gguf"] }],
    });
    if (!selected) return;
    if (modelActionsLocked || removingModel.current) return;
    if (kind === "runtime") setRuntimePath(selected);
    if (kind === "model") setModelPath(selected);
    if (kind === "projector") setProjectorPath(selected);
  }

  async function startServer(config = { runtimePath, modelPath, projectorPath, port, contextSize }) {
    if (removingModel.current || activeDownload || externalVerifying.current) return;
    setLogs([]);
    setStatus({ phase: "starting", port: config.port, modelName: fileName(config.modelPath), detail: t("healthWaiting") });
    try {
      const next = await invoke<ServerStatus>("start_server", {
        config: { ...config, projectorPath: config.projectorPath || null, externalProfileId: externalProfiles.find((profile) => profile.modelPath === config.modelPath)?.id ?? null },
      });
      setStatus(next);
      const key = contextKey(config.modelPath);
      lastWorkingContexts.current[key] = config.contextSize;
      try { localStorage.setItem("bonsai-local-working-context-v1", JSON.stringify(lastWorkingContexts.current)); }
      catch { /* The current session retains the last working size. */ }
      if (next.modelContextLimit && next.modelContextLimit >= 1024) {
        setContextLimits((current) => ({ ...current, [key]: Math.min(MAX_CONTEXT, next.modelContextLimit!) }));
      }
      recordDiagnostic("runtime", "info", "server_ready", `port=${next.port}`);
      return true;
    } catch (error) {
      const limit = String(error).match(/CONTEXT_LIMIT:(\d+)/);
      if (limit) setContextLimits((current) => ({ ...current, [contextKey(config.modelPath)]: Math.min(MAX_CONTEXT, Number(limit[1])) }));
      setStatus({ phase: "error", port: config.port, detail: String(error) });
      recordDiagnostic("runtime", "error", "server_start_failed");
      return false;
    }
  }

  async function stopServer() {
    if (removingModel.current || externalVerifying.current) return;
    setStatus({ phase: "stopping", port });
    try {
      setStatus(await invoke<ServerStatus>("stop_server"));
      recordDiagnostic("runtime", "info", "server_stopped");
    } catch (error) {
      setStatus({ phase: "error", port, detail: String(error) });
      recordDiagnostic("runtime", "error", "server_stop_failed");
    }
  }

  async function applyContext(value: number | null) {
    if (!modelPath || activeRequest || ragBusy || externalVerifying.current || modelSwitching.current
      || status.phase === "starting" || status.phase === "stopping") return;
    const key = contextKey(modelPath);
    const nextSize = value ?? Math.min(selectedDefault, contextLimit);
    const update = () => setContextPreferences((current) => {
      const next = { ...current };
      delete next[`path:${modelPath}`];
      if (value === null) delete next[key]; else next[key] = value;
      return next;
    });
    if (status.phase !== "ready" || nextSize === status.contextSize) { update(); return; }
    modelSwitching.current = true;
    try {
      setStatus({ phase: "stopping", port });
      setStatus(await invoke<ServerStatus>("stop_server"));
      update();
      await startServer({ runtimePath, modelPath, projectorPath, port, contextSize: nextSize });
    } catch (error) {
      setStatus({ phase: "error", port, detail: String(error) });
    } finally { modelSwitching.current = false; }
  }

  async function restoreContext() {
    const previous = lastWorkingContexts.current[contextKey(modelPath)];
    if (previous) await applyContext(previous);
  }

  function selectExternalProfile(profile: ExternalProfile) {
    if (modelActionsLocked || externalVerifying.current) return;
    setRuntimePath(profile.runtimePath);
    setModelPath(profile.modelPath);
    setProjectorPath(profile.projectorPath ?? "");
  }

  function updateExternalProfiles(profiles: ExternalProfile[]) {
    setExternalProfiles(profiles.filter(p => p.modelKind !== "bonsai1"));
    const selected = profiles.find((profile) => profile.modelPath === modelPath);
    if (selected) {
      setRuntimePath(selected.runtimePath);
      setProjectorPath(selected.projectorPath ?? "");
    }
  }

  async function removeExternalProfile(profile: ExternalProfile) {
    if (modelActionsLocked || externalVerifying.current) return;
    await invoke("remove_external_profile", { id: profile.id });
    setExternalProfiles((current) => current.filter((item) => item.id !== profile.id));
    if (modelPath === profile.modelPath) {
      setModelPath("");
      setProjectorPath("");
      setRuntimePath(catalog?.runtimePath ?? "");
    }
  }

  async function verifyExternalProfile(profile: ExternalProfile, report: (message: string) => void): Promise<string> {
    if (modelActionsLocked || externalVerifying.current) throw new Error(t("externalStopFirst"));
    externalVerifying.current = true;
    setExternalBusy(true);
    let started = false;
    try {
      const version = await invoke<string>("external_engine_version", { id: profile.id });
      report(`${t("externalVersion")}: ${version} · ${t("externalHealth")}`);
      setStatus({ phase: "starting", port, detail: t("healthWaiting") });
      const ready = await invoke<ServerStatus>("start_server", { config: {
        runtimePath: profile.runtimePath, modelPath: profile.modelPath,
        projectorPath: profile.projectorPath, externalProfileId: profile.id,
        port, contextSize: 4096,
      } });
      started = true;
      setStatus(ready);
      report(`${t("externalVersion")}: ${version} · ${t("externalRequest")}`);
      await invoke("probe_server_reply");
      return `${t("externalVerified")} · ${version}`;
    } catch (error) {
      if (!started) setStatus({ phase: "error", port, detail: String(error) });
      throw error;
    } finally {
      try {
        if (started) setStatus(await invoke<ServerStatus>("stop_server"));
      } finally {
        externalVerifying.current = false;
        setExternalBusy(false);
      }
    }
  }

  async function installManagedModel(model: CatalogModel) {
    if (modelActionsLocked || removingModel.current) return;
    setInstallError(null);
    setActiveDownload(model.id);
    recordDiagnostic("installer", "info", "model_install_started", `model_id=${model.id}`);
    try {
      const managedRuntime = await invoke<string>("install_runtime");
      const installedModel = await invoke<string>("install_model", {
        request: { modelId: model.id },
      });
      setRuntimePath(managedRuntime);
      setModelPath(installedModel);
      setProjectorPath("");
      // The GGUF remains usable for text if vision download is paused or fails.
      await refreshCatalog();
      if (model.visionCapable) {
        setActiveDownload(`${model.id}-vision`);
        const installedProjector = await invoke<string>("install_projector", { request: { modelId: model.id } });
        setProjectorPath(installedProjector);
        await refreshCatalog();
      }
      recordDiagnostic("installer", "info", "model_install_succeeded", `model_id=${model.id}`);
    } catch (error) {
      const message = String(error).toLowerCase();
      if (!message.includes("cancel") && !message.includes("paused")) setInstallError(String(error));
      recordDiagnostic("installer", "error", "model_install_failed", `model_id=${model.id}`);
    } finally {
      setActiveDownload(null);
    }
  }

  async function pauseDownload(id: string) {
    try {
      await invoke("pause_install", { id });
    } catch (error) {
      setInstallError(String(error));
    }
  }

  async function cancelDownload(id: string) {
    try {
      await invoke("cancel_install", { id });
    } catch (error) {
      setInstallError(String(error));
    }
  }

  async function removeManagedModel(model: CatalogModel) {
    if (modelActionsLocked || modelSwitching.current || removingModel.current) return;
    removingModel.current = true;
    setRemovingModelId(model.id);
    setInstallError(null);
    try {
      await invoke("remove_model", { request: { modelId: model.id } });
      if (modelPath === model.installedPath) {
        setModelPath("");
        setProjectorPath("");
      }
      await refreshCatalog();
      if (isTauri) void invoke<SystemInfo>("system_info").then(setSystemInfo).catch(() => undefined);
    } catch (error) {
      setInstallError(String(error));
    } finally {
      removingModel.current = false;
      setRemovingModelId(null);
    }
  }

  async function installManagedProjector(model: CatalogModel) {
    if (modelActionsLocked || removingModel.current) return;
    setInstallError(null);
    setActiveDownload(`${model.id}-vision`);
    try {
      const path = await invoke<string>("install_projector", { request: { modelId: model.id } });
      if (model.installedPath === modelPath) setProjectorPath(path);
      await refreshCatalog();
    } catch (error) {
      setInstallError(String(error));
    } finally {
      setActiveDownload(null);
    }
  }

  function useManagedModel(model: CatalogModel) {
    if (modelActionsLocked || removingModel.current || !model.installedPath || !catalog?.runtimePath) return;
    setRuntimePath(catalog.runtimePath);
    setModelPath(model.installedPath);
    setProjectorPath(model.projectorPath ?? "");
  }

  async function selectModelFromChat(model: CatalogModel) {
    const selectedRuntime = model.runtimePath ?? catalog?.runtimePath;
    if (removingModel.current || activeDownload || externalVerifying.current || !model.installedPath || !selectedRuntime || modelSwitching.current || activeRequest || status.phase === "starting" || status.phase === "stopping") return;
    modelMenu.current?.removeAttribute("open");
    const alreadyRunning = status.phase === "ready" && status.modelName === model.filename && modelPath === model.installedPath;
    if (alreadyRunning) return;
    modelSwitching.current = true;
    const nextConfig = { runtimePath: selectedRuntime, modelPath: model.installedPath, projectorPath: model.projectorPath ?? "", port, contextSize: selectedContext(model.installedPath, model.contextSize, model.id) };
    try {
      if (status.phase === "ready") {
        setStatus({ phase: "stopping", port, modelName: status.modelName });
        const stopped = await invoke<ServerStatus>("stop_server");
        setStatus(stopped);
        recordDiagnostic("runtime", "info", "server_stopped_for_model_switch");
      }
      setRuntimePath(nextConfig.runtimePath);
      setModelPath(nextConfig.modelPath);
      setProjectorPath(nextConfig.projectorPath);
      await startServer(nextConfig);
    } catch (error) {
      setStatus({ phase: "error", port, detail: String(error) });
      recordDiagnostic("runtime", "error", "model_switch_failed");
    } finally {
      modelSwitching.current = false;
    }
  }

  function selectChat(id: string) {
    setEnteredChat(true);
    if (compactSidebarOpen) toggleSidebar(true);
    if (id !== latestActiveChatId.current) {
      if (latestActiveChatId.current) draftsByChat.current.set(latestActiveChatId.current, { text: draft, attachments: pendingAttachments });
      const savedDraft = draftsByChat.current.get(id);
      draftsByChat.current.delete(id);
      setDraft(savedDraft?.text ?? "");
      setPendingAttachments(savedDraft?.attachments ?? []);
      setAttachmentError(null);
      setPromptBudget(null);
      setActiveChatId(id);
    }
    setView("chat");
  }

  useEffect(() => {
    if (!isTauri || view !== "chat") return;
    let cancelled = false;
    void Promise.allSettled([invoke("itmo_profile"), invoke("calendar_binding"), invoke("notion_binding")]).then((results) => {
      if (!cancelled) setProviders((["itmo", "calendar", "notion"] as Provider[]).filter((_, i) => results[i].status === "fulfilled" && Boolean(results[i].value)));
    });
    return () => { cancelled = true; };
  }, [view]);

  function dispatchProvider(provider: Provider, prompt: string, decision: RouteDecision) {
    setClarification(null);
    if (!providers.includes(provider)) return;
    if (provider === "calendar") { void runCalendar(decision.args?.period ?? (/завтра|tomorrow/iu.test(prompt) ? "tomorrow" : "today")); return; }
    if (provider === "notion") {
      const query = decision.args?.query ?? prompt.replace(/^\/notion\s*/i, "").trim().slice(0, 256);
      void runNotion(query); return;
    }
    const action: ItmoAction = /зач[её]тк|grades/iu.test(prompt) ? "grades" : /балл|points|scores/iu.test(prompt) ? "scores"
      : decision.args?.period === "tomorrow" || /завтра|tomorrow/iu.test(prompt) ? "tomorrow" : "today";
    void runItmo(action);
  }

  function routeDirect(prompt: string): boolean {
    if (!isTauri) return false;
    const decision = localRoute(prompt);
    if (decision.route === "chat") return false;
    const available = decision.candidates?.filter((p) => providers.includes(p)) ?? [];
    if (decision.source === "rules" && decision.route !== "deny" && !providers.length) return false;
    if (decision.route === "clarify" && !available.length) return false;
    if (decision.route !== "deny" && decision.route !== "clarify" && !providers.includes(decision.route)) {
      if (decision.source !== "command") return false;
    }
    const chatId = latestActiveChatId.current;
    if (!chatId || !historyLoaded) return false;
    const message: ChatMessage = { id: crypto.randomUUID(), role: "user", content: prompt };
    updateChatMessages(chatId, (messages) => [...messages, message], prompt);
    setDraft(""); setClarification(null);
    if (decision.route === "deny" || (decision.route !== "clarify" && !providers.includes(decision.route))) {
      const error = decision.route === "deny" ? (locale === "ru" ? "Изменения требуют отдельного подтверждения в карточке." : "Changes require a separate confirmation in the card.")
        : (locale === "ru" ? "Источник не подключён." : "Source is not connected.");
      updateChatMessages(chatId, (messages) => [...messages, { id: crypto.randomUUID(), role: "assistant", content: "", error }]);
    } else if (decision.route === "clarify") {
      if (available.length === 1) dispatchProvider(available[0], prompt, decision);
      else setClarification({ chatId, prompt, decision: { ...decision, candidates: available } });
    } else dispatchProvider(decision.route, prompt, decision);
    return true;
  }

  function updateToolCard(chatId: string, id: string, patch: Partial<ToolCard>) {
    setChats((current) => current.map((chat) => chat.id !== chatId ? chat : { ...chat,
      messages: chat.messages.map((message) => message.id !== id || !message.toolCard || message.toolCard.state !== "loading"
        ? message : { ...message, toolCard: { ...message.toolCard, ...patch } }) }));
  }
  async function runTool(run: ToolRun) {
    const chatId = latestActiveChatId.current;
    if (!chatId || !historyLoaded) return;
    const id = crypto.randomUUID();
    const card: ToolCard = { version: 1, id, serverId: run.profile, kind: run.tool, title: run.tool, items: [], fetchedAt: "", state: "loading" };
    if (!run.token) toolRuns.current.set(id, run);
    setChats((current) => current.map((chat) => chat.id !== chatId ? chat : { ...chat, updatedAt: Date.now(),
      messages: [...chat.messages, { id, role: "assistant", content: "", toolCard: card }] }));
    try {
      const result = run.token
        ? await invoke<ToolCard>("mcp_call", { token: run.token, requestId: id })
        : await invoke<ToolCard>("mcp_read_card", { id: run.profile, tool: run.tool, args: run.args, requestId: id });
      updateToolCard(chatId, id, { ...result, state: result.items.length ? "ready" : "empty" });
    } catch (error) {
      updateToolCard(chatId, id, { state: String(error).includes("CANCELLED") ? "cancelled" : "error" });
      toolRuns.current.delete(id);
    }
  }
  async function runItmo(action: ItmoAction) {
    const chatId = latestActiveChatId.current;
    if (!chatId || !historyLoaded) return;
    const id = crypto.randomUUID();
    const card: ToolCard = { version: 1, id, serverId: "itmo", kind: "itmo", title: "ИТМО", items: [], fetchedAt: "", state: "loading" };
    setChats((current) => current.map((chat) => chat.id !== chatId ? chat : { ...chat, updatedAt: Date.now(),
      messages: [...chat.messages, { id, role: "assistant", content: "", toolCard: card }] }));
    try {
      const result = await invoke<{ items: { id: string; title: string; date?: string; time?: string; teacher?: string; room?: string; group?: string; points?: string }[] }>("itmo_card_read", { action, requestId: id });
      const items = result.items.map((item) => ({ id: item.id, title: item.title, date: [item.date, item.time].filter(Boolean).join(" · "),
        location: [item.room, item.teacher, item.group].filter(Boolean).join(" · "), status: item.points }));
      updateToolCard(chatId, id, { items, fetchedAt: new Date().toISOString(), state: items.length ? "ready" : "empty" });
    } catch { updateToolCard(chatId, id, { state: "error" }); }
  }
  async function runNotion(query: string) {
    const chatId = latestActiveChatId.current;
    if (!chatId || !historyLoaded) return;
    const id = crypto.randomUUID();
    const card: ToolCard = { version: 1, id, serverId: "", kind: "notion", title: "Notion", items: [], fetchedAt: "", state: "loading" };
    setChats((current) => current.map((chat) => chat.id !== chatId ? chat : { ...chat, updatedAt: Date.now(),
      messages: [...chat.messages, { id, role: "assistant", content: "", toolCard: card }] }));
    try {
      const result = await invoke<ToolCard>("notion_search", { query, requestId: id });
      updateToolCard(chatId, id, { ...result, state: result.items.length ? "ready" : "empty" });
    } catch { updateToolCard(chatId, id, { state: "error" }); }
  }
  async function runCalendar(period: Period) {
    const chatId = latestActiveChatId.current;
    if (!chatId || !historyLoaded) return;
    const id = crypto.randomUUID();
    const card: ToolCard = { version: 1, id, serverId: "", kind: "calendar", title: "Google Calendar", items: [], fetchedAt: "", state: "loading" };
    setChats((current) => current.map((chat) => chat.id !== chatId ? chat : { ...chat, updatedAt: Date.now(),
      messages: [...chat.messages, { id, role: "assistant", content: "", toolCard: card }] }));
    try {
      const result = await invoke<ToolCard>("calendar_read", { period, requestId: id });
      updateToolCard(chatId, id, { ...result, state: result.items.length ? "ready" : "empty" });
    } catch { updateToolCard(chatId, id, { state: "error" }); }
  }
  function cancelTool(chatId: string, id: string) {
    updateToolCard(chatId, id, { state: "cancelled" });
    toolRuns.current.delete(id);
    void invoke("mcp_cancel_call", { requestId: id }).catch(() => undefined);
  }

  function navigateSettings(page: SettingsPage) {
    if (compactSidebarOpen) toggleSidebar(true);
    setView(page);
  }

  function beginNewChat(folderId?: string) {
    const chat = { ...createChat(t("untitledChat")), folderId: folderId ?? null };
    setChats((current) => [chat, ...current]);
    selectChat(chat.id);
  }

  async function addAttachmentsFromPaths(paths: string[]) {
    setAttachmentError(null);
    const available = Math.max(0, 6 - pendingAttachments.length);
    if (!available) {
      setAttachmentError(t("attachmentLimit"));
      return;
    }
    const attachments: Attachment[] = [];
    let importError: string | null = paths.length > available ? t("attachmentLimit") : null;
    for (const path of paths.slice(0, available)) {
      try {
        const payload = await invoke<AttachmentPayload>("read_attachment", { request: { path } });
        if (payload.kind === "image" && !projectorPath) {
          importError = t("visionProjectorRequired");
          continue;
        }
        attachments.push({ ...payload, id: crypto.randomUUID() });
      } catch (error) {
        importError = String(error);
      }
    }
    if (attachments.length) {
      setPendingAttachments((current) => [...current, ...attachments].slice(0, 6));
      recordDiagnostic("frontend", "info", "prompt_attachments_added", `count=${attachments.length}`);
    }
    if (importError) setAttachmentError(importError);
  }

  async function chooseAttachments() {
    setAttachmentError(null);
    const selected = await open({
      multiple: true,
      directory: false,
      title: t("attachFiles"),
      filters: [
        { name: projectorPath ? t("supportedFiles") : t("supportedTextFiles"), extensions: [...(projectorPath ? ["png", "jpg", "jpeg", "webp"] : []), "txt", "md", "markdown", "csv", "json", "rs", "swift", "js", "jsx", "ts", "tsx", "py", "sh", "toml", "yaml", "yml", "xml", "html", "css"] },
      ],
    });
    if (!selected) return;
    await addAttachmentsFromPaths(Array.isArray(selected) ? selected : [selected]);
  }

  async function importRagDocuments(paths: string[]) {
    if (!activeChat || ragBusy) return;
    const chatId = activeChat.id;
    setRagErrorForChat(chatId, null);
    const selectedPaths = paths
      .slice(0, Math.max(0, 12 - (activeChat.ragDocumentIds?.length ?? 0)));
    if (!selectedPaths.length) {
      setRagErrorForChat(chatId, t("ragDocumentLimit"));
      return;
    }
    setRagBusy(true);
    setRagBusyChatId(chatId);
    recordDiagnostic("rag", "info", "document_import_started", `count=${selectedPaths.length}`);
    const imported: RagDocument[] = [];
    let importError: string | null = null;
    for (const path of selectedPaths) {
      try {
        imported.push(await invoke<RagDocument>("import_rag_document", { request: { path } }));
      } catch (error) {
        importError = String(error);
        recordDiagnostic("rag", "error", "document_import_failed");
      }
    }
    if (imported.length) {
      const importedIds = imported.map((document) => document.id);
      setChats((current) => current.map((chat) => chat.id === activeChat.id
        ? { ...chat, ragDocumentIds: [...new Set([...(chat.ragDocumentIds ?? []), ...importedIds])], updatedAt: Date.now() }
        : chat));
      setRagDocumentsByChat((current) => ({ ...current, [activeChat.id]: [...new Map([...(current[activeChat.id] ?? []), ...imported].map((document) => [document.id, document])).values()] }));
      recordDiagnostic("rag", "info", "document_import_succeeded", `count=${imported.length}`);
    }
    if (importError) setRagErrorForChat(chatId, importError);
    setRagBusy(false);
    setRagBusyChatId(null);
  }

  async function chooseRagDocuments() {
    const selected = await open({
      multiple: true,
      directory: false,
      title: t("addRagDocuments"),
      filters: [{ name: t("ragSupportedFiles"), extensions: ["pdf", "docx", "txt", "md", "markdown", "csv", "json"] }],
    });
    if (!selected) return;
    await importRagDocuments(Array.isArray(selected) ? selected : [selected]);
  }

  async function handleDroppedPaths(paths: string[]) {
    if (!paths.length) return;
    const { ragPaths, attachmentPaths, choicePaths } = classifyDroppedPaths(paths);
    recordDiagnostic("frontend", "info", "files_dropped", `count=${paths.length}`);
    if (ragPaths.length) await importRagDocuments(ragPaths);
    if (choicePaths.length && activeChatId) setPendingFileChoice({ chatId: activeChatId, paths: choicePaths });
    if (attachmentPaths.length) {
      if (status.phase !== "ready") {
        setAttachmentError(t("dropStartModel"));
        return;
      }
      await addAttachmentsFromPaths(attachmentPaths);
    }
  }

  function detachRagDocument(documentId: string) {
    if (!activeChat) return;
    setChats((current) => current.map((chat) => chat.id === activeChat.id
      ? { ...chat, ragDocumentIds: (chat.ragDocumentIds ?? []).filter((id) => id !== documentId), updatedAt: Date.now() }
      : chat));
    setRagDocumentsByChat((current) => ({ ...current, [activeChat.id]: (current[activeChat.id] ?? []).filter((document) => document.id !== documentId) }));
  }

  async function deleteRagDocument(documentId: string) {
    if (!activeChat || activeRequest || ragBusy) return;
    const usedElsewhere = chats.some((chat) => chat.id !== activeChat.id && chat.ragDocumentIds?.includes(documentId));
    if (usedElsewhere) {
      setRagErrorForChat(activeChat.id, t("documentUsedElsewhere"));
      return;
    }
    try {
      await invoke("remove_rag_document", { request: { documentId } });
      detachRagDocument(documentId);
      setRagErrorForChat(activeChat.id, null);
    } catch {
      setRagErrorForChat(activeChat.id, t("documentDeleteFailed"));
    }
  }

  function updateChatMessages(chatId: string, update: (messages: ChatMessage[]) => ChatMessage[], title?: string) {
    setChats((current) => current.map((chat) => chat.id === chatId
      ? {
        ...chat,
        title: title && chat.titleSource !== "user" ? title : chat.title,
        updatedAt: Date.now(),
        messages: update(chat.messages),
      }
      : chat));
  }

  function startRenamingChat(chat: ChatSession) {
    setEditingChatId(chat.id);
    setEditingChatTitle(chat.title);
  }

  function commitChatRename() {
    if (!editingChatId) return;
    setChats((current) => current.map((chat) => chat.id === editingChatId
      ? renameChatSession(chat, editingChatTitle)
      : chat));
    setEditingChatId(null);
    setEditingChatTitle("");
  }

  function deleteChat(chat: ChatSession) {
    if ((ragBusy && ragBusyChatId === chat.id) || (activeRequest && activeRequestChatId.current === chat.id)) return;
    draftsByChat.current.delete(chat.id);
    const remaining = latestChats.current.filter((item) => item.id !== chat.id);
    let replacement: ChatSession | undefined;
    if (latestActiveChatId.current === chat.id) {
      const next = [...remaining].sort((a, b) => b.updatedAt - a.updatedAt)[0]
        ?? createChat(t("untitledChat"));
      if (!remaining.length) replacement = next;
      setActiveChatId(next.id);
      const nextDraft = draftsByChat.current.get(next.id);
      draftsByChat.current.delete(next.id);
      setDraft(nextDraft?.text ?? "");
      setPendingAttachments(nextDraft?.attachments ?? []);
      setAttachmentError(null);
      setView("chat");
    }
    setChats((current) => {
      const kept = current.filter((item) => item.id !== chat.id);
      return !kept.length && replacement ? [replacement] : kept;
    });
  }

  async function stopGeneration() {
    if (!activeRequest) return;
    try {
      await invoke("cancel_chat", { requestId: activeRequest });
    } catch {
      // A search or document lookup may still be finishing; its own result will be shown.
    }
  }

  async function retryMessage(assistantId: string) {
    if (!activeChat || activeRequest) return;
    const index = activeChat.messages.findIndex((message) => message.id === assistantId);
    if (index < 1 || index !== activeChat.messages.length - 1) return;
    const userMessage = activeChat.messages[index - 1];
    if (userMessage.role !== "user") return;
    await sendMessage({ userMessage, assistantId });
  }

  async function sendMessage(retry?: { userMessage: ChatMessage; assistantId: string }) {
    if (externalVerifying.current) return;
    if (!retry && !pendingAttachments.length && draft.trim() && routeDirect(draft.trim())) return;
    const content = retry?.userMessage.content ?? draft.trim();
    const attachments = retry?.userMessage.attachments ?? pendingAttachments;
    if ((!content && !attachments.length) || activeRequest || ragBusy || status.phase !== "ready" || !activeChat || !historyLoaded) return;
    if (attachments.some((attachment) => attachment.kind === "image") && !projectorPath) {
      setAttachmentError(t("visionProjectorRequired"));
      return;
    }
    const requestId = crypto.randomUUID();
    const chatId = activeChat.id;
    const previousMessages = activeChat.messages.filter((message) => !message.toolCard &&
      (!retry || (message.id !== retry.userMessage.id && message.id !== retry.assistantId)));
    activeRequestChatId.current = chatId;
    setActiveRequest(requestId);
    setPromptBudget(null);
    setSearchError(null);
    let sources: WebSearchResult[] = [];
    if (webSearchEnabled && content) {
      setSearching(true);
      try {
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        sources = await invoke<WebSearchResult[]>("web_search", {
          request: {
            query: content,
            wikipedia,
            limit: 5,
            locale,
            country: resolveSearchCountry(navigator.language, timezone),
            timezone,
            freshness: inferSearchFreshness(content),
          },
        });
      } catch (error) {
        setSearchError(localizedSearchError(error));
        activeRequestChatId.current = null;
        setActiveRequest(null);
        setSearching(false);
        return;
      }
      setSearching(false);
    }
    let ragContext: ReturnType<typeof buildRagContext> = null;
    if (content && activeChat.ragDocumentIds?.length) {
      setRagBusy(true);
      setRagBusyChatId(chatId);
      setRagErrorForChat(chatId, null);
      try {
        // Character count is only a storage guard. The local tokenizer below
        // decides whether the full text actually fits the model context.
        const request = { query: content, documentIds: activeChat.ragDocumentIds, limit: 5, maxCharacters: 9_000 };
        let hits = await invoke<RagSearchHit[]>("search_rag_documents", { request: { ...request, wholeIfFits: true } });
        if (!hits.length) throw new Error("No text found");
        if (hits.some((hit) => hit.fullDocument)) {
          const candidate = buildRagContext(content, hits, locale);
          const historyText = previousMessages.slice(-8).map((message) => message.content).join("\n");
          const tokenCount = await invoke<number>("count_text_tokens", { request: { port, text: `${historyText}\n${content}\n${candidate?.prompt ?? ""}` } }).catch(() => Number.POSITIVE_INFINITY);
          if (tokenCount > contextSize * 0.6) {
            hits = await invoke<RagSearchHit[]>("search_rag_documents", { request: { ...request, wholeIfFits: false } });
          }
        }
        ragContext = buildRagContext(content, hits, locale);
        if (!ragContext) throw new Error("No text found");
      } catch {
        setRagErrorForChat(chatId, t("ragSearchFailed"));
        activeRequestChatId.current = null;
        setActiveRequest(null);
        setRagBusy(false);
        setRagBusyChatId(null);
        return;
      }
      setRagBusy(false);
      setRagBusyChatId(null);
    }
    const userMessage: ChatMessage = { id: crypto.randomUUID(), role: "user", content, attachments };
    const sections: PromptSection[] = [];
    if (sources.length) {
      sections.push({
        kind: "web",
        instruction: t("webResultsInstruction").replace("{provider}", searchProviderName),
        text: sources.map((source, index) => `[${index + 1}] ${source.title}\n${source.url}\n${source.snippet}`).join("\n\n"),
      });
    }
    if (ragContext) {
      sections.push({ kind: "rag", instruction: ragContext.instruction, text: ragContext.context });
    }
    const budget = await planPrompt({
      previous: previousMessages, current: userMessage, describeImages: t("describeImages"), sections,
      window: status.contextSize ?? contextSize,
      measure: async (messages) => {
        const tokens = await invoke<number>("count_prompt_tokens", { request: { port, messages } });
        if (typeof tokens !== "number" || !Number.isFinite(tokens) || tokens < 0) return estimateTokens(messages);
        return { tokens, estimated: false };
      },
    });
    setPromptBudget({ chatId, budget });
    if (!budget.fits) {
      activeRequestChatId.current = null;
      setActiveRequest(null);
      return;
    }
    if (sources.length && !budget.sections.some(section => section.kind === "web")) {
      setSearchError(t("webContextFull"));
      activeRequestChatId.current = null;
      setActiveRequest(null);
      return;
    }
    if (sources.length) setEphemeralSources((current) => ({ ...current, [requestId]: sources }));
    const assistantMessage: ChatMessage = { id: requestId, role: "assistant", content: "", documentSources: budget.sections.some((section) => section.kind === "rag") ? ragContext?.sources : undefined, pending: true };
    const nextTitle = previousMessages.length === 0 && content
      ? normalizeChatTitle(content)
      : undefined;
    const checkpoint = new Promise<boolean>((resolve) => { saveCheckpoint.current = { requestId, resolve }; });
    updateChatMessages(chatId, (current) => [
      ...(retry ? current.filter((message) => message.id !== retry.userMessage.id && message.id !== retry.assistantId) : current),
      userMessage,
      assistantMessage,
    ], nextTitle);
    if (!retry) {
      if (latestActiveChatId.current === chatId) {
        setDraft("");
        setPendingAttachments([]);
      } else {
        draftsByChat.current.delete(chatId);
      }
    }
    setAttachmentError(null);
    if (!await checkpoint) {
      if (retry) {
        updateChatMessages(chatId, () => activeChat.messages.map((message) =>
          message.id === retry.assistantId ? { ...message, error: t("saveFailed") } : message,
        ));
      } else {
        updateChatMessages(chatId, (current) => current.map((message) =>
          message.id === requestId ? { ...message, pending: false, error: t("saveFailed") } : message,
        ));
      }
      activeRequestChatId.current = null;
      setActiveRequest(null);
      return;
    }
    recordDiagnostic("chat", "info", "request_started", `web=${sources.length > 0} rag=${Boolean(ragContext)}`);
    try {
      const metrics = await invoke<MessageMetrics | null>("stream_chat", { request: { requestId, port, messages: budget.messages, maxTokens: budget.reserve, webSearch: sources.length > 0, allowedRepetitions: boundedRepetitionCount(content) } });
      updateChatMessages(chatId, (current) => current.map((message) =>
        message.id === requestId ? { ...message, pending: false, ...(metrics ? { metrics } : {}) } : message,
      ));
      recordDiagnostic("chat", "info", "request_succeeded", metrics ? `total_tokens=${metrics.totalTokens}` : undefined);
    } catch (error) {
      const stopped = String(error).includes("CHAT_CANCELLED");
      const repeated = String(error).includes("CHAT_REPETITION");
      updateChatMessages(chatId, (current) => current.map((message) =>
        message.id === requestId ? { ...message, pending: false, error: stopped ? t("answerStopped") : repeated ? t("answerRepetition") : t("answerFailed"), stopped } : message,
      ));
      recordDiagnostic("chat", "error", "request_failed");
    } finally {
      activeRequestChatId.current = null;
      setActiveRequest(null);
    }
  }

  const phaseLabel = status.phase === "ready" ? t("ready") : status.phase === "starting" ? t("starting") : status.phase === "stopping" ? t("stopping") : status.phase === "error" ? t("error") : t("stopped");
  const prismState = searching ? "search" : ragBusy ? "documents" : activeRequest ? "answer"
    : activeDownload ? "download" : status.phase === "starting" ? "starting"
    : status.phase === "stopping" ? "stopping" : status.phase === "error" || searchError || installError ? "error"
      : status.phase === "ready" ? "ready" : "idle";
  const modelConfigured = Boolean(runtimePath && modelPath);
  const modelActionsLocked = Boolean(externalBusy || removingModelId || activeDownload || activeRequest || ragBusy || ["ready", "starting", "stopping"].includes(status.phase));
  const onboarding = !enteredChat && !modelConfigured && status.phase === "stopped" &&
    !messages.length && !draft && !pendingAttachments.length && !externalProfiles.length &&
    !activeRequest && !isDraggingFiles && !pendingFileChoicePaths.length && !ragBusy && !ragDocuments.length &&
    !attachmentError && !ragError && !searchError;
  useGlass(isTauri && theme === "prism", view === "chat" && onboarding ? "onboarding" : view, sidebarCollapsed, Boolean(activeRequest));
  const canStart = !externalBusy && !removingModelId && !activeDownload && modelConfigured && status.phase !== "starting" && status.phase !== "stopping" && status.phase !== "ready";
  const emptyChatTitle = status.phase === "ready" ? t("chatWelcome")
    : !modelConfigured ? t(onboarding ? "chooseModelFirst" : "chatWelcome")
      : status.phase === "starting" ? t("starting")
        : status.phase === "stopping" ? t("stopping") : t("startModelFirst");
  const recommendedModel = useMemo(() => {
    if (!catalog?.models.length) return null;
    const memory = systemInfo?.memoryBytes ?? 0;
    return [...catalog.models]
      .filter((model) => memory >= model.estimatedMemoryBytes)
      .sort((a, b) => a.estimatedMemoryBytes - b.estimatedMemoryBytes || a.sizeBytes - b.sizeBytes)[0] ?? catalog.models[0];
  }, [catalog, systemInfo]);
  const selectedManagedModel = catalog?.models.find((model) => model.installedPath && model.installedPath === modelPath);
  const customModelSelected = Boolean(modelPath && !selectedManagedModel);
  const quickStartModel = selectedManagedModel ?? recommendedModel;

  function renderChatRow(chat: ChatSession) {
    return editingChatId === chat.id
            ? <form className="chat-title-form" key={chat.id} onSubmit={(event) => { event.preventDefault(); commitChatRename(); }}>
              <input
                className="chat-title-input"
                value={editingChatTitle}
                maxLength={80}
                autoFocus
                aria-label={t("renameChat")}
                onChange={(event) => setEditingChatTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setEditingChatId(null);
                    setEditingChatTitle("");
                  }
                }}
              />
              <button type="submit" aria-label={t("save")}>✓</button>
              <button type="button" aria-label={t("cancel")} onClick={() => { setEditingChatId(null); setEditingChatTitle(""); }}>×</button>
            </form>
            : <div className="chat-history-row" key={chat.id}>
              <button className={view === "chat" && activeChatId === chat.id ? "active" : ""} aria-current={view === "chat" && activeChatId === chat.id ? "page" : undefined} title={chat.title} onClick={() => selectChat(chat.id)}>{chat.title}</button>
              <div className="chat-actions">
                <button aria-label={`${t("renameChat")}: ${chat.title}`} title={t("renameChat")} onClick={() => startRenamingChat(chat)}>✎</button>
                <button aria-label={`${t("deleteChat")}: ${chat.title}`} title={t("deleteChat")} onClick={() => setPendingConfirmation({ title: t("confirmDeleteChat"), description: `${t("confirmDeleteChat")} “${chat.title}”?`, onConfirm: () => deleteChat(chat) })} disabled={Boolean((activeRequest && activeRequestChatId.current === chat.id) || (ragBusy && ragBusyChatId === chat.id))}>×</button>
              </div>
              {folders.length > 0 && <select className="chat-move" aria-label={t("moveChat")} value={chat.folderId ?? ""} onChange={(event) => {
                const folderId = event.target.value || null;
                setChats((current) => current.map((item) => item.id === chat.id ? { ...item, folderId } : item));
              }}><option value="">{t("noFolder")}</option>{folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select>}
            </div>;
  }

  function saveFolder() {
    if (!folderEditor) return;
    const name = normalizeChatTitle(folderEditor.name);
    if (!name) return;
    if (folderEditor.id) setFolders((current) => current.map((folder) => folder.id === folderEditor.id ? { ...folder, name } : folder));
    else setFolders((current) => [...current, { id: crypto.randomUUID(), name, collapsed: false, order: current.length ? Math.max(...current.map((folder) => folder.order)) + 1 : 0 }]);
    setFolderEditor(null);
  }

  return (
    <div className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`} onKeyDown={(event) => {
      if (event.key === "Escape" && compactSidebarOpen && !event.defaultPrevented) toggleSidebar(true);
    }}>
      {compactSidebarOpen && <div className="sidebar-scrim" aria-hidden="true" onPointerDown={() => toggleSidebar(true)} />}
      {theme === "prism" && <Prism activity={prismState} />}
      <Sidebar collapsed={sidebarCollapsed}
        header={<div className="brand"><Logo /><span>{t("appName")}</span><button ref={sidebarHideButton} className="sidebar-toggle" onClick={() => toggleSidebar(true)} aria-label={t("hideSidebar")} aria-controls="app-sidebar" aria-expanded="true" title={t("hideSidebar")}><PanelIcon /></button></div>}
        newChat={<>
          <NavButton icon="chat" label={t("navChat")} active={false} onClick={() => beginNewChat()} />
          <NavButton icon="models" label={t("navModels")} active={view === "models"} onClick={() => navigateSettings("models")} />
          <NavButton icon="integrations" label={t("integrations")} active={view === "integrations"} onClick={() => navigateSettings("integrations")} />
        </>}
        history={<div className="chat-history">
          <small>{t("recentChats")}</small>
          <div className="history-tools">
            <input type="search" name="chat-search" autoComplete="off" aria-label={t("searchChats")} placeholder={t("searchChats")} value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} />
            <button onClick={() => setFolderEditor({ name: "" })}>{t("newFolder")}</button>
            {folderEditor && <form onSubmit={(event) => { event.preventDefault(); saveFolder(); }}>
              <input autoFocus aria-label={t("folderName")} value={folderEditor.name} maxLength={80} onChange={(event) => setFolderEditor({ ...folderEditor, name: event.target.value })} />
              <button disabled={!folderEditor.name.trim()}>{t("save")}</button><button type="button" onClick={() => setFolderEditor(null)}>{t("cancel")}</button>
            </form>}
          </div>
          <div className="history-list">
            {folders.map((folder) => {
              const matches = chats.filter((chat) => chat.folderId === folder.id && chat.title.toLocaleLowerCase().includes(historySearch.trim().toLocaleLowerCase())).sort((a, b) => b.updatedAt - a.updatedAt);
              if (historySearch.trim() && !matches.length) return null;
              return <section className="history-folder" key={folder.id}>
                <button aria-expanded={Boolean(historySearch.trim()) || !folder.collapsed} onClick={() => setFolders((current) => current.map((item) => item.id === folder.id ? { ...item, collapsed: !item.collapsed } : item))}>{folder.collapsed && !historySearch.trim() ? "▸" : "▾"} {folder.name}</button>
                <div className="folder-actions">
                  <button onClick={() => beginNewChat(folder.id)}>{t("navChat")}</button>
                  <button onClick={() => setFolderEditor({ id: folder.id, name: folder.name })}>{t("renameChat")}</button>
                  <button onClick={() => setPendingConfirmation({ title: t("deleteFolder"), description: folder.name, onConfirm: () => {
                    setFolders((current) => current.filter((item) => item.id !== folder.id));
                    setChats((current) => current.map((chat) => chat.folderId === folder.id ? { ...chat, folderId: null } : chat));
                  } })}>{t("deleteFolder")}</button>
                </div>
                {(!folder.collapsed || historySearch.trim()) && matches.map(renderChatRow)}
              </section>;
            })}
            {chats.filter((chat) => !folders.some((folder) => folder.id === chat.folderId) && chat.title.toLocaleLowerCase().includes(historySearch.trim().toLocaleLowerCase())).sort((a, b) => b.updatedAt - a.updatedAt).map(renderChatRow)}
          </div>
        </div>}
        footer={<>
          <div className={`save-state ${saveState}`} role="status" aria-live="polite">{saveState === "saving" ? t("savingChats") : saveState === "error" ? <><span>{t("saveFailed")}</span><button onClick={() => { setSaveState("saving"); if (historyLoadFailed) void initializeChats(); else void saveQueue.current({ chats, folders, activeChatId }).then(() => setSaveState("saved")).catch(() => setSaveState("error")); }}>{historyLoadFailed ? t("retryLoad") : t("retrySave")}</button></> : t("savedChats")}</div>
          <SettingsMenu theme={theme} onTheme={setTheme} locale={locale} onLocale={setLocale} onNavigate={navigateSettings} />
        </>}
      />
      <main className={`main-pane ${isDraggingFiles ? "drop-active" : ""}`} inert={compactSidebarOpen}>
        {sidebarCollapsed && <div className="collapsed-controls"><button ref={sidebarShowButton} className="sidebar-toggle" onClick={() => toggleSidebar(false)} aria-label={t("showSidebar")} aria-controls="app-sidebar" aria-expanded="false" title={t("showSidebar")}><PanelIcon /></button><SettingsMenu compact theme={theme} onTheme={setTheme} locale={locale} onLocale={setLocale} onNavigate={navigateSettings} /></div>}
        {isDraggingFiles && <div className="drop-overlay" role="status" aria-live="polite"><FileIcon /><strong>{t("dropFiles")}</strong><span>{t("dropFilesHint")}</span></div>}
        {view === "chat" && <div className={`chat-view ${onboarding ? "onboarding" : ""}`}>
          {!onboarding && <header className="pane-bar">
            <details className="model-menu" ref={modelMenu} onToggle={(event) => { if (event.currentTarget.open && isTauri) void refreshCatalog().catch((error) => setInstallError(String(error))); }}><summary className="model-picker">{theme === "prism" && <GlassRim />}<i className={status.phase} /><span><small>{t("localModel")}</small>{status.phase === "ready" || status.phase === "starting" || status.phase === "stopping" ? status.modelName ? catalog?.models.find((model) => model.filename === status.modelName)?.name ?? status.modelName : t("notSelected") : selectedManagedModel?.name ?? (modelPath ? fileName(modelPath) : t("notSelected"))}</span><ChevronIcon /></summary>
              <div className="model-menu-popover">
                <strong>{t("installedModels")}</strong>
                {[...(catalog?.models.filter((model) => model.installed && model.installedPath) ?? []), ...externalProfiles.map(externalChatModel)].map((model: CatalogModel) => <div className="model-menu-item" key={model.id}><button className="model-menu-option" disabled={Boolean(removingModelId || activeDownload || activeRequest) || status.phase === "starting" || status.phase === "stopping"} onClick={() => void selectModelFromChat(model)}><span><b>{model.name}</b><small>{model.baseModelName} · {formatFileSize(model.sizeBytes, locale)} · {model.contextSize / 1024}K</small></span><em>{status.phase === "ready" && status.modelName === model.filename ? t("running") : t("start")}</em></button><ModelLineage model={model} locale={locale} showBase={false} /></div>)}
                {!catalog?.models.some((model) => model.installed && model.installedPath) && !externalProfiles.length && <p>{t("noInstalledModels")}</p>}
                {status.detail && status.phase === "error" && <p className="model-menu-error">{runtimeDetail(status.detail)}</p>}
                <div className="model-menu-actions">{status.phase === "ready" && <button onClick={() => { modelMenu.current?.removeAttribute("open"); void stopServer(); }} disabled={Boolean(activeRequest)}>{t("stopModel")}</button>}<button onClick={() => { modelMenu.current?.removeAttribute("open"); setView("models"); }}>{t("manageModels")}</button></div>
              </div>
            </details>
            <div className="pane-title" title={activeChat?.title}>{activeChat?.title ?? t("untitledChat")}</div>
            <div className="pane-actions">
              {chatMetrics && <details className="chat-statistics"><summary>{formatCount(chatMetrics.totalTokens, locale)} {t("tokensShort")} · {formatSpeed(chatMetrics.tokensPerSecond, locale)} {t("tokensPerSecond")}</summary><div><InfoRow label={t("responses")} value={formatCount(chatMetrics.responses, locale)} /><InfoRow label={t("promptTokens")} value={formatCount(chatMetrics.promptTokens, locale)} /><InfoRow label={t("outputTokens")} value={formatCount(chatMetrics.completionTokens, locale)} /><InfoRow label={t("totalTokens")} value={formatCount(chatMetrics.totalTokens, locale)} /><InfoRow label={t("averageSpeed")} value={`${formatSpeed(chatMetrics.tokensPerSecond, locale)} ${t("tokensPerSecond")}`} /><InfoRow label={t("totalTime")} value={formatDuration(chatMetrics.elapsedMs, locale)} /></div></details>}
              <details className="status-menu"><summary className={`status ${status.phase}`}><i /><span>{phaseLabel}</span><ChevronIcon /></summary><div className="status-popover"><InfoRow label={t("currentModel")} value={status.modelName ?? (modelPath ? fileName(modelPath) : t("notSelected"))} /><InfoRow label={t("backend")} value={status.backend?.includes("llama.cpp · Metal") ? t("metalBackend") : (status.backend ?? t("metalBackend"))} /><InfoRow label={t("processMemory")} value={status.memoryBytes ? formatBytes(status.memoryBytes, locale) : "—"} /><InfoRow label={t("context")} value={status.contextSize ? `${Math.round(status.contextSize / 1024)}K` : "—"} /><InfoRow label="Endpoint" value={`127.0.0.1:${status.port}`} />{status.phase === "ready" && <button className="stop-inline" onClick={stopServer} disabled={Boolean(activeRequest)}>{t("stopModel")}</button>}</div></details>
            </div>
          </header>}
          {status.detail?.startsWith("PORT_IN_USE:") && <PortConflict key={status.port} port={status.port} locale={locale} onApply={(next) => { setPort(next); setStatus({ phase: "stopped", port: next }); }} />}
          {modelPath && <details className="chat-context-settings"><summary>{t("context")} · {contextSize % 1024 ? formatCount(contextSize, locale) : contextSize / 1024 + "K"}</summary><ContextSettings key={`${selectedContextKey}-chat-${contextSize}-${automaticContext}`} locale={locale} selected={contextSize} autoSize={selectedDefault} automatic={automaticContext} limit={contextLimit} active={status.phase === "ready" ? status.contextSize : null} disabled={Boolean(activeRequest || ragBusy || externalBusy || activeDownload || removingModelId) || status.phase === "starting" || status.phase === "stopping"} onApply={applyContext} onRestore={status.phase === "error" && lastWorkingContexts.current[selectedContextKey] ? restoreContext : undefined} /></details>}
          <ItmoPanel locale={locale} available={isTauri} />
          <div className={`conversation ${messages.length === 0 ? "is-empty" : ""}`}>
            {messages.length === 0 ? <div className="welcome">{onboarding && <Logo />}<h1>{emptyChatTitle}</h1>
              {status.phase === "ready" ? <>
                <p>{t("welcomeHint")}</p>
                <button className="document-entry" onClick={chooseRagDocuments} disabled={!historyLoaded || Boolean(activeRequest) || ragBusy || (activeChat?.ragDocumentIds?.length ?? 0) >= 12}>
                  <KnowledgeIcon /><span>{t("addRagDocuments")}<small>PDF, DOCX, Markdown, TXT, CSV, JSON</small></span><span className="document-entry-action">{t("addRagFiles")}</span>
                </button>
              </> : canStart ? <button className="primary" onClick={() => void startServer()}>{t("start")}</button> : !modelConfigured && <>
                <p>{t("installHint")}</p>
                <div className="welcome-model">
                  {quickStartModel && <div><svg viewBox="0 0 20 20" aria-hidden="true"><ModelGlyph /></svg>
                    <strong>{quickStartModel.name}</strong><small>{formatFileSize(quickStartModel.sizeBytes, locale)} · {quickStartModel.contextSize / 1024}K</small>
                  </div>}
                  {isTauri && quickStartModel && !quickStartModel.installed && <button className="primary" disabled={modelActionsLocked} onClick={() => {
                    setView("models");
                    void installManagedModel(quickStartModel);
                  }}>{downloadProgress[quickStartModel.id]?.phase === "paused" ? t("resume") : t("install")}</button>}
                  <button className={isTauri ? "quiet" : "primary"} onClick={() => setView("models")}>{t("openModels")}</button>
                </div>
              </>}</div> : messages.map((message) => {
              const sources = ephemeralSources[message.id] ?? message.sources;
              return <article className={`message ${message.role}`} key={message.id}>
                <div className="avatar">{message.role === "user" ? "GZ" : <Logo small />}</div>
                <div className="message-body">
                  <div className="message-role">{message.role === "user" ? t("you") : t("assistant")}</div>
                  {message.attachments?.length ? <div className="message-attachments">{message.attachments.map((attachment) => attachment.kind === "image" ? <img key={attachment.id} src={attachment.content} alt={attachment.name} /> : <span key={attachment.id}>{attachment.name}</span>)}</div> : null}
                  {message.toolCard && <ToolCardView card={message.toolCard} locale={locale}
                    onCancel={() => cancelTool(activeChatId!, message.id)}
                    onPage={message.toolCard.kind === "notion" ? (pageId) => invoke<string>("notion_page", { pageId }) : undefined}
                    onRefresh={toolRuns.current.has(message.id) ? () => { const run = toolRuns.current.get(message.id); if (run) void runTool(run); } : undefined}
                    onAsk={() => { setDraft((locale === "ru" ? "Вопрос по данным карточки: " : "Question about these card data: ") + cardExcerpt(message.toolCard!)); }} />}
                  {message.role === "assistant" ? message.content ? activeRequest === message.id ? <div className="stream-text">{message.content}</div> : <MarkdownMessage>{message.content}</MarkdownMessage> : activeRequest === message.id ? <GeneratingIndicator label={t("generating")} /> : null : <div className="plain-message">{message.content}</div>}
                  {message.error && <div className="message-error" role="alert"><span>{message.error}</span>{messages.at(-1)?.id === message.id && status.phase === "ready" && <button onClick={() => void retryMessage(message.id)}>{t("retryAnswer")}</button>}</div>}
                  {sources?.length ? <div className="sources"><small>{t("sources")}</small>{sources.map((source, index) => <ExternalLink href={source.url} key={`${message.id}-${index}-${source.url}`}>{index + 1}. {source.title}{source.age ? ` · ${source.age}` : ""}</ExternalLink>)}<em>{t("sourcesSessionOnly")}</em></div> : null}
                  {message.documentSources?.length ? <div className="document-sources"><small>{t("documentSources")}</small>{groupDocumentSources(message.documentSources).map((group) => <details className="document-source" key={group.documentId}><summary>[{group.labels.join(", ")}] {group.documentName} · {group.fullDocument ? t("ragWhole") : t("ragSelected")}</summary><div>{group.sources.map((source) => <p key={source.chunkId}>{!source.fullDocument && `${t("fragment")} ${source.ordinal}: `}{source.excerpt}</p>)}</div></details>)}</div> : null}
                  {message.role === "assistant" && message.metrics && <div className="message-metrics" title={`${t("promptTokens")}: ${formatCount(message.metrics.promptTokens, locale)} · ${t("totalTokens")}: ${formatCount(message.metrics.totalTokens, locale)}`}>{formatCount(message.metrics.completionTokens, locale)} {t("outputTokensUnit")} · {formatSpeed(message.metrics.tokensPerSecond, locale)} {t("tokensPerSecond")} · {formatDuration(message.metrics.elapsedMs, locale)}</div>}
                </div>
              </article>;
            })}
          </div>
          {!onboarding && <div className="composer-wrap">
            {ragDocuments.length ? <details className="rag-documents"><summary>{t("ragReady").replace("{count}", String(ragDocuments.length))}</summary><div>{ragDocuments.map((document) => <div className="rag-document-row" key={document.id}><strong>{document.name}</strong><button disabled={Boolean(activeRequest)} onClick={() => detachRagDocument(document.id)} aria-label={`${t("detachRagDocument")}: ${document.name}`}>{t("detachRagDocument")}</button><button className="danger" disabled={Boolean(activeRequest) || ragBusy} onClick={() => setPendingConfirmation({ title: t("deleteLocalDocument"), description: t("confirmDeleteDocument"), onConfirm: () => void deleteRagDocument(document.id) })} aria-label={`${t("deleteLocalDocument")}: ${document.name}`}>{t("deleteLocalDocument")}</button></div>)}</div></details> : null}
            {pendingFileChoicePaths.length ? <div className="file-choice" role="status"><span>{t("dropScopeQuestion")}</span><button disabled={status.phase !== "ready" || ragBusy} onClick={() => { void addAttachmentsFromPaths(pendingFileChoicePaths); setPendingFileChoice(null); }}>{t("toMessage")}</button><button disabled={ragBusy} onClick={() => { void importRagDocuments(pendingFileChoicePaths); setPendingFileChoice(null); }}>{t("toChat")}</button><button onClick={() => setPendingFileChoice(null)}>{t("cancel")}</button></div> : null}
            {pendingAttachments.length ? <div className="pending-attachments">{pendingAttachments.map((attachment) => <span key={attachment.id}>{attachment.kind === "image" ? <img src={attachment.content} alt="" /> : <FileIcon />}<span>{attachment.name}</span><button onClick={() => setPendingAttachments((current) => current.filter((item) => item.id !== attachment.id))} aria-label={t("removeAttachment")}>×</button></span>)}</div> : null}
            {promptBudget?.chatId === activeChatId && <div className="prompt-budget" role={promptBudget.budget.fits ? "status" : "alert"}>
              <span>{t("budgetUsed")} · {promptBudget.budget.estimated ? "≈ " : ""}{formatCount(promptBudget.budget.used, locale)} / {formatCount(promptBudget.budget.window, locale)} · {t("budgetReserve")}: {formatCount(promptBudget.budget.reserve, locale)}{promptBudget.budget.estimated && ` · ${t("budgetEstimated")}`}</span>
              {!promptBudget.budget.fits && <strong>{t("budgetOverflow")}</strong>}
              {promptBudget.budget.shortened && <span>{t("budgetShortened")}</span>}
              {promptBudget.budget.visionUncertain && <span>{t("budgetVision")}</span>}
            </div>}
            {(attachmentError || ragError || searchError) && <div className="composer-error" role="alert"><span>{searchError || attachmentError || ragError}</span>{searchError && <button onClick={() => setView("search")}>{t("searchSettingsTitle")}</button>}{(ragError || searchError) && (draft.trim() || pendingAttachments.length) && status.phase === "ready" && !activeRequest && <button onClick={() => void sendMessage()}>{t("retryRequest")}</button>}</div>}
            {clarification?.chatId === activeChatId && <div className="tool-card-actions" role="status">
              <span>{locale === "ru" ? "Выберите источник" : "Choose a source"}</span>
              {clarification.decision.candidates?.map((provider) => <button key={provider} onClick={() => dispatchProvider(provider, clarification.prompt, clarification.decision)}>{provider}</button>)}
              <button onClick={() => setClarification(null)}>{t("cancel")}</button>
            </div>}
            <div className="composer">
              <textarea value={draft} onChange={(event) => { setDraft(event.target.value); setPromptBudget(null); }} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }} name="message" aria-label={t("placeholder")} placeholder={t("placeholder")} disabled={!historyLoaded || Boolean(activeRequest)} rows={2} />
              <div className="composer-actions">
                {isTauri && <ToolLauncher locale={locale} onRun={(run) => void runTool(run)} onCalendar={(period) => void runCalendar(period)} onNotion={(query) => void runNotion(query)} onItmo={(action) => void runItmo(action)} onSettings={() => setView("integrations")} />}
                <button className="tool-button" onClick={chooseAttachments} disabled={!historyLoaded || status.phase !== "ready" || Boolean(activeRequest)} aria-label={t("attachFiles")} title={t("attachFiles")}><AttachmentIcon /></button>
                <button className="tool-button rag-button" onClick={chooseRagDocuments} disabled={!historyLoaded || Boolean(activeRequest) || ragBusy || (activeChat?.ragDocumentIds?.length ?? 0) >= 12} aria-label={t("addRagDocuments")} title={t("addRagDocuments")}><KnowledgeIcon /></button>
                <button className={`tool-button search-toggle ${webSearchEnabled ? "active" : ""}`} onClick={toggleWebSearch} disabled={Boolean(activeRequest)} aria-pressed={webSearchEnabled} aria-label={t("webSearch")} title={t("webSearch")}><GlobeIcon /><span>{t("webSearch")}</span></button>
                {activeRequest && !searching && !ragBusy ? <button className="send-button stop-answer" onClick={() => void stopGeneration()} aria-label={t("stopAnswer")} title={t("stopAnswer")}><StopIcon /></button> : <button className="send-button" onClick={() => void sendMessage()} disabled={!historyLoaded || (!draft.trim() && !pendingAttachments.length) || (status.phase !== "ready" && (!isTauri || localRoute(draft).route === "chat")) || Boolean(activeRequest) || searching || ragBusy} aria-label={t("send")} title={t("send")}><SendIcon /></button>}
              </div>
            </div>
            {ragBusy && ragBusyChatId === activeChatId && <div className="rag-disclosure" role="status">{t("ragIndexing")}</div>}
            {webSearchEnabled && <div className="search-disclosure" role="status"><button className="provider-link" disabled={Boolean(activeRequest)} onClick={() => setView("search")}>{t("settings")}</button> {searching ? t("searchingWeb").replace("{provider}", searchProviderName) : t("webSearchDisclosure").replace("{provider}", searchProviderName)}</div>}
          </div>}
        </div>}
        {view === "integrations" && <Integrations locale={locale} available={isTauri} />}
        {view === "models" && <div className="content-page models-page">
          <header className="page-heading"><div><h1>{t("modelsTitle")}</h1></div><div className={`status ${status.phase}`}><i /><span>{phaseLabel}</span></div></header>
          {status.detail?.startsWith("PORT_IN_USE:") && <PortConflict key={status.port} port={status.port} locale={locale} onApply={(next) => { setPort(next); setStatus({ phase: "stopped", port: next }); }} />}
          {modelPath && <details className="chat-context-settings"><summary>{t("context")} · {contextSize % 1024 ? formatCount(contextSize, locale) : contextSize / 1024 + "K"}</summary><ContextSettings key={`${selectedContextKey}-models-${contextSize}-${automaticContext}`} locale={locale} selected={contextSize} autoSize={selectedDefault} automatic={automaticContext} limit={contextLimit} active={status.phase === "ready" ? status.contextSize : null} disabled={Boolean(activeRequest || ragBusy || externalBusy || activeDownload || removingModelId) || status.phase === "starting" || status.phase === "stopping"} onApply={applyContext} onRestore={status.phase === "error" && lastWorkingContexts.current[selectedContextKey] ? restoreContext : undefined} /></details>}
          <div className="system-strip"><div><small>{t("system")}</small><strong>{systemInfo?.chip ?? "—"}</strong><span>{systemInfo?.architecture ?? "—"} · macOS {systemInfo?.macosVersion ?? "—"}</span></div><div><small>{t("memory")}</small><strong>{formatBytes(systemInfo?.memoryBytes ?? 0, locale)}</strong></div><div><small>{t("disk")}</small><strong>{formatBytes(systemInfo?.freeDiskBytes ?? 0, locale)}</strong></div></div>
          {customModelSelected ? <section className="quick-start"><div><h2>{t("advancedSetup")}</h2><strong>{fileName(modelPath)}</strong></div><div className="quick-start-actions">{status.phase === "ready" ? <><button className="primary" onClick={() => setView("chat")}>{t("openChat")}</button><button className="quiet" onClick={() => void stopServer()} disabled={Boolean(activeRequest)}>{t("stopModel")}</button></> : <button className="primary" disabled={!canStart} onClick={() => void startServer()}>{status.phase === "starting" ? t("starting") : t("start")}</button>}</div></section> : quickStartModel && <section className="quick-start"><div><h2>{t("firstRunTitle")}</h2><strong>{quickStartModel.name}</strong><ModelLineage model={quickStartModel} locale={locale} /></div><div className="quick-start-actions">{status.phase === "ready" ? <><button className="primary" onClick={() => setView("chat")}>{t("openChat")}</button><button className="quiet" onClick={() => void stopServer()} disabled={Boolean(activeRequest)}>{t("stopModel")}</button></> : !quickStartModel.installed ? <button className="primary" disabled={modelActionsLocked} onClick={() => void installManagedModel(quickStartModel)}>{downloadProgress[quickStartModel.id]?.phase === "paused" ? t("resume") : t("install")}</button> : modelPath !== quickStartModel.installedPath ? <button className="primary" disabled={modelActionsLocked} onClick={() => useManagedModel(quickStartModel)}>{t("useModel")}</button> : <button className="primary" disabled={!canStart} onClick={() => void startServer()}>{status.phase === "starting" ? t("starting") : t("start")}</button>}</div></section>}
          {!customModelSelected && quickStartModel && activeDownload === quickStartModel.id && <div className="quick-progress" role="status"><span>{t("downloading")} {downloadProgress[quickStartModel.id]?.totalBytes ? Math.round((downloadProgress[quickStartModel.id].downloadedBytes / downloadProgress[quickStartModel.id].totalBytes) * 100) : 0}%</span><progress max="100" value={downloadProgress[quickStartModel.id]?.totalBytes ? (downloadProgress[quickStartModel.id].downloadedBytes / downloadProgress[quickStartModel.id].totalBytes) * 100 : 0} /><button onClick={() => void pauseDownload(quickStartModel.id)}>{t("pause")}</button><button onClick={() => void cancelDownload(quickStartModel.id)}>{t("cancel")}</button></div>}
          <section className="catalog-section">
            <div className="section-heading"><div><h2>{t("catalogTitle")}</h2><p>{t("catalogDescription")}</p></div>{catalog && <span className={`runtime-pill ${catalog.runtimeInstalled ? "ready" : ""}`}>{catalog.runtimeInstalled ? t("runtimeIncluded") : t("runtimeMissing")}</span>}</div>
            {["ready", "starting", "stopping"].includes(status.phase) && <p>{t("removeModelHint")}</p>}
            {[true, false].map((installed) => {
              const models = catalog?.models.filter((model) => model.installed === installed) ?? [];
              if (!models.length) return null;
              return <section className="catalog-group" key={String(installed)}>
                <h3>{t(installed ? "installedModels" : "availableModels")}</h3>
                <div className={`model-grid ${installed ? "installed-grid" : ""}`}>{models.map((model) => {
                  const isActive = activeDownload === model.id || activeDownload === `${model.id}-vision`;
                  const progress = downloadProgress[activeDownload === `${model.id}-vision` ? `${model.id}-vision` : model.id];
                  const percent = progress?.totalBytes ? Math.min(100, Math.round(progress.downloadedBytes / progress.totalBytes * 100)) : 0;
                  const selected = Boolean(model.installedPath && model.installedPath === modelPath);
                  return <article className={`model-card ${recommendedModel?.id === model.id ? "recommended" : ""}`} key={model.id}>
                    <div className="model-card-title"><svg viewBox="0 0 20 20" aria-hidden="true"><ModelGlyph /></svg><div><strong>{model.name}</strong>{recommendedModel?.id === model.id && <span>{t("recommended")}</span>}</div><small>{formatFileSize(model.sizeBytes, locale)}</small></div>
                    <ModelLineage model={model} locale={locale} />
                    <div className="model-meta"><span>{t("memoryEstimate")}: {formatBytes(model.estimatedMemoryBytes, locale)}+</span><span>{t("context")}: {model.contextSize / 1024}K</span><span>{model.visionCapable ? t("textAndImages") : t("textOnly")}</span></div>
                    {isActive && progress && <div className="download-state"><div><span>{progress.phase === "verifying" ? t("verifying") : t("downloading")}</span><strong>{percent}%</strong></div><progress max="100" value={percent} /></div>}
                    <div className="model-actions">{isActive ? <><button className="quiet" onClick={() => activeDownload && pauseDownload(activeDownload)}>{t("pause")}</button><button className="quiet danger" onClick={() => activeDownload && cancelDownload(activeDownload)}>{t("cancel")}</button></> : model.installed ? <>{model.visionCapable && !model.projectorInstalled && <button className="quiet install" onClick={() => installManagedProjector(model)} disabled={modelActionsLocked}>{downloadProgress[`${model.id}-vision`]?.phase === "paused" ? t("resume") : t("installVision")}</button>}<button className="quiet" onClick={() => useManagedModel(model)} disabled={selected || modelActionsLocked}>{selected ? t("selected") : t("useModel")}</button><button className="quiet danger" onClick={() => setRemovalCandidate(model)} disabled={modelActionsLocked}>{removingModelId === model.id ? t("removingModel") : t("remove")}</button></> : <button className="quiet install" onClick={() => installManagedModel(model)} disabled={modelActionsLocked}>{progress?.phase === "paused" ? t("resume") : t("install")}</button>}</div>
                  </article>;
                })}</div>
              </section>;
            })}
            {installError && <p className="status-detail" role="alert">{installError}</p>}
          </section>
          <ExternalProfilesPanel locale={locale} profiles={externalProfiles} disabled={modelActionsLocked} selectedPath={modelPath} onProfiles={updateExternalProfiles} onSelect={selectExternalProfile} onRemove={removeExternalProfile} onVerify={verifyExternalProfile} />
          <details className="manual-setup"><summary>{t("advancedSetup")}</summary><section className="settings-form"><FileField label={t("runtime")} value={runtimePath} empty={t("notSelected")} choose={t("choose")} disabled={modelActionsLocked} onChoose={() => chooseFile("runtime")} /><FileField label={t("model")} value={modelPath} empty={t("notSelected")} choose={t("choose")} disabled={modelActionsLocked} onChoose={() => chooseFile("model")} /><FileField label={t("projector")} value={projectorPath} empty={t("notSelected")} choose={t("choose")} disabled={modelActionsLocked} onChoose={() => chooseFile("projector")} /><button className="quiet" onClick={() => setView("api")}>{t("localApi")}</button><div className="compatibility-note"><strong>{t("compatibleNote")}</strong><span>{t("manualNote")}</span></div></section></details>
          {status.detail && <p className="status-detail model-status">{runtimeDetail(status.detail)}</p>}{(status.phase === "ready" || status.phase === "stopping") && <div className="form-actions model-start"><button className="primary stop" onClick={stopServer} disabled={status.phase === "stopping"}>{t("stop")}</button></div>}
        </div>}
        {["appearance","api","search","diagnostics","about"].includes(view) && <nav className="settings-tabs">
          <button onClick={() => setView("chat")}>← {t("backToChat")}</button>
          {(["appearance","search","api","diagnostics","about"] as const).map(page =>
            <button key={page} aria-current={view === page ? "page" : undefined} onClick={() => setView(page)}>
              {t(({appearance:"appearance",search:"searchSettingsTitle",api:"localApi",diagnostics:"navDiagnostics",about:"navAbout"} as const)[page])}
            </button>)}
        </nav>}
        {view === "appearance" && <div className="content-page narrow preferences">
          <header className="page-heading"><div><h1>{t("appearance")}</h1><p>{t("appearanceHint")}</p></div></header>
          <h2>{t("theme")}</h2>
          <div className="theme-gallery">{(["prism","black","white","green"] as const).map(item =>
            <button key={item} className={item} aria-pressed={theme === item} onClick={() => setTheme(item)}>
              <span className="theme-preview"><Logo small /><i /><i /><i /></span>
              {t(({prism:"themePrism",black:"themeBlack",white:"themeWhite",green:"themeGreen"} as const)[item])}
            </button>)}</div>
          <div className="setting-row"><strong>{t("language")}</strong>
            <button className={locale === "ru" ? "primary" : "quiet"} aria-pressed={locale === "ru"} onClick={() => setLocale("ru")}>Русский</button>
            <button className={locale === "en" ? "primary" : "quiet"} aria-pressed={locale === "en"} onClick={() => setLocale("en")}>English</button>
          </div>
        </div>}
        {view === "search" && <div className="content-page narrow preferences">
          <h1>{t("searchSettingsTitle")}</h1>
          <div className="setting-row"><strong>{t("searchSource")}</strong>
            <select disabled={Boolean(activeRequest)} aria-label={t("searchSource")} value={wikipedia ? "wiki" : "web"}
              onChange={event => { setWikipedia(event.target.value === "wiki"); setSearchError(null); }}>
              <option value="web">{searchStatus.braveConfigured ? "Brave" : "Tavily Keyless"}</option>
              <option value="wiki">Wikipedia</option>
            </select>
          </div>
          <p>{t("wikiHint")}</p>
          <section className="search-settings">
            <div className="section-heading"><div><h2>Brave Search</h2></div><span className="endpoint-state">{searchStatus.braveConfigured ? t("available") : t("notSelected")}</span></div>
            <p className="search-keyless-note">{t("searchKeylessNotice")}</p>
            <div className="search-key-form"><input type="password" autoComplete="off" spellCheck={false} value={searchApiKey} onChange={(event) => setSearchApiKey(event.target.value)} placeholder={t("searchKeyPlaceholder")} aria-label={t("searchKeyPlaceholder")} /><button className="primary" onClick={saveSearchApiKey} disabled={!searchApiKey.trim() || searchSettingsBusy}>{searchSettingsBusy ? t("searchChecking") : t("searchSaveAndCheck")}</button>{searchStatus.braveConfigured && <button className="quiet danger" onClick={removeSearchApiKey} disabled={searchSettingsBusy}>{t("searchRemoveKey")}</button>}</div>
            {searchSettingsMessage && <p className="search-settings-message" role="status">{searchSettingsMessage}</p>}
            <ExternalLink href="https://api-dashboard.search.brave.com/app/keys">{t("searchOpenDashboard")} <ExternalIcon /></ExternalLink>
          </section>
        </div>}
        {view === "api" && <div className="content-page narrow preferences">
          <h1>{t("localApi")}</h1><p>{t("endpointReady")}</p>
          <section className="endpoint-card"><div><small>{t("openAiEndpoint")}</small><strong>http://127.0.0.1:{port}/v1</strong></div><div><span className={`endpoint-state ${status.phase === "ready" ? "ready" : ""}`}>{status.phase === "ready" ? t("available") : t("offline")}</span><button className="quiet" onClick={copyEndpoint}>{endpointCopied ? t("endpointCopied") : t("copyEndpoint")}</button></div></section>
          <PortConflict key={port} port={port} locale={locale} settings disabled={modelActionsLocked}
            onApply={next => { setPort(next); setStatus({ phase:"stopped", port:next }); }} />
          <button className="quiet" onClick={() => setView("models")}>{t("openModels")}</button>
        </div>}
        {view === "diagnostics" && <div className="content-page narrow">
          <header className="page-heading"><div><h1>{t("diagnostics")}</h1><p>{t("debugPrivacy")}</p></div><button className="primary" onClick={copyDiagnosticReport}>{reportCopied ? t("reportCopied") : t("copyReport")}</button></header>
          <div className="diagnostic-list"><InfoRow label={t("system")} value={`${systemInfo?.chip ?? "—"} · ${systemInfo?.architecture ?? "—"} · macOS ${systemInfo?.macosVersion ?? "—"}`} /><InfoRow label={t("memory")} value={formatBytes(systemInfo?.memoryBytes ?? 0, locale)} /><InfoRow label={t("disk")} value={formatBytes(systemInfo?.freeDiskBytes ?? 0, locale)} /><InfoRow label={t("localModel")} value={modelPath ? fileName(modelPath) : t("notSelected")} /><InfoRow label={t("webSearch")} value={searchProviderName} /><InfoRow label="Endpoint" value={`http://127.0.0.1:${port}/v1`} /></div>
          <details className="logs"><summary>{t("applicationEvents")}<button onClick={(event) => { event.preventDefault(); setDiagnosticEvents([]); if (isTauri) void invoke("clear_diagnostics"); }}>{t("clear")}</button></summary><pre>{diagnosticEvents.slice(-200).map((event) => `${new Date(event.timestampMs).toLocaleTimeString()} [${event.level}] [${event.layer}] ${event.event}${event.detail ? ` · ${event.detail}` : ""}`).join("\n") || "—"}</pre></details>
          <details className="logs"><summary>{t("logs")}<button onClick={(event) => { event.preventDefault(); setLogs([]); }}>{t("clear")}</button></summary><pre>{logs.join("\n") || "—"}</pre></details>
        </div>}
        {view === "about" && <div className="content-page narrow about-page"><Logo /><h1>{t("aboutTitle")}</h1><p>{t("aboutText")}</p><p><ExternalLink href="https://zakharov.asia/ru/">{t("developedBy")} <ExternalIcon /></ExternalLink></p><div className="about-links"><ExternalLink href="https://github.com/globa-me/gz-bonsai-27b">{t("upstreamSource")} <ExternalIcon /></ExternalLink><ExternalLink href="https://github.com/Kostyamops/gz-bonsai-27b">{t("forkSource")} <ExternalIcon /></ExternalLink></div></div>}
      </main>
      {removalCandidate && <ConfirmationDialog title={`${t("remove")} ${removalCandidate.name}`} description={t("confirmRemoveModel").replace("{model}", removalCandidate.name)} locale={locale} busy={modelActionsLocked} onClose={() => setRemovalCandidate(null)} onConfirm={() => {
        const model = removalCandidate;
        setRemovalCandidate(null);
        void removeManagedModel(model);
      }} />}
      {pendingConfirmation && <ConfirmationDialog title={pendingConfirmation.title} description={pendingConfirmation.description} locale={locale} busy={false} onClose={() => setPendingConfirmation(null)} onConfirm={() => {
        const action = pendingConfirmation.onConfirm;
        setPendingConfirmation(null);
        action();
      }} />}
    </div>
  );
}

function ConfirmationDialog({ title, description, locale, busy, onClose, onConfirm }: { title: string; description: string; locale: Locale; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog className="model-removal-dialog" ref={dialog} role="alertdialog" aria-labelledby="confirmation-title" aria-describedby="confirmation-description" onCancel={onClose}>
    <h2 id="confirmation-title">{title}</h2>
    <p id="confirmation-description">{description}</p>
    <div><button className="quiet" autoFocus onClick={onClose}>{translate(locale, "cancel")}</button><button className="quiet danger" disabled={busy} onClick={onConfirm}>{translate(locale, "remove")}</button></div>
  </dialog>;
}

function FileField({ label, value, empty, choose, onChoose, disabled }: { label: string; value: string; empty: string; choose: string; onChoose: () => void; disabled?: boolean }) {
  return <div className="file-field"><label>{label}</label><button onClick={onChoose} disabled={disabled}><span className={value ? "" : "placeholder"}>{value ? fileName(value) : empty}</span><strong>{choose}</strong></button></div>;
}

function GeneratingIndicator({ label }: { label: string }) {
  return <div className="generating-indicator" role="status" aria-live="polite"><span>{label}</span><span className="generating-dots" aria-hidden="true"><i /><i /><i /></span></div>;
}

function Logo({ small = false }: { small?: boolean }) { return <span className={`logo ${small ? "small" : ""}`} aria-hidden="true" />; }
function SendIcon() { return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 15V5m0 0L6 9m4-4 4 4" /></svg>; }
function StopIcon() { return <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="5.5" y="5.5" width="9" height="9" rx="1.5" /></svg>; }
function PanelIcon() { return <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="3" width="15" height="14" rx="2" /><path d="M7.5 3v14" /></svg>; }
function AttachmentIcon() { return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m8 13 5.2-5.2a1.8 1.8 0 0 0-2.5-2.5L5 11a3.1 3.1 0 0 0 4.4 4.4l6.3-6.3a4.25 4.25 0 0 0-6-6L3.8 9" /></svg>; }
function GlobeIcon() { return <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6" /><path d="M4 10h12M10 4c2 2 2 10 0 12M10 4c-2 2-2 10 0 12" /></svg>; }
function FileIcon() { return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3h5l3 3v11H6zM11 3v4h4" /></svg>; }
function KnowledgeIcon() { return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 5.5c2.3-.9 4.3-.5 6 1.1v9c-1.7-1.6-3.7-2-6-1.1zM16 5.5c-2.3-.9-4.3-.5-6 1.1v9c1.7-1.6 3.7-2 6-1.1z" /></svg>; }
function ChevronIcon() { return <svg className="chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m5 6.5 3 3 3-3" /></svg>; }
function ExternalIcon() { return <svg className="external" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4h6v6M12 4 4 12" /></svg>; }
function ModelGlyph() {
  return <path d="m10 2 7 4v8l-7 4-7-4V6zM3 6l7 4 7-4m-7 4v8M6.5 4l7 4" />;
}
function NavButton({ icon, label, active, onClick }: { icon: string; label: string; active: boolean; onClick: () => void }) { return <button className={active ? "active" : ""} aria-current={active ? "page" : undefined} onClick={onClick}><svg viewBox="0 0 20 20" aria-hidden="true">{icon === "chat" && <path d="M10 4v12M4 10h12" />}{icon === "models" && <ModelGlyph />}{icon === "integrations" && <path d="m3 17 4-4m6-6 4-4M5 10l5 5m0-10 5 5M6 11l-1 1 3 3 1-1m2-8 1-1 3 3-1 1M9 10l3-3m-2 4 3-3" />}{icon === "info" && <><circle cx="10" cy="10" r="6" /><path d="M10 9v4m0-6v.1" /></>}</svg><span>{label}</span></button>; }
function InfoRow({ label, value }: { label: string; value: string }) { return <div><span>{label}</span><strong>{value}</strong></div>; }
function ExternalLink({ href, children, ariaLabel }: { href: string; children: ReactNode; ariaLabel?: string }) {
  return <a href={href} aria-label={ariaLabel} onClick={(event) => { if (isTauri) { event.preventDefault(); void openUrl(href); } }} target="_blank" rel="noreferrer">{children}</a>;
}

function ModelLineage({ model, locale, showBase = true }: { model: CatalogModel; locale: Locale; showBase?: boolean }) {
  return <div className="model-lineage">
    {showBase && <span>{translate(locale, "basedOn")}: {model.baseModelName}</span>}
    <ExternalLink href={model.bonsaiUrl} ariaLabel={`${translate(locale, "viewOnHuggingFace")}: ${model.name}`}>Bonsai <ExternalIcon /></ExternalLink>
    <ExternalLink href={model.baseModelUrl} ariaLabel={`${translate(locale, "viewOnHuggingFace")}: ${model.baseModelName}`}>Qwen <ExternalIcon /></ExternalLink>
  </div>;
}

function PortConflict({ port, locale, onApply, settings, disabled }: { settings?: boolean; disabled?: boolean; port: number; locale: Locale; onApply: (port: number) => void }) {
  const [value, setValue] = useState(String(port));
  const [invalid, setInvalid] = useState(false);
  const t = (key: TranslationKey) => translate(locale, key);
  return <form className="port-conflict" role={settings ? undefined : "alert"} onSubmit={(event) => {
    event.preventDefault();
    const next = Number(value);
    if (!/^\d+$/.test(value) || !Number.isInteger(next) || next < 1024 || next > 65535 || next === port) {
      setInvalid(true);
      return;
    }
    onApply(next);
  }}>
    {!settings && <p>{t("portBusy")}</p>}
    <label>{t("port")} <input type="number" min={1024} max={65535} disabled={disabled} value={value} onChange={(event) => { setValue(event.target.value); setInvalid(false); }} /></label>
    <button className="quiet" type="submit" disabled={disabled}>{t("applyPort")}</button>
    {invalid && <span>{t("invalidPort")}</span>}
  </form>;
}
