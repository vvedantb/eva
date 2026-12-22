import { usePersistedScrollParent as usePackageScrollParent } from "@vvedantb/ui";

const STORAGE_PREFIX = "eva:list-scroll:";

export function usePersistedScrollParent(storageKey: string) {
  return usePackageScrollParent(STORAGE_PREFIX + storageKey);
}
