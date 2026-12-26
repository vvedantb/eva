"use node";

import { createAgent37Client } from "./agent37Provider";
import type {
  SandboxClient,
  SandboxCredentials,
  SandboxProviderCredentials,
} from "./provider";
import { RoutingSandboxClient } from "./routingClient";
import { createVercelClient } from "./vercelProvider";

function providerClient(
  credentials: SandboxProviderCredentials,
  vcpus: number,
): SandboxClient {
  switch (credentials.kind) {
    case "vercel":
      return createVercelClient(
        {
          token: credentials.token,
          teamId: credentials.teamId,
          projectId: credentials.projectId,
        },
        vcpus,
      );
    case "agent37":
      return createAgent37Client(credentials.apiKey, vcpus);
  }
}

/** The provider's own client while an app has keys for one provider only. */
export function getSandboxClient(
  credentials: SandboxCredentials,
): SandboxClient {
  const active = providerClient(credentials.active, credentials.vcpus);
  if (credentials.others.length === 0) return active;
  return new RoutingSandboxClient(
    active,
    credentials.others.map((other) => providerClient(other, credentials.vcpus)),
  );
}
