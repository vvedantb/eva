import { describe, expect, it } from "bun:test";
import { statusDetail, type ConnectorStatus } from "@eva/shared/connectorStatus";

const base: ConnectorStatus = {
  provider: "linear",
  label: "Linear",
  oauthConfigured: true,
  source: "none",
  workspaceName: null,
  accountLabel: null,
  actor: null,
  envKey: null,
  teamName: null,
  needsReconnect: false,
};

describe("statusDetail", () => {
  it("describes an OAuth connection", () => {
    expect(
      statusDetail({
        ...base,
        source: "oauth",
        accountLabel: "vedant@evalucom.com",
        workspaceName: "Evalucom",
      }),
    ).toBe("Signed in as vedant@evalucom.com · Evalucom");
  });

  it("describes a team env-key fallback", () => {
    expect(
      statusDetail({
        ...base,
        source: "env",
        envKey: "LINEAR_API_KEY",
        teamName: "Evalucom",
      }),
    ).toBe("Using Evalucom LINEAR_API_KEY");
  });

  it("describes the app team's connection", () => {
    expect(
      statusDetail({
        ...base,
        source: "team",
        teamName: "Evalucom",
        accountLabel: "ops@evalucom.com",
      }),
    ).toBe("Using team connection (Evalucom) · ops@evalucom.com");
  });

  it("describes a missing connection", () => {
    expect(statusDetail(base)).toBe("Not connected");
    expect(
      statusDetail({ ...base, source: "oauth", needsReconnect: true }),
    ).toBe("Sign-in expired");
  });
});
