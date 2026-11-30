import { RepoLogo } from "@/lib/components/RepoLogo";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";

// design-check-ignore-next-line — tiny logo tile; no radius token is this small
const FALLBACK_TILE_CLASS = "flex shrink-0 items-center justify-center rounded-sm bg-surface-secondary text-3xs font-semibold text-muted-foreground";

/** An app's logo, or its first letter on a tile, at list-row size. */
export function AppLogo({
  repo,
  size = 18,
}: {
  repo: RepoWithLogo;
  size?: number;
}) {
  return (
    <RepoLogo
      logoUrl={repo.logoUrl}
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
