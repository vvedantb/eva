import { toolErrorResult, toolJsonResult } from "@vvedantb/server";
import { defineTool, type EvaTool } from "../mcp/registry";
import {
  MAX_BLOCKS,
  renderUiInput,
  renderUiInputShape,
  type ComposeOutcome,
  type RenderUiInput,
} from "../_generativeUi/schema";

/** What a successful call reports back once the panel is stored. */
export type RenderUiResult =
  | { ok: true; panelId: string; elementCount: number; elapsedMs: number }
  | { ok: false; outcome: Extract<ComposeOutcome, { ok: false }> };

/** Agent-facing message for a failed composition; never echoes the request. */
export function renderUiErrorMessage(
  outcome: Extract<ComposeOutcome, { ok: false }>,
): string {
  switch (outcome.errorCode) {
    case "missing_config":
      return `render_ui is not configured: ${outcome.error} Set AI_GATEWAY_API_KEY on the Eva Convex deployment.`;
    case "invalid_request":
      return `render_ui rejected the request: ${outcome.error}`;
    case "provider_error":
      return `render_ui could not compose the panel: ${outcome.error}`;
  }
}

export const RENDER_UI_DESCRIPTION = `Render a small interactive panel inline in this chat, under your current reply. Use it when a result reads better as a layout than as prose (numbers, a checklist, a before/after table, a screenshot with a caption) or to offer one-tap replies instead of asking the user to type.

You supply the content; Eva lays it out. Every word shown comes from \`blocks\`. \`prompt\` only describes the arrangement, and a fast decision model (TypeSafe Jev) picks the layout from Eva's component catalog.

Block kinds: heading, text, metric, badge, callout, progress, checklist, table, keyValue, code, image, button.

A button with \`reply\` posts that text back to you as a chat message when pressed, so use it for closed questions ("Ship it" / "Show me the diff" / "Not now"). A button with \`url\` opens a link. Add no button to a purely informational panel.

Example: { "prompt": "a row of three metrics above a short summary, then two buttons", "title": "Test run", "blocks": [ { "kind": "metric", "label": "Passed", "value": "128", "tone": "positive" }, { "kind": "metric", "label": "Failed", "value": "2", "tone": "danger" }, { "kind": "text", "text": "Both failures are in the billing suite." }, { "kind": "button", "label": "Fix them", "reply": "fix the two billing timeouts", "variant": "primary" } ] }

Limits: up to ${MAX_BLOCKS} blocks per panel, one panel per call. Needs a session, quick task or project sandbox. Keep copy short: the panel is about as wide as a chat message. Put long prose in your reply.`;

/**
 * Builds the tool over an injected composition-and-store call. `tools.ts`
 * passes the Convex path; tests pass a fake. The handler re-parses with the
 * full schema so the caps apply before anything leaves the process.
 */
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
      if (!result.ok)
        return toolErrorResult(renderUiErrorMessage(result.outcome));
      return toolJsonResult({
        panelId: result.panelId,
        elementCount: result.elementCount,
        elapsedMs: result.elapsedMs,
        status: "rendered",
      });
    },
  });
}
