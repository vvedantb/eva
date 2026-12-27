import type { ReactNode } from "react";
import { cn } from "@vvedantb/ui";
import { IconDeviceLaptop } from "@vvedantb/ui/icons";
import { repoDisplayLabel } from "@/lib/utils/repoGrouping";
import { repoTileColor } from "@/lib/utils/repoTileColor";

/** The logo of an app. A computer has no app, so it shows as a laptop. */
export function RepoLogo({
  logoUrl,
  computerId,
  fallback,
  size = 28,
  className,
}: {
  logoUrl?: string | null;
  computerId?: string;
  fallback: ReactNode;
  size?: number;
  className?: string;
}) {
  if (computerId !== undefined) {
    return <IconDeviceLaptop size={size} className="shrink-0 text-muted-foreground" />;
  }
  if (!logoUrl) return <>{fallback}</>;
  return (
    <img
      src={logoUrl}
      alt=""
      width={size}
      height={size}
      className={cn(
        "shrink-0 rounded-md border border-border object-cover",
        className,
      )}
      style={{ width: size, height: size }}
    />
  );
}

export interface RepoAppMarkRepo {
  owner: string;
  name: string;
  rootDirectory?: string;
  label?: string;
  logoUrl?: string | null;
}

export function RepoAppMark({
  repo,
  className,
}: {
  repo: RepoAppMarkRepo;
  className?: string;
}) {
  const label = repoDisplayLabel(repo);
  const tile = repoTileColor(`${repo.owner}/${repo.name}/${label}`);
  return (
    <RepoLogo
      logoUrl={repo.logoUrl}
      size={14}
      className={className}
      fallback={
        <span
          className={cn(
            "flex size-3.5 shrink-0 items-center justify-center rounded-full text-[8px] font-medium",
            tile.bg,
            tile.text,
            className,
          )}
        >
          {label.charAt(0).toUpperCase()}
        </span>
      }
    />
  );
}
