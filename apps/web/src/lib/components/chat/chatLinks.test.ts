import { describe, expect, test } from "bun:test";
import { parseEvaDocLink } from "@eva/shared";

const ORIGIN = "https://eva.test";

describe("parseEvaDocLink", () => {
  test("reads a docs path, a full URL and a monorepo app path", () => {
    expect(parseEvaDocLink("/vvedantb/eva/docs/37", ORIGIN)).toEqual({
      owner: "vvedantb",
      name: "eva",
      section: "docs",
      numId: 37,
    });
    expect(
      parseEvaDocLink(`${ORIGIN}/vvedantb/eva/web/docs/37/content?x=1`, ORIGIN),
    ).toEqual({
      owner: "vvedantb",
      name: "eva",
      appName: "web",
      section: "docs",
      numId: 37,
    });
  });

  test("leaves other links to their own handlers", () => {
    expect(parseEvaDocLink("/vvedantb/eva/quick-tasks/37", ORIGIN)).toBeNull();
    expect(parseEvaDocLink("/vvedantb/eva/docs", ORIGIN)).toBeNull();
    expect(
      parseEvaDocLink("https://other.test/vvedantb/eva/docs/37", ORIGIN),
    ).toBeNull();
  });
});
