import type { ReactElement } from "react";
import type { Id } from "@eva/backend";
import { FieldPopover } from "@/lib/components/FieldPopover";
import type { useRenamePopover } from "@/lib/components/rename/RenamePopover";
import { usePrEdit } from "@/lib/components/reviews/usePrEdit";
import { prErrorMessage } from "@/lib/prReviewQueries";

export function PrRenamePopover({
  rename,
  repoId,
  pr,
  children,
}: {
  rename: ReturnType<typeof useRenamePopover>;
  repoId: Id<"githubRepos">;
  pr: { number: number; title: string };
  children: ReactElement;
}) {
  const edit = usePrEdit(repoId, pr.number);
  return (
    <FieldPopover
      open={rename.open}
      onOpenChange={rename.setOpen}
      opensFrom="anchor"
      initialValue={pr.title}
      label="Pull request title"
      hint="The new title is pushed to GitHub as the eva app."
      submitLabel="Rename"
      toastId="pr-rename"
      onSubmit={async (title) => {
        if (title !== pr.title) await edit.saveAsync({ title });
      }}
      failureMessage={(error) =>
        prErrorMessage(error, "Couldn't rename pull request")
      }
    >
      {children}
    </FieldPopover>
  );
}
