import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { chatStream } from "@/lib/assistant.server";

const bodySchema = z.object({
  mode: z.enum(["personal", "business"]),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(8000) }))
    .min(1)
    .max(40),
});

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = bodySchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success || parsed.data.messages.at(-1)?.role !== "user")
          return Response.json({ error: "Invalid request" }, { status: 400 });
        return new Response(chatStream(parsed.data.mode, parsed.data.messages, request.signal), {
          headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
        });
      },
    },
  },
});
