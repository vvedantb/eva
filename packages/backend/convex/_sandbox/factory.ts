"use node";

import { createAgent37Client } from "./agent37Provider";
import { createBoatClient } from "./boatProvider";
import { ComputerSandboxClient } from "./computerProvider";
import type {
  ComputerTransport,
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
    case "boat":
      return createBoatClient(credentials.apiKey, vcpus);
  }
}

/** A client for computers only: it needs no provider key. */
export function getComputerClient(transport: ComputerTransport): SandboxClient {
  return new ComputerSandboxClient(transport);
}

/** One client over every provider the app has keys for. */
export function getSandboxClient(
  credentials: SandboxCredentials,
): SandboxClient {
  return new RoutingSandboxClient(
    credentials.newOn,
    credentials.available.map((entry) =>
      providerClient(entry, credentials.vcpus),
    ),
    credentials.computers && new ComputerSandboxClient(credentials.computers),
    credentials.missing,
  );
}
