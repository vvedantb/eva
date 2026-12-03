import { Spinner } from "@vvedantb/ui";
import type { PagedColumn } from "@eva/shared/pagedColumns";

/** A spinner under a paged column while its next page loads. */
export function ColumnLoadingMore({
  status,
}: {
  status: PagedColumn<unknown>["status"];
}) {
  return status === "loadingMore" ? (
    <div className="flex justify-center py-2">
      <Spinner size="sm" />
    </div>
  ) : null;
}
