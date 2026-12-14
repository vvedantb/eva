const MAX_LAST_RESULTS = 200;
const clears = new Set<() => void>();

/** A query's last results by key; `read` falls back to the last one while the live read loads. */
export type LastResults<T> = { read: (key: string, fresh: T | Error | undefined) => T | Error | undefined };

/**
 * Last results that outlive the component, so a page revisited after its
 * subscription expired draws its last rows at once. A value is stored and
 * returned, an `Error` is returned but not stored, and `undefined` returns
 * the last value for `key`. Holds the newest `MAX_LAST_RESULTS` keys.
 */
export function lastResultStore<T>(): LastResults<T> {
  const map = new Map<string, T>();
  clears.add(() => map.clear());
  return {
    read: (key, fresh) => {
      if (fresh === undefined) return map.get(key);
      if (fresh instanceof Error) return fresh;
      map.delete(key);
      map.set(key, fresh);
      if (map.size > MAX_LAST_RESULTS) {
        const oldest = map.keys().next();
        if (!oldest.done) map.delete(oldest.value);
      }
      return fresh;
    },
  };
}

/** Empties every store; call when the Convex session ends, as keys hold query args, not the user. */
export function clearLastResults() {
  for (const clear of clears) clear();
}
