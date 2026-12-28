import { afterEach, beforeEach, describe, expect, test, mock } from "bun:test";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import {
  createMcpHttpHandler,
  signUpstreamUser,
  UPSTREAM_SECRET_HEADER,
  UPSTREAM_USER_HEADER,
} from "@vvedantb/server";

type Principal = { clerkUserId: string };
type Ctx = Record<string, never>;

const UPSTREAM_SECRET = "upstream-test-secret-0123456789abcdef";

function makeHandler(authenticate: (args: { ctx: Ctx; token: string }) => Promise<Principal | null>) {
  const seen: { principal: Principal | null } = { principal: null };
  const handleMcp = createMcpHttpHandler<Principal, Ctx>({
    authenticate,
    upstreamUser: async ({ clerkUserId }) => ({ clerkUserId }),
    handleRpc: ({ principal, body }) => {
      seen.principal = principal;
      return Promise.resolve({ status: 200, body });
    },
  });
  return { handleMcp, seen };
}

function requestWith(headers: Record<string, string>) {
  return new Request("https://eva.test/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", method: "ping", id: 1 }),
  });
}

beforeEach(() => {
  mock.restore();
});

afterEach(() => {
  unstubAllEnvs();
});

describe("mcp upstreamUser auth", () => {
  test("valid signed upstream headers authenticate as the upstream clerkUserId", async () => {
    stubEnv("MCP_UPSTREAM_SECRET", UPSTREAM_SECRET);
    const authenticate = mock(async (_args: { ctx: Ctx; token: string }) => null);
    const { handleMcp, seen } = makeHandler(authenticate);

    const signedUser = await signUpstreamUser("user_upstream1", {
      secret: UPSTREAM_SECRET,
    });

    const response = await handleMcp(
      {},
      requestWith({
        [UPSTREAM_SECRET_HEADER]: UPSTREAM_SECRET,
        [UPSTREAM_USER_HEADER]: signedUser,
      }),
    );

    expect(response.status).toBe(200);
    expect(seen.principal).toEqual({ clerkUserId: "user_upstream1" });
    expect(authenticate).not.toHaveBeenCalled();
  });

  test("direct OAuth/bearer auth still works when MCP_UPSTREAM_SECRET is unset", async () => {
    stubEnv("MCP_UPSTREAM_SECRET", undefined);
    const authenticate = mock(async ({ token }: { ctx: Ctx; token: string }) =>
      token === "valid_token" ? { clerkUserId: "user_bearer1" } : null,
    );
    const { handleMcp, seen } = makeHandler(authenticate);

    const response = await handleMcp(
      {},
      requestWith({ authorization: "Bearer valid_token" }),
    );

    expect(response.status).toBe(200);
    expect(seen.principal).toEqual({ clerkUserId: "user_bearer1" });
  });

  test("missing bearer still 401s when MCP_UPSTREAM_SECRET is unset", async () => {
    stubEnv("MCP_UPSTREAM_SECRET", undefined);
    const authenticate = mock(async (_args: { ctx: Ctx; token: string }) => null);
    const { handleMcp } = makeHandler(authenticate);

    const response = await handleMcp({}, requestWith({}));

    expect(response.status).toBe(401);
  });

  test("invalid upstream signature falls through to bearer auth, missing bearer -> 401", async () => {
    stubEnv("MCP_UPSTREAM_SECRET", UPSTREAM_SECRET);
    const authenticate = mock(async (_args: { ctx: Ctx; token: string }) => null);
    const { handleMcp, seen } = makeHandler(authenticate);

    const response = await handleMcp(
      {},
      requestWith({
        [UPSTREAM_SECRET_HEADER]: UPSTREAM_SECRET,
        [UPSTREAM_USER_HEADER]: "not-a-valid-signature",
      }),
    );

    expect(response.status).toBe(401);
    expect(seen.principal).toBeNull();
  });

  test("missing upstream signature header falls through to bearer auth", async () => {
    stubEnv("MCP_UPSTREAM_SECRET", UPSTREAM_SECRET);
    const authenticate = mock(async ({ token }: { ctx: Ctx; token: string }) =>
      token === "valid_token" ? { clerkUserId: "user_bearer2" } : null,
    );
    const { handleMcp, seen } = makeHandler(authenticate);

    const response = await handleMcp(
      {},
      requestWith({
        [UPSTREAM_SECRET_HEADER]: UPSTREAM_SECRET,
        authorization: "Bearer valid_token",
      }),
    );

    expect(response.status).toBe(200);
    expect(seen.principal).toEqual({ clerkUserId: "user_bearer2" });
  });

  test("upstream headers with the wrong shared secret are rejected, not treated as upstream auth", async () => {
    stubEnv("MCP_UPSTREAM_SECRET", UPSTREAM_SECRET);
    const authenticate = mock(async (_args: { ctx: Ctx; token: string }) => null);
    const { handleMcp, seen } = makeHandler(authenticate);

    const signedUser = await signUpstreamUser("user_upstream2", {
      secret: UPSTREAM_SECRET,
    });

    const response = await handleMcp(
      {},
      requestWith({
        [UPSTREAM_SECRET_HEADER]: "wrong-secret",
        [UPSTREAM_USER_HEADER]: signedUser,
      }),
    );

    expect(response.status).toBe(401);
    expect(seen.principal).toBeNull();
  });
});
