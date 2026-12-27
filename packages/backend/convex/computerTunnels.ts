import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery } from "./_generated/server";
import { cloudflareTunnelFields, computerAddressFields } from "./_validators/tableFields";

export const MAX_ADDRESSES = 200;

export const lookup = internalQuery({
  args: { computerId: v.id("computers"), host: v.string() },
  returns: v.object({
    isOpen: v.boolean(),
    tunnel: v.optional(v.object(cloudflareTunnelFields)),
  }),
  handler: async (ctx, { computerId, host }) => {
    const [computer, address] = await Promise.all([
      ctx.db.get(computerId),
      ctx.db.query("computerAddresses").withIndex("by_host", (q) => q.eq("host", host)).first(),
    ]);
    const tunnel = computer?.tunnel;
    return {
      isOpen: address !== null,
      ...(tunnel ? { tunnel: { accountId: tunnel.accountId, tunnelId: tunnel.tunnelId } } : {}),
    };
  },
});

/**
 * Returns the tunnel that the computer uses. A second key for the same tunnel
 * would only make the connector restart.
 */
export const saveTunnel = internalMutation({
  args: {
    computerId: v.id("computers"),
    tunnel: v.object({ ...cloudflareTunnelFields, sealedKey: v.bytes() }),
  },
  returns: v.string(),
  handler: async (ctx, { computerId, tunnel }) => {
    const computer = await ctx.db.get(computerId);
    if (!computer) {
      const { accountId, tunnelId } = tunnel;
      await ctx.scheduler.runAfter(0, internal.computersNode.closeTunnel, {
        computerId,
        tunnel: { accountId, tunnelId },
      });
    } else if (computer.tunnel?.tunnelId !== tunnel.tunnelId) {
      await ctx.db.patch(computerId, { tunnel });
    }
    return tunnel.tunnelId;
  },
});

export const saveAddress = internalMutation({
  args: computerAddressFields,
  returns: v.null(),
  handler: async (ctx, address) => {
    const known = await ctx.db
      .query("computerAddresses")
      .withIndex("by_host", (q) => q.eq("host", address.host))
      .first();
    if (known) await ctx.db.patch(known._id, address);
    else await ctx.db.insert("computerAddresses", address);
    if (!(await ctx.db.get(address.computerId))) {
      await ctx.scheduler.runAfter(0, internal.computersNode.closeTunnel, { computerId: address.computerId });
    }
    return null;
  },
});

export const addressScopeArgs = { computerId: v.string(), sandboxName: v.optional(v.string()) };

export const addresses = internalQuery({
  args: addressScopeArgs,
  returns: v.array(
    v.object({ id: v.id("computerAddresses"), zoneId: v.string(), recordId: v.string() }),
  ),
  handler: async (ctx, args) => {
    const computerId = ctx.db.normalizeId("computers", args.computerId);
    if (!computerId) return [];
    const rows = await ctx.db
      .query("computerAddresses")
      .withIndex("by_computer_and_sandbox", (q) => {
        const ofComputer = q.eq("computerId", computerId);
        return args.sandboxName === undefined ? ofComputer : ofComputer.eq("sandboxName", args.sandboxName);
      })
      .take(MAX_ADDRESSES);
    return rows.map(({ _id, zoneId, recordId }) => ({ id: _id, zoneId, recordId }));
  },
});

export const forgetAddress = internalMutation({
  args: { id: v.id("computerAddresses") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    if (await ctx.db.get(id)) await ctx.db.delete(id);
    return null;
  },
});
