import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { fetchSitePreview } from "@/lib/live-checks.server";

const previewBodySchema = z.object({
  target: z.string().trim().min(1).max(500),
  mode: z.enum(["personal", "business"]).default("personal"),
});

export const Route = createFileRoute("/api/preview")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = previewBodySchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
          return Response.json({ error: "Invalid preview target" }, { status: 400 });
        }
        try {
          const data = await fetchSitePreview(parsed.data.target, parsed.data.mode);
          return Response.json(data, {
            headers: { "Cache-Control": "no-store" },
          });
        } catch (err) {
          console.error("Preview error", err instanceof Error ? err.message : "unknown");
          return Response.json({ error: "Could not load site preview" }, { status: 500 });
        }
      },
    },
  },
});
