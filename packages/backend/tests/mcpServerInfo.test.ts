import { describe, expect, it } from "bun:test";
import {
  evaMcpInstructions,
  evaMcpServerInfo,
} from "../convex/mcp/serverInfo";

describe("evaMcpInstructions", () => {
  it.each([true, false])(
    "fits Claude Code's ~2,000 character cut with the rules intact (hasSupabase %j)",
    (hasSupabase) => {
      const visible = evaMcpInstructions({ hasSupabase }).slice(0, 2000);
      expect(visible).toContain("Call list_repos first");
      expect(visible).toContain("Default to production");
      expect(visible).toContain("Never write to production data");
      expect(visible).toContain("Data tools (all read-only):");
    },
  );
});

describe("evaMcpServerInfo", () => {
  it("advertises title, website and icon from WEB_APP_URL", () => {
    expect(evaMcpServerInfo("https://work.example.com/")).toEqual({
      name: "eva-mcp",
      version: "1.0.0",
      title: "Eva",
      websiteUrl: "https://work.example.com",
      icons: [
        {
          src: "https://work.example.com/icon.png",
          mimeType: "image/png",
          sizes: ["1024x1024"],
        },
      ],
    });
  });

  it.each([undefined, "", "  "])(
    "falls back to eva.vedantb.com for %j",
    (env) => {
      const info = evaMcpServerInfo(env);
      expect(info.websiteUrl).toBe("https://eva.vedantb.com");
      expect(info.icons?.[0]?.src).toBe("https://eva.vedantb.com/icon.png");
    },
  );
});
