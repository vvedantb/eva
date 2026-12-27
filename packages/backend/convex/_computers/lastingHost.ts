"use node";

import type { GenericActionCtx } from "convex/server";
import {
  COMPUTER_PROXY_PORT,
  computerHostLabel,
  sealForComputer,
} from "@eva/shared/computerProtocol";
import { internal } from "../_generated/api";
import type { DataModel } from "../_generated/dataModel";
import { decryptValue } from "../encryption";
import { findZone, haveTunnel, pointHost, type CloudflareAccess } from "./cloudflare";

/**
 * The address that a port keeps for the life of its chat. The first port of a
 * computer also makes the computer's tunnel, which the connector then runs.
 */
export async function openLastingHost(
  ctx: Pick<GenericActionCtx<DataModel>, "runQuery" | "runMutation">,
  access: CloudflareAccess,
  { computerId: id, sandboxName, port }: { computerId: string; sandboxName: string; port: number },
): Promise<string | null> {
  const computer = await ctx.runQuery(internal.computers.getForTransport, { id });
  if (!computer) return null;
  const { computerId } = computer;
  const token = await decryptValue(computer.sealedToken);
  const host = `${await computerHostLabel(token, sandboxName, port)}.${access.domain}`;
  const known = await ctx.runQuery(internal.computerTunnels.lookup, { computerId, host });
  if (known.isOpen) return host;

  const { zoneId, accountId } = await findZone(access);
  let tunnelId = known.tunnel?.accountId === accountId ? known.tunnel.tunnelId : null;
  if (tunnelId === null) {
    const made = await haveTunnel(access, accountId, {
      name: `eva-${computerId}`,
      port: COMPUTER_PROXY_PORT,
    });
    tunnelId = await ctx.runMutation(internal.computerTunnels.saveTunnel, {
      computerId,
      tunnel: {
        accountId,
        tunnelId: made.tunnelId,
        sealedKey: await sealForComputer(token, { tunnelToken: made.tunnelToken }),
      },
    });
  }
  const recordId = await pointHost(access, zoneId, host, tunnelId);
  await ctx.runMutation(internal.computerTunnels.saveAddress, {
    computerId,
    sandboxName,
    host,
    zoneId,
    recordId,
  });
  return host;
}
