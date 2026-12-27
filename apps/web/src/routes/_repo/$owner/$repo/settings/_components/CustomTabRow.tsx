import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Doc } from "@eva/backend";
import { Button, Input, Switch } from "@vvedantb/ui";
import { IconTrash } from "@vvedantb/ui/icons";
import { useDraftField } from "@eva/shared/draftField";
import {
  appTabNameError,
  parseAppTabPort,
  slugifyAppTabName,
} from "@eva/shared/appTabSlug";
import type { AppTabIconName } from "@eva/shared/appTabIcons";
import { AppTabIconPicker } from "@/lib/components/appTabs/AppTabIconPicker";
import { catchMutationError, mutationError } from "@/lib/utils/mutationToast";

interface CustomTabRowProps {
  tab: Doc<"appTabs">;
  takenSlugs: ReadonlySet<string>;
}

export function CustomTabRow({ tab, takenSlugs }: CustomTabRowProps) {
  const update = useMutation(api.appTabs.update);
  const toggleEnabled = useMutation(api.appTabs.toggleEnabled);
  const remove = useMutation(api.appTabs.remove);
  const [nameError, setNameError] = useState<string | null>(null);

  const ownSlug = slugifyAppTabName(tab.name);

  const nameField = useDraftField(tab.name, async (text) => {
    const name = text.trim();
    const error =
      name && name !== tab.name
        ? appTabNameError(name, takenSlugs, ownSlug)
        : null;
    setNameError(error);
    if (!name || name === tab.name || error) return;
    try {
      await update({ id: tab._id, name });
    } catch (err) {
      mutationError("Couldn't update tab", "app-tab-update");
      setNameError(
        err instanceof Error ? err.message : "Failed to update name",
      );
    }
  });

  const save = (fields: { icon: AppTabIconName } | { port: number }) =>
    catchMutationError(
      update({ id: tab._id, ...fields }),
      "Couldn't update tab",
      "app-tab-update",
    );
  const portField = useDraftField(String(tab.port), (text) => {
    const port = parseAppTabPort(text);
    if (port !== null && port !== tab.port) return save({ port });
  });

  return (
    <div className="space-y-1 px-3 py-2.5">
      <div className="flex max-sm:flex-wrap items-center gap-2">
        <AppTabIconPicker
          value={tab.icon}
          onChange={(icon) => void save({ icon })}
          className="size-10 sm:size-8"
        />
        <Input
          value={nameField.value}
          onChange={(e) => nameField.setDraft(e.target.value)}
          onBlur={nameField.commit}
          className="h-8 max-sm:min-w-0 flex-1 text-xs"
          placeholder="Name"
          aria-label="Tab name"
        />
        <div className="contents max-sm:flex max-sm:w-full max-sm:items-center max-sm:gap-2">
          <Input
            type="number"
            value={portField.value}
            onChange={(e) => portField.setDraft(e.target.value)}
            onBlur={portField.commit}
            className="h-8 w-24 text-xs max-sm:min-w-0 max-sm:flex-1"
            placeholder="Port"
            aria-label="Tab port"
          />
          <Switch
            checked={tab.enabled}
            onCheckedChange={(enabled) =>
              catchMutationError(
                toggleEnabled({ id: tab._id, enabled }),
                "Couldn't update tab",
                "app-tab-update",
              )
            }
            aria-label={tab.enabled ? "Disable tab" : "Enable tab"}
          />
          <Button
            size="icon"
            variant="ghost"
            className="size-10 max-sm:shrink-0 text-destructive hover:bg-destructive/10 sm:size-8"
            aria-label="Delete tab"
            onClick={() =>
              void catchMutationError(
                remove({ id: tab._id }),
                "Couldn't delete tab",
                "app-tab-delete",
              )
            }
          >
            <IconTrash className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {nameError ? (
        <p className="text-xs text-destructive">{nameError}</p>
      ) : (
        <p className="text-xs text-muted-foreground">
          URL slug: <code>{ownSlug}</code>
        </p>
      )}
    </div>
  );
}
