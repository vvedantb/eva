const MAX_LAST_RESULTS = 200;
const clears = new Set<() => void>();

export type LastResults<T> = { read: (key: string, fresh: T | Error | undefined) => T | Error | undefined };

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

export function clearLastResults() {
  for (const clear of clears) clear();
}
