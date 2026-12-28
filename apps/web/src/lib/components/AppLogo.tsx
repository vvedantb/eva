import { RepoLogo } from "@/lib/components/RepoLogo";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";

type AppMark = Pick<RepoWithLogo, "name" | "label" | "rootDirectory" | "logoUrl" | "computerId">;

// design-check-ignore-next-line — tiny logo tile; no radius token is this small
const FALLBACK_TILE_CLASS = "flex shrink-0 items-center justify-center rounded-sm bg-surface-secondary text-3xs font-medium text-muted-foreground";

export function AppLogo({
  repo,
  size = 18,
}: {
  repo: AppMark;
  size?: number;
}) {
  return (
    <RepoLogo
      logoUrl={repo.logoUrl}
      computerId={repo.computerId}
      size={size}
      fallback={
        <span
          className={FALLBACK_TILE_CLASS}
          style={{ width: size, height: size }}
        >
          {repoDisplayLabel(repo).charAt(0).toUpperCase()}
        </span>
      }
    />
  );
}

export function AppTag({ repo }: { repo: AppMark }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-2xs font-medium text-muted-foreground">
      <AppLogo repo={repo} size={14} />
      <span className="truncate">{repoDisplayLabel(repo)}</span>
    </span>
  );
}

/** The logo alone on a Board card; the app's name is its tooltip. */
export function AppCardLogo({ repo }: { repo: AppMark }) {
  const label = repoDisplayLabel(repo);
  return (
    <span className="flex shrink-0 self-center" title={label} aria-label={label}>
      <AppLogo repo={repo} size={14} />
    </span>
  );
}
