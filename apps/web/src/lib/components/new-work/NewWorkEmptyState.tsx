import type { ReactNode } from "react";
import { Button, EmptyState } from "@vvedantb/ui";
import { IconPlus, IconTerminal2 } from "@tabler/icons-react";
import type { Id } from "@eva/backend";
import { EvaAurora } from "@/lib/components/EvaAurora";
import { useNewWork } from "./useNewWork";

/**
 * `/sessions` with no session open: one "+ New" that opens the New dialog,
 * on `repoId`'s app when set.
 */
export function NewWorkEmptyState({
  repoId,
  children,
}: {
  repoId?: Id<"githubRepos">;
  children?: ReactNode;
}) {
  const newWork = useNewWork();
  return (
    <div className="relative isolate flex h-full min-h-0 flex-1 items-center justify-center p-4 sm:p-6">
      <EvaAurora />
      <div className="flex w-full max-w-md flex-col items-center gap-6">
        <EmptyState.Root enter>
          <EmptyState.Icon icon={IconTerminal2} size={24} />
          <EmptyState.Title>No session open</EmptyState.Title>
          <EmptyState.Actions>
            <Button
              size="sm"
              className="mt-6"
              onClick={() => newWork.open(repoId ? { repoId } : {})}
            >
              <IconPlus size={16} />
              New
            </Button>
          </EmptyState.Actions>
        </EmptyState.Root>
        {children}
      </div>
    </div>
  );
}
