import { toolErrorResult, toolJsonResult } from "@vvedantb/server";
import { defineTool, type EvaTool } from "../mcp/registry";
import {
  MAX_BLOCKS,
  renderUiInput,
  renderUiInputShape,
  type RenderUiInput,
} from "../_generativeUi/schema";

export type RenderUiResult =
  | { ok: true; panelId: string; elementCount: number }
  | { ok: false; error: string };

export const RENDER_UI_DESCRIPTION = `Render a small interactive panel inline in this chat, under your current reply. Use it when a result reads better as a layout than as prose (numbers, a checklist, a before/after table, a screenshot with a caption) or to offer one-tap replies instead of asking the user to type.

Blocks show in the order you give them. Metrics next to each other share a grid, buttons next to each other share a row, and so do badges. Every other block takes the full width.

Block kinds: heading, text, metric, badge, callout, progress, checklist, table, keyValue, code, image, button.

A button with \`reply\` posts that text back to you as a chat message when pressed, so use it for closed questions ("Ship it" / "Show me the diff" / "Not now"). A button with \`url\` opens a link. Add no button to a purely informational panel.

Example: { "title": "Test run", "blocks": [ { "kind": "metric", "label": "Passed", "value": "128", "tone": "positive" }, { "kind": "metric", "label": "Failed", "value": "2", "tone": "danger" }, { "kind": "text", "text": "Both failures are in the billing suite." }, { "kind": "button", "label": "Fix them", "reply": "fix the two billing timeouts", "variant": "primary" } ] }

Limits: up to ${MAX_BLOCKS} blocks per panel, one panel per call. Needs a session or project sandbox. Keep copy short: the panel is about as wide as a chat message. Put long prose in your reply.`;

export function renderUiTool(
  run: (input: RenderUiInput) => Promise<RenderUiResult>,
): EvaTool {
  return defineTool({
    name: "render_ui",
    description: RENDER_UI_DESCRIPTION,
    mutating: true,
    input: renderUiInputShape,
    handler: async (args) => {
      const parsed = renderUiInput.safeParse(args);
      if (!parsed.success) {
        return toolErrorResult(
          `Invalid render_ui input: ${parsed.error.issues
            .map(
              (issue) =>
                `${issue.path.join(".") || "(root)"}: ${issue.message}`,
            )
            .join("; ")}`,
        );
      }
      const result = await run(parsed.data);
      if (!result.ok) return toolErrorResult(result.error);
      return toolJsonResult({
        panelId: result.panelId,
        elementCount: result.elementCount,
        status: "rendered",
      });
    },
  });
}
