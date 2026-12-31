import { describe, expect, it } from "bun:test";
import {
  generativeUiComponents,
  parseGenerativeUiSpec,
} from "@vvedantb/server/generative-ui";
import { composeChatUiPanel } from "../convex/_generativeUi/compose";
import { renderUiInput } from "../convex/_generativeUi/schema";

function compose(input: object) {
  return composeChatUiPanel(renderUiInput.parse(input));
}

const METRIC = { kind: "metric", label: "Passed", value: "128" };
const TEXT = { kind: "text", text: "Both failures are in billing." };
const BUTTON = { kind: "button", label: "Fix them", reply: "fix the timeouts" };

function outline(input: object): string[] {
  const { root, elements } = compose(input);
  return (elements[root].children ?? []).map((id) => {
    const { type, children } = elements[id];
    if (!children) return type;
    return `${type}(${children.map((child) => elements[child].type).join(",")})`;
  });
}

describe("chat UI composition", () => {
  it("groups neighbouring metrics and buttons and keeps the given order", () => {
    expect(
      outline({ blocks: [METRIC, METRIC, TEXT, METRIC, BUTTON, BUTTON] }),
    ).toEqual(["Grid(Metric,Metric)", "Text", "Metric", "Stack(Button,Button)"]);
  });

  it("produces props the component catalog accepts for every block kind", () => {
    const spec = compose({
      title: "Test run",
      blocks: [
        { kind: "heading", text: "Results" },
        ...Array.from({ length: 5 }, () => METRIC),
        { kind: "badge", text: "Live" },
        TEXT,
        { kind: "callout", text: "Careful" },
        { kind: "progress", value: 40 },
        { kind: "checklist", items: [{ text: "Build" }] },
        { kind: "table", columns: ["a"], rows: [["1"]] },
        { kind: "keyValue", items: [{ label: "a", value: "1" }] },
        { kind: "code", code: "x" },
        { kind: "image", url: "https://example.com/a.png" },
        BUTTON,
      ],
    });
    const components = new Map(Object.entries(generativeUiComponents));
    for (const { type, props } of Object.values(spec.elements)) {
      expect(components.get(type)?.props.safeParse(props).success).toBe(true);
    }
    expect(spec.elements[spec.root].props.title).toBe("Test run");
    expect(parseGenerativeUiSpec(JSON.stringify(spec))).not.toBeNull();
  });

  it("carries a button's reply through as an action binding", () => {
    const spec = compose({ blocks: [BUTTON] });
    expect(spec.elements.block_0.on).toEqual({
      press: { action: "reply", params: { message: "fix the timeouts" } },
    });
  });

  it("rejects a call with no blocks", () => {
    expect(renderUiInput.safeParse({ blocks: [] }).success).toBe(false);
  });

  it("rejects a button link that is not http(s)", () => {
    const attempt = (url: string) =>
      renderUiInput.safeParse({
        blocks: [{ kind: "button", label: "Go", url }],
      }).success;
    expect(attempt("https://example.com/report")).toBe(true);
    expect(attempt("javascript:alert(1)")).toBe(false);
    expect(attempt("data:text/html,<script>alert(1)</script>")).toBe(false);
  });
});
