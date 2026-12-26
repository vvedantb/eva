import { z } from "zod";
import { customerConvexOrigin } from "../_env/publicConvexUrls";

const MANAGEMENT_API = "https://api.convex.dev/v1";
const REQUEST_TIMEOUT_MS = 15_000;
const DEPLOY_KEY_TTL_MS = 5 * 60 * 1000;
const LONG_LIVED_TYPES = ["prod", "dev", "custom"] as const;

export class ConvexApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(
  token: string,
  path: string,
  schema: z.ZodType<T>,
  body?: object,
): Promise<T> {
  const response = await fetch(`${MANAGEMENT_API}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new ConvexApiError(
      response.status,
      `Convex ${path} failed (${response.status}): ${text.slice(0, 400)}`,
    );
  }
  return schema.parse(text ? JSON.parse(text) : null);
}

export async function convexTeamId(token: string): Promise<string> {
  const { teamId } = await request(
    token,
    "/token_details",
    z.object({ teamId: z.number() }),
  );
  return String(teamId);
}

async function listAll<T>(
  token: string,
  path: string,
  item: z.ZodType<T>,
  query: Record<string, string> = {},
): Promise<T[]> {
  const page = z.object({
    items: z.array(item),
    pagination: z.object({
      hasMore: z.boolean(),
      nextCursor: z.string().nullish(),
    }),
  });
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams(query);
    if (cursor) params.set("cursor", cursor);
    const result: z.infer<typeof page> = await request(
      token,
      `${path}?${params}`,
      page,
    );
    items.push(...result.items);
    cursor = result.pagination.hasMore
      ? (result.pagination.nextCursor ?? null)
      : null;
  } while (cursor);
  return items;
}

const projectSchema = z.object({ id: z.number(), name: z.string() });
const deploymentSchema = z.object({
  name: z.string(),
  projectId: z.number(),
  reference: z.string(),
  deploymentUrl: z.string(),
});

export interface ConvexDeployment {
  convexTeamId: string;
  name: string;
  url: string;
  label: string;
}

/** Every production, development and custom cloud deployment the sign-in can reach. */
export async function listConvexDeployments(
  token: string,
): Promise<ConvexDeployment[]> {
  const teamId = await convexTeamId(token);
  const [projects, ...byType] = await Promise.all([
    listAll(token, `/teams/${teamId}/projects`, projectSchema),
    ...LONG_LIVED_TYPES.map((deploymentType) =>
      listAll(token, `/teams/${teamId}/list_deployments`, deploymentSchema, {
        deploymentType,
      }),
    ),
  ]);
  const projectNames = new Map(projects.map(({ id, name }) => [id, name]));
  return byType
    .flat()
    .map(({ name, projectId, reference, deploymentUrl }) => ({
      convexTeamId: teamId,
      name,
      url: customerConvexOrigin(deploymentUrl),
      label: `${projectNames.get(projectId) ?? name} · ${reference}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

const deployKeyCache = new Map<string, { key: string; expiresAt: number }>();

/**
 * A deploy key for one deployment, in the form every deployment endpoint takes.
 * For an OAuth token Convex mints no new secret: the key wraps the same token.
 */
export async function convexDeployKey(
  token: string,
  deploymentName: string,
): Promise<string> {
  const cacheKey = `${deploymentName}:${token}`;
  const cached = deployKeyCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.key;
  const { deployKey } = await request(
    token,
    `/deployments/${encodeURIComponent(deploymentName)}/create_deploy_key`,
    z.object({ deployKey: z.string() }),
    { name: "eva" },
  );
  deployKeyCache.set(cacheKey, {
    key: deployKey,
    expiresAt: Date.now() + DEPLOY_KEY_TTL_MS,
  });
  return deployKey;
}

export async function revokeConvexToken(token: string): Promise<void> {
  const teamId = await convexTeamId(token);
  await request(token, `/teams/${teamId}/delete_access_token`, z.any(), {
    id: token,
  });
}
