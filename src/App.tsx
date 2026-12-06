import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  AlertCircle,
  Check,
  Copy,
  FileText,
  Globe,
  Loader2,
  Menu,
  Moon,
  Paperclip,
  RotateCcw,
  SendHorizontal,
  Square,
  Sun,
  X,
} from "lucide-react";
import { MessageContent } from "./components/MessageContent";
import { Sidebar } from "./components/Sidebar";
import {
  MODEL_OPTIONS,
  type AttachmentKind,
  type ChatMessage,
  type Conversation,
  type JesusModelId,
  type PendingAttachment,
} from "./types/chat";

interface StarterQuestion {
  subject: string;
  question: string;
}

const STARTER_QUESTIONS: StarterQuestion[] = [
  {
    subject: "Matemáticas",
    question: "Explícame paso a paso cómo resolver la ecuación 2x + 6 = 14.",
  },
  {
    subject: "Ciencias",
    question: "¿Cómo funciona la fotosíntesis explicado con palabras sencillas?",
  },
  {
    subject: "Programación",
    question: "¿Qué es una variable en programación y cómo se usa en Python?",
  },
  {
    subject: "Historia",
    question: "¿Por qué comenzó la Revolución Industrial y qué cambió en la vida diaria?",
  },
  {
    subject: "Tecnología",
    question: "¿Qué diferencia hay entre la memoria RAM y el disco de almacenamiento?",
  },
];

const DOCUMENT_QUICK_ACTIONS = [
  {
    label: "Resumir",
    prompt: "Resume este archivo con palabras sencillas y destaca las ideas principales.",
  },
  {
    label: "Explicar fácil",
    prompt: "Explica el contenido de este archivo paso a paso y con palabras sencillas.",
  },
  {
    label: "Extraer datos",
    prompt: "Extrae la información, datos y puntos clave más importantes de este archivo.",
  },
];

const STORAGE_CONVERSATIONS_KEY = "jesus_gpt_conversations_v1";
const STORAGE_THEME_KEY = "jesus_gpt_theme_v1";
const MAX_ATTACHMENTS = 3;
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "csv",
  "json",
  "js",
  "jsx",
  "ts",
  "tsx",
  "py",
  "html",
  "css",
  "java",
  "c",
  "cpp",
  "sql",
  "xml",
  "yaml",
  "yml",
  "log",
]);

function createId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const IMAGE_EXTENSIONS: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : "";
}

function getAttachmentTypeLabel(kind: AttachmentKind, name: string): string {
  if (kind === "image") return "Imagen";
  if (kind === "pdf") return "PDF";
  if (kind === "docx") return "DOCX";
  const ext = getFileExtension(name);
  return ext ? ext.toUpperCase() : "Texto";
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function deriveConversationTitle(
  question: string,
  attachments: PendingAttachment[]
): string {
  const clean = question.trim().replace(/\s+/g, " ");
  if (clean.length > 0) {
    return clean.length > 48 ? `${clean.slice(0, 48)}…` : clean;
  }
  if (attachments.length > 0) {
    return `Archivo: ${attachments[0].name}`;
  }
  return "Nueva conversación";
}

function loadInitialTheme(): "light" | "dark" {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
    if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
  } catch {
    // Fallback to light
  }
  return "light";
}

function loadSavedConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is Conversation =>
        typeof c === "object" &&
        c !== null &&
        typeof c.id === "string" &&
        typeof c.title === "string" &&
        Array.isArray(c.messages)
    );
  } catch {
    return [];
  }
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIndex = result.indexOf(",");
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [theme, setTheme] = useState<"light" | "dark">(loadInitialTheme);
  const [conversations, setConversations] = useState<Conversation[]>(
    loadSavedConversations
  );
  const [activeConversationId, setActiveConversationId] = useState<string | null>(() => {
    const initial = loadSavedConversations();
    return initial.length > 0 ? initial[0].id : null;
  });

  const [input, setInput] = useState("");
  const [selectedModel, setSelectedModel] = useState<JesusModelId>("jesus-flash");
  const [showSearchNotice, setShowSearchNotice] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [attachmentNotice, setAttachmentNotice] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [lastFailedRetry, setLastFailedRetry] = useState<{
    question: string;
    attachments: PendingAttachment[];
    conversationId: string;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const messages = activeConversation?.messages ?? [];

  const activeModelOption =
    MODEL_OPTIONS.find((m) => m.id === selectedModel) ?? MODEL_OPTIONS[1];

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONVERSATIONS_KEY, JSON.stringify(conversations));
    } catch {
      // Ignore storage quota errors
    }
  }, [conversations]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isLoading]);

  const adjustTextareaHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  useEffect(() => {
    adjustTextareaHeight();
  }, [input]);

  const updateConversationMessages = (
    conversationId: string,
    updater: (prevMessages: ChatMessage[]) => ChatMessage[]
  ) => {
    setConversations((prev) =>
      prev.map((conv) =>
        conv.id === conversationId
          ? {
              ...conv,
              updatedAt: Date.now(),
              messages: updater(conv.messages),
            }
          : conv
      )
    );
  };

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (files.length === 0) return;

    setAttachmentNotice(null);
    const availableSlots = MAX_ATTACHMENTS - pendingAttachments.length;
    if (availableSlots <= 0) {
      setAttachmentNotice(`Puedes adjuntar hasta ${MAX_ATTACHMENTS} archivos por mensaje.`);
      return;
    }

    const selected = files.slice(0, availableSlots);
    const nextAttachments: PendingAttachment[] = [];

    for (const file of selected) {
      if (file.size > MAX_FILE_BYTES) {
        setAttachmentNotice(
          `El archivo "${file.name}" supera el límite de 4 MB.`
        );
        continue;
      }

      const ext = getFileExtension(file.name);
      let kind: AttachmentKind | null = null;
      let mimeType = file.type;

      if (file.type.startsWith("image/") || ext in IMAGE_EXTENSIONS) {
        kind = "image";
        mimeType = file.type || IMAGE_EXTENSIONS[ext] || "image/png";
      } else if (file.type === "application/pdf" || ext === "pdf") {
        kind = "pdf";
        mimeType = "application/pdf";
      } else if (file.type === DOCX_MIME || ext === "docx") {
        kind = "docx";
        mimeType = DOCX_MIME;
      } else if (file.type.startsWith("text/") || TEXT_EXTENSIONS.has(ext)) {
        kind = "text";
        mimeType = file.type || "text/plain";
      }

      if (!kind) {
        setAttachmentNotice(
          `El formato de "${file.name}" no es compatible. Puedes adjuntar PDF, DOCX, imágenes o archivos de texto y código.`
        );
        continue;
      }

      try {
        if (kind === "text") {
          const textData = await file.text();
          nextAttachments.push({
            id: createId(),
            name: file.name,
            mimeType,
            size: file.size,
            kind,
            data: textData,
          });
        } else {
          const base64Data = await readFileAsBase64(file);
          const previewUrl =
            kind === "image" ? `data:${mimeType};base64,${base64Data}` : undefined;
          nextAttachments.push({
            id: createId(),
            name: file.name,
            mimeType,
            size: file.size,
            kind,
            data: base64Data,
            previewUrl,
          });
        }
      } catch {
        setAttachmentNotice(`No se pudo leer el archivo "${file.name}".`);
      }
    }

    if (nextAttachments.length > 0) {
      setPendingAttachments((prev) => [...prev, ...nextAttachments]);
    }
  };

  const removePendingAttachment = (id: string) => {
    setPendingAttachments((prev) => prev.filter((a) => a.id !== id));
    setAttachmentNotice(null);
  };

  const sendQuestion = async (
    rawQuestion: string,
    options?: {
      retryAttachments?: PendingAttachment[];
      retryConversationId?: string;
      retryBaseMessages?: ChatMessage[];
    }
  ) => {
    const attachmentsToSend = options?.retryAttachments ?? pendingAttachments;
    const trimmed = rawQuestion.trim();
    if ((!trimmed && attachmentsToSend.length === 0) || isLoading) return;

    const effectiveText =
      trimmed || "Por favor revisa los archivos adjuntos y explícamelo paso a paso.";
    const modelAtSend = activeModelOption;

    setLastFailedRetry(null);
    setAttachmentNotice(null);

    const userMessage: ChatMessage = {
      id: createId(),
      role: "user",
      content: effectiveText,
      attachments:
        attachmentsToSend.length > 0
          ? attachmentsToSend.map((a) => ({
              name: a.name,
              mimeType: a.mimeType,
              size: a.size,
              kind: a.kind,
            }))
          : undefined,
    };
    const assistantId = createId();

    let targetConversationId = options?.retryConversationId ?? activeConversationId;
    let historyBeforeNewTurn: ChatMessage[] = [];

    if (!targetConversationId || !conversations.some((c) => c.id === targetConversationId)) {
      targetConversationId = createId();
      const now = Date.now();
      const newConv: Conversation = {
        id: targetConversationId,
        title: deriveConversationTitle(trimmed, attachmentsToSend),
        createdAt: now,
        updatedAt: now,
        messages: [
          userMessage,
          {
            id: assistantId,
            role: "assistant",
            content: "",
            modelName: modelAtSend.name,
          },
        ],
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveConversationId(targetConversationId);
    } else {
      const existing = conversations.find((c) => c.id === targetConversationId);
      historyBeforeNewTurn = options?.retryBaseMessages ?? existing?.messages ?? [];
      const nextMessages: ChatMessage[] = [
        ...historyBeforeNewTurn,
        userMessage,
        {
          id: assistantId,
          role: "assistant",
          content: "",
          modelName: modelAtSend.name,
        },
      ];
      setConversations((prev) => {
        const updated = prev.map((conv) =>
          conv.id === targetConversationId
            ? {
                ...conv,
                title:
                  conv.messages.length === 0
                    ? deriveConversationTitle(trimmed, attachmentsToSend)
                    : conv.title,
                updatedAt: Date.now(),
                messages: nextMessages,
              }
            : conv
        );
        return [...updated].sort((a, b) => b.updatedAt - a.updatedAt);
      });
    }

    if (!options?.retryBaseMessages) {
      setInput("");
      setPendingAttachments([]);
    }
    setIsLoading(true);
    setStreamingMessageId(assistantId);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const apiHistory = historyBeforeNewTurn
      .filter((m) => !m.isError)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    const apiCurrentUserTurn = {
      role: "user" as const,
      content: effectiveText,
      attachments:
        attachmentsToSend.length > 0
          ? attachmentsToSend.map((a) => ({
              name: a.name,
              mimeType: a.mimeType,
              kind: a.kind,
              data: a.data,
            }))
          : undefined,
    };

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: modelAtSend.id,
          messages: [...apiHistory, apiCurrentUserTurn],
        }),
      });

      const contentType = response.headers.get("content-type") || "";
      if (!response.ok && !contentType.includes("text/event-stream")) {
        const errorBody = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          errorBody?.error || "No se pudo conectar con Jesús GPT. Intenta nuevamente."
        );
      }

      if (!response.body) {
        throw new Error("No se recibió respuesta del servidor.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const event of events) {
          const lines = event.split("\n");
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;

            const payload = JSON.parse(jsonStr) as {
              text?: string;
              done?: boolean;
              error?: string;
            };

            if (payload.error) {
              throw new Error(payload.error);
            }

            if (payload.text) {
              accumulated += payload.text;
              updateConversationMessages(targetConversationId, (prevMsgs) =>
                prevMsgs.map((m) =>
                  m.id === assistantId ? { ...m, content: accumulated } : m
                )
              );
            }
          }
        }
      }

      if (!accumulated.trim()) {
        throw new Error("No se recibió una respuesta válida. Por favor, intenta de nuevo.");
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        updateConversationMessages(targetConversationId, (prevMsgs) =>
          prevMsgs.map((m) =>
            m.id === assistantId && !m.content.trim()
              ? { ...m, content: "Respuesta detenida." }
              : m
          )
        );
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : "Ocurrió un error inesperado al responder tu pregunta.";

      setLastFailedRetry({
        question: effectiveText,
        attachments: attachmentsToSend,
        conversationId: targetConversationId,
      });
      updateConversationMessages(targetConversationId, (prevMsgs) =>
        prevMsgs.map((m) =>
          m.id === assistantId ? { ...m, content: message, isError: true } : m
        )
      );
    } finally {
      setIsLoading(false);
      setStreamingMessageId(null);
      abortControllerRef.current = null;
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion(input);
    }
  };

  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    setStreamingMessageId(null);
  };

  const handleCopyResponse = async (messageId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMessageId(messageId);
      window.setTimeout(() => {
        setCopiedMessageId((current) => (current === messageId ? null : current));
      }, 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const handleNewConversation = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    setStreamingMessageId(null);
    setActiveConversationId(null);
    setLastFailedRetry(null);
    setInput("");
    setPendingAttachments([]);
    setAttachmentNotice(null);
    setIsMobileMenuOpen(false);
    textareaRef.current?.focus();
  };

  const handleSelectConversation = (id: string) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    setStreamingMessageId(null);
    setActiveConversationId(id);
    setLastFailedRetry(null);
    setAttachmentNotice(null);
    setIsMobileMenuOpen(false);
  };

  const handleRenameConversation = (id: string, newTitle: string) => {
    setConversations((prev) =>
      prev.map((conv) => (conv.id === id ? { ...conv, title: newTitle } : conv))
    );
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (activeConversationId === id) {
        setActiveConversationId(next.length > 0 ? next[0].id : null);
      }
      return next;
    });
  };

  const handleRetry = () => {
    if (!lastFailedRetry || isLoading) return;
    const conv = conversations.find((c) => c.id === lastFailedRetry.conversationId);
    const cleanHistory = (conv?.messages ?? []).slice(0, -2);
    void sendQuestion(lastFailedRetry.question, {
      retryAttachments: lastFailedRetry.attachments,
      retryConversationId: lastFailedRetry.conversationId,
      retryBaseMessages: cleanHistory,
    });
  };

  const canSubmit = (Boolean(input.trim()) || pendingAttachments.length > 0) && !isLoading;

  return (
    <div className="flex h-dvh overflow-hidden bg-[#F7F8FA] text-[#111827] dark:bg-slate-950 dark:text-slate-100">
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversationId}
        isOpenMobile={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        onNewConversation={handleNewConversation}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={handleDeleteConversation}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="shrink-0 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-3 px-4 sm:h-15 sm:px-6">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(true)}
                aria-label="Abrir historial de conversaciones"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>

              <h1 className="font-display text-xl font-bold tracking-tight text-slate-950 whitespace-nowrap dark:text-white sm:text-2xl">
                Jesús GPT
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleNewConversation}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Nueva conversación</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
                aria-label={
                  theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"
                }
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                {theme === "dark" ? (
                  <>
                    <Sun className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Modo claro</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Modo oscuro</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </header>

        <section
          aria-label="Selector de modelo"
          className="shrink-0 border-b border-slate-200 bg-white/90 dark:border-slate-800 dark:bg-slate-900/90"
        >
          <div className="mx-auto flex max-w-4xl flex-col gap-2 px-4 py-2.5 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Modelos de Jesús GPT"
                className="flex flex-1 flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800 sm:flex-initial"
              >
                {MODEL_OPTIONS.map((option) => {
                  const isSelected = option.id === selectedModel;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedModel(option.id)}
                      title={`${option.name}: ${option.description}`}
                      className={`flex-1 sm:flex-initial min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs font-semibold tracking-tight transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] whitespace-nowrap ${
                        isSelected
                          ? "bg-white text-slate-950 shadow-sm dark:bg-slate-950 dark:text-white"
                          : "text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
                      }`}
                    >
                      {option.name}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setShowSearchNotice((prev) => !prev)}
                aria-expanded={showSearchNotice}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Búsqueda web</span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  No disponible
                </span>
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {activeModelOption.name}
              </span>
              <span aria-hidden="true"> · </span>
              <span>{activeModelOption.description}</span>
            </p>

            {showSearchNotice && (
              <div
                role="status"
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <p>
                  La búsqueda en Google no está disponible por ahora. Los tres modelos (JESÚS FLASH LITE, JESÚS FLASH y JESÚS PRO) conversan normalmente sin búsqueda web.
                </p>
                <button
                  type="button"
                  onClick={() => setShowSearchNotice(false)}
                  className="shrink-0 font-semibold text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
                >
                  Cerrar
                </button>
              </div>
            )}
          </div>
        </section>

        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full max-w-4xl flex-col px-4 py-6 sm:px-6 sm:py-8">
            {messages.length === 0 ? (
              <section className="my-auto flex flex-col items-start gap-6 py-2">
                <div className="max-w-2xl space-y-3">
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-950 [text-wrap:balance] dark:text-white sm:text-3xl">
                    Aprende paso a paso, con explicaciones claras y sencillas.
                  </h2>
                  <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
                    Hola, soy Jesús GPT. Respondo tus dudas con paciencia, respeto y sin inventar información. Si algo no lo sé con certeza, te lo diré con honestidad.
                  </p>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 sm:text-sm">
                    Matemáticas · Ciencias · Tecnología · Historia · Programación
                  </p>
                </div>

                <div className="w-full space-y-2.5">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Ejemplos para comenzar
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {STARTER_QUESTIONS.map((item) => (
                      <button
                        key={item.question}
                        type="button"
                        onClick={() => void sendQuestion(item.question)}
                        className="flex min-h-[44px] flex-col items-start justify-start gap-1 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors duration-150 hover:border-[#1D4ED8]/40 hover:bg-blue-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500/50 dark:hover:bg-slate-800/80"
                      >
                        <span className="text-xs font-semibold text-[#1D4ED8] dark:text-blue-400">
                          {item.subject}
                        </span>
                        <span className="text-sm leading-snug text-slate-800 dark:text-slate-200">
                          {item.question}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            ) : (
              <div
                className="space-y-5 pb-4 sm:space-y-6"
                aria-live="polite"
                aria-label="Conversación con Jesús GPT"
              >
                {messages.map((msg) => {
                  if (msg.role === "user") {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-slate-900 px-4 py-3 text-[15px] leading-relaxed text-white dark:bg-blue-600 sm:max-w-[75%] sm:px-5 sm:text-base">
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="mb-2 flex flex-wrap gap-1.5 border-b border-white/15 pb-2 text-xs text-slate-200">
                              {msg.attachments.map((att, idx) => (
                                <span
                                  key={`${att.name}-${idx}`}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2 py-1"
                                >
                                  <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span className="max-w-[180px] truncate font-medium">
                                    {att.name}
                                  </span>
                                  <span className="text-[11px] text-slate-300">
                                    · {getAttachmentTypeLabel(att.kind, att.name)}
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}
                          <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                        </div>
                      </div>
                    );
                  }

                  const isStreamingThis = isLoading && msg.id === streamingMessageId;
                  const isCopied = copiedMessageId === msg.id;

                  return (
                    <div key={msg.id} className="flex justify-start">
                      <article
                        className={`w-full max-w-[96%] rounded-2xl rounded-bl-sm border px-4 py-4 sm:max-w-[85%] sm:px-6 sm:py-5 ${
                          msg.isError
                            ? "border-red-200 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/40"
                            : "border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900 dark:shadow-none"
                        }`}
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`font-semibold ${
                                msg.isError
                                  ? "text-red-700 dark:text-red-400"
                                  : "text-[#1D4ED8] dark:text-blue-400"
                              }`}
                            >
                              Jesús GPT
                            </span>
                            {msg.modelName && (
                              <>
                                <span
                                  className="text-slate-400 dark:text-slate-600"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                <span className="font-medium text-slate-500 dark:text-slate-400">
                                  {msg.modelName}
                                </span>
                              </>
                            )}
                            {isStreamingThis && (
                              <>
                                <span
                                  className="text-slate-400 dark:text-slate-600"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                <span className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] dark:text-blue-400">
                                  <Loader2
                                    className="h-3 w-3 animate-spin"
                                    aria-hidden="true"
                                  />
                                  <span>Respondiendo...</span>
                                </span>
                              </>
                            )}
                          </div>

                          {!msg.isError && msg.content && !isStreamingThis && (
                            <button
                              type="button"
                              onClick={() => void handleCopyResponse(msg.id, msg.content)}
                              aria-label="Copiar respuesta completa"
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                              {isCopied ? (
                                <>
                                  <Check
                                    className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                                    aria-hidden="true"
                                  />
                                  <span>Copiado</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Copiar</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>

                        {msg.isError ? (
                          <div className="space-y-3 text-sm text-red-800 dark:text-red-200 sm:text-[15px]">
                            <div className="flex items-start gap-2">
                              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                              <p>{msg.content}</p>
                            </div>
                            {lastFailedRetry && (
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={handleRetry}
                                  className="inline-flex min-h-[44px] items-center rounded-xl border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-red-800 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-slate-800"
                                >
                                  Reintentar pregunta
                                </button>
                              </div>
                            )}
                          </div>
                        ) : msg.content ? (
                          <MessageContent content={msg.content} />
                        ) : (
                          <p className="text-sm text-slate-500 dark:text-slate-400 sm:text-[15px]">
                            Pensando paso a paso...
                          </p>
                        )}
                      </article>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>
        </main>

        <footer className="shrink-0 border-t border-slate-200 bg-white pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-slate-800 dark:bg-slate-900">
          <form
            onSubmit={handleSubmit}
            className="mx-auto max-w-4xl px-4 pt-3 sm:px-6 sm:pt-3.5"
          >
            {attachmentNotice && (
              <div
                role="status"
                className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
              >
                <span>{attachmentNotice}</span>
                <button
                  type="button"
                  onClick={() => setAttachmentNotice(null)}
                  className="font-semibold hover:underline"
                >
                  Cerrar
                </button>
              </div>
            )}

            {pendingAttachments.length > 0 && (
              <div className="mb-2.5 space-y-2">
                <div className="flex flex-wrap gap-2">
                  {pendingAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          referrerPolicy="no-referrer"
                          className="h-7 w-7 rounded object-cover"
                        />
                      ) : (
                        <FileText
                          className="h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0 max-w-[190px]">
                        <p className="truncate font-medium">{att.name}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {getAttachmentTypeLabel(att.kind, att.name)} · {formatFileSize(att.size)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removePendingAttachment(att.id)}
                        aria-label={`Quitar archivo ${att.name}`}
                        className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>

                {!isLoading && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {DOCUMENT_QUICK_ACTIONS.map((action) => (
                      <button
                        key={action.label}
                        type="button"
                        onClick={() => void sendQuestion(action.prompt)}
                        className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-[#1D4ED8]/40 hover:bg-blue-50/50 hover:text-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500/50 dark:hover:text-blue-400"
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-end gap-2 sm:gap-3">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.txt,.md,.csv,.json,.js,.jsx,.ts,.tsx,.py,.html,.css,.java,.c,.cpp,.sql,.xml,.yaml,.yml,.log"
                onChange={handleFilesSelected}
                className="sr-only"
                aria-label="Seleccionar archivos para adjuntar"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading}
                aria-label="Adjuntar archivo"
                title="Adjuntar PDF, DOCX, imagen o archivo de texto/código"
                className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-[#F7F8FA] text-slate-700 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                <Paperclip className="h-5 w-5" aria-hidden="true" />
              </button>

              <div className="flex-1">
                <label htmlFor="question-input" className="sr-only">
                  Escribe tu pregunta para Jesús GPT
                </label>
                <textarea
                  id="question-input"
                  ref={textareaRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Escribe tu pregunta aquí..."
                  disabled={isLoading}
                  className="block min-h-[48px] max-h-[160px] w-full resize-none rounded-xl border border-slate-300 bg-[#F7F8FA] px-3.5 py-3 text-base leading-snug text-slate-900 placeholder:text-slate-500 focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-blue-500 dark:focus:bg-slate-900 sm:px-4"
                />
              </div>

              {isLoading ? (
                <button
                  type="button"
                  onClick={handleStopGeneration}
                  aria-label="Detener respuesta"
                  className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 transition-colors duration-150 hover:bg-red-100 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300 dark:hover:bg-red-900/60 sm:px-5 whitespace-nowrap"
                >
                  <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span className="hidden sm:inline">Detener</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!canSubmit}
                  aria-label="Enviar mensaje"
                  className="inline-flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-4 py-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#1E40AF] active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] dark:bg-blue-600 dark:hover:bg-blue-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 sm:px-5 whitespace-nowrap"
                >
                  <span className="hidden sm:inline">Enviar</span>
                  <SendHorizontal className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <p className="mt-1.5 hidden text-xs text-slate-500 dark:text-slate-400 sm:block">
              Presiona Enter para enviar o Shift + Enter para hacer un salto de línea.
            </p>
          </form>
        </footer>
      </div>
    </div>
  );
}
