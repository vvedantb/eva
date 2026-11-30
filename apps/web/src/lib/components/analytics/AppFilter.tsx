import {
  Button,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@vvedantb/ui";
import { IconApps } from "@tabler/icons-react";
import { AppLogo } from "@/lib/components/AppLogo";
import { STATS_ALL_APPS } from "@/lib/search-params";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";

interface AppFilterProps {
  value: string;
  onChange: (value: string) => void;
  repos: RepoWithLogo[];
}

/** Stats app picker: every app, or one. Same dropdown as the time range. */
export function AppFilter({ value, onChange, repos }: AppFilterProps) {
  const selected = repos.find((repo) => repo._id === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="secondary"
          size="sm"
          className="max-w-[160px] sm:max-w-[220px]"
        >
          {selected ? (
            <AppLogo repo={selected} size={14} />
          ) : (
            <IconApps size={14} />
          )}
          <span className="truncate">
            {selected ? repoDisplayLabel(selected) : "All apps"}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuRadioGroup
          value={selected ? selected._id : STATS_ALL_APPS}
          onValueChange={onChange}
        >
          <DropdownMenuRadioItem value={STATS_ALL_APPS} className="gap-2">
            <IconApps size={16} className="text-muted-foreground" />
            All apps
          </DropdownMenuRadioItem>
          {repos.map((repo) => (
            <DropdownMenuRadioItem
              key={repo._id}
              value={repo._id}
              className="gap-2"
            >
              <AppLogo repo={repo} size={16} />
              {repoDisplayLabel(repo)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
