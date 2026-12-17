import { archiveCopy, type ArchivableKind } from "@eva/shared";

/** The state on a deleted task's or an archived project's page. */
export function ArchivedLabel({ kind }: { kind: ArchivableKind }) {
  return (
    <span className="shrink-0 px-1.5 text-xs text-muted-foreground">
      {archiveCopy(kind).state}
    </span>
  );
}
