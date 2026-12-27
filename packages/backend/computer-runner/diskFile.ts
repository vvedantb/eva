import { readFile, rm, statfs, writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

const FOLDER = "/eva";
const WORTH_IT_BYTES = 20 * 1024 ** 3;
const ANSWER_MS = 60_000;

/**
 * On Windows, the disk of Eva's Linux is one file. It grows, and gets smaller only when
 * keep-running.ps1 stops that Linux and shrinks it. A script that can do so tells the
 * size of the file at each start, and this keeps the number up to date when the file must
 * have grown. True when much of the file is free. Always false on other computers.
 */
export async function hasLargeFreeFile(folder = FOLDER): Promise<boolean> {
  const told = await readFile(`${folder}/disk-size`, "utf8").catch(() => null);
  if (told === null) return false;
  const { blocks, bfree, bsize } = await statfs(folder);
  const used = (blocks - bfree) * bsize;
  if (used > Number(told)) await writeFile(`${folder}/disk-size`, String(used));
  return Number(told) - used > WORTH_IT_BYTES;
}

/**
 * Ends Eva's Linux, and so this program too. Both are back when the file is smaller. When
 * nothing ends, the scripts there are older than they said, so this does not ask again.
 */
export async function shrinkFile(): Promise<never> {
  await writeFile(`${FOLDER}/shrink`, "");
  await wait(ANSWER_MS);
  await rm(`${FOLDER}/disk-size`, { force: true });
  process.exit(0);
}
