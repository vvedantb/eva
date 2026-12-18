import { useLocalStorage } from "usehooks-ts";

export function useDiffViewedFiles(prUrl: string | undefined): {
  viewedPaths: ReadonlyArray<string>;
  isViewed: (path: string) => boolean;
  setViewed: (path: string, viewed: boolean) => void;
} {
  const storageKey = prUrl
    ? `eva:pr-diff-viewed:${prUrl}`
    : "eva:pr-diff-viewed:none";

  const [viewedPaths, setViewedPaths] = useLocalStorage<string[]>(
    storageKey,
    [],
  );

  const isViewed = (path: string) => viewedPaths.includes(path);

  const setViewed = (path: string, viewed: boolean) => {
    setViewedPaths((current) => {
      if (viewed) {
        return current.includes(path) ? current : [...current, path];
      }
      return current.filter((entry) => entry !== path);
    });
  };

  return { viewedPaths, isViewed, setViewed };
}
