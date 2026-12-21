import { useState, type ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import {
  Button,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Spinner,
} from "@vvedantb/ui";
import { AppFilter } from "@/lib/components/AppFilter";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { useLastPickedApp } from "@/lib/hooks/useLastPickedApp";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

type Phase = { kind: "closed" } | { kind: "editing" } | { kind: "creating" };

/**
 * A small create form under its trigger: a title, the app (when there is more
 * than one), and Create. Starts on `defaultAppId`, else the last picked app,
 * else the app filter's, else the first app. `onCreate` returns true once the
 * item exists, which closes the popover.
 */
export function CreatePopover({
  children,
  placeholder,
  defaultAppId,
  onCreate,
  footer,
}: {
  children: ReactNode;
  placeholder: string;
  defaultAppId?: Id<"githubRepos">;
  onCreate: (title: string, app: RepoWithLogo) => Promise<boolean>;
  footer?: (app: RepoWithLogo, close: () => void) => ReactNode;
}) {
  const repos = useQuery(api.githubRepos.list, {});
  const appFilter = useAppFilter(repos);
  const lastPicked = useLastPickedApp();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "closed" });
  const [title, setTitle] = useState("");
  const app =
    repos?.find((repo) => repo._id === pickedId) ??
    repos?.find((repo) => repo._id === defaultAppId) ??
    repos?.find((repo) => repo._id === lastPicked.appId) ??
    appFilter.selected ??
    repos?.[0];

  const close = () => {
    setPhase({ kind: "closed" });
    setTitle("");
    setPickedId(null);
  };

  const submit = async () => {
    const trimmed = title.trim();
    if (!trimmed || app === undefined || phase.kind === "creating") return;
    setPhase({ kind: "creating" });
    if (await onCreate(trimmed, app)) close();
    else setPhase({ kind: "editing" });
  };

  return (
    <Popover
      open={phase.kind !== "closed"}
      onOpenChange={(open) => {
        if (open) setPhase({ kind: "editing" });
        else if (phase.kind !== "creating") close();
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-2 p-2">
        <Input
          autoFocus
          placeholder={placeholder}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void submit();
          }}
        />
        <div className="flex items-center gap-1.5">
          {app !== undefined && (repos?.length ?? 0) > 1 ? (
            <AppFilter
              allowAll={false}
              value={app._id}
              onChange={(repoId) => {
                setPickedId(repoId);
                lastPicked.remember(repoId);
              }}
              repos={repos ?? []}
              className="h-7"
            />
          ) : null}
          <Button
            size="sm"
            className="ml-auto h-7"
            onClick={() => void submit()}
            disabled={phase.kind === "creating" || !title.trim()}
          >
            {phase.kind === "creating" ? <Spinner size="sm" /> : "Create"}
          </Button>
        </div>
        {footer && app !== undefined ? footer(app, close) : null}
      </PopoverContent>
    </Popover>
  );
}
