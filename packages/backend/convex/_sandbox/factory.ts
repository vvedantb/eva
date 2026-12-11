"use node";

import type { SandboxClient, SandboxCredentials } from "./provider";
import { createFlooClient } from "./flooProvider";
import { createVercelClient } from "./vercelProvider";

/** Returns the sandbox client for the given credentials. */
export function getSandboxClient(
  credentials: SandboxCredentials,
): SandboxClient {
  if (credentials.kind === "floo") {
    return createFlooClient(
      { apiKey: credentials.apiKey, orgId: credentials.orgId },
      credentials.vcpus,
    );
  }
  return createVercelClient(
    {
      token: credentials.token,
      teamId: credentials.teamId,
      projectId: credentials.projectId,
    },
    credentials.vcpus,
  );
}
