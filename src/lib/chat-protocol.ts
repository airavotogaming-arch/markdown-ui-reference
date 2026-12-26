import type { Check, Mode } from "./detection";

export type ResponseStyle = "concise" | "detailed";

export type ChatTurn = { role: "user" | "assistant"; content: string };
export type ChatRequestBody = {
  mode: Mode;
  responseStyle?: ResponseStyle;
  messages: ChatTurn[];
};

/** One JSON object per line from POST /api/chat. */
export type ChatStreamLine =
  | { type: "checks"; checks: Check[] }
  | { type: "delta"; text: string }
  | { type: "error"; message: string }
  | { type: "done" };
