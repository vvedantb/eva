import { describe, expect, test } from "bun:test";
import {
  buildAnnotationDisplay,
  parseAnnotationDisplay,
  previewCommentDisplay,
} from "@eva/shared/previewAnnotationDisplay";

describe("preview annotation display text", () => {
  test("parses back what it builds", () => {
    const ref = { pagePath: "/settings/billing", element: "<table.invoices>" };
    const text = buildAnnotationDisplay("  Sort newest first.\nThanks ", ref);
    expect(parseAnnotationDisplay(text)).toEqual({
      feedback: "Sort newest first.\nThanks",
      ...ref,
    });
  });

  test("ignores a plain chat message", () => {
    expect(parseAnnotationDisplay("Fix the header please")).toBeNull();
    expect(parseAnnotationDisplay("[Annotated <div> on /]")).toBeNull();
    expect(previewCommentDisplay({ content: "Fix the header" })).toBeNull();
  });

  test("a bubble shows the note; the stored ref wins over the suffix", () => {
    const content = buildAnnotationDisplay("Too tight", {
      pagePath: "/old",
      element: "<div.m>",
    });
    expect(
      previewCommentDisplay({
        content,
        annotation: { pagePath: "/home", element: "<nav.top>", pageTitle: " Home " },
      }),
    ).toEqual({ text: "Too tight", pagePath: "/home", pageTitle: "Home" });
    expect(previewCommentDisplay({ content })).toEqual({
      text: "Too tight",
      pagePath: "/old",
      pageTitle: undefined,
    });
  });
});
