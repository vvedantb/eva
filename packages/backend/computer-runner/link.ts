import { existsSync, writeFileSync } from "node:fs";
import { connectorName, linkKey } from "../convex/_computers/runnerPath";

const SETUP_DIR = "/eva";
const NAME_BEFORE_LINKS = "^/eva$";
const LINK_NAMES = "^/eva-link-";

type Call = (method: string, path: string) => Promise<string>;

export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export const SITE = required("EVA_SITE");

/** Tells this link apart from links of the same computer to other Evas. */
export const LINK_KEY = linkKey(SITE);

async function anyContainer(call: Call, filters: { name: string[]; id?: string[] }): Promise<boolean> {
  const query = encodeURIComponent(JSON.stringify(filters));
  return (await call("GET", `/containers/json?all=true&filters=${query}`)).trim() !== "[]";
}

/** A connector had one fixed name before a computer could have several links. */
export async function hasOldConnector(call: Call): Promise<boolean> {
  return await anyContainer(call, { name: [NAME_BEFORE_LINKS] });
}

export async function takeLinkName(call: Call, self: string): Promise<void> {
  if (!(await anyContainer(call, { name: [NAME_BEFORE_LINKS], id: [self] }))) return;
  await call("POST", `/containers/${self}/rename?name=${connectorName(SITE)}`);
}

/**
 * The last link to end tells the computer to undo the set-up. A Mac from before
 * it had something to undo has no folder. Each link gives up its name before it looks, so that of two links
 * that end together at least one sees that no other is left.
 */
export async function endLink(call: Call, self: string): Promise<void> {
  await call("POST", `/containers/${self}/rename?name=eva-removed-${self}`).catch(() => undefined);
  if (!existsSync(SETUP_DIR)) return;
  if (await anyContainer(call, { name: [NAME_BEFORE_LINKS, LINK_NAMES] })) return;
  writeFileSync(`${SETUP_DIR}/removed`, "");
}
