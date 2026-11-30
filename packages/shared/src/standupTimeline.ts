import { api, type Id } from "@eva/backend";
import { usePagedColumns } from "./pagedColumns";

const STANDUP_PAGE_SIZE = 10;
const TIMELINE = ["timeline"] as const;

/**
 * The Today timeline (web page, phone section): published standups across
 * the given apps, newest first, paged on the server
 * (`today.listStandupPage`). `loadMore` is "Load older".
 */
export function useStandupTimeline(repoIds: readonly Id<"githubRepos">[] | undefined) {
  const column = usePagedColumns(
    api.today.listStandupPage,
    TIMELINE,
    () => (repoIds === undefined ? null : { repoIds: [...repoIds] }),
    STANDUP_PAGE_SIZE,
  );
  return column("timeline");
}
