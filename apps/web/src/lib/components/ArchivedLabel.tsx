import { archiveCopy, type ArchivableKind } from "@eva/shared";

export function ArchivedLabel({ kind }: { kind: ArchivableKind }) {
  return (
    <span className="shrink-0 px-1.5 text-xs text-muted-foreground">
      {archiveCopy(kind).state}
    </span>
  );
}
