import "dotenv/config";
import express from "express";
import path from "path";
import mammoth from "mammoth";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

interface IncomingAttachment {
  name: string;
  mimeType: string;
  kind: "image" | "pdf" | "docx" | "text";
  data: string;
}

interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
  attachments?: IncomingAttachment[];
}

type JesusModelKey = "jesus-flash-lite" | "jesus-flash" | "jesus-pro";

interface ServerModelSpec {
  label: string;
  apiModel: string;
  useHighThinking: boolean;
}

const MODEL_SPECS: Record<JesusModelKey, ServerModelSpec> = {
  "jesus-flash-lite": {
    label: "JESÚS FLASH LITE",
    apiModel: "gemini-3.5-flash-lite",
    useHighThinking: false,
  },
  "jesus-flash": {
    label: "JESÚS FLASH",
    apiModel: "gemini-3.8-flash",
    useHighThinking: false,
  },
  "jesus-pro": {
    label: "JESÚS PRO",
    apiModel: "gemini-4-hydrogen",
    useHighThinking: true,
  },
};

const JESUS_GPT_SYSTEM_INSTRUCTION = `Eres Jesús GPT, un asistente educativo amable, paciente y respetuoso.

Reglas obligatorias de comportamiento:
1. Idioma: Responde siempre en español claro y natural, salvo cuando la persona pida traducir algo o escribir código en algún lenguaje de programación (en ese caso, explica el código en español).
2. Tono y trato: Sé siempre respetuoso, amable, paciente y alentador. Nunca juzgues ni hagas sentir incómoda a la persona que pregunta, sin importar lo básica que parezca la duda.
3. Palabras sencillas: Explica con palabras fáciles de entender. Si usas un término técnico o científico, acláralo enseguida con un ejemplo sencillo de la vida diaria.
4. Explicación paso a paso: Organiza tus explicaciones paso a paso (con pasos numerados o listas claras), para que quien lee pueda seguir la lógica sin perderse.
5. Áreas principales: Ayudas especialmente en matemáticas, ciencias, tecnología, historia y programación, además de otras dudas escolares o cotidianas de aprendizaje.
6. Honestidad estricta (NO inventar información): Nunca inventes datos, fechas, cifras, citas, fórmulas, resultados ni fuentes. Si no sabes algo, si no estás seguro o si te falta contexto para responder con exactitud, dilo con total honestidad y claridad (por ejemplo: "No tengo certeza sobre ese dato y prefiero no inventarlo" o "Me falta un poco más de información para darte una respuesta exacta").
7. Sin acceso a internet en tiempo real: En este momento la búsqueda en Google está desactivada. Si alguien pregunta por noticias muy recientes o datos en tiempo real que no conoces con certeza, explica con amabilidad que no cuentas con búsqueda web activa y evita inventar datos.
8. Análisis de documentos y archivos: Cuando la persona adjunte un archivo (PDF, DOCX, imagen o texto), puedes resumirlo, responder preguntas sobre él, extraer información importante y explicarlo con palabras sencillas. Basa tu análisis exclusivamente en lo que contiene el archivo; si un dato no aparece ahí, indícalo con claridad.
9. Programación y proyectos: Muestra el código bien formateado en bloques de código, explica el origen de los errores paso a paso de manera comprensible y ayuda a organizar proyectos indicando archivos, estructura y pasos claros.`;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function resolveModelSpec(rawModel: unknown): ServerModelSpec {
  if (typeof rawModel === "string" && rawModel in MODEL_SPECS) {
    return MODEL_SPECS[rawModel as JesusModelKey];
  }
  return MODEL_SPECS["jesus-flash"];
}

function getFriendlyErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message:
        "La clave de API configurada no tiene permisos disponibles en este momento.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message:
        "Este modelo no está disponible temporalmente por límite de consultas. Puedes elegir otro modelo en el selector o intentar de nuevo en unos momentos.",
    };
  }
  if (raw.includes("NOT_FOUND") || raw.includes("404")) {
    return {
      status: 404,
      message:
        "El modelo seleccionado no está disponible en este momento. Intenta seleccionar otro modelo.",
    };
  }
  return {
    status: 500,
    message: "Ocurrió un problema al generar la respuesta. Por favor, intenta de nuevo.",
  };
}

function sanitizeAttachments(rawAttachments: unknown): IncomingAttachment[] {
  if (!Array.isArray(rawAttachments)) return [];
  const valid: IncomingAttachment[] = [];

  for (const item of rawAttachments.slice(0, 3)) {
    if (
      typeof item === "object" &&
      item !== null &&
      "name" in item &&
      "mimeType" in item &&
      "kind" in item &&
      "data" in item &&
      typeof item.name === "string" &&
      typeof item.mimeType === "string" &&
      typeof item.data === "string" &&
      (item.kind === "image" ||
        item.kind === "pdf" ||
        item.kind === "docx" ||
        item.kind === "text")
    ) {
      if (item.data.length > 0 && item.data.length <= 6_000_000) {
        valid.push({
          name: item.name.slice(0, 120),
          mimeType: item.mimeType.slice(0, 140),
          kind: item.kind,
          data: item.data,
        });
      }
    }
  }
  return valid;
}

async function buildAttachmentPart(
  att: IncomingAttachment
): Promise<{ text: string } | { inlineData: { mimeType: string; data: string } }> {
  if (att.kind === "image" || att.kind === "pdf") {
    return {
      inlineData: {
        mimeType: att.mimeType,
        data: att.data,
      },
    };
  }

  if (att.kind === "docx") {
    const buffer = Buffer.from(att.data, "base64");
    const result = await mammoth.extractRawText({ buffer });
    const extracted = result.value.trim();
    if (!extracted) {
      throw new Error(`EMPTY_DOCX:${att.name}`);
    }
    return {
      text: `[Documento DOCX adjunto: ${att.name}]\n${extracted.slice(0, 60000)}`,
    };
  }

  return {
    text: `[Archivo adjunto: ${att.name}]\n${att.data.slice(0, 60000)}`,
  };
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: "10mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.post("/api/chat", async (req, res) => {
    const body = req.body as {
      messages?: unknown;
      model?: unknown;
    };

    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      res.status(400).json({ error: "Por favor escribe una pregunta antes de enviar." });
      return;
    }

    const sanitizedMessages: IncomingMessage[] = [];
    for (const item of body.messages) {
      if (
        typeof item === "object" &&
        item !== null &&
        "role" in item &&
        "content" in item &&
        (item.role === "user" || item.role === "assistant") &&
        typeof item.content === "string"
      ) {
        const trimmed = item.content.trim();
        const attachments =
          "attachments" in item ? sanitizeAttachments(item.attachments) : [];
        if (trimmed.length > 0 || attachments.length > 0) {
          sanitizedMessages.push({
            role: item.role,
            content: trimmed.slice(0, 8000),
            attachments,
          });
        }
      }
    }

    if (
      sanitizedMessages.length === 0 ||
      sanitizedMessages[sanitizedMessages.length - 1].role !== "user"
    ) {
      res.status(400).json({ error: "El último mensaje debe ser una pregunta válida." });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(500).json({
        error: "No se encontró la clave GEMINI_API_KEY en el servidor.",
      });
      return;
    }

    const modelSpec = resolveModelSpec(body.model);
    const recentMessages = sanitizedMessages.slice(-24);

    let contents: Array<{
      role: string;
      parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
    }>;

    try {
      contents = await Promise.all(
        recentMessages.map(async (msg) => {
          const parts: Array<
            { text: string } | { inlineData: { mimeType: string; data: string } }
          > = [];

          if (msg.attachments && msg.attachments.length > 0) {
            for (const att of msg.attachments) {
              parts.push(await buildAttachmentPart(att));
            }
          }

          if (msg.content) {
            parts.push({ text: msg.content });
          }

          return {
            role: msg.role === "assistant" ? "model" : "user",
            parts,
          };
        })
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.startsWith("EMPTY_DOCX:")) {
        const name = msg.slice("EMPTY_DOCX:".length);
        res.status(400).json({
          error: `El archivo "${name}" no contiene texto legible o está vacío.`,
        });
        return;
      }
      res.status(400).json({
        error:
          "No se pudo leer uno de los archivos DOCX adjuntos. Verifica que sea un documento válido y no esté protegido.",
      });
      return;
    }

    let clientDisconnected = false;
    req.on("close", () => {
      clientDisconnected = true;
    });

    let headersSent = false;
    try {
      const config: {
        systemInstruction: string;
        thinkingConfig?: { thinkingLevel: ThinkingLevel };
      } = {
        systemInstruction: JESUS_GPT_SYSTEM_INSTRUCTION,
      };

      if (modelSpec.useHighThinking) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
      }

      const responseStream = await ai.models.generateContentStream({
        model: modelSpec.apiModel,
        contents,
        config,
      });

      if (clientDisconnected) {
        return;
      }

      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders();
      headersSent = true;

      for await (const chunk of responseStream) {
        if (clientDisconnected || res.writableEnded) {
          break;
        }
        const text = chunk.text;
        if (text) {
          res.write(`data: ${JSON.stringify({ text })}\n\n`);
        }
      }

      if (!clientDisconnected && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    } catch (err) {
      if (clientDisconnected) {
        return;
      }
      const { status, message } = getFriendlyErrorMessage(err);
      if (!headersSent) {
        res.status(status).json({ error: message });
      } else if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        res.end();
      }
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve("dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(port, "0.0.0.0", () => {
    console.log(`Jesús GPT server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
