import { GoogleGenAI } from "@google/genai";
import type { PostSnapshotEvent } from "./fixtures.ts";

export interface GeminiConfig {
  configured: boolean;
  model: string;
  timeoutMs: number;
}

export const DEFAULT_GEMINI_MODEL = "gemini-helium";
export const DEFAULT_GEMINI_TIMEOUT_MS = 20_000;

export const PROPOSAL_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    decision: {
      type: "string",
      enum: ["replay", "review"],
      description: 'Use "replay" only for compatible booking.single events with valid fields; otherwise "review".',
    },
    reason: {
      type: "string",
      description: "Concise operator explanation referencing exact event fields or incompatibility.",
    },
    event_id: {
      type: ["string", "null"],
      description: "Exact source event id when decision is replay; null when decision is review.",
    },
    ticket_id: {
      type: ["string", "null"],
      description: "Exact source ticket_id when decision is replay; null when decision is review.",
    },
    customer: {
      type: ["string", "null"],
      description: "Exact source customer string when decision is replay; null when decision is review.",
    },
    total_cents: {
      type: ["integer", "null"],
      description: "Exact positive integer total_cents when decision is replay; null when decision is review.",
    },
  },
  required: ["decision", "reason", "event_id", "ticket_id", "customer", "total_cents"],
  additionalProperties: false,
} as const;

const SYSTEM_INSTRUCTION = [
  "You are UndoDeploy's event compatibility analyzer.",
  "Target v1 SQLite schema: bookings(event_id TEXT PRIMARY KEY, ticket_id TEXT UNIQUE NOT NULL, customer TEXT NOT NULL, total_cents INTEGER NOT NULL CHECK(total_cents > 0)).",
  "Never generate SQL or shell commands.",
  "Return strictly JSON matching the provided flat schema with exactly these 6 keys: decision, reason, event_id, ticket_id, customer, total_cents.",
  'If the event type is "booking.single" AND payload.ticket_id is a non-empty string AND payload.customer is a non-empty string AND payload.total_cents is a positive safe integer, set decision to "replay" and copy event_id, ticket_id, customer, and total_cents verbatim from the source event.',
  'For any other event type (such as "booking.group") or any invalid/missing/negative/non-integer field, set decision to "review" and set event_id, ticket_id, customer, and total_cents all to null.',
  "Write a clear, factual reason under 240 characters explaining the decision.",
].join(" ");

export function getGeminiConfig(): GeminiConfig {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const rawTimeout = Number(process.env.GEMINI_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout >= 100 ? rawTimeout : DEFAULT_GEMINI_TIMEOUT_MS;
  return {
    configured: apiKey.length > 0,
    model,
    timeoutMs,
  };
}

export class GeminiProposalError extends Error {
  readonly code: "MISSING_KEY" | "TIMEOUT" | "API_ERROR" | "INVALID_JSON";

  constructor(code: GeminiProposalError["code"], message: string) {
    super(message);
    this.name = "GeminiProposalError";
    this.code = code;
  }
}

export interface GeminiCallOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  callFn?: (event: PostSnapshotEvent, model: string, signal: AbortSignal) => Promise<string>;
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  // Strip any accidental key-like fragments before surfacing upstream messages.
  return raw
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[redacted]")
    .replace(/key=[0-9A-Za-z_-]+/gi, "key=[redacted]")
    .slice(0, 260);
}

export async function proposeWithGemini(
  event: PostSnapshotEvent,
  options: GeminiCallOptions = {}
): Promise<{ rawProposal: unknown; model: string }> {
  const config = getGeminiConfig();
  const apiKey = options.apiKey !== undefined ? options.apiKey.trim() : (process.env.GEMINI_API_KEY?.trim() ?? "");
  const model = options.model?.trim() || config.model;
  const timeoutMs = options.timeoutMs ?? config.timeoutMs;

  if (!options.callFn && !apiKey) {
    throw new GeminiProposalError(
      "MISSING_KEY",
      "GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets or run Offline (Deterministic) mode."
    );
  }

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new GeminiProposalError("TIMEOUT", `Gemini request timed out after ${timeoutMs}ms.`));
    }, timeoutMs);
  });

  const invokePromise = (async (): Promise<string> => {
    if (options.callFn) {
      return options.callFn(event, model, controller.signal);
    }

    const ai = createGeminiClient(apiKey);
    const interaction = await ai.interactions.create({
      model,
      system_instruction: SYSTEM_INSTRUCTION,
      input: JSON.stringify({
        event_id: event.id,
        type: event.type,
        deliveredAt: event.deliveredAt,
        payload: event.payload,
      }),
      store: false,
      generation_config: {
        thinking_level: "low",
      },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: PROPOSAL_RESPONSE_SCHEMA,
      },
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new GeminiProposalError("INVALID_JSON", "Gemini returned an empty response body.");
    }
    return text;
  })();

  let rawText: string;
  try {
    rawText = await Promise.race([invokePromise, timeoutPromise]);
  } catch (err) {
    if (err instanceof GeminiProposalError) {
      throw err;
    }
    throw new GeminiProposalError("API_ERROR", `Gemini API call failed: ${sanitizeErrorMessage(err)}`);
  } finally {
    if (timer) clearTimeout(timer);
  }

  try {
    const parsed: unknown = JSON.parse(rawText);
    return { rawProposal: parsed, model };
  } catch {
    throw new GeminiProposalError("INVALID_JSON", "Gemini returned malformed JSON that failed strict parsing.");
  }
}
