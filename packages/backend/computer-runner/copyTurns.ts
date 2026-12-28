const copies = new Map<string, Promise<unknown>>();

/** Docker refuses most work on a paused container, so that work waits for the copy. */
export async function afterCopy(name: string): Promise<void> {
  while (copies.has(name)) await copies.get(name);
}

/**
 * Lets one copy of a chat run at a time. The check and the `set` have no wait between
 * them, because two copies could then start together.
 */
export async function inTurn<T>(name: string, copy: () => Promise<T>): Promise<T> {
  while (copies.has(name)) await copies.get(name);
  const running = copy();
  copies.set(name, running.catch(() => undefined).finally(() => copies.delete(name)));
  return await running;
}
