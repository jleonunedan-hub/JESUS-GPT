export type JesusModelId = "jesus-flash-lite" | "jesus-flash" | "jesus-pro";

export interface ModelOption {
  id: JesusModelId;
  name: string;
  realModel: string;
  description: string;
}

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: "jesus-flash-lite",
    name: "JESÚS FLASH LITE",
    realModel: "gemini-3.5-flash-lite",
    description: "Optimizado para velocidad y bajo consumo.",
  },
  {
    id: "jesus-flash",
    name: "JESÚS FLASH",
    realModel: "gemini-3.8-flash",
    description: "Para consultas generales, estudios y programación.",
  },
  {
    id: "jesus-pro",
    name: "JESÚS PRO",
    realModel: "gemini-4-hydrogen",
    description: "Para razonamiento avanzado y tareas complejas.",
  },
];

export type AttachmentKind = "image" | "pdf" | "docx" | "text";

export interface PendingAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
  data: string;
  previewUrl?: string;
}

export interface MessageAttachmentSummary {
  name: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  modelName?: string;
  attachments?: MessageAttachmentSummary[];
  sources?: GroundingSource[];
  searchQueries?: string[];
  usedSearch?: boolean;
  isError?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}
