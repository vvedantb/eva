import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { connectorName, linkKey } from "../convex/_computers/runnerPath";

const SETUP_DIR = "/eva";
const LINKS_DIR = `${SETUP_DIR}/links`;

export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export const SITE = required("EVA_SITE");

/** Tells this link apart from links of the same computer to other Evas. */
export const LINK_KEY = linkKey(SITE);
export const CONNECTOR_NAME = connectorName(SITE);

/** The set-up shares its folder with the connector, except on macOS. */
export function registerLink(): void {
  if (!existsSync(SETUP_DIR)) return;
  mkdirSync(LINKS_DIR, { recursive: true });
  writeFileSync(`${LINKS_DIR}/${LINK_KEY}`, "");
}

/** The last link to end tells the computer to undo the set-up. */
export function endLink(): void {
  if (!existsSync(SETUP_DIR)) return;
  rmSync(`${LINKS_DIR}/${LINK_KEY}`, { force: true });
  if (readdirSync(LINKS_DIR).length === 0) writeFileSync(`${SETUP_DIR}/removed`, "");
}
