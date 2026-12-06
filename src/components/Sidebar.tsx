import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Check, MessageSquare, Pencil, Plus, Trash2, X } from "lucide-react";
import type { Conversation } from "../types/chat";

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onNewConversation: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, newTitle: string) => void;
  onDeleteConversation: (id: string) => void;
}

function formatConversationDate(timestamp: number): string {
  const now = new Date();
  const date = new Date(timestamp);
  const sameDay =
    now.getFullYear() === date.getFullYear() &&
    now.getMonth() === date.getMonth() &&
    now.getDate() === date.getDate();

  if (sameDay) {
    return date.toLocaleTimeString("es-ES", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return date.toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
  });
}

function SidebarContent({
  conversations,
  activeConversationId,
  onNewConversation,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onCloseMobile,
  showCloseButton,
}: Omit<SidebarProps, "isOpenMobile"> & { showCloseButton: boolean }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [editingId]);

  const startEditing = (conv: Conversation) => {
    setConfirmDeleteId(null);
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditingTitle("");
  };

  const saveRename = (id: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed.length > 0) {
      onRenameConversation(id, trimmed.slice(0, 80));
    }
    setEditingId(null);
    setEditingTitle("");
  };

  const handleRenameSubmit = (e: FormEvent, id: string) => {
    e.preventDefault();
    saveRename(id);
  };

  const handleRenameKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      cancelEditing();
    }
  };

  return (
    <div className="flex h-full flex-col bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      <div className="flex h-14 items-center justify-between gap-2 border-b border-slate-200 px-4 dark:border-slate-800 sm:h-15">
        <span className="font-display text-base font-semibold tracking-tight text-slate-950 dark:text-white">
          Conversaciones
        </span>
        {showCloseButton && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Cerrar menú lateral"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="p-3">
        <button
          type="button"
          onClick={onNewConversation}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#1E40AF] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] dark:bg-blue-600 dark:hover:bg-blue-500"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">Nueva conversación</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4">
        {conversations.length === 0 ? (
          <div className="px-2 py-6 text-center">
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Tus conversaciones aparecerán aquí para que puedas retomarlas cuando quieras.
            </p>
          </div>
        ) : (
          <nav aria-label="Historial de conversaciones" className="space-y-1.5">
            {conversations.map((conv) => {
              const isActive = conv.id === activeConversationId;
              const isEditing = editingId === conv.id;
              const isConfirmingDelete = confirmDeleteId === conv.id;
              const messageCount = conv.messages.filter((m) => !m.isError).length;

              if (isConfirmingDelete) {
                return (
                  <div
                    key={conv.id}
                    role="alertdialog"
                    aria-label={`Confirmar eliminación de ${conv.title}`}
                    className="rounded-xl border border-red-200 bg-red-50/80 p-2.5 dark:border-red-900/70 dark:bg-red-950/40"
                  >
                    <p className="mb-2 truncate text-xs font-medium text-red-900 dark:text-red-200">
                      ¿Eliminar “{conv.title}”?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeleteConversation(conv.id);
                        }}
                        className="inline-flex min-h-[36px] flex-1 items-center justify-center rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                      >
                        Eliminar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="inline-flex min-h-[36px] flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                );
              }

              if (isEditing) {
                return (
                  <form
                    key={conv.id}
                    onSubmit={(e) => handleRenameSubmit(e, conv.id)}
                    className="flex items-center gap-1 rounded-xl border border-[#1D4ED8]/50 bg-blue-50/40 p-1.5 dark:border-blue-500/50 dark:bg-slate-800"
                  >
                    <label htmlFor={`rename-${conv.id}`} className="sr-only">
                      Nuevo nombre de la conversación
                    </label>
                    <input
                      id={`rename-${conv.id}`}
                      ref={renameInputRef}
                      type="text"
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={handleRenameKeyDown}
                      maxLength={80}
                      className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      aria-label="Guardar nombre"
                      title="Guardar"
                      className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg bg-[#1D4ED8] text-white transition-colors hover:bg-[#1E40AF] dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={cancelEditing}
                      aria-label="Cancelar renombrado"
                      title="Cancelar"
                      className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </form>
                );
              }

              return (
                <div
                  key={conv.id}
                  className={`group flex items-center gap-0.5 rounded-xl border transition-colors duration-150 ${
                    isActive
                      ? "border-slate-200 bg-slate-100/90 dark:border-slate-700 dark:bg-slate-800"
                      : "border-transparent hover:bg-slate-100/60 dark:hover:bg-slate-800/60"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className="flex min-h-[44px] min-w-0 flex-1 items-start gap-2.5 rounded-xl px-2.5 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
                  >
                    <MessageSquare
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        isActive
                          ? "text-[#1D4ED8] dark:text-blue-400"
                          : "text-slate-400 dark:text-slate-500"
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-sm font-medium ${
                          isActive
                            ? "text-slate-950 dark:text-white"
                            : "text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        {conv.title}
                      </p>
                      <p className="mt-0.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {messageCount} {messageCount === 1 ? "mensaje" : "mensajes"}
                        <span aria-hidden="true"> · </span>
                        {formatConversationDate(conv.updatedAt)}
                      </p>
                    </div>
                  </button>

                  <div className="mr-1 flex shrink-0 items-center lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100">
                    <button
                      type="button"
                      onClick={() => startEditing(conv)}
                      aria-label={`Renombrar conversación: ${conv.title}`}
                      title="Renombrar"
                      className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200/80 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] dark:text-slate-500 dark:hover:bg-slate-700 dark:hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setConfirmDeleteId(conv.id);
                      }}
                      aria-label={`Eliminar conversación: ${conv.title}`}
                      title="Eliminar"
                      className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200/80 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-slate-500 dark:hover:bg-slate-700 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
}

export function Sidebar({
  conversations,
  activeConversationId,
  isOpenMobile,
  onCloseMobile,
  onNewConversation,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
}: SidebarProps) {
  return (
    <>
      <aside
        aria-label="Barra lateral de conversaciones"
        className="hidden w-72 shrink-0 border-r border-slate-200 dark:border-slate-800 lg:block"
      >
        <SidebarContent
          conversations={conversations}
          activeConversationId={activeConversationId}
          onNewConversation={onNewConversation}
          onSelectConversation={onSelectConversation}
          onRenameConversation={onRenameConversation}
          onDeleteConversation={onDeleteConversation}
          onCloseMobile={onCloseMobile}
          showCloseButton={false}
        />
      </aside>

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            onClick={onCloseMobile}
            aria-hidden="true"
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs transition-opacity"
          />
          <aside
            aria-label="Menú lateral de conversaciones"
            className="relative z-10 h-full w-72 max-w-[85vw] border-r border-slate-200 shadow-xl dark:border-slate-800"
          >
            <SidebarContent
              conversations={conversations}
              activeConversationId={activeConversationId}
              onNewConversation={onNewConversation}
              onSelectConversation={onSelectConversation}
              onRenameConversation={onRenameConversation}
              onDeleteConversation={onDeleteConversation}
              onCloseMobile={onCloseMobile}
              showCloseButton={true}
            />
          </aside>
        </div>
      )}
    </>
  );
}
