import { repoAdditionKey, type RepoAdditions } from "../repoAdditions";
import { useState } from "react";
import { Button, Input, Spinner, Surface } from "@vvedantb/ui";
import { IconCheck, IconFolder } from "@tabler/icons-react";

export interface MonorepoApp {
  name: string;
  path: string;
  hasDevScript: boolean;
}

interface MonorepoAppsPanelProps {
  apps: MonorepoApp[];
  isDetecting: boolean;
  additions: RepoAdditions;
  repoFullName: string;
  onAddApp: (path: string) => void;
}

export function MonorepoAppsPanel({
  apps,
  isDetecting,
  additions,
  repoFullName,
  onAddApp,
}: MonorepoAppsPanelProps) {
  const [customRootDir, setCustomRootDir] = useState("");

  const customEntry = additions[repoAdditionKey(repoFullName, customRootDir.trim())];

  if (isDetecting) {
    return (
      <div className="flex items-center gap-2 py-2">
        <Spinner size="sm" />
        <span className="text-xs text-muted-foreground">
          Detecting workspace apps...
        </span>
      </div>
    );
  }

  if (apps.length === 0) {
    return (
      <p className="text-xs text-muted-foreground py-1">
        No workspace apps detected. This repo can be added as a single project.
      </p>
    );
  }

  return (
    <>
      <p className="text-xs font-medium text-muted-foreground mb-2">
        Monorepo apps detected:
      </p>
      {apps.map((app) => {
        const entry = additions[repoAdditionKey(repoFullName, app.path)];
        return (
          <Surface
            key={app.path}
            density="none"
            className="flex items-center justify-between p-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <IconFolder className="w-4 h-4 text-muted-foreground shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground truncate">
                  {app.name}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {app.path}
                  {app.hasDevScript && " · has dev script"}
                </p>
              </div>
            </div>
            {entry?.phase === "added" ? (
              <span className="flex items-center gap-1 text-success text-xs shrink-0">
                <IconCheck className="w-3 h-3" />
                Added
              </span>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0"
                disabled={entry?.phase === "adding"}
                onClick={() => onAddApp(app.path)}
              >
                Add
              </Button>
            )}
          </Surface>
        );
      })}
      <div className="flex items-center gap-2 pt-2">
        <Input
          type="text"
          placeholder="Custom root directory..."
          aria-label="Custom root directory"
          value={customRootDir}
          onChange={(e) => setCustomRootDir(e.target.value)}
          className="h-9 flex-1"
        />
        <Button
          size="sm"
          variant="secondary"
          disabled={!customRootDir.trim() || customEntry?.phase === "adding" || customEntry?.phase === "added"}
          onClick={() => {
            onAddApp(customRootDir.trim());
            setCustomRootDir("");
          }}
        >
          Add
        </Button>
      </div>
    </>
  );
}
