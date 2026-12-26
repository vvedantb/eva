"use node";

import type { SandboxClient, SandboxCredentials } from "./provider";
import { createVercelClient } from "./vercelProvider";

export function getSandboxClient(
  credentials: SandboxCredentials,
): SandboxClient {
  switch (credentials.kind) {
    case "vercel":
      return createVercelClient(
        {
          token: credentials.token,
          teamId: credentials.teamId,
          projectId: credentials.projectId,
        },
        credentials.vcpus,
      );
  }
}
